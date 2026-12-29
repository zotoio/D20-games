#!/usr/bin/env python3
"""
Pass-2 PBR seamless texture processor for Isle of Aegis.
Outputs strictly opaque RGB WebPs (A=255) per surface across tiers:
  - 4k/   (4096x4096, Q82) for 8 hero terrain & weapon sets (Ultra hero)
  - 2k/   (2048x2048, Q86) for all 19 surfaces (Ultra default)
  - 1k/   (1024x1024, Q88) for High fallback
  - 512/  (512x512,   Q86) for Medium/Low fallback

Adds synthesized multi-octave micro-relief grain when upscaling to 2K/4K so surfaces
remain crisp at close FPS inspection rather than blurry bilinear upscales.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parent.parent
GEN_DIR = ROOT / "artifacts" / "comfy-hq" / "generated"
OUT_TEX = ROOT / "public" / "assets" / "textures"

HERO_4K = {
    "jungle",
    "sand",
    "basalt",
    "cave_rock",
    "lava_crust",
    "gunmetal",
    "carbon",
    "titanium",
}

# (crop_margin_frac, normal_strength, rough_min, rough_max, metal_val, cav_strength, micro_amp)
SPECS: dict[str, tuple[float, float, float, float, float, float, float]] = {
    "jungle": (0.04, 3.4, 0.58, 0.94, 0.0, 0.38, 0.055),
    "sand": (0.04, 1.8, 0.84, 0.96, 0.0, 0.24, 0.045),
    "basalt": (0.04, 4.4, 0.60, 0.92, 0.02, 0.46, 0.065),
    "cave_rock": (0.04, 4.2, 0.28, 0.68, 0.02, 0.48, 0.060),
    "concrete": (0.08, 2.5, 0.72, 0.93, 0.0, 0.32, 0.045),
    "asphalt": (0.04, 2.6, 0.54, 0.86, 0.0, 0.30, 0.050),
    "ash": (0.04, 3.0, 0.84, 0.96, 0.0, 0.38, 0.055),
    "metal": (0.10, 2.0, 0.22, 0.48, 0.90, 0.28, 0.032),
    "stone": (0.06, 3.8, 0.70, 0.94, 0.0, 0.42, 0.055),
    "gunmetal": (0.10, 1.5, 0.18, 0.38, 0.94, 0.22, 0.028),
    "titanium": (0.10, 1.4, 0.20, 0.42, 0.92, 0.20, 0.025),
    "carbon": (0.08, 2.0, 0.14, 0.34, 0.28, 0.22, 0.024),
    "fabric": (0.06, 2.4, 0.78, 0.94, 0.0, 0.28, 0.048),
    "rubber": (0.06, 2.2, 0.76, 0.92, 0.0, 0.26, 0.042),
    "leather": (0.06, 1.9, 0.42, 0.66, 0.0, 0.24, 0.036),
    "palm_bark": (0.05, 3.4, 0.78, 0.95, 0.0, 0.40, 0.055),
    "lava_crust": (0.04, 4.0, 0.26, 0.68, 0.04, 0.44, 0.055),
    "burlap": (0.04, 3.2, 0.80, 0.96, 0.0, 0.36, 0.055),
    "olive_armor": (0.06, 1.8, 0.38, 0.66, 0.26, 0.28, 0.034),
}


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


def add_tileable_micro_detail(rgb_u8: np.ndarray, amp: float, seed: int) -> np.ndarray:
    """Adds deterministic periodic fine pore/grit relief so 2K/4K maps read razor-sharp up close."""
    if amp <= 0:
        return rgb_u8
    f = rgb_u8.astype(np.float32) / 255.0
    h, w, _ = f.shape
    rng = np.random.default_rng(seed)
    n1 = rng.standard_normal((h, w)).astype(np.float32)
    # Periodic wrap-mode smoothing for natural stone/grain clumps + sharp single-pixel grit
    clump = gaussian_filter(n1, sigma=1.8, mode="wrap") * 2.2
    grain = n1 * 0.42
    detail = (clump + grain) * amp * 0.35
    # Sharpen existing mid-frequency edges slightly (unsharp mask, wrap-mode)
    blur = np.stack([gaussian_filter(f[..., c], sigma=2.2, mode="wrap") for c in range(3)], axis=-1)
    sharp = f + (f - blur) * 0.55 + detail[..., None]
    return np.clip(sharp * 255.0, 0.0, 255.0).astype(np.uint8)


def derive_three_opaque_maps(
    seamless_rgb: np.ndarray,
    normal_strength: float,
    rough_min: float,
    rough_max: float,
    metal_val: float,
    cav_strength: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Returns 3 strictly opaque RGB uint8 arrays:
      - albedo: sRGB diffuse with cavity AO baked subtly
      - detail: R=Sobel normal.x, G=Sobel normal.y, B=roughness
      - mh:     R=metalness, G=height, B=0
    """
    f = seamless_rgb.astype(np.float32) / 255.0
    lum = 0.2126 * f[..., 0] + 0.7152 * f[..., 1] + 0.0722 * f[..., 2]
    h = lum.shape[0]
    sig_lo = max(6.0, h * 0.018)
    sig_mid = max(2.0, h * 0.004)
    lo = gaussian_filter(lum, sigma=sig_lo, mode="wrap")
    mid = gaussian_filter(lum, sigma=sig_mid, mode="wrap")
    fine = lum - gaussian_filter(lum, sigma=1.2, mode="wrap")
    height = 0.45 * lum + 0.35 * (mid - lo + 0.5) + 0.20 * (fine + 0.5)
    p3, p97 = np.percentile(height, [3, 97])
    height = np.clip((height - p3) / max(p97 - p3, 1e-4), 0.0, 1.0)

    # Wrapping Sobel normal
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * normal_strength
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * normal_strength
    gz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(gx * gx + gy * gy + gz * gz + 1e-8)
    nx = (-gx * inv_len) * 0.5 + 0.5
    ny = (-gy * inv_len) * 0.5 + 0.5

    cav = np.clip(1.0 - (lo - height) * cav_strength * 2.2, 0.45, 1.0)
    albedo = np.clip(f * cav[..., None], 0.0, 1.0)
    rough = np.clip(rough_max - (height - 0.5) * (rough_max - rough_min) * 1.15, rough_min, rough_max)
    metal = np.full_like(height, metal_val)

    alb_u8 = (albedo * 255.0).astype(np.uint8)
    det_u8 = (np.dstack([nx, ny, rough]) * 255.0).astype(np.uint8)
    mh_u8 = (np.dstack([metal, height, np.zeros_like(height)]) * 255.0).astype(np.uint8)
    return alb_u8, det_u8, mh_u8


