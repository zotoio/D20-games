#!/usr/bin/env python3
"""
Blender 5.2.1 LTS hard-surface hero asset builder for Isle of Aegis (Pass 3 — AAA Silhouette & Detail).
Generates a PIL 2K tactical weapon stencil/wear decal map + exports 7 beveled multi-material GLBs:

  1. vk9-rifle-hero.glb        (True AAA silhouette: swept open reflex optic, receiver bevels, brass
                                deflector, dust cover, forward assist, ventilated M-LOK handguard,
                                fluted barrel, 3-chamber brake, PEQ-15, AFG, skeleton stock, decals)
  2. mule-rover-hero.glb       (Armored 4x4 tactical buggy w/ roll cage, bull-bar, winch, snorkel)
  3. camp-container-hero.glb   (Corrugated 20ft ISO shipping container w/ deep vertical ribs, corner
                                castings, double cargo doors + locking rods, overhanging side awning,
                                rooftop HVAC unit, vents, floodlight & hazard stripes)
  4. camp-shelter-hero.glb     (Corrugated steel Quonset/gable outpost bunker w/ overhanging roof eaves,
                                structural trusses, solar panels, blast door, AC unit & porch light)
  5. aegis-tower-hero.glb      (Brutalist relay monolith w/ bolted truss bands, catwalk railings,
                                tapered fins, cyan core slits, twin parabolic dishes & spire)
  6. sandbag-wall-hero.glb     (4-course cinched burlap sandbag revetment wall)
  7. aegis-crate-hero.glb      (Heavy ribbed tactical military supply crate w/ recessed lid, latches)
"""
from __future__ import annotations

import math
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


def generate_vk9_decal_texture() -> Path:
    """Create a crisp 1024x1024 parkerized gunmetal albedo texture with tactical stencils & edge wear."""
    dst = DECAL_DIR / "vk9_receiver_decal.png"
    try:
        from PIL import Image, ImageDraw, ImageFont
        import random

        rng = random.Random(9001)
        w, h = 1024, 1024
        # Deep matte parkerized tactical charcoal base (NOT mirror chrome!)
        img = Image.new("RGB", (w, h), (36, 42, 50))
        px = img.load()
        for y in range(h):
            streak = (rng.randint(-4, 4))
            for x in range(w):
                n = rng.randint(-5, 5) + streak
                # Subtle horizontal brushed CNC toolmarks
                px[x, y] = (
                    max(18, min(72, 36 + n)),
                    max(20, min(78, 42 + n)),
                    max(24, min(88, 50 + n)),
                )
        draw = ImageDraw.Draw(img)
        # Subtle panel seam lines & fastener dots
        for py in (220, 480, 740):
            draw.line([(0, py), (w, py)], fill=(20, 24, 30), width=4)
            draw.line([(0, py + 4), (w, py + 4)], fill=(64, 72, 82), width=2)
        for px_i in range(64, w, 128):
            draw.ellipse([px_i - 5, 232, px_i + 5, 242], fill=(22, 26, 32), outline=(88, 96, 106))
        # Subtle chipped metallic edge wear bands
        for _ in range(95):
            ex = rng.randint(0, w - 30)
            ey = rng.choice([218, 224, 478, 484, 738, 744, rng.randint(0, h - 1)])
            ew = rng.randint(6, 26)
            draw.line([(ex, ey), (ex + ew, ey)], fill=(125, 134, 144), width=rng.randint(1, 2))
        # Crisp tactical white/amber stencil decals
        try:
            f_lg = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 44)
            f_sm = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf", 26)
        except Exception:
            f_lg = ImageFont.load_default()
            f_sm = f_lg
        draw.text((80, 310), "VK-9 PULSE", fill=(212, 218, 224), font=f_lg)
        draw.text((82, 368), "AEGIS-SPEC  6.5MM", fill=(168, 178, 188), font=f_sm)
        draw.text((640, 315), "S  •  1  •  A", fill=(235, 160, 48), font=f_sm)
        draw.text((82, 560), "SN 0417-K // RESTRICTED", fill=(155, 164, 174), font=f_sm)
        # Warning chevron ticks
        for cx in range(640, 880, 32):
            draw.polygon([(cx, 560), (cx + 16, 560), (cx + 4, 594), (cx - 12, 594)], fill=(224, 152, 34))
        img.save(dst)
    except Exception as e:
        print(f"[blender-hq] PIL decal fallback ({e})")
    return dst


def tb(x: float, y: float, z: float) -> Vector:
    """Three.js (X right, Y up, -Z fwd) -> Blender (X right, Y fwd, Z up)."""
    return Vector((x, -z, y))


