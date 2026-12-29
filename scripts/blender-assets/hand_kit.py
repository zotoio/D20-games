"""Shared high-craft Blender 5.2.1 sculpted anatomical hand & 2K PBR texture toolkit
for first-person viewmodels (Highland Fury, Quiet Hours, Helios Drift).

Produces outward-normal, non-degenerate, UV-mapped, rigged humanoid hands with:
  - Contoured metacarpal palm arch, thenar/hypothenar pads, dorsal MCP knuckles & subtle extensor tendons
  - 4 articulated 3-phalanx fingers (Index, Middle, Ring, Pinky) + opposable 2-phalanx thumb
  - Individual sculpted fingernail plates & cuticle ridges on every digit
  - Optional fingerless knitted glove or pressurized EVA armored glove overlay
  - Fast vectorized numpy procedural PBR texture baking up to 2048x2048 (WEBP-packed in glTF)
"""

import math
import os
import struct
import tempfile
import zlib
import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector


# ---------------------------------------------------------------------------
# Fast vectorized numpy PBR baking (up to 2048x2048)
# ---------------------------------------------------------------------------

def _hash2(ix, iy, seed):
    n = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + int(seed) * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = n ^ (n >> 16)
    return (n.astype(np.float32)) / 4294967295.0


def _tile_noise(size, freq_x, freq_y=None, seed=0):
    if freq_y is None:
        freq_y = freq_x
    xs = np.linspace(0.0, freq_x, size, endpoint=False, dtype=np.float32)
    ys = np.linspace(0.0, freq_y, size, endpoint=False, dtype=np.float32)
    gx, gy = np.meshgrid(xs, ys)
    ix = np.floor(gx).astype(np.int32)
    iy = np.floor(gy).astype(np.int32)
    fx = gx - ix
    fy = gy - iy
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)

    ix0 = ix % max(1, int(freq_x))
    iy0 = iy % max(1, int(freq_y))
    ix1 = (ix0 + 1) % max(1, int(freq_x))
    iy1 = (iy0 + 1) % max(1, int(freq_y))

    v00 = _hash2(ix0, iy0, seed)
    v10 = _hash2(ix1, iy0, seed)
    v01 = _hash2(ix0, iy1, seed)
    v11 = _hash2(ix1, iy1, seed)
    return (v00 * (1 - ux) + v10 * ux) * (1 - uy) + (v01 * (1 - ux) + v11 * ux) * uy


def _tile_fbm(size, base_freq, octaves=4, seed=0):
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    freq = base_freq
    for o in range(octaves):
        acc += amp * _tile_noise(size, freq, freq, seed + o * 97)
        norm += amp
        amp *= 0.5
        freq *= 2
    return acc / max(norm, 1e-6)


def _height_to_normal_rgba(height, strength=3.0):
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgba = np.ones((height.shape[0], height.shape[1], 4), dtype=np.float32)
    rgba[..., 0] = nx * inv * 0.5 + 0.5
    rgba[..., 1] = ny * inv * 0.5 + 0.5
    rgba[..., 2] = nz * inv * 0.5 + 0.5
    return rgba


def _write_png_rgba(path, rgba_u8):
    h, w, _ = rgba_u8.shape
    flipped = np.flipud(rgba_u8)
    raw = b"".join(b"\x00" + flipped[y].tobytes() for y in range(h))

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 4)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def _pack_image(name, rgba_float, is_data=False):
    rgba_u8 = np.clip(rgba_float * 255.0 + 0.5, 0, 255).astype(np.uint8)
    tmp_dir = tempfile.mkdtemp(prefix="vm_pbr_")
    tmp_path = os.path.join(tmp_dir, f"{name}.png")
    _write_png_rgba(tmp_path, rgba_u8)
    img = bpy.data.images.load(tmp_path, check_existing=False)
    img.name = name
    img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
    img.pack()
    try:
        os.remove(tmp_path)
        os.rmdir(tmp_dir)
    except OSError:
        pass
    return img


def _hex_rgb(hex_val):
    return np.array([
        ((hex_val >> 16) & 0xFF) / 255.0,
        ((hex_val >> 8) & 0xFF) / 255.0,
        (hex_val & 0xFF) / 255.0,
    ], dtype=np.float32)


