"""Builds adorable needle-felted plush Highland Cow & Calf GLBs (+ LOD1/LOD2, 2K PBR wool textures,
armature rig, brushable parting fringe, blink eyelids, happy squints, rosy blush, and 5 keyframed clips)
using Blender 5.2.1 LTS.

Run with:
  /home/andrewv/.local/bin/blender --background --python games/highland-fury/scripts/build_cute_cows.py -- --renders /tmp/cute_cow_renders
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import tempfile
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

REPO_ROOT = Path(__file__).resolve().parents[1]
TEX_DIR = REPO_ROOT / "public" / "assets" / "textures"
MODEL_DIR = REPO_ROOT / "public" / "assets" / "models"


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--renders", type=str, default="/tmp/cute_cow_renders")
    p.add_argument("--skip-renders", action="store_true")
    p.add_argument("--only", choices=["adult", "calf", "all"], default="all")
    return p.parse_args(argv)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


# ---------------------------------------------------------------------------
# 2K Ultra PBR Needle-Felted Wool Texture Generator (vectorized NumPy)
# ---------------------------------------------------------------------------

def _load_image_rgba(path: Path, target_size: int) -> np.ndarray:
    img = bpy.data.images.load(str(path), check_existing=True)
    w, h = img.size
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    arr = arr.reshape((h, w, 4))
    bpy.data.images.remove(img)
    if w == target_size and h == target_size:
        return arr
    if w * 2 == target_size and h * 2 == target_size:
        return np.tile(arr, (2, 2, 1))
    yi = (np.arange(target_size) * h // target_size).astype(np.int32)
    xi = (np.arange(target_size) * w // target_size).astype(np.int32)
    return arr[yi[:, None], xi[None, :], :]


def _periodic_fbm(res: int, freqs: tuple[int, ...], weights: tuple[float, ...], seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    axis = np.linspace(0, 2 * math.pi, res, endpoint=False, dtype=np.float32)
    yy, xx = np.meshgrid(axis, axis, indexing="ij")
    acc = np.zeros((res, res), dtype=np.float32)
    wsum = 0.0
    for f, w in zip(freqs, weights):
        px = float(rng.uniform(0, 2 * math.pi))
        py = float(rng.uniform(0, 2 * math.pi))
        pd = float(rng.uniform(0, 2 * math.pi))
        layer = (
            np.sin(f * xx + px) * np.cos(f * yy + py)
            + 0.55 * np.sin(f * (xx + yy) * 0.7 + pd)
        )
        acc += layer * w
        wsum += w * 1.55
    return (acc / max(wsum, 1e-6)) * 0.5 + 0.5


def build_wool_images(res: int = 2048, seed: int = 1977) -> dict[str, bpy.types.Image]:
    """Builds rich warm Highland needle-felted wool PBR textures (JPEG albedo/roughness + crisp normal)."""
    src_albedo = TEX_DIR / "wool-felt-ginger_albedo.png"
    src_normal = TEX_DIR / "wool-felt-ginger_normal.png"
    src_rough = TEX_DIR / "wool-felt-ginger_roughness.png"

    if src_albedo.exists() and src_normal.exists() and src_rough.exists():
        base_alb = _load_image_rgba(src_albedo, res)
        base_nrm = _load_image_rgba(src_normal, res)
        base_rgh = _load_image_rgba(src_rough, res)
    else:
        base_alb = np.ones((res, res, 4), dtype=np.float32)
        base_alb[..., :3] = np.array([0.58, 0.25, 0.09], dtype=np.float32)
        base_nrm = np.ones((res, res, 4), dtype=np.float32)
        base_nrm[..., :3] = np.array([0.5, 0.5, 1.0], dtype=np.float32)
        base_rgh = np.ones((res, res, 4), dtype=np.float32)
        base_rgh[..., :3] = 0.94

    macro = _periodic_fbm(res, (1, 2, 3, 5), (0.35, 0.30, 0.22, 0.13), seed)
    micro = _periodic_fbm(res, (13, 21, 34), (0.45, 0.35, 0.20), seed + 17)
    warm_lift = 0.88 + 0.24 * macro + 0.10 * (micro - 0.5)

    # Rich, cozy, warm copper-ginger Highland wool (zero washed-out peach!)
    # Source image from Blender is linear-ish sRGB pixels; keep rich saturation & warm amber depth
    body_rgb = np.clip(base_alb[..., :3] * warm_lift[..., None], 0.0, 1.0)
    body_rgb = np.clip(body_rgb * np.array([1.10, 0.94, 0.78], dtype=np.float32), 0.0, 1.0)

    # Warm creamy-butterscotch accent wool for bangs, chest bib, belly fluff, cuffs & tail pom!
    honey = np.array([0.92, 0.66, 0.36], dtype=np.float32)
    accent_rgb = np.clip(body_rgb * 0.56 + honey * 0.48 * (0.92 + 0.16 * macro[..., None]), 0.0, 1.0)

    # Crisp 2K tangent-space normal reinforcement
    gx = np.roll(micro, -1, axis=1) - np.roll(micro, 1, axis=1)
    gy = np.roll(micro, -1, axis=0) - np.roll(micro, 1, axis=0)
    nx = (base_nrm[..., 0] * 2.0 - 1.0) + gx * 0.85
    ny = (base_nrm[..., 1] * 2.0 - 1.0) + gy * 0.85
    nz = np.maximum(0.32, base_nrm[..., 2] * 2.0 - 1.0)
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz)
    nrm_rgb = np.clip(
        np.stack([(nx / nlen) * 0.5 + 0.5, (ny / nlen) * 0.5 + 0.5, (nz / nlen) * 0.5 + 0.5], axis=-1),
        0.0, 1.0,
    )

    # Soft matte wool roughness (0.86 - 0.97)
    rgh_val = np.clip(0.87 + 0.09 * base_rgh[..., 0] + 0.03 * (micro - 0.5), 0.85, 0.98)
    rgh_rgb = np.stack([rgh_val, rgh_val, rgh_val], axis=-1)

    tmp_dir = Path(tempfile.gettempdir()) / f"hf_wool_tex_{res}_{seed}"
    tmp_dir.mkdir(parents=True, exist_ok=True)

    def make_packed_img(name: str, rgb: np.ndarray, colorspace: str, file_format: str = "JPEG", quality: int = 90) -> bpy.types.Image:
        img = bpy.data.images.new(name, width=res, height=res, alpha=False, float_buffer=False)
        rgba = np.ones((res, res, 4), dtype=np.float32)
        rgba[..., :3] = rgb
        img.pixels.foreach_set(rgba.ravel())
        ext = "jpg" if file_format == "JPEG" else "png"
        out_path = tmp_dir / f"{name}.{ext}"
        scene = bpy.context.scene
        prev_fmt = scene.render.image_settings.file_format
        prev_q = scene.render.image_settings.quality
        scene.render.image_settings.file_format = file_format
        if file_format == "JPEG":
            scene.render.image_settings.quality = quality
        img.save_render(str(out_path), scene=scene)
        scene.render.image_settings.file_format = prev_fmt
        scene.render.image_settings.quality = prev_q
        bpy.data.images.remove(img)
        loaded = bpy.data.images.load(str(out_path), check_existing=False)
        loaded.name = name
        loaded.colorspace_settings.name = colorspace
        loaded.pack()
        return loaded

    # Save exact raw non-color / sRGB images cleanly via image.save() so view transform never washes them out!
    def make_direct_img(name: str, rgb: np.ndarray, colorspace: str, file_format: str = "JPEG", quality: int = 90) -> bpy.types.Image:
        img = bpy.data.images.new(name, width=res, height=res, alpha=False, float_buffer=False)
        img.colorspace_settings.name = colorspace
        rgba = np.ones((res, res, 4), dtype=np.float32)
        rgba[..., :3] = rgb
        img.pixels.foreach_set(rgba.ravel())
        ext = "jpg" if file_format == "JPEG" else "png"
        out_path = tmp_dir / f"{name}.{ext}"
        img.filepath_raw = str(out_path)
        img.file_format = file_format
        img.save()
        bpy.data.images.remove(img)
        loaded = bpy.data.images.load(str(out_path), check_existing=False)
        loaded.name = name
        loaded.colorspace_settings.name = colorspace
        loaded.pack()
        return loaded

    return {
        "body_albedo": make_direct_img("Wool_Body_Albedo", body_rgb, "sRGB", "JPEG"),
        "accent_albedo": make_direct_img("Wool_Accent_Albedo", accent_rgb, "sRGB", "JPEG"),
        "normal": make_direct_img("Wool_Felt_Normal", nrm_rgb, "Non-Color", "PNG" if res >= 2048 else "JPEG"),
        "roughness": make_direct_img("Wool_Felt_Roughness", rgh_rgb, "Non-Color", "JPEG"),
    }


def make_wool_material(
    name: str,
    albedo_img: bpy.types.Image,
    normal_img: bpy.types.Image,
    rough_img: bpy.types.Image,
    sheen_tint: tuple[float, float, float] = (1.0, 0.85, 0.62),
    normal_strength: float = 0.68,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.5, 1.5, 1.5)
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

    tex_alb = nt.nodes.new("ShaderNodeTexImage")
    tex_alb.image = albedo_img
    nt.links.new(mp.outputs["Vector"], tex_alb.inputs["Vector"])
    nt.links.new(tex_alb.outputs["Color"], bsdf.inputs["Base Color"])

    tex_nrm = nt.nodes.new("ShaderNodeTexImage")
    tex_nrm.image = normal_img
    nt.links.new(mp.outputs["Vector"], tex_nrm.inputs["Vector"])
    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = normal_strength
    nt.links.new(tex_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    tex_rgh = nt.nodes.new("ShaderNodeTexImage")
    tex_rgh.image = rough_img
    nt.links.new(mp.outputs["Vector"], tex_rgh.inputs["Vector"])
    nt.links.new(tex_rgh.outputs["Color"], bsdf.inputs["Roughness"])

    bsdf.inputs["Metallic"].default_value = 0.0
    # Warm subtle wool sheen — keeps colors rich and saturated, never chalky washed-out!
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.55
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = 0.72
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = (*sheen_tint, 1.0)
    return mat


def make_simple_material(
    name: str,
    color: tuple[float, float, float],
    roughness: float = 0.78,
    metallic: float = 0.0,
    coat: float = 0.0,
    coat_rough: float = 0.05,
    sheen: float = 0.0,
    emission: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
    use_vertex_color: bool = False,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if use_vertex_color:
        vcol = nt.nodes.new("ShaderNodeVertexColor")
        vcol.layer_name = "Col"
        nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)

    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if "Sheen Weight" in bsdf.inputs and sheen > 0:
        bsdf.inputs["Sheen Weight"].default_value = sheen
        bsdf.inputs["Sheen Roughness"].default_value = 0.76
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


# ---------------------------------------------------------------------------
# Procedural Cute Plush Sculpting Helpers
# ---------------------------------------------------------------------------

def assign_box_uv(bm: bmesh.types.BMesh, scale: float = 1.15) -> None:
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if ax >= ay and ax >= az:
                u, v = co.y, co.z
            elif ay >= ax and ay >= az:
                u, v = co.x, co.z
            else:
                u, v = co.x, co.y
            loop[uv_layer].uv = (u * scale + 0.5, v * scale + 0.5)


def soft_displace(bm: bmesh.types.BMesh, amp: float, freq: float, seed: float) -> None:
    if amp <= 0:
        return
    for v in bm.verts:
        p = v.co
        n = (
            math.sin(p.x * freq + seed) * math.cos(p.y * freq * 1.17 + seed * 0.7)
            + 0.55 * math.sin((p.y + p.z) * freq * 1.63 + seed * 1.9)
            + 0.35 * math.cos((p.x - p.z) * freq * 2.11 + seed * 2.7)
        )
        d = p.normalized() if p.length > 1e-5 else Vector((0, 0, 1))
        v.co = p + d * (n * amp * 0.52)


def make_plush_sphere(
    name: str,
    radius: float,
    scale: tuple[float, float, float],
    loc: tuple[float, float, float],
    mat: bpy.types.Material,
    segments: int = 20,
    rings: int = 14,
    rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    fuzz_amp: float = 0.0,
    fuzz_freq: float = 6.5,
    seed: float = 0.0,
    squash_bottom: float = 0.0,
    body_fluff_skirt: bool = False,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    if squash_bottom > 0:
        for v in bm.verts:
            if v.co.z < 0:
                v.co.z *= (1.0 - squash_bottom)
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
        if body_fluff_skirt and v.co.z < 0.05:
            # Subtle soft scalloped lower wool fleece skirt integrated right into the marshmallow barrel!
            ang = math.atan2(v.co.y, v.co.x)
            low_t = max(0.0, min(1.0, (0.05 - v.co.z) / (radius * scale[2] * 0.9)))
            wave = 1.0 + 0.055 * math.sin(ang * 9.0 + seed) * low_t
            v.co.x *= wave
            v.co.y *= wave
            v.co.z -= 0.022 * abs(math.sin(ang * 5.0)) * low_t
    if fuzz_amp > 0:
        soft_displace(bm, fuzz_amp, fuzz_freq, seed)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    assign_box_uv(bm, 1.1)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def make_curved_tube(
    name: str,
    points: list[tuple[float, float, float]],
    radii: list[float],
    mat: bpy.types.Material,
    radial_segs: int = 12,
    samples: int = 18,
    cap_ends: bool = True,
    round_tip: bool = True,
    flatten_yz: tuple[float, float] = (1.0, 1.0),
    vertex_colors: tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float]] | None = None,
) -> bpy.types.Object:
    """Sweeps a smooth Catmull-Rom plush lock / horn / tail / smile tube with rounded dome caps."""
    pts = [Vector(p) for p in points]

    def catmull(t: float) -> Vector:
        n = len(pts) - 1
        u = max(0.0, min(float(n), t * n))
        i = min(n - 1, int(u))
        f = u - i
        p0 = pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[min(n, i + 1)]
        p3 = pts[min(n, i + 2)]
        return 0.5 * (
            (2.0 * p1)
            + (-p0 + p2) * f
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f * f
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * f * f * f
        )

    def interp_r(t: float) -> float:
        n = len(radii) - 1
        u = max(0.0, min(float(n), t * n))
        i = min(n - 1, int(u))
        f = u - i
        return radii[i] * (1.0 - f) + radii[i + 1] * f

    centers = [catmull(i / samples) for i in range(samples + 1)]
    r_vals = [interp_r(i / samples) for i in range(samples + 1)]

    t0 = (centers[1] - centers[0]).normalized()
    up_ref = Vector((0, 0, 1)) if abs(t0.z) < 0.92 else Vector((0, 1, 0))
    n_vec = t0.cross(up_ref).normalized()
    b_vec = t0.cross(n_vec).normalized()

    bm = bmesh.new()
    rings_verts: list[list[bmesh.types.BMVert]] = []
    ring_ts: list[float] = []

    for i, c in enumerate(centers):
        t = i / samples
        if i == 0:
            tang = (centers[1] - centers[0]).normalized()
        elif i == samples:
            tang = (centers[-1] - centers[-2]).normalized()
        else:
            tang = (centers[i + 1] - centers[i - 1]).normalized()
        if i > 0:
            axis = (centers[i] - centers[i - 1]).normalized()
            rot_q = tang.rotation_difference(axis).inverted()
            n_vec = rot_q @ n_vec
            n_vec = n_vec - tang * n_vec.dot(tang)
            if n_vec.length < 1e-5:
                n_vec = tang.cross(Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((0, 1, 0)))
            n_vec.normalize()
            b_vec = tang.cross(n_vec).normalized()

        r = r_vals[i]
        ring: list[bmesh.types.BMVert] = []
        for j in range(radial_segs):
            ang = (j / radial_segs) * 2.0 * math.pi
            ca, sa = math.cos(ang), math.sin(ang)
            vpos = c + n_vec * (ca * r * flatten_yz[0]) + b_vec * (sa * r * flatten_yz[1])
            ring.append(bm.verts.new(vpos))
        rings_verts.append(ring)
        ring_ts.append(t)

    # Extra silky rounded dome cap rings on the tip (eliminates any pointy pinch!)
    if cap_ends and round_tip:
        t_end = (centers[-1] - centers[-2]).normalized()
        r_end = r_vals[-1]
        for step_idx, (ext_f, rad_f) in enumerate([(0.38, 0.84), (0.68, 0.56), (0.86, 0.24)]):
            c_cap = centers[-1] + t_end * (r_end * ext_f)
            r_cap = r_end * rad_f
            ring = []
            for j in range(radial_segs):
                ang = (j / radial_segs) * 2.0 * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                ring.append(bm.verts.new(c_cap + n_vec * (ca * r_cap * flatten_yz[0]) + b_vec * (sa * r_cap * flatten_yz[1])))
            rings_verts.append(ring)
            ring_ts.append(1.0)

    for i in range(len(rings_verts) - 1):
        r0 = rings_verts[i]
        r1 = rings_verts[i + 1]
        for j in range(radial_segs):
            jn = (j + 1) % radial_segs
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))

    if cap_ends:
        t_start = (centers[0] - centers[1]).normalized()
        root_center = bm.verts.new(centers[0] + t_start * (r_vals[0] * 0.35))
        for j in range(radial_segs):
            jn = (j + 1) % radial_segs
            bm.faces.new((rings_verts[0][jn], rings_verts[0][j], root_center))
        t_end = (centers[-1] - centers[-2]).normalized()
        tip_ext = r_vals[-1] * (0.94 if round_tip else 0.22)
        tip_center = bm.verts.new(centers[-1] + t_end * tip_ext)
        for j in range(radial_segs):
            jn = (j + 1) % radial_segs
            bm.faces.new((rings_verts[-1][j], rings_verts[-1][jn], tip_center))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    assign_box_uv(bm, 1.4)

    if vertex_colors is not None:
        c_base, c_mid, c_tip = vertex_colors
        col_layer = bm.loops.layers.color.new("Col")
        vert_t: dict[int, float] = {}
        for i, ring in enumerate(rings_verts):
            for v in ring:
                vert_t[id(v)] = ring_ts[i]
        for face in bm.faces:
            for loop in face.loops:
                t = vert_t.get(id(loop.vert), 1.0 if loop.vert.co.z > centers[len(centers) // 2].z else 0.0)
                if t < 0.52:
                    u = t / 0.52
                    rgb = tuple(c_base[k] * (1.0 - u) + c_mid[k] * u for k in range(3))
                else:
                    u = (t - 0.52) / 0.48
                    u = u * u * (3 - 2 * u)
                    rgb = tuple(c_mid[k] * (1.0 - u) + c_tip[k] * u for k in range(3))
                loop[col_layer] = (rgb[0], rgb[1], rgb[2], 1.0)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def join_objects(objs: list[bpy.types.Object], name: str) -> bpy.types.Object:
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    out = bpy.context.view_layer.objects.active
    out.name = name
    out.data.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    out.data.validate(clean_customdata=False)
    return out


# ---------------------------------------------------------------------------
# Cute Plush Highland Cow & Calf Builder (Jellycat / Studio Ghibli warmth!)
# ---------------------------------------------------------------------------

def build_cute_cow(variant: str, textures: dict[str, bpy.types.Image]) -> tuple[bpy.types.Object, list[bpy.types.Object]]:
    """Builds 'adult' or 'calf' plush Highland cow.
    Faces Blender -X (Three.js rotates +PI/2 around Y -> +Z forward). Hooves grounded at Z = 0.0.
    """
    is_calf = variant == "calf"

    if is_calf:
        body_z = 0.54
        body_len = 0.72
        body_w = 0.66
        body_h = 0.58
        head_pos = Vector((-0.36, 0.0, 0.78))
        head_r = 0.35
        leg_x_front = -0.19
        leg_x_back = 0.20
        leg_y = 0.175
        leg_top_z = 0.42
        leg_r = 0.102
        ear_scale = 1.18
        eye_scale = 1.24
        muzzle_offset = Vector((-0.285, 0.0, -0.105))
        muzzle_scale = (0.48, 0.68, 0.47)
        fringe_scale = 1.04
    else:
        body_z = 0.64
        body_len = 0.96
        body_w = 0.80
        body_h = 0.68
        head_pos = Vector((-0.49, 0.0, 0.88))
        head_r = 0.335
        leg_x_front = -0.28
        leg_x_back = 0.28
        leg_y = 0.195
        leg_top_z = 0.48
        leg_r = 0.114
        ear_scale = 1.0
        eye_scale = 1.04
        muzzle_offset = Vector((-0.295, 0.0, -0.105))
        muzzle_scale = (0.50, 0.66, 0.46)
        fringe_scale = 1.0

    # Materials (matched strictly to src/render/optional-assets.ts)
    mat_wool_body = make_wool_material(
        "Cow_Wool_Body", textures["body_albedo"], textures["normal"], textures["roughness"],
        normal_strength=0.72,
    )
    mat_wool_accent = make_wool_material(
        "Cow_Wool_Accent", textures["accent_albedo"], textures["normal"], textures["roughness"],
        sheen_tint=(1.0, 0.90, 0.72),
        normal_strength=0.74,
    )
    # Soft warm peach-pink nose/muzzle (NEVER chalky white!)
    mat_muzzle = make_simple_material("Cow_Muzzle_Pink", (0.82, 0.46, 0.38), roughness=0.80, sheen=0.28)
    mat_nostril = make_simple_material("Cow_Nostril_Dark", (0.20, 0.08, 0.07), roughness=0.45, coat=0.25, coat_rough=0.26)
    mat_ear_inner = make_simple_material("Cow_Ear_Inner", (0.86, 0.48, 0.44), roughness=0.88, sheen=0.32)
    # Big soulful warm espresso-black button/plush eyes (NO white googly sclera ring!)
    mat_eye_dark = make_simple_material("Cow_Eye_Dark", (0.025, 0.015, 0.010), roughness=0.04, coat=1.0, coat_rough=0.02)
    mat_eye_iris = make_simple_material("Cow_Eye_Iris", (0.30, 0.14, 0.05), roughness=0.05, coat=1.0, coat_rough=0.02)
    mat_catchlight = make_simple_material(
        "Cow_Eye_Catchlight", (1.0, 0.99, 0.96), roughness=0.05,
        emission=(1.0, 0.99, 0.96), emission_strength=1.5,
    )
    mat_squint = make_simple_material("Cow_Squint_Dark", (0.12, 0.06, 0.04), roughness=0.65)
    # Soft warm coral-rose cheek blush
    mat_blush = make_simple_material("Cow_Blush_Pink", (0.88, 0.32, 0.32), roughness=0.92, sheen=0.35)
    mat_horn = make_simple_material("Cow_Horn_Cream", (0.94, 0.86, 0.70), roughness=0.62, use_vertex_color=True)
    mat_hoof = make_simple_material("Cow_Hoof_Cocoa", (0.17, 0.12, 0.09), roughness=0.72)

    # ------------------------------------------------------------------
    # 1. BODY (One cohesive marshmallow-plush Highland barrel with subtle scalloped fleece!)
    # ------------------------------------------------------------------
    body_parts: list[bpy.types.Object] = []
    # Main rounded plush torso with gentle lower scalloped fleece skirt integrated smoothly!
    body_parts.append(make_plush_sphere(
        "Body_Core", 0.50,
        (body_len * 1.04, body_w * 0.98, body_h * 1.02),
        (0.02, 0.0, body_z),
        mat_wool_body, segments=32, rings=22,
        fuzz_amp=0.011, fuzz_freq=7.2, seed=1.3, squash_bottom=0.18,
        body_fluff_skirt=True,
    ))
    # Subtle soft upper shoulder blend (smooth slope into neck, NOT lumpy caterpillar bumps!)
    body_parts.append(make_plush_sphere(
        "Body_Shoulder", 0.34,
        (0.84, 0.94, 0.78),
        (-body_len * 0.24, 0.0, body_z + body_h * 0.16),
        mat_wool_body, segments=20, rings=14, fuzz_amp=0.010, fuzz_freq=8.0, seed=2.1,
    ))
    # Cozy warm honey-cream chest bib / neck ruff framing the adorable face!
    body_parts.append(make_plush_sphere(
        "Body_Chest_Ruff", 0.27,
        (0.68, 0.94, 0.82),
        (-body_len * 0.42, 0.0, body_z + 0.02),
        mat_wool_accent, segments=20, rings=14, fuzz_amp=0.014, fuzz_freq=9.5, seed=4.2,
    ))
    # Fluffy soft belly puff tucked smoothly underneath
    body_parts.append(make_plush_sphere(
        "Body_Belly", 0.34,
        (1.06, 0.88, 0.54),
        (0.02, 0.0, body_z - body_h * 0.26),
        mat_wool_accent, segments=18, rings=12, fuzz_amp=0.010, fuzz_freq=8.5, seed=5.0,
    ))
    # Smooth chunky neck bridge
    neck_mid = (head_pos + Vector((-body_len * 0.30, 0.0, body_z + 0.06))) * 0.5
    body_parts.append(make_plush_sphere(
        "Body_Neck", 0.25,
        (0.88, 0.94, 0.88),
        tuple(neck_mid),
        mat_wool_body, segments=18, rings=12, fuzz_amp=0.008, fuzz_freq=8.5, seed=7.7,
    ))

    # ------------------------------------------------------------------
    # 2. LEGS (4 chunky stubby plush legs + fluffy ankle cuffs + rounded cocoa hooves at Z = 0)
    # ------------------------------------------------------------------
    leg_objs: dict[str, bpy.types.Object] = {}
    leg_defs = [
        ("Leg_FL", leg_x_front, -leg_y),
        ("Leg_FR", leg_x_front, leg_y),
        ("Leg_BL", leg_x_back, -leg_y),
        ("Leg_BR", leg_x_back, leg_y),
    ]
    for lname, lx, ly in leg_defs:
        lparts: list[bpy.types.Object] = []
        hoof_h = 0.105 if not is_calf else 0.09
        # Soft rounded shoulder/hip puff at top of leg so leg blends seamlessly into the plush barrel!
        lparts.append(make_plush_sphere(
            f"{lname}_ShoulderBlend", leg_r * 1.24,
            (1.12, 1.04, 0.96),
            (lx, ly * 0.92, leg_top_z + 0.03),
            mat_wool_body, segments=14, rings=10, fuzz_amp=0.006, fuzz_freq=10.0, seed=lx * 11 + ly * 5,
        ))
        lparts.append(make_curved_tube(
            f"{lname}_Shaft",
            [(lx, ly, leg_top_z + 0.06), (lx, ly, hoof_h + 0.05)],
            [leg_r * 1.14, leg_r * 1.00],
            mat_wool_body, radial_segs=14, samples=6, cap_ends=True, round_tip=True,
        ))
        lparts.append(make_plush_sphere(
            f"{lname}_Cuff", leg_r * 1.15,
            (1.04, 1.04, 0.66),
            (lx, ly, hoof_h + 0.075),
            mat_wool_accent, segments=14, rings=10, fuzz_amp=0.007, fuzz_freq=12.0, seed=lx * 7 + ly * 3,
        ))
        for toe_s in (-1, 1):
            lparts.append(make_plush_sphere(
                f"{lname}_Hoof_{toe_s}", leg_r * 0.54,
                (1.18, 0.85, 0.82),
                (lx - 0.015, ly + toe_s * leg_r * 0.40, hoof_h * 0.48),
                mat_hoof, segments=12, rings=8, squash_bottom=0.38,
            ))
        leg_obj = join_objects(lparts, lname)
        min_z = min((leg_obj.matrix_world @ v.co).z for v in leg_obj.data.vertices)
        for v in leg_obj.data.vertices:
            v.co.z -= min_z
        leg_objs[lname] = leg_obj

    # ------------------------------------------------------------------
    # 3. TAIL (Sweet little curved tail with fluffy plush pom-pom tuft!)
    # ------------------------------------------------------------------
    tail_root = Vector((body_len * 0.45, 0.0, body_z + 0.08))
    tail_parts = [
        make_curved_tube(
            "Tail_Stem",
            [
                tuple(tail_root),
                (tail_root.x + 0.13, 0.0, tail_root.z - 0.04),
                (tail_root.x + 0.19, 0.0, tail_root.z - 0.17),
            ],
            [0.052, 0.046, 0.042],
            mat_wool_body, radial_segs=10, samples=8,
        ),
        make_plush_sphere(
            "Tail_Pom", 0.105 if not is_calf else 0.095,
            (1.10, 1.0, 1.18),
            (tail_root.x + 0.21, 0.0, tail_root.z - 0.24),
            mat_wool_accent, segments=14, rings=10, fuzz_amp=0.010, fuzz_freq=14.0, seed=21.5,
        ),
    ]
    tail_obj = join_objects(tail_parts, "Cow_Tail_Mesh")

    # ------------------------------------------------------------------
    # 4. HEAD (Big lovable rounded head, soft cheeks, warm pink nose, smile, bright soulful dark eyes, blunt cream horns!)
    # ------------------------------------------------------------------
    head_parts: list[bpy.types.Object] = []
    head_parts.append(make_plush_sphere(
        "Head_Cranium", head_r,
        (0.96, 1.06, 0.94),
        tuple(head_pos),
        mat_wool_body, segments=28, rings=18, fuzz_amp=0.006, fuzz_freq=9.0, seed=1.9,
    ))
    # Softly blended plush cheeks framing the lower face
    for side in (-1, 1):
        head_parts.append(make_plush_sphere(
            f"Head_Cheek_{side}", head_r * 0.48,
            (0.84, 0.88, 0.78),
            (head_pos.x - head_r * 0.24, side * head_r * 0.54, head_pos.z - head_r * 0.24),
            mat_wool_body, segments=14, rings=10, fuzz_amp=0.005, fuzz_freq=11.0, seed=2.5 + side,
        ))
    # Flatter, wider, cozier Highland forehead crown mop (never a tall poodle dome!)
    head_parts.append(make_plush_sphere(
        "Head_Crown_Puff", head_r * 0.66,
        (1.06, 1.24, 0.52),
        (head_pos.x - 0.02, 0.0, head_pos.z + head_r * 0.62),
        mat_wool_accent, segments=20, rings=14, fuzz_amp=0.012, fuzz_freq=11.0, seed=6.3,
    ))

    # Shorter, softer, rounded peach-pink button muzzle!
    muz_pos = head_pos + muzzle_offset
    head_parts.append(make_plush_sphere(
        "Head_Muzzle", head_r * 0.72,
        muzzle_scale,
        tuple(muz_pos),
        mat_muzzle, segments=22, rings=16,
    ))
    # Two cute delicate tilted oval nostrils
    for side in (-1, 1):
        head_parts.append(make_plush_sphere(
            f"Head_Nostril_{side}", 0.025 if not is_calf else 0.023,
            (0.48, 0.85, 1.15),
            (muz_pos.x - head_r * 0.34, side * head_r * 0.175, muz_pos.z + 0.024),
            mat_nostril, segments=10, rings=8,
            rot=(side * -0.34, 0.0, 0.0),
        ))
    # Sweet gentle little smile curve!
    sm_x = muz_pos.x - head_r * 0.348
    sm_z = muz_pos.z - head_r * 0.11
    head_parts.append(make_curved_tube(
        "Head_Smile",
        [
            (sm_x + 0.016, -0.056, sm_z + 0.015),
            (sm_x - 0.006, -0.026, sm_z - 0.008),
            (sm_x - 0.010, 0.0, sm_z - 0.014),
            (sm_x - 0.006, 0.026, sm_z - 0.008),
            (sm_x + 0.016, 0.056, sm_z + 0.015),
        ],
        [0.0065, 0.008, 0.0085, 0.008, 0.0065],
        mat_nostril, radial_segs=8, samples=12, round_tip=True,
    ))

    # Shorter, softer, wider-set BLUNT pale-cream-to-warm-honey curved Highland horns!
    for side in (-1, 1):
        hx = head_pos.x + 0.04
        hy = side * head_r * 0.68
        hz = head_pos.z + head_r * 0.56
        if is_calf:
            pts = [
                (hx, hy, hz),
                (hx - 0.01, hy + side * 0.068, hz + 0.042),
                (hx - 0.02, hy + side * 0.105, hz + 0.102),
            ]
            rads = [0.046, 0.038, 0.024]
        else:
            pts = [
                (hx, hy, hz),
                (hx - 0.01, hy + side * 0.125, hz + 0.02),
                (hx - 0.03, hy + side * 0.235, hz + 0.095),
                (hx - 0.04, hy + side * 0.285, hz + 0.215),
            ]
            rads = [0.058, 0.050, 0.038, 0.024]
        head_parts.append(make_curved_tube(
            f"Head_Horn_{side}", pts, rads, mat_horn,
            radial_segs=14, samples=14, cap_ends=True, round_tip=True,
            vertex_colors=(
                (0.95, 0.88, 0.72),  # warm cream ivory base
                (0.84, 0.69, 0.50),  # honey biscuit mid
                (0.58, 0.42, 0.28),  # gentle warm caramel-taupe blunt tip
            ),
        ))

    # BIG BRIGHT FRIENDLY DARK BUTTON EYES (NO white googly ring! Warm chestnut iris + crisp dual catchlights!)
    eye_r = 0.066 * eye_scale
    eye_x = head_pos.x - head_r * 0.84
    eye_y_mag = head_r * 0.44
    eye_z = head_pos.z + head_r * 0.055
    for side in (-1, 1):
        ey = side * eye_y_mag
        # Main glossy espresso-black rounded eye
        head_parts.append(make_plush_sphere(
            f"Head_Eye_Dark_{side}", eye_r,
            (0.60, 1.0, 1.06),
            (eye_x, ey, eye_z),
            mat_eye_dark, segments=18, rings=14,
            rot=(0.0, 0.0, side * -0.18),
        ))
        # Subtle warm amber-chestnut lower iris crescent gleaming gently inside the dark eye
        head_parts.append(make_plush_sphere(
            f"Head_Eye_Iris_{side}", eye_r * 0.64,
            (0.45, 0.96, 0.68),
            (eye_x - eye_r * 0.24, ey, eye_z - eye_r * 0.24),
            mat_eye_iris, segments=14, rings=10,
            rot=(0.0, 0.0, side * -0.18),
        ))
        # Crisp bright upper-left catchlight sparkle (clearly visible on BOTH eyes!)
        head_parts.append(make_plush_sphere(
            f"Head_Eye_GlintMain_{side}", eye_r * 0.30,
            (0.38, 1.0, 1.0),
            (eye_x - eye_r * 0.54, ey - 0.017, eye_z + eye_r * 0.32),
            mat_catchlight, segments=10, rings=8,
        ))
        # Tiny lower-right secondary catchlight sparkle
        head_parts.append(make_plush_sphere(
            f"Head_Eye_GlintSub_{side}", eye_r * 0.14,
            (0.38, 1.0, 1.0),
            (eye_x - eye_r * 0.55, ey + 0.018, eye_z - eye_r * 0.24),
            mat_catchlight, segments=8, rings=6,
        ))

    head_mesh = join_objects(head_parts, "Cow_Head_Mesh")

    # ------------------------------------------------------------------
    # 5. SEPARATE ANIMATABLE EARS (Cow_Ear_L / Cow_Ear_R) — floppy plush teardrops with pink inner ear!
    # ------------------------------------------------------------------
    ear_objs: dict[str, bpy.types.Object] = {}
    for label, side in (("L", -1), ("R", 1)):
        epivot = Vector((head_pos.x + 0.04, side * head_r * 0.92, head_pos.z + head_r * 0.16))
        outer = make_plush_sphere(
            f"Ear_Outer_{label}", 0.125 * ear_scale,
            (0.58, 1.36, 0.52),
            (epivot.x, epivot.y + side * 0.125 * ear_scale, epivot.z - 0.025),
            mat_wool_body, segments=14, rings=10,
            rot=(side * 0.32, 0.0, side * 0.14),
            fuzz_amp=0.005, fuzz_freq=14.0, seed=15.0 + side,
        )
        inner = make_plush_sphere(
            f"Ear_Inner_{label}", 0.086 * ear_scale,
            (0.28, 1.16, 0.32),
            (epivot.x - 0.040, epivot.y + side * 0.126 * ear_scale, epivot.z - 0.032),
            mat_ear_inner, segments=10, rings=8,
            rot=(side * 0.32, 0.0, side * 0.14),
        )
        tuft = make_plush_sphere(
            f"Ear_Tuft_{label}", 0.058 * ear_scale,
            (0.82, 1.18, 0.68),
            (epivot.x - 0.014, epivot.y + side * 0.068 * ear_scale, epivot.z + 0.018),
            mat_wool_accent, segments=10, rings=8,
        )
        eobj = join_objects([outer, inner, tuft], f"Cow_Ear_{label}")
        cursor_saved = bpy.context.scene.cursor.location.copy()
        bpy.context.scene.cursor.location = epivot
        bpy.ops.object.select_all(action="DESELECT")
        eobj.select_set(True)
        bpy.context.view_layer.objects.active = eobj
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
        bpy.context.scene.cursor.location = cursor_saved
        ear_objs[label] = eobj

    # ------------------------------------------------------------------
    # 6. SEPARATE COZY EYELIDS (tucked UP at open neutral so eyes SPARKLE!), HAPPY SQUINT ARCS, & FLUSH ROSY BLUSH!
    # ------------------------------------------------------------------
    eyelid_objs: dict[str, bpy.types.Object] = {}
    squint_objs: dict[str, bpy.types.Object] = {}
    blush_objs: dict[str, bpy.types.Object] = {}
    for label, side in (("L", -1), ("R", 1)):
        ey = side * eye_y_mag
        # Upper lid hemisphere — hidden at open neutral (scale.z = 0.01), scales down smoothly to blink/squint!
        lid_bm = bmesh.new()
        bmesh.ops.create_uvsphere(lid_bm, u_segments=14, v_segments=10, radius=eye_r * 1.10)
        for v in lid_bm.verts:
            v.co.x *= 0.72
            v.co.y *= 1.06
            # Shift pivot to top of eye so scaling Z pulls the eyelid cleanly downward across the eye!
            v.co.z = (v.co.z - eye_r * 1.10) * 1.06
        bmesh.ops.recalc_face_normals(lid_bm, faces=lid_bm.faces)
        assign_box_uv(lid_bm, 2.0)
        lid_mesh = bpy.data.meshes.new(f"Cow_Eyelid_{label}")
        lid_bm.to_mesh(lid_mesh)
        lid_bm.free()
        for p in lid_mesh.polygons:
            p.use_smooth = True
        lid = bpy.data.objects.new(f"Cow_Eyelid_{label}", lid_mesh)
        # Pivot sits at the very TOP edge of the eye! Exported at full scale (1,1,1) so zero degenerate tris;
        # Three.js hides/scales cleanly at runtime for open friendly eyes, idle blinks & happy squints!
        lid.location = (eye_x - 0.008, ey, eye_z + eye_r * 1.12)
        lid.rotation_euler = (0.0, 0.0, side * -0.18)
        lid.scale = (1.0, 1.0, 1.0)
        lid.data.materials.append(mat_wool_body)
        bpy.context.scene.collection.objects.link(lid)
        eyelid_objs[label] = lid

        # Adorable curved happy squint arc `⌒` sitting cleanly in front of the closed eyelid (toggled visible on happy!)
        sq = make_curved_tube(
            f"Cow_Squint_{label}",
            [
                (eye_x - eye_r * 0.78, ey - eye_r * 0.66, eye_z - eye_r * 0.04),
                (eye_x - eye_r * 0.89, ey, eye_z + eye_r * 0.34),
                (eye_x - eye_r * 0.78, ey + eye_r * 0.66, eye_z - eye_r * 0.04),
            ],
            [0.010, 0.013, 0.010],
            mat_squint, radial_segs=8, samples=10, round_tip=True,
        )
        sq.scale = (1.0, 1.0, 1.0)
        squint_objs[label] = sq

        # Soft rosy blush oval tucked FLUSH on the plump cheek below the outer eye!
        bl = make_plush_sphere(
            f"Cow_Blush_{label}", 0.046 * eye_scale,
            (0.18, 1.12, 0.64),
            (eye_x + 0.046, ey + side * 0.088, eye_z - eye_r * 1.56),
            mat_blush, segments=12, rings=8,
            rot=(side * 0.10, 0.0, side * -0.68),
        )
        blush_objs[label] = bl

    # ------------------------------------------------------------------
    # 7. BRUSHABLE SOFT CURTAIN BANGS (`Cow_Fringe_Brushable` -> `Cow_Fringe_Left` & `Cow_Fringe_Right`)
    # Lush iconic Highland forehead mop draping gracefully FORWARD over the brow, parting over sparkling eyes!
    # ------------------------------------------------------------------
    fringe_pivot_world = Vector((head_pos.x - head_r * 0.56, 0.0, head_pos.z + head_r * 0.72))
    fringe_root = bpy.data.objects.new("Cow_Fringe_Brushable", None)
    fringe_root.location = fringe_pivot_world
    bpy.context.scene.collection.objects.link(fringe_root)

    left_locks: list[bpy.types.Object] = []
    right_locks: list[bpy.types.Object] = []
    for side in (-1, 1):
        # Swept forward outside the cranium so every plush wool lock catches warm sunlight & frames the eyes!
        specs = [
            # (y_off, fwd_x_off, drop_z, rad_top, rad_mid, sweep_y)
            (0.018, -0.088, -0.138, 0.048, 0.046, 0.056),
            (0.068, -0.072, -0.172, 0.056, 0.052, 0.072),
            (0.125, -0.040, -0.205, 0.056, 0.050, 0.078),
            (0.184, 0.012, -0.225, 0.052, 0.046, 0.070),
            (0.240, 0.072, -0.210, 0.048, 0.042, 0.056),
        ]
        for idx, (yo, fxo, dz, rt, rm, swy) in enumerate(specs):
            lock_pts = [
                (fringe_pivot_world.x + fxo + 0.14, side * yo * 0.68, fringe_pivot_world.z + 0.05),
                (fringe_pivot_world.x + fxo - 0.06 * fringe_scale, side * (yo + swy * 0.42), fringe_pivot_world.z + dz * 0.42 * fringe_scale),
                (fringe_pivot_world.x + fxo - 0.10 * fringe_scale, side * (yo + swy), fringe_pivot_world.z + dz * fringe_scale),
            ]
            lock = make_curved_tube(
                f"FringeLock_{side}_{idx}",
                lock_pts,
                [rt * fringe_scale, rm * fringe_scale, rm * 0.36 * fringe_scale],
                mat_wool_accent if idx % 2 == 0 else mat_wool_body,
                radial_segs=10, samples=12, cap_ends=True, round_tip=True,
                flatten_yz=(1.14, 0.86),
            )
            (left_locks if side < 0 else right_locks).append(lock)

    fringe_left = join_objects(left_locks, "Cow_Fringe_Left")
    fringe_right = join_objects(right_locks, "Cow_Fringe_Right")
    cursor_saved = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = fringe_pivot_world
    for fo in (fringe_left, fringe_right):
        bpy.ops.object.select_all(action="DESELECT")
        fo.select_set(True)
        bpy.context.view_layer.objects.active = fo
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
        fo.parent = fringe_root
        fo.matrix_parent_inverse = fringe_root.matrix_world.inverted()
    bpy.context.scene.cursor.location = cursor_saved

    body_mesh = join_objects(body_parts, "Cow_Body_Mesh")

    # ------------------------------------------------------------------
    # 8. ARMATURE RIG + 5 CHARMING ANIMATION CLIPS
    # ------------------------------------------------------------------
    arm_data = bpy.data.armatures.new("HighlandCow_Armature")
    arm_obj = bpy.data.objects.new("HighlandCow_Armature", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones
    b_root = eb.new("Root")
    b_root.head = (0, 0, 0)
    b_root.tail = (0, 0, 0.25)

    b_body = eb.new("Body")
    b_body.head = (0, 0, body_z - 0.1)
    b_body.tail = (-0.25, 0, body_z + 0.05)
    b_body.parent = b_root

    b_head = eb.new("Head")
    b_head.head = (head_pos.x + 0.16, 0, head_pos.z - 0.06)
    b_head.tail = (head_pos.x - 0.18, 0, head_pos.z + 0.12)
    b_head.parent = b_body

    b_tail = eb.new("Tail")
    b_tail.head = tail_root
    b_tail.tail = tail_root + Vector((0.18, 0, -0.18))
    b_tail.parent = b_body

    for label, side in (("L", -1), ("R", 1)):
        be = eb.new(f"Ear_{label}")
        ep = Vector((head_pos.x + 0.04, side * head_r * 0.92, head_pos.z + head_r * 0.16))
        be.head = ep
        be.tail = ep + Vector((0, side * 0.18, -0.04))
        be.parent = b_head

    for lname, lx, ly in leg_defs:
        bl = eb.new(lname)
        bl.head = (lx, ly, leg_top_z)
        bl.tail = (lx, ly, 0.0)
        bl.parent = b_body

    bpy.ops.object.mode_set(mode="OBJECT")

    def parent_to_bone(obj: bpy.types.Object, bone_name: str) -> None:
        mw = obj.matrix_world.copy()
        obj.parent = arm_obj
        obj.parent_type = "BONE"
        obj.parent_bone = bone_name
        pb = arm_obj.data.bones[bone_name]
        bone_mat = arm_obj.matrix_world @ pb.matrix_local @ Matrix.Translation((0, pb.length, 0))
        obj.matrix_parent_inverse = bone_mat.inverted()
        obj.matrix_world = mw

    parent_to_bone(body_mesh, "Body")
    parent_to_bone(head_mesh, "Head")
    parent_to_bone(tail_obj, "Tail")
    for label in ("L", "R"):
        parent_to_bone(ear_objs[label], f"Ear_{label}")
        parent_to_bone(eyelid_objs[label], "Head")
        parent_to_bone(squint_objs[label], "Head")
        parent_to_bone(blush_objs[label], "Head")
    parent_to_bone(fringe_root, "Head")
    for lname, _, _ in leg_defs:
        parent_to_bone(leg_objs[lname], lname)

    arm_obj.animation_data_create()
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    def set_key(frame: int, bone_name: str, loc=None, rot=None) -> None:
        pb = arm_obj.pose.bones[bone_name]
        if loc is not None:
            pb.location = loc
            pb.keyframe_insert(data_path="location", frame=frame)
        if rot is not None:
            pb.rotation_euler = rot
            pb.keyframe_insert(data_path="rotation_euler", frame=frame)

    def build_clip(name: str, end_frame: int, fn) -> None:
        act = bpy.data.actions.new(name)
        arm_obj.animation_data.action = act
        fn()
        for pb in arm_obj.pose.bones:
            pb.location = (0, 0, 0)
            pb.rotation_euler = (0, 0, 0)
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, act)
        strip.action_frame_end = end_frame
        track.mute = False
        arm_obj.animation_data.action = None

    def anim_idle() -> None:
        for f, p in [(1, 0.0), (16, 0.25), (31, 0.5), (46, 0.75), (61, 1.0)]:
            a = p * 2.0 * math.pi
            set_key(f, "Body", loc=(0, 0, math.sin(a) * 0.014), rot=(math.sin(a) * 0.018, 0, 0))
            set_key(f, "Head", rot=(math.sin(a) * 0.04, math.cos(a) * 0.025, math.sin(a * 0.5) * 0.03))
            set_key(f, "Tail", rot=(0, 0, math.sin(a * 2.0) * 0.14))
            flick_l = 0.20 if f == 46 else 0.02 * math.sin(a)
            flick_r = -0.16 if f == 16 else -0.02 * math.sin(a)
            set_key(f, "Ear_L", rot=(0, 0, flick_l))
            set_key(f, "Ear_R", rot=(0, 0, flick_r))

    def anim_walk() -> None:
        for f, p in [(1, 0.0), (7, 0.25), (13, 0.5), (19, 0.75), (25, 1.0)]:
            a = p * 2.0 * math.pi
            swing = math.sin(a) * 0.34
            set_key(f, "Body", loc=(0, 0, abs(math.sin(a)) * 0.028), rot=(math.sin(a) * 0.045, 0, 0))
            set_key(f, "Head", rot=(math.sin(a * 2) * 0.045, 0, math.cos(a) * 0.035))
            set_key(f, "Leg_FL", rot=(swing, 0, 0))
            set_key(f, "Leg_BR", rot=(swing, 0, 0))
            set_key(f, "Leg_FR", rot=(-swing, 0, 0))
            set_key(f, "Leg_BL", rot=(-swing, 0, 0))
            set_key(f, "Tail", rot=(0, 0, math.sin(a * 2.0) * 0.24))
            set_key(f, "Ear_L", rot=(math.sin(a) * 0.08, 0, 0))
            set_key(f, "Ear_R", rot=(-math.sin(a) * 0.08, 0, 0))

    def anim_charge() -> None:
        for f, p in [(1, 0.0), (5, 0.25), (9, 0.5), (13, 0.75), (17, 1.0)]:
            a = p * 2.0 * math.pi
            swing = math.sin(a) * 0.48
            set_key(f, "Body", loc=(0, 0, abs(math.sin(a)) * 0.042), rot=(math.sin(a) * 0.06, 0.06, 0))
            set_key(f, "Head", rot=(0.0, 0.18 + math.sin(a * 2) * 0.05, 0.0))
            set_key(f, "Leg_FL", rot=(swing, 0, 0))
            set_key(f, "Leg_BR", rot=(swing, 0, 0))
            set_key(f, "Leg_FR", rot=(-swing, 0, 0))
            set_key(f, "Leg_BL", rot=(-swing, 0, 0))
            set_key(f, "Tail", rot=(0, 0.16, math.sin(a * 2) * 0.30))

    def anim_brush() -> None:
        for f, p in [(1, 0.0), (7, 0.25), (13, 0.5), (19, 0.75), (25, 1.0)]:
            a = p * 2.0 * math.pi
            set_key(f, "Body", loc=(0, 0, abs(math.sin(a * 2)) * 0.038), rot=(math.sin(a) * 0.07, 0, math.sin(a * 2) * 0.04))
            set_key(f, "Head", rot=(math.sin(a * 2) * 0.09, -0.08, math.sin(a) * 0.10))
            set_key(f, "Ear_L", rot=(0.16 * math.sin(a * 2), 0, 0.22 * math.sin(a)))
            set_key(f, "Ear_R", rot=(0.16 * math.sin(a * 2), 0, -0.22 * math.sin(a)))
            set_key(f, "Tail", rot=(0, 0, math.sin(a * 3.0) * 0.44))

    def anim_flap() -> None:
        for f, p in [(1, 0.0), (7, 0.3), (13, 0.65), (19, 1.0)]:
            a = p * 2.0 * math.pi
            set_key(f, "Body", loc=(0, 0, max(0.0, math.sin(a)) * 0.09))
            set_key(f, "Ear_L", rot=(0, 0, 0.32 * math.sin(a)))
            set_key(f, "Ear_R", rot=(0, 0, -0.32 * math.sin(a)))
            set_key(f, "Tail", rot=(0, 0, 0.35 * math.sin(a * 2)))

    build_clip("Cow_Idle_Loop", 61, anim_idle)
    build_clip("Cow_Walk_Cycle", 25, anim_walk)
    build_clip("Cow_Charge_Run", 17, anim_charge)
    build_clip("Cow_Brush_Happy", 25, anim_brush)
    build_clip("Cow_Flap_Joy", 19, anim_flap)

    bpy.context.scene.frame_set(1)
    mesh_objs = [
        body_mesh, head_mesh, tail_obj,
        *leg_objs.values(), *ear_objs.values(),
        *eyelid_objs.values(), *squint_objs.values(), *blush_objs.values(),
        fringe_left, fringe_right,
    ]
    for o in mesh_objs:
        o.data.validate(clean_customdata=False)
    return arm_obj, mesh_objs


def count_tris(mesh_objs: list[bpy.types.Object]) -> int:
    total = 0
    for o in mesh_objs:
        o.data.calc_loop_triangles()
        total += len(o.data.loop_triangles)
    return total


def export_glb(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_attributes=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_image_format="AUTO",
        export_def_bones=False,
    )


def decimate_for_lod(mesh_objs: list[bpy.types.Object], ratio: float) -> None:
    keep_full = ("Eye", "Glint", "Squint", "Blush", "Nostril", "Smile", "Eyelid")
    for o in mesh_objs:
        if any(k in o.name for k in keep_full):
            continue
        o.data.calc_loop_triangles()
        if len(o.data.loop_triangles) < 120:
            continue
        mod = o.modifiers.new("LOD_Decimate", "DECIMATE")
        mod.ratio = ratio
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=mod.name)
        o.data.validate(clean_customdata=False)


def render_preview_views(out_dir: Path, prefix: str, coat_tint: tuple[float, float, float] | None = None) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 768
    scene.render.resolution_y = 640
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.72, 0.80, 0.86, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.85

    bpy.ops.object.light_add(type="SUN", location=(-4.0, -3.2, 5.5))
    key = bpy.context.object
    key.data.energy = 2.8
    key.data.color = (1.0, 0.94, 0.84)
    key.rotation_euler = (0.72, -0.35, -0.78)

    bpy.ops.object.light_add(type="AREA", location=(-2.2, 3.0, 2.2))
    fill = bpy.context.object
    fill.data.energy = 55.0
    fill.data.size = 3.5
    fill.data.color = (0.85, 0.92, 1.0)
    fill.rotation_euler = (1.1, 0.0, 2.5)

    bpy.ops.object.light_add(type="AREA", location=(3.0, -1.0, 2.8))
    rim = bpy.context.object
    rim.data.energy = 85.0
    rim.data.size = 2.6
    rim.data.color = (1.0, 0.88, 0.68)
    rim.rotation_euler = (0.95, 0.0, -1.8)

    if coat_tint is not None:
        for mat_name in ("Cow_Wool_Body", "Cow_Wool_Accent"):
            mat = bpy.data.materials.get(mat_name)
            if not mat:
                continue
            nt = mat.node_tree
            bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
            base_link = bsdf.inputs["Base Color"].links[0]
            src_sock = base_link.from_socket
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs[7].default_value = (*coat_tint, 1.0)
            nt.links.new(src_sock, mix.inputs[6])
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])

    bpy.ops.object.camera_add()
    cam = bpy.context.object
    scene.camera = cam

    def look_at(loc: tuple[float, float, float], target: tuple[float, float, float], lens: float = 55.0) -> None:
        cam.location = loc
        cam.data.lens = lens
        d = Vector(target) - cam.location
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

    for label in ("L", "R"):
        lid = bpy.data.objects.get(f"Cow_Eyelid_{label}")
        sq = bpy.data.objects.get(f"Cow_Squint_{label}")
        if lid:
            lid.hide_render = True
        if sq:
            sq.hide_render = True
    bpy.context.view_layer.update()
    for vname, loc, tgt, lens in [
        ("front", (-2.45, 0.0, 0.90), (-0.35, 0.0, 0.78), 62.0),
        ("3q", (-2.25, -1.65, 1.10), (-0.12, 0.0, 0.70), 50.0),
        ("side", (-0.08, -2.95, 0.82), (-0.06, 0.0, 0.65), 50.0),
        ("back", (2.45, -0.8, 1.02), (0.0, 0.0, 0.68), 52.0),
    ]:
        look_at(loc, tgt, lens)
        scene.render.filepath = str(out_dir / f"{prefix}_{vname}.png")
        bpy.ops.render.render(write_still=True)

    # Happy-squint + brushed-fringe-parted close-up!
    fl = bpy.data.objects.get("Cow_Fringe_Left")
    fr = bpy.data.objects.get("Cow_Fringe_Right")
    if fl and fr:
        fl.location.y -= 0.08
        fl.location.z += 0.03
        fr.location.y += 0.08
        fr.location.z += 0.03
    for label in ("L", "R"):
        lid = bpy.data.objects.get(f"Cow_Eyelid_{label}")
        sq = bpy.data.objects.get(f"Cow_Squint_{label}")
        if lid:
            lid.hide_render = False
            lid.scale = (1.0, 1.0, 1.0)
        if sq:
            sq.hide_render = False
            sq.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()
    look_at((-2.15, -0.55, 0.96), (-0.42, 0.0, 0.82), 68.0)
    scene.render.filepath = str(out_dir / f"{prefix}_happy_squint.png")
    bpy.ops.render.render(write_still=True)

    for obj in (key, fill, rim, cam):
        bpy.data.objects.remove(obj, do_unlink=True)


def build_variant(variant: str, args: argparse.Namespace, stats: dict) -> None:
    clear_scene()
    base_name = "highland-cow" if variant == "adult" else "highland-calf"
    seed = 1977 if variant == "adult" else 2026

    # LOD0: 2K Ultra PBR textures
    tex_2k = build_wool_images(res=2048, seed=seed)
    _, mesh_objs = build_cute_cow(variant, tex_2k)
    lod0_path = MODEL_DIR / f"{base_name}.glb"
    lod0_tris = count_tris(mesh_objs)
    export_glb(lod0_path)

    if not args.skip_renders:
        rdir = Path(args.renders)
        render_preview_views(rdir, base_name)
        if variant == "adult":
            render_preview_views(rdir, "barnacle", coat_tint=(0.30, 0.21, 0.16))

    # LOD1: crisp 1K PBR textures + ~38% decimation
    clear_scene()
    tex_1k = build_wool_images(res=1024, seed=seed)
    _, mesh_objs = build_cute_cow(variant, tex_1k)
    decimate_for_lod(mesh_objs, 0.36)
    lod1_path = MODEL_DIR / f"{base_name}-lod1.glb"
    lod1_tris = count_tris(mesh_objs)
    export_glb(lod1_path)

    # LOD2: compact 512 PBR textures + ~18% decimation
    clear_scene()
    tex_512 = build_wool_images(res=512, seed=seed)
    _, mesh_objs = build_cute_cow(variant, tex_512)
    decimate_for_lod(mesh_objs, 0.18)
    lod2_path = MODEL_DIR / f"{base_name}-lod2.glb"
    lod2_tris = count_tris(mesh_objs)
    export_glb(lod2_path)

    stats[base_name] = {
        "lod0_tris": lod0_tris,
        "lod1_tris": lod1_tris,
        "lod2_tris": lod2_tris,
        "lod0_mb": round(lod0_path.stat().st_size / (1024 * 1024), 2),
        "lod1_mb": round(lod1_path.stat().st_size / (1024 * 1024), 2),
        "lod2_mb": round(lod2_path.stat().st_size / (1024 * 1024), 2),
    }
    print(f"BUILT {base_name}: {json.dumps(stats[base_name])}")


def main() -> None:
    args = parse_args()
    stats: dict = {}
    if args.only in ("adult", "all"):
        build_variant("adult", args, stats)
    if args.only in ("calf", "all"):
        build_variant("calf", args, stats)
    print("ALL_DONE:" + json.dumps(stats))


if __name__ == "__main__":
    main()