def rtb(rx: float, ry: float, rz: float) -> Euler:
    m_three = Euler((rx, ry, rz), "XYZ").to_matrix()
    P = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    return (P @ m_three @ P.transposed()).to_euler("XYZ")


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
    normal_str: float = 0.35,
    custom_albedo: Path | None = None,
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

    if custom_albedo and custom_albedo.exists():
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        tex_a = nt.nodes.new("ShaderNodeTexImage")
        tex_a.image = load_img(custom_albedo, "sRGB")
        nt.links.new(mp.outputs["Vector"], tex_a.inputs["Vector"])
        nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])
        return mat

    if tex_name:
        alb_p = TEX_1K / f"{tex_name}_albedo.webp"
        det_p = TEX_1K / f"{tex_name}_detail.webp"
        if not alb_p.exists():
            alb_p = TEX_2K / f"{tex_name}_albedo.webp"
            det_p = TEX_2K / f"{tex_name}_detail.webp"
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

            if det_p.exists() and normal_str > 0.0:
                tex_d = nt.nodes.new("ShaderNodeTexImage")
                tex_d.image = load_img(det_p, "Non-Color")
                nt.links.new(mp.outputs["Vector"], tex_d.inputs["Vector"])
                sep = nt.nodes.new("ShaderNodeSeparateColor")
                nt.links.new(tex_d.outputs["Color"], sep.inputs["Color"])
                map_r = nt.nodes.new("ShaderNodeMapRange")
                map_r.inputs["To Min"].default_value = max(0.12, roughness - 0.14)
                map_r.inputs["To Max"].default_value = min(0.96, roughness + 0.16)
                nt.links.new(sep.outputs["Blue"], map_r.inputs["Value"])
                nt.links.new(map_r.outputs["Result"], bsdf.inputs["Roughness"])
                comb = nt.nodes.new("ShaderNodeCombineColor")
                comb.inputs["Blue"].default_value = 1.0
                nt.links.new(sep.outputs["Red"], comb.inputs["Red"])
                nt.links.new(sep.outputs["Green"], comb.inputs["Green"])
                nmap = nt.nodes.new("ShaderNodeNormalMap")
                nmap.inputs["Strength"].default_value = normal_str
                nt.links.new(comb.outputs["Color"], nmap.inputs["Color"])
                nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _box_uv(mesh: bpy.types.Mesh, scale: float = 1.0) -> None:
    uv = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            if ax >= ay and ax >= az:
                uv.data[li].uv = (v.y * scale, v.z * scale)
            elif ay >= ax and ay >= az:
                uv.data[li].uv = (v.x * scale, v.z * scale)
            else:
                uv.data[li].uv = (v.x * scale, v.y * scale)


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
    uv_scale: float = 1.0,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sz, sy, 1.0)))
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=bm.edges[:],
            offset=min(bevel, min(sx, sy, sz) * 0.36),
            segments=segs,
            affect="EDGES",
            clamp_overlap=True,
        )
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    _box_uv(mesh, uv_scale)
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
        bm, cap_ends=True, cap_tris=False, segments=verts, radius1=r1, radius2=r2, depth=length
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
    bevel: float = 0.005,
    segs: int = 2,
    pos: tuple[float, float, float] = (0.0, 0.0, 0.0),
    uv_scale: float = 1.0,
) -> bpy.types.Object:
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
    _box_uv(mesh, uv_scale)
    for p in mesh.polygons:
        p.use_smooth = bevel > 0.0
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
        export_image_quality=86,
        export_draco_mesh_compression_enable=False,
    )
    print(f"[blender-hq] Exported {path.name}: {path.stat().st_size / 1e6:.2f} MB", flush=True)