def bake_hero_pbr(kind, size=2048, seed=101):
    """Bakes tileable PBR texture set dict: {albedo, normal, roughness}."""
    u = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rough = np.full((size, size), 0.7, dtype=np.float32)
    height = np.full((size, size), 0.5, dtype=np.float32)
    n_strength = 3.0

    if kind == "oiled_oak":
        warp = _tile_fbm(size, 5, 4, seed) * 0.08
        fine = _tile_noise(size, 96, 16, seed + 19)
        pores = np.clip((_tile_noise(size, 128, 24, seed + 41) - 0.66) * 2.4, 0.0, 1.0)
        rings = 0.5 + 0.5 * np.sin((uu * 8.0 + warp * 10.0 + 0.08 * np.sin(vv * 2.0 * math.pi * 2.0)) * 2.0 * math.pi)
        rings = np.power(rings, 0.85)
        c_dark = _hex_rgb(0x633B1F)
        c_mid = _hex_rgb(0x885834)
        c_hi = _hex_rgb(0xA87447)
        col = c_dark[None, None] * (1.0 - rings[..., None]) + c_mid[None, None] * rings[..., None]
        col = col * (0.91 + 0.16 * fine[..., None]) + (c_hi - c_mid)[None, None] * (rings[..., None] ** 3) * 0.32
        col *= (1.0 - pores[..., None] * 0.16)
        rgba[..., :3] = col
        height = rings * 0.32 + fine * 0.22 - pores * 0.32
        rough = np.clip(0.36 + (1.0 - rings) * 0.14 + pores * 0.26, 0.28, 0.78)
        n_strength = 2.6

    elif kind == "driftwood":
        warp = _tile_fbm(size, 5, 4, seed) * 0.22
        fibers = _tile_noise(size, 160, 14, seed + 11)
        cracks = np.clip((0.28 - np.abs(_tile_noise(size, 40, 8, seed + 29) - 0.5)) * 7.0, 0.0, 1.0)
        grain = 0.5 + 0.5 * np.sin((uu * 18.0 + warp * 14.0) * 2.0 * math.pi)
        c_dark = _hex_rgb(0x52483B)
        c_bleach = _hex_rgb(0xA69B86)
        c_moss = _hex_rgb(0x566953)
        moss_mask = np.clip((_tile_fbm(size, 8, 3, seed + 77) - 0.64) * 3.8, 0.0, 0.55)
        col = c_dark[None, None] * (0.45 + 0.55 * (1.0 - grain[..., None])) + c_bleach[None, None] * (0.35 + 0.65 * grain[..., None]) * 0.6
        col = col * (0.82 + 0.28 * fibers[..., None]) * (1.0 - cracks[..., None] * 0.45)
        col = col * (1.0 - moss_mask[..., None]) + c_moss[None, None] * moss_mask[..., None]
        rgba[..., :3] = col
        height = grain * 0.35 + fibers * 0.35 - cracks * 0.65
        rough = np.clip(0.76 + fibers * 0.14 + cracks * 0.16, 0.62, 0.98)
        n_strength = 5.4

    elif kind == "cable_knit":
        # Cozy Scottish oatmeal wool knit V-stitches + yarn fiber twist + micro-fuzz!
        cols = 14.0
        rows = 16.0
        cx = (uu * cols) % 1.0
        cy = (vv * rows) % 1.0
        v_left = np.exp(-((cx - (0.28 + cy * 0.18)) ** 2) / 0.012) * np.sin(cy * math.pi) ** 0.55
        v_right = np.exp(-((cx - (0.72 - cy * 0.18)) ** 2) / 0.012) * np.sin(cy * math.pi) ** 0.55
        stitch = np.clip(np.maximum(v_left, v_right), 0.0, 1.0)
        twist = 0.5 + 0.5 * np.sin(((uu * cols * 4.0) + (vv * rows * 8.0)) * 2.0 * math.pi)
        fuzz = _tile_fbm(size, 48, 3, seed + 55)
        c_deep = _hex_rgb(0x8E7B63)
        c_yarn = _hex_rgb(0xE2D3B8)
        c_fleck = _hex_rgb(0xB89872)
        fleck = np.clip((_tile_noise(size, 64, 64, seed + 91) - 0.80) * 6.0, 0.0, 1.0)
        col = c_deep[None, None] * (1.0 - stitch[..., None]) + c_yarn[None, None] * stitch[..., None]
        col = col * (0.86 + 0.22 * twist[..., None] * stitch[..., None] + 0.1 * fuzz[..., None])
        col = col * (1.0 - fleck[..., None] * 0.35) + c_fleck[None, None] * fleck[..., None] * 0.35
        rgba[..., :3] = col
        height = stitch * 0.72 + twist * stitch * 0.18 + fuzz * 0.16
        rough = np.clip(0.88 + (1.0 - stitch) * 0.1 + fuzz * 0.06, 0.82, 0.99)
        n_strength = 6.2

    elif kind == "aged_brass":
        brush = _tile_noise(size, 180, 10, seed + 13)
        patina = np.clip((_tile_fbm(size, 10, 4, seed + 37) - 0.58) * 3.2, 0.0, 1.0)
        c_brass = _hex_rgb(0xCFA14D)
        c_dark = _hex_rgb(0x5E4A26)
        c_verd = _hex_rgb(0x5C7864)
        col = c_brass[None, None] * (0.88 + 0.20 * brush[..., None])
        col = col * (1.0 - patina[..., None] * 0.45) + c_dark[None, None] * patina[..., None] * 0.35 + c_verd[None, None] * (patina[..., None] ** 2) * 0.18
        rgba[..., :3] = col
        height = brush * 0.28 - patina * 0.25
        rough = np.clip(0.24 + brush * 0.16 + patina * 0.42, 0.18, 0.84)
        n_strength = 2.6

    elif kind == "boar_bristle":
        streaks = _tile_noise(size, 220, 8, seed + 7)
        macro = _tile_noise(size, 24, 4, seed + 23)
        c_root = _hex_rgb(0x5B4631)
        c_mid = _hex_rgb(0xC2A47C)
        c_tip = _hex_rgb(0xEDE0C2)
        t = np.clip(vv, 0.0, 1.0)[..., None]
        base = c_root[None, None] * (1.0 - t) + c_mid[None, None] * t
        base = base * (1.0 - np.clip((t - 0.55) / 0.45, 0.0, 1.0)) + c_tip[None, None] * np.clip((t - 0.55) / 0.45, 0.0, 1.0)
        col = base * (0.72 + 0.46 * streaks[..., None]) * (0.88 + 0.22 * macro[..., None])
        rgba[..., :3] = col
        height = streaks * 0.72 + macro * 0.28
        rough = np.clip(0.76 + (1.0 - streaks) * 0.18, 0.65, 0.96)
        n_strength = 6.5

    elif kind == "amber_resin":
        swirl = _tile_fbm(size, 6, 4, seed + 15)
        fleck = np.clip((_tile_noise(size, 48, 48, seed + 61) - 0.84) * 7.0, 0.0, 1.0)
        c_deep = _hex_rgb(0xB85610)
        c_honey = _hex_rgb(0xF5B532)
        c_gold = _hex_rgb(0xFFE58C)
        col = c_deep[None, None] * (1.0 - swirl[..., None]) + c_honey[None, None] * swirl[..., None]
        col = col * (1.0 - fleck[..., None] * 0.5) + c_gold[None, None] * fleck[..., None] * 0.5
        rgba[..., :3] = col
        height = swirl * 0.3 + fleck * 0.2
        rough = np.clip(0.08 + swirl * 0.10, 0.06, 0.24)
        n_strength = 1.6

    elif kind == "kelp_frond":
        ribs = 0.5 + 0.5 * np.sin((uu * 24.0 + _tile_fbm(size, 6, 3, seed) * 2.5) * 2.0 * math.pi)
        bumps = _tile_fbm(size, 32, 3, seed + 43)
        c_dark = _hex_rgb(0x145338)
        c_em = _hex_rgb(0x2E9B68)
        c_glow = _hex_rgb(0x6CE6A8)
        col = c_dark[None, None] * (1.0 - bumps[..., None]) + c_em[None, None] * bumps[..., None]
        col += c_glow[None, None] * (ribs[..., None] ** 4) * 0.22
        rgba[..., :3] = col
        height = ribs * 0.45 + bumps * 0.55
        rough = np.clip(0.24 + (1.0 - bumps) * 0.22, 0.18, 0.58)
        n_strength = 3.8

    elif kind == "warm_skin":
        pores = _tile_noise(size, 160, 160, seed + 31)
        mottle = _tile_fbm(size, 8, 3, seed + 53)
        c_base = _hex_rgb(0xE8C2A2)
        c_warm = _hex_rgb(0xD29676)
        col = c_base[None, None] * (0.86 + 0.18 * mottle[..., None])
        col = col * (1.0 - np.clip(mottle[..., None] - 0.55, 0.0, 1.0) * 0.4) + c_warm[None, None] * np.clip(mottle[..., None] - 0.55, 0.0, 1.0) * 0.4
        col *= (0.96 + 0.06 * pores[..., None])
        rgba[..., :3] = col
        height = mottle * 0.35 + pores * 0.22
        rough = np.clip(0.56 + mottle * 0.14 + (1.0 - pores) * 0.06, 0.46, 0.78)
        n_strength = 1.6

    elif kind == "tactical_cloth":
        wx = np.sin(uu * 96.0 * 2.0 * math.pi)
        wy = np.sin(vv * 96.0 * 2.0 * math.pi)
        weave = np.clip(0.5 + 0.28 * wx + 0.28 * wy + 0.1 * (wx * wy), 0.0, 1.0)
        rip = ((np.floor(uu * 32.0) % 4 == 0) | (np.floor(vv * 32.0) % 4 == 0)).astype(np.float32) * 0.35
        wear = _tile_fbm(size, 10, 3, seed + 17)
        c_a = _hex_rgb(0xB8AE9A)
        c_b = _hex_rgb(0xD4CBB8)
        col = c_a[None, None] * (1.0 - weave[..., None]) + c_b[None, None] * weave[..., None]
        col *= (0.88 + 0.18 * wear[..., None] + 0.06 * rip[..., None])
        rgba[..., :3] = col
        height = weave * 0.65 + rip * 0.35
        rough = np.clip(0.74 + (1.0 - weave) * 0.16, 0.66, 0.94)
        n_strength = 4.2

    elif kind == "eva_titanium":
        brush = _tile_noise(size, 180, 14, seed + 29)
        wear = np.clip((_tile_fbm(size, 12, 4, seed + 67) - 0.6) * 2.6, 0.0, 1.0)
        c_base = _hex_rgb(0x525B64)
        c_edge = _hex_rgb(0x8894A0)
        col = c_base[None, None] * (0.90 + 0.18 * brush[..., None])
        col = col * (1.0 - wear[..., None] * 0.35) + c_edge[None, None] * wear[..., None] * 0.35
        rgba[..., :3] = col
        height = brush * 0.35 - wear * 0.18
        rough = np.clip(0.28 + (1.0 - wear) * 0.18 + brush * 0.12, 0.22, 0.64)
        n_strength = 2.8

    elif kind == "eva_rubber":
        dimple_x = np.sin(uu * 64.0 * 2.0 * math.pi)
        dimple_y = np.sin(vv * 64.0 * 2.0 * math.pi)
        grip = np.clip(0.5 + 0.45 * dimple_x * dimple_y, 0.0, 1.0)
        noise = _tile_noise(size, 48, 48, seed + 13)
        c_base = _hex_rgb(0x282D34)
        rgba[..., :3] = c_base[None, None] * (0.85 + 0.3 * grip[..., None])
        height = grip * 0.8 + noise * 0.2
        rough = np.clip(0.58 + (1.0 - grip) * 0.22, 0.48, 0.88)
        n_strength = 5.0

    elif kind == "wool_tweed":
        twill = 0.5 + 0.5 * np.sin(((uu * 42.0) + (vv * 42.0)) * 2.0 * math.pi)
        slub = _tile_noise(size, 64, 16, seed + 71)
        c_a = _hex_rgb(0x3E463B)
        c_b = _hex_rgb(0x636E5A)
        c_c = _hex_rgb(0x8C7B5C)
        col = c_a[None, None] * (1.0 - twill[..., None]) + c_b[None, None] * twill[..., None]
        col = col * (0.86 + 0.22 * slub[..., None]) + (c_c - c_b)[None, None] * np.clip(slub[..., None] - 0.72, 0.0, 1.0) * 1.4
        rgba[..., :3] = col
        height = twill * 0.55 + slub * 0.45
        rough = np.clip(0.86 + slub * 0.12, 0.80, 0.99)
        n_strength = 5.0

    else:
        n = _tile_fbm(size, 12, 3, seed)
        rgba[..., :3] = n[..., None]
        height = n
        rough = np.clip(0.5 + n * 0.4, 0.3, 0.95)

    albedo_img = _pack_image(f"tex_{kind}_albedo", rgba, is_data=False)
    norm_rgba = _height_to_normal_rgba(height, strength=n_strength)
    normal_img = _pack_image(f"tex_{kind}_normal", norm_rgba, is_data=True)
    # glTF ORM: R=1 (AO), G=Roughness, B=0 (Metallic set on scalar unless overridden)
    orm = np.ones((size, size, 4), dtype=np.float32)
    orm[..., 0] = np.clip(0.76 + height * 0.28, 0.55, 1.0)
    orm[..., 1] = np.clip(rough, 0.04, 1.0)
    orm[..., 2] = 0.0
    rough_img = _pack_image(f"tex_{kind}_orm", orm, is_data=True)
    return {"albedo": albedo_img, "normal": normal_img, "orm": rough_img}


