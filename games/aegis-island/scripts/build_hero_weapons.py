#!/usr/bin/env python3
"""
Blender 5.2.1 LTS AAA First-Person Viewmodel Factory for Isle of Aegis (PR C).

Generates deduplicated 2048x2048 Ultra PBR texture sets (sRGB baseColor +
OpenGL tangent-space Normal + linear ORM roughness/metalness) with crisp
panel seams, machined CNC brushing, edge wear, stitching, leather pebble,
and per-weapon tactical stencil decals, then builds & exports:

  - vk9-rifle-hero.glb         + vk9-rifle-lod1.glb
  - breaker-scatter-hero.glb   + breaker-scatter-lod1.glb
  - longshore-rail-hero.glb    + longshore-rail-lod1.glb
  - kiln-arc-hero.glb          + kiln-arc-lod1.glb
  - emp-grenade-hero.glb       + emp-grenade-lod1.glb
  - fp-hands-rifle.glb         + fp-hands-rifle-lod1.glb
  - fp-hands-scatter.glb       + fp-hands-scatter-lod1.glb
  - fp-hands-rail.glb          + fp-hands-rail-lod1.glb
  - fp-hands-arc.glb           + fp-hands-arc-lod1.glb

All hero GLBs stay strictly under 30k triangles with zero duplicate images.
"""
from __future__ import annotations

import math
import random
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT_MODELS = ROOT / "public" / "assets" / "models"
TEX_DIR = ROOT / "artifacts" / "weapons-hq" / "textures"
OUT_MODELS.mkdir(parents=True, exist_ok=True)
TEX_DIR.mkdir(parents=True, exist_ok=True)

TEX_RES = 2048

TEX_ONLY = "--textures-only" in sys.argv
if not TEX_ONLY:
    import bpy
    import bmesh
    from mathutils import Euler, Matrix, Vector
else:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont


# ---------------------------------------------------------------------------
# Coordinate conversion: Three.js (X right, Y up, -Z fwd) -> Blender (X, Y fwd, Z up)
# ---------------------------------------------------------------------------
def tb(x: float, y: float, z: float) -> Vector:
    return Vector((x, -z, y))


def rtb(rx: float, ry: float, rz: float) -> Euler:
    m_three = Euler((rx, ry, rz), "XYZ").to_matrix()
    P = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    return (P @ m_three @ P.transposed()).to_euler("XYZ")