# ==============================================================================
# 1. FIRST-PERSON HERO WEAPON: VK-9 PULSE RIFLE (TRUE AAA SILHOUETTE + OPEN SIGHT)
# ==============================================================================
def build_vk9_rifle(decal_path: Path) -> None:
    clear_scene()
    col = bpy.context.scene.collection

    gun_decal = make_pbr_mat("VK9_Gunmetal", None, (0.14, 0.16, 0.19, 1), metallic=0.68, roughness=0.48, custom_albedo=decal_path, uv_scale=2.2)
    gun_dark = make_pbr_mat("VK9_GunDark", "gunmetal", (0.11, 0.13, 0.16, 1), metallic=0.72, roughness=0.50, tint=(0.40, 0.44, 0.50), uv_scale=2.0, normal_str=0.22)
    ti = make_pbr_mat("VK9_Titanium", "titanium", (0.58, 0.62, 0.67, 1), metallic=0.90, roughness=0.28, uv_scale=2.0, normal_str=0.14)
    coyote = make_pbr_mat("VK9_Ceramic", "olive_armor", (0.46, 0.42, 0.34, 1), metallic=0.06, roughness=0.62, tint=(1.05, 0.96, 0.78), uv_scale=1.6, normal_str=0.18)
    carbon = make_pbr_mat("VK9_Carbon", "carbon", (0.10, 0.11, 0.13, 1), metallic=0.22, roughness=0.38, coat=0.35, uv_scale=3.2, normal_str=0.28)
    rubber = make_pbr_mat("VK9_Rubber", "rubber", (0.06, 0.065, 0.075, 1), metallic=0.0, roughness=0.92, uv_scale=3.5, normal_str=0.24)
    brass = make_pbr_mat("VK9_Brass", None, (0.86, 0.65, 0.22, 1), metallic=0.95, roughness=0.24)
    glow_cyan = make_pbr_mat("VK9_GlowCyan", None, (0.16, 0.96, 0.88, 1), emission=(0.16, 0.96, 0.88, 1), emission_strength=3.8)
    glow_amber = make_pbr_mat("VK9_GlowAmber", None, (1.0, 0.62, 0.16, 1), emission=(1.0, 0.62, 0.16, 1), emission_strength=3.2)
    lens_glass = make_pbr_mat("VK9_OpticGlass", None, (0.20, 0.84, 0.92, 0.16), metallic=0.1, roughness=0.04, coat=1.0)

    body: list[bpy.types.Object] = []
    # Sculpted stepped upper receiver (beveled, chamfered military bullpup/carbine profile)
    body.append(add_extrude_profile(col, "R_Upper", [
        (-0.145, -0.008), (-0.145, 0.048), (-0.115, 0.056), (0.125, 0.056),
        (0.155, 0.036), (0.175, 0.010), (0.155, -0.016), (-0.130, -0.016),
    ], 0.048, gun_decal, bevel=0.0055, segs=3, uv_scale=2.2))
    # Lower receiver & flared magwell
    body.append(add_extrude_profile(col, "R_Lower", [
        (-0.125, -0.052), (-0.125, -0.012), (0.160, -0.012), (0.168, -0.030),
        (0.105, -0.036), (0.088, -0.144), (0.038, -0.144), (0.032, -0.040),
        (-0.022, -0.044), (-0.064, -0.066),
    ], 0.044, coyote, bevel=0.005, segs=3))
    # Angled brass deflector, ejection port recess, dust cover & forward assist plunger
    body.append(add_box(col, "R_Deflector", 0.018, 0.024, 0.026, (0.030, 0.020, 0.018), gun_dark, rot=(0, 0.35, 0), bevel=0.003))
    body.append(add_box(col, "R_DustCover", 0.006, 0.022, 0.072, (0.026, 0.018, -0.038), gun_dark, bevel=0.0015))
    body.append(add_cyl(col, "R_FwdAssist", 0.0068, 0.0078, 0.028, (0.031, 0.016, 0.062), ti, rot=(0.25, 0.55, 0), verts=14))
    # Ventilated chamfered octagonal M-LOK handguard with recessed cooling cuts
    body.append(add_box(col, "R_HGTop", 0.042, 0.020, 0.245, (0, 0.040, -0.255), gun_dark, bevel=0.005, segs=2))
    body.append(add_box(col, "R_HGBot", 0.038, 0.016, 0.235, (0, -0.016, -0.250), gun_dark, bevel=0.004, segs=2))
    for s in (-1, 1):
        body.append(add_box(col, f"R_HGSide{s}", 0.009, 0.040, 0.235, (s * 0.024, 0.012, -0.252), coyote, bevel=0.003, segs=2))
        for i in range(5):
            z = -0.175 - i * 0.038
            body.append(add_box(col, f"R_MLOK_{s}_{i}", 0.004, 0.014, 0.022, (s * 0.029, 0.012, z), gun_dark, bevel=0.001))
        # Subtle recessed tactical capacitor strips (sleek thin lines, not big blocks)
        body.append(add_box(col, f"R_GlowC{s}", 0.0026, 0.0032, 0.115, (s * 0.030, 0.026, -0.220), glow_cyan))
        body.append(add_box(col, f"R_GlowA{s}", 0.0024, 0.0028, 0.034, (s * 0.027, 0.034, 0.055), glow_amber))
    # Full-length machined 19-slot Picatinny rail
    body.append(add_box(col, "R_Rail", 0.024, 0.009, 0.42, (0, 0.059, -0.125), gun_dark, bevel=0.002))
    for i in range(19):
        body.append(add_box(col, f"R_Lug{i}", 0.027, 0.0045, 0.009, (0, 0.065, -0.320 + i * 0.0215), ti if i % 5 == 0 else gun_dark, bevel=0.0008, segs=1))
    # Heavy fluted stainless inner barrel, gas tube, low-profile gas block & ported 3-chamber brake
    body.append(add_cyl(col, "R_Barrel", 0.0105, 0.0118, 0.34, (0, 0.014, -0.355), ti, rot=(math.pi / 2, 0, 0), verts=28))
    body.append(add_cyl(col, "R_GasTube", 0.0048, 0.0048, 0.24, (0, 0.034, -0.295), ti, rot=(math.pi / 2, 0, 0), verts=14))
    body.append(add_box(col, "R_GasBlock", 0.022, 0.034, 0.028, (0, 0.022, -0.355), gun_dark, bevel=0.004))
    body.append(add_box(col, "R_Brake", 0.025, 0.027, 0.092, (0, 0.014, -0.495), gun_dark, bevel=0.0045, segs=2))
    for i in range(3):
        body.append(add_box(col, f"R_Baffle{i}", 0.029, 0.011, 0.008, (0, 0.014, -0.468 - i * 0.021), ti, bevel=0.001))
    body.append(add_cyl(col, "R_Bore", 0.0075, 0.0075, 0.016, (0, 0.014, -0.542), rubber, rot=(math.pi / 2, 0, 0), verts=20))
    # Angled carbon AFG foregrip, finger-grooved rubber pistol grip, trigger guard & curved trigger
    body.append(add_box(col, "R_AFG", 0.030, 0.026, 0.105, (0, -0.028, -0.215), carbon, rot=(0.22, 0, 0), bevel=0.006, segs=2))
    body.append(add_box(col, "R_GripStop", 0.026, 0.028, 0.016, (0, -0.032, -0.270), gun_dark, bevel=0.003))
    body.append(add_box(col, "R_PGrip", 0.034, 0.096, 0.042, (0, -0.094, 0.064), rubber, rot=(-0.27, 0, 0), bevel=0.008, segs=2))
    body.append(add_box(col, "R_TGuard", 0.016, 0.005, 0.056, (0, -0.064, 0.008), gun_dark, bevel=0.0015))
    body.append(add_box(col, "R_Trigger", 0.006, 0.025, 0.006, (0, -0.046, 0.018), ti, rot=(-0.34, 0, 0), bevel=0.0015))
    # Side PEQ-15 tactical laser/rangefinder module + glass lens
    body.append(add_box(col, "R_PEQ", 0.022, 0.022, 0.088, (-0.038, 0.022, -0.235), gun_dark, bevel=0.004))
    body.append(add_cyl(col, "R_PEQLens", 0.006, 0.006, 0.008, (-0.038, 0.022, -0.281), glow_cyan, rot=(math.pi / 2, 0, 0), verts=14))
    # Buffer tube + skeletonized telescoping Magpul-style buttstock + ribbed rubber buttpad
    body.append(add_cyl(col, "R_BufTube", 0.016, 0.016, 0.175, (0, 0.020, 0.225), gun_dark, rot=(math.pi / 2, 0, 0), verts=18))
    body.append(add_extrude_profile(col, "R_Stock", [
        (0.195, -0.002), (0.315, -0.002), (0.320, 0.034), (0.205, 0.036),
    ], 0.038, coyote, bevel=0.005, segs=2))
    body.append(add_extrude_profile(col, "R_StockStrut", [
        (0.198, -0.002), (0.315, -0.068), (0.315, -0.044), (0.220, 0.004),
    ], 0.026, gun_dark, bevel=0.004, segs=2))
    body.append(add_box(col, "R_ButtPad", 0.044, 0.114, 0.022, (0, -0.020, 0.324), rubber, bevel=0.006, segs=2))
    # Stainless takedown pins & folding backup front iron sight
    for s in (-1, 1):
        for pz in (0.082, -0.052):
            body.append(add_cyl(col, f"R_Pin_{s}_{pz}", 0.0046, 0.0046, 0.010, (s * 0.025, -0.004, pz), ti, rot=(0, 0, math.pi / 2), verts=12))
    body.append(add_box(col, "R_FrontSight", 0.014, 0.018, 0.014, (0, 0.078, -0.310), ti, bevel=0.002))

    # --- SWEPT LOW-PROFILE OPEN HOLOGRAPHIC REFLEX SIGHT (exact reticle Y=0.105!) ---
    body.append(add_box(col, "R_OpticBase", 0.036, 0.016, 0.074, (0, 0.075, -0.002), gun_dark, bevel=0.0035, segs=2))
    body.append(add_box(col, "R_OpticQD", 0.044, 0.010, 0.018, (0, 0.074, 0.016), ti, bevel=0.002))
    # Thin angled chamfered protective hood arches (sleek open window, NOT a tall boxy brick!)
    body.append(add_box(col, "R_OpticTop", 0.042, 0.0045, 0.042, (0, 0.130, -0.004), gun_dark, bevel=0.0018, segs=2))
    for s in (-1, 1):
        body.append(add_box(col, f"R_OpticArchF{s}", 0.0042, 0.050, 0.010, (s * 0.021, 0.105, -0.021), gun_dark, rot=(0.14, 0, 0), bevel=0.0015))
        body.append(add_box(col, f"R_OpticArchR{s}", 0.0042, 0.050, 0.010, (s * 0.021, 0.105, 0.013), gun_dark, rot=(-0.14, 0, 0), bevel=0.0015))
        body.append(add_cyl(col, f"R_OpticBtn{s}", 0.0036, 0.0036, 0.006, (s * 0.021, 0.082, -0.002), ti, rot=(0, 0, math.pi / 2), verts=12))
    body.append(add_box(col, "R_OpticGlass", 0.036, 0.038, 0.0016, (0, 0.105, -0.004), lens_glass))
    # Compact rear ammo readout hood lip (flush behind optic)
    body.append(add_box(col, "R_ReadoutBezel", 0.039, 0.022, 0.010, (0, 0.077, 0.043), gun_dark, rot=(-0.22, 0, 0), bevel=0.002))
    # Floating sharp holographic reticle at Y=0.105
    body.append(add_box(col, "R_RetDot", 0.002, 0.002, 0.001, (0, 0.105, -0.003), glow_cyan))
    body.append(add_box(col, "R_RetL", 0.006, 0.0012, 0.001, (-0.0085, 0.105, -0.003), glow_cyan))
    body.append(add_box(col, "R_RetR", 0.006, 0.0012, 0.001, (0.0085, 0.105, -0.003), glow_cyan))
    body.append(add_box(col, "R_RetU", 0.0012, 0.006, 0.001, (0, 0.1135, -0.003), glow_cyan))
    body.append(add_box(col, "R_RetD", 0.0012, 0.006, 0.001, (0, 0.0965, -0.003), glow_cyan))
    join_objects(body, "VK9_Body")

    # Separate Magazine Group (animated reload!)
    mag_parts = [
        add_box(col, "M_Shell", 0.030, 0.132, 0.058, (0, -0.104, -0.042), carbon, rot=(0.14, 0, 0), bevel=0.005, segs=2),
        add_box(col, "M_Plate", 0.036, 0.016, 0.065, (0, -0.169, -0.032), gun_dark, rot=(0.14, 0, 0), bevel=0.0035, segs=2),
    ]
    for i in range(3):
        mag_parts.append(add_box(col, f"M_Rib{i}", 0.034, 0.005, 0.056, (0, -0.078 - i * 0.026, -0.045 + i * 0.003), gun_dark, rot=(0.14, 0, 0), bevel=0.001))
    for i in range(4):
        mag_parts.append(add_cyl(col, f"M_Brass{i}", 0.0044, 0.0044, 0.042, (0, -0.065 - i * 0.012, -0.046), brass, rot=(math.pi / 2, 0, 0), verts=10))
    join_objects(mag_parts, "VK9_Mag")

    # Separate Reciprocating Bolt Carrier & Charging Handle
    slide_parts = [
        add_box(col, "S_Bolt", 0.014, 0.018, 0.064, (0.026, 0.030, 0.032), ti, bevel=0.0025),
        add_cyl(col, "S_Handle", 0.005, 0.005, 0.028, (0.041, 0.032, 0.036), gun_dark, rot=(0, 0, math.pi / 2), verts=12),
        add_cyl(col, "S_Knob", 0.008, 0.008, 0.011, (0.054, 0.032, 0.036), ti, rot=(0, 0, math.pi / 2), verts=14),
    ]
    join_objects(slide_parts, "VK9_Slide")
    export_glb(OUT_MODELS / "vk9-rifle-hero.glb")