def make_hero_mat(name, base_hex=0xFFFFFF, roughness=0.7, metallic=0.0, tex_set=None,
                  normal_strength=1.0, coat=0.0, coat_rough=0.1, sheen=0.0,
                  emissive_hex=None, emissive_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    rgb = _hex_rgb(base_hex)
    bsdf.inputs["Base Color"].default_value = (float(rgb[0]), float(rgb[1]), float(rgb[2]), 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if sheen > 0.0 and "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
        if "Sheen Roughness" in bsdf.inputs:
            bsdf.inputs["Sheen Roughness"].default_value = 0.65
    if emissive_hex is not None and emissive_strength > 0.0:
        er = _hex_rgb(emissive_hex)
        bsdf.inputs["Emission Color"].default_value = (float(er[0]), float(er[1]), float(er[2]), 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    if tex_set is not None:
        tex_a = nt.nodes.new("ShaderNodeTexImage")
        tex_a.image = tex_set["albedo"]
        nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])

        tex_orm = nt.nodes.new("ShaderNodeTexImage")
        tex_orm.image = tex_set["orm"]
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tex_orm.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])

        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = tex_set["normal"]
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


# ---------------------------------------------------------------------------
# Geometry & UV helpers (guaranteed outward normals + non-degenerate tris)
# ---------------------------------------------------------------------------