def save_tier(name: str, base_rgb: np.ndarray, size: int, quality: int, spec: tuple, tier_dir: Path, seed: int) -> int:
    _, nstr, rmin, rmax, mval, cav, micro = spec
    resized = np.array(Image.fromarray(base_rgb).resize((size, size), Image.Resampling.LANCZOS), dtype=np.uint8)
    if size >= 2048:
        resized = add_tileable_micro_detail(resized, micro * (1.0 if size == 2048 else 0.72), seed + size)
    alb, det, mh = derive_three_opaque_maps(resized, nstr * (size / 1024.0) ** 0.25, rmin, rmax, mval, cav)
    tier_dir.mkdir(parents=True, exist_ok=True)
    total = 0
    for suffix, arr in [("albedo", alb), ("detail", det), ("mh", mh)]:
        fp = tier_dir / f"{name}_{suffix}.webp"
        Image.fromarray(arr, mode="RGB").save(fp, format="WEBP", quality=quality, method=4)
        total += fp.stat().st_size
    return total


def main() -> None:
    manifest: dict[str, dict] = {}
    totals = {"4k": 0, "2k": 0, "1k": 0, "512": 0}
    for idx, (name, spec) in enumerate(SPECS.items()):
        raw_path = GEN_DIR / f"raw_{name}.png"
        if not raw_path.exists():
            print(f"[skip] missing {raw_path.name}")
            continue
        rgb = np.array(Image.open(raw_path).convert("RGB"))
        if name == "palm_bark":
            # Trim studio margins on palm bark cylinder capture
            h, w, _ = rgb.shape
            m = int(w * 0.24)
            rgb = rgb[:, m : w - m]
        base_size = 2048
        base = two_pass_seamless(rgb, spec[0], base_size)
        if name == "palm_bark":
            # Natural weathered coconut grey-brown tone
            bf = base.astype(np.float32) * np.array([0.82, 0.78, 0.72], dtype=np.float32)
            base = np.clip(bf, 0, 255).astype(np.uint8)

        tiers_done = []
        if name in HERO_4K:
            sz = save_tier(name, base, 4096, 78, spec, OUT_TEX / "4k", 3000 + idx * 17)
            totals["4k"] += sz
            tiers_done.append("4k")
        sz2 = save_tier(name, base, 2048, 84, spec, OUT_TEX / "2k", 3000 + idx * 17)
        totals["2k"] += sz2
        tiers_done.append("2k")
        sz1 = save_tier(name, base, 1024, 86, spec, OUT_TEX / "1k", 3000 + idx * 17)
        totals["1k"] += sz1
        tiers_done.append("1k")
        sz5 = save_tier(name, base, 512, 82, spec, OUT_TEX / "512", 3000 + idx * 17)
        totals["512"] += sz5
        tiers_done.append("512")

        manifest[name] = {"tiers": tiers_done, "hero4k": name in HERO_4K}
        print(f"[pbr] {name:12s}: tiers={','.join(tiers_done):14s} (2k={sz2/1e6:.2f}MB, 1k={sz1/1e6:.2f}MB)")

    (OUT_TEX / "manifest.json").write_text(json.dumps({"surfaces": manifest, "totals_mb": {k: round(v / 1e6, 2) for k, v in totals.items()}}, indent=2))
    print("[pbr] Totals (MB):", {k: round(v / 1e6, 2) for k, v in totals.items()})


if __name__ == "__main__":
    main()