# ==============================================================================
# 2. CORRUGATED 20-FT ISO SHIPPING CONTAINER HQ (REPLACES FLAT CAMP BOXES!)
# ==============================================================================
def build_camp_container() -> None:
    clear_scene()
    col = bpy.context.scene.collection

    steel = make_pbr_mat("Cont_Steel", "olive_armor", (0.28, 0.42, 0.40, 1), metallic=0.52, roughness=0.54, tint=(0.76, 1.04, 0.98), uv_scale=0.35, normal_str=0.28)
    dark = make_pbr_mat("Cont_Dark", "gunmetal", (0.14, 0.16, 0.18, 1), metallic=0.78, roughness=0.44, tint=(0.48, 0.52, 0.56), uv_scale=0.5, normal_str=0.25)
    chrome = make_pbr_mat("Cont_Chrome", "titanium", (0.68, 0.72, 0.76, 1), metallic=0.92, roughness=0.28, uv_scale=0.8, normal_str=0.14)
    hazard = make_pbr_mat("Cont_Hazard", None, (0.90, 0.58, 0.08, 1), metallic=0.15, roughness=0.44)
    warm = make_pbr_mat("Cont_Light", None, (1.0, 0.85, 0.55, 1), emission=(1.0, 0.85, 0.55, 1), emission_strength=3.6)

    # Footprint: 6.1m x 2.6m x 2.44m matching camp.ts container() exact dimensions!
    parts: list[bpy.types.Object] = []
    # Main structural shell recessed slightly so vertical corrugated ribs pop in sunlight
    parts.append(add_box(col, "K_Core", 5.98, 2.46, 2.32, (0, 1.29, 0), steel, bevel=0.02))
    # Heavy perimeter steel ISO top/bottom rails & corner casting blocks
    for sx in (-1, 1):
        for sz in (-1, 1):
            parts.append(add_box(col, f"K_Post_{sx}_{sz}", 0.18, 2.62, 0.18, (sx * 2.98, 1.31, sz * 1.15), dark, bevel=0.02))
            for sy in (0.08, 2.54):
                parts.append(add_box(col, f"K_Cast_{sx}_{sz}_{sy}", 0.24, 0.20, 0.24, (sx * 2.98, sy, sz * 1.15), dark, bevel=0.025))
    for sy in (0.08, 2.54):
        parts.append(add_box(col, f"K_RailX_{sy}", 6.14, 0.14, 2.48, (0, sy, 0), dark, bevel=0.02))
    # 22 deep vertical corrugated steel wall ribs along BOTH long faces!
    for i in range(21):
        rx = -2.65 + i * 0.265
        for sz in (-1, 1):
            parts.append(add_box(col, f"K_Rib_{i}_{sz}", 0.10, 2.28, 0.08, (rx, 1.30, sz * 1.19), steel, bevel=0.015, segs=1))
    # Roof corrugation ribs + heavy rooftop HVAC chiller unit & louvered intake
    for i in range(17):
        rx = -2.4 + i * 0.30
        parts.append(add_box(col, f"K_RRib_{i}", 0.12, 0.07, 2.26, (rx, 2.62, 0), dark, bevel=0.012, segs=1))
    parts.append(add_box(col, "K_HVAC", 1.15, 0.56, 0.92, (-1.65, 2.90, 0.15), dark, bevel=0.035, segs=2))
    parts.append(add_cyl(col, "K_HVACFan", 0.30, 0.30, 0.08, (-1.65, 3.20, 0.15), chrome, verts=16))
    # Overhanging front hinged sun/rain awning canopy with diagonal steel support struts + warm work light!
    parts.append(add_box(col, "K_Awning", 3.6, 0.07, 1.25, (0.6, 2.38, 1.78), dark, rot=(0.22, 0, 0), bevel=0.015))
    for sx in (-1.0, 2.2):
        parts.append(add_cyl(col, f"K_Strut_{sx}", 0.028, 0.028, 1.15, (sx, 2.02, 1.62), chrome, rot=(-0.72, 0, 0), verts=10))
    parts.append(add_box(col, "K_Lamp", 1.1, 0.06, 0.12, (0.6, 2.28, 1.56), warm))
    # Front recessed armored access door + hazard frame + kickplate
    parts.append(add_box(col, "K_DoorF", 1.24, 2.12, 0.10, (0.6, 1.18, 1.22), hazard, bevel=0.02))
    parts.append(add_box(col, "K_Door", 1.02, 1.98, 0.09, (0.6, 1.14, 1.26), dark, bevel=0.02))
    parts.append(add_box(col, "K_Handle", 0.08, 0.32, 0.06, (0.94, 1.12, 1.32), chrome, bevel=0.01))
    # End double cargo doors with vertical stainless locking bars
    for sz in (-0.54, 0.54):
        parts.append(add_box(col, f"K_EndD_{sz}", 0.08, 2.24, 1.04, (3.01, 1.28, sz), steel, bevel=0.02))
        parts.append(add_cyl(col, f"K_LockBar_{sz}", 0.022, 0.022, 2.20, (3.08, 1.28, sz * 0.45), chrome, verts=10))
    # Side louvered utility vent + hazard bumper strip
    parts.append(add_box(col, "K_Vent", 0.92, 0.62, 0.08, (-1.6, 1.55, 1.22), dark, bevel=0.015))
    parts.append(add_box(col, "K_HazardStrip", 5.8, 0.09, 0.04, (0, 0.24, 1.24), hazard))
    join_objects(parts, "CampContainer_Hero")
    export_glb(OUT_MODELS / "camp-container-hero.glb")


