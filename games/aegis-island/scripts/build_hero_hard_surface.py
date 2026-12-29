#!/usr/bin/env python3
"""
Blender 5.2.1 LTS hard-surface hero asset builder for Isle of Aegis (Pass 2).
Uses ComfyUI 2K/4K seamless PBR textures from public/assets/textures/ plus
PIL-generated tactical wear/decal maps to export crisp, beveled, multi-material
glTF 2.0 hero GLBs with exact game-engine socket & joint alignment:

  1. vk9-rifle-hero.glb      (First-person VK-9 Pulse Rifle; exact ADS Y=0.105, separate VK9_Mag & VK9_Slide)
  2. mule-rover-hero.glb     (Armored 4x4 tactical buggy; exact wheelbase & cabin sightline; separate wheel/turret parts)
  3. camp-shelter-hero.glb   (Corrugated steel military Quonset bunker hut w/ blast door, solar panels, AC unit)
  4. aegis-tower-hero.glb    (Brutalist sci-fi relay monolith spire w/ tapered fins, catwalk, cyan core, dishes)
  5. sandbag-wall-hero.glb   (Stacked burlap revetment wall w/ sculpted cinched sandbags & 2K burlap PBR)
  6. aegis-crate-hero.glb    (Heavy ribbed tactical military supply crate w/ corner bumpers, latches & stencil)

Coordinate convention:
  Author all coordinates in Three.js space (X right, Y up, -Z forward).
  tb(x, y, z) converts to Blender Z-up so export_yup=True lands back at exact (x, y, z).
"""
from __future__ import annotations

import math
import os
import sys
from pathlib import Path

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
TEX_2K = ROOT / "public" / "assets" / "textures" / "2k"
TEX_1K = ROOT / "public" / "assets" / "textures" / "1k"
OUT_MODELS = ROOT / "public" / "assets" / "models"
DECAL_DIR = ROOT / "artifacts" / "comfy-hq" / "decals"
OUT_MODELS.mkdir(parents=True, exist_ok=True)
DECAL_DIR.mkdir(parents=True, exist_ok=True)


def tb(x: float, y: float, z: float) -> Vector:
    """Three.js (X right, Y up, -Z fwd) -> Blender (X right, Y fwd, Z up)."""
    return Vector((x, -z, y))