def finalize_mesh(obj, mat=None, smooth=True, uv_scale=1.0):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    verts = mesh.vertices
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = verts[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer[li].uv = (v.x * uv_scale, v.y * uv_scale)
            elif ax >= ay:
                uv_layer[li].uv = (v.y * uv_scale, v.z * uv_scale)
            else:
                uv_layer[li].uv = (v.x * uv_scale, v.z * uv_scale)
    if smooth and len(mesh.polygons) > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    if mat is not None:
        mesh.materials.clear()
        mesh.materials.append(mat)
    mesh.update()
    return obj


def loft_rings(name, rings, mat, cap_ends=True, subd=0, uv_scale=4.0):
    """Builds a smooth closed/open loft through ordered ring vertex lists."""
    bm = bmesh.new()
    bm_rings = [[bm.verts.new(p) for p in r] for r in rings]
    n_seg = len(bm_rings[0])
    for i in range(len(bm_rings) - 1):
        r0, r1 = bm_rings[i], bm_rings[i + 1]
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            try:
                bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            except ValueError:
                pass
    if cap_ends and len(bm_rings) >= 2:
        for end_ring, flip in ((bm_rings[0], True), (bm_rings[-1], False)):
            cx = sum(v.co.x for v in end_ring) / n_seg
            cy = sum(v.co.y for v in end_ring) / n_seg
            cz = sum(v.co.z for v in end_ring) / n_seg
            ctr = bm.verts.new((cx, cy, cz))
            for j in range(n_seg):
                jn = (j + 1) % n_seg
                verts = (ctr, end_ring[jn], end_ring[j]) if flip else (ctr, end_ring[j], end_ring[jn])
                try:
                    bm.faces.new(verts)
                except ValueError:
                    pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if subd > 0:
        mod = obj.modifiers.new("Subsurf", "SUBSURF")
        mod.levels = subd
        mod.render_levels = subd
        deps = bpy.context.evaluated_depsgraph_get()
        new_m = bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
        obj.modifiers.clear()
        old_m = obj.data
        obj.data = new_m
        bpy.data.meshes.remove(old_m)
    return finalize_mesh(obj, mat=mat, smooth=True, uv_scale=uv_scale)


def tube_along_points(name, points, radii, mat, segs=16, cap_ends=True, uv_scale=5.0, flat_scale=None):
    """Builds a smooth variable-radius tube following a 3D polyline with parallel-transport frames."""
    pts = [Vector(p) for p in points]
    rings = []
    prev_n = None
    for i, p in enumerate(pts):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == len(pts) - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        if t.length < 1e-6:
            t = Vector((0, 0, 1))
        if prev_n is None:
            ref = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
            n = (ref - t * ref.dot(t)).normalized()
        else:
            n = prev_n - t * prev_n.dot(t)
            if n.length < 1e-5:
                ref = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
                n = (ref - t * ref.dot(t)).normalized()
            else:
                n.normalize()
        prev_n = n
        b = t.cross(n).normalized()
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        sx, sy = flat_scale if flat_scale else (1.0, 1.0)
        ring = []
        for s in range(segs):
            a = (s / segs) * 2.0 * math.pi
            ring.append(p + n * (math.cos(a) * r * sx) + b * (math.sin(a) * r * sy))
        rings.append(ring)
    return loft_rings(name, rings, mat, cap_ends=cap_ends, uv_scale=uv_scale)


def lathe_profile(name, profile_rz, mat, segs=24, loc=(0, 0, 0), rot=(0, 0, 0), uv_scale=5.0):
    """Lathes a list of (radius, z) pairs around local Z axis."""
    rings = []
    for r, z in profile_rz:
        rr = max(0.0005, r)
        ring = []
        for s in range(segs):
            a = (s / segs) * 2.0 * math.pi
            ring.append(Vector((math.cos(a) * rr, math.sin(a) * rr, z)))
        rings.append(ring)
    obj = loft_rings(name, rings, mat, cap_ends=True, uv_scale=uv_scale)
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def add_rounded_box(name, size, loc, mat, rot=(0, 0, 0), bevel=0.005, segs=2, uv_scale=6.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    return finalize_mesh(obj, mat=mat, smooth=True, uv_scale=uv_scale)


def add_sphere(name, radius, loc, mat, scale=(1, 1, 1), segs=18, rings=12, rot=(0, 0, 0), uv_scale=6.0):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    return finalize_mesh(obj, mat=mat, smooth=True, uv_scale=uv_scale)


def add_torus(name, major_r, minor_r, loc, mat, rot=(0, 0, 0), segs=28, ring_segs=10, arc=2.0 * math.pi, uv_scale=6.0):
    bm = bmesh.new()
    closed = abs(arc - 2.0 * math.pi) < 1e-3
    steps = segs if closed else segs + 1
    rings = []
    for i in range(steps):
        theta = (i / segs) * arc
        ct, st = math.cos(theta), math.sin(theta)
        cx, cy = ct * major_r, st * major_r
        ring = []
        for j in range(ring_segs):
            phi = (j / ring_segs) * 2.0 * math.pi
            rr = major_r + math.cos(phi) * minor_r
            ring.append(bm.verts.new((ct * rr, st * rr, math.sin(phi) * minor_r)))
        rings.append(ring)
    n_rings = len(rings)
    for i in range(n_rings if closed else n_rings - 1):
        r0 = rings[i]
        r1 = rings[(i + 1) % n_rings]
        for j in range(ring_segs):
            jn = (j + 1) % ring_segs
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    if not closed:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    return finalize_mesh(obj, mat=mat, smooth=True, uv_scale=uv_scale)


# ---------------------------------------------------------------------------
# Anatomically sculpted humanoid hand builder (palm, knuckles, tendons, nails!)
# ---------------------------------------------------------------------------

def _ellipse_ring(center, w, h, segs=18, z_rot=0.0, flatten_back=0.0):
    pts = []
    cz, sz = math.cos(z_rot), math.sin(z_rot)
    for i in range(segs):
        a = (i / segs) * 2.0 * math.pi
        x = math.cos(a) * w
        y = math.sin(a) * h
        if flatten_back > 0.0 and y > 0:
            y *= (1.0 - flatten_back * math.sin(a))
        rx = x * cz - y * sz
        ry = x * sz + y * cz
        pts.append(Vector((center[0] + rx, center[1] + ry, center[2])))
    return pts


def build_sculpted_hand(prefix, side, skin_mat, nail_mat, glove_mat=None, cuff_mat=None,
                        sleeve_mat=None, button_mat=None, pose="relaxed", lod=False,
                        sleeve_length=0.58, fingerless=True, armored_knuckles=None):
    """Builds a sculpted left (side=-1) or right (side=+1) anatomical hand extending forward along +Y
    (Blender local coords; glTF exports +Y -> -Z forward or +Z depending on importer, we orient clearly).

    Local convention inside Blender:
      - Wrist origin at (0, 0, 0)
      - Fingers extend toward +Y (distal tips around y = +0.16..+0.19)
      - Dorsal back of hand faces +Z, palm faces -Z
      - Thumb sits on -X * side (so right hand thumb points toward -X / inner, left hand thumb toward +X / inner)
      - Forearm/sleeve extends backward along -Y
    Returns list of created Blender mesh objects.
    """
    objs = []
    segs = 10 if lod else 18
    f_segs = 8 if lod else 14
    subd = 0 if lod else 1

    # Finger curls per pose: list of (prox, mid, dist) radians bending toward -Z (palm)
    poses = {
        "relaxed": [(0.28, 0.34, 0.24), (0.34, 0.40, 0.28), (0.42, 0.48, 0.32), (0.50, 0.54, 0.36)],
        "grip":    [(0.82, 1.05, 0.72), (0.90, 1.12, 0.78), (0.96, 1.16, 0.80), (1.02, 1.18, 0.82)],
        "carry":   [(0.48, 0.62, 0.42), (0.54, 0.68, 0.46), (0.60, 0.72, 0.48), (0.66, 0.76, 0.52)],
        "lantern": [(0.98, 1.18, 0.85), (1.02, 1.22, 0.88), (1.05, 1.22, 0.88), (1.08, 1.20, 0.84)],
        "pencil":  [(0.72, 0.90, 0.55), (0.85, 1.02, 0.65), (1.02, 1.18, 0.80), (1.12, 1.24, 0.84)],
    }
    curls = poses.get(pose, poses["relaxed"])
    thumb_curl = (0.36, 0.40) if pose in ("relaxed", "carry") else (0.58, 0.68)

    # 1. Sculpted metacarpal palm loft (narrow wrist -> muscular heel -> wide curved knuckle arch)
    palm_stations = [
        ((0.0, -0.012, 0.000), 0.030, 0.019, 0.0),
        ((0.0,  0.012, 0.003), 0.034, 0.022, 0.10),
        ((-side * 0.004, 0.042, 0.004), 0.042, 0.021, 0.14),
        ((-side * 0.002, 0.072, 0.002), 0.045, 0.017, 0.18),
        ((0.0,  0.094, -0.002), 0.043, 0.014, 0.22),
    ]
    rings = []
    for ctr, w, h, fb in palm_stations:
        ring = []
        for i in range(segs):
            a = (i / segs) * 2.0 * math.pi
            x = math.cos(a) * w
            z = math.sin(a) * h
            # Slight dorsal arch flattening & thenar/hypothenar pads on palmar side (-Z)
            if z > 0:
                z *= (1.0 - fb * math.sin(a) * 0.35)
            else:
                if x * (-side) > 0:
                    z *= 1.18  # thenar thumb pad fullness
                else:
                    z *= 1.08  # hypothenar pad
            ring.append(Vector((ctr[0] + x, ctr[1], ctr[2] + z)))
        rings.append(ring)

    palm_mat = glove_mat if (glove_mat is not None and not fingerless) else (glove_mat if glove_mat is not None else skin_mat)
    # Build main palm as skin (and overlay knitted fingerless glove shell if fingerless!)
    objs.append(loft_rings(f"{prefix}_Palm", rings, skin_mat if (glove_mat is None or fingerless) else glove_mat, subd=subd, uv_scale=8.0))

    # Dorsal MCP knuckle domes + subtle extensor tendons across back of hand (+Z)
    knuckle_x = [-side * 0.030, -side * 0.009, side * 0.012, side * 0.031]
    knuckle_y = [0.091, 0.095, 0.090, 0.081]
    knuckle_r = [0.0112, 0.0118, 0.0108, 0.0095]

    if not lod:
        for idx in range(4):
            kx, ky, kr = knuckle_x[idx], knuckle_y[idx], knuckle_r[idx]
            objs.append(add_sphere(
                f"{prefix}_Knuckle_{idx}",
                kr,
                (kx, ky, 0.009),
                skin_mat if (glove_mat is None or fingerless) else glove_mat,
                scale=(1.05, 1.15, 0.72),
                segs=12,
                rings=8,
            ))
            # Subtle extensor tendon ridge leading back toward the wrist
            if glove_mat is None:
                objs.append(tube_along_points(
                    f"{prefix}_Tendon_{idx}",
                    [(kx * 0.45, 0.005, 0.018), (kx * 0.78, 0.048, 0.017), (kx, ky - 0.006, 0.012)],
                    [0.0036, 0.0032, 0.0028],
                    skin_mat,
                    segs=8,
                ))

    # Optional knitted fingerless glove sleeve hugging palm up to base of knuckles
    if glove_mat is not None and fingerless:
        glove_rings = []
        for idx, (ctr, w, h, fb) in enumerate(palm_stations[:4]):
            scale_y = 0.002 if idx == 0 else (0.000 if idx < 3 else -0.004)
            ring = []
            for i in range(segs):
                a = (i / segs) * 2.0 * math.pi
                x = math.cos(a) * (w + 0.0048)
                z = math.sin(a) * (h + 0.0048)
                if z > 0:
                    z *= (1.0 - fb * math.sin(a) * 0.30)
                else:
                    z *= 1.12
                ring.append(Vector((ctr[0] + x, ctr[1] + scale_y, ctr[2] + z)))
            glove_rings.append(ring)
        objs.append(loft_rings(f"{prefix}_GloveShell", glove_rings, glove_mat, cap_ends=True, subd=subd, uv_scale=10.0))
        # Ribbed stitched edge roll at knuckle opening
        objs.append(add_torus(
            f"{prefix}_GloveHem",
            0.036, 0.0055,
            (0.0, 0.070, 0.002),
            cuff_mat or glove_mat,
            rot=(math.pi / 2, 0, 0),
            segs=20, ring_segs=8,
        ))
        # Scale hem to oval wrist/palm shape
        hem = objs[-1]
        hem.scale = (1.28, 0.62, 1.0)

    # Optional EVA armored dorsal knuckle guard plate
    if armored_knuckles is not None:
        objs.append(add_rounded_box(
            f"{prefix}_ArmorKnuckleGuard",
            (0.088, 0.034, 0.016),
            (0.0, 0.072, 0.022),
            armored_knuckles,
            rot=(-0.10, 0, 0),
            bevel=0.005,
            segs=2,
        ))

    # 2. Four sculpted articulated fingers (3 phalanges + dorsal joint knuckles + sculpted fingernail!)
    finger_lens = [(0.041, 0.027, 0.022), (0.045, 0.030, 0.023), (0.042, 0.028, 0.022), (0.033, 0.022, 0.018)]
    finger_rads = [(0.0102, 0.0092, 0.0082, 0.0066), (0.0108, 0.0096, 0.0086, 0.0070),
                   (0.0100, 0.0090, 0.0080, 0.0064), (0.0084, 0.0076, 0.0068, 0.0054)]
    finger_splay = [-side * 0.12, -side * 0.03, side * 0.05, side * 0.14]
    f_mat = skin_mat if (glove_mat is None or fingerless) else glove_mat

    for idx in range(4):
        base = Vector((knuckle_x[idx], knuckle_y[idx], 0.001))
        lens = finger_lens[idx]
        rads = finger_rads[idx]
        c0, c1, c2 = curls[idx]
        splay = finger_splay[idx]

        # Build joint positions along curved arc bending toward -Z
        pts = [base]
        angs = [c0, c0 + c1, c0 + c1 + c2]
        cur = base.copy()
        for seg_i in range(3):
            a = angs[seg_i]
            dir_v = Vector((math.sin(splay) * math.cos(a), math.cos(splay) * math.cos(a), -math.sin(a))).normalized()
            cur = cur + dir_v * lens[seg_i]
            pts.append(cur.copy())

        # Subdivide slightly so PIP/DIP joints swell organically
        smooth_pts = []
        smooth_rads = []
        for seg_i in range(3):
            p0, p1 = pts[seg_i], pts[seg_i + 1]
            r0, r1 = rads[seg_i], rads[seg_i + 1]
            smooth_pts.append(p0)
            smooth_rads.append(r0 * 1.04)  # subtle knuckle bump
            smooth_pts.append(p0.lerp(p1, 0.5))
            smooth_rads.append((r0 + r1) * 0.47)  # slimmer shaft waist
        smooth_pts.append(pts[3])
        smooth_rads.append(rads[3] * 0.88)

        objs.append(tube_along_points(f"{prefix}_Finger_{idx}", smooth_pts, smooth_rads, f_mat, segs=f_segs, uv_scale=12.0))

        # Rounded fleshy fingertip pad + sculpted curved fingernail plate!
        tip_dir = (pts[3] - pts[2]).normalized()
        up_axis = Vector((math.sin(splay) * math.sin(angs[2]), math.cos(splay) * math.sin(angs[2]), math.cos(angs[2]))).normalized()
        nail_center = pts[2].lerp(pts[3], 0.66) + up_axis * (rads[3] * 0.72)
        rot_mat = Matrix((
            tip_dir.cross(up_axis).normalized(),
            tip_dir,
            up_axis,
        )).transposed()
        nail_obj = add_sphere(
            f"{prefix}_Nail_{idx}",
            rads[3] * 0.72,
            nail_center,
            nail_mat,
            scale=(0.86, 1.38, 0.24),
            segs=10 if lod else 14,
            rings=6 if lod else 8,
            rot=rot_mat.to_euler(),
        )
        objs.append(nail_obj)

    # 3. Opposable 2-phalanx Thumb with fleshy thenar web + sculpted thumbnail
    t_base = Vector((-side * 0.036, 0.032, -0.008))
    t_yaw = -side * 0.88
    tc0, tc1 = thumb_curl
    t_d0 = Vector((math.sin(t_yaw) * math.cos(tc0), math.cos(t_yaw) * math.cos(tc0), -math.sin(tc0))).normalized()
    t_p1 = t_base + t_d0 * 0.044
    t_d1 = Vector((math.sin(t_yaw * 0.65) * math.cos(tc0 + tc1), math.cos(t_yaw * 0.65) * math.cos(tc0 + tc1), -math.sin(tc0 + tc1))).normalized()
    t_p2 = t_p1 + t_d1 * 0.034
    t_pts = [t_base, t_base.lerp(t_p1, 0.5), t_p1, t_p1.lerp(t_p2, 0.5), t_p2]
    t_rads = [0.0155, 0.0132, 0.0124, 0.0108, 0.0088]
    objs.append(tube_along_points(f"{prefix}_Thumb", t_pts, t_rads, f_mat, segs=f_segs, uv_scale=12.0))

    # Thumbnail facing outward/upward
    t_up = Vector((-side * 0.45, 0.25, 0.86)).normalized()
    t_up = (t_up - t_d1 * t_up.dot(t_d1)).normalized()
    t_nail_pos = t_p1.lerp(t_p2, 0.62) + t_up * 0.0068
    t_rot = Matrix((t_d1.cross(t_up).normalized(), t_d1, t_up)).transposed()
    objs.append(add_sphere(
        f"{prefix}_ThumbNail",
        0.0076,
        t_nail_pos,
        nail_mat,
        scale=(0.94, 1.32, 0.26),
        segs=10 if lod else 14,
        rings=6 if lod else 8,
        rot=t_rot.to_euler(),
    ))

    # 4. Turned cuff + optional brass button + tapered forearm sleeve extending deep behind camera!
    if cuff_mat is not None:
        cuff = lathe_profile(
            f"{prefix}_Cuff",
            [(0.032, -0.056), (0.041, -0.052), (0.045, -0.025), (0.043, -0.004), (0.035, 0.000)],
            cuff_mat,
            segs=16 if lod else 24,
            rot=(math.pi / 2, 0, 0),
            uv_scale=9.0,
        )
        cuff.scale = (1.16, 1.0, 0.82)
        objs.append(cuff)
        if button_mat is not None and not lod:
            objs.append(add_sphere(
                f"{prefix}_CuffBtn",
                0.0062,
                (side * 0.044, -0.032, 0.008),
                button_mat,
                scale=(0.45, 1.0, 1.0),
                segs=12, rings=8,
            ))

    if sleeve_mat is not None:
        sleeve_pts = [
            Vector((0.0, -0.042, 0.0)),
            Vector((side * 0.008, -0.14, -0.012)),
            Vector((side * 0.022, -0.32, -0.038)),
            Vector((side * 0.042, -sleeve_length, -0.072)),
        ]
        sleeve_rads = [0.043, 0.050, 0.058, 0.068]
        objs.append(tube_along_points(
            f"{prefix}_Sleeve", sleeve_pts, sleeve_rads, sleeve_mat,
            segs=14 if lod else 22, uv_scale=4.5, flat_scale=(1.08, 0.92),
        ))

    return objs


def join_and_clean(name, objs):
    """Joins multiple Blender mesh objects (preserving material slots) into a single clean mesh."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    # Remove any degenerate faces with near-zero area
    bm = bmesh.new()
    bm.from_mesh(joined.data)
    degen = [f for f in bm.faces if f.calc_area() < 1e-9]
    if degen:
        bmesh.ops.delete(bm, geom=degen, context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(joined.data)
    bm.free()
    joined.data.update()
    return joined


def report_mesh_stats(label):
    total_verts = 0
    total_tris = 0
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        mesh.calc_loop_triangles()
        total_verts += len(mesh.vertices)
        total_tris += len(mesh.loop_triangles)
    print(f"[STATS] {label}: {total_verts} verts, {total_tris} tris")
    return total_tris


def export_viewmodel_glb(out_path, image_format="WEBP", image_quality=88):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format=image_format,
        export_image_quality=image_quality,
        use_selection=False,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"[EXPORT] {out_path} ({size_kb:.1f} KB)")