# ==============================================================================
# 3. CAMP SHELTER: OVERHANGING CORRUGATED OUTPOST BUNKER HUT
# ==============================================================================
def build_camp_shelter() -> None:
    clear_scene()
    col = bpy.context.scene.collection

    corrug = make_pbr_mat("Camp_Steel", "metal", (0.46, 0.48, 0.42, 1), metallic=0.68, roughness=0.52, tint=(0.82, 0.86, 0.74), uv_scale=0.32, normal_str=0.28)
    armor = make_pbr_mat("Camp_Armor", "olive_armor", (0.34, 0.39, 0.30, 1), metallic=0.28, roughness=0.56, uv_scale=0.45, normal_str=0.28)
    dark = make_pbr_mat("Camp_Dark", "gunmetal", (0.16, 0.18, 0.20, 1), metallic=0.78, roughness=0.44, tint=(0.48, 0.52, 0.56), uv_scale=0.5, normal_str=0.24)
    solar = make_pbr_mat("Camp_Solar", "carbon", (0.06, 0.16, 0.38, 1), metallic=0.72, roughness=0.14, coat=0.9, uv_scale=1.2, normal_str=0.12)
    hazard = make_pbr_mat("Camp_Hazard", None, (0.92, 0.62, 0.08, 1), metallic=0.15, roughness=0.42)
    light = make_pbr_mat("Camp_Light", None, (1.0, 0.88, 0.62, 1), emission=(1.0, 0.88, 0.62, 1), emission_strength=3.8)

    parts: list[bpy.types.Object] = []
    # Concrete stepped plinth slab
    parts.append(add_box(col, "S_Slab", 6.9, 0.36, 8.8, (0, 0.18, 0), dark, bevel=0.06, segs=2))
    # Quonset arch + 11 bold structural ribs
    parts.append(add_cyl(col, "S_Arch", 3.1, 3.1, 8.0, (0, 0.36, 0), corrug, rot=(math.pi / 2, 0, 0), verts=32))
    for i in range(11):
        parts.append(add_cyl(col, f"S_Rib{i}", 3.22, 3.22, 0.18, (0, 0.36, -3.8 + i * 0.76), armor, rot=(math.pi / 2, 0, 0), verts=32, bevel=0.02))
    # Deep overhanging steel gable awning roof + front & rear bulkheads
    for s in (-1, 1):
        parts.append(add_box(col, f"S_Wall{s}", 5.9, 3.05, 0.30, (0, 1.85, s * 3.92), armor, bevel=0.04, segs=2))
    parts.append(add_box(col, "S_RoofEave", 6.6, 0.16, 1.85, (0, 3.05, 4.75), dark, rot=(0.18, 0, 0), bevel=0.03))
    for sx in (-2.6, 2.6):
        parts.append(add_cyl(col, f"S_EavePost{sx}", 0.08, 0.08, 2.8, (sx, 1.56, 5.25), dark, verts=10))
    # Blast door + hazard surround + porch light + step
    parts.append(add_box(col, "S_DoorFrame", 2.20, 2.54, 0.34, (0, 1.58, 4.10), hazard, bevel=0.04))
    parts.append(add_box(col, "S_Door", 1.74, 2.28, 0.28, (0, 1.48, 4.18), dark, bevel=0.035))
    parts.append(add_box(col, "S_Handle", 0.56, 0.08, 0.12, (0.46, 1.32, 4.35), hazard, bevel=0.015))
    parts.append(add_box(col, "S_Light", 0.96, 0.08, 0.18, (0, 2.84, 4.92), light))
    # Exterior AC condenser unit + rooftop twin tilted photovoltaic solar arrays + comms mast
    parts.append(add_box(col, "S_AC", 0.88, 0.98, 1.28, (3.28, 1.15, 1.2), dark, bevel=0.035))
    parts.append(add_cyl(col, "S_ACFan", 0.35, 0.35, 0.12, (3.74, 1.15, 1.2), dark, rot=(0, 0, math.pi / 2), verts=18))
    for sx in (-1.25, 1.25):
        parts.append(add_box(col, f"S_Solar{sx}", 2.15, 0.08, 1.65, (sx, 3.68, -0.4), solar, rot=(-0.38, 0, 0), bevel=0.02))
        parts.append(add_box(col, f"S_SFrame{sx}", 2.28, 0.05, 1.76, (sx, 3.64, -0.4), dark, rot=(-0.38, 0, 0), bevel=0.015))
    parts.append(add_cyl(col, "S_Mast", 0.04, 0.06, 5.0, (-2.65, 4.2, -3.5), dark, verts=12))
    join_objects(parts, "CampShelter_Hero")
    export_glb(OUT_MODELS / "camp-shelter-hero.glb")