# ---------------------------------------------------------------------------
# 2K Ultra PBR Texture Generator (NumPy + PIL, deterministic seeds)
# ---------------------------------------------------------------------------
def _height_to_normal(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
    """Convert [0..1] float heightfield to OpenGL tangent-space RGB uint8 normal map."""
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -gx
    ny = gy  # OpenGL +Y up
    nz = np.ones_like(height)
    inv = 1.0 / np.maximum(np.sqrt(nx * nx + ny * ny + nz * nz), 1e-6)
    rgb = np.stack([(nx * inv * 0.5 + 0.5), (ny * inv * 0.5 + 0.5), (nz * inv * 0.5 + 0.5)], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def _save_orm(path: Path, ao: np.ndarray, rough: np.ndarray, metal: np.ndarray) -> None:
    orm = np.stack([np.clip(ao * 255.0, 0, 255), np.clip(rough * 255.0, 0, 255), np.clip(metal * 255.0, 0, 255)], axis=-1).astype(np.uint8)
    Image.fromarray(orm, mode="RGB").save(path, format="PNG", optimize=False)


def _tileable_noise(res: int, freq: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    small = rng.random((freq, freq), dtype=np.float32)
    img = Image.fromarray((small * 255.0).astype(np.uint8), mode="L")
    up = img.resize((res, res), resample=Image.Resampling.BICUBIC)
    return np.asarray(up, dtype=np.float32) / 255.0


def _load_font(size: int, mono: bool = False):
    cands = (
        ["/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"]
        if mono
        else ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
    )
    for c in cands:
        if Path(c).exists():
            return ImageFont.truetype(c, size)
    return ImageFont.load_default()


def generate_all_textures() -> dict[str, dict[str, Path]]:
    """Build crisp 2048x2048 PBR texture maps once and reuse across weapons/hands."""
    sets: dict[str, dict[str, Path]] = {}

    def need(*paths: Path) -> bool:
        return not all(p.exists() for p in paths)

    # 1. Brushed CNC Stainless / Titanium (silky directional micro-grain, NO blob noise)
    ti = {k: TEX_DIR / f"titanium_{k}.png" for k in ("albedo", "normal", "orm")}
    sets["titanium"] = ti
    if need(*ti.values()):
        rng = np.random.default_rng(101)
        row_noise = rng.normal(0.0, 1.0, (TEX_RES, 1)).astype(np.float32)
        fine = rng.normal(0.0, 0.25, (TEX_RES, TEX_RES)).astype(np.float32)
        brush = np.clip(0.5 + row_noise * 0.14 + fine * 0.04, 0.0, 1.0)
        # Smooth horizontally so streaks look genuinely lathe-turned
        b_img = Image.fromarray((brush * 255).astype(np.uint8), "L").filter(ImageFilter.BoxBlur(radius=1))
        brush = np.asarray(b_img, dtype=np.float32) / 255.0
        base = 0.62 + (brush - 0.5) * 0.18
        alb = np.stack([base * 0.94, base * 0.98, base * 1.04], axis=-1)
        Image.fromarray(np.clip(alb * 255, 0, 255).astype(np.uint8)).save(ti["albedo"])
        Image.fromarray(_height_to_normal(brush, strength=0.65)).save(ti["normal"])
        _save_orm(ti["orm"], np.full_like(brush, 0.96), np.clip(0.24 + (0.5 - brush) * 0.16, 0.16, 0.42), np.full_like(brush, 0.92))

    # 2. 2x2 Twill Carbon Fiber
    cf = {k: TEX_DIR / f"carbon_{k}.png" for k in ("albedo", "normal", "orm")}
    sets["carbon"] = cf
    if need(*cf.values()):
        idx = np.arange(TEX_RES, dtype=np.int32)
        gx, gy = np.meshgrid(idx, idx)
        cell = 16
        cx = (gx // cell) % 4
        cy = (gy // cell) % 4
        fx = (gx % cell) / float(cell)
        fy = (gy % cell) / float(cell)
        warp = ((cx + cy) % 4) < 2
        profile_x = np.sin(fx * math.pi)
        profile_y = np.sin(fy * math.pi)
        strand = np.where(warp, profile_x, profile_y)
        shade = np.where(warp, 0.10 + 0.08 * profile_x, 0.07 + 0.07 * profile_y)
        # Subtle clearcoat resin sheen
        alb = np.stack([shade * 0.95, shade * 1.0, shade * 1.08], axis=-1)
        Image.fromarray(np.clip(alb * 255, 0, 255).astype(np.uint8)).save(cf["albedo"])
        Image.fromarray(_height_to_normal(strand * 0.65, strength=2.2)).save(cf["normal"])
        rough = np.where(warp, 0.24 + 0.10 * (1.0 - profile_x), 0.30 + 0.10 * (1.0 - profile_y))
        _save_orm(cf["orm"], 0.80 + 0.20 * strand, rough, np.full_like(strand, 0.22))

    # 3. Stippled Diamond Grip Rubber
    rb = {k: TEX_DIR / f"rubber_{k}.png" for k in ("albedo", "normal", "orm")}
    sets["rubber"] = rb
    if need(*rb.values()):
        idx = np.arange(TEX_RES, dtype=np.float32) / TEX_RES * 96.0
        gx, gy = np.meshgrid(idx, idx)
        d1 = np.abs(np.mod(gx + gy, 1.0) - 0.5) * 2.0
        d2 = np.abs(np.mod(gx - gy, 1.0) - 0.5) * 2.0
        diamond = np.clip(1.0 - np.maximum(d1, d2), 0.0, 1.0)
        n = _tileable_noise(TEX_RES, 128, 303)
        h = np.clip(diamond * 0.72 + n * 0.14, 0.0, 1.0)
        val = 0.085 + h * 0.055
        alb = np.stack([val, val * 1.01, val * 1.04], axis=-1)
        Image.fromarray(np.clip(alb * 255, 0, 255).astype(np.uint8)).save(rb["albedo"])
        Image.fromarray(_height_to_normal(h, strength=3.0)).save(rb["normal"])
        _save_orm(rb["orm"], 0.72 + 0.28 * diamond, np.clip(0.86 - 0.14 * diamond, 0.65, 0.96), np.zeros_like(h))

    # 4. Pebbled Tactical Leather (high-contrast grain + bold double saddle stitching!)
    gl = {k: TEX_DIR / f"glove_leather_{k}.png" for k in ("albedo", "normal", "orm")}
    sets["glove_leather"] = gl
    if need(*gl.values()):
        n1 = _tileable_noise(TEX_RES, 144, 404)
        n2 = _tileable_noise(TEX_RES, 56, 405)
        n3 = _tileable_noise(TEX_RES, 16, 406)
        pebble = np.clip(np.sin(n1 * math.pi * 2.4) * 0.5 + 0.5, 0.0, 1.0)
        crease = np.power(np.abs(np.sin((n2 + n3 * 0.45) * math.pi * 3.2)), 0.30)
        h = np.clip(pebble * 0.46 + crease * 0.36 + n3 * 0.18, 0.0, 1.0)
        img = Image.fromarray(np.clip(np.stack([0.115 + h * 0.095, 0.110 + h * 0.088, 0.104 + h * 0.078], axis=-1) * 255, 0, 255).astype(np.uint8))
        h_img = Image.fromarray(np.clip(h * 255, 0, 255).astype(np.uint8), "L")
        draw = ImageDraw.Draw(img)
        hdraw = ImageDraw.Draw(h_img)
        # Double reinforced warm-tan saddle-stitching seam lines
        for sy in (512, 1024, 1536):
            draw.line([(0, sy), (TEX_RES, sy)], fill=(16, 17, 18), width=8)
            hdraw.line([(0, sy), (TEX_RES, sy)], fill=25, width=10)
            for off in (-20, 20):
                for sx in range(14, TEX_RES, 40):
                    draw.line([(sx, sy + off), (sx + 24, sy + off)], fill=(168, 152, 126), width=6)
                    hdraw.line([(sx, sy + off), (sx + 24, sy + off)], fill=250, width=8)
        img.save(gl["albedo"])
        h_arr = np.asarray(h_img, dtype=np.float32) / 255.0
        Image.fromarray(_height_to_normal(h_arr, strength=3.8)).save(gl["normal"])
        rough = np.clip(0.48 + (1.0 - h_arr) * 0.28, 0.34, 0.84)
        _save_orm(gl["orm"], 0.66 + 0.34 * h_arr, rough, np.zeros_like(h_arr))

    # 5. Ballistic Cordura Tactical Sleeve Fabric (authentic matte ripstop nylon + subtle organic fold shading)
    sl = {k: TEX_DIR / f"sleeve_cordura_{k}.png" for k in ("albedo", "normal", "orm")}
    sets["sleeve_cordura"] = sl
    if need(*sl.values()):
        idx = np.arange(TEX_RES, dtype=np.float32)
        gx, gy = np.meshgrid(idx, idx)
        # Tight woven ballistic nylon micro-basketweave + crisp ripstop grid
        weave = 0.5 + 0.18 * np.sin(gx * 1.15) * np.cos(gy * 1.15)
        rip_x = (np.mod(gx, 48.0) < 3.0).astype(np.float32)
        rip_y = (np.mod(gy, 48.0) < 3.0).astype(np.float32)
        rip = np.maximum(rip_x, rip_y) * 0.24
        # Broad natural cloth crease noise (NO zebra sine stripes!)
        folds = _tileable_noise(TEX_RES, 10, 505) * 0.55 + _tileable_noise(TEX_RES, 22, 507) * 0.45
        fine = _tileable_noise(TEX_RES, 128, 506)
        h = np.clip(weave * 0.36 + rip * 0.85 + folds * 0.24 + fine * 0.08, 0.0, 1.0)
        # Grounded Ranger-Olive tactical nylon tone
        r = np.clip(0.14 + h * 0.09 + folds * 0.025, 0, 1)
        g = np.clip(0.17 + h * 0.10 + folds * 0.028, 0, 1)
        b = np.clip(0.13 + h * 0.075 + folds * 0.020, 0, 1)
        img = Image.fromarray((np.stack([r, g, b], axis=-1) * 255).astype(np.uint8))
        h_img = Image.fromarray((h * 255).astype(np.uint8), "L")
        draw = ImageDraw.Draw(img)
        hdraw = ImageDraw.Draw(h_img)
        for sy in (256, 1280):
            draw.line([(0, sy), (TEX_RES, sy)], fill=(20, 24, 18), width=8)
            hdraw.line([(0, sy), (TEX_RES, sy)], fill=35, width=10)
            for sx in range(12, TEX_RES, 34):
                draw.line([(sx, sy - 16), (sx + 18, sy - 16)], fill=(124, 122, 104), width=4)
                draw.line([(sx, sy + 16), (sx + 18, sy + 16)], fill=(124, 122, 104), width=4)
                hdraw.line([(sx, sy - 16), (sx + 18, sy - 16)], fill=235, width=5)
                hdraw.line([(sx, sy + 16), (sx + 18, sy + 16)], fill=235, width=5)
        img.save(sl["albedo"])
        h_arr = np.asarray(h_img, dtype=np.float32) / 255.0
        Image.fromarray(_height_to_normal(h_arr, strength=2.6)).save(sl["normal"])
        _save_orm(sl["orm"], 0.74 + 0.26 * h_arr, np.clip(0.89 + (0.5 - h_arr) * 0.12, 0.80, 0.98), np.zeros_like(h_arr))

    # 6. Per-weapon 2K Parkerized Gunmetal with stenciled decals, fasteners, panel seams & edge wear
    weapon_decals = {
        "rifle": ("VK-9 PULSE", "AEGIS-SPEC  6.5MM", "S  •  1  •  A", "SN 0417-K // RESTRICTED", (36, 42, 50), (235, 160, 48)),
        "scatter": ("BRK-12 BREACHER", "12GA MAGNUM // HEAVY", "SAFE  •  FIRE", "SN 1108-B // CAMP RESERVE", (38, 40, 46), (224, 96, 48)),
        "rail": ("LSH-4 RAIL LANCE", "18KV HV-COIL // AP", "CAP  •  ARM  •  LCH", "SN 0084-R // SLAG GATE", (38, 46, 56), (62, 232, 224)),
        "arc": ("KLN-6 ARC LAUNCHER", "40MM PYRO // BLAST", "LOW  •  AIR  •  IMP", "SN 0239-A // KILN FOUNDRY", (46, 54, 42), (242, 186, 58)),
    }
    for wid, (title, sub, sel, sn, base_rgb, acc_rgb) in weapon_decals.items():
        wd = {k: TEX_DIR / f"gun_{wid}_{k}.png" for k in ("albedo", "normal", "orm")}
        sets[f"gun_{wid}"] = wd
        if need(*wd.values()):
            rng = random.Random(9001 + hash(wid) % 500)
            np_rng = np.random.default_rng(9001 + len(wid) * 37)
            streak = np_rng.normal(0, 1, (TEX_RES, 1)).astype(np.float32) * 0.03
            micro = np_rng.normal(0, 1, (TEX_RES, TEX_RES)).astype(np.float32) * 0.015
            oil = _tileable_noise(TEX_RES, 12, 700 + len(wid)) * 0.05
            lum = np.clip(0.5 + streak + micro - oil * 0.4, 0.3, 0.7)
            arr = np.stack([
                np.clip((base_rgb[0] / 255.0) * (0.72 + lum * 0.65), 0, 1),
                np.clip((base_rgb[1] / 255.0) * (0.72 + lum * 0.65), 0, 1),
                np.clip((base_rgb[2] / 255.0) * (0.72 + lum * 0.65), 0, 1),
            ], axis=-1)
            img = Image.fromarray((arr * 255).astype(np.uint8), "RGB")
            h_img = Image.fromarray((np.clip(lum, 0, 1) * 255).astype(np.uint8), "L")
            r_img = Image.fromarray((np.clip(0.42 + oil * 0.9 - micro * 1.4, 0.24, 0.68) * 255).astype(np.uint8), "L")
            m_img = Image.fromarray(np.full((TEX_RES, TEX_RES), 158, dtype=np.uint8), "L")

            d_alb = ImageDraw.Draw(img)
            d_h = ImageDraw.Draw(h_img)
            d_r = ImageDraw.Draw(r_img)
            d_m = ImageDraw.Draw(m_img)

            # Machined panel seams & hex fastener rows (sharper specular bevel lip!)
            for py in (440, 960, 1480):
                d_alb.line([(0, py), (TEX_RES, py)], fill=(10, 12, 16), width=9)
                d_alb.line([(0, py + 8), (TEX_RES, py + 8)], fill=(142, 156, 172), width=5)
                d_h.line([(0, py), (TEX_RES, py)], fill=12, width=10)
                d_h.line([(0, py + 8), (TEX_RES, py + 8)], fill=244, width=6)
                d_r.line([(0, py + 8), (TEX_RES, py + 8)], fill=48, width=5)
                d_m.line([(0, py + 8), (TEX_RES, py + 8)], fill=246, width=5)
            for px_i in range(96, TEX_RES, 256):
                for py_i in (478, 1518):
                    d_alb.ellipse([px_i - 14, py_i - 14, px_i + 14, py_i + 14], fill=(16, 20, 26), outline=(168, 182, 198), width=4)
                    d_h.ellipse([px_i - 14, py_i - 14, px_i + 14, py_i + 14], fill=36, outline=242, width=4)
                    d_m.ellipse([px_i - 14, py_i - 14, px_i + 14, py_i + 14], fill=240)

            # Realistic chipped bare-metal edge wear along panel boundaries
            for _ in range(360):
                ex = rng.randint(0, TEX_RES - 80)
                ey = rng.choice([436, 444, 448, 956, 964, 968, 1476, 1484, 1488, rng.randint(0, TEX_RES - 1)])
                ew = rng.randint(14, 72)
                col = rng.randint(162, 212)
                d_alb.line([(ex, ey), (ex + ew, ey)], fill=(col, col + 6, col + 12), width=rng.randint(2, 5))
                d_r.line([(ex, ey), (ex + ew, ey)], fill=42, width=4)
                d_m.line([(ex, ey), (ex + ew, ey)], fill=252, width=4)

            # Crisp tactical stencil decals
            f_lg = _load_font(86)
            f_sm = _load_font(48, mono=True)
            d_alb.text((150, 610), title, fill=(232, 238, 244), font=f_lg)
            d_alb.text((154, 720), sub, fill=(192, 202, 214), font=f_sm)
            d_alb.text((1260, 624), sel, fill=acc_rgb, font=f_sm)
            d_alb.text((154, 1110), sn, fill=(180, 190, 204), font=f_sm)
            for cx in range(1260, 1780, 68):
                d_alb.polygon([(cx, 1104), (cx + 34, 1104), (cx + 10, 1172), (cx - 24, 1172)], fill=acc_rgb)

            img.save(wd["albedo"])
            Image.fromarray(_height_to_normal(np.asarray(h_img, dtype=np.float32) / 255.0, strength=3.6)).save(wd["normal"])
            _save_orm(wd["orm"], np.full((TEX_RES, TEX_RES), 0.92, dtype=np.float32), np.asarray(r_img, dtype=np.float32) / 255.0, np.asarray(m_img, dtype=np.float32) / 255.0)

    return sets


# ---------------------------------------------------------------------------
# Blender Scene & Material Helpers (deduplicated images, zero *.001 clones)
# ---------------------------------------------------------------------------
def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_img(path: Path, colorspace: str = "sRGB") -> bpy.types.Image:
    name = path.name
    if name in bpy.data.images:
        return bpy.data.images[name]
    img = bpy.data.images.load(str(path), check_existing=True)
    img.name = name
    img.colorspace_settings.name = colorspace
    return img


def make_mat(
    name: str,
    tex_set: dict[str, Path] | None = None,
    base_color: tuple[float, float, float, float] = (0.5, 0.5, 0.5, 1.0),
    metallic: float = 0.0,
    roughness: float = 0.5,
    coat: float = 0.0,
    normal_str: float = 0.45,
    uv_scale: float = 1.0,
    emission: tuple[float, float, float, float] | None = None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
) -> bpy.types.Material:
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Alpha"].default_value = alpha
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    if tex_set is not None:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

        ta = nt.nodes.new("ShaderNodeTexImage")
        ta.image = load_img(tex_set["albedo"], "sRGB")
        nt.links.new(mp.outputs["Vector"], ta.inputs["Vector"])
        nt.links.new(ta.outputs["Color"], bsdf.inputs["Base Color"])

        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = load_img(tex_set["normal"], "Non-Color")
        nt.links.new(mp.outputs["Vector"], tn.inputs["Vector"])
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_str
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

        to = nt.nodes.new("ShaderNodeTexImage")
        to.image = load_img(tex_set["orm"], "Non-Color")
        nt.links.new(mp.outputs["Vector"], to.inputs["Vector"])
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(to.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    return mat


def _box_uv(mesh: bpy.types.Mesh, scale: float = 2.0) -> None:
    uv = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            if ax >= ay and ax >= az:
                # Mirror U on -X face so camera-facing left flank stencils read left-to-right.
                u = (v.y if n.x >= 0 else -v.y) * scale + 0.5
                uv.data[li].uv = (u, v.z * scale + 0.5)
            elif ay >= ax and ay >= az:
                # For add_extrude rotated +90 deg around Y, local +Y faces -X (camera-facing left flank), so flip U there.
                u = (-v.x if n.y > 0 else v.x) * scale + 0.5
                uv.data[li].uv = (u, v.z * scale + 0.5)
            else:
                uv.data[li].uv = (v.x * scale + 0.5, v.y * scale + 0.5)


def _finish(col, name, bm, mat, pos, rot=(0.0, 0.0, 0.0), smooth=True, uv_scale=2.0):
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    _box_uv(mesh, uv_scale)
    for p in mesh.polygons:
        p.use_smooth = smooth
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tb(*pos)
    obj.rotation_euler = rtb(*rot)
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def add_box(col, name, sx, sy, sz, pos, mat, rot=(0, 0, 0), bevel=0.0025, segs=2, uv_scale=2.2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sz, sy, 1.0)))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(sx, sy, sz) * 0.36), segments=segs, affect="EDGES", clamp_overlap=True)
    return _finish(col, name, bm, mat, pos, rot, smooth=bevel > 0, uv_scale=uv_scale)


def add_cyl(col, name, r1, r2, h, pos, mat, rot=(0, 0, 0), segs=24, bevel=0.001, uv_scale=2.5):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=h)
    if bevel > 0:
        rims = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4]
        if rims:
            bmesh.ops.bevel(bm, geom=rims, offset=min(bevel, min(r1, r2, h) * 0.25), segments=1, affect="EDGES", clamp_overlap=True)
    return _finish(col, name, bm, mat, pos, rot, smooth=True, uv_scale=uv_scale)


def add_tube(col, name, r1_out, r2_out, r1_in, r2_in, h, pos, mat, rot=(0, 0, 0), segs=28):
    """Build a true hollow thick-walled tube (for see-through sniper scopes & shrouds)."""
    bm = bmesh.new()
    o0, o1, i0, i1 = [], [], [], []
    hz = h * 0.5
    for k in range(segs):
        a = k / segs * math.tau
        ca, sa = math.cos(a), math.sin(a)
        o0.append(bm.verts.new((ca * r1_out, sa * r1_out, -hz)))
        o1.append(bm.verts.new((ca * r2_out, sa * r2_out, hz)))
        i0.append(bm.verts.new((ca * r1_in, sa * r1_in, -hz)))
        i1.append(bm.verts.new((ca * r2_in, sa * r2_in, hz)))
    for k in range(segs):
        k2 = (k + 1) % segs
        bm.faces.new((o0[k], o0[k2], o1[k2], o1[k]))  # outer wall
        bm.faces.new((i0[k2], i0[k], i1[k], i1[k2]))  # inner wall
        bm.faces.new((o0[k2], o0[k], i0[k], i0[k2]))  # bottom rim
        bm.faces.new((o1[k], o1[k2], i1[k2], i1[k]))  # top rim
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _finish(col, name, bm, mat, pos, rot, smooth=True, uv_scale=2.5)


def add_torus(col, name, R, r, pos, mat, rot=(0, 0, 0), major=28, minor=12):
    bm = bmesh.new()
    rings = []
    for i in range(major):
        a = (i / major) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(minor):
            b = (j / minor) * math.tau
            cb, sb = math.cos(b), math.sin(b)
            ring.append(bm.verts.new(((R + r * cb) * ca, (R + r * cb) * sa, r * sb)))
        rings.append(ring)
    for i in range(major):
        i2 = (i + 1) % major
        for j in range(minor):
            j2 = (j + 1) % minor
            bm.faces.new((rings[i][j], rings[i2][j], rings[i2][j2], rings[i][j2]))
    return _finish(col, name, bm, mat, pos, rot, smooth=True, uv_scale=3.0)