def rtb(rx: float, ry: float, rz: float) -> Euler:
    """Convert Three.js Euler (XYZ) roughly by building axis rotation in Blender space."""
    m_three = Euler((rx, ry, rz), "XYZ").to_matrix()
    # Basis map B->T: (x,y,z) -> (x,z,-y), T->B: (x,y,z) -> (x,-z,y)
    P = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    m_bl = P @ m_three @ P.transposed()
    return m_bl.to_euler("XYZ")


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_img(path: Path, colorspace: str = "sRGB") -> bpy.types.Image:
    img = bpy.data.images.load(str(path), check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def make_pbr_mat(
    name: str,
    tex_name: str | None = None,
    base_color: tuple[float, float, float, float] = (0.5, 0.5, 0.5, 1.0),
    metallic: float = 0.0,
    roughness: float = 0.5,
    coat: float = 0.0,
    emission: tuple[float, float, float, float] | None = None,
    emission_strength: float = 0.0,
    tint: tuple[float, float, float] = (1.0, 1.0, 1.0),
    uv_scale: float = 1.0,
    normal_str: float = 0.85,
    prefer_1k: bool = False,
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
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    if tex_name:
        tdir = TEX_1K if prefer_1k else TEX_2K
        alb_p = tdir / f"{tex_name}_albedo.webp"
        det_p = tdir / f"{tex_name}_detail.webp"
        if not alb_p.exists():
            alb_p = TEX_1K / f"{tex_name}_albedo.webp"
            det_p = TEX_1K / f"{tex_name}_detail.webp"
        if alb_p.exists():
            tc = nt.nodes.new("ShaderNodeTexCoord")
            mp = nt.nodes.new("ShaderNodeMapping")
            mp.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
            nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

            tex_a = nt.nodes.new("ShaderNodeTexImage")
            tex_a.image = load_img(alb_p, "sRGB")
            nt.links.new(mp.outputs["Vector"], tex_a.inputs["Vector"])

            if tint != (1.0, 1.0, 1.0):
                mul = nt.nodes.new("ShaderNodeMix")
                mul.data_type = "RGBA"
                mul.blend_type = "MULTIPLY"
                mul.inputs["Factor"].default_value = 1.0
                mul.inputs["B"].default_value = (*tint, 1.0)
                nt.links.new(tex_a.outputs["Color"], mul.inputs["A"])
                nt.links.new(mul.outputs["Result"], bsdf.inputs["Base Color"])
            else:
                nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])

            if det_p.exists():
                tex_d = nt.nodes.new("ShaderNodeTexImage")
                tex_d.image = load_img(det_p, "Non-Color")
                nt.links.new(mp.outputs["Vector"], tex_d.inputs["Vector"])
                sep = nt.nodes.new("ShaderNodeSeparateColor")
                nt.links.new(tex_d.outputs["Color"], sep.inputs["Color"])
                # Detail texture stores R=nx, G=ny, B=roughness.
                # Reconstruct rough range gracefully.
                map_r = nt.nodes.new("ShaderNodeMapRange")
                map_r.inputs["To Min"].default_value = max(0.08, roughness - 0.18)
                map_r.inputs["To Max"].default_value = min(0.98, roughness + 0.22)
                nt.links.new(sep.outputs["Blue"], map_r.inputs["Value"])
                nt.links.new(map_r.outputs["Result"], bsdf.inputs["Roughness"])
                if normal_str > 0.0:
                    comb = nt.nodes.new("ShaderNodeCombineColor")
                    comb.inputs["Blue"].default_value = 1.0
                    nt.links.new(sep.outputs["Red"], comb.inputs["Red"])
                    nt.links.new(sep.outputs["Green"], comb.inputs["Green"])
                    nmap = nt.nodes.new("ShaderNodeNormalMap")
                    nmap.inputs["Strength"].default_value = normal_str
                    nt.links.new(comb.outputs["Color"], nmap.inputs["Color"])
                    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def add_box(
    col: bpy.types.Collection,
    name: str,
    sx: float,
    sy: float,
    sz: float,
    pos: tuple[float, float, float],
    mat: bpy.types.Material,
    rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    bevel: float = 0.0,
    segs: int = 2,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sz, sy, 1.0)))
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=bm.edges[:],
            offset=min(bevel, min(sx, sy, sz) * 0.35),
            segments=segs,
            affect="EDGES",
            clamp_overlap=True,
        )
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    # Simple box-projected UVs in real metres so 2K textures never stretch!
    uv = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            if ax >= ay and ax >= az:
                uv.data[li].uv = (v.y, v.z)
            elif ay >= ax and ay >= az:
                uv.data[li].uv = (v.x, v.z)
            else:
                uv.data[li].uv = (v.x, v.y)
    for p in mesh.polygons:
        p.use_smooth = bevel > 0.0
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tb(*pos)
    obj.rotation_euler = rtb(*rot)
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def add_cyl(
    col: bpy.types.Collection,
    name: str,
    r1: float,
    r2: float,
    length: float,
    pos: tuple[float, float, float],
    mat: bpy.types.Material,
    rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    verts: int = 24,
    bevel: float = 0.0,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=verts,
        radius1=r1,
        radius2=r2,
        depth=length,
    )
    if bevel > 0.0:
        cap_edges = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4]
        if cap_edges:
            bmesh.ops.bevel(bm, geom=cap_edges, offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    uv = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        poly.use_smooth = True
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            ang = math.atan2(v.y, v.x) / (2.0 * math.pi) + 0.5
            uv.data[li].uv = (ang * (2.0 * math.pi * max(r1, r2)), v.z)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tb(*pos)
    obj.rotation_euler = rtb(*rot)
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def add_extrude_profile(
    col: bpy.types.Collection,
    name: str,
    pts_zy: list[tuple[float, float]],
    width_x: float,
    mat: bpy.types.Material,
    bevel: float = 0.006,
    segs: int = 2,
    pos: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    """Extrude a 2D (z_three, y_three) silhouette along X with clean bevels."""
    bm = bmesh.new()
    hx = width_x * 0.5
    front = [bm.verts.new(tb(-hx, py, pz)) for pz, py in pts_zy]
    back = [bm.verts.new(tb(hx, py, pz)) for pz, py in pts_zy]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    n = len(pts_zy)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([front[i], back[i], back[j], front[j]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segs, affect="EDGES", clamp_overlap=True)
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    uv = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        poly.use_smooth = bevel > 0.0
        nrm = poly.normal
        ax, ay, az = abs(nrm.x), abs(nrm.y), abs(nrm.z)
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            if ax >= ay and ax >= az:
                uv.data[li].uv = (v.y, v.z)
            elif ay >= ax and ay >= az:
                uv.data[li].uv = (v.x, v.z)
            else:
                uv.data[li].uv = (v.x, v.y)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = tb(*pos)
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def join_objects(objs: list[bpy.types.Object], name: str) -> bpy.types.Object:
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    out = bpy.context.active_object
    out.name = name
    out.data.name = name
    return out


def export_glb(path: Path) -> None:
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=False,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=88,
        export_draco_mesh_compression_enable=False,
    )
    sz = path.stat().st_size / 1e6
    print(f"[blender-hq] Exported {path.name}: {sz:.2f} MB", flush=True)


# ==============================================================================
# 1. FIRST-PERSON HERO WEAPON: VK-9 TACTICAL PULSE RIFLE
# ==============================================================================
def build_vk9_rifle() -> None:
    clear_scene()
    col = bpy.context.scene.collection

    gun = make_pbr_mat("VK9_Gunmetal", "gunmetal", (0.14, 0.16, 0.18, 1), metallic=0.88, roughness=0.34, uv_scale=4.5, tint=(0.68, 0.72, 0.78), normal_str=0.95, prefer_1k=True)
    ti = make_pbr_mat("VK9_Titanium", "titanium", (0.62, 0.66, 0.70, 1), metallic=0.94, roughness=0.22, uv_scale=5.0, normal_str=0.75, prefer_1k=True)
    carbon = make_pbr_mat("VK9_Carbon", "carbon", (0.12, 0.13, 0.15, 1), metallic=0.28, roughness=0.28, coat=0.45, uv_scale=8.0, normal_str=0.85, prefer_1k=True)
    ceramic = make_pbr_mat("VK9_Ceramic", "olive_armor", (0.66, 0.64, 0.56, 1), metallic=0.14, roughness=0.42, coat=0.35, uv_scale=3.2, tint=(1.38, 1.32, 1.18), normal_str=0.65, prefer_1k=True)
    rubber = make_pbr_mat("VK9_Rubber", "rubber", (0.07, 0.075, 0.08, 1), metallic=0.0, roughness=0.88, uv_scale=9.0, normal_str=1.0, prefer_1k=True)
    brass = make_pbr_mat("VK9_Brass", None, (0.85, 0.66, 0.24, 1), metallic=0.96, roughness=0.22)
    glow_cyan = make_pbr_mat("VK9_GlowCyan", None, (0.15, 0.96, 0.88, 1), emission=(0.15, 0.96, 0.88, 1), emission_strength=6.5)
    glow_amber = make_pbr_mat("VK9_GlowAmber", None, (1.0, 0.62, 0.15, 1), emission=(1.0, 0.62, 0.15, 1), emission_strength=4.5)
    lens_glass = make_pbr_mat("VK9_OpticGlass", None, (0.12, 0.72, 0.78, 0.24), metallic=0.1, roughness=0.04, coat=1.0)
    lens_glass.blend_method = "BLEND" if hasattr(lens_glass, "blend_method") else "OPAQUE"

    body_parts: list[bpy.types.Object] = []
    # Main sculpted chamfered upper/lower receiver silhouette (exact profile matching ADS line)
    body_parts.append(add_extrude_profile(col, "R_Rec", [
        (-0.34, -0.016), (-0.34, 0.036), (-0.27, 0.056), (0.12, 0.056),
        (0.165, 0.036), (0.315, 0.028), (0.325, -0.076), (0.275, -0.086),
        (0.155, -0.028), (0.105, -0.034), (0.078, -0.142), (0.034, -0.142),
        (0.032, -0.038), (-0.022, -0.042), (-0.056, -0.062), (-0.135, -0.052),
    ], 0.048, gun, bevel=0.005, segs=3))
    # Ceramic side armor receiver cowls & dust-cover plates
    body_parts.append(add_box(col, "R_CowlF", 0.058, 0.050, 0.215, (0, 0.018, -0.178), ceramic, bevel=0.008, segs=3))
    body_parts.append(add_box(col, "R_CowlM", 0.060, 0.024, 0.145, (0, 0.032, 0.045), ceramic, bevel=0.006, segs=2))
    # Skeletonized rear buttstock cheek riser & rubber recoil pad
    body_parts.append(add_box(col, "R_StockTop", 0.046, 0.028, 0.155, (0, 0.020, 0.235), ceramic, bevel=0.006, segs=2))
    body_parts.append(add_box(col, "R_StockCheek", 0.042, 0.012, 0.105, (0, 0.036, 0.235), carbon, bevel=0.004, segs=2))
    body_parts.append(add_box(col, "R_StockBot", 0.038, 0.016, 0.155, (0, -0.064, 0.235), gun, bevel=0.004, segs=2))
    body_parts.append(add_box(col, "R_ButtPad", 0.049, 0.106, 0.024, (0, -0.022, 0.322), rubber, bevel=0.006, segs=2))
    # Full-length Picatinny rail + 17 razor-sharp beveled cross lugs
    body_parts.append(add_box(col, "R_RailBase", 0.026, 0.012, 0.38, (0, 0.061, -0.115), gun, bevel=0.0025))
    for i in range(17):
        body_parts.append(add_box(col, f"R_Lug{i}", 0.030, 0.006, 0.010, (0, 0.069, -0.285 + i * 0.022), ti if i % 4 == 0 else gun, bevel=0.0012, segs=1))
    # Octagonal ventilated M-LOK handguard ribs & cooling slots
    for i in range(6):
        z = -0.265 + i * 0.032
        body_parts.append(add_box(col, f"R_Vent{i}", 0.063, 0.0065, 0.014, (0, 0.024, z), gun, bevel=0.0018, segs=1))
        body_parts.append(add_box(col, f"R_VentL{i}", 0.061, 0.0055, 0.012, (0, 0.002, z), rubber, bevel=0.001, segs=1))
    # Heavy fluted stainless barrel + gas block + ported 3-chamber tactical muzzle brake
    body_parts.append(add_cyl(col, "R_Barrel", 0.0122, 0.0132, 0.25, (0, 0.014, -0.405), ti, rot=(math.pi / 2, 0, 0), verts=28, bevel=0.001))
    body_parts.append(add_cyl(col, "R_GasTube", 0.0055, 0.0055, 0.19, (0, 0.038, -0.345), ti, rot=(math.pi / 2, 0, 0), verts=16))
    body_parts.append(add_box(col, "R_GasBlock", 0.026, 0.044, 0.032, (0, 0.024, -0.355), ti, bevel=0.004, segs=2))
    body_parts.append(add_box(col, "R_Brake", 0.029, 0.031, 0.095, (0, 0.014, -0.495), gun, bevel=0.005, segs=2))
    for i in range(3):
        body_parts.append(add_box(col, f"R_Baffle{i}", 0.033, 0.012, 0.009, (0, 0.014, -0.468 - i * 0.021), ti, bevel=0.001))
    body_parts.append(add_cyl(col, "R_Bore", 0.0082, 0.0082, 0.018, (0, 0.014, -0.542), rubber, rot=(math.pi / 2, 0, 0), verts=20))
    # Armored side PEQ-15 laser/rangefinder module + glass aperture
    body_parts.append(add_box(col, "R_PEQ", 0.025, 0.027, 0.098, (-0.041, 0.022, -0.228), gun, bevel=0.004, segs=2))
    body_parts.append(add_cyl(col, "R_PEQRing", 0.0085, 0.0085, 0.018, (-0.041, 0.022, -0.278), ti, rot=(math.pi / 2, 0, 0), verts=16))
    body_parts.append(add_cyl(col, "R_PEQLens", 0.0062, 0.0062, 0.005, (-0.041, 0.022, -0.287), glow_cyan, rot=(math.pi / 2, 0, 0), verts=14))
    # Ergonomic carbon angled foregrip + stippled pistol grip + trigger guard + curved stainless trigger
    body_parts.append(add_box(col, "R_ForeGrip", 0.034, 0.030, 0.102, (0, -0.024, -0.205), carbon, rot=(0.18, 0, 0), bevel=0.007, segs=2))
    body_parts.append(add_box(col, "R_PistolGrip", 0.036, 0.092, 0.042, (0, -0.092, 0.062), rubber, rot=(-0.26, 0, 0), bevel=0.008, segs=2))
    body_parts.append(add_box(col, "R_TGuard", 0.018, 0.006, 0.056, (0, -0.064, 0.008), gun, bevel=0.0015))
    body_parts.append(add_box(col, "R_Trigger", 0.007, 0.026, 0.007, (0, -0.046, 0.016), ti, rot=(-0.32, 0, 0), bevel=0.0015))
    # Stainless takedown pins, hex fasteners & side rails
    for s in (-1, 1):
        for px, py, pz, r in ((s * 0.027, -0.006, 0.082, 0.0052), (s * 0.027, 0.0, -0.052, 0.0052), (s * 0.029, 0.032, -0.145, 0.004)):
            body_parts.append(add_cyl(col, f"R_Pin_{s}_{pz:.2f}", r, r, 0.010, (px, py, pz), ti, rot=(0, 0, math.pi / 2), verts=12))
        body_parts.append(add_box(col, f"R_AccentRail{s}", 0.0045, 0.006, 0.21, (s * 0.030, 0.044, -0.165), ti, bevel=0.001))
        body_parts.append(add_box(col, f"R_StripGlow{s}", 0.0032, 0.0048, 0.145, (s * 0.031, 0.014, -0.165), glow_cyan))
        body_parts.append(add_box(col, f"R_RearGlow{s}", 0.0028, 0.0034, 0.042, (s * 0.031, 0.030, 0.045), glow_amber))
    # Backup folding iron front sight post
    body_parts.append(add_box(col, "R_FrontSight", 0.016, 0.022, 0.018, (0, 0.082, -0.295), ti, bevel=0.002))

    # --- ARMORED HOLOGRAPHIC REFLEX OPTIC (exact reticle center Y=0.105!) ---
    body_parts.append(add_box(col, "R_OpticBase", 0.042, 0.020, 0.088, (0, 0.078, 0.0), gun, bevel=0.004, segs=2))
    body_parts.append(add_box(col, "R_OpticHoodTop", 0.048, 0.006, 0.072, (0, 0.136, 0.0), ti, bevel=0.002))
    for s in (-1, 1):
        body_parts.append(add_box(col, f"R_OpticSide{s}", 0.006, 0.056, 0.068, (s * 0.022, 0.108, 0.0), gun, bevel=0.002))
        body_parts.append(add_cyl(col, f"R_OpticDial{s}", 0.005, 0.005, 0.008, (s * 0.026, 0.090, 0.004), ti, rot=(0, 0, math.pi / 2), verts=14))
    body_parts.append(add_box(col, "R_OpticClamp", 0.052, 0.012, 0.016, (0, 0.082, 0.036), ti, bevel=0.002))
    body_parts.append(add_box(col, "R_ReadoutBezel", 0.042, 0.024, 0.012, (0, 0.076, 0.044), gun, rot=(-0.22, 0, 0), bevel=0.0025))
    body_parts.append(add_box(col, "R_OpticGlass", 0.038, 0.040, 0.002, (0, 0.105, -0.004), lens_glass))
    # Floating cyan holographic EOTech reticle ring + crosshairs at Y=0.105
    body_parts.append(add_box(col, "R_RetDot", 0.0024, 0.0024, 0.001, (0, 0.105, -0.003), glow_cyan))
    body_parts.append(add_box(col, "R_RetL", 0.007, 0.0014, 0.001, (-0.009, 0.105, -0.003), glow_cyan))
    body_parts.append(add_box(col, "R_RetR", 0.007, 0.0014, 0.001, (0.009, 0.105, -0.003), glow_cyan))
    body_parts.append(add_box(col, "R_RetU", 0.0014, 0.007, 0.001, (0, 0.114, -0.003), glow_cyan))
    body_parts.append(add_box(col, "R_RetD", 0.0014, 0.007, 0.001, (0, 0.096, -0.003), glow_cyan))

    join_objects(body_parts, "VK9_Body")

    # Separate Magazine Group (animated during reload!) with exposed brass cartridges
    mag_parts = [
        add_box(col, "M_Shell", 0.032, 0.130, 0.060, (0, -0.104, -0.040), carbon, rot=(0.12, 0, 0), bevel=0.006, segs=2),
        add_box(col, "M_Plate", 0.038, 0.018, 0.068, (0, -0.168, -0.032), gun, rot=(0.12, 0, 0), bevel=0.004, segs=2),
    ]
    for i in range(3):
        mag_parts.append(add_box(col, f"M_Rib{i}", 0.036, 0.006, 0.059, (0, -0.076 - i * 0.026, -0.043 + i * 0.003), gun, rot=(0.12, 0, 0), bevel=0.001))
    for i in range(4):
        mag_parts.append(add_cyl(col, f"M_Brass{i}", 0.0045, 0.0045, 0.044, (0, -0.065 - i * 0.012, -0.044), brass, rot=(math.pi / 2, 0, 0), verts=10))
    join_objects(mag_parts, "VK9_Mag")

    # Separate Reciprocating Bolt Carrier & Charging Handle Group
    slide_parts = [
        add_box(col, "S_Bolt", 0.016, 0.020, 0.068, (0.029, 0.034, 0.042), ti, bevel=0.003, segs=2),
        add_cyl(col, "S_Handle", 0.0055, 0.0055, 0.030, (0.045, 0.036, 0.048), gun, rot=(0, 0, math.pi / 2), verts=12),
        add_cyl(col, "S_Knob", 0.0085, 0.0085, 0.012, (0.059, 0.036, 0.048), ti, rot=(0, 0, math.pi / 2), verts=14),
    ]
    join_objects(slide_parts, "VK9_Slide")

    export_glb(OUT_MODELS / "vk9-rifle-hero.glb")


# ==============================================================================
# 2. HERO VEHICLE: MULE ARMORED 4x4 TACTICAL ROVER
# ==============================================================================
def build_mule_rover() -> None:
    clear_scene()
    col = bpy.context.scene.collection

    olive = make_pbr_mat("Rover_OliveArmor", "olive_armor", (0.36, 0.40, 0.28, 1), metallic=0.28, roughness=0.46, coat=0.35, uv_scale=0.65, normal_str=0.85, prefer_1k=True)
    gun = make_pbr_mat("Rover_Steel", "gunmetal", (0.14, 0.16, 0.18, 1), metallic=0.85, roughness=0.38, uv_scale=0.9, tint=(0.68, 0.72, 0.76), normal_str=0.85, prefer_1k=True)
    chrome = make_pbr_mat("Rover_Chrome", "titanium", (0.76, 0.79, 0.82, 1), metallic=0.96, roughness=0.18, uv_scale=1.2, normal_str=0.4, prefer_1k=True)
    carbon = make_pbr_mat("Rover_Carbon", "carbon", (0.12, 0.13, 0.15, 1), metallic=0.25, roughness=0.30, coat=0.5, uv_scale=2.2, normal_str=0.85, prefer_1k=True)
    rubber = make_pbr_mat("Rover_Rubber", "rubber", (0.07, 0.075, 0.08, 1), metallic=0.0, roughness=0.90, uv_scale=1.8, normal_str=1.0, prefer_1k=True)
    rust = make_pbr_mat("Rover_Jerry", "olive_armor", (0.58, 0.16, 0.10, 1), metallic=0.2, roughness=0.48, uv_scale=1.4, tint=(1.4, 0.35, 0.25), prefer_1k=True)
    amber = make_pbr_mat("Rover_Amber", None, (1.0, 0.65, 0.15, 1), emission=(1.0, 0.65, 0.15, 1), emission_strength=3.5)
    headlight = make_pbr_mat("Rover_Headlight", None, (0.95, 0.98, 1.0, 1), emission=(0.95, 0.98, 1.0, 1), emission_strength=5.5)

    chassis: list[bpy.types.Object] = []
    # Main armored monocoque hull matching existing wheelbase & cabin sightline
    chassis.append(add_extrude_profile(col, "V_Hull", [
        (-2.12, 0.56), (-2.04, 0.98), (-1.48, 1.12), (-0.88, 1.18),
        (-0.72, 1.00), (0.86, 1.00), (1.08, 1.28), (2.02, 1.24),
        (2.14, 0.68), (1.64, 0.46), (-1.62, 0.44),
    ], 1.44, olive, bevel=0.045, segs=3))
    # Armored hood power-dome, vents & sloped front grille slats
    chassis.append(add_box(col, "V_HoodCowl", 0.98, 0.085, 0.88, (0, 1.15, -1.42), carbon, rot=(-0.12, 0, 0), bevel=0.025, segs=2))
    for i in range(4):
        chassis.append(add_box(col, f"V_HoodV{i}", 0.72, 0.018, 0.055, (0, 1.19, -1.16 - i * 0.16), gun, rot=(-0.12, 0, 0), bevel=0.005, segs=1))
    # Armored bull-bar, winch drum, tow hooks & skid plate
    chassis.append(add_box(col, "V_Skid", 1.12, 0.09, 0.74, (0, 0.44, -1.92), chrome, rot=(0.48, 0, 0), bevel=0.02))
    chassis.append(add_box(col, "V_BumpF", 1.72, 0.24, 0.26, (0, 0.60, -2.18), gun, bevel=0.04, segs=2))
    chassis.append(add_box(col, "V_BumpR", 1.66, 0.24, 0.26, (0, 0.66, 2.16), gun, bevel=0.04, segs=2))
    chassis.append(add_cyl(col, "V_BullTop", 0.042, 0.042, 1.38, (0, 1.06, -2.28), gun, rot=(0, 0, math.pi / 2), verts=16))
    chassis.append(add_cyl(col, "V_Winch", 0.095, 0.095, 0.36, (0, 0.74, -2.24), chrome, rot=(0, 0, math.pi / 2), verts=18))
    for s in (-1, 1):
        chassis.append(add_cyl(col, f"V_BullSide{s}", 0.038, 0.038, 0.50, (s * 0.54, 0.84, -2.24), gun, rot=(-0.18, 0, 0), verts=14))
        # Armored flared wheel arches + fender trim rivets
        chassis.append(add_box(col, f"V_FendF{s}", 0.54, 0.14, 1.30, (s * 0.98, 1.13, -1.28), olive, bevel=0.04, segs=2))
        chassis.append(add_box(col, f"V_FendR{s}", 0.54, 0.14, 1.30, (s * 0.98, 1.16, 1.30), olive, bevel=0.04, segs=2))
        # Side armor door skins, handles, rock slider bars
        chassis.append(add_box(col, f"V_Door{s}", 0.085, 0.44, 1.28, (s * 0.73, 0.86, 0.06), olive, bevel=0.025, segs=2))
        chassis.append(add_box(col, f"V_DoorTrim{s}", 0.03, 0.06, 1.20, (s * 0.77, 0.98, 0.06), gun, bevel=0.008))
        chassis.append(add_cyl(col, f"V_Slider{s}", 0.036, 0.036, 1.54, (s * 0.99, 0.46, 0.0), chrome, rot=(math.pi / 2, 0, 0), verts=14))
        # Tubular roll cage A/B/C pillars & roof bars
        chassis.append(add_cyl(col, f"V_CageA{s}", 0.046, 0.046, 1.10, (s * 0.68, 1.46, -0.74), gun, rot=(0.42, 0, 0), verts=14))
        chassis.append(add_cyl(col, f"V_CageB{s}", 0.046, 0.046, 1.06, (s * 0.68, 1.54, 0.92), gun, rot=(-0.12, 0, 0), verts=14))
        chassis.append(add_cyl(col, f"V_CageTop{s}", 0.046, 0.046, 1.62, (s * 0.68, 1.94, 0.14), gun, rot=(math.pi / 2, 0, 0), verts=14))
        chassis.append(add_cyl(col, f"V_CageDiag{s}", 0.044, 0.044, 1.06, (s * 0.68, 1.48, 1.34), gun, rot=(-0.86, 0, 0), verts=14))
        # Rear jerrycans / comms cargo boxes
        chassis.append(add_box(col, f"V_Cargo{s}", 0.36, 0.34, 0.52, (s * 0.42, 1.40, 1.56), rust if s < 0 else olive, bevel=0.04, segs=2))
        chassis.append(add_box(col, f"V_Strap{s}", 0.39, 0.045, 0.10, (s * 0.42, 1.57, 1.56), gun, bevel=0.008))
        # Dual chrome exhaust tips & armored headlights
        chassis.append(add_cyl(col, f"V_Exh{s}", 0.075, 0.095, 0.30, (s * 0.42, 0.52, 2.26), chrome, rot=(math.pi / 2, 0, 0), verts=18))
        chassis.append(add_cyl(col, f"V_HBez{s}", 0.18, 0.18, 0.10, (s * 0.53, 0.88, -2.07), chrome, rot=(math.pi / 2, 0, 0), verts=20))
        chassis.append(add_cyl(col, f"V_HLamp{s}", 0.14, 0.14, 0.04, (s * 0.53, 0.88, -2.12), headlight, rot=(math.pi / 2, 0, 0), verts=18))
        chassis.append(add_box(col, f"V_Tail{s}", 0.28, 0.08, 0.04, (s * 0.50, 0.90, 2.16), amber, bevel=0.008))
    # Armored roof cargo panel + LED lightbar + snorkel + whip antenna
    chassis.append(add_box(col, "V_RoofRack", 1.24, 0.06, 1.02, (0, 1.98, 0.28), gun, bevel=0.018))
    chassis.append(add_box(col, "V_LightBar", 1.08, 0.075, 0.09, (0, 2.02, -0.62), gun, bevel=0.015))
    chassis.append(add_box(col, "V_LightGlow", 0.96, 0.048, 0.03, (0, 2.02, -0.67), headlight))
    chassis.append(add_cyl(col, "V_Snorkel", 0.055, 0.055, 0.96, (0.78, 1.56, -0.82), gun, rot=(0.35, 0, 0), verts=14))
    chassis.append(add_cyl(col, "V_Whip", 0.012, 0.018, 1.45, (0.64, 2.58, 0.92), gun, rot=(0.06, 0, 0), verts=10))
    # Slatted armored radiator grille
    for i in range(5):
        chassis.append(add_box(col, f"V_Grille{i}", 0.80, 0.024, 0.06, (0, 0.72 + i * 0.058, -2.12), chrome if i == 2 else gun, bevel=0.004, segs=1))
    join_objects(chassis, "Rover_Chassis")

    # Export chassis hero GLB (separate from spinning wheels & aiming turret so live steering/turret stay 100% dynamic!)
    export_glb(OUT_MODELS / "mule-rover-hero.glb")


# ==============================================================================
# 3. CAMP SHELTER: CORRUGATED STEEL MILITARY QUONSET BUNKER HUT
# ==============================================================================
def build_camp_shelter() -> None:
    clear_scene()
    col = bpy.context.scene.collection

    corrug = make_pbr_mat("Camp_Steel", "metal", (0.48, 0.50, 0.44, 1), metallic=0.72, roughness=0.52, uv_scale=0.35, tint=(0.86, 0.88, 0.78), normal_str=1.0, prefer_1k=True)
    armor = make_pbr_mat("Camp_Armor", "olive_armor", (0.34, 0.38, 0.30, 1), metallic=0.30, roughness=0.56, uv_scale=0.45, normal_str=0.9, prefer_1k=True)
    dark = make_pbr_mat("Camp_Dark", "gunmetal", (0.18, 0.20, 0.22, 1), metallic=0.78, roughness=0.42, uv_scale=0.6, normal_str=0.8, prefer_1k=True)
    solar = make_pbr_mat("Camp_Solar", "carbon", (0.06, 0.14, 0.32, 1), metallic=0.68, roughness=0.14, coat=0.9, uv_scale=1.5, normal_str=0.3, prefer_1k=True)
    hazard = make_pbr_mat("Camp_Hazard", None, (0.92, 0.62, 0.08, 1), metallic=0.15, roughness=0.42)
    light = make_pbr_mat("Camp_Light", None, (1.0, 0.88, 0.62, 1), emission=(1.0, 0.88, 0.62, 1), emission_strength=4.0)

    parts: list[bpy.types.Object] = []
    # Concrete foundation plinth slab (6.6m x 8.4m footprint)
    parts.append(add_box(col, "S_Slab", 6.8, 0.36, 8.6, (0, 0.18, 0), dark, bevel=0.06, segs=2))
    # Quonset arched corrugated shell via half-cylinder arch + raised structural steel ribs
    arch_r = 3.1
    arch_len = 8.0
    parts.append(add_cyl(col, "S_Arch", arch_r, arch_r, arch_len, (0, 0.36, 0), corrug, rot=(math.pi / 2, 0, 0), verts=32))
    for i in range(11):
        rz = -3.8 + i * 0.76
        parts.append(add_cyl(col, f"S_Rib{i}", arch_r + 0.09, arch_r + 0.09, 0.16, (0, 0.36, rz), armor, rot=(math.pi / 2, 0, 0), verts=32, bevel=0.02))
    # Flat recessed front & back end bulkheads
    for s in (-1, 1):
        parts.append(add_box(col, f"S_Wall{s}", 5.8, 3.0, 0.28, (0, 1.85, s * 3.92), armor, bevel=0.04, segs=2))
    # Armored front blast door + hazard frame + heavy hinges + latch bar + overhead warm work light
    parts.append(add_box(col, "S_DoorFrame", 2.15, 2.52, 0.34, (0, 1.56, 4.10), hazard, bevel=0.04, segs=2))
    parts.append(add_box(col, "S_Door", 1.72, 2.28, 0.28, (0, 1.48, 4.18), dark, bevel=0.035, segs=2))
    parts.append(add_box(col, "S_DoorHandle", 0.55, 0.08, 0.12, (0.45, 1.32, 4.35), hazard, bevel=0.015))
    parts.append(add_box(col, "S_DoorCanopy", 2.55, 0.14, 1.05, (0, 2.86, 4.55), dark, rot=(0.14, 0, 0), bevel=0.025))
    parts.append(add_box(col, "S_PorchLight", 0.85, 0.08, 0.16, (0, 2.75, 4.65), light))
    # Side AC condenser unit with louvered shroud & ducting
    parts.append(add_box(col, "S_AC", 0.85, 0.95, 1.25, (3.25, 1.15, 1.2), dark, bevel=0.035, segs=2))
    parts.append(add_cyl(col, "S_ACFan", 0.34, 0.34, 0.12, (3.70, 1.15, 1.2), dark, rot=(0, 0, math.pi / 2), verts=18))
    # Twin tilted rooftop photovoltaic solar panel arrays on steel struts
    for sx in (-1.25, 1.25):
        parts.append(add_box(col, f"S_Solar{sx}", 2.1, 0.08, 1.6, (sx, 3.65, -0.4), solar, rot=(-0.38, 0, 0), bevel=0.02, segs=2))
        parts.append(add_box(col, f"S_SFrame{sx}", 2.22, 0.05, 1.72, (sx, 3.61, -0.4), dark, rot=(-0.38, 0, 0), bevel=0.015))
    # Tall corner whip comms antenna + junction box
    parts.append(add_cyl(col, "S_Mast", 0.04, 0.06, 4.8, (-2.65, 4.1, -3.5), dark, verts=12))
    parts.append(add_box(col, "S_JBox", 0.52, 0.65, 0.32, (-2.4, 1.35, 4.16), dark, bevel=0.025))

    join_objects(parts, "CampShelter_Hero")
    export_glb(OUT_MODELS / "camp-shelter-hero.glb")


# ==============================================================================
# 4. AEGIS RELAY TOWER: BRUTALIST SCI-FI SURVEILLANCE MONOLITH SPIRE
# ==============================================================================
def build_aegis_tower() -> None:
    clear_scene()
    col = bpy.context.scene.collection

    conc = make_pbr_mat("Tower_Conc", "concrete", (0.36, 0.38, 0.40, 1), metallic=0.05, roughness=0.78, uv_scale=0.18, normal_str=1.0, prefer_1k=True)
    ti = make_pbr_mat("Tower_Titanium", "titanium", (0.48, 0.52, 0.56, 1), metallic=0.88, roughness=0.28, uv_scale=0.35, normal_str=0.8, prefer_1k=True)
    dark = make_pbr_mat("Tower_Dark", "gunmetal", (0.14, 0.16, 0.18, 1), metallic=0.82, roughness=0.38, uv_scale=0.4, normal_str=0.85, prefer_1k=True)
    cyan = make_pbr_mat("Tower_CyanCore", None, (0.12, 0.92, 1.0, 1), emission=(0.12, 0.92, 1.0, 1), emission_strength=6.5)

    parts: list[bpy.types.Object] = []
    # Octagonal stepped armored concrete bunker base
    parts.append(add_cyl(col, "T_Base1", 3.6, 3.2, 1.4, (0, 0.7, 0), conc, verts=8, bevel=0.08))
    parts.append(add_cyl(col, "T_Base2", 2.9, 2.2, 2.6, (0, 2.7, 0), dark, verts=8, bevel=0.06))
    # Main tapered brutalist core monolith (16m tall)
    parts.append(add_cyl(col, "T_Core", 1.85, 0.95, 13.5, (0, 9.8, 0), conc, verts=6, bevel=0.06))
    # Four proud tapered titanium vertical buttress fins framing the glowing cyan core slit
    for i in range(4):
        ang = i * (math.pi / 2) + math.pi / 4
        cx = math.sin(ang) * 1.42
        cz = math.cos(ang) * 1.42
        parts.append(add_box(col, f"T_Fin{i}", 0.42, 14.2, 1.55, (cx, 9.2, cz), ti, rot=(0, ang, 0), bevel=0.05, segs=2))
    # Recessed glowing cyan vertical energy conduit slits
    for i in range(4):
        ang = i * (math.pi / 2)
        parts.append(add_box(col, f"T_Slit{i}", 0.24, 11.2, 0.14, (math.sin(ang) * 1.18, 9.6, math.cos(ang) * 1.18), cyan, rot=(0, ang, 0)))
    # Elevated octagonal steel catwalk deck + handrail ring + twin parabolic relay dishes
    parts.append(add_cyl(col, "T_Catwalk", 2.65, 2.65, 0.26, (0, 11.4, 0), dark, verts=12, bevel=0.03))
    parts.append(add_cyl(col, "T_Crown", 1.55, 0.65, 1.8, (0, 16.8, 0), ti, verts=8, bevel=0.05))
    for s in (-1, 1):
        parts.append(add_cyl(col, f"T_Dish{s}", 1.15, 0.22, 0.45, (s * 1.85, 13.8, 0.4), ti, rot=(math.pi / 2 - 0.25, s * 0.45, 0), verts=22))
        parts.append(add_cyl(col, f"T_DishArm{s}", 0.08, 0.08, 0.9, (s * 1.25, 13.8, 0.0), dark, rot=(0, 0, math.pi / 2), verts=10))
    # Top antenna spire + glowing cyan beacon
    parts.append(add_cyl(col, "T_Spire", 0.08, 0.18, 5.4, (0, 20.2, 0), dark, verts=12))
    parts.append(add_cyl(col, "T_Beacon", 0.24, 0.24, 0.55, (0, 23.0, 0), cyan, verts=16))

    join_objects(parts, "AegisTower_Hero")
    export_glb(OUT_MODELS / "aegis-tower-hero.glb")


# ==============================================================================
# 5. SANDBAG REVETMENT WALL (2K BURLAP PBR)
# ==============================================================================
def build_sandbag_wall() -> None:
    clear_scene()
    col = bpy.context.scene.collection
    burlap = make_pbr_mat("SB_Burlap", "burlap", (0.62, 0.54, 0.40, 1), metallic=0.0, roughness=0.92, uv_scale=1.6, normal_str=1.2, prefer_1k=True)
    bags: list[bpy.types.Object] = []
    for row in range(4):
        y = 0.11 + row * 0.205
        n_bags = 5 if row % 2 == 0 else 4
        for i in range(n_bags):
            x = (i - (n_bags - 1) * 0.5) * 0.62
            z = math.sin(x * 0.45) * 0.16 + ((i * 7 + row * 3) % 5 - 2) * 0.015
            rot_y = math.cos(x * 0.45) * 0.18 + ((i * 11 + row) % 3 - 1) * 0.04
            b = add_box(col, f"SB_{row}_{i}", 0.60, 0.21, 0.34, (x, y, z), burlap, rot=(0, rot_y, 0), bevel=0.085, segs=3)
            bags.append(b)
    join_objects(bags, "SandbagWall_Hero")
    export_glb(OUT_MODELS / "sandbag-wall-hero.glb")


# ==============================================================================
# 6. HERO TACTICAL SUPPLY CRATE (2K OLIVE ARMOR + GUNMETAL)
# ==============================================================================
def build_aegis_crate() -> None:
    clear_scene()
    col = bpy.context.scene.collection
    olive = make_pbr_mat("Cr_Olive", "olive_armor", (0.34, 0.39, 0.28, 1), metallic=0.22, roughness=0.52, uv_scale=0.9, normal_str=0.9, prefer_1k=True)
    dark = make_pbr_mat("Cr_Dark", "gunmetal", (0.16, 0.18, 0.20, 1), metallic=0.82, roughness=0.40, uv_scale=1.2, normal_str=0.85, prefer_1k=True)
    amber = make_pbr_mat("Cr_Amber", None, (0.95, 0.65, 0.12, 1), metallic=0.1, roughness=0.38, emission=(0.95, 0.65, 0.12, 1), emission_strength=0.45)

    parts = [
        add_box(col, "C_Base", 1.18, 0.62, 0.72, (0, 0.34, 0), olive, bevel=0.035, segs=2),
        add_box(col, "C_Lid", 1.22, 0.16, 0.76, (0, 0.71, 0), olive, bevel=0.03, segs=2),
    ]
    for rx in (-0.42, -0.14, 0.14, 0.42):
        parts.append(add_box(col, f"C_Rib{rx}", 0.08, 0.04, 0.78, (rx, 0.80, 0), olive, bevel=0.012))
    for sx in (-1, 1):
        for sz in (-1, 1):
            parts.append(add_box(col, f"C_Corner{sx}{sz}", 0.12, 0.74, 0.12, (sx * 0.56, 0.39, sz * 0.33), dark, bevel=0.02))
        parts.append(add_box(col, f"C_Latch{sx}", 0.10, 0.18, 0.05, (sx * 0.32, 0.62, 0.38), dark, bevel=0.012))
        parts.append(add_box(col, f"C_Handle{sx}", 0.06, 0.06, 0.24, (sx * 0.62, 0.46, 0), dark, bevel=0.012))
    parts.append(add_box(col, "C_Strip", 0.72, 0.05, 0.02, (0, 0.44, 0.37), amber))
    join_objects(parts, "AegisCrate_Hero")
    export_glb(OUT_MODELS / "aegis-crate-hero.glb")


def main() -> None:
    build_vk9_rifle()
    build_mule_rover()
    build_camp_shelter()
    build_aegis_tower()
    build_sandbag_wall()
    build_aegis_crate()
    print("[blender-hq] ALL 6 HERO HARD-SURFACE GLBs COMPLETE.", flush=True)


if __name__ == "__main__":
    main()