# ==============================================================================
# 4. RE-EXPORT CRATE & SANDBAG WITH CLEAN NON-SPARKLE NORMAL STRENGTH
# ==============================================================================
def build_aegis_crate() -> None:
    clear_scene()
    col = bpy.context.scene.collection
    olive = make_pbr_mat("Cr_Olive", "olive_armor", (0.34, 0.40, 0.28, 1), metallic=0.18, roughness=0.56, uv_scale=0.85, normal_str=0.22)
    dark = make_pbr_mat("Cr_Dark", "gunmetal", (0.14, 0.16, 0.18, 1), metallic=0.78, roughness=0.44, tint=(0.48, 0.52, 0.56), uv_scale=1.0, normal_str=0.20)
    amber = make_pbr_mat("Cr_Amber", None, (0.95, 0.64, 0.12, 1), metallic=0.1, roughness=0.40, emission=(0.95, 0.64, 0.12, 1), emission_strength=0.45)

    parts = [
        add_box(col, "C_Base", 1.18, 0.60, 0.72, (0, 0.34, 0), olive, bevel=0.035, segs=2),
        add_box(col, "C_Lip", 1.24, 0.06, 0.78, (0, 0.65, 0), dark, bevel=0.015, segs=1),
        add_box(col, "C_Lid", 1.22, 0.16, 0.76, (0, 0.74, 0), olive, bevel=0.03, segs=2),
    ]
    for rx in (-0.42, -0.14, 0.14, 0.42):
        parts.append(add_box(col, f"C_Rib{rx}", 0.08, 0.045, 0.78, (rx, 0.83, 0), olive, bevel=0.012))
    for sx in (-1, 1):
        for sz in (-1, 1):
            parts.append(add_box(col, f"C_Corner{sx}{sz}", 0.13, 0.76, 0.13, (sx * 0.56, 0.40, sz * 0.33), dark, bevel=0.02))
        parts.append(add_box(col, f"C_Latch{sx}", 0.10, 0.20, 0.06, (sx * 0.32, 0.63, 0.39), dark, bevel=0.012))
        parts.append(add_box(col, f"C_Handle{sx}", 0.06, 0.07, 0.26, (sx * 0.62, 0.46, 0), dark, bevel=0.012))
    parts.append(add_box(col, "C_Strip", 0.72, 0.05, 0.02, (0, 0.44, 0.37), amber))
    join_objects(parts, "AegisCrate_Hero")
    export_glb(OUT_MODELS / "aegis-crate-hero.glb")


