#!/usr/bin/env python3
"""Author wildlife albedo, normal, roughness and AO maps.

Fur and hide start from CC0 Poly Haven photographs, then take the species colour
and a large-to-small value shift. Scales and chitin are drawn as overlapping
plates with seams, not as noise. Maps are 1024 so fibres and wrinkles survive a
close still.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "artifacts" / "wildlife-src"
TEX = ROOT / "public" / "assets" / "wildlife" / "tex"
PREVIEW = ROOT / "artifacts" / "wildlife-tex-preview"
PBR = Path("/var/tmp/aegis-w/pbr")
N = 1024
COAT = {
    "beast": "fur",
    "hopper": "wet",
    "strider": "feather",
    "crawler": "chitin",
    "flyer": "feather",
    "fish": "scale",
    "serpent": "scale",
    "jelly": "jelly",
}
COAT_BY_ID = {
    "basalt-ox": "hide",
    "shellback": "chitin",
    "thornback": "chitin",
    "blind-newt": "wet",
    "ember-skink": "scale",
    "ridge-ram": "wool",
}
WOOL = {"ridge-ram"}


def as_rgb(value):
    n = int(value)
    return np.array([((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255], dtype=np.float32)


def fade(t):
    return t * t * t * (t * (t * 6 - 15) + 10)


def hash01(ix, iy, seed: float):
    n = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + int(seed * 1000) * 1442695041) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177
    n = (n ^ (n >> 16)) & 0xFFFFFFFF
    return (n & 0xFFFFFF).astype(np.float64) / 16777215.0


def value_noise(u, v, seed: float, period: int = 8, period_v: int | None = None):
    period = max(2, int(period))
    period_y = max(2, int(period if period_v is None else period_v))
    x = np.mod(u, 1.0) * period
    y = np.mod(v, 1.0) * period_y
    x0 = np.floor(x)
    y0 = np.floor(y)
    fx = x - x0
    fy = y - y0
    sx = fade(fx)
    sy = fade(fy)
    ix0 = np.mod(x0, period).astype(np.int64)
    iy0 = np.mod(y0, period_y).astype(np.int64)
    ix1 = np.mod(x0 + 1, period).astype(np.int64)
    iy1 = np.mod(y0 + 1, period_y).astype(np.int64)

    def grad(ix, iy, dx, dy):
        angle = hash01(ix, iy, seed) * 6.2831853
        return np.cos(angle) * dx + np.sin(angle) * dy

    n00 = grad(ix0, iy0, fx, fy)
    n10 = grad(ix1, iy0, fx - 1, fy)
    n01 = grad(ix0, iy1, fx, fy - 1)
    n11 = grad(ix1, iy1, fx - 1, fy - 1)
    nx0 = n00 * (1 - sx) + n10 * sx
    nx1 = n01 * (1 - sx) + n11 * sx
    return np.clip(0.5 + 0.5 * (nx0 * (1 - sy) + nx1 * sy), 0, 1)


def fbm(u, v, seed: float, octaves=4, period: int = 4):
    acc = np.zeros_like(u, dtype=np.float64)
    amp = 0.55
    freq = period
    for i in range(octaves):
        acc += amp * value_noise(u, v, seed + i * 1.7, period=freq)
        freq *= 2
        amp *= 0.5
    return acc


def blur(height, passes=1):
    out = height
    for _ in range(passes):
        out = (
            out
            + np.roll(out, 1, 0)
            + np.roll(out, -1, 0)
            + np.roll(out, 1, 1)
            + np.roll(out, -1, 1)
        ) / 5
    return out


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / max(1e-5, edge1 - edge0), 0, 1)
    return t * t * (3 - 2 * t)


def save(path: Path, arr: np.ndarray, gray=False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if gray:
        img = np.clip(arr * 255, 0, 255).astype(np.uint8)
        Image.fromarray(img, mode="L").save(path)
    else:
        img = np.clip(arr * 255, 0, 255).astype(np.uint8)
        Image.fromarray(img, mode="RGB").save(path)


def lift(rgb):
    luma = float(0.3 * rgb[0] + 0.5 * rgb[1] + 0.2 * rgb[2])
    if luma >= 0.34:
        return rgb
    return np.clip(rgb * (0.38 / max(luma, 0.04)), 0, 1)


def contrast(x, amount):
    return np.clip((x - 0.5) * amount + 0.5, 0, 1)


def load_rgb(name: str, n: int) -> np.ndarray:
    path = PBR / name
    if not path.exists():
        raise FileNotFoundError(path)
    image = Image.open(path).convert("RGB").resize((n, n), Image.Resampling.LANCZOS)
    return np.asarray(image).astype(np.float32) / 255


def load_gray(name: str, n: int) -> np.ndarray:
    path = PBR / name
    if not path.exists():
        raise FileNotFoundError(path)
    image = Image.open(path).convert("L").resize((n, n), Image.Resampling.LANCZOS)
    return np.asarray(image).astype(np.float32) / 255


def luma_of(rgb: np.ndarray) -> np.ndarray:
    return 0.3 * rgb[..., 0] + 0.5 * rgb[..., 1] + 0.2 * rgb[..., 2]


def recolor(photo: np.ndarray, hide: np.ndarray, mark: np.ndarray, broad: np.ndarray, contrast_gain: float) -> np.ndarray:
    """Keep photographic fibre or grain, then shift it to the species colour."""
    luma = luma_of(photo)
    mean = float(np.mean(luma))
    fibre = np.clip(luma / max(mean, 1e-3), 0.35, 1.7)
    fibre = np.clip((fibre - 1) * contrast_gain + 1, 0.38, 1.7)
    tint = (0.1 + 0.28 * broad)[..., None]
    base = hide * (1 - tint) + mark * tint
    albedo = base * fibre[..., None]
    albedo *= (0.74 + 0.38 * broad)[..., None]
    return np.clip(albedo, 0, 1)


def height_normal(height: np.ndarray, strength: float) -> np.ndarray:
    dx = np.roll(height, -1, 1) - np.roll(height, 1, 1)
    dy = np.roll(height, -1, 0) - np.roll(height, 1, 0)
    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(height)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1)


def blend_normal(photo: np.ndarray, height: np.ndarray, photo_gain: float, height_gain: float) -> np.ndarray:
    px = (photo[..., 0] * 2 - 1) * photo_gain
    py = (photo[..., 1] * 2 - 1) * photo_gain
    authored = height_normal(height, height_gain)
    ax = authored[..., 0] * 2 - 1
    ay = authored[..., 1] * 2 - 1
    nx = px + ax
    ny = py + ay
    nz = np.ones_like(nx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1)


def paint_scales(n: int, seed: float, rows: int, cols: int):
    """Overlapping diamond scales with a dark seam and a lit free edge."""
    yy, xx = np.mgrid[0:n, 0:n]
    u = xx / n
    v = yy / n
    warp = fbm(u, v, seed, octaves=2, period=3) - 0.5
    uu = np.mod(u + warp * 0.03, 1.0)
    vv = np.mod(v + warp * 0.02, 1.0)
    row = np.floor(vv * rows)
    su = (uu * cols + (row % 2) * 0.5) % 1
    sv = (vv * rows) % 1
    # Each cell is one scale. The free edge points down the body and overlaps the next row.
    cx = su - 0.5
    cy = sv - 0.42
    diamond = np.abs(cx) * 1.7 + np.abs(cy) * 1.35
    plate = smoothstep(0.92, 0.62, diamond)
    seam = smoothstep(0.62, 0.92, diamond)
    edge = smoothstep(0.16, 0.02, np.abs(diamond - 0.7)) * (1 - seam)
    dome = np.clip(1 - diamond, 0, 1) * plate
    wear = contrast(fbm(u, v, seed + 2.2, octaves=3, period=5), 1.12)
    height = np.clip(0.28 + dome * 0.62 + edge * 0.18 - seam * 0.22 + wear * 0.04, 0, 1)
    return plate, seam, edge, wear, height


def paint_chitin(n: int, seed: float):
    """Worn plates with a raised rim and a dark joint."""
    yy, xx = np.mgrid[0:n, 0:n]
    u = xx / n
    v = yy / n
    warp = fbm(u, v, seed + 0.7, octaves=3, period=3) - 0.5
    uu = np.mod(u + warp * 0.06, 1.0)
    vv = np.mod(v + warp * 0.04, 1.0)
    rows, cols = 5, 4
    row = np.floor(vv * rows)
    su = (uu * cols + (row % 2) * 0.5) % 1
    sv = (vv * rows) % 1
    # Rounded scutes, not circles: flatter sides and a raised rim around each plate.
    dx = np.abs(su - 0.5) * 2.0
    dy = np.abs(sv - 0.5) * 2.0
    box = np.maximum(dx * 0.92, dy * 0.78) + 0.18 * (dx + dy)
    plate = smoothstep(0.96, 0.7, box)
    rim = smoothstep(0.14, 0.02, np.abs(box - 0.74)) * plate
    seam = 1.0 - plate
    pore = contrast(value_noise(uu, vv, seed + 4.1, period=22, period_v=18), 1.2)
    wear = contrast(fbm(u, v, seed, octaves=3, period=4), 1.18)
    height = np.clip(0.22 + plate * 0.48 + rim * 0.26 - seam * 0.16 + pore * 0.05 + wear * 0.04, 0, 1)
    return plate, seam, rim, wear, height


def paint_hide_macro(n: int, seed: float):
    yy, xx = np.mgrid[0:n, 0:n]
    u = xx / n
    v = yy / n
    warp = fbm(u, v, seed + 1.4, octaves=3, period=3)
    uu = np.mod(u + (warp - 0.5) * 0.08, 1.0)
    vv = np.mod(v + (warp - 0.5) * 0.05, 1.0)
    fold = contrast(value_noise(uu, vv, seed + 4.4, period=4, period_v=6), 1.55)
    dx = np.roll(fold, -1, 1) - np.roll(fold, 1, 1)
    dy = np.roll(fold, -1, 0) - np.roll(fold, 1, 0)
    wrinkle = blur(np.clip(np.sqrt(dx * dx + dy * dy) * 8.0, 0, 1), 1)
    height = np.clip(0.55 * fold + 0.45 * (1 - wrinkle), 0, 1)
    return height, wrinkle, fold


def bake(data: dict) -> None:
    sid = data["id"]
    hide = lift(as_rgb(data["hide"]))
    mark = lift(as_rgb(data["mark"]))
    if sid == "moss-tapir":
        # Dark rainforest hide. The donkey palette reads as a pale farm animal.
        hide = np.array([0.15, 0.13, 0.11], dtype=np.float32)
        mark = np.array([0.26, 0.22, 0.17], dtype=np.float32)
    if sid == "basalt-ox":
        # Volcanic hide stays charcoal. The pale leather lift reads as a farm cow.
        hide = np.array([0.2, 0.18, 0.16], dtype=np.float32)
        mark = np.array([0.3, 0.26, 0.22], dtype=np.float32)
    coat = COAT_BY_ID.get(sid, COAT.get(data["plan"], "hide"))
    if coat == "hide" and sid not in ("basalt-ox", "moss-tapir"):
        luma = float(0.3 * hide[0] + 0.5 * hide[1] + 0.2 * hide[2])
        if luma < 0.58:
            hide = np.clip(hide * (0.58 / max(luma, 0.04)), 0, 1)
    n = N
    seed = (sum(ord(c) for c in sid) % 97) * 0.17
    yy, xx = np.mgrid[0:n, 0:n]
    u = xx / n
    v = yy / n
    broad = contrast(fbm(u, v, seed, octaves=3, period=3), 1.35)

    if coat in ("fur", "wool"):
        photo_name = "curly_teddy_natural" if coat == "wool" or sid in WOOL else "polar_fleece"
        photo = load_rgb(f"{photo_name}_diff_2k.jpg", n)
        normal_photo = load_rgb(f"{photo_name}_nor_gl_2k.jpg", n)
        rough_photo = load_gray(f"{photo_name}_rough_2k.jpg", n)
        ao_photo = load_gray(f"{photo_name}_ao_2k.jpg", n)
        albedo = recolor(photo, hide, mark, broad, 1.7 if sid == "moss-tapir" else 1.85 if coat == "fur" else 1.55)
        # Guard-hair streaks stay softer than the photo fibres, so the coat does not turn into stripes.
        guard = contrast(value_noise(u, v, seed + 5.1, period=36, period_v=22), 1.15)
        albedo *= (0.92 + 0.12 * guard)[..., None]
        height = luma_of(photo)
        normal = blend_normal(normal_photo, height, 1.15, 2.4)
        rough = np.clip(0.42 + 0.5 * rough_photo + 0.08 * (1 - broad), 0.28, 0.95)
        ao = np.clip(0.55 * ao_photo + 0.45 * (0.7 + 0.3 * broad), 0.4, 1)
    elif coat == "hide":
        photo = load_rgb("brown_leather_albedo_2k.jpg", n)
        normal_photo = load_rgb("brown_leather_nor_gl_2k.jpg", n)
        rough_photo = load_gray("brown_leather_rough_2k.jpg", n)
        ao_photo = load_gray("brown_leather_ao_2k.jpg", n)
        macro, wrinkle, fold = paint_hide_macro(n, seed)
        albedo = recolor(photo, hide, mark, broad, 0.85)
        albedo *= (1 - 0.38 * wrinkle)[..., None]
        albedo *= (0.78 + 0.28 * fold)[..., None]
        height = np.clip(0.35 * luma_of(photo) + 0.65 * macro, 0, 1)
        normal = blend_normal(normal_photo, macro, 0.55, 8.5)
        rough = np.clip(0.38 + 0.42 * rough_photo + 0.16 * wrinkle, 0.28, 0.92)
        ao = np.clip(0.5 * ao_photo + 0.5 * (0.62 + 0.28 * fold - 0.16 * wrinkle), 0.38, 1)
    elif coat == "feather":
        vane = contrast(fbm(u, v, seed + 1.4, octaves=3, period=5), 1.28)
        barb = contrast(value_noise(u, v, seed + 2.1, period=18, period_v=42), 1.4)
        rachis = smoothstep(0.42, 0.08, np.abs(((u * 8) % 1) - 0.5))
        tint = (0.12 + 0.22 * broad)[..., None]
        albedo = hide * (1 - tint) + mark * tint
        albedo *= (0.7 + 0.24 * vane + 0.18 * barb)[..., None]
        albedo *= (1 - 0.28 * rachis)[..., None]
        albedo *= (0.78 + 0.28 * broad)[..., None]
        rough = 0.34 + 0.24 * (1 - barb)
        height = np.clip(barb * 0.5 + rachis * 0.34 + vane * 0.16, 0, 1)
        normal = height_normal(height, 6.2)
        ao = np.clip(0.62 + 0.3 * broad - 0.12 * rachis, 0.4, 1)
    elif coat == "scale":
        rows, cols = (14, 10) if data["plan"] == "serpent" else (12, 9)
        plate, seam, edge, wear, height = paint_scales(n, seed, rows, cols)
        tint = (0.1 + 0.2 * broad)[..., None]
        albedo = hide * (1 - tint) + mark * tint
        albedo *= (0.42 + 0.5 * plate + 0.22 * edge + 0.08 * wear)[..., None]
        albedo *= 1 - 0.55 * seam[..., None]
        albedo *= (0.8 + 0.24 * broad)[..., None]
        rough = 0.16 + 0.42 * seam + 0.1 * (1 - edge)
        normal = height_normal(height, 9.5)
        ao = np.clip(0.58 + 0.28 * plate - 0.22 * seam, 0.32, 1)
    elif coat == "chitin":
        plate, seam, rim, wear, height = paint_chitin(n, seed)
        tint = (0.1 + 0.18 * broad)[..., None]
        albedo = hide * (1 - tint) + mark * tint
        albedo *= (0.46 + 0.36 * plate + 0.24 * rim + 0.08 * wear)[..., None]
        albedo *= 1 - 0.5 * seam[..., None]
        rough = 0.14 + 0.4 * seam + 0.08 * wear
        normal = height_normal(height, 8.8)
        ao = np.clip(0.55 + 0.3 * plate - 0.2 * seam, 0.32, 1)
    elif coat == "wet":
        mottling = contrast(fbm(u, v, seed + 0.8, octaves=3, period=5), 1.25)
        spot = smoothstep(0.62, 0.86, contrast(fbm(u, v, seed + 2.4, octaves=3, period=6), 1.6))
        tint = (0.12 + 0.22 * broad)[..., None]
        albedo = hide * (1 - tint) + mark * tint
        albedo *= (0.76 + 0.28 * mottling)[..., None]
        albedo *= 1 - 0.18 * spot[..., None]
        rough = 0.14 + 0.12 * (1 - mottling)
        height = blur(mottling * 0.7 + spot * 0.2, 1)
        normal = height_normal(height, 3.6)
        ao = np.clip(0.7 + 0.24 * mottling, 0.45, 1)
    elif coat == "jelly":
        albedo = np.broadcast_to(hide * 0.62 + mark * 0.38, (n, n, 3)).copy()
        albedo *= (0.8 + 0.24 * broad)[..., None]
        rough = 0.08 + 0.08 * broad
        height = broad * 0.35
        normal = height_normal(height, 2.2)
        ao = np.clip(0.78 + 0.16 * broad, 0.5, 1)
    else:
        photo = load_rgb("brown_leather_albedo_2k.jpg", n)
        albedo = recolor(photo, hide, mark, broad, 0.9)
        normal = load_rgb("brown_leather_nor_gl_2k.jpg", n)
        rough = load_gray("brown_leather_rough_2k.jpg", n)
        ao = load_gray("brown_leather_ao_2k.jpg", n)

    albedo = np.clip(albedo, 0, 1)
    TEX.mkdir(parents=True, exist_ok=True)
    save(TEX / f"{sid}-albedo.png", albedo)
    save(TEX / f"{sid}-normal.png", normal)
    save(TEX / f"{sid}-rough.png", np.clip(rough, 0.04, 0.98), gray=True)
    save(TEX / f"{sid}-ao.png", np.clip(ao, 0, 1), gray=True)
    if sid in ("moss-tapir", "basalt-ox", "alley-hound", "stilt-fox", "shellback", "vine-serpent", "ridge-ram"):
        save(PREVIEW / f"{sid}-albedo.png", albedo)
        save(PREVIEW / f"{sid}-normal.png", normal)
    print("coat", sid, coat, flush=True)


def main() -> None:
    for path in sorted(SRC.glob("*.json")):
        data = json.loads(path.read_text())
        if "hide" in data and "id" in data:
            bake(data)


if __name__ == "__main__":
    main()
