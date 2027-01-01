#!/usr/bin/env python3
"""
Refine exported Aegis wildlife meshes into rigged PBR GLBs.

  node --experimental-strip-types games/aegis-island/scripts/export-wildlife-src.mjs
  blender -b --factory-startup -noaudio -P games/aegis-island/scripts/build_wildlife.py

Meshes come from the game's own species-correct Flesh sculpts, raised in tessellation.
Textures, armatures, clips, LODs and impostors are authored here (original work, CC0).
The skin-cage sculpt in sculpt_wildlife.py is kept for experiments; shipping meshes use the Flesh export.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Euler, Vector

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "artifacts" / "wildlife-src"
OUT = ROOT / "public" / "assets" / "wildlife"
TEX = OUT / "tex"
IMP = OUT / "impostor"
QA = ROOT / "docs" / "qa" / "wildlife"

CLIPS = [
    "idle", "idle2", "graze", "alert", "walk", "trot", "run", "flee",
    "threat", "attack", "hurtL", "hurtR", "hurtF", "death",
]

COAT = {
    "beast": "fur", "hopper": "wet", "strider": "feather", "crawler": "chitin",
    "flyer": "feather", "fish": "scale", "serpent": "scale", "jelly": "jelly",
}


def clear() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def yup_to_blender(x, y, z):
    return (x, -z, y)


def hex_rgb(value):
    if isinstance(value, (list, tuple)):
        # Species hide and mark are HSL: hue in turns, then saturation and lightness.
        h, s, l = (float(value[0]), float(value[1]), float(value[2]))
        if max(h, s, l) <= 1.0:
            return hsl_rgb(h, s, l)
        return tuple(value[:3])
    n = int(value) if isinstance(value, (int, float)) else int(str(value).lstrip("#"), 16)
    return ((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255


def hsl_rgb(h, s, l):
    def hue(p, q, t):
        t %= 1
        if t < 1 / 6:
            return p + (q - p) * 6 * t
        if t < 1 / 2:
            return q
        if t < 2 / 3:
            return p + (q - p) * (2 / 3 - t) * 6
        return p

    if s <= 1e-6:
        return (l, l, l)
    q = l * (1 + s) if l < 0.5 else l + s - l * s
    p = 2 * l - q
    return (hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3))


def fbm(u, v, seed: float):
    """Smooth multi-octave field. No per-pixel grain."""
    acc = np.zeros_like(u)
    amp = 0.55
    freq = 1.0
    for i in range(5):
        acc += amp * np.sin(u * freq * 6.2832 + seed + i * 1.7) * np.cos(v * freq * 5.1 - seed * 0.6 + i)
        acc += amp * 0.45 * np.sin((u + v) * freq * 4.4 + seed * 1.3 + i)
        freq *= 2.03
        amp *= 0.5
    return acc


def make_pbr(sid: str, hide, mark, coat: str, glow: bool) -> dict:
    TEX.mkdir(parents=True, exist_ok=True)
    n = 512
    seed = (sum(ord(c) for c in sid) % 97) * 0.17
    yy, xx = np.mgrid[0:n, 0:n]
    u = xx / n
    v = yy / n
    hide_a = np.clip(np.array(hide, dtype=np.float32), 0, 1)
    mark_a = np.clip(np.array(mark, dtype=np.float32), 0, 1)
    broad = 0.5 + 0.5 * np.tanh(fbm(u * 1.4, v * 1.4, seed) * 1.4)
    patch = 0.5 + 0.5 * np.sin(u * 5.5 + seed) * np.cos(v * 4.2 - seed)
    mix = np.clip(broad * 0.65 + patch * 0.35, 0, 1)[..., None]
    albedo = hide_a * (1 - mix * 0.42) + mark_a * (mix * 0.42)
    # Belly and back read as large value shifts, not speckles.
    belly = np.clip(1.0 - np.abs(v - 0.5) * 1.6, 0, 1)
    albedo *= (0.78 + 0.28 * belly)[..., None]
    if coat == "fur":
        clump = 0.5 + 0.5 * np.sin(v * 22 + 1.8 * np.sin(u * 7 + seed))
        guard = 0.5 + 0.5 * np.sin(v * 48 + u * 2.4 + seed)
        albedo *= (0.84 + 0.12 * clump + 0.06 * guard)[..., None]
        rough = 0.62 + 0.18 * clump + 0.08 * (1 - guard)
        height = clump * 0.55 + guard * 0.25 + broad * 0.2
    elif coat == "feather":
        barb = 0.5 + 0.5 * np.sin(u * 28 + v * 6)
        rachis = np.clip(1.0 - np.abs(((u * 8) % 1) - 0.5) * 8, 0, 1)
        albedo *= (0.86 + 0.1 * barb)[..., None]
        albedo *= (1 - 0.08 * rachis)[..., None]
        rough = 0.38 + 0.16 * (1 - barb)
        height = barb * 0.45 + rachis * 0.35 + broad * 0.2
    elif coat == "scale":
        row = np.floor(v * 18)
        su = (u * 16 + (row % 2) * 0.5) % 1
        sv = (v * 18) % 1
        plate = np.clip(1.0 - ((su - 0.5) ** 2 + (sv - 0.45) ** 2) * 5.5, 0, 1)
        seam = (plate < 0.18).astype(np.float32)
        albedo *= (0.78 + 0.28 * plate)[..., None]
        albedo *= 1 - 0.16 * seam[..., None]
        rough = 0.28 + 0.22 * (1 - plate)
        height = plate
    elif coat == "chitin":
        plate = 0.5 + 0.5 * np.sin(u * 10) * np.cos(v * 8 + seed)
        seam = (np.abs(np.sin(u * 10)) * np.abs(np.cos(v * 8)) < 0.12).astype(np.float32)
        albedo *= (0.8 + 0.22 * plate)[..., None]
        albedo *= 1 - 0.18 * seam[..., None]
        rough = 0.22 + 0.2 * (1 - plate) + 0.1 * seam
        height = plate * 0.7 + (1 - seam) * 0.3
    elif coat == "wet":
        albedo *= 0.9 + 0.12 * broad[..., None]
        rough = 0.16 + 0.1 * (1 - broad)
        height = broad * 0.35
    elif coat == "jelly":
        albedo = np.broadcast_to(hide_a * 0.62 + mark_a * 0.38, (n, n, 3)).copy()
        albedo *= (0.85 + 0.2 * broad)[..., None]
        rough = 0.1 + 0.06 * broad
        height = broad * 0.25
    else:
        albedo *= (0.86 + 0.16 * broad)[..., None]
        rough = 0.55 + 0.16 * broad
        height = broad
    ao = np.clip(0.62 + 0.38 * belly * (0.75 + 0.25 * broad), 0.4, 1)
    albedo = np.clip(albedo * (0.82 + 0.18 * ao[..., None]), 0, 1)
    dx = np.roll(height, -1, 1) - np.roll(height, 1, 1)
    dy = np.roll(height, -1, 0) - np.roll(height, 1, 0)
    strength = 1.35 if coat in ("fur", "feather") else 1.8
    nx = -dx * strength * n / 64
    ny = -dy * strength * n / 64
    nz = np.ones_like(height)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1)

    def save(name, arr, gray=False):
        path = TEX / f"{sid}-{name}.png"
        img = bpy.data.images.new(name, n, n, alpha=False)
        if gray:
            rgba = np.dstack([arr, arr, arr, np.ones_like(arr)])
        else:
            rgba = np.dstack([arr, np.ones((n, n), dtype=np.float32)])
        img.pixels = rgba[::-1].astype(np.float32).ravel().tolist()
        img.filepath_raw = str(path)
        img.file_format = "PNG"
        img.update()
        img.save()
        return path

    return {
        "albedo": save("albedo", albedo.astype(np.float32)),
        "normal": save("normal", normal.astype(np.float32)),
        "rough": save("rough", np.clip(rough, 0.04, 0.98).astype(np.float32), gray=True),
        "ao": save("ao", ao.astype(np.float32), gray=True),
    }


def make_material(sid: str, maps: dict, glow: bool, coat: str):
    mat = bpy.data.materials.new(sid)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    alb = nt.nodes.new("ShaderNodeTexImage")
    nrm = nt.nodes.new("ShaderNodeTexImage")
    rgh = nt.nodes.new("ShaderNodeTexImage")
    ao = nt.nodes.new("ShaderNodeTexImage")
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    alb.image = bpy.data.images.load(str(maps["albedo"]))
    nrm.image = bpy.data.images.load(str(maps["normal"]))
    nrm.image.colorspace_settings.name = "Non-Color"
    rgh.image = bpy.data.images.load(str(maps["rough"]))
    rgh.image.colorspace_settings.name = "Non-Color"
    ao.image = bpy.data.images.load(str(maps["ao"]))
    ao.image.colorspace_settings.name = "Non-Color"
    nt.links.new(alb.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(rgh.outputs["Color"], bsdf.inputs["Roughness"])
    if coat == "fur":
        bsdf.inputs["Sheen Weight"].default_value = 0.7
        bsdf.inputs["Sheen Roughness"].default_value = 0.45
    if coat in ("scale", "chitin", "wet", "jelly"):
        bsdf.inputs["Coat Weight"].default_value = 0.45
        bsdf.inputs["Coat Roughness"].default_value = 0.12
    if glow:
        bsdf.inputs["Emission Color"].default_value = (1.0, 0.45, 0.12, 1)
        bsdf.inputs["Emission Strength"].default_value = 0.8
    if coat == "jelly":
        bsdf.inputs["Transmission Weight"].default_value = 0.55
        bsdf.inputs["Alpha"].default_value = 0.78
        mat.blend_method = "BLEND"
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def mesh_from_src(data: dict):
    pos = data["positions"]
    nor = data["normals"]
    idx = data["indices"]
    verts = [yup_to_blender(pos[i], pos[i + 1], pos[i + 2]) for i in range(0, len(pos), 3)]
    faces = [(idx[i], idx[i + 1], idx[i + 2]) for i in range(0, len(idx), 3)]
    mesh = bpy.data.meshes.new(data["id"])
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(data["id"], mesh)
    bpy.context.collection.objects.link(obj)
    # custom normals
    if nor:
        mesh.normals_split_custom_set_from_vertices(
            [yup_to_blender(nor[i], nor[i + 1], nor[i + 2]) for i in range(0, len(nor), 3)]
        )
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.shade_smooth()
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
    bpy.ops.object.mode_set(mode="OBJECT")
    # Smart project fills 0-1 once. Scale so plates and hide tile at coat scale.
    if mesh.uv_layers.active:
        for loop in mesh.uv_layers.active.data:
            loop.uv *= 2.6
    return obj


def unique_hips(data: dict, mode: float):
    hips = data["hips"]
    sways = data["sways"]
    found = {}
    for i in range(0, len(sways), 4):
        if abs(sways[i + 3] - mode) > 0.1:
            continue
        hx, hy, hz = hips[i], hips[i + 1], hips[i + 2]
        key = (round(hx, 3), round(hy, 3), round(hz, 3))
        found[key] = (hx, hy, hz)
    return list(found.values())


def bones_for_sculpt(data: dict):
    """Rig in Blender Z-up, head toward +Y, matching the sculpt."""
    plan = data["plan"]
    H = data["height"]
    L = data["length"]
    R = data["radius"]
    bones = [("root", (0, 0, 0), (0, 0, H * 0.22))]
    if plan in ("beast", "hopper"):
        bones += [
            ("spine", (0, -L * 0.12, H * 0.55), (0, L * 0.12, H * 0.58)),
            ("chest", (0, L * 0.12, H * 0.58), (0, L * 0.28, H * 0.62)),
            ("neck", (0, L * 0.28, H * 0.62), (0, L * 0.4, H * 0.78)),
            ("head", (0, L * 0.4, H * 0.78), (0, L * 0.52, H * 0.74)),
            ("jaw", (0, L * 0.46, H * 0.68), (0, L * 0.56, H * 0.64)),
            ("tail", (0, -L * 0.32, H * 0.5), (0, -L * 0.52, H * 0.42)),
        ]
        if plan == "beast":
            for tag, x, y in (("FL", -R * 0.55, L * 0.22), ("FR", R * 0.55, L * 0.22), ("BL", -R * 0.58, -L * 0.26), ("BR", R * 0.58, -L * 0.26)):
                bones.append((f"thigh.{tag}", (x, y, H * 0.42), (x, y, H * 0.22)))
                bones.append((f"shin.{tag}", (x, y, H * 0.22), (x, y, 0.04)))
                bones.append((f"foot.{tag}", (x, y, 0.04), (x, y + L * 0.05, 0.02)))
        else:
            for tag, x in (("L", -R * 0.45), ("R", R * 0.45)):
                bones.append((f"thigh.{tag}", (x, -L * 0.08, H * 0.4), (x, -L * 0.18, H * 0.2)))
                bones.append((f"shin.{tag}", (x, -L * 0.18, H * 0.2), (x, -L * 0.02, 0.04)))
                bones.append((f"foot.{tag}", (x, -L * 0.02, 0.04), (x, L * 0.06, 0.02)))
            bones.append(("arm.L", (-R * 0.3, L * 0.16, H * 0.4), (-R * 0.32, L * 0.24, H * 0.18)))
            bones.append(("arm.R", (R * 0.3, L * 0.16, H * 0.4), (R * 0.32, L * 0.24, H * 0.18)))
    elif plan == "strider":
        bones += [
            ("spine", (0, -L * 0.08, H * 0.55), (0, L * 0.08, H * 0.58)),
            ("neck", (0, L * 0.08, H * 0.58), (0, L * 0.12, H * 0.86)),
            ("head", (0, L * 0.12, H * 0.86), (0, L * 0.22, H * 0.84)),
            ("tail", (0, -L * 0.28, H * 0.52), (0, -L * 0.46, H * 0.48)),
        ]
        for tag, x in (("L", -R * 0.28), ("R", R * 0.28)):
            bones.append((f"thigh.{tag}", (x, 0, H * 0.48), (x, 0.02, H * 0.24)))
            bones.append((f"shin.{tag}", (x, 0.02, H * 0.24), (x, 0.04, 0.04)))
            bones.append((f"foot.{tag}", (x, 0.04, 0.04), (x, 0.1, 0.02)))
    elif plan == "crawler":
        bones += [("spine", (0, -L * 0.1, H * 0.42), (0, L * 0.1, H * 0.45)), ("head", (0, L * 0.28, H * 0.42), (0, L * 0.42, H * 0.4))]
        for i, y in enumerate((L * 0.18, L * 0.04, -L * 0.1, -L * 0.24)):
            for side, x in (("L", -R), ("R", R)):
                bones.append((f"leg{i}.{side}", (x * 0.6, y, H * 0.32), (x * 1.05, y, H * 0.16)))
                bones.append((f"foot{i}.{side}", (x * 1.05, y, H * 0.16), (x * 1.3, y, 0.02)))
    elif plan == "flyer":
        bones += [
            ("spine", (0, -L * 0.06, H * 0.45), (0, L * 0.1, H * 0.48)),
            ("head", (0, L * 0.22, H * 0.52), (0, L * 0.36, H * 0.5)),
            ("wing.L", (-R * 0.3, 0, H * 0.48), (-L * 0.9, 0, H * 0.48)),
            ("wing.R", (R * 0.3, 0, H * 0.48), (L * 0.9, 0, H * 0.48)),
            ("tail", (0, -L * 0.28, H * 0.4), (0, -L * 0.48, H * 0.36)),
        ]
    elif plan == "fish":
        bones += [
            ("spine", (0, -L * 0.08, H * 0.5), (0, L * 0.12, H * 0.5)),
            ("head", (0, L * 0.22, H * 0.5), (0, L * 0.4, H * 0.5)),
            ("tail", (0, -L * 0.28, H * 0.5), (0, -L * 0.5, H * 0.5)),
        ]
    elif plan == "serpent":
        bones.append(("head", (0, L * 0.4, H * 0.45), (0, L * 0.52, H * 0.45)))
        for i in range(6):
            y0 = (0.4 - i / 5) * L
            y1 = (0.4 - (i + 1) / 5) * L
            bones.append((f"spine.{i}", (0, y0, H * 0.35), (0, y1, H * 0.35)))
    else:
        bones.append(("bell", (0, 0, H * 0.4), (0, 0, H * 0.72)))
        for i in range(8):
            a = i / 8 * math.tau
            x, y = math.cos(a) * R * 0.4, math.sin(a) * R * 0.4
            bones.append((f"tentacle.{i}", (x, y, H * 0.38), (x, y, 0.04)))
    return bones


def bones_for(data: dict):
    plan = data["plan"]
    neck = data["neck"]
    height = data["height"]
    length = data["length"]
    bones = [("root", (0, 0, 0), (0, 0, height * 0.25))]
    if plan in ("beast", "hopper"):
        bones += [
            ("spine", (0, length * 0.12, height * 0.55), (0, -length * 0.12, height * 0.58)),
            ("chest", (0, -length * 0.12, height * 0.58), (0, -length * 0.28, height * 0.62)),
            ("neck", (0, -length * 0.28, height * 0.62), tuple(neck)),
            ("head", tuple(neck), (neck[0], neck[1], neck[2] - length * 0.18)),
            ("jaw", (neck[0], neck[1] - height * 0.04, neck[2] - length * 0.04), (neck[0], neck[1] - height * 0.08, neck[2] - length * 0.16)),
            ("tail", (0, length * 0.28, height * 0.5), (0, length * 0.52, height * 0.48)),
        ]
        hips = unique_hips(data, 1.0)
        hips.sort(key=lambda p: (p[2], p[0]))
        names = ["FL", "FR", "BL", "BR"] if plan == "beast" else ["L", "R"]
        # Prefer front (negative z) then left.
        hips.sort(key=lambda p: (0 if p[2] < 0 else 1, p[0]))
        for i, hip in enumerate(hips[: len(names)]):
            tag = names[i] if plan == "beast" else ("L" if hip[0] < 0 else "R")
            knee = (hip[0], hip[1] * 0.45, hip[2])
            foot = (hip[0], 0.02, hip[2])
            bones.append((f"thigh.{tag}", hip, knee))
            bones.append((f"shin.{tag}", knee, foot))
            bones.append((f"foot.{tag}", foot, (foot[0], foot[1], foot[2] - length * 0.06)))
        if plan == "hopper":
            bones.append(("arm.L", (-data["radius"] * 0.4, height * 0.35, -length * 0.15), (-data["radius"] * 0.5, height * 0.12, -length * 0.22)))
            bones.append(("arm.R", (data["radius"] * 0.4, height * 0.35, -length * 0.15), (data["radius"] * 0.5, height * 0.12, -length * 0.22)))
    elif plan == "strider":
        bones += [
            ("spine", (0, 0.05 * length, height * 0.55), (0, -0.08 * length, height * 0.58)),
            ("neck", (0, -0.08 * length, height * 0.58), tuple(neck)),
            ("head", tuple(neck), (neck[0], neck[1], neck[2] - length * 0.12)),
            ("tail", (0, length * 0.22, height * 0.52), (0, length * 0.42, height * 0.5)),
        ]
        for hip in unique_hips(data, 1.0)[:2]:
            tag = "L" if hip[0] < 0 else "R"
            bones.append((f"thigh.{tag}", hip, (hip[0], hip[1] * 0.45, hip[2])))
            bones.append((f"shin.{tag}", (hip[0], hip[1] * 0.45, hip[2]), (hip[0], 0.02, hip[2])))
            bones.append((f"foot.{tag}", (hip[0], 0.02, hip[2]), (hip[0], 0.02, hip[2] - 0.08)))
    elif plan == "crawler":
        bones += [("spine", (0, length * 0.1, height * 0.45), (0, -length * 0.1, height * 0.48)), ("head", tuple(neck), (neck[0], neck[1], neck[2] - length * 0.12))]
        hips = unique_hips(data, 2.0)
        hips.sort(key=lambda p: (p[2], p[0]))
        pair = 0
        used = set()
        for hip in hips:
            side = "L" if hip[0] < 0 else "R"
            key = (round(hip[2], 2), side)
            if key in used:
                continue
            used.add(key)
            idx = min(3, pair // 2)
            bones.append((f"leg{idx}.{side}", hip, (hip[0] * 1.3, hip[1] * 0.6, hip[2])))
            bones.append((f"foot{idx}.{side}", (hip[0] * 1.3, hip[1] * 0.6, hip[2]), (hip[0] * 1.5, 0.02, hip[2])))
            pair += 1
    elif plan == "flyer":
        bones += [
            ("spine", (0, 0.04 * length, height * 0.5), (0, -0.08 * length, height * 0.52)),
            ("head", tuple(neck), (neck[0], neck[1], neck[2] - length * 0.12)),
            ("wing.L", (-data["radius"] * 0.3, height * 0.5, 0), (-length * 0.7, height * 0.5, 0)),
            ("wing.R", (data["radius"] * 0.3, height * 0.5, 0), (length * 0.7, height * 0.5, 0)),
            ("tail", (0, length * 0.2, height * 0.42), (0, length * 0.42, height * 0.38)),
        ]
    elif plan == "fish":
        bones += [
            ("spine", (0, 0.08 * length, height * 0.5), (0, -0.12 * length, height * 0.5)),
            ("head", tuple(neck) if neck else (0, height * 0.5, -length * 0.3), (0, height * 0.5, -length * 0.48)),
            ("tail", (0, height * 0.5, length * 0.28), (0, height * 0.5, length * 0.52)),
        ]
    elif plan == "serpent":
        bones.append(("head", tuple(neck), (neck[0], neck[1], neck[2] - length * 0.08)))
        for i in range(6):
            z0 = (i / 5 - 0.5) * length
            z1 = ((i + 1) / 5 - 0.5) * length
            bones.append((f"spine.{i}", (0, height * 0.35, z0), (0, height * 0.35, z1)))
    else:
        bones.append(("bell", (0, height * 0.35, 0), (0, height * 0.7, 0)))
        for i in range(8):
            a = i / 8 * math.tau
            x, z = math.cos(a) * data["radius"] * 0.4, math.sin(a) * data["radius"] * 0.4
            bones.append((f"tentacle.{i}", (x, height * 0.3, z), (x, 0.02, z)))
    # convert game Y-up bones to Blender Z-up
    out = []
    for name, head, tail in bones:
        out.append((name, yup_to_blender(*head), yup_to_blender(*tail)))
    return out


def make_armature(name: str, bones) -> bpy.types.Object:
    arm = bpy.data.armatures.new(name)
    obj = bpy.data.objects.new(name, arm)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    created = {}
    for bname, head, tail in bones:
        eb = arm.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if (eb.tail - eb.head).length < 1e-4:
            eb.tail = eb.head + Vector((0, 0.02, 0))
        created[bname] = eb
    order = [b[0] for b in bones]
    root = created[order[0]]
    for bname in order[1:]:
        eb = created[bname]
        parent = root
        if bname.startswith("shin."):
            parent = created.get("thigh." + bname.split(".")[1], root)
        elif bname.startswith("foot.") and not bname[-1].isdigit():
            parent = created.get("shin." + bname.split(".")[1], root)
        elif bname.startswith("foot"):
            parent = created.get(bname.replace("foot", "leg"), root)
        elif bname in ("spine", "chest"):
            parent = created.get("root", root)
        elif bname == "neck":
            parent = created.get("chest", created.get("spine", root))
        elif bname in ("head", "jaw"):
            parent = created.get("neck", created.get("spine", root))
        elif bname.startswith("wing") or bname.startswith("tentacle") or bname in ("tail", "bell"):
            parent = created.get("spine", created.get("bell", root))
        elif bname.startswith("spine."):
            idx = int(bname.split(".")[1])
            parent = created.get(f"spine.{idx-1}", root) if idx else root
        elif bname.startswith("thigh") or bname.startswith("leg") or bname.startswith("arm"):
            parent = created.get("spine", root)
        eb.parent = parent
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj


def bind(mesh, arm) -> None:
    mesh.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    # Bone heat fails on some remeshed shells. Fall back to nearest-bone weights so the GLB still skins.
    if not mesh.vertex_groups or not any(v.groups for v in mesh.data.vertices):
        mesh.vertex_groups.clear()
        bones = list(arm.data.bones)
        groups = [mesh.vertex_groups.new(name=b.name) for b in bones]
        for vert in mesh.data.vertices:
            p = mesh.matrix_world @ vert.co
            best = min(range(len(bones)), key=lambda i: (p - ((arm.matrix_world @ bones[i].head_local) + (arm.matrix_world @ bones[i].tail_local)) * 0.5).length)
            groups[best].add([vert.index], 1.0, "REPLACE")
        mesh.parent = arm
        mod = mesh.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
    # Cap influences at 4 for glTF.
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_limit_total(limit=4)
    bpy.ops.object.mode_set(mode="OBJECT")


def key_pose(arm, frame: int, poses: dict) -> None:
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        rot = poses.get(pb.name, (0, 0, 0))
        pb.rotation_euler = Euler(rot)
        pb.keyframe_insert("rotation_euler", frame=frame)
    bpy.ops.object.mode_set(mode="OBJECT")


def animate(arm) -> None:
    bpy.context.view_layer.objects.active = arm
    arm.animation_data_create()
    names = [b.name for b in arm.pose.bones]

    def gait(phase, amp=0.45):
        poses = {}
        swing = math.sin(phase)
        for n in names:
            lead = n.startswith("thigh.FL") or n.startswith("thigh.BR") or n.startswith("leg0") or n.startswith("leg2") or n.endswith(".L")
            if n.startswith("thigh") or n.startswith("leg") or n.startswith("arm"):
                poses[n] = (swing * amp if lead else -swing * amp, 0, 0)
            elif n.startswith("shin") or n.startswith("foot"):
                bend = max(0.0, math.sin(phase + (0 if lead else math.pi)))
                poses[n] = (bend * amp * 0.85, 0, 0)
            elif n.startswith("wing"):
                poses[n] = (0, 0, swing * 0.95)
            elif n.startswith("spine") or n == "chest":
                poses[n] = (swing * 0.08, 0, math.cos(phase) * 0.05)
            elif n == "tail":
                poses[n] = (0, swing * 0.25, 0)
        poses["root"] = (0, 0, 0)
        return poses

    specs = {
        "idle": (24, lambda f: {"spine": (math.sin(f / 24 * math.tau) * 0.04, 0, 0), "head": (math.sin(f / 24 * math.tau) * 0.06, 0, 0), "chest": (math.sin(f / 24 * math.tau) * 0.03, 0, 0)}),
        "idle2": (32, lambda f: {"head": (0, math.sin(f / 32 * math.tau) * 0.35, 0), "neck": (0.08, 0, 0)}),
        "graze": (28, lambda f: {"neck": (0.55 + math.sin(f / 8) * 0.1, 0, 0), "head": (0.32, 0, 0)}),
        "alert": (16, lambda f: {"neck": (-0.35, 0, 0), "head": (-0.2, math.sin(f / 16 * math.tau) * 0.28, 0)}),
        "walk": (24, lambda f: gait(f / 24 * math.tau, 0.72)),
        "trot": (16, lambda f: gait(f / 16 * math.tau, 0.95)),
        "run": (12, lambda f: gait(f / 12 * math.tau, 1.15)),
        "flee": (12, lambda f: {**gait(f / 12 * math.tau, 1.2), "head": (-0.18, 0, 0), "neck": (-0.12, 0, 0)}),
        "threat": (18, lambda f: {"neck": (-0.28, 0, 0), "head": (0.16, 0, 0), "jaw": (0.45, 0, 0)}),
        "attack": (12, lambda f: {"head": (0.55 if f > 6 else -0.15, 0, 0), "jaw": (0.7 if f > 6 else 0.12, 0, 0), "spine": (0.22, 0, 0)}),
        "hurtL": (12, lambda f: {"spine": (0, 0, 0.55 * math.sin(f / 12 * math.pi)), "head": (0.1, 0, 0.35), "chest": (0, 0, 0.25 * math.sin(f / 12 * math.pi))}),
        "hurtR": (12, lambda f: {"spine": (0, 0, -0.55 * math.sin(f / 12 * math.pi)), "head": (0.1, 0, -0.35), "chest": (0, 0, -0.25 * math.sin(f / 12 * math.pi))}),
        "hurtF": (12, lambda f: {"spine": (-0.45 * math.sin(f / 12 * math.pi), 0, 0), "head": (-0.4, 0, 0), "neck": (-0.25, 0, 0)}),
        "death": (24, lambda f: {"spine": (0.15, 0, min(1.55, f / 10)), "chest": (0.2, 0, min(0.8, f / 14)), "head": (0.55, 0, 0.4), "neck": (0.3, 0, 0), "thigh.FL": (1.0, 0, 0), "thigh.FR": (1.0, 0, 0), "thigh.BL": (-0.4, 0, 0), "thigh.BR": (-0.4, 0, 0)}),
    }
    actions = {}
    for clip, (length, fn) in specs.items():
        action = bpy.data.actions.new(clip)
        arm.animation_data.action = action
        for f in range(0, length + 1):
            key_pose(arm, f, fn(f))
        # Body bob so a walk reads even when the legs are short.
        if clip in ("walk", "trot", "run", "flee"):
            bpy.context.view_layer.objects.active = arm
            bpy.ops.object.mode_set(mode="POSE")
            root = arm.pose.bones.get("root")
            if root:
                for f in range(0, length + 1):
                    root.location = (0, 0, abs(math.sin(f / length * math.tau)) * (0.035 if clip == "walk" else 0.06))
                    root.keyframe_insert("location", frame=f)
            bpy.ops.object.mode_set(mode="OBJECT")
        action.use_fake_user = True
        actions[clip] = action
        track = arm.animation_data.nla_tracks.new()
        track.name = clip
        track.strips.new(clip, 1, action)
    arm.animation_data.action = actions["idle"]


def export_glb(path: Path, selected=True, images=True) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_animations=True,
        export_nla_strips=True,
        export_skins=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_image_format="AUTO" if images else "NONE",
        use_selection=selected,
    )


def export_selected(path: Path, objs, images=True) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
        o.hide_viewport = False
        o.hide_render = False
    bpy.context.view_layer.objects.active = objs[0]
    export_glb(path, selected=True, images=images)


def triangle_count(obj) -> int:
    mesh = obj.data
    mesh.calc_loop_triangles()
    return len(mesh.loop_triangles)


def setup_world():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    if scene.world is None:
        scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.42, 0.46, 0.4, 1)
    bg.inputs[1].default_value = 0.85
    light = bpy.data.lights.new("key", "SUN")
    light.energy = 2.4
    lo = bpy.data.objects.new("key", light)
    bpy.context.collection.objects.link(lo)
    lo.rotation_euler = (math.radians(50), math.radians(15), math.radians(30))
    fill = bpy.data.lights.new("fill", "SUN")
    fill.energy = 0.7
    fo = bpy.data.objects.new("fill", fill)
    bpy.context.collection.objects.link(fo)
    fo.rotation_euler = (math.radians(20), math.radians(-40), math.radians(-20))
    cam_data = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    return cam


def frame_camera(cam, obj, yaw=0.7):
    bbox = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    cx = sum(v.x for v in bbox) / 8
    cy = sum(v.y for v in bbox) / 8
    cz = sum(v.z for v in bbox) / 8
    span = max(
        max(v.x for v in bbox) - min(v.x for v in bbox),
        max(v.y for v in bbox) - min(v.y for v in bbox),
        max(v.z for v in bbox) - min(v.z for v in bbox),
        0.3,
    )
    dist = span * 1.85
    # Head sits toward +Y in Blender, so the camera stands on that side.
    cam.location = (cx + math.sin(yaw) * dist, cy + math.cos(yaw) * dist, cz + span * 0.35)
    direction = Vector((cx, cy, cz)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def render_impostor(cam, mesh, sid: str) -> None:
    IMP.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.film_transparent = True
    frame_camera(cam, mesh, 0.85)
    scene.render.filepath = str(IMP / f"{sid}.png")
    bpy.ops.render.render(write_still=True)
    scene.render.film_transparent = False


def render_turntable(cam, mesh, sid: str, dest: Path) -> list:
    dest.mkdir(parents=True, exist_ok=True)
    paths = []
    for i, yaw in enumerate((0.2, 1.0, 1.8, 2.6)):
        frame_camera(cam, mesh, yaw)
        p = dest / f"{sid}-{i}.png"
        bpy.context.scene.render.filepath = str(p)
        bpy.ops.render.render(write_still=True)
        paths.append(p.name)
    return paths


def _mat(name: str, color, rough: float, emit=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*color, 1)
        bsdf.inputs["Emission Strength"].default_value = emit
    return mat


def _attach(obj, arm, bone: str) -> None:
    world = obj.matrix_world.copy()
    obj.parent = arm
    obj.parent_type = "BONE"
    obj.parent_bone = bone
    obj.matrix_world = world


def dress(mesh, arm, data: dict) -> list:
    """Eyes, ears, and feet placed on the sculpt, then parented to the matching bone."""
    plan = data["plan"]
    hide = hex_rgb(data["hide"])
    bone = "head" if "head" in arm.pose.bones else "bell" if "bell" in arm.pose.bones else "root"
    bone_name = bone
    head_bone = arm.pose.bones.get(bone_name)
    if head_bone:
        tip = arm.matrix_world @ head_bone.tail
        base = arm.matrix_world @ head_bone.head
        hx, hy, hz = tip.x, tip.y, tip.z
        span = max(0.05, (tip - base).length * 1.4)
    else:
        hx = hy = 0.0
        hz = float(data["height"]) * 0.7
        span = 0.08
    verts = [mesh.matrix_world @ v.co for v in mesh.data.vertices]
    ys = sorted(p.y for p in verts)
    cut = ys[int(len(ys) * 0.82)]
    head = [p for p in verts if p.y >= cut] or verts
    made = []
    eye_r = max(0.012, span * 0.09)
    eye_mat = _mat("eye", (0.02, 0.018, 0.015), 0.16)
    glint = _mat("glint", (0.95, 0.95, 0.92), 0.06, 0.4)
    for side, sx in (("L", -1.0), ("R", 1.0)):
        loc = (hx + sx * span * 0.28, hy + span * 0.08, hz + span * 0.02)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=eye_r, location=loc)
        eye = bpy.context.object
        eye.name = f"eye.{side}"
        eye.data.materials.append(eye_mat)
        _attach(eye, arm, bone)
        made.append(eye)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=eye_r * 0.28, location=(loc[0] + eye_r * 0.15, loc[1] + eye_r * 0.35, loc[2] + eye_r * 0.12))
        spark = bpy.context.object
        spark.name = f"glint.{side}"
        spark.data.materials.append(glint)
        _attach(spark, arm, bone)
        made.append(spark)
    if plan in ("beast", "hopper", "strider"):
        ear_mat = _mat("ear", tuple(min(1.0, c * 0.9) for c in hide), 0.72)
        top = max(p.z for p in head)
        for side, sx in (("L", -1.0), ("R", 1.0)):
            bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=span * 0.16, depth=span * 0.42, location=(hx + sx * span * 0.28, hy - span * 0.05, top + span * 0.08))
            ear = bpy.context.object
            ear.name = f"ear.{side}"
            ear.rotation_euler = (math.radians(-12), 0.0, sx * math.radians(16))
            ear.data.materials.append(ear_mat)
            _attach(ear, arm, bone)
            made.append(ear)
    if plan in ("beast", "hopper"):
        hoof = _mat("hoof", (0.07, 0.06, 0.05), 0.42)
        low = ys[int(len(ys) * 0.08)]
        feet = [p for p in verts if p.z <= low + 0.04]
        for pb in arm.pose.bones:
            if not pb.name.startswith("foot") or not feet:
                continue
            tip = arm.matrix_world @ pb.tail
            near = min(feet, key=lambda p: (p.x - tip.x) ** 2 + (p.y - tip.y) ** 2)
            bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=max(0.018, span * 0.12), location=(near.x, near.y, near.z))
            pad = bpy.context.object
            pad.name = f"pad.{pb.name}"
            pad.scale = (1.05, 1.25, 0.45)
            pad.data.materials.append(hoof)
            _attach(pad, arm, pb.name)
            made.append(pad)
    if plan == "flyer":
        beak = _mat("beak", (0.42, 0.3, 0.14), 0.38)
        tip_y = max(p.y for p in head)
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=span * 0.1, depth=span * 0.45, location=(hx, tip_y + span * 0.12, hz))
        bill = bpy.context.object
        bill.name = "beak"
        bill.rotation_euler = (math.radians(90), 0.0, 0.0)
        bill.data.materials.append(beak)
        _attach(bill, arm, bone)
        made.append(bill)
    return made


def build_one(data: dict) -> dict:
    clear()
    cam = setup_world()
    hide = hex_rgb(data["hide"])
    mark = hex_rgb(data["mark"])
    coat = "fur" if data["id"] == "soot-hopper" else COAT.get(data["plan"], "hide")
    maps = make_pbr(data["id"], hide, mark, coat, False)
    mesh = mesh_from_src(data)
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    smooth = mesh.modifiers.new("Smooth", "SMOOTH")
    smooth.factor = 0.35
    smooth.iterations = 2
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    mat = make_material(data["id"], maps, False, coat)
    mesh.data.materials.clear()
    mesh.data.materials.append(mat)
    if triangle_count(mesh) > 22000:
        bpy.context.view_layer.objects.active = mesh
        cap = mesh.modifiers.new("lod0cap", "DECIMATE")
        cap.ratio = 22000 / triangle_count(mesh)
        bpy.ops.object.modifier_apply(modifier=cap.name)
    bones = bones_for(data)
    arm = make_armature(data["id"] + "-rig", bones)
    bind(mesh, arm)
    extras = dress(mesh, arm, data)
    animate(arm)
    render_impostor(cam, mesh, data["id"])
    turns = render_turntable(cam, mesh, data["id"], QA / "turntable")
    # Ship Draco meshes without embedded PNGs; runtime binds KTX2 maps.
    lod0 = triangle_count(mesh)
    export_selected(OUT / f"{data['id']}-lod0.glb", [mesh, arm, *extras], images=False)
    mesh2 = mesh.copy()
    mesh2.data = mesh.data.copy()
    bpy.context.collection.objects.link(mesh2)
    mod = mesh2.modifiers.new("dec", "DECIMATE")
    mod.ratio = 0.45
    bpy.context.view_layer.objects.active = mesh2
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.vertex_group_limit_total(limit=4)
    lod1 = triangle_count(mesh2)
    mesh2.parent = arm
    export_selected(OUT / f"{data['id']}-lod1.glb", [mesh2, arm, *extras], images=False)
    mesh3 = mesh2.copy()
    mesh3.data = mesh2.data.copy()
    bpy.context.collection.objects.link(mesh3)
    mod = mesh3.modifiers.new("dec", "DECIMATE")
    mod.ratio = 0.4
    bpy.context.view_layer.objects.active = mesh3
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.vertex_group_limit_total(limit=4)
    lod2 = triangle_count(mesh3)
    mesh3.parent = arm
    export_selected(OUT / f"{data['id']}-lod2.glb", [mesh3, arm, *extras], images=False)
    bpy.data.objects.remove(mesh2, do_unlink=True)
    bpy.data.objects.remove(mesh3, do_unlink=True)
    return {
        "id": data["id"],
        "plan": data["plan"],
        "lod0": lod0,
        "lod1": lod1,
        "lod2": lod2,
        "anims": CLIPS,
        "bones": [b[0] for b in bones],
        "coat": coat,
        "source": "Aegis Flesh sculpt raised in tessellation, then rigged and textured in Blender 5.2 on zoto",
        "licence": "CC0-1.0",
        "turntable": turns,
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    QA.mkdir(parents=True, exist_ok=True)
    only = None
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1 :]
        if args:
            only = set(args)
    files = sorted(SRC.glob("*.json"))
    report = []
    for path in files:
        if path.name == "index.json":
            continue
        data = json.loads(path.read_text())
        if only and data["id"] not in only:
            continue
        print("BUILD", data["id"], flush=True)
        try:
            report.append(build_one(data))
        except Exception as exc:
            print("FAIL", data["id"], exc, flush=True)
            report.append({"id": data["id"], "error": str(exc)})
    if only and (QA / "build-report.json").exists():
        previous = {row["id"]: row for row in json.loads((QA / "build-report.json").read_text()) if "id" in row}
        for row in report:
            previous[row["id"]] = row
        report = [previous[k] for k in sorted(previous)]
    (OUT / "manifest.json").write_text(json.dumps(report, indent=2))
    (QA / "build-report.json").write_text(json.dumps(report, indent=2))
    print("DONE", len(report), flush=True)


if __name__ == "__main__":
    main()