def build_sandbag_wall() -> None:
    clear_scene()
    col = bpy.context.scene.collection
    burlap = make_pbr_mat("SB_Burlap", "burlap", (0.60, 0.52, 0.38, 1), metallic=0.0, roughness=0.92, uv_scale=1.5, normal_str=0.45)
    bags: list[bpy.types.Object] = []
    for row in range(4):
        y = 0.11 + row * 0.205
        n_bags = 5 if row % 2 == 0 else 4
        for i in range(n_bags):
            x = (i - (n_bags - 1) * 0.5) * 0.62
            z = math.sin(x * 0.45) * 0.16 + ((i * 7 + row * 3) % 5 - 2) * 0.015
            rot_y = math.cos(x * 0.45) * 0.18 + ((i * 11 + row) % 3 - 1) * 0.04
            bags.append(add_box(col, f"SB_{row}_{i}", 0.60, 0.21, 0.34, (x, y, z), burlap, rot=(0, rot_y, 0), bevel=0.085, segs=3))
    join_objects(bags, "SandbagWall_Hero")
    export_glb(OUT_MODELS / "sandbag-wall-hero.glb")


def main() -> None:
    decal = generate_vk9_decal_texture()
    build_vk9_rifle(decal)
    build_camp_container()
    build_camp_shelter()
    build_aegis_crate()
    build_sandbag_wall()
    print("[blender-hq] PASS-3 HERO HARD-SURFACE GLBs COMPLETE.", flush=True)


if __name__ == "__main__":
    main()
