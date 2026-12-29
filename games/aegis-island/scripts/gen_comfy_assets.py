#!/usr/bin/env python3
"""
Headless ComfyUI generator for Isle of Aegis super-HQ photorealistic PBR materials
and hero 3D concept renders. Starts ComfyUI strictly on 127.0.0.1:8188 inside this
foreground process and terminates it cleanly on exit.

Models (both Apache-2.0, .safetensors):
  - z_image_turbo_bf16.safetensors (Comfy-Org/Z-Image-Turbo @ 6fc90a3b1b653e935a0d175e260736de25b84df5)
  - qwen_3_4b.safetensors (Qwen3 4B text encoder)
  - ae.safetensors (Z-Image VAE)
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parent.parent
OUT_GEN = ROOT / "artifacts" / "comfy-hq" / "generated"
OUT_TEX = ROOT / "public" / "assets" / "textures"
OUT_CONCEPTS = ROOT / "artifacts" / "comfy-hq" / "concepts"

GPU_ROOT = Path.home() / ".local" / "share" / "ogs-local-gpu"
COMFY_DIR = GPU_ROOT / "src" / "comfyui"
COMFY_PY = GPU_ROOT / "venvs" / "comfyui" / "bin" / "python"
COMFY_HOST = "127.0.0.1"
COMFY_PORT = 8188
COMFY_URL = f"http://{COMFY_HOST}:{COMFY_PORT}"
COMFY_OUT = COMFY_DIR / "output"

MODEL_INFO = {
    "diffusion_model": "z_image_turbo_bf16.safetensors",
    "hf_repo": "Comfy-Org/Z-Image-Turbo",
    "revision": "6fc90a3b1b653e935a0d175e260736de25b84df5",
    "license": "Apache-2.0",
    "text_encoder": "qwen_3_4b.safetensors",
    "vae": "ae.safetensors",
    "loras": [],
}

# Seamless photorealistic PBR material prompts + physical calibration.
# Format: (seed, prompt, normal_strength, rough_min, rough_max, metal_val, cav_strength)
PBR_MATERIALS: dict[str, tuple[int, str, float, float, float, float, float]] = {
    "jungle": (
        1011,
        "photogrammetry orthographic top-down seamless tileable ground texture scan of lush tropical rainforest floor, rich dark damp humus soil, dense overlapping fallen tropical leaves, soft velvet emerald green moss patches, fine twigs and small dark volcanic pebbles, completely flat even overcast lighting, zero harsh shadows, ultra sharp 8k PBR albedo scan",
        3.2, 0.58, 0.94, 0.0, 0.42,
    ),
    "sand": (
        1022,
        "photogrammetry orthographic top-down seamless tileable ground texture scan of natural tropical volcanic beach sand and coastal dirt, fine warm beige-tan mineral sand grains, subtle natural wind-blown micro-texture, tiny pale coral shell flecks and fine dark basalt specks, completely flat even overcast lighting, zero wavy lines, zero repeating stripes, zero harsh shadows, ultra sharp 8k PBR albedo scan",
        1.8, 0.80, 0.96, 0.0, 0.25,
    ),
    "basalt": (
        1033,
        "photogrammetry orthographic top-down seamless tileable rock texture scan of real dark volcanic basalt cliff face, jagged natural igneous fractured stone strata, fine porous vesicular pits, subtle mineral rust and charcoal grey tonal variation, organic irregular rock fissures, completely NOT hexagonal, NOT cobblestones, NOT geometric cells, flat even overcast lighting, zero harsh shadows, ultra sharp 8k PBR albedo scan",
        4.2, 0.62, 0.92, 0.02, 0.48,
    ),
    "cave_rock": (
        1044,
        "photogrammetry orthographic top-down seamless tileable rock texture scan of damp subterranean volcanic cavern slate and basalt wall, layered dark charcoal-blue wet stone strata, subtle pale calcite mineral seepage streaks, micro-fractures and natural eroded crevices, NOT cobblestones, NOT Voronoi tiles, flat even diffuse lighting, ultra sharp 8k PBR albedo scan",
        4.0, 0.32, 0.76, 0.02, 0.50,
    ),
    "concrete": (
        1055,
        "photogrammetry orthographic flat front seamless tileable material scan of weathered brutalist architectural cast concrete wall, subtle formwork panel grain, faint vertical rain streaks, fine aggregate pits, delicate hairline cracks, muted cool neutral grey cement tone, flat even overcast lighting, zero perspective, ultra sharp 8k PBR albedo scan",
        2.6, 0.72, 0.93, 0.0, 0.35,
    ),
    "asphalt": (
        1066,
        "photogrammetry orthographic top-down seamless tileable road texture scan of weathered dark tarmac asphalt surface, fine crushed granite aggregate stone grit, subtle worn aggregate sheen, tiny hairline tar cracks, muted charcoal grey road tone, flat even overcast lighting, zero lane lines, zero perspective, ultra sharp 8k PBR albedo scan",
        2.4, 0.60, 0.88, 0.0, 0.30,
    ),
    "ash": (
        1077,
        "photogrammetry orthographic top-down seamless tileable ground texture scan of dark volcanic tephra ash and fine black scoria cinders, tiny porous pumice grit, subtle oxidized rust-iron mineral flecks, natural uneven volcanic soil, flat even overcast lighting, zero harsh shadows, ultra sharp 8k PBR albedo scan",
        3.0, 0.82, 0.96, 0.0, 0.40,
    ),
    "metal": (
        1088,
        "photogrammetry orthographic flat seamless tileable texture scan of weathered brushed industrial steel plating, subtle satin directional metal grain, faint dark oxidation patina and fine micro-scratches, riveted architectural panel seams, neutral mid-grey gunmetal steel tone, flat even studio lighting, ultra sharp 8k PBR albedo scan",
        2.2, 0.24, 0.52, 0.90, 0.32,
    ),
    "stone": (
        1099,
        "photogrammetry orthographic flat seamless tileable texture scan of ancient weathered volcanic cut ashlar stone blocks covered in patches of lush dark tropical moss in crevices, rough pitted basalt masonry, flat even overcast lighting, zero perspective, ultra sharp 8k PBR albedo scan",
        3.8, 0.72, 0.94, 0.0, 0.46,
    ),
    "gunmetal": (
        1111,
        "photogrammetry orthographic flat seamless tileable texture scan of precision CNC-machined dark anodized gunmetal weapon steel, ultra fine brushed linear directional sheen, subtle oil-rubbed edge patina, micro-milled steel grain, neutral dark metallic charcoal grey, flat even studio lighting, ultra sharp 8k PBR albedo scan",
        1.6, 0.20, 0.42, 0.94, 0.22,
    ),
    "titanium": (
        1122,
        "photogrammetry orthographic flat seamless tileable texture scan of brushed aerospace titanium alloy armor plate, fine satin cross-brushed metallic surface, delicate micro-scratches and faint panel seam lines, cool silver-grey alloy tone, flat even studio lighting, ultra sharp 8k PBR albedo scan",
        1.5, 0.22, 0.46, 0.92, 0.22,
    ),
    "carbon": (
        1133,
        "photogrammetry orthographic flat seamless tileable texture scan of crisp aerospace 2x2 diagonal twill carbon fiber weave under clear satin resin coat, sharp woven dark graphite filaments, flat even studio lighting, ultra sharp 8k PBR albedo scan",
        1.8, 0.16, 0.38, 0.25, 0.20,
    ),
    "fabric": (
        1144,
        "photogrammetry orthographic flat seamless tileable texture scan of tactical military ballistic Cordura ripstop nylon weave fabric, crisp fine woven grid threads, dark slate charcoal matte textile, flat even studio lighting, ultra sharp 8k PBR albedo scan",
        2.2, 0.76, 0.94, 0.0, 0.28,
    ),
    "rubber": (
        1155,
        "photogrammetry orthographic flat seamless tileable texture scan of dark vulcanized matte industrial grip rubber surface, fine micro-pebbled elastomer grain, deep charcoal black tone, flat even studio lighting, ultra sharp 8k PBR albedo scan",
        2.0, 0.74, 0.92, 0.0, 0.26,
    ),
    "leather": (
        1166,
        "photogrammetry orthographic flat seamless tileable texture scan of fine dark charcoal pebbled automotive cockpit leather, natural organic supple grain creases, flat even studio lighting, ultra sharp 8k PBR albedo scan",
        1.8, 0.42, 0.68, 0.0, 0.24,
    ),
    "palm_bark": (
        1177,
        "photogrammetry orthographic flat seamless tileable texture scan of real natural coconut palm tree bark, warm weathered grey-brown fibrous trunk with subtle natural horizontal leaf-scar rings, dry organic wood fibers and fine lichen flecks, NOT orange, NOT striped, flat even overcast lighting, ultra sharp 8k PBR albedo scan",
        3.2, 0.80, 0.95, 0.0, 0.40,
    ),
    "lava_crust": (
        1188,
        "photogrammetry orthographic top-down seamless tileable texture scan of cooled ropy Hawaiian pahoehoe volcanic basalt lava crust, glossy obsidian black wrinkled flow folds, vesicular pores, fine charcoal ash dust in crevices, zero bright yellow flames, subtle deep ember-dark stone, flat even diffuse lighting, ultra sharp 8k PBR albedo scan",
        3.8, 0.28, 0.68, 0.05, 0.45,
    ),
}

# Botanical alpha cutouts (512x1024 white background -> crisp RGBA cutout)
FOLIAGE_CUTOUTS: dict[str, tuple[int, int, int, str]] = {
    "palm_frond": (
        2011, 512, 1024,
        "isolated single photorealistic lush tropical coconut palm tree frond leaf pointing straight up, centered vertically, dense rich deep emerald green overlapping sword leaflets along a sturdy olive-yellow central stem, botanical photography specimen on pure solid #FFFFFF white background, full frond visible inside frame with clean margins, even bright studio light, ultra sharp leaf veins, no pot, no trunk, no shadow",
    ),
    "fern_frond": (
        2022, 512, 1024,
        "isolated single photorealistic lush tropical sword fern frond leaf pointing straight up, centered vertically, rich deep forest green serrated leaflets tapering gracefully to the tip along a dark stem, botanical photography specimen on pure solid #FFFFFF white background, full frond visible inside frame with clean margins, even bright studio light, ultra sharp detail, no shadow",
    ),
}

# Hero 3D asset studio concepts for TRELLIS.2-4B reconstruction (1024x1024 neutral grey backdrop)
HERO_CONCEPTS: dict[str, tuple[int, str]] = {
    "boulder_volcanic": (
        3011,
        "single photorealistic jagged dark volcanic basalt boulder formation, sharp angular fractured igneous rock planes, rugged weathered texture, faint moss dust in top crevices, centered 3/4 product photography shot on plain solid neutral light grey studio background #b8b8b8, even soft studio lighting, no ground plane, no floor shadow, no text, Unreal Engine 5 photogrammetry asset",
    ),
    "cave_crystal": (
        3022,
        "single photorealistic cluster of natural sharp translucent cyan-teal and deep amethyst quartz mineral crystals erupting from a dark wet basalt stone base, crisp faceted crystal prisms, internal refraction, centered 3/4 studio shot on plain solid neutral dark grey studio background #808080, even soft studio lighting, no floor shadow, no text, AAA game asset render",
    ),
    "aegis_drone": (
        3033,
        "single photorealistic sci-fi tactical military hunter-killer surveillance drone, sleek angular matte dark gunmetal and brushed titanium carapace, recessed cyan optical sensor lens, armored shroud vents, compact hovering fuselage without thin blurry wires, centered 3/4 studio product render on plain solid neutral light grey studio background #b8b8b8, soft even lighting, no floor shadow, no text, hard-surface AAA game asset",
    ),
    "aegis_crate": (
        3044,
        "single photorealistic rugged sci-fi military tactical supply crate case, beveled reinforced matte olive-slate polymer shell, titanium corner bumpers, heavy latches, recessed carrying handles, subtle yellow-amber hazard stencil markings, centered 3/4 product photography shot on plain solid neutral light grey background #b8b8b8, even soft studio lighting, no floor shadow, no text, AAA game asset",
    ),
    "aegis_relay": (
        3055,
        "single photorealistic futuristic tall armored sci-fi communications relay monolith pylon, brutalist beveled dark titanium and slate concrete base, recessed cooling fins, vertical glowing cyan-teal energy core slit, radar mast fins at crown, centered 3/4 studio render on plain solid neutral light grey background #b8b8b8, even soft lighting, no floor shadow, no text, AAA game asset",
    ),
    "resistance_commander": (
        3066,
        "full body A-pose photorealistic sci-fi female resistance commander soldier character, athletic realistic proportions, wearing weathered olive-drab tactical jacket with dark ceramic chest armor plate, utility belt, cargo pants, rugged leather combat boots, dark headset goggles resting on forehead, calm determined face, centered straight-on front view standing with arms angled slightly away from body, plain solid neutral light grey studio background #b8b8b8, even flat studio lighting, zero ground shadow, no weapon in hands, no text, AAA game character asset",
    ),
}

NEG_PBR = "perspective, horizon, sky, shadows, sunlight beams, people, text, watermark, logo, blurry, lowres, cartoon, stylized, painted, hexagonal tiles, cobblestone grid, checkerboard, sine waves, stripes, Vignette, border frame"
NEG_CONCEPT = "blurry, watermark, logo, text, cropped, cut off, multiple objects, cluttered background, harsh cast shadow, floor reflection, cartoon, anime, stylized, plastic toy, clay, low poly"


def wait_comfy(timeout: float = 120.0) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urllib.request.urlopen(f"{COMFY_URL}/system_stats", timeout=3) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.6)
    raise RuntimeError(f"ComfyUI failed to start on {COMFY_URL} within {timeout}s")


def run_prompt(workflow: dict, timeout: float = 240.0) -> Path:
    data = json.dumps({"prompt": workflow}).encode("utf-8")
    req = urllib.request.Request(f"{COMFY_URL}/prompt", data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        res = json.loads(r.read().decode("utf-8"))
    pid = res["prompt_id"]
    t0 = time.time()
    while time.time() - t0 < timeout:
        with urllib.request.urlopen(f"{COMFY_URL}/history/{pid}", timeout=15) as r:
            hist = json.loads(r.read().decode("utf-8"))
        if pid in hist:
            entry = hist[pid]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise RuntimeError(f"ComfyUI prompt failed: {json.dumps(status)}")
            outputs = entry.get("outputs", {})
            for node_out in outputs.values():
                imgs = node_out.get("images")
                if imgs:
                    img = imgs[0]
                    sub = img.get("subfolder", "")
                    fn = img["filename"]
                    p = COMFY_OUT / sub / fn if sub else COMFY_OUT / fn
                    if p.exists():
                        return p
        time.sleep(0.4)
    raise RuntimeError(f"ComfyUI prompt {pid} timed out after {timeout}s")


def z_image_workflow(prompt: str, negative: str, seed: int, width: int, height: int, prefix: str, steps: int = 9, cfg: float = 1.5) -> dict:
    return {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": MODEL_INFO["diffusion_model"], "weight_dtype": "default"}},
        "2": {"class_type": "CLIPLoader", "inputs": {"clip_name": MODEL_INFO["text_encoder"], "type": "qwen_image", "device": "default"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": MODEL_INFO["vae"]}},
        "5": {"class_type": "EmptyLatentImage", "inputs": {"width": width, "height": height, "batch_size": 1}},
        "6": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["2", 0]}},
        "7": {"class_type": "CLIPTextEncode", "inputs": {"text": negative, "clip": ["2", 0]}},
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


def make_seamless_variance_preserving(rgb: np.ndarray) -> np.ndarray:
    """
    Create a genuinely seamless tile with zero visible border seams and minimal blur/ghosting:
    uses variance-preserving offset blend with low-frequency illumination leveling first.
    """
    h, w, _ = rgb.shape
    f = rgb.astype(np.float32)

    # Remove broad uneven lighting gradient while preserving local color & texture contrast.
    mean_col = f.mean(axis=(0, 1), keepdims=True)
    low = np.stack([gaussian_filter(f[..., c], sigma=min(h, w) * 0.14, mode="reflect") for c in range(3)], axis=-1)
    f = (f - low) * 0.92 + mean_col
    f = np.clip(f, 0.0, 255.0)

    # Dual half-shifted crossfade using smooth diamond weight mask (variance-preserving).
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    dx = np.abs((x / w) - 0.5) * 2.0  # 0 at center, 1 at border
    dy = np.abs((y / h) - 0.5) * 2.0
    # Smooth transition zone around the border.
    wx = np.clip((1.0 - dx) / 0.34, 0.0, 1.0)
    wy = np.clip((1.0 - dy) / 0.34, 0.0, 1.0)
    wx = wx * wx * (3.0 - 2.0 * wx)
    wy = wy * wy * (3.0 - 2.0 * wy)
    mask = (wx * wy)[..., None]

    shifted = np.roll(np.roll(f, h // 2, axis=0), w // 2, axis=1)
    # Preserve variance across blend band: (a - mu)*w + (b - mu)*(1-w) / sqrt(w^2 + (1-w)^2) + mu
    mu = f.mean(axis=(0, 1), keepdims=True)
    denom = np.sqrt(mask * mask + (1.0 - mask) * (1.0 - mask)) + 1e-6
    out = mu + ((f - mu) * mask + (shifted - mu) * (1.0 - mask)) / denom
    return np.clip(out, 0.0, 255.0).astype(np.uint8)


def derive_pbr_maps(
    seamless_rgb: np.ndarray,
    normal_strength: float,
    rough_min: float,
    rough_max: float,
    metal_val: float,
    cav_strength: float,
) -> tuple[np.ndarray, np.ndarray]:
    """
    Pack into the engine's efficient 2-texture PBR format:
      albedo RGBA: RGB = cavity-AO-tinted sRGB diffuse albedo, A = normalized height
      detail RGBA: R/G = wrapping Sobel normal.xy, B = roughness, A = metalness
    """
    f = seamless_rgb.astype(np.float32) / 255.0
    lum = 0.2126 * f[..., 0] + 0.7152 * f[..., 1] + 0.0722 * f[..., 2]

    # Build multi-scale wrapping height map from luminance + high-pass relief.
    lo = gaussian_filter(lum, sigma=18.0, mode="wrap")
    mid = gaussian_filter(lum, sigma=4.0, mode="wrap")
    fine = lum - gaussian_filter(lum, sigma=1.5, mode="wrap")
    height = 0.45 * lum + 0.35 * (mid - lo + 0.5) + 0.20 * (fine + 0.5)
    p5, p95 = np.percentile(height, [3, 97])
    height = np.clip((height - p5) / max(p95 - p5, 1e-4), 0.0, 1.0)

    # Wrapping 3x3 Sobel normal derivation.
    h_n = height
    tl = np.roll(np.roll(h_n, 1, axis=0), 1, axis=1)
    t = np.roll(h_n, 1, axis=0)
    tr = np.roll(np.roll(h_n, 1, axis=0), -1, axis=1)
    l = np.roll(h_n, 1, axis=1)
    r = np.roll(h_n, -1, axis=1)
    bl = np.roll(np.roll(h_n, -1, axis=0), 1, axis=1)
    b = np.roll(h_n, -1, axis=0)
    br = np.roll(np.roll(h_n, -1, axis=0), -1, axis=1)

    s = normal_strength * (h_n.shape[0] / 512.0) * 0.48
    nx = (tl + 2.0 * l + bl - (tr + 2.0 * r + br)) * s
    ny = (tl + 2.0 * t + tr - (bl + 2.0 * b + br)) * s
    nz = np.ones_like(nx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    nx = nx * inv * 0.5 + 0.5
    ny = ny * inv * 0.5 + 0.5

    # Local cavity AO baked softly into albedo crevices.
    local_avg = gaussian_filter(height, sigma=6.0, mode="wrap")
    ao = np.clip(1.0 - np.maximum(0.0, local_avg - height) * cav_strength * 2.2, 0.48, 1.0)
    alb_rgb = np.clip(f * ao[..., None], 0.0, 1.0)

    # Calibrated roughness: recesses rougher, polished high points smoother.
    rough = np.clip(rough_max - (rough_max - rough_min) * height, 0.04, 1.0)
    metal = np.full_like(height, metal_val)
    if metal_val > 0.5:
        # Grime/crevices slightly less metallic.
        metal = np.clip(metal_val - (1.0 - ao) * 0.35, 0.2, 1.0)

    albedo_rgba = np.dstack([alb_rgb, height])
    detail_rgba = np.dstack([nx, ny, rough, metal])
    return (
        np.clip(albedo_rgba * 255.0 + 0.5, 0, 255).astype(np.uint8),
        np.clip(detail_rgba * 255.0 + 0.5, 0, 255).astype(np.uint8),
    )


def cutout_white_bg(rgb: np.ndarray) -> np.ndarray:
    """Clean white/near-white studio backdrop alpha removal for botanical foliage fronds."""
    f = rgb.astype(np.float32) / 255.0
    mx = f.max(axis=-1)
    mn = f.min(axis=-1)
    sat = np.where(mx > 1e-4, (mx - mn) / mx, 0.0)
    lum = 0.2126 * f[..., 0] + 0.7152 * f[..., 1] + 0.0722 * f[..., 2]
    # Pure white background has high luminance and very low saturation.
    bg = np.clip((lum - 0.74) / 0.16, 0.0, 1.0) * np.clip((0.20 - sat) / 0.14, 0.0, 1.0)
    # Green vegetation strongly stays opaque.
    green_dom = np.clip((f[..., 1] - np.maximum(f[..., 0], f[..., 2]) * 0.85) / 0.10, 0.0, 1.0)
    alpha = np.clip(1.0 - bg * (1.0 - green_dom * 0.92), 0.0, 1.0)
    # Trim faint alpha haze.
    alpha = np.where(alpha <= 0.10, 0.0, np.clip((alpha - 0.10) / 0.85, 0.0, 1.0))
    # Remove white fringe by darkening edges subtly toward deep foliage green.
    edge = np.clip((0.9 - alpha) * 2.0, 0.0, 1.0) * (alpha > 0)
    rgb_clean = f.copy()
    rgb_clean[..., 0] *= 1.0 - 0.45 * edge
    rgb_clean[..., 1] *= 1.0 - 0.18 * edge
    rgb_clean[..., 2] *= 1.0 - 0.48 * edge
    return np.clip(np.dstack([rgb_clean, alpha]) * 255.0 + 0.5, 0, 255).astype(np.uint8)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> None:
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    OUT_GEN.mkdir(parents=True, exist_ok=True)
    OUT_TEX.mkdir(parents=True, exist_ok=True)
    (OUT_TEX / "1k").mkdir(parents=True, exist_ok=True)
    (OUT_TEX / "512").mkdir(parents=True, exist_ok=True)
    OUT_CONCEPTS.mkdir(parents=True, exist_ok=True)

    print(f"[comfy-hq] Starting headless ComfyUI on {COMFY_URL} ...", flush=True)
    log_path = OUT_GEN / "comfyui.log"
    with log_path.open("w") as logf:
        proc = subprocess.Popen(
            [str(COMFY_PY), "main.py", "--listen", COMFY_HOST, "--port", str(COMFY_PORT), "--disable-auto-launch"],
            cwd=str(COMFY_DIR),
            stdout=logf,
            stderr=subprocess.STDOUT,
            env={**os.environ, "PYTHONUNBUFFERED": "1"},
        )
        try:
            wait_comfy(120.0)
            print("[comfy-hq] ComfyUI ready.", flush=True)
            manifest = {
                "model": MODEL_INFO,
                "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "textures": {},
                "foliage": {},
                "concepts": {},
            }

            if mode in ("all", "textures"):
                for name, (seed, prompt, n_str, r_min, r_max, metal, cav) in PBR_MATERIALS.items():
                    raw_path = OUT_GEN / f"raw_{name}.png"
                    if not raw_path.exists() or os.environ.get("REGEN") == "1":
                        t0 = time.time()
                        wf = z_image_workflow(prompt, NEG_PBR, seed, 1024, 1024, f"aegis_pbr_{name}", steps=9, cfg=1.5)
                        out_p = run_prompt(wf)
                        shutil.copy2(out_p, raw_path)
                        print(f"[comfy-hq] PBR {name}: generated in {time.time() - t0:.1f}s", flush=True)
                    else:
                        print(f"[comfy-hq] PBR {name}: reusing cached {raw_path.name}", flush=True)

                    rgb = np.array(Image.open(raw_path).convert("RGB"))
                    seamless = make_seamless_variance_preserving(rgb)
                    Image.fromarray(seamless).save(OUT_GEN / f"seamless_{name}.png")
                    alb_1k, det_1k = derive_pbr_maps(seamless, n_str, r_min, r_max, metal, cav)

                    # Export 1K tier (Ultra/High) and 512 tier (Medium/Low).
                    alb_1k_path = OUT_TEX / "1k" / f"{name}_albedo.webp"
                    det_1k_path = OUT_TEX / "1k" / f"{name}_detail.webp"
                    Image.fromarray(alb_1k, mode="RGBA").save(alb_1k_path, format="WEBP", quality=90, method=6)
                    Image.fromarray(det_1k, mode="RGBA").save(det_1k_path, format="WEBP", lossless=True, method=4)

                    alb_512 = Image.fromarray(alb_1k, mode="RGBA").resize((512, 512), Image.Resampling.LANCZOS)
                    det_512 = Image.fromarray(det_1k, mode="RGBA").resize((512, 512), Image.Resampling.LANCZOS)
                    alb_512_path = OUT_TEX / "512" / f"{name}_albedo.webp"
                    det_512_path = OUT_TEX / "512" / f"{name}_detail.webp"
                    alb_512.save(alb_512_path, format="WEBP", quality=86, method=6)
                    det_512.save(det_512_path, format="WEBP", quality=92, method=6)

                    # Measure border wraparound continuity vs interior gradient.
                    sf = seamless.astype(np.float32)
                    seam_x = float(np.abs(sf[:, 0] - sf[:, -1]).mean())
                    inner_x = float(np.abs(sf[:, 1:] - sf[:, :-1]).mean()) + 1e-4
                    seam_y = float(np.abs(sf[0, :] - sf[-1, :]).mean())
                    inner_y = float(np.abs(sf[1:, :] - sf[:-1, :]).mean()) + 1e-4

                    manifest["textures"][name] = {
                        "seed": seed,
                        "prompt": prompt,
                        "seam_ratio_x": round(seam_x / inner_x, 3),
                        "seam_ratio_y": round(seam_y / inner_y, 3),
                        "files": {
                            "1k_albedo": str(alb_1k_path.relative_to(ROOT)),
                            "1k_detail": str(det_1k_path.relative_to(ROOT)),
                            "512_albedo": str(alb_512_path.relative_to(ROOT)),
                            "512_detail": str(det_512_path.relative_to(ROOT)),
                        },
                        "bytes_1k": alb_1k_path.stat().st_size + det_1k_path.stat().st_size,
                        "bytes_512": alb_512_path.stat().st_size + det_512_path.stat().st_size,
                        "sha256_1k_albedo": sha256_file(alb_1k_path),
                    }
                    print(
                        f"  -> {name}: seam_x={seam_x/inner_x:.2f} seam_y={seam_y/inner_y:.2f} "
                        f"1k={(alb_1k_path.stat().st_size + det_1k_path.stat().st_size)/1024:.0f}KB",
                        flush=True,
                    )

            if mode in ("all", "foliage"):
                for name, (seed, w, h, prompt) in FOLIAGE_CUTOUTS.items():
                    raw_path = OUT_GEN / f"raw_{name}.png"
                    if not raw_path.exists() or os.environ.get("REGEN") == "1":
                        t0 = time.time()
                        wf = z_image_workflow(prompt, NEG_CONCEPT, seed, w, h, f"aegis_foliage_{name}", steps=10, cfg=1.5)
                        out_p = run_prompt(wf)
                        shutil.copy2(out_p, raw_path)
                        print(f"[comfy-hq] Foliage {name}: generated in {time.time() - t0:.1f}s", flush=True)
                    rgba = cutout_white_bg(np.array(Image.open(raw_path).convert("RGB")))
                    out_p = OUT_TEX / f"{name}.webp"
                    Image.fromarray(rgba, mode="RGBA").save(out_p, format="WEBP", quality=92, method=6)
                    Image.fromarray(rgba, mode="RGBA").save(OUT_GEN / f"{name}_cutout.png")
                    manifest["foliage"][name] = {
                        "seed": seed,
                        "prompt": prompt,
                        "file": str(out_p.relative_to(ROOT)),
                        "bytes": out_p.stat().st_size,
                        "sha256": sha256_file(out_p),
                    }
                    print(f"  -> {name}: {out_p.stat().st_size/1024:.0f}KB", flush=True)

            if mode in ("all", "concepts"):
                for name, (seed, prompt) in HERO_CONCEPTS.items():
                    cp = OUT_CONCEPTS / f"{name}.png"
                    if not cp.exists() or os.environ.get("REGEN") == "1":
                        t0 = time.time()
                        wf = z_image_workflow(prompt, NEG_CONCEPT, seed, 1024, 1024, f"aegis_concept_{name}", steps=11, cfg=1.5)
                        out_p = run_prompt(wf)
                        shutil.copy2(out_p, cp)
                        print(f"[comfy-hq] Concept {name}: generated in {time.time() - t0:.1f}s", flush=True)
                    manifest["concepts"][name] = {
                        "seed": seed,
                        "prompt": prompt,
                        "file": str(cp.relative_to(ROOT)),
                        "sha256": sha256_file(cp),
                    }

            manifest_path = OUT_GEN / "manifest.json"
            manifest_path.write_text(json.dumps(manifest, indent=2))
            total_1k = sum(v["bytes_1k"] for v in manifest["textures"].values())
            total_512 = sum(v["bytes_512"] for v in manifest["textures"].values())
            print(
                f"[comfy-hq] DONE. 1K textures={total_1k/1024/1024:.2f}MB, "
                f"512 textures={total_512/1024/1024:.2f}MB -> {manifest_path}",
                flush=True,
            )
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
            print("[comfy-hq] ComfyUI stopped.", flush=True)


if __name__ == "__main__":
    main()