def add_extrude(col, name, pts, depth, pos, mat, rot=(0, 0, 0), bevel=0.003, segs=2, uv_scale=2.0):
    """Extrude a 2D (x, y) profile along local -Z/Z with beveled machined edges."""
    bm = bmesh.new()
    vs_f = [bm.verts.new((px, -depth * 0.5, py)) for px, py in pts]
    vs_b = [bm.verts.new((px, depth * 0.5, py)) for px, py in pts]
    n = len(pts)
    bm.faces.new(vs_f)
    bm.faces.new(list(reversed(vs_b)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((vs_f[i], vs_b[i], vs_b[j], vs_f[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, depth * 0.25), segments=segs, affect="EDGES", clamp_overlap=True)
    return _finish(col, name, bm, mat, pos, rot, smooth=True, uv_scale=uv_scale)


def add_capsule_seg(col, name, p0, p1, r0, r1, mat, segs=16, rings=6):
    """Smooth tapered anatomical limb/phalanx segment between two Three.js points."""
    a, b = Vector(p0), Vector(p1)
    d = b - a
    length = d.length
    if length < 1e-5:
        return None
    bm = bmesh.new()
    ring_verts = []
    # Build capsule along local +Z, then rotate to direction
    for ri in range(rings + 1):
        t = ri / rings
        # Gentle organic bulge at knuckle midpoint
        bulge = 1.0 + 0.08 * math.sin(t * math.pi)
        r = (r0 * (1.0 - t) + r1 * t) * bulge
        z = t * length
        row = []
        for si in range(segs):
            ang = si / segs * math.tau
            row.append(bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, z)))
        ring_verts.append(row)
    # Rounded end caps
    v_start = bm.verts.new((0, 0, -r0 * 0.42))
    v_end = bm.verts.new((0, 0, length + r1 * 0.42))
    for si in range(segs):
        sj = (si + 1) % segs
        bm.faces.new((v_start, ring_verts[0][sj], ring_verts[0][si]))
        bm.faces.new((v_end, ring_verts[-1][si], ring_verts[-1][sj]))
    for ri in range(rings):
        for si in range(segs):
            sj = (si + 1) % segs
            bm.faces.new((ring_verts[ri][si], ring_verts[ri][sj], ring_verts[ri + 1][sj], ring_verts[ri + 1][si]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    _box_uv(mesh, scale=6.0)
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    a_b, b_b = tb(*p0), tb(*p1)
    dir_b = (b_b - a_b).normalized()
    obj.location = a_b
    obj.rotation_euler = Vector((0, 0, 1)).rotation_difference(dir_b).to_euler("XYZ")
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def join_objects(objs: list[bpy.types.Object], name: str, col: bpy.types.Collection) -> bpy.types.Object:
    bpy.ops.object.select_all(action="DESELECT")
    valid = [o for o in objs if o is not None]
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    # Ensure exact single collection membership
    for c in list(joined.users_collection):
        c.objects.unlink(joined)
    col.objects.link(joined)
    return joined


def total_tris(objs: list[bpy.types.Object]) -> int:
    deps = bpy.context.evaluated_depsgraph_get()
    total = 0
    for o in objs:
        if o.type != "MESH":
            continue
        eo = o.evaluated_get(deps)
        me = eo.to_mesh()
        me.calc_loop_triangles()
        total += len(me.loop_triangles)
        eo.to_mesh_clear()
    return total


def export_pair(out_lod0: Path, out_lod1: Path, lod1_ratio: float = 0.42) -> tuple[int, int]:
    """Export current scene as hero LOD0 GLB (2K WebP/lossy + Draco) + decimated LOD1 GLB."""
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    t0 = total_tris(meshes)
    bpy.ops.export_scene.gltf(
        filepath=str(out_lod0),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=88,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    # Build clean LOD1 via Decimate on every mesh > 80 tris + lighter texture compression
    for o in meshes:
        if len(o.data.polygons) > 80:
            mod = o.modifiers.new("LOD1", "DECIMATE")
            mod.ratio = lod1_ratio
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier=mod.name)
    t1 = total_tris(meshes)
    bpy.ops.export_scene.gltf(
        filepath=str(out_lod1),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=70,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"[weapons-hq] {out_lod0.name}: {t0} tris ({out_lod0.stat().st_size // 1024} KB) | {out_lod1.name}: {t1} tris ({out_lod1.stat().st_size // 1024} KB)")
    return t0, t1


def common_mats(tex: dict[str, dict[str, Path]], gun_key: str):
    return {
        "gun": make_mat(f"Mat_{gun_key}_Gunmetal", tex[gun_key], metallic=0.66, roughness=0.36, normal_str=0.64, uv_scale=1.0),
        "dark": make_mat("Mat_GunDark", tex["titanium"], base_color=(0.14, 0.16, 0.19, 1.0), metallic=0.72, roughness=0.38, normal_str=0.40, uv_scale=2.0),
        "ti": make_mat("Mat_Titanium", tex["titanium"], metallic=0.90, roughness=0.25, normal_str=0.36, uv_scale=2.2),
        "edge": make_mat("Mat_EdgeHighlight", tex["titanium"], base_color=(0.68, 0.72, 0.76, 1.0), metallic=0.94, roughness=0.22, normal_str=0.28, uv_scale=3.0),
        "copper": make_mat("Mat_Copper", None, base_color=(0.86, 0.48, 0.24, 1.0), metallic=0.95, roughness=0.24),
        "brass": make_mat("Mat_Brass", None, base_color=(0.90, 0.72, 0.28, 1.0), metallic=0.94, roughness=0.26),
        "crimson": make_mat("Mat_CrimsonShell", None, base_color=(0.68, 0.16, 0.10, 1.0), metallic=0.05, roughness=0.32, coat=0.55),
        "ceramic": make_mat("Mat_Ceramic", tex["titanium"], base_color=(0.56, 0.53, 0.45, 1.0), metallic=0.14, roughness=0.44, coat=0.32, normal_str=0.32, uv_scale=2.0),
        "olive": make_mat("Mat_OlivePaint", tex["titanium"], base_color=(0.24, 0.28, 0.20, 1.0), metallic=0.18, roughness=0.44, coat=0.28, normal_str=0.34, uv_scale=2.0),
        "walnut": make_mat("Mat_Walnut", None, base_color=(0.22, 0.14, 0.09, 1.0), metallic=0.0, roughness=0.52, coat=0.22),
        "carbon": make_mat("Mat_Carbon", tex["carbon"], metallic=0.28, roughness=0.28, coat=0.38, normal_str=0.78, uv_scale=4.2),
        "rubber": make_mat("Mat_Rubber", tex["rubber"], metallic=0.0, roughness=0.90, normal_str=0.82, uv_scale=5.0),
        "glass_cyan": make_mat("Mat_OpticGlass", None, base_color=(0.14, 0.52, 0.58, 1.0), metallic=0.25, roughness=0.04, coat=1.0, alpha=0.22),
        "glass_scope": make_mat("Mat_ScopeGlass", None, base_color=(0.04, 0.16, 0.20, 1.0), metallic=0.55, roughness=0.02, coat=1.0, alpha=0.58),
        "glow_cyan": make_mat("Mat_GlowCyan", None, base_color=(0.16, 0.96, 0.92, 1.0), emission=(0.16, 0.96, 0.92, 1.0), emission_strength=2.6),
        "glow_amber": make_mat("Mat_GlowAmber", None, base_color=(1.0, 0.62, 0.14, 1.0), emission=(1.0, 0.62, 0.14, 1.0), emission_strength=2.4),
        "bore": make_mat("Mat_BoreBlack", None, base_color=(0.015, 0.016, 0.018, 1.0), metallic=0.1, roughness=0.95),
    }


# ---------------------------------------------------------------------------
# 1. VK-9 Pulse Rifle (2K Ultra PBR, beveled receiver, M-LOK, EOTech, fluted barrel)
# ---------------------------------------------------------------------------
def build_vk9_rifle(tex: dict[str, dict[str, Path]]) -> None:
    clear_scene()
    col = bpy.data.collections.new("VK9")
    bpy.context.scene.collection.children.link(col)
    m = common_mats(tex, "gun_rifle")

    # Main upper/lower receiver & skeleton buttstock
    pts_rec = [
        (-0.31, -0.014), (-0.31, 0.040), (-0.24, 0.056), (0.11, 0.056), (0.15, 0.036), (0.31, 0.028),
        (0.32, -0.072), (0.275, -0.078), (0.165, -0.022), (0.105, -0.028), (0.082, -0.142),
        (0.032, -0.142), (0.032, -0.036), (-0.026, -0.038), (-0.054, -0.054), (-0.125, -0.046),
    ]
    add_extrude(col, "VK9_Receiver", pts_rec, 0.046, (0, 0, 0), m["gun"], rot=(0, math.pi / 2, 0), bevel=0.0075, segs=3, uv_scale=2.2)
    # Subtle flush machined chamfer highlight rails & countersunk hex fasteners
    for s in (-1, 1):
        add_box(col, f"VK9_EdgeTop_{s}", 0.0024, 0.0024, 0.365, (s * 0.0230, 0.054, -0.068), m["edge"], rot=(0, 0, math.pi / 4), bevel=0.0006)
        add_box(col, f"VK9_EdgeShroud_{s}", 0.0022, 0.0022, 0.208, (s * 0.0282, 0.048, -0.166), m["edge"], rot=(0, 0, math.pi / 4), bevel=0.0006)
        add_box(col, f"VK9_EdgeLow_{s}", 0.0022, 0.0022, 0.206, (s * 0.0282, -0.004, -0.166), m["edge"], rot=(0, 0, math.pi / 4), bevel=0.0006)
        for bx in (-0.24, -0.18, -0.12, -0.06, 0.04, 0.11):
            add_cyl(col, f"VK9_Bolt_{s}_{int(bx*100)}", 0.0030, 0.0030, 0.003, (s * 0.0278, 0.036, bx), m["edge"], rot=(0, 0, math.pi / 2), segs=6)
    # Picatinny top rail + 15 cross-slot lugs
    add_box(col, "VK9_TopRail", 0.026, 0.012, 0.36, (0, 0.062, -0.105), m["dark"], bevel=0.002)
    for i in range(15):
        add_box(col, f"VK9_Lug_{i}", 0.030, 0.0065, 0.011, (0, 0.070, -0.272 + i * 0.024), m["dark"], bevel=0.001)
    # Ceramic side armor shroud & cheek piece
    add_box(col, "VK9_Shroud_F", 0.057, 0.054, 0.214, (0, 0.022, -0.166), m["ceramic"], bevel=0.008, segs=3)
    add_box(col, "VK9_Shroud_R", 0.059, 0.026, 0.132, (0, 0.031, 0.046), m["ceramic"], bevel=0.006, segs=2)
    add_box(col, "VK9_Stock", 0.052, 0.064, 0.098, (0, -0.024, 0.250), m["ceramic"], bevel=0.010, segs=3)
    # Fluted stainless barrel + gas block + gas tube + cooling rings
    add_cyl(col, "VK9_Barrel", 0.0114, 0.0118, 0.236, (0, 0.014, -0.394), m["ti"], rot=(math.pi / 2, 0, 0), segs=28)
    add_cyl(col, "VK9_GasTube", 0.0052, 0.0052, 0.174, (0, 0.036, -0.334), m["ti"], rot=(math.pi / 2, 0, 0), segs=16)
    add_box(col, "VK9_GasBlock", 0.026, 0.039, 0.030, (0, 0.022, -0.342), m["ti"], bevel=0.004)
    for z in (-0.31, -0.38, -0.435):
        add_torus(col, f"VK9_FluteRing_{int(-z*100)}", 0.0128, 0.0022, (0, 0.014, z), m["ti"], rot=(math.pi / 2, 0, 0))
    # 3-chamber ported muzzle brake & bore cavity
    add_box(col, "VK9_Brake", 0.028, 0.030, 0.092, (0, 0.014, -0.494), m["gun"], bevel=0.0045, segs=2)
    add_cyl(col, "VK9_Bore", 0.0085, 0.0085, 0.014, (0, 0.014, -0.538), m["bore"], rot=(math.pi / 2, 0, 0), segs=20)
    for i in range(3):
        add_box(col, f"VK9_BrakeSlot_{i}", 0.032, 0.013, 0.009, (0, 0.014, -0.468 - i * 0.020), m["bore"], bevel=0.001)
    # Armored EOTech-class open reflex optic
    add_box(col, "VK9_OpticBase", 0.040, 0.018, 0.080, (0, 0.078, 0.0), m["dark"], bevel=0.004, segs=2)
    add_box(col, "VK9_OpticHoodTop", 0.044, 0.0055, 0.064, (0, 0.132, 0.0), m["gun"], bevel=0.002)
    for s in (-1, 1):
        add_box(col, f"VK9_OpticWall_{s}", 0.0055, 0.052, 0.062, (s * 0.021, 0.106, 0.0), m["dark"], bevel=0.002)
        add_cyl(col, f"VK9_OpticBtn_{s}", 0.004, 0.004, 0.007, (s * 0.025, 0.090, 0.004), m["ti"], rot=(0, 0, math.pi / 2), segs=12)
    add_box(col, "VK9_OpticLens", 0.036, 0.036, 0.0022, (0, 0.105, -0.004), m["glass_cyan"], bevel=0.0)
    add_box(col, "VK9_OpticBezel", 0.040, 0.022, 0.010, (0, 0.076, 0.042), m["dark"], rot=(-0.22, 0, 0), bevel=0.0025)
    # Floating holographic reticle
    add_box(col, "VK9_RetDot", 0.0022, 0.0022, 0.001, (0, 0.105, -0.003), m["glow_cyan"], bevel=0)
    add_box(col, "VK9_RetL", 0.0065, 0.0012, 0.001, (-0.008, 0.105, -0.003), m["glow_cyan"], bevel=0)
    add_box(col, "VK9_RetR", 0.0065, 0.0012, 0.001, (0.008, 0.105, -0.003), m["glow_cyan"], bevel=0)
    add_box(col, "VK9_RetT", 0.0012, 0.0065, 0.001, (0, 0.113, -0.003), m["glow_cyan"], bevel=0)
    add_box(col, "VK9_RetB", 0.0012, 0.0065, 0.001, (0, 0.097, -0.003), m["glow_cyan"], bevel=0)
    # Side M-LOK PEQ-15 laser box + glowing side conduits + backup iron sight
    add_box(col, "VK9_PEQ", 0.024, 0.026, 0.094, (-0.039, 0.022, -0.222), m["dark"], bevel=0.004)
    add_cyl(col, "VK9_PEQLens", 0.0075, 0.0075, 0.018, (-0.040, 0.022, -0.270), m["ti"], rot=(math.pi / 2, 0, 0), segs=16)
    add_box(col, "VK9_IronFront", 0.012, 0.018, 0.014, (0, 0.079, -0.295), m["ti"], bevel=0.002)
    # Ergonomic carbon grip, angled foregrip, cheek riser, rubber buttpad, trigger & guard
    add_box(col, "VK9_Cheek", 0.042, 0.014, 0.098, (0, 0.027, 0.236), m["carbon"], bevel=0.004)
    add_box(col, "VK9_PistolGrip", 0.046, 0.078, 0.040, (0, -0.088, 0.056), m["carbon"], rot=(-0.24, 0, 0), bevel=0.007, segs=3)
    add_box(col, "VK9_AFG", 0.034, 0.026, 0.096, (0, -0.022, -0.195), m["carbon"], rot=(0.16, 0, 0), bevel=0.006, segs=3)
    add_box(col, "VK9_Buttpad", 0.048, 0.086, 0.020, (0, -0.024, 0.316), m["rubber"], bevel=0.005, segs=2)
    add_box(col, "VK9_TrigGuard", 0.016, 0.005, 0.050, (0, -0.062, 0.010), m["gun"], bevel=0.001)
    add_box(col, "VK9_Trigger", 0.006, 0.024, 0.006, (0, -0.044, 0.018), m["ti"], rot=(-0.32, 0, 0), bevel=0.0015)
    # Forward assist, brass deflector, takedown pins, ventilated handguard slots
    add_box(col, "VK9_Deflector", 0.014, 0.017, 0.019, (0.030, 0.026, 0.066), m["gun"], rot=(0, 0.4, 0), bevel=0.002)
    add_cyl(col, "VK9_FwdAssist", 0.0062, 0.0072, 0.022, (0.030, 0.014, 0.092), m["ti"], rot=(0.2, 0.55, 0), segs=12)
    for i in range(6):
        add_box(col, f"VK9_VentT_{i}", 0.062, 0.006, 0.014, (0, 0.029, -0.246 + i * 0.030), m["bore"], bevel=0.001)
        add_box(col, f"VK9_VentB_{i}", 0.060, 0.005, 0.012, (0, 0.004, -0.246 + i * 0.030), m["bore"], bevel=0.001)
    for s in (-1, 1):
        add_box(col, f"VK9_GlowSide_{s}", 0.003, 0.0044, 0.145, (s * 0.0305, 0.014, -0.160), m["glow_cyan"], bevel=0)
        add_box(col, f"VK9_GlowAmber_{s}", 0.0028, 0.0036, 0.042, (s * 0.030, 0.031, 0.044), m["glow_amber"], bevel=0)
        for pz, py in ((0.080, -0.005), (-0.050, 0.0), (-0.140, 0.032)):
            add_cyl(col, f"VK9_Pin_{s}_{int(pz*100)}", 0.0048, 0.0048, 0.011, (s * 0.0275, py, pz), m["ti"], rot=(0, 0, math.pi / 2), segs=12)

    # Moving Mag (separate named object VK9_Mag!)
    mag_parts = [
        add_box(col, "VK9_Mag_Body", 0.031, 0.128, 0.058, (0, -0.102, -0.038), m["carbon"], rot=(0.12, 0, 0), bevel=0.006, segs=3),
        add_box(col, "VK9_Mag_Base", 0.037, 0.018, 0.066, (0, -0.166, -0.030), m["gun"], rot=(0.12, 0, 0), bevel=0.004, segs=2),
        add_cyl(col, "VK9_Mag_Round", 0.005, 0.003, 0.036, (0, -0.042, -0.044), m["brass"], rot=(math.pi / 2, 0, 0), segs=12),
    ]
    for i in range(3):
        mag_parts.append(add_box(col, f"VK9_Mag_Rib_{i}", 0.036, 0.006, 0.058, (0, -0.076 - i * 0.026, -0.041 + i * 0.003), m["gun"], rot=(0.12, 0, 0), bevel=0.001))
    join_objects(mag_parts, "VK9_Mag", col)

    # Moving Bolt Carrier / Charging Handle (VK9_Slide!)
    slide_parts = [
        add_box(col, "VK9_Slide_Bolt", 0.016, 0.020, 0.066, (0.029, 0.034, 0.042), m["ti"], bevel=0.003),
        add_cyl(col, "VK9_Slide_Arm", 0.0052, 0.0052, 0.028, (0.044, 0.036, 0.048), m["dark"], rot=(0, 0, math.pi / 2), segs=12),
        add_cyl(col, "VK9_Slide_Knob", 0.0078, 0.0078, 0.012, (0.056, 0.036, 0.048), m["ti"], rot=(0, 0, math.pi / 2), segs=16),
    ]
    join_objects(slide_parts, "VK9_Slide", col)

    export_pair(OUT_MODELS / "vk9-rifle-hero.glb", OUT_MODELS / "vk9-rifle-lod1.glb", lod1_ratio=0.45)


# ---------------------------------------------------------------------------
# 2. Breaker Scattergun (twin-bore breacher, heat shield, side shell saddle)
# ---------------------------------------------------------------------------
def build_breaker_scatter(tex: dict[str, dict[str, Path]]) -> None:
    clear_scene()
    col = bpy.data.collections.new("Scatter")
    bpy.context.scene.collection.children.link(col)
    m = common_mats(tex, "gun_scatter")

    # Heavy receiver & carved walnut/carbon stock
    add_box(col, "Sc_Receiver", 0.070, 0.056, 0.258, (0, 0.022, -0.060), m["gun"], bevel=0.010, segs=3)
    for s in (-1, 1):
        add_box(col, f"Sc_EdgeTop_{s}", 0.0024, 0.0024, 0.244, (s * 0.0342, 0.049, -0.060), m["edge"], rot=(0, 0, math.pi / 4), bevel=0.0006)
        add_box(col, f"Sc_EdgeBot_{s}", 0.0022, 0.0022, 0.244, (s * 0.0342, -0.004, -0.060), m["edge"], rot=(0, 0, math.pi / 4), bevel=0.0006)
        for bz in (-0.15, -0.09, -0.03, 0.03):
            add_cyl(col, f"Sc_Bolt_{s}_{int(bz*100)}", 0.0030, 0.0030, 0.003, (s * 0.0342, 0.024, bz), m["edge"], rot=(0, 0, math.pi / 2), segs=6)
    pts_stock = [
        (-0.21, -0.032), (-0.21, 0.052), (0.13, 0.056), (0.17, 0.034), (0.34, 0.004),
        (0.34, -0.104), (0.295, -0.104), (0.15, -0.032), (0.10, -0.032), (0.072, -0.136),
        (0.026, -0.136), (0.030, -0.038),
    ]
    add_extrude(col, "Sc_Stock", pts_stock, 0.058, (0, 0, 0), m["walnut"], rot=(0, math.pi / 2, 0), bevel=0.006, segs=3, uv_scale=2.0)
    add_box(col, "Sc_CheekPad", 0.054, 0.022, 0.114, (0, 0.035, 0.240), m["carbon"], rot=(-0.14, 0, 0), bevel=0.006, segs=2)
    add_box(col, "Sc_Buttpad", 0.058, 0.102, 0.022, (0, -0.050, 0.344), m["rubber"], bevel=0.005, segs=2)
    # Twin side-by-side heavy barrels + deep bore cavities + toothed breacher choke crown
    for x in (-0.0175, 0.0175):
        add_cyl(col, f"Sc_Barrel_{x:+.2f}", 0.0180, 0.0180, 0.448, (x, 0.034, -0.362), m["dark"], rot=(math.pi / 2, 0, 0), segs=28)
        add_cyl(col, f"Sc_Bore_{x:+.2f}", 0.0132, 0.0132, 0.018, (x, 0.034, -0.586), m["bore"], rot=(math.pi / 2, 0, 0), segs=22)
    add_box(col, "Sc_Choke", 0.084, 0.052, 0.056, (0, 0.034, -0.556), m["ti"], bevel=0.006, segs=2)
    # Tubular magazine + barrel clamp
    add_cyl(col, "Sc_MagTube", 0.0156, 0.0156, 0.350, (0, -0.008, -0.342), m["ti"], rot=(math.pi / 2, 0, 0), segs=24)
    add_box(col, "Sc_Clamp", 0.048, 0.068, 0.028, (0, 0.014, -0.462), m["ti"], bevel=0.004)
    # Perforated stainless heat shield
    add_box(col, "Sc_HeatShield", 0.076, 0.013, 0.328, (0, 0.059, -0.342), m["ti"], bevel=0.003)
    for i in range(8):
        add_box(col, f"Sc_HS_Rib_{i}", 0.079, 0.008, 0.012, (0, 0.062, -0.212 - i * 0.036), m["gun"], bevel=0.002)
    # Side shell saddle with 5 glossy crimson 12GA shells & brass heads
    add_box(col, "Sc_Saddle", 0.013, 0.034, 0.148, (0.040, 0.018, 0.020), m["dark"], bevel=0.0025)
    for i in range(5):
        z = -0.036 + i * 0.028
        add_cyl(col, f"Sc_ShellBrass_{i}", 0.0118, 0.0118, 0.015, (0.046, -0.004, z), m["brass"], segs=18)
        add_cyl(col, f"Sc_ShellHull_{i}", 0.0112, 0.0112, 0.044, (0.046, 0.024, z), m["crimson"], segs=18)
    # Top Picatinny rail, armored reflex sight hood, fiber-optic front bead, AR glass & reticle
    add_box(col, "Sc_TopRail", 0.028, 0.010, 0.188, (0, 0.058, 0.010), m["dark"], bevel=0.002)
    add_box(col, "Sc_OpticBase", 0.050, 0.014, 0.066, (0, 0.070, 0.020), m["dark"], bevel=0.004)
    add_box(col, "Sc_OpticHood", 0.052, 0.007, 0.056, (0, 0.118, 0.020), m["gun"], bevel=0.002)
    for s in (-1, 1):
        add_box(col, f"Sc_OpticWall_{s}", 0.0065, 0.046, 0.056, (s * 0.023, 0.096, 0.020), m["dark"], bevel=0.002)
    add_box(col, "Sc_OpticLens", 0.040, 0.038, 0.0022, (0, 0.096, 0.018), m["glass_cyan"], bevel=0)
    add_torus(col, "Sc_RetRing", 0.011, 0.0012, (0, 0.096, 0.019), m["glow_amber"], rot=(math.pi / 2, 0, 0), major=24, minor=8)
    add_box(col, "Sc_RetDot", 0.0026, 0.0026, 0.001, (0, 0.096, 0.019), m["glow_amber"], bevel=0)
    add_box(col, "Sc_Bezel", 0.040, 0.022, 0.011, (0, 0.069, 0.056), m["dark"], rot=(-0.24, 0, 0), bevel=0.0025)
    add_box(col, "Sc_FrontBead", 0.008, 0.018, 0.012, (0, 0.076, -0.532), m["glow_amber"], bevel=0.002)
    add_box(col, "Sc_BoltWin", 0.011, 0.024, 0.070, (0.034, 0.028, -0.055), m["ti"], bevel=0.002)
    add_box(col, "Sc_TrigGuard", 0.018, 0.005, 0.050, (0, -0.064, 0.010), m["gun"], bevel=0.001)
    add_box(col, "Sc_Trigger", 0.007, 0.024, 0.006, (0, -0.045, 0.018), m["ti"], rot=(-0.3, 0, 0), bevel=0.0015)
    for i in range(4):
        add_box(col, f"Sc_ChargePip_{i}", 0.0028, 0.020, 0.0042, (-0.036, 0.024, 0.035 - i * 0.012), m["glow_amber"], bevel=0)

    # Moving Mag insert (for reload animation)
    mag_parts = [
        add_cyl(col, "Scatter_Mag_Shell", 0.012, 0.012, 0.054, (0, -0.024, -0.040), m["crimson"], rot=(math.pi / 2, 0, 0), segs=16),
        add_cyl(col, "Scatter_Mag_Brass", 0.0125, 0.0125, 0.014, (0, -0.024, -0.012), m["brass"], rot=(math.pi / 2, 0, 0), segs=16),
    ]
    join_objects(mag_parts, "Scatter_Mag", col)

    # Moving Pump Forend + Dual Action Bars (Scatter_Slide)
    slide_parts = [
        add_box(col, "Sc_Pump", 0.070, 0.056, 0.168, (0, -0.012, -0.320), m["rubber"], bevel=0.014, segs=3),
        add_box(col, "Sc_Handstop", 0.050, 0.026, 0.018, (0, -0.044, -0.392), m["gun"], rot=(-0.25, 0, 0), bevel=0.004),
    ]
    for i in range(7):
        slide_parts.append(add_box(col, f"Sc_PumpRib_{i}", 0.075, 0.044, 0.006, (0, -0.012, -0.258 - i * 0.021), m["dark"], bevel=0.002))
    for s in (-1, 1):
        slide_parts.append(add_cyl(col, f"Sc_ActBar_{s}", 0.0042, 0.0042, 0.180, (s * 0.024, -0.012, -0.180), m["ti"], rot=(math.pi / 2, 0, 0), segs=10))
    join_objects(slide_parts, "Scatter_Slide", col)

    export_pair(OUT_MODELS / "breaker-scatter-hero.glb", OUT_MODELS / "breaker-scatter-lod1.glb", lod1_ratio=0.42)


# ---------------------------------------------------------------------------
# 3. Longshore Rail Lance (copper EM coils, ceramic rails, true AR sniper scope)
# ---------------------------------------------------------------------------
def build_longshore_rail(tex: dict[str, dict[str, Path]]) -> None:
    clear_scene()
    col = bpy.data.collections.new("Rail")
    bpy.context.scene.collection.children.link(col)
    m = common_mats(tex, "gun_rail")

    pts_ch = [
        (-0.25, -0.022), (-0.25, 0.054), (0.19, 0.058), (0.37, 0.032), (0.37, -0.084), (0.32, -0.084),
        (0.18, -0.022), (0.12, -0.032), (0.092, -0.146), (0.045, -0.146), (0.045, -0.038), (-0.11, -0.054),
    ]
    add_extrude(col, "Rl_Chassis", pts_ch, 0.054, (0, 0, 0), m["gun"], rot=(0, math.pi / 2, 0), bevel=0.008, segs=3, uv_scale=2.0)
    for s in (-1, 1):
        add_box(col, f"Rl_EdgeTop_{s}", 0.0024, 0.0024, 0.420, (s * 0.0268, 0.054, -0.045), m["edge"], rot=(0, 0, math.pi / 4), bevel=0.0006)
        add_box(col, f"Rl_EdgeBot_{s}", 0.0022, 0.0022, 0.340, (s * 0.0268, -0.018, -0.060), m["edge"], rot=(0, 0, math.pi / 4), bevel=0.0006)
        for bz in (-0.21, -0.14, -0.06, 0.02, 0.11):
            add_cyl(col, f"Rl_Bolt_{s}_{int(bz*100)}", 0.0030, 0.0030, 0.003, (s * 0.0268, 0.036, bz), m["edge"], rot=(0, 0, math.pi / 2), segs=6)
    add_box(col, "Rl_MuzzleDamp", 0.066, 0.088, 0.038, (0, 0.019, -0.842), m["dark"], bevel=0.005, segs=2)
    # Ceramic accelerator rail jackets, inner beds, stainless busbars & glowing plasma core
    for y in (0.046, -0.008):
        add_box(col, f"Rl_Jacket_{y:+.2f}", 0.036, 0.019, 0.654, (0, y, -0.510), m["ceramic"], bevel=0.005, segs=2)
        add_box(col, f"Rl_Bed_{y:+.2f}", 0.022, 0.009, 0.642, (0, y + (-0.013 if y > 0 else 0.013), -0.510), m["dark"], bevel=0.002)
        for s in (-1, 1):
            add_box(col, f"Rl_Bus_{y:+.2f}_{s}", 0.005, 0.007, 0.642, (s * 0.019, y, -0.510), m["ti"], bevel=0.001)
    add_box(col, "Rl_PlasmaCore", 0.012, 0.014, 0.625, (0, 0.019, -0.510), m["glow_cyan"], bevel=0)
    # 7 machined induction yokes + polished copper helical coil windings (upright around -Z barrel!)
    for i in range(7):
        z = -0.24 - i * 0.092
        add_box(col, f"Rl_Yoke_{i}", 0.060, 0.084, 0.024, (0, 0.019, z), m["dark"], bevel=0.006, segs=2)
        add_torus(col, f"Rl_CoilA_{i}", 0.036, 0.0068, (0, 0.019, z - 0.042), m["copper"], rot=(math.pi / 2, 0, 0), major=26, minor=10)
        add_torus(col, f"Rl_CoilB_{i}", 0.036, 0.0046, (0, 0.019, z - 0.056), m["copper"], rot=(math.pi / 2, 0, 0), major=26, minor=10)
    # Radiator fins, cheek piece, grip, buttpad, folded precision bipod
    for s in (-1, 1):
        for i in range(7):
            add_box(col, f"Rl_Fin_{s}_{i}", 0.009, 0.038, 0.013, (s * 0.032, 0.014, 0.085 - i * 0.022), m["dark"], bevel=0.002)
        add_cyl(col, f"Rl_Bipod_{s}", 0.0074, 0.0074, 0.198, (s * 0.034, -0.038, -0.380), m["ti"], rot=(math.pi / 2, 0, 0), segs=14)
        add_cyl(col, f"Rl_BipodFoot_{s}", 0.010, 0.010, 0.018, (s * 0.034, -0.038, -0.482), m["rubber"], rot=(math.pi / 2, 0, 0), segs=14)
        add_box(col, f"Rl_GlowSide_{s}", 0.0028, 0.012, 0.122, (s * 0.032, 0.034, 0.020), m["glow_cyan"], bevel=0)
    add_box(col, "Rl_Cheek", 0.060, 0.026, 0.126, (0, 0.044, 0.250), m["ceramic"], rot=(-0.08, 0, 0), bevel=0.007, segs=2)
    add_box(col, "Rl_Grip", 0.056, 0.074, 0.046, (0, -0.088, 0.068), m["carbon"], rot=(-0.20, 0, 0), bevel=0.008, segs=3)
    add_box(col, "Rl_StockInlay", 0.056, 0.038, 0.122, (0, -0.022, 0.250), m["carbon"], bevel=0.006, segs=2)
    add_box(col, "Rl_Buttpad", 0.054, 0.108, 0.022, (0, -0.026, 0.374), m["rubber"], bevel=0.005, segs=2)
    add_box(col, "Rl_TrigGuard", 0.018, 0.005, 0.050, (0, -0.068, 0.024), m["gun"], bevel=0.001)
    add_box(col, "Rl_Trigger", 0.006, 0.025, 0.006, (0, -0.048, 0.032), m["ti"], rot=(-0.28, 0, 0), bevel=0.0015)

    # High-magnification precision ballistic scope (TRUE HOLLOW see-through tube + AR glass + upright reticle!)
    add_tube(col, "Rl_ScopeTube", 0.024, 0.024, 0.0195, 0.0195, 0.228, (0, 0.104, 0.020), m["dark"], rot=(math.pi / 2, 0, 0), segs=32)
    add_tube(col, "Rl_ScopeBell", 0.033, 0.024, 0.0285, 0.0195, 0.070, (0, 0.104, -0.106), m["dark"], rot=(math.pi / 2, 0, 0), segs=32)
    add_tube(col, "Rl_ScopeEyepiece", 0.029, 0.024, 0.0245, 0.0195, 0.050, (0, 0.104, 0.144), m["dark"], rot=(math.pi / 2, 0, 0), segs=32)
    add_torus(col, "Rl_ScopeRimO", 0.0268, 0.0026, (0, 0.104, 0.168), m["ti"], rot=(math.pi / 2, 0, 0), major=28, minor=10)
    add_torus(col, "Rl_ScopeRimF", 0.0318, 0.0026, (0, 0.104, -0.140), m["ti"], rot=(math.pi / 2, 0, 0), major=28, minor=10)
    add_torus(col, "Rl_MagRing", 0.0258, 0.0036, (0, 0.104, 0.100), m["gun"], rot=(math.pi / 2, 0, 0), major=24, minor=10)
    add_box(col, "Rl_RingR", 0.028, 0.048, 0.028, (0, 0.072, 0.065), m["gun"], bevel=0.004)
    add_box(col, "Rl_RingF", 0.028, 0.048, 0.028, (0, 0.072, -0.030), m["gun"], bevel=0.004)
    add_cyl(col, "Rl_TurretElev", 0.0112, 0.0112, 0.019, (0, 0.133, 0.020), m["ti"], segs=20)
    add_cyl(col, "Rl_TurretWind", 0.0112, 0.0112, 0.019, (0.029, 0.104, 0.020), m["ti"], rot=(0, 0, math.pi / 2), segs=20)
    add_cyl(col, "Rl_TurretPar", 0.0088, 0.0088, 0.016, (-0.028, 0.104, 0.020), m["ti"], rot=(0, 0, math.pi / 2), segs=18)
    # Recessed clear AR-coated ocular & objective lenses + delicate upright glowing reticle cross
    add_cyl(col, "Rl_ScopeLensBack", 0.0238, 0.0238, 0.002, (0, 0.104, 0.160), m["glass_cyan"], rot=(math.pi / 2, 0, 0), segs=28)
    add_cyl(col, "Rl_ScopeLensFront", 0.0282, 0.0282, 0.002, (0, 0.104, -0.136), m["glass_cyan"], rot=(math.pi / 2, 0, 0), segs=28)
    add_box(col, "Rl_RetH", 0.026, 0.0009, 0.0008, (0, 0.104, 0.1625), m["glow_cyan"], bevel=0)
    add_box(col, "Rl_RetV", 0.0009, 0.026, 0.0008, (0, 0.104, 0.1625), m["glow_cyan"], bevel=0)
    add_torus(col, "Rl_RetC", 0.0056, 0.0007, (0, 0.104, 0.1625), m["glow_cyan"], rot=(math.pi / 2, 0, 0), major=24, minor=8)
    add_box(col, "Rl_Bezel", 0.042, 0.022, 0.011, (0, 0.143, 0.112), m["dark"], rot=(-0.18, 0, 0), bevel=0.0025)

    # Moving capacitor cell magazine (Rail_Mag)
    mag_parts = [
        add_cyl(col, "Rl_Mag_Body", 0.029, 0.029, 0.114, (0, -0.064, -0.125), m["ti"], rot=(math.pi / 2, 0, 0), segs=24),
        add_torus(col, "Rl_Mag_RingA", 0.030, 0.0048, (0, -0.064, -0.088), m["brass"], rot=(math.pi / 2, 0, 0), major=24, minor=10),
        add_torus(col, "Rl_Mag_RingB", 0.030, 0.0048, (0, -0.064, -0.162), m["brass"], rot=(math.pi / 2, 0, 0), major=24, minor=10),
    ]
    join_objects(mag_parts, "Rail_Mag", col)

    # Moving clearcoat heat-vent shields (Rail_Slide)
    slide_parts = [
        add_box(col, "Rl_Slide_L", 0.011, 0.024, 0.148, (-0.034, 0.034, -0.080), m["ceramic"], bevel=0.0035),
        add_box(col, "Rl_Slide_R", 0.011, 0.024, 0.148, (0.034, 0.034, -0.080), m["ceramic"], bevel=0.0035),
    ]
    join_objects(slide_parts, "Rail_Slide", col)

    export_pair(OUT_MODELS / "longshore-rail-hero.glb", OUT_MODELS / "longshore-rail-lod1.glb", lod1_ratio=0.42)


# ---------------------------------------------------------------------------
# 4. Kiln Arc Launcher (40mm rotary drum, olive industrial frame, hydraulics)
# ---------------------------------------------------------------------------
def build_kiln_arc(tex: dict[str, dict[str, Path]]) -> None:
    clear_scene()
    col = bpy.data.collections.new("Arc")
    bpy.context.scene.collection.children.link(col)
    m = common_mats(tex, "gun_arc")

    pts_fr = [
        (-0.17, -0.052), (-0.19, 0.054), (0.15, 0.062), (0.31, 0.022), (0.31, -0.084), (0.265, -0.084),
        (0.15, -0.022), (0.10, -0.032), (0.076, -0.140), (0.030, -0.140), (0.030, -0.052),
    ]
    add_extrude(col, "Ar_Frame", pts_fr, 0.066, (0, 0, 0), m["olive"], rot=(0, math.pi / 2, 0), bevel=0.0085, segs=3, uv_scale=2.0)
    for s in (-1, 1):
        add_box(col, f"Ar_EdgeTop_{s}", 0.0024, 0.0024, 0.340, (s * 0.0326, 0.056, -0.020), m["edge"], rot=(0, 0, math.pi / 4), bevel=0.0006)
        for bz in (-0.14, -0.06, 0.02, 0.10):
            add_cyl(col, f"Ar_Bolt_{s}_{int(bz*100)}", 0.0032, 0.0032, 0.003, (s * 0.0328, 0.032, bz), m["edge"], rot=(0, 0, math.pi / 2), segs=6)
    # Heavy machined barrel shroud + deep bore + muzzle crown + thermal collars
    add_cyl(col, "Ar_Barrel", 0.048, 0.053, 0.328, (0, 0.020, -0.340), m["gun"], rot=(math.pi / 2, 0, 0), segs=32)
    add_cyl(col, "Ar_Bore", 0.038, 0.038, 0.016, (0, 0.020, -0.522), m["bore"], rot=(math.pi / 2, 0, 0), segs=26)
    add_cyl(col, "Ar_Crown", 0.058, 0.058, 0.060, (0, 0.020, -0.490), m["ti"], rot=(math.pi / 2, 0, 0), segs=32)
    for i in range(6):
        a = i / 6.0 * math.tau
        add_box(col, f"Ar_Port_{i}", 0.015, 0.015, 0.024, (math.cos(a) * 0.053, 0.020 + math.sin(a) * 0.053, -0.490), m["bore"], rot=(0, 0, a), bevel=0.002)
    add_cyl(col, "Ar_Collar1", 0.060, 0.060, 0.034, (0, 0.020, -0.240), m["olive"], rot=(math.pi / 2, 0, 0), segs=28)
    add_cyl(col, "Ar_Collar2", 0.058, 0.058, 0.026, (0, 0.020, -0.380), m["olive"], rot=(math.pi / 2, 0, 0), segs=28)
    # Twin side hydraulic pressure conduits
    for s in (-1, 1):
        add_cyl(col, f"Ar_Hyd_{s}", 0.0088, 0.0088, 0.236, (s * 0.053, 0.010, -0.290), m["ti"], rot=(math.pi / 2, 0, 0), segs=16)
        add_box(col, f"Ar_HydFit_{s}", 0.016, 0.024, 0.026, (s * 0.051, 0.010, -0.190), m["ti"], bevel=0.003)
    # Rangefinder pod, sight hood, front post, ballistic ladder reticle, vertical grip, buttpad
    add_box(col, "Ar_RF", 0.034, 0.054, 0.098, (-0.052, 0.060, -0.060), m["dark"], bevel=0.006, segs=2)
    add_cyl(col, "Ar_RFLens", 0.013, 0.013, 0.005, (-0.052, 0.060, -0.110), m["glass_scope"], rot=(math.pi / 2, 0, 0), segs=18)
    add_box(col, "Ar_SightBase", 0.038, 0.018, 0.092, (0, 0.072, -0.040), m["dark"], bevel=0.004)
    add_box(col, "Ar_SightTop", 0.056, 0.007, 0.070, (0, 0.132, -0.040), m["gun"], bevel=0.0025)
    for s in (-1, 1):
        add_box(col, f"Ar_SightW_{s}", 0.007, 0.052, 0.070, (s * 0.024, 0.106, -0.040), m["dark"], bevel=0.0025)
    add_box(col, "Ar_SightLens", 0.042, 0.045, 0.0024, (0, 0.108, -0.040), m["glass_cyan"], bevel=0)
    add_box(col, "Ar_RetV", 0.0014, 0.022, 0.0008, (0, 0.107, -0.039), m["glow_amber"], bevel=0)
    for ry, rw in ((0.114, 0.018), (0.107, 0.012), (0.100, 0.007)):
        add_box(col, f"Ar_RetH_{int(ry*1000)}", rw, 0.0014, 0.0008, (0, ry, -0.039), m["glow_amber"], bevel=0)
    add_box(col, "Ar_Bezel", 0.042, 0.022, 0.012, (0, 0.078, 0.036), m["dark"], rot=(-0.22, 0, 0), bevel=0.0025)
    add_box(col, "Ar_FrontPost", 0.014, 0.034, 0.012, (0, 0.088, -0.460), m["dark"], bevel=0.002)
    add_box(col, "Ar_GripRail", 0.054, 0.022, 0.112, (0, -0.045, -0.340), m["gun"], bevel=0.006)
    add_cyl(col, "Ar_VFG", 0.019, 0.021, 0.110, (0, -0.096, -0.340), m["rubber"], segs=22)
    add_box(col, "Ar_Cheek", 0.068, 0.022, 0.102, (0, 0.044, 0.210), m["carbon"], rot=(-0.14, 0, 0), bevel=0.005)
    add_box(col, "Ar_Buttpad", 0.054, 0.098, 0.022, (0, -0.030, 0.313), m["rubber"], bevel=0.004)

    # Fluted 6-chamber revolving grenade cylinder (Arc_Mag)
    mag_parts = [
        add_cyl(col, "Ar_Drum", 0.069, 0.069, 0.106, (0, -0.020, -0.080), m["gun"], rot=(math.pi / 2, 0, 0), segs=30),
        add_cyl(col, "Ar_Spindle", 0.022, 0.022, 0.124, (0, -0.020, -0.080), m["ti"], rot=(math.pi / 2, 0, 0), segs=18),
    ]
    for i in range(6):
        a = i * math.tau / 6.0
        cx, cy = math.cos(a) * 0.045, -0.020 + math.sin(a) * 0.045
        mag_parts.append(add_cyl(col, f"Ar_Ch_{i}", 0.018, 0.018, 0.114, (cx, cy, -0.080), m["ti"], rot=(math.pi / 2, 0, 0), segs=18))
        mag_parts.append(add_cyl(col, f"Ar_Tip_{i}", 0.014, 0.008, 0.022, (cx, cy, -0.136), m["brass"], rot=(math.pi / 2, 0, 0), segs=16))
        mag_parts.append(add_torus(col, f"Ar_Glow_{i}", 0.012, 0.0022, (cx, cy, -0.022), m["glow_amber"], rot=(math.pi / 2, 0, 0), major=16, minor=6))
    join_objects(mag_parts, "Arc_Mag", col)

    # Moving hydraulic recoil piston (Arc_Slide)
    slide_parts = [
        add_cyl(col, "Ar_Piston", 0.012, 0.012, 0.168, (0, 0.074, -0.250), m["ti"], rot=(math.pi / 2, 0, 0), segs=18),
        add_box(col, "Ar_PistonCap", 0.030, 0.018, 0.038, (0, 0.074, -0.180), m["dark"], bevel=0.003),
    ]
    join_objects(slide_parts, "Arc_Slide", col)

    export_pair(OUT_MODELS / "kiln-arc-hero.glb", OUT_MODELS / "kiln-arc-lod1.glb", lod1_ratio=0.42)


# ---------------------------------------------------------------------------
# 5. EMP Canister Grenade (beveled cylinder, safety spoon, pull-ring, glowing core)
# ---------------------------------------------------------------------------
def build_emp_grenade(tex: dict[str, dict[str, Path]]) -> None:
    clear_scene()
    col = bpy.data.collections.new("EMP")
    bpy.context.scene.collection.children.link(col)
    m = common_mats(tex, "gun_rail")

    add_cyl(col, "EMP_Core", 0.034, 0.034, 0.105, (0, 0, 0), m["glow_cyan"], segs=24)
    add_cyl(col, "EMP_CapTop", 0.044, 0.040, 0.038, (0, 0.052, 0), m["gun"], segs=24, bevel=0.003)
    add_cyl(col, "EMP_CapBot", 0.040, 0.044, 0.038, (0, -0.052, 0), m["gun"], segs=24, bevel=0.003)
    for i in range(4):
        a = i * math.pi / 2.0
        add_box(col, f"EMP_Cage_{i}", 0.009, 0.095, 0.012, (math.cos(a) * 0.040, 0, math.sin(a) * 0.040), m["ti"], rot=(0, -a, 0), bevel=0.002)
    add_cyl(col, "EMP_Fuze", 0.018, 0.022, 0.026, (0, 0.078, 0), m["ti"], segs=18)
    add_box(col, "EMP_Spoon", 0.016, 0.092, 0.005, (0.046, 0.030, 0), m["brass"], rot=(0, 0, -0.10), bevel=0.001)
    add_torus(col, "EMP_PinRing", 0.014, 0.0024, (-0.028, 0.080, 0.018), m["ti"], rot=(0, math.pi / 2, 0), major=18, minor=8)
    export_pair(OUT_MODELS / "emp-grenade-hero.glb", OUT_MODELS / "emp-grenade-lod1.glb", lod1_ratio=0.45)


# ---------------------------------------------------------------------------
# 6. Sculpted Hero Tactical Gloved Hands (true tapered folded sleeve, matte dorsal bracer, visible 3-phalanx wraps & raised stitching!)
# ---------------------------------------------------------------------------
def _hand_mats(tex: dict[str, dict[str, Path]]):
    return {
        "leather": make_mat("Mat_GloveLeather", tex["glove_leather"], metallic=0.0, roughness=0.56, normal_str=1.0, uv_scale=3.2),
        "cordura": make_mat("Mat_SleeveCordura", tex["sleeve_cordura"], metallic=0.0, roughness=0.92, normal_str=0.95, uv_scale=2.4),
        "carbon": make_mat("Mat_GloveCarbon", tex["carbon"], metallic=0.28, roughness=0.26, coat=0.45, normal_str=0.82, uv_scale=5.0),
        # Matte gun-slate dorsal armor plate (NO glossy round specular blob!)
        "armor": make_mat("Mat_GloveArmor", tex["titanium"], base_color=(0.17, 0.21, 0.23, 1.0), metallic=0.28, roughness=0.58, normal_str=0.45, uv_scale=2.2),
        "stitch": make_mat("Mat_GloveStitch", None, base_color=(0.30, 0.28, 0.24, 1.0), metallic=0.0, roughness=0.90),
        "chrome": make_mat("Mat_GloveChrome", tex["titanium"], metallic=0.90, roughness=0.24, normal_str=0.22, uv_scale=2.5),
        "led": make_mat("Mat_GloveLED", None, base_color=(0.08, 0.48, 0.46, 1.0), emission=(0.10, 0.92, 0.88, 1.0), emission_strength=0.42),
    }


def _arm_basis(arm_dir_t: Vector) -> tuple[Vector, Vector, Vector]:
    """Return orthonormal right-handed Three.js basis (u_right, u_up, u_dir) along arm_dir."""
    d = arm_dir_t.normalized()
    up_ref = Vector((0, 1, 0))
    if abs(d.dot(up_ref)) > 0.94:
        up_ref = Vector((1, 0, 0))
    right = up_ref.cross(d).normalized()
    up = d.cross(right).normalized()
    return right, up, d


def _add_folded_sleeve(
    col: bpy.types.Collection,
    name: str,
    p0: Vector,
    arm_dir: Vector,
    length: float,
    rx0: float,
    ry0: float,
    rx1: float,
    ry1: float,
    mat: bpy.types.Material,
    seam_mat: bpy.types.Material,
    segs: int = 24,
    rings: int = 16,
    seed: float = 0.0,
) -> list[bpy.types.Object]:
    """
    Lofted anatomically elliptical tapered forearm sleeve with sculpted organic fabric pleats,
    diagonal elbow/wrist cloth folds, and a stitched outer seam welt — zero cylinders or doughnut rings!
    """
    right, up, d = _arm_basis(arm_dir)
    bm = bmesh.new()
    rows = []
    for ri in range(rings + 1):
        t = ri / rings
        # Gentle forearm muscle taper (slightly fuller mid-forearm near elbow)
        bulk = 1.0 + 0.09 * math.sin(math.pi * min(1.0, t * 1.15))
        rx = (rx0 * (1.0 - t) + rx1 * t) * bulk
        ry = (ry0 * (1.0 - t) + ry1 * t) * bulk
        center = p0 + d * (t * length)
        # Subtle wrist pinch near cuff (t < 0.14) and natural forearm drape sag
        sag = -0.004 * math.sin(t * math.pi)
        row = []
        for si in range(segs):
            ang = (si / segs) * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            # Multi-frequency sculpted diagonal cloth folds (deepest near wrist cuff & elbow crease)
            fold_amp = 0.0022 + 0.0026 * (math.exp(-((t - 0.18) / 0.12) ** 2) + 0.7 * math.exp(-((t - 0.62) / 0.18) ** 2))
            fold = (
                math.sin(ang * 3.0 + t * 14.0 + seed) * 0.55
                + math.cos(ang * 5.0 - t * 21.0 + seed * 1.7) * 0.30
                + math.sin(t * 28.0 + ca * 2.2) * 0.35
            ) * fold_amp
            # Subtle bunched cuff collar lip right at t == 0
            cuff_lip = 0.0028 * math.exp(-((t - 0.03) / 0.04) ** 2)
            # Outer seam welt notch along side
            seam = 0.0014 * math.exp(-((ang - 0.25) / 0.18) ** 2)
            pt = center + right * (ca * (rx + fold + cuff_lip + seam)) + up * (sa * (ry + fold + cuff_lip) + sag)
            row.append(bm.verts.new(tb(pt.x, pt.y, pt.z)))
        rows.append(row)

    for ri in range(rings):
        for si in range(segs):
            sj = (si + 1) % segs
            bm.faces.new((rows[ri][si], rows[ri][sj], rows[ri + 1][sj], rows[ri + 1][si]))

    # Cap both ends cleanly so mesh stays manifold
    c0 = bm.verts.new(tb(*p0))
    c1 = bm.verts.new(tb(*(p0 + d * length)))
    for si in range(segs):
        sj = (si + 1) % segs
        bm.faces.new((c0, rows[0][sj], rows[0][si]))
        bm.faces.new((c1, rows[-1][si], rows[-1][sj]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    # Continuous cylindrical UVs so ripstop Cordura weave & folds wrap seamlessly around the arm
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            v_t = Vector((v.x, v.z, -v.y)) - p0
            zt = v_t.dot(d)
            xt = v_t.dot(right)
            yt = v_t.dot(up)
            u = (math.atan2(yt, xt) / math.tau + 0.5) * 1.6
            vv = zt * 3.2
            uv_layer.data[li].uv = (u, vv)
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    col.objects.link(obj)

    # Subtle dark stitched outer seam welt running along forearm side (no bright highway dashes!)
    out = [obj]
    for si in range(7):
        t = 0.10 + si * 0.08
        if t > 0.88:
            break
        rx = (rx0 * (1.0 - t) + rx1 * t) * (1.0 + 0.09 * math.sin(math.pi * min(1.0, t * 1.15)))
        sp = p0 + d * (t * length) + right * (rx + 0.0006) + up * 0.003
        out.append(add_capsule_seg(col, f"{name}_Seam_{si}", tuple(sp), tuple(sp + d * 0.010), 0.0008, 0.0008, seam_mat, segs=6, rings=1))
    return out


def _add_stitch_row(
    col: bpy.types.Collection,
    name: str,
    p0: Vector,
    p1: Vector,
    normal_dir: Vector,
    mat: bpy.types.Material,
    count: int = 5,
    rad: float = 0.0012,
) -> list[bpy.types.Object]:
    """Tiny raised 3D saddle-stitch dashes catching raking light on leather knuckles & cuff."""
    objs = []
    span = p1 - p0
    nrm = normal_dir.normalized()
    for i in range(count):
        t0 = (i + 0.12) / count
        t1 = (i + 0.64) / count
        a = p0 + span * t0 + nrm * 0.0008
        b = p0 + span * t1 + nrm * 0.0008
        objs.append(add_capsule_seg(col, f"{name}_{i}", tuple(a), tuple(b), rad, rad, mat, segs=6, rings=1))
    return objs


def _add_elliptical_strap(
    col: bpy.types.Collection,
    name: str,
    center_t: Vector,
    arm_dir_t: Vector,
    rx: float,
    ry: float,
    thickness: float,
    width: float,
    mat: bpy.types.Material,
    segs: int = 24,
) -> bpy.types.Object:
    """Build a flush elliptical Velcro cinch strap directly in Three.js arm-basis space (zero scale distortion)."""
    right, up, d = _arm_basis(arm_dir_t)
    bm = bmesh.new()
    o0, o1, i0, i1 = [], [], [], []
    hw = width * 0.5
    for k in range(segs):
        a = (k / segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        p_in0 = center_t - d * hw + right * (ca * rx) + up * (sa * ry)
        p_in1 = center_t + d * hw + right * (ca * rx) + up * (sa * ry)
        p_out0 = center_t - d * hw + right * (ca * (rx + thickness)) + up * (sa * (ry + thickness))
        p_out1 = center_t + d * hw + right * (ca * (rx + thickness)) + up * (sa * (ry + thickness))
        i0.append(bm.verts.new(tb(*p_in0)))
        i1.append(bm.verts.new(tb(*p_in1)))
        o0.append(bm.verts.new(tb(*p_out0)))
        o1.append(bm.verts.new(tb(*p_out1)))
    for k in range(segs):
        k2 = (k + 1) % segs
        bm.faces.new((o0[k], o0[k2], o1[k2], o1[k]))
        bm.faces.new((i0[k2], i0[k], i1[k], i1[k2]))
        bm.faces.new((o0[k2], o0[k], i0[k], i0[k2]))
        bm.faces.new((o1[k], o1[k2], i1[k2], i1[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    _box_uv(mesh, scale=6.0)
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def _add_dorsal_bracer(
    col: bpy.types.Collection,
    name: str,
    w0: Vector,
    arm_dir: Vector,
    side: int,
    m: dict[str, bpy.types.Material],
) -> list[bpy.types.Object]:
    """Flush matte beveled dorsal tactical armor plate + dual elliptical Velcro cinch straps + hex screws + recessed cyan telemetry."""
    right, up, d = _arm_basis(arm_dir)
    # In add_box, Three.js (X, Y, Z) maps to Blender (X, -Z, Y): so local X=right, Y=-d, Z=up (plate normal!)
    arm_mat_b = Matrix((
        tb(right.x, right.y, right.z),
        tb(-d.x, -d.y, -d.z),
        tb(up.x, up.y, up.z),
    )).transposed()
    arm_euler_b = arm_mat_b.to_euler("XYZ")

    def _align(obj: bpy.types.Object) -> bpy.types.Object:
        obj.rotation_euler = arm_euler_b
        return obj

    parts: list[bpy.types.Object] = []
    # 1. Flush elliptical Velcro cinch straps wrapping EXACTLY around the wrist/sleeve cross-section
    for dist, rx, ry, w_s in ((0.032, 0.031, 0.025, 0.014), (0.092, 0.035, 0.029, 0.014)):
        sc = w0 + d * dist
        parts.append(_add_elliptical_strap(col, f"{name}_Strap_{int(dist*1000)}", sc, d, rx, ry, 0.0028, w_s, m["leather"], segs=24))
        bk = sc + up * (ry + 0.0022) + right * (side * 0.004)
        parts.append(_align(add_box(col, f"{name}_Buckle_{int(dist*1000)}", 0.013, 0.0038, w_s + 0.002, tuple(bk), m["armor"], bevel=0.001, segs=2)))

    # 2. Low-profile beveled matte dorsal armor plate seated 100% FLAT along the top of the forearm
    plate_c = w0 + d * 0.068 + up * 0.0295
    parts.append(_align(add_box(col, f"{name}_Plate", 0.034, 0.0062, 0.052, tuple(plate_c), m["armor"], bevel=0.0022, segs=2)))
    parts.append(_align(add_box(col, f"{name}_PlateTrim", 0.026, 0.0030, 0.038, tuple(plate_c + up * 0.0028), m["carbon"], bevel=0.0010, segs=2)))
    for sx in (-0.012, 0.012):
        for sz in (-0.019, 0.019):
            sp = plate_c + right * sx + d * sz + up * 0.0032
            parts.append(_align(add_cyl(col, f"{name}_Screw_{sx>0}_{sz>0}", 0.0020, 0.0020, 0.0018, tuple(sp), m["chrome"], segs=8)))

    # 3. Recessed 3-segment cyan telemetry bar flush on top of left support bracer plate
    if side < 0:
        for i in range(3):
            lp = plate_c + right * (-0.0075 + i * 0.0075) + d * 0.002 + up * 0.0048
            parts.append(_align(add_box(col, f"{name}_LED_{i}", 0.0050, 0.0018, 0.011, tuple(lp), m["led"], bevel=0)))

    return parts


def _build_sculpted_hand(
    col: bpy.types.Collection,
    name: str,
    side: int,  # -1 left supporting hand, +1 right firing hand
    m: dict[str, bpy.types.Material],
    curl: float = 0.72,
    trigger_flat: bool = False,
    grip_spread: float = 0.021,
    arm_pitch: float = -0.68,
    arm_yaw: float = 0.22,
    roll_deg: float = 0.0,
) -> bpy.types.Object:
    """
    Build a hero first-person gloved hand where ALL 3-phalanx fingers, segmented carbon knuckle shells,
    raised 3D saddle stitching, flush matte dorsal bracer, and tapered pleated Cordura sleeve read
    clearly at 1920x1080 desktop AND keep the sleeve tucked low on 390x844 mobile portrait!
    """
    parts: list[bpy.types.Object] = []
    inward = -side

    if side < 0:
        # ---- LEFT SUPPORT HAND: bold C-clamp hugging the left side of the handguard ----
        # Back of hand faces outward-left-up so carbon knuckles, 3-phalanx fingers & stitching face the camera!
        parts.append(add_box(col, f"{name}_Palm", 0.026, 0.072, 0.088, (-0.008, -0.002, 0.0), m["leather"], bevel=0.011, segs=3, uv_scale=4.0))
        parts.append(add_box(col, f"{name}_PalmPad", 0.014, 0.058, 0.068, (0.006, -0.002, -0.004), m["leather"], bevel=0.006, segs=2, uv_scale=4.0))
        # Molded 4-knuckle 2x2 carbon armor shell along the outer-left dorsal face (directly visible to camera!)
        parts.append(add_box(col, f"{name}_KnuckleShell", 0.014, 0.074, 0.036, (-0.021, 0.004, -0.020), m["carbon"], bevel=0.0052, segs=3, uv_scale=5.2))
        for i in range(4):
            ky = -0.024 + i * 0.0165
            parts.append(add_box(col, f"{name}_KCap_{i}", 0.010, 0.015, 0.019, (-0.026, ky, -0.022), m["carbon"], bevel=0.0038, segs=2, uv_scale=5.5))
        parts.extend(_add_stitch_row(col, f"{name}_StDorsalA", Vector((-0.021, -0.030, 0.006)), Vector((-0.021, 0.030, 0.006)), Vector((-1, 0, 0)), m["stitch"], count=6))
        parts.extend(_add_stitch_row(col, f"{name}_StDorsalB", Vector((-0.020, -0.028, 0.024)), Vector((-0.020, 0.028, 0.024)), Vector((-1, 0, 0)), m["stitch"], count=6))

        # 4 articulated 3-phalanx fingers curling cleanly UP & OVER the handguard bevel
        finger_lens = [(0.031, 0.023, 0.019), (0.035, 0.026, 0.020), (0.032, 0.023, 0.018), (0.026, 0.019, 0.016)]
        finger_rads = [(0.0104, 0.0092, 0.0078), (0.0110, 0.0096, 0.0080), (0.0102, 0.0090, 0.0076), (0.0090, 0.0078, 0.0068)]
        for i in range(4):
            fz = -0.032 + i * grip_spread
            l1, l2, l3 = finger_lens[i]
            r1, r2, r3 = finger_rads[i]
            k0 = Vector((-0.014, 0.026 - i * 0.002, fz))
            d1 = Vector((0.30, 0.94, -0.10)).normalized()
            k1 = k0 + d1 * l1
            parts.append(add_capsule_seg(col, f"{name}_F{i}A", k0, k1, r1, r1 * 0.92, m["leather"], segs=12, rings=3))
            parts.append(add_box(col, f"{name}_FG{i}", 0.009, 0.015, 0.014, k0 + d1 * (l1 * 0.48) + Vector((-0.008, 0, 0)), m["carbon"], bevel=0.0030, segs=2))
            d2 = Vector((0.76, 0.62, -0.06)).normalized()
            k2 = k1 + d2 * l2
            parts.append(add_capsule_seg(col, f"{name}_F{i}B", k1, k2, r2, r2 * 0.90, m["leather"], segs=12, rings=3))
            parts.append(add_box(col, f"{name}_FM{i}", 0.0072, 0.012, 0.011, k1 + d2 * (l2 * 0.46) + Vector((-0.0055, 0.003, 0)), m["armor"], bevel=0.0022, segs=2))
            d3 = Vector((0.95, -0.10, 0.04)).normalized()
            k3 = k2 + d3 * l3
            parts.append(add_capsule_seg(col, f"{name}_F{i}C", k2, k3, r3, r3 * 0.78, m["leather"], segs=12, rings=3))

        # Sculpted 2-phalanx thumb tucked cleanly FORWARD along the left handguard lip
        t0 = Vector((-0.002, 0.020, 0.014))
        t1 = Vector((-0.006, 0.032, -0.022))
        t2 = Vector((0.008, 0.030, -0.056))
        parts.append(add_capsule_seg(col, f"{name}_Thenar", (-0.004, 0.002, 0.028), t0, 0.016, 0.013, m["leather"], segs=14, rings=4))
        parts.append(add_capsule_seg(col, f"{name}_T1", t0, t1, 0.0125, 0.0110, m["leather"], segs=12, rings=3))
        parts.append(add_box(col, f"{name}_TG", 0.009, 0.013, 0.014, (t0 + t1) * 0.5 + Vector((-0.0065, 0.003, 0)), m["carbon"], bevel=0.0028, segs=2))
        parts.append(add_capsule_seg(col, f"{name}_T2", t1, t2, 0.0106, 0.0086, m["leather"], segs=12, rings=3))
    else:
        # ---- RIGHT FIRING HAND: snug pistol-grip wrap (palm & 4 fingers hug right/front, thumb drops cleanly along left backstrap) ----
        parts.append(add_box(col, f"{name}_Palm", 0.028, 0.068, 0.078, (0.022, -0.004, 0.014), m["leather"], bevel=0.011, segs=3, uv_scale=4.0))
        parts.append(add_box(col, f"{name}_BackWeb", 0.044, 0.026, 0.036, (0.004, 0.016, 0.038), m["leather"], bevel=0.009, segs=3, uv_scale=4.0))
        parts.append(add_box(col, f"{name}_KnuckleShell", 0.013, 0.068, 0.032, (0.035, -0.002, -0.006), m["carbon"], bevel=0.0048, segs=3, uv_scale=5.2))
        for i in range(4):
            ky = -0.022 + i * 0.015
            parts.append(add_box(col, f"{name}_KCap_{i}", 0.009, 0.014, 0.018, (0.039, ky, -0.008), m["carbon"], bevel=0.0036, segs=2, uv_scale=5.5))
        parts.extend(_add_stitch_row(col, f"{name}_StDorsalA", Vector((0.036, -0.026, 0.016)), Vector((0.036, 0.024, 0.016)), Vector((1, 0, 0)), m["stitch"], count=5))

        # 4 sculpted fingers wrap tightly around the RIGHT & FRONT strap of the pistol grip (never piercing left!)
        finger_lens = [(0.026, 0.021, 0.015), (0.027, 0.021, 0.015), (0.025, 0.019, 0.014), (0.022, 0.016, 0.012)]
        finger_rads = [(0.0096, 0.0086, 0.0072), (0.0100, 0.0088, 0.0074), (0.0094, 0.0082, 0.0068), (0.0084, 0.0072, 0.0060)]
        for i in range(4):
            fy = 0.010 - i * 0.019
            is_index = (i == 0 and trigger_flat)
            l1, l2, l3 = finger_lens[i]
            r1, r2, r3 = finger_rads[i]
            k0 = Vector((0.028, fy, -0.012))
            if is_index:
                # Index finger rests cleanly straight forward along the right trigger guard
                d1 = Vector((-0.06, 0.14, -0.99)).normalized()
                d2 = Vector((-0.24, 0.04, -0.97)).normalized()
                d3 = Vector((-0.44, -0.05, -0.89)).normalized()
            else:
                # Lower 3 fingers hug tightly forward-inward across the front strap of the pistol grip
                d1 = Vector((-0.18, -0.04, -0.98)).normalized()
                d2 = Vector((-0.68, -0.06, -0.73)).normalized()
                d3 = Vector((-0.82, -0.02, 0.57)).normalized()
            k1 = k0 + d1 * l1
            k2 = k1 + d2 * l2
            k3 = k2 + d3 * l3
            parts.append(add_capsule_seg(col, f"{name}_F{i}A", k0, k1, r1, r1 * 0.92, m["leather"], segs=12, rings=3))
            parts.append(add_box(col, f"{name}_FG{i}", 0.0085, 0.012, 0.012, k0 + d1 * (l1 * 0.48) + Vector((0.006, 0, 0)), m["carbon"], bevel=0.0026, segs=2))
            parts.append(add_capsule_seg(col, f"{name}_F{i}B", k1, k2, r2, r2 * 0.90, m["leather"], segs=12, rings=3))
            parts.append(add_capsule_seg(col, f"{name}_F{i}C", k2, k3, r3, r3 * 0.78, m["leather"], segs=12, rings=3))

        # Anatomical sculpted RIGHT THUMB wrapping downward-forward along the left pistol-grip backstrap (below receiver!)
        t0 = Vector((-0.018, 0.016, 0.030))
        t1 = Vector((-0.026, 0.002, 0.006))
        t2 = Vector((-0.024, -0.014, -0.022))
        parts.append(add_capsule_seg(col, f"{name}_Thenar", (0.006, 0.014, 0.036), t0, 0.0135, 0.0118, m["leather"], segs=14, rings=4))
        parts.append(add_capsule_seg(col, f"{name}_T1", t0, t1, 0.0112, 0.0100, m["leather"], segs=12, rings=3))
        parts.append(add_box(col, f"{name}_TG", 0.0075, 0.011, 0.012, (t0 + t1) * 0.5 + Vector((-0.0055, 0.002, 0)), m["carbon"], bevel=0.0024, segs=2))
        parts.append(add_capsule_seg(col, f"{name}_T2", t1, t2, 0.0096, 0.0078, m["leather"], segs=12, rings=3))

    if abs(roll_deg) > 0.01:
        hand_obj = join_objects(parts, f"{name}_HandOnly", col)
        bpy.ops.object.select_all(action="DESELECT")
        hand_obj.select_set(True)
        bpy.context.view_layer.objects.active = hand_obj
        hand_obj.rotation_euler = (0.0, math.radians(roll_deg), 0.0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
        parts = [hand_obj]

    # Slim anatomical wrist bridge + flush matte dorsal bracer + compact pleated Cordura forearm sleeve!
    w0 = Vector((side * 0.008, -0.014, 0.036))
    arm_dir = Vector((side * math.sin(arm_yaw), math.sin(arm_pitch), math.cos(arm_pitch) * math.cos(arm_yaw))).normalized()
    wrist_len = 0.048 if side < 0 else 0.056
    w1 = w0 + arm_dir * wrist_len
    parts.append(add_capsule_seg(col, f"{name}_Wrist", w0, w1, 0.031, 0.034, m["leather"], segs=20, rings=4))
    parts.extend(_add_dorsal_bracer(col, f"{name}_Bracer", w0, arm_dir, side, m))
    parts.extend(_add_folded_sleeve(col, f"{name}_Sleeve", w1, arm_dir, 0.245, 0.033, 0.027, 0.043, 0.035, m["cordura"], m["stitch"], segs=24, rings=16, seed=1.3 if side < 0 else 4.1))

    out = join_objects(parts, name, col)
    # Full CoD/Battlefield hero glove scale so knuckles, 3-phalanx fingers & stitching read strongly at 1080p & 390x844
    out.scale = (1.36, 1.36, 1.36) if side < 0 else (1.34, 1.34, 1.34)
    bpy.ops.object.select_all(action="DESELECT")
    out.select_set(True)
    bpy.context.view_layer.objects.active = out
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return out


def build_hands_for_weapons(tex: dict[str, dict[str, Path]]) -> None:
    # CoD/Battlefield 3/4 viewmodel ergonomics: both gloved hands visibly wrap the grips,
    # while forearms angle sharply outward-downward so sleeves stay compact on 390x844 portrait.
    configs = {
        "rifle": {"l_curl": 0.78, "l_spread": 0.021, "l_pitch": -0.68, "l_yaw": 0.86, "l_roll": 0.0, "r_curl": 0.94, "r_roll": 0.0},
        "scatter": {"l_curl": 0.92, "l_spread": 0.022, "l_pitch": -0.66, "l_yaw": 0.84, "l_roll": 0.0, "r_curl": 0.94, "r_roll": 0.0},
        "rail": {"l_curl": 0.72, "l_spread": 0.023, "l_pitch": -0.68, "l_yaw": 0.86, "l_roll": 0.0, "r_curl": 0.92, "r_roll": 0.0},
        "arc": {"l_curl": 1.02, "l_spread": 0.020, "l_pitch": -0.64, "l_yaw": 0.82, "l_roll": 0.0, "r_curl": 0.94, "r_roll": 0.0},
    }
    for wid, cfg in configs.items():
        clear_scene()
        col = bpy.data.collections.new(f"Hands_{wid}")
        bpy.context.scene.collection.children.link(col)
        m = _hand_mats(tex)
        _build_sculpted_hand(
            col, "Hand_L", -1, m,
            curl=cfg["l_curl"], trigger_flat=False, grip_spread=cfg["l_spread"],
            arm_pitch=cfg["l_pitch"], arm_yaw=cfg["l_yaw"], roll_deg=cfg["l_roll"],
        )
        _build_sculpted_hand(
            col, "Hand_R", +1, m,
            curl=cfg["r_curl"], trigger_flat=True, grip_spread=0.021,
            arm_pitch=-0.62, arm_yaw=0.60, roll_deg=cfg["r_roll"],
        )
        export_pair(OUT_MODELS / f"fp-hands-{wid}.glb", OUT_MODELS / f"fp-hands-{wid}-lod1.glb", lod1_ratio=0.45)


def _texture_manifest() -> dict[str, dict[str, Path]]:
    keys = ["titanium", "carbon", "rubber", "glove_leather", "sleeve_cordura", "gun_rifle", "gun_scatter", "gun_rail", "gun_arc"]
    return {k: {m: TEX_DIR / f"{k}_{m}.png" for m in ("albedo", "normal", "orm")} for k in keys}


def main() -> None:
    if TEX_ONLY:
        print("[weapons-hq] Generating 2048x2048 Ultra PBR texture sets...")
        generate_all_textures()
        print("[weapons-hq] Textures ready.")
        return

    tex = _texture_manifest()
    missing = [p for d in tex.values() for p in d.values() if not p.exists()]
    if missing:
        print(f"[weapons-hq] {len(missing)} textures missing — generating via /usr/bin/python3...")
        subprocess.run(["/usr/bin/python3", str(Path(__file__).resolve()), "--textures-only"], check=True)

    print("[weapons-hq] Building 4 hero weapons + EMP canister + 4 sculpted hand grip sets...")
    build_vk9_rifle(tex)
    build_breaker_scatter(tex)
    build_longshore_rail(tex)
    build_kiln_arc(tex)
    build_emp_grenade(tex)
    build_hands_for_weapons(tex)
    print("[weapons-hq] DONE!")


if __name__ == "__main__":
    main()
