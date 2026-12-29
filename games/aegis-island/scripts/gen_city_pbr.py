#!/usr/bin/env python3
"""
Generates 5 photorealistic seamless 2K/1K/512 PBR material sets for the Aegis Living City
using local ComfyUI Z-Image-Turbo (Apache 2.0) on RTX 4090, processed into strictly opaque
RGB WebPs (A=255) matching the MaterialLibrary 3-map format:
  - <name>_albedo.webp  (sRGB diffuse with cavity AO baked softly)
  - <name>_detail.webp  (R=Sobel normal.x, G=Sobel normal.y, B=roughness)
  - <name>_mh.webp      (R=metalness, G=height, B=0)

Surfaces:
  - plaster       weathered coastal stucco/plaster with subtle peeling paint & damp streaks
  - brick         aged red-ochre clay brick masonry with lime mortar & soot weathering
  - corrugated    weathered galvanized corrugated tin roof sheet with rust streaks & seams
  - painted_wood  faded coastal painted timber planks with grain, knots & peeling flecks
  - cobble        worn volcanic stone market square cobbles with dusty joints & moss hints

Runs ComfyUI strictly on 127.0.0.1:8188 in the foreground and terminates it cleanly on exit.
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
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parent.parent
OUT_GEN = ROOT / "artifacts" / "city-pbr" / "generated"
OUT_TEX = ROOT / "public" / "assets" / "textures"

GPU_ROOT = Path.home() / ".local" / "share" / "ogs-local-gpu"
COMFY_DIR = GPU_ROOT / "src" / "comfyui"
COMFY_PY = GPU_ROOT / "venvs" / "comfyui" / "bin" / "python"
COMFY_URL = "http://127.0.0.1:8188"
COMFY_OUT = COMFY_DIR / "output"

MODEL = "z_image_turbo_bf16.safetensors"
CLIP = "qwen_3_4b.safetensors"
VAE = "ae.safetensors"

NEG_PBR = (
    "blurry, perspective, angled, horizon, shadows, vignette, border, frame, watermark, "
    "text, logo, studio lighting glare, cartoon, painted, doorway, window, brick arch"
)

# (name, prompt, seed, margin, normal_strength, rough_min, rough_max, metal_val, cav_strength, micro_amp)
CITY_SURFACES = [
    (
        "plaster",
        "seamless orthographic top-down PBR albedo texture of weathered coastal warm off-white lime plaster stucco wall, subtle trowel marks, tiny hairline cracks, faint ochre and salt dampness patches, flat even diffuse daylight, photorealistic scan, 8k",
        4101,
        0.05,
        2.6,
        0.74,
        0.95,
        0.0,
        0.34,
        0.048,
    ),
    (
        "brick",
        "seamless orthographic flat PBR albedo texture of aged red terracotta and muted ochre clay brick wall, horizontal running bond courses, recessed sandy grey lime mortar joints, chipped corners, subtle coastal grime and soot weathering, even diffuse light, photorealistic material scan, 8k",
        4102,
        0.04,
        4.1,
        0.72,
        0.94,
        0.0,
        0.46,
        0.055,
    ),
    (
        "corrugated",
        "seamless orthographic flat PBR albedo texture of weathered vertical corrugated galvanized steel tin sheet metal roof, parallel sinusoidal metal ridges, faint flaking faded teal-grey paint, light orange rust streaks along overlaps and screw lines, even diffuse daylight, photorealistic scan, 8k",
        4103,
        0.04,
        4.4,
        0.34,
        0.76,
        0.78,
        0.40,
        0.038,
    ),
    (
        "painted_wood",
        "seamless orthographic flat PBR albedo texture of weathered horizontal painted wood clapboard planks, peeling muted coastal blue-grey and warm raw cedar grain showing through, subtle knots, recessed plank seams, flat even diffuse daylight, photorealistic material scan, 8k",
        4104,
        0.04,
        3.2,
        0.64,
        0.90,
        0.0,
        0.38,
        0.045,
    ),
    (
        "cobble",
        "seamless orthographic top-down PBR albedo texture of worn volcanic basalt and warm sandstone cobblestone plaza paving blocks, fitted coursed stones, recessed dusty sandy mortar joints, faint green moss specks in crevices, even diffuse daylight, photorealistic scan, 8k",
        4105,
        0.04,
        4.2,
        0.58,
        0.92,
        0.0,
        0.46,
        0.055,
    ),
]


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


def wf(prompt: str, neg: str, seed: int, w: int, h: int, prefix: str, steps: int = 9, cfg: float = 1.4) -> dict:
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


def two_pass_seamless(rgb: np.ndarray, margin_frac: float, size: int) -> np.ndarray:
    h0, w0, _ = rgb.shape
    m = int(min(h0, w0) * margin_frac)
    if m > 0:
        rgb = rgb[m : h0 - m, m : w0 - m]
    img = Image.fromarray(rgb).resize((size, size), Image.Resampling.LANCZOS)
    f = np.array(img, dtype=np.float32)
    h, w, _ = f.shape
    mu = f.mean(axis=(0, 1), keepdims=True)
    sig = max(8.0, size * 0.09)
    low = np.stack([gaussian_filter(f[..., c], sigma=sig, mode="reflect") for c in range(3)], axis=-1)
    f = np.clip((f - low) * 0.94 + mu, 0.0, 255.0)
    tx = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    wx = np.clip(((0.5 - 0.5 * np.cos(2.0 * np.pi * tx))[None, :, None] - 0.08) / 0.84, 0.0, 1.0)
    wx = wx * wx * (3.0 - 2.0 * wx)
    sx = np.roll(f, w // 2, axis=1)
    f1 = mu + ((f - mu) * wx + (sx - mu) * (1.0 - wx)) / (np.sqrt(wx * wx + (1.0 - wx) ** 2) + 1e-6)
    ty = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    wy = np.clip(((0.5 - 0.5 * np.cos(2.0 * np.pi * ty))[:, None, None] - 0.08) / 0.84, 0.0, 1.0)
    wy = wy * wy * (3.0 - 2.0 * wy)
    sy = np.roll(f1, h // 2, axis=0)
    out = mu + ((f1 - mu) * wy + (sy - mu) * (1.0 - wy)) / (np.sqrt(wy * wy + (1.0 - wy) ** 2) + 1e-6)
    return np.clip(out, 0.0, 255.0).astype(np.uint8)


def add_micro_detail(rgb_u8: np.ndarray, amp: float, seed: int) -> np.ndarray:
    if amp <= 0:
        return rgb_u8
    f = rgb_u8.astype(np.float32) / 255.0
    h, w, _ = f.shape
    rng = np.random.default_rng(seed)
    n1 = rng.standard_normal((h, w)).astype(np.float32)
    clump = gaussian_filter(n1, sigma=1.8, mode="wrap") * 2.2
    grain = n1 * 0.42
    detail = (clump + grain) * amp * 0.35
    blur = np.stack([gaussian_filter(f[..., c], sigma=2.2, mode="wrap") for c in range(3)], axis=-1)
    sharp = f + (f - blur) * 0.55 + detail[..., None]
    return np.clip(sharp * 255.0, 0.0, 255.0).astype(np.uint8)


def derive_maps(
    seamless_rgb: np.ndarray,
    normal_strength: float,
    rough_min: float,
    rough_max: float,
    metal_val: float,
    cav_strength: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    f = seamless_rgb.astype(np.float32) / 255.0
    lum = 0.2126 * f[..., 0] + 0.7152 * f[..., 1] + 0.0722 * f[..., 2]
    lo, hi = np.percentile(lum, [2.0, 98.0])
    h = np.clip((lum - lo) / max(hi - lo, 1e-4), 0.0, 1.0)
    h_soft = gaussian_filter(h, sigma=1.0, mode="wrap")

    # Periodic Sobel normals
    tl = np.roll(np.roll(h_soft, 1, axis=0), 1, axis=1)
    t = np.roll(h_soft, 1, axis=0)
    tr = np.roll(np.roll(h_soft, 1, axis=0), -1, axis=1)
    l = np.roll(h_soft, 1, axis=1)
    r = np.roll(h_soft, -1, axis=1)
    bl = np.roll(np.roll(h_soft, -1, axis=0), 1, axis=1)
    b = np.roll(h_soft, -1, axis=0)
    br = np.roll(np.roll(h_soft, -1, axis=0), -1, axis=1)
    dx = (tl + 2.0 * l + bl - (tr + 2.0 * r + br)) * (normal_strength / 4.0)
    dy = (tl + 2.0 * t + tr - (bl + 2.0 * b + br)) * (normal_strength / 4.0)
    inv = 1.0 / np.sqrt(dx * dx + dy * dy + 1.0)
    nx = np.clip(dx * inv * 0.5 + 0.5, 0.0, 1.0)
    ny = np.clip(dy * inv * 0.5 + 0.5, 0.0, 1.0)

    # Roughness: higher in crevices, lower on raised worn ridges
    rough = np.clip(rough_max - h * (rough_max - rough_min), rough_min, rough_max)
    # Metalness modulated slightly by rust/grime darkness (low lum = rust/dirt = dielectric)
    if metal_val > 0.1:
        # Brighter galvanized ridges are metallic; dark orange rust streaks stay dielectric
        warm_rust = np.clip((f[..., 0] - f[..., 2]) * 2.8, 0.0, 1.0)
        metal = np.clip(metal_val * (1.0 - warm_rust * 0.85) * (0.65 + 0.35 * h), 0.0, 1.0)
    else:
        metal = np.zeros_like(h)

    # Soft baked cavity AO
    blur_ao = gaussian_filter(h, sigma=6.0, mode="wrap")
    ao = np.clip(1.0 - np.maximum(0.0, blur_ao - h) * cav_strength * 2.2, 0.55, 1.0)
    albedo = np.clip(f * ao[..., None] * 255.0, 0.0, 255.0).astype(np.uint8)
    detail = np.stack([nx * 255.0, ny * 255.0, rough * 255.0], axis=-1).clip(0, 255).astype(np.uint8)
    mh = np.stack([metal * 255.0, h * 255.0, np.zeros_like(h)], axis=-1).clip(0, 255).astype(np.uint8)
    return albedo, detail, mh


def save_webp(arr: np.ndarray, path: Path, quality: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(arr, mode="RGB").save(path, format="WEBP", quality=quality, method=4)


def main() -> int:
    OUT_GEN.mkdir(parents=True, exist_ok=True)
    if not COMFY_PY.exists():
        print(f"ERROR: ComfyUI python missing at {COMFY_PY}", file=sys.stderr)
        return 1

    env = os.environ.copy()
    proc = subprocess.Popen(
        [str(COMFY_PY), "main.py", "--listen", "127.0.0.1", "--port", "8188", "--disable-auto-launch"],
        cwd=str(COMFY_DIR),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        print("Starting local ComfyUI Z-Image-Turbo server...")
        wait_ready(120.0)
        print("ComfyUI ready. Generating 5 city architectural PBR base scans...")
        for idx, (name, prompt, seed, margin, nstr, rmin, rmax, mval, cav, micro) in enumerate(CITY_SURFACES):
            raw_path = OUT_GEN / f"raw_{name}.png"
            if not raw_path.exists():
                t0 = time.time()
                out_img = run_prompt(wf(prompt, NEG_PBR, seed, 1024, 1024, f"aegis_city_{name}"))
                shutil.copy2(out_img, raw_path)
                print(f"  [{idx+1}/{len(CITY_SURFACES)}] generated {raw_path.name} in {time.time() - t0:.1f}s")
            else:
                print(f"  [{idx+1}/{len(CITY_SURFACES)}] reusing {raw_path.name}")

            rgb = np.array(Image.open(raw_path).convert("RGB"))
            # 2K Ultra, 1K High, 512 Med/Low
            for tier, size, q in [("2k", 2048, 86), ("1k", 1024, 88), ("512", 512, 86)]:
                sm = two_pass_seamless(rgb, margin, size)
                if size >= 1024:
                    sm = add_micro_detail(sm, micro, seed + size)
                alb, det, mh = derive_maps(sm, nstr * (size / 1024.0 if size > 1024 else 1.0), rmin, rmax, mval, cav)
                save_webp(alb, OUT_TEX / tier / f"{name}_albedo.webp", q)
                save_webp(det, OUT_TEX / tier / f"{name}_detail.webp", q)
                save_webp(mh, OUT_TEX / tier / f"{name}_mh.webp", q)
            print(f"    -> exported 2k/1k/512 opaque WebP PBR maps for '{name}'")
        print("Done generating all city PBR textures!")
        return 0
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    raise SystemExit(main())
