#!/usr/bin/env python3
"""
Pass-2 headless ComfyUI asset generator for Isle of Aegis:
  - 2 new botanical cutout atlases (grass_tuft.webp, monstera_leaf.webp)
  - 2 new seamless PBR material scans (raw_burlap.png, raw_olive_armor.png)
  - 4 studio hero 3D concepts (camp_shelter.png, aegis_tower.png, vk9_rifle.png, mule_rover.png)
Runs ComfyUI strictly on 127.0.0.1:8188 and terminates cleanly on exit.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter

ROOT = Path(__file__).resolve().parent.parent
OUT_GEN = ROOT / "artifacts" / "comfy-hq" / "generated"
OUT_TEX = ROOT / "public" / "assets" / "textures"
OUT_CONCEPTS = ROOT / "artifacts" / "comfy-hq" / "concepts"

GPU_ROOT = Path.home() / ".local" / "share" / "ogs-local-gpu"
COMFY_DIR = GPU_ROOT / "src" / "comfyui"
COMFY_PY = GPU_ROOT / "venvs" / "comfyui" / "bin" / "python"
COMFY_URL = "http://127.0.0.1:8188"
COMFY_OUT = COMFY_DIR / "output"

MODEL = "z_image_turbo_bf16.safetensors"
CLIP = "qwen_3_4b.safetensors"
VAE = "ae.safetensors"

NEG_PBR = "blurry, perspective, angled, horizon, shadows, vignette, border, frame, watermark, text, logo, studio lighting glare, cartoon, painted"
NEG_CONCEPT = "blurry, cropped, cut off, text, watermark, logo, background scenery, floor shadows, grass, sky, multiple objects, collage, low poly, cartoon"


def wait_ready(timeout: float = 120.0) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urllib.request.urlopen(f"{COMFY_URL}/system_stats", timeout=3) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.5)
    raise RuntimeError("ComfyUI failed to start on 127.0.0.1:8188")


def run_prompt(workflow: dict, timeout: float = 240.0) -> Path:
    data = json.dumps({"prompt": workflow}).encode("utf-8")
    req = urllib.request.Request(f"{COMFY_URL}/prompt", data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        pid = json.loads(r.read().decode("utf-8"))["prompt_id"]
    t0 = time.time()
    while time.time() - t0 < timeout:
        with urllib.request.urlopen(f"{COMFY_URL}/history/{pid}", timeout=15) as r:
            hist = json.loads(r.read().decode("utf-8"))
        if pid in hist:
            entry = hist[pid]
            if entry.get("status", {}).get("status_str") == "error":
                raise RuntimeError(f"ComfyUI error: {entry.get('status')}")
            for node_out in entry.get("outputs", {}).values():
                imgs = node_out.get("images")
                if imgs:
                    sub = imgs[0].get("subfolder", "")
                    fn = imgs[0]["filename"]
                    p = COMFY_OUT / sub / fn if sub else COMFY_OUT / fn
                    if p.exists():
                        return p
        time.sleep(0.4)
    raise RuntimeError(f"Prompt {pid} timed out")


def wf(prompt: str, neg: str, seed: int, w: int, h: int, prefix: str, steps: int = 10, cfg: float = 1.5) -> dict:
    return {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": MODEL, "weight_dtype": "default"}},
        "2": {"class_type": "CLIPLoader", "inputs": {"clip_name": CLIP, "type": "qwen_image", "device": "default"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": VAE}},
        "5": {"class_type": "EmptyLatentImage", "inputs": {"width": w, "height": h, "batch_size": 1}},
        "6": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["2", 0]}},
        "7": {"class_type": "CLIPTextEncode", "inputs": {"text": neg, "clip": ["2", 0]}},
        "4": {
            "class_type": "KSampler",
            "inputs": {
                "seed": seed,
                "steps": steps,
                "cfg": cfg,
                "sampler_name": "euler",
                "scheduler": "normal",
                "denoise": 1,
                "model": ["1", 0],
                "positive": ["6", 0],
                "negative": ["7", 0],
                "latent_image": ["5", 0],
            },
        },
        "8": {"class_type": "VAEDecode", "inputs": {"samples": ["4", 0], "vae": ["3", 0]}},
        "9": {"class_type": "SaveImage", "inputs": {"filename_prefix": prefix, "images": ["8", 0]}},
    }


def key_botanical_cutout(src: Path, dst_webp: Path, qa_png: Path, size: tuple[int, int] = (512, 1024)) -> None:
    """Chroma/luminance keys pure white studio background to exact lossless RGBA with halo defringe & leaf-color padding."""
    im = Image.open(src).convert("RGB").resize(size, Image.Resampling.LANCZOS)
    arr = np.array(im, dtype=np.float32)
    r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = (mx - mn) / np.maximum(mx, 1.0)
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b

    # Pure white / pale neutral grey studio background mask
    is_bg = ((lum > 205) & (sat < 0.20)) | ((lum > 232) & (sat < 0.30))
    # Keep solid leaf interior; soften 1px edge slightly
    fg = ~is_bg
    dist_fg = distance_transform_edt(fg)
    # Remove tiny 1px white dust specks
    alpha = np.clip((dist_fg - 0.15) * 1.15, 0.0, 1.0)
    # Extra defringe where pixel is near-white at edge
    edge_white = (lum > 180) & (sat < 0.24)
    alpha[edge_white] *= 0.0

    # Replace background RGB with nearest foreground leaf pixel color so bilinear mipmaps never bleed white
    _, indices = distance_transform_edt(alpha < 0.5, return_indices=True)
    padded_rgb = arr[indices[0], indices[1]]
    # Slightly darken semi-transparent edge pixels to remove bright white fringe
    out_rgb = np.where((alpha > 0.05)[..., None], arr, padded_rgb)
    semi = (alpha > 0.02) & (alpha < 0.95)
    out_rgb[semi] = out_rgb[semi] * 0.72 + padded_rgb[semi] * 0.28

    rgba = np.dstack([np.clip(out_rgb, 0, 255).astype(np.uint8), np.clip(alpha * 255, 0, 255).astype(np.uint8)])
    dst_webp.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba, mode="RGBA").save(dst_webp, format="WEBP", lossless=True, exact=True)

    # Save QA preview over dark plum backdrop so any white halo stands out immediately
    bg = np.full_like(arr, [28, 16, 40])
    comp = out_rgb * alpha[..., None] + bg * (1.0 - alpha[..., None])
    Image.fromarray(np.clip(comp, 0, 255).astype(np.uint8)).save(qa_png)
    opaque = float((alpha > 0.5).mean())
    mean_leaf = np.round(arr[alpha > 0.8].mean(axis=0)).astype(int).tolist() if (alpha > 0.8).any() else [0, 0, 0]
    print(f"[cutout] {dst_webp.name}: {dst_webp.stat().st_size // 1024} KB, opaque={opaque:.3f}, mean_leaf={mean_leaf}")


def main() -> None:
    OUT_GEN.mkdir(parents=True, exist_ok=True)
    OUT_TEX.mkdir(parents=True, exist_ok=True)
    OUT_CONCEPTS.mkdir(parents=True, exist_ok=True)

    env = os.environ.copy()
    env["PYTHONUNBUFFERED"] = "1"
    proc = subprocess.Popen(
        [str(COMFY_PY), "main.py", "--listen", "127.0.0.1", "--port", "8188", "--disable-auto-launch"],
        cwd=str(COMFY_DIR),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        print("[comfy-p2] Starting headless ComfyUI on 127.0.0.1:8188 ...")
        wait_ready()
        print("[comfy-p2] ComfyUI ready.")

        # 1. Two new seamless PBR surface scans
        pbr_jobs = [
            ("burlap", 2101, "photogrammetry orthographic top-down seamless tileable texture scan of coarse weathered woven olive-tan military sandbag burlap jute fabric, visible crisp crisscross yarn threads, subtle dust grime, completely flat even overcast lighting, zero shadows, ultra sharp 8k PBR albedo scan"),
            ("olive_armor", 2102, "photogrammetry orthographic flat top-down seamless tileable texture scan of painted matte military olive-drab armored vehicle steel plate, subtle fine micro-grain powdercoat, delicate brushed metal edge scratches, faint rain grime and weathered soot variation, flat even overcast lighting, zero bolts, zero rivets, zero seams, ultra sharp 8k PBR albedo scan"),
        ]
        for name, seed, prompt in pbr_jobs:
            p = run_prompt(wf(prompt, NEG_PBR, seed, 1024, 1024, f"aegis_p2_{name}", steps=10, cfg=1.5))
            dst = OUT_GEN / f"raw_{name}.png"
            shutil.copy2(p, dst)
            print(f"[pbr] {dst.name} ({dst.stat().st_size // 1024} KB)")

        # 2. Two new botanical cutout atlases (pure flat white studio background)
        bot_jobs = [
            ("grass_tuft", 2201, "isolated single dense clump of wild lush tropical island grass blades radiating upward from narrow base, natural mix of emerald green, olive green and delicate golden-tan tips, arching slender curved blades of varying heights, centered with wide margins, isolated on pure solid flat #FFFFFF white studio background, zero floor shadows, botanical macro photography", (768, 768)),
            ("monstera_leaf", 2202, "isolated lush cluster of 5 tropical rainforest monstera and elephant-ear broadleaf foliage stems fanning upward from narrow bottom base, rich deep emerald waxy leaves with natural splits and crisp veins, subtle sunlit highlight variations, centered with wide white margins, isolated on pure solid flat #FFFFFF white studio background, zero shadows, botanical macro photography", (768, 768)),
        ]
        for name, seed, prompt, (w, h) in bot_jobs:
            p = run_prompt(wf(prompt, NEG_CONCEPT, seed, w, h, f"aegis_p2_{name}", steps=10, cfg=1.6))
            raw_dst = OUT_GEN / f"raw_{name}.png"
            shutil.copy2(p, raw_dst)
            key_botanical_cutout(raw_dst, OUT_TEX / f"{name}.webp", OUT_GEN / f"{name}_alpha_qa.png", size=(w, h))

        # 3. Four studio hero 3D concepts (pure white bg for clean TRELLIS.2 conversion & reference)
        concepts = [
            ("camp_shelter", 2301, "single complete military sci-fi prefabricated corrugated steel field bunker shelter hut, beveled arched steel ribs, heavy recessed reinforced blast door with amber warning stripe, rooftop solar panels, compact side HVAC vent box, comms antenna, weathered olive-drab and gunmetal matte armor paint, clean three-quarter isometric view, completely centered with wide white margins, isolated on pure solid flat #FFFFFF white studio background, zero ground plane, zero cast shadow, AAA Unreal Engine 5 game asset render"),
            ("aegis_tower", 2302, "single complete brutalist sci-fi surveillance relay monolith tower, tapered dark titanium angled armor fins, glowing thin cyan vertical energy slit core, raised maintenance catwalk collar ring near top, twin dish antenna crown, heavy beveled reinforced concrete pedestal base, weathered charcoal gunmetal, clean three-quarter front view, centered with wide white margins, isolated on pure solid flat #FFFFFF white studio background, zero cast shadow, AAA game asset render"),
            ("vk9_rifle", 2303, "single complete photorealistic near-future tactical sci-fi bullpup-meets-AR pulse rifle, matte charcoal gunmetal machined receiver with chamfered edges, full-length Picatinny rail, vented carbon-fiber handguard, fluted brushed stainless barrel with ported muzzle brake, armored low-profile holographic reflex sight, subtle teal glowing energy coil slots, curved mag, textured rubber stock buttpad, crisp strict flat side profile orthographic view, centered on pure solid flat #FFFFFF white studio background, zero shadows, AAA FPS hero weapon render"),
            ("mule_rover", 2304, "single complete rugged military sci-fi armored 4x4 tactical off-road scout rover buggy, matte olive-drab beveled armor plates, flared wheel fenders, thick tubular black steel external roll-cage, rooftop dual-barrel compact turret, bright LED roof light bar, chunky deep-tread knobby off-road tires on dark alloy rims, front bullbar with winch, rear spare tire and jerry cans, clean three-quarter front view, completely centered with wide white margins, isolated on pure solid flat #FFFFFF white studio background, zero ground shadow, AAA game vehicle asset render"),
        ]
        for name, seed, prompt in concepts:
            p = run_prompt(wf(prompt, NEG_CONCEPT, seed, 1024, 1024, f"aegis_p2_concept_{name}", steps=10, cfg=1.6))
            dst = OUT_CONCEPTS / f"{name}.png"
            shutil.copy2(p, dst)
            print(f"[concept] {dst.name} ({dst.stat().st_size // 1024} KB)")

    finally:
        proc.terminate()
        try:
            proc.wait(timeout=15)
        except subprocess.TimeoutExpired:
            proc.kill()
        print("[comfy-p2] ComfyUI stopped cleanly.")


if __name__ == "__main__":
    main()
