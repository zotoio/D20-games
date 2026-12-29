#!/usr/bin/env python3
"""Generate 2K tactical-glove PBR maps for the CC0 skinned FPS arms."""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "artifacts" / "fps-arms" / "textures"
OUT.mkdir(parents=True, exist_ok=True)
RES = 2048


def tileable_noise(res: int, scale: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    grid = rng.random((scale, scale), dtype=np.float32)
    ys = np.linspace(0, scale, res, endpoint=False)
    xs = np.linspace(0, scale, res, endpoint=False)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    y1 = (y0 + 1) % scale
    x1 = (x0 + 1) % scale
    fy = (ys - y0)[:, None]
    fx = (xs - x0)[None, :]
    fy = fy * fy * (3 - 2 * fy)
    fx = fx * fx * (3 - 2 * fx)
    n00 = grid[y0[:, None], x0[None, :]]
    n10 = grid[y1[:, None], x0[None, :]]
    n01 = grid[y0[:, None], x1[None, :]]
    n11 = grid[y1[:, None], x1[None, :]]
    return (n00 * (1 - fy) + n10 * fy) * (1 - fx) + (n01 * (1 - fy) + n11 * fy) * fx


def height_to_normal(height: np.ndarray, strength: float) -> np.ndarray:
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx, ny, nz = -gx, gy, np.ones_like(height)
    inv = 1.0 / np.maximum(np.sqrt(nx * nx + ny * ny + nz * nz), 1e-6)
    rgb = np.stack([(nx * inv * 0.5 + 0.5), (ny * inv * 0.5 + 0.5), (nz * inv * 0.5 + 0.5)], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def save_orm(path: Path, ao: np.ndarray, rough: np.ndarray, metal: np.ndarray) -> None:
    orm = np.stack(
        [np.clip(ao * 255.0, 0, 255), np.clip(rough * 255.0, 0, 255), np.clip(metal * 255.0, 0, 255)],
        axis=-1,
    ).astype(np.uint8)
    Image.fromarray(orm, mode="RGB").save(path, format="PNG", optimize=False)


def stitch_mask(res: int, period: int, dash: int, gap: int, rows: tuple[int, ...]) -> np.ndarray:
    """Raised double-row saddle stitching that reads at viewmodel distance."""
    mask = np.zeros((res, res), dtype=np.float32)
    xs = np.arange(res)
    dash_on = ((xs % period) < dash).astype(np.float32)
    for row in rows:
        for offset in (0, 3):
            y = (row + offset) % res
            band = slice(max(0, y - 1), min(res, y + 2))
            mask[band, :] = np.maximum(mask[band, :], dash_on[None, :] * 0.92)
            # Cross-stitch ticks so the thread reads as a sewn seam, not a painted line.
            tick = ((xs % period) == dash // 2).astype(np.float32)
            mask[band, :] = np.maximum(mask[band, :], tick[None, :] * 0.55)
        _ = gap
    return mask


def write_set(name: str, albedo: np.ndarray, height: np.ndarray, rough: np.ndarray, metal: np.ndarray, nstr: float) -> None:
    Image.fromarray(np.clip(albedo * 255.0, 0, 255).astype(np.uint8)).save(OUT / f"{name}_albedo.png")
    Image.fromarray(height_to_normal(height, nstr)).save(OUT / f"{name}_normal.png")
    ao = np.clip(0.62 + 0.38 * height, 0.35, 1.0)
    save_orm(OUT / f"{name}_orm.png", ao, rough, metal)


def main() -> None:
    n1 = tileable_noise(RES, 160, 11)
    n2 = tileable_noise(RES, 48, 12)
    n3 = tileable_noise(RES, 18, 13)
    pebble = np.clip(np.sin(n1 * math.pi * 2.6) * 0.5 + 0.5, 0.0, 1.0)
    crease = np.power(np.abs(np.sin((n2 + n3 * 0.4) * math.pi * 3.4)), 0.32)
    leather_h = np.clip(pebble * 0.5 + crease * 0.34 + n3 * 0.16, 0.0, 1.0)
    leather_stitch = stitch_mask(RES, 18, 9, 9, (180, 620, 1180, 1680))
    leather_h = np.clip(leather_h + leather_stitch * 0.28, 0.0, 1.0)
    leather_alb = np.stack(
        [0.23 + leather_h * 0.07, 0.185 + leather_h * 0.055, 0.145 + leather_h * 0.042],
        axis=-1,
    )
    leather_alb = leather_alb * (1.0 - leather_stitch[..., None] * 0.22) + leather_stitch[..., None] * np.array([0.34, 0.30, 0.24])
    leather_rough = np.clip(0.62 + (1.0 - leather_h) * 0.22 - leather_stitch * 0.08, 0.48, 0.90)
    write_set("glove_leather", leather_alb, leather_h, leather_rough, np.zeros_like(leather_h), 1.45)

    weave_u = np.sin(np.linspace(0, 86 * math.pi, RES, endpoint=False))[None, :]
    weave_v = np.sin(np.linspace(0, 86 * math.pi, RES, endpoint=False))[:, None]
    weave = (weave_u * 0.5 + 0.5) * 0.55 + (weave_v * 0.5 + 0.5) * 0.45
    fabric_n = tileable_noise(RES, 72, 21)
    fabric_h = np.clip(weave * 0.62 + fabric_n * 0.38, 0.0, 1.0)
    fabric_stitch = stitch_mask(RES, 16, 8, 8, (240, 780, 1320, 1840))
    fabric_h = np.clip(fabric_h + fabric_stitch * 0.24, 0.0, 1.0)
    fabric_alb = np.stack(
        [0.22 + fabric_h * 0.07, 0.235 + fabric_h * 0.07, 0.185 + fabric_h * 0.055],
        axis=-1,
    )
    fabric_alb = fabric_alb * (1.0 - fabric_stitch[..., None] * 0.18) + fabric_stitch[..., None] * np.array([0.31, 0.32, 0.26])
    fabric_rough = np.clip(0.78 + (1.0 - fabric_h) * 0.16 - fabric_stitch * 0.06, 0.68, 0.97)
    write_set("glove_fabric", fabric_alb, fabric_h, fabric_rough, np.zeros_like(fabric_h), 1.35)

    pad_n = tileable_noise(RES, 36, 31)
    cells = np.clip(np.sin(n2 * math.pi * 8.0) * np.sin(n1 * math.pi * 8.0), 0.0, 1.0)
    pad_h = np.clip(0.35 + cells * 0.45 + pad_n * 0.2, 0.0, 1.0)
    pad_alb = np.stack(
        [0.30 + pad_h * 0.08, 0.305 + pad_h * 0.08, 0.31 + pad_h * 0.08],
        axis=-1,
    )
    pad_rough = np.clip(0.48 + (1.0 - pad_h) * 0.18, 0.42, 0.70)
    write_set("glove_knuckle", pad_alb, pad_h, pad_rough, np.full_like(pad_h, 0.04), 1.8)

    fold = np.clip(np.sin(np.linspace(0, 18 * math.pi, RES, endpoint=False))[:, None] * 0.5 + 0.5, 0.0, 1.0)
    fold_x = np.clip(np.sin(np.linspace(0, 7 * math.pi, RES, endpoint=False))[None, :] * 0.5 + 0.5, 0.0, 1.0)
    sleeve_h = np.clip(weave * 0.36 + tileable_noise(RES, 40, 41) * 0.22 + fold * 0.34 + fold_x * 0.18, 0.0, 1.0)
    sleeve_stitch = stitch_mask(RES, 20, 10, 10, (320, 980, 1540))
    sleeve_h = np.clip(sleeve_h + sleeve_stitch * 0.22, 0.0, 1.0)
    sleeve_alb = np.stack(
        [0.20 + sleeve_h * 0.06, 0.22 + sleeve_h * 0.06, 0.17 + sleeve_h * 0.045],
        axis=-1,
    )
    sleeve_rough = np.clip(0.84 + (1.0 - sleeve_h) * 0.12, 0.78, 0.98)
    write_set("sleeve_cordura", sleeve_alb, sleeve_h, sleeve_rough, np.zeros_like(sleeve_h), 2.35)
    print(f"wrote PBR maps to {OUT}")


if __name__ == "__main__":
    main()
