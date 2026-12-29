#!/usr/bin/env python3
"""
Post-processes raw ComfyUI PBR scans into mathematically seamless, zero-border-frame
dual-map WebP PBR textures (`1k/` and `512/`) plus a 2x2 tiled visual verification sheet.
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parent.parent
GEN_DIR = ROOT / "artifacts" / "comfy-hq" / "generated"
OUT_TEX = ROOT / "public" / "assets" / "textures"

# (crop_margin_frac, normal_strength, rough_min, rough_max, metal_val, cav_strength)
SPECS: dict[str, tuple[float, float, float, float, float, float]] = {
    "jungle": (0.04, 3.0, 0.58, 0.94, 0.0, 0.36),
    "sand": (0.04, 1.5, 0.84, 0.96, 0.0, 0.22),
    "basalt": (0.04, 4.0, 0.62, 0.92, 0.02, 0.44),
    "cave_rock": (0.04, 3.8, 0.30, 0.72, 0.02, 0.46),
    "concrete": (0.08, 2.2, 0.74, 0.93, 0.0, 0.30),
    "asphalt": (0.04, 2.2, 0.60, 0.88, 0.0, 0.28),
    "ash": (0.04, 2.8, 0.84, 0.96, 0.0, 0.36),
    "metal": (0.10, 1.8, 0.24, 0.50, 0.90, 0.28),
    "stone": (0.06, 3.5, 0.72, 0.94, 0.0, 0.42),
    "gunmetal": (0.10, 1.2, 0.20, 0.40, 0.94, 0.18),
    "titanium": (0.10, 1.2, 0.22, 0.44, 0.92, 0.18),
    "carbon": (0.08, 1.6, 0.16, 0.36, 0.25, 0.18),
    "fabric": (0.06, 2.0, 0.78, 0.94, 0.0, 0.26),
    "rubber": (0.06, 1.8, 0.76, 0.92, 0.0, 0.24),
    "leather": (0.06, 1.6, 0.44, 0.68, 0.0, 0.22),
    "palm_bark": (0.05, 3.0, 0.80, 0.95, 0.0, 0.38),
    "lava_crust": (0.04, 3.6, 0.28, 0.68, 0.04, 0.42),
}


def two_pass_seamless(rgb: np.ndarray, margin_frac: float) -> np.ndarray:
    """
    1. Crops out any AI-generated outer bevel/frame border and resizes back to 1024x1024.
    2. Levels broad lighting gradients so opposite sides share identical base value.
    3. Applies two sequential 1D variance-preserving sinusoidal offset blends (X, then Y)
       using a wide transition band so there are ZERO wrap seams and ZERO center cross seams.
    """
    h0, w0, _ = rgb.shape
    m = int(min(h0, w0) * margin_frac)
    if m > 0:
        rgb = rgb[m : h0 - m, m : w0 - m]
    img = Image.fromarray(rgb).resize((1024, 1024), Image.Resampling.LANCZOS)
    f = np.array(img, dtype=np.float32)
    h, w, _ = f.shape

    # Equalize macro illumination across the tile while retaining mid/high surface detail.
    mu = f.mean(axis=(0, 1), keepdims=True)
    low = np.stack([gaussian_filter(f[..., c], sigma=96.0, mode="reflect") for c in range(3)], axis=-1)
    f = np.clip((f - low) * 0.94 + mu, 0.0, 255.0)

    # Pass 1: seamless horizontally (X wrap only, zero seam introduced in Y).
    tx = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    # 0 at edges x=0/1 (so shifted center sits on the wrap seam), 1 in center x=0.5
    wx = (0.5 - 0.5 * np.cos(2.0 * np.pi * tx))[None, :, None]
    wx = np.clip((wx - 0.08) / 0.84, 0.0, 1.0)
    wx = wx * wx * (3.0 - 2.0 * wx)
    sx = np.roll(f, w // 2, axis=1)
    denom_x = np.sqrt(wx * wx + (1.0 - wx) * (1.0 - wx)) + 1e-6
    f1 = mu + ((f - mu) * wx + (sx - mu) * (1.0 - wx)) / denom_x

    # Pass 2: seamless vertically (Y wrap only, preserves X wrap perfectly because wy is constant along X!).
    ty = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    wy = (0.5 - 0.5 * np.cos(2.0 * np.pi * ty))[:, None, None]
    wy = np.clip((wy - 0.08) / 0.84, 0.0, 1.0)
    wy = wy * wy * (3.0 - 2.0 * wy)
    sy = np.roll(f1, h // 2, axis=0)
    denom_y = np.sqrt(wy * wy + (1.0 - wy) * (1.0 - wy)) + 1e-6
    out = mu + ((f1 - mu) * wy + (sy - mu) * (1.0 - wy)) / denom_y

    return np.clip(out, 0.0, 255.0).astype(np.uint8)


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

    lo = gaussian_filter(lum, sigma=20.0, mode="wrap")
    mid = gaussian_filter(lum, sigma=4.0, mode="wrap")
    fine = lum - gaussian_filter(lum, sigma=1.4, mode="wrap")
    height = 0.45 * lum + 0.35 * (mid - lo + 0.5) + 0.20 * (fine + 0.5)
    p5, p95 = np.percentile(height, [3, 97])
    height = np.clip((height - p5) / max(p95 - p5, 1e-4), 0.0, 1.0)

    # Wrapping 3x3 Sobel normal.
    tl = np.roll(np.roll(height, 1, axis=0), 1, axis=1)
    t = np.roll(height, 1, axis=0)
    tr = np.roll(np.roll(height, 1, axis=0), -1, axis=1)
    l = np.roll(height, 1, axis=1)
    r = np.roll(height, -1, axis=1)
    bl = np.roll(np.roll(height, -1, axis=0), 1, axis=1)
    b = np.roll(height, -1, axis=0)
    br = np.roll(np.roll(height, -1, axis=0), -1, axis=1)

    s = normal_strength * (height.shape[0] / 512.0) * 0.42
    nx = (tl + 2.0 * l + bl - (tr + 2.0 * r + br)) * s
    ny = (tl + 2.0 * t + tr - (bl + 2.0 * b + br)) * s
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    nx = nx * inv * 0.5 + 0.5
    ny = ny * inv * 0.5 + 0.5

    local_avg = gaussian_filter(height, sigma=6.0, mode="wrap")
    ao = np.clip(1.0 - np.maximum(0.0, local_avg - height) * cav_strength * 2.0, 0.52, 1.0)
    alb_rgb = np.clip(f * ao[..., None], 0.0, 1.0)

    rough = np.clip(rough_max - (rough_max - rough_min) * height, 0.04, 1.0)
    metal = np.full_like(height, metal_val)
    if metal_val > 0.5:
        metal = np.clip(metal_val - (1.0 - ao) * 0.30, 0.25, 1.0)

    alb = np.clip(alb_rgb * 255.0 + 0.5, 0, 255).astype(np.uint8)
    # Pack strictly opaque RGB WebP channels so lossy encoders and Canvas2D never erase/premultiply RGB on alpha=0 dielectrics.
    det = np.clip(np.dstack([nx, ny, rough]) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    mh = np.clip(np.dstack([metal, height, np.zeros_like(height)]) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return alb, det, mh


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    h.update(p.read_bytes())
    return h.hexdigest()


def main() -> None:
    (OUT_TEX / "1k").mkdir(parents=True, exist_ok=True)
    (OUT_TEX / "512").mkdir(parents=True, exist_ok=True)

    stats = {}
    tiles_for_sheet: list[tuple[str, Image.Image]] = []
    sheet_names = ["basalt", "cave_rock", "jungle", "sand", "concrete", "asphalt", "metal", "palm_bark", "lava_crust"]

    total_1k = 0
    total_512 = 0
    for name, (crop, n_str, r_min, r_max, metal, cav) in SPECS.items():
        raw_p = GEN_DIR / f"raw_{name}.png"
        if not raw_p.exists():
            print(f"[skip] missing {raw_p.name}")
            continue
        rgb = np.array(Image.open(raw_p).convert("RGB"))
        if name == "palm_bark":
            # Raw palm trunk photo has white studio margins on left/right edges; crop inner trunk cylinder cleanly.
            hh, ww, _ = rgb.shape
            rgb = rgb[int(hh * 0.08) : int(hh * 0.92), int(ww * 0.24) : int(ww * 0.76)]
            # Tone down bright orange patches to natural weathered grey-brown coconut bark.
            pf = rgb.astype(np.float32)
            luma = (0.2126 * pf[..., 0] + 0.7152 * pf[..., 1] + 0.0722 * pf[..., 2])[..., None]
            rgb = np.clip(pf * 0.52 + luma * np.array([1.02, 0.97, 0.90]) * 0.48, 0, 255).astype(np.uint8)
        seamless = two_pass_seamless(rgb, crop)
        Image.fromarray(seamless).save(GEN_DIR / f"seamless_v2_{name}.png")

        if name in sheet_names:
            tiles_for_sheet.append((name, Image.fromarray(seamless).resize((256, 256), Image.Resampling.LANCZOS)))

        alb_1k, det_1k, mh_1k = derive_maps(seamless, n_str, r_min, r_max, metal, cav)
        a1 = OUT_TEX / "1k" / f"{name}_albedo.webp"
        d1 = OUT_TEX / "1k" / f"{name}_detail.webp"
        m1 = OUT_TEX / "1k" / f"{name}_mh.webp"
        Image.fromarray(alb_1k, mode="RGB").save(a1, format="WEBP", quality=82, method=4)
        Image.fromarray(det_1k, mode="RGB").save(d1, format="WEBP", quality=88, method=4)
        Image.fromarray(mh_1k, mode="RGB").save(m1, format="WEBP", quality=84, method=4)

        a5 = OUT_TEX / "512" / f"{name}_albedo.webp"
        d5 = OUT_TEX / "512" / f"{name}_detail.webp"
        m5 = OUT_TEX / "512" / f"{name}_mh.webp"
        Image.fromarray(alb_1k, mode="RGB").resize((512, 512), Image.Resampling.LANCZOS).save(a5, format="WEBP", quality=80, method=4)
        Image.fromarray(det_1k, mode="RGB").resize((512, 512), Image.Resampling.LANCZOS).save(d5, format="WEBP", quality=86, method=4)
        Image.fromarray(mh_1k, mode="RGB").resize((512, 512), Image.Resampling.LANCZOS).save(m5, format="WEBP", quality=82, method=4)

        sf = seamless.astype(np.float32)
        sx = float(np.abs(sf[:, 0] - sf[:, -1]).mean() / (np.abs(sf[:, 1:] - sf[:, :-1]).mean() + 1e-4))
        sy = float(np.abs(sf[0, :] - sf[-1, :]).mean() / (np.abs(sf[1:, :] - sf[:-1, :]).mean() + 1e-4))
        b1 = a1.stat().st_size + d1.stat().st_size + m1.stat().st_size
        b5 = a5.stat().st_size + d5.stat().st_size + m5.stat().st_size
        total_1k += b1
        total_512 += b5
        stats[name] = {"seam_x": round(sx, 3), "seam_y": round(sy, 3), "bytes_1k": b1, "bytes_512": b5, "sha256_1k": sha256(a1)}
        print(f"[pbr-v2] {name:11s}: seam=({sx:.2f}, {sy:.2f}) 1k={b1/1024:5.0f}KB (d={d1.stat().st_size/1024:.0f}K) 512={b5/1024:4.0f}KB")

    # Build 2x2 tiled verification sheet (3 cols x 3 rows of 2x2 tiled patches = 1536x1536).
    if tiles_for_sheet:
        cw = 512
        cols, rows = 3, 3
        sheet = Image.new("RGB", (cols * cw, rows * cw), (20, 20, 20))
        draw = ImageDraw.Draw(sheet)
        for idx, (name, tile) in enumerate(tiles_for_sheet[:9]):
            gx = (idx % cols) * cw
            gy = (idx // cols) * cw
            for ty in (0, 256):
                for tx in (0, 256):
                    sheet.paste(tile, (gx + tx, gy + ty))
            draw.rectangle([gx + 6, gy + 6, gx + 150, gy + 30], fill=(0, 0, 0))
            draw.text((gx + 12, gy + 11), name, fill=(255, 255, 255))
        sheet.save(GEN_DIR / "tiling_check.jpg", quality=90)

    (GEN_DIR / "pbr_v2_stats.json").write_text(json.dumps(stats, indent=2))
    print(f"[pbr-v2] TOTAL: 1k={total_1k/1024/1024:.2f}MB, 512={total_512/1024/1024:.2f}MB")


if __name__ == "__main__":
    main()
