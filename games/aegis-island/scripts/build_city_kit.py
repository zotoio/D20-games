#!/usr/bin/env python3
"""
Blender 5.2.1 LTS modular architectural kit builder for the Aegis Living City.
Produces crisp, beveled, cleanly UV-mapped, tri-budgeted GLB modules under
games/aegis-island/public/assets/models/city/

Run in foreground, no splash, never stealing focus:
  /home/andrewv/.local/bin/blender --background --factory-startup --noaudio --python scripts/build_city_kit.py

Assets (all original procedural hard-surface geometry, MIT/CC0 clean):
  1. city-roof-gable.glb      Pitched corrugated-tin gable roof w/ fascia, rafters, ridge cap
  2. city-balcony.glb         Concrete slab balcony w/ corbel brackets, wrought-iron railing & planter
  3. city-awning.glb          Storefront canvas awning w/ iron arms, pleated cloth & scalloped valance
  4. city-water-tank.glb      Rooftop water tank on cross-braced steel lattice legs w/ conical cap & ladder
  5. city-chimney.glb         Stepped masonry chimney w/ twin flue pots, rain cowl & flashing collar
  6. city-market-stall.glb    Timber market stall w/ canopy roof, angled counter, shelves & hanging bar
  7. city-brazier.glb         Forged iron tripod street brazier w/ slatted fire bowl & ember coal mound
  8. city-wreck.glb           Burnt-out island utility vehicle hulk (hollow cabin, hood, arches, bumper)
  9. city-shop-front.glb      Recessed storefront frame w/ jambs, cornice, shutters, door & sign bracket
  10. city-street-lantern.glb Wrought-iron hexagonal hanging market lantern w/ warm glowing glass core
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Vector

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "assets" / "models" / "city"


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name: str, color: tuple[float, float, float], roughness: float = 0.72, metallic: float = 0.0, emission: tuple[float, float, float] | None = None, emission_strength: float = 0.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_box(bm: bmesh.types.BMesh, center: tuple[float, float, float], size: tuple[float, float, float], rot: tuple[float, float, float] = (0, 0, 0), bevel: float = 0.0, mat_idx: int = 0) -> None:
    m = Matrix.Translation(center) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    verts = ret["verts"]
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
        f.material_index = mat_idx
    if bevel > 0.0:
        edges = list({e for f in faces for e in f.edges})
        res = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)
        for f in res.get("faces", []):
            f.material_index = mat_idx


def add_cyl(bm: bmesh.types.BMesh, center: tuple[float, float, float], r_bot: float, r_top: float, depth: float, segs: int = 12, rot: tuple[float, float, float] = (0, 0, 0), mat_idx: int = 0) -> None:
    m = Matrix.Translation(center) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r_bot, radius2=r_top, depth=depth, matrix=m)
    verts = ret["verts"]
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mat_idx


def finalize_and_export(name: str, bm: bmesh.types.BMesh, mats: list[bpy.types.Material]) -> None:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    # Planar box-projection UVs so tiling PBR textures map cleanly in Three.js
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer.data[li].uv = (v.x * 0.5, v.y * 0.5)
            elif ax >= ay:
                uv_layer.data[li].uv = (v.y * 0.5, v.z * 0.5)
            else:
                uv_layer.data[li].uv = (v.x * 0.5, v.z * 0.5)

    for mat in mats:
        mesh.materials.append(mat)

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    # Convert Blender Z-up -> glTF Y-up automatically on export
    out_path = OUT_DIR / f"{name}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    tri_count = sum(max(0, len(p.vertices) - 2) for p in mesh.polygons)
    print(f"  exported {out_path.name:28s} tris={tri_count:5d} size={out_path.stat().st_size:7d}B")
    clear_scene()


# ---------------------------------------------------------------------------
# 1. Pitched corrugated tin gable roof (normalized ~1.0 x 1.0 footprint, Y up in glTF => Z up in Blender)
# ---------------------------------------------------------------------------
def build_roof_gable() -> None:
    bm = bmesh.new()
    m_tin = make_mat("Roof_Tin", (0.46, 0.49, 0.47), roughness=0.58, metallic=0.68)
    m_rust = make_mat("Roof_Rust", (0.45, 0.25, 0.16), roughness=0.78, metallic=0.35)
    m_wood = make_mat("Roof_Timber", (0.30, 0.21, 0.14), roughness=0.86, metallic=0.0)
    m_gable = make_mat("Roof_Gable", (0.64, 0.59, 0.51), roughness=0.88, metallic=0.0)

    # Footprint: X in [-0.54, 0.54] (width with overhang), Y in [-0.54, 0.54] (depth), ridge height = 0.28
    half_x = 0.55
    half_y = 0.54
    ridge_z = 0.27
    slope_len = math.hypot(half_x, ridge_z)
    angle = math.atan2(ridge_z, half_x)

    # Left & right pitched roof planes with corrugated rib strips
    for side in (-1, 1):
        cx = side * half_x * 0.5
        cz = ridge_z * 0.5
        add_box(bm, (cx, 0, cz), (slope_len, half_y * 2.0, 0.032), (0, side * angle, 0), 0.004, 0)
        # Patched corrugated ribs running down-slope
        for k in range(-6, 7):
            ry = k * (half_y * 2.0 / 13.0)
            mi = 1 if (k in (-2, 4) and side == 1) or (k == 1 and side == -1) else 0
            add_box(bm, (cx, ry, cz + 0.02), (slope_len * 0.99, 0.024, 0.018), (0, side * angle, 0), 0.0, mi)
        # Fascia board under eaves
        add_box(bm, (side * half_x, 0, -0.02), (0.03, half_y * 2.0, 0.055), (0, 0, 0), 0.003, 2)
        # Exposed rafter tails
        for k in range(-3, 4):
            add_box(bm, (side * (half_x * 0.93), k * 0.15, -0.015), (0.14, 0.028, 0.032), (0, side * angle, 0), 0.0, 2)

    # Ridge cap
    add_box(bm, (0, 0, ridge_z + 0.028), (0.085, half_y * 2.02, 0.036), (0, 0, 0), 0.006, 1)

    # Front & back triangular gable end walls
    for sy in (-1, 1):
        y = sy * (half_y - 0.04)
        verts = [
            bm.verts.new((-0.5, y - 0.025, 0.0)),
            bm.verts.new((0.5, y - 0.025, 0.0)),
            bm.verts.new((0.0, y - 0.025, ridge_z)),
            bm.verts.new((-0.5, y + 0.025, 0.0)),
            bm.verts.new((0.5, y + 0.025, 0.0)),
            bm.verts.new((0.0, y + 0.025, ridge_z)),
        ]
        faces = [
            (0, 1, 2),
            (5, 4, 3),
            (0, 3, 4, 1),
            (1, 4, 5, 2),
            (2, 5, 3, 0),
        ]
        for idx in faces:
            f = bm.faces.new([verts[i] for i in idx])
            f.material_index = 3
        # Small attic louver vent in gable triangle
        add_box(bm, (0, y + sy * 0.032, ridge_z * 0.42), (0.12, 0.02, 0.08), (0, 0, 0), 0.003, 2)

    finalize_and_export("city-roof-gable", bm, [m_tin, m_rust, m_wood, m_gable])


# ---------------------------------------------------------------------------
# 2. Balcony with corbel brackets, wrought-iron railing & planter
# ---------------------------------------------------------------------------
def build_balcony() -> None:
    bm = bmesh.new()
    m_conc = make_mat("Balc_Concrete", (0.58, 0.56, 0.52), roughness=0.86)
    m_iron = make_mat("Balc_Iron", (0.15, 0.17, 0.18), roughness=0.45, metallic=0.82)
    m_wood = make_mat("Balc_Wood", (0.34, 0.22, 0.13), roughness=0.82)
    m_leaf = make_mat("Balc_Leaf", (0.20, 0.38, 0.16), roughness=0.76)

    # Concrete deck slab (width 3.2m, depth 1.25m, Y=0 is wall attach, projects +Y -> becomes -Z/+Z in glTF)
    add_box(bm, (0, 0.62, 0.0), (3.2, 1.24, 0.16), bevel=0.015, mat_idx=0)
    add_box(bm, (0, 1.23, -0.02), (3.28, 0.08, 0.20), bevel=0.012, mat_idx=0)
    # 3 sculpted support corbels underneath
    for cx in (-1.2, 0.0, 1.2):
        add_box(bm, (cx, 0.45, -0.22), (0.20, 0.90, 0.28), (0.28, 0, 0), 0.012, 0)
        add_box(bm, (cx, 0.14, -0.40), (0.22, 0.28, 0.22), bevel=0.01, mat_idx=0)

    # Wrought-iron top rail, bottom rail & corner posts
    add_box(bm, (0, 1.18, 1.04), (3.16, 0.05, 0.045), bevel=0.008, mat_idx=1)
    add_box(bm, (0, 1.18, 0.20), (3.12, 0.035, 0.03), bevel=0.004, mat_idx=1)
    for sx in (-1, 1):
        add_box(bm, (sx * 1.56, 0.60, 1.04), (0.05, 1.20, 0.045), bevel=0.008, mat_idx=1)
        add_box(bm, (sx * 1.56, 0.60, 0.20), (0.035, 1.16, 0.03), bevel=0.004, mat_idx=1)
        add_box(bm, (sx * 1.56, 1.18, 0.56), (0.055, 0.055, 0.98), bevel=0.006, mat_idx=1)
        add_box(bm, (sx * 1.56, 0.04, 0.56), (0.055, 0.055, 0.98), bevel=0.006, mat_idx=1)
        # Side balusters
        for k in range(1, 5):
            add_cyl(bm, (sx * 1.56, k * 0.23, 0.62), 0.012, 0.012, 0.84, 6, mat_idx=1)
    # Front balusters
    for k in range(-7, 8):
        add_cyl(bm, (k * 0.20, 1.18, 0.62), 0.012, 0.012, 0.84, 6, mat_idx=1)

    # Planter box on railing front with lush green leaves
    add_box(bm, (0.55, 1.24, 0.90), (0.95, 0.22, 0.22), bevel=0.01, mat_idx=2)
    for bx in (0.28, 0.55, 0.82):
        add_box(bm, (bx, 1.26, 1.10), (0.24, 0.22, 0.20), (0.15, 0.1, bx), 0.03, 3)

    finalize_and_export("city-balcony", bm, [m_conc, m_iron, m_wood, m_leaf])


# ---------------------------------------------------------------------------
# 3. Storefront canvas awning with scalloped valance & iron struts
# ---------------------------------------------------------------------------
def build_awning() -> None:
    bm = bmesh.new()
    m_canvas = make_mat("Awning_Canvas", (0.76, 0.34, 0.20), roughness=0.92)
    m_stripe = make_mat("Awning_Stripe", (0.86, 0.80, 0.68), roughness=0.92)
    m_iron = make_mat("Awning_Iron", (0.17, 0.19, 0.21), roughness=0.45, metallic=0.80)

    w = 3.8
    d = 1.65
    # Alternating canvas stripes along sloped awning canopy
    n = 7
    sw = w / n
    for i in range(n):
        x = -w / 2 + (i + 0.5) * sw
        mi = 0 if i % 2 == 0 else 1
        add_box(bm, (x, d * 0.5, 0.28), (sw * 0.995, d * 1.08, 0.035), (-0.34, 0, 0), 0.004, mi)
        # Hanging front valance flap
        add_box(bm, (x, d * 1.02, -0.10), (sw * 0.96, 0.025, 0.24), (0, 0, 0), 0.008, mi)
    # Iron front bar & diagonal support arms
    add_box(bm, (0, d * 1.0, -0.02), (w + 0.06, 0.04, 0.04), bevel=0.005, mat_idx=2)
    for sx in (-1, 1):
        x = sx * (w * 0.48)
        add_cyl(bm, (x, d * 0.46, -0.26), 0.022, 0.022, 1.48, 8, (1.16, 0, 0), 2)
        add_box(bm, (x, 0.02, 0.52), (0.07, 0.05, 0.14), bevel=0.006, mat_idx=2)
        add_box(bm, (x, 0.02, -0.52), (0.07, 0.05, 0.14), bevel=0.006, mat_idx=2)

    finalize_and_export("city-awning", bm, [m_canvas, m_stripe, m_iron])


# ---------------------------------------------------------------------------
# 4. Rooftop water tank on cross-braced steel lattice legs
# ---------------------------------------------------------------------------
def build_water_tank() -> None:
    bm = bmesh.new()
    m_steel = make_mat("Tank_Steel", (0.24, 0.27, 0.29), roughness=0.52, metallic=0.78)
    m_drum = make_mat("Tank_Drum", (0.42, 0.32, 0.24), roughness=0.80, metallic=0.18)
    m_cap = make_mat("Tank_Cap", (0.34, 0.38, 0.40), roughness=0.50, metallic=0.72)

    # 4 sturdy support legs + horizontal ring & diagonal X braces
    leg_h = 2.0
    leg_r = 0.85
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_cyl(bm, (sx * leg_r, sy * leg_r, leg_h * 0.5), 0.065, 0.055, leg_h, 8, (sy * -0.05, sx * 0.05, 0), 0)
            # Foot pad
            add_box(bm, (sx * leg_r, sy * leg_r, 0.04), (0.22, 0.22, 0.08), bevel=0.01, mat_idx=0)
    # Cross braces
    for z in (0.65, 1.35):
        add_box(bm, (0, leg_r, z), (leg_r * 2.0, 0.06, 0.06), mat_idx=0)
        add_box(bm, (0, -leg_r, z), (leg_r * 2.0, 0.06, 0.06), mat_idx=0)
        add_box(bm, (leg_r, 0, z), (0.06, leg_r * 2.0, 0.06), mat_idx=0)
        add_box(bm, (-leg_r, 0, z), (0.06, leg_r * 2.0, 0.06), mat_idx=0)
    # Platform beams
    add_box(bm, (0, 0, leg_h), (2.25, 2.25, 0.14), bevel=0.015, mat_idx=0)
    # Cylindrical wooden/weathered stave tank body + iron hoops
    add_cyl(bm, (0, 0, leg_h + 1.15), 1.08, 1.02, 2.2, 16, mat_idx=1)
    for hz in (leg_h + 0.35, leg_h + 0.90, leg_h + 1.45, leg_h + 1.95):
        add_cyl(bm, (0, 0, hz), 1.09, 1.09, 0.06, 16, mat_idx=0)
    # Conical galvanized roof cap + vent finial
    add_cyl(bm, (0, 0, leg_h + 2.55), 1.24, 0.06, 0.68, 16, mat_idx=2)
    add_cyl(bm, (0, 0, leg_h + 2.98), 0.05, 0.04, 0.25, 8, mat_idx=0)
    # Vertical access ladder
    for sx in (-0.18, 0.18):
        add_box(bm, (sx, 1.14, leg_h + 0.6), (0.04, 0.04, 3.6), mat_idx=0)
    for rz in range(10):
        add_cyl(bm, (0, 1.14, 0.4 + rz * 0.35), 0.018, 0.018, 0.36, 6, (0, math.pi / 2, 0), 0)
    # Overflow downpipe
    add_cyl(bm, (0.98, 0.22, leg_h * 0.55), 0.05, 0.05, leg_h * 1.15, 8, mat_idx=2)

    finalize_and_export("city-water-tank", bm, [m_steel, m_drum, m_cap])


# ---------------------------------------------------------------------------
# 5. Weathered masonry chimney with twin flue pots & rain cowl
# ---------------------------------------------------------------------------
def build_chimney() -> None:
    bm = bmesh.new()
    m_brick = make_mat("Chim_Brick", (0.48, 0.27, 0.20), roughness=0.88)
    m_cap = make_mat("Chim_Cap", (0.50, 0.48, 0.44), roughness=0.82)
    m_flue = make_mat("Chim_Flue", (0.22, 0.22, 0.23), roughness=0.58, metallic=0.65)

    # Base flashing plinth
    add_box(bm, (0, 0, 0.14), (1.18, 0.88, 0.28), bevel=0.02, mat_idx=1)
    # Main brick stack
    add_box(bm, (0, 0, 1.32), (0.96, 0.68, 2.2), bevel=0.02, mat_idx=0)
    # Stepped stone crown corbel
    add_box(bm, (0, 0, 2.48), (1.10, 0.80, 0.16), bevel=0.018, mat_idx=1)
    add_box(bm, (0, 0, 2.66), (1.18, 0.88, 0.20), bevel=0.018, mat_idx=1)
    # Twin flue pots + metal rain cowl
    for sx in (-0.25, 0.25):
        add_cyl(bm, (sx, 0, 2.96), 0.16, 0.13, 0.44, 10, mat_idx=0)
        add_cyl(bm, (sx, 0, 3.20), 0.17, 0.17, 0.06, 10, mat_idx=2)
        add_cyl(bm, (sx, 0, 3.36), 0.22, 0.05, 0.14, 10, mat_idx=2)

    finalize_and_export("city-chimney", bm, [m_brick, m_cap, m_flue])


# ---------------------------------------------------------------------------
# 6. Market stall with pitched canvas canopy, counter, shelves & produce crates
# ---------------------------------------------------------------------------
def build_market_stall() -> None:
    bm = bmesh.new()
    m_wood = make_mat("Stall_Wood", (0.38, 0.26, 0.16), roughness=0.84)
    m_cloth_a = make_mat("Stall_ClothA", (0.78, 0.56, 0.22), roughness=0.92)
    m_cloth_b = make_mat("Stall_ClothB", (0.86, 0.80, 0.66), roughness=0.92)
    m_crate = make_mat("Stall_Crate", (0.48, 0.35, 0.21), roughness=0.86)
    m_prod1 = make_mat("Stall_Citrus", (0.88, 0.44, 0.10), roughness=0.68)
    m_prod2 = make_mat("Stall_Greens", (0.24, 0.48, 0.16), roughness=0.72)

    # 4 corner timber posts (taller in back, shorter in front for sloped canopy)
    w, d = 3.2, 2.0
    for sx in (-1, 1):
        add_box(bm, (sx * (w / 2 - 0.08), -d / 2 + 0.08, 1.38), (0.09, 0.09, 2.76), bevel=0.008, mat_idx=0)
        add_box(bm, (sx * (w / 2 - 0.08), d / 2 - 0.08, 1.16), (0.09, 0.09, 2.32), bevel=0.008, mat_idx=0)
        # Side brace & roof rafter
        add_box(bm, (sx * (w / 2 - 0.08), 0, 2.54), (0.08, d + 0.48, 0.08), (-0.21, 0, 0), 0.006, 0)
        add_box(bm, (sx * (w / 2 - 0.08), 0, 0.90), (0.06, d - 0.18, 0.08), bevel=0.005, mat_idx=0)
    # Cross beams
    add_box(bm, (0, -d / 2 + 0.08, 2.72), (w, 0.08, 0.08), bevel=0.006, mat_idx=0)
    add_box(bm, (0, d / 2 - 0.08, 2.30), (w, 0.08, 0.08), bevel=0.006, mat_idx=0)

    # Striped cloth canopy + front valance
    n = 6
    sw = (w + 0.36) / n
    for i in range(n):
        x = -(w + 0.36) / 2 + (i + 0.5) * sw
        mi = 1 if i % 2 == 0 else 2
        add_box(bm, (x, 0.04, 2.60), (sw * 0.99, d + 0.58, 0.04), (-0.21, 0, 0), 0.005, mi)
        add_box(bm, (x, d / 2 + 0.28, 2.22), (sw * 0.96, 0.025, 0.24), bevel=0.006, mat_idx=mi)

    # Front counter body + tabletop plank overhang
    add_box(bm, (0, 0.48, 0.44), (w - 0.18, 0.72, 0.88), bevel=0.012, mat_idx=0)
    add_box(bm, (0, 0.50, 0.91), (w - 0.06, 0.86, 0.07), bevel=0.01, mat_idx=3)
    # Back display shelf
    add_box(bm, (0, -0.72, 1.15), (w - 0.24, 0.42, 0.06), bevel=0.008, mat_idx=3)
    add_box(bm, (0, -0.72, 1.68), (w - 0.24, 0.36, 0.06), bevel=0.008, mat_idx=3)

    # Produce crates sitting on counter filled with citrus & greens
    for cx, mi in [(-0.95, 4), (-0.28, 5), (0.38, 4), (1.02, 5)]:
        add_box(bm, (cx, 0.52, 1.04), (0.56, 0.44, 0.20), (0.14, 0, 0), 0.008, 3)
        for dx in (-0.14, 0.0, 0.14):
            for dy in (-0.08, 0.08):
                add_cyl(bm, (cx + dx, 0.52 + dy, 1.16), 0.07, 0.06, 0.09, 8, mat_idx=mi)

    finalize_and_export("city-market-stall", bm, [m_wood, m_cloth_a, m_cloth_b, m_crate, m_prod1, m_prod2])


# ---------------------------------------------------------------------------
# 7. Forged iron tripod street brazier w/ glowing ember coal mound
# ---------------------------------------------------------------------------
def build_brazier() -> None:
    bm = bmesh.new()
    m_iron = make_mat("Braz_Iron", (0.14, 0.14, 0.15), roughness=0.58, metallic=0.82)
    m_coal = make_mat("Braz_Coal", (0.10, 0.06, 0.04), roughness=0.92, emission=(1.0, 0.28, 0.04), emission_strength=3.2)

    # Heavy circular base ring
    add_cyl(bm, (0, 0, 0.03), 0.42, 0.40, 0.06, 12, mat_idx=0)
    # 3 forged legs angling up to fire bowl
    for i in range(3):
        a = i * (2.0 * math.pi / 3.0)
        x = math.cos(a) * 0.30
        y = math.sin(a) * 0.30
        add_box(bm, (x, y, 0.46), (0.06, 0.06, 0.92), (0, -0.18 * math.cos(a), a), 0.008, 0)
    # Slatted fire basket bowl
    add_cyl(bm, (0, 0, 0.72), 0.34, 0.46, 0.14, 12, mat_idx=0)
    for i in range(12):
        a = i * (2.0 * math.pi / 12.0)
        add_box(bm, (math.cos(a) * 0.45, math.sin(a) * 0.45, 0.94), (0.032, 0.055, 0.42), (0, 0.24, a), 0.004, 0)
    # Upper rim hoop
    add_cyl(bm, (0, 0, 1.12), 0.52, 0.50, 0.05, 14, mat_idx=0)
    # Glowing ember coal mound inside basket
    add_cyl(bm, (0, 0, 0.88), 0.36, 0.22, 0.26, 10, mat_idx=1)

    finalize_and_export("city-brazier", bm, [m_iron, m_coal])


# ---------------------------------------------------------------------------
# 8. Salvaged / burnt-out island utility vehicle hulk
# ---------------------------------------------------------------------------
def build_wreck() -> None:
    bm = bmesh.new()
    m_rust = make_mat("Wreck_Body", (0.28, 0.20, 0.16), roughness=0.78, metallic=0.42)
    m_char = make_mat("Wreck_Char", (0.11, 0.10, 0.10), roughness=0.90, metallic=0.25)
    m_rubber = make_mat("Wreck_Tire", (0.08, 0.08, 0.08), roughness=0.94)
    m_rim = make_mat("Wreck_Rim", (0.36, 0.34, 0.32), roughness=0.52, metallic=0.78)

    # Chassis floor pan & front/rear bumpers
    add_box(bm, (0, 0, 0.46), (1.76, 4.15, 0.22), bevel=0.04, mat_idx=1)
    add_box(bm, (0, 2.15, 0.44), (1.84, 0.18, 0.20), bevel=0.03, mat_idx=1)
    add_box(bm, (0, -2.12, 0.44), (1.84, 0.18, 0.20), bevel=0.03, mat_idx=1)
    # Sculpted body sides, hood & trunk
    add_box(bm, (0, 1.32, 0.78), (1.78, 1.48, 0.46), (-0.06, 0, 0), 0.06, 0)
    add_box(bm, (0, -1.36, 0.80), (1.78, 1.38, 0.48), bevel=0.06, mat_idx=0)
    for sx in (-1, 1):
        # Lower door panels flanking hollow cabin
        add_box(bm, (sx * 0.82, -0.02, 0.76), (0.16, 1.42, 0.44), bevel=0.03, mat_idx=0)
        # Windshield A-pillars, B-pillars, C-pillars
        add_box(bm, (sx * 0.76, 0.62, 1.24), (0.08, 0.10, 0.62), (0.48, 0, 0), 0.01, 1)
        add_box(bm, (sx * 0.78, -0.06, 1.24), (0.07, 0.08, 0.56), bevel=0.008, mat_idx=1)
        add_box(bm, (sx * 0.76, -0.78, 1.24), (0.10, 0.16, 0.60), (-0.42, 0, 0), 0.012, 0)
    # Slightly buckled burnt roof panel
    add_box(bm, (0, -0.10, 1.50), (1.56, 1.32, 0.09), (0.03, -0.04, 0), 0.025, 1)
    # Headlight bezels
    for sx in (-0.64, 0.64):
        add_cyl(bm, (sx, 2.06, 0.76), 0.11, 0.11, 0.08, 10, (math.pi / 2, 0, 0), 3)
    # 4 flat scorched wheels + steel rims
    for sx in (-0.88, 0.88):
        for sy in (-1.30, 1.32):
            add_cyl(bm, (sx, sy, 0.34), 0.36, 0.36, 0.24, 14, (0, math.pi / 2, 0), 2)
            add_cyl(bm, (sx * 1.03, sy, 0.34), 0.20, 0.20, 0.25, 10, (0, math.pi / 2, 0), 3)

    finalize_and_export("city-wreck", bm, [m_rust, m_char, m_rubber, m_rim])


# ---------------------------------------------------------------------------
# 9. Modular recessed storefront facade frame
# ---------------------------------------------------------------------------
def build_shop_front() -> None:
    bm = bmesh.new()
    m_trim = make_mat("Shop_Trim", (0.28, 0.24, 0.20), roughness=0.78)
    m_wall = make_mat("Shop_Wall", (0.62, 0.56, 0.48), roughness=0.88)
    m_shutter = make_mat("Shop_Shutter", (0.22, 0.36, 0.34), roughness=0.76)
    m_iron = make_mat("Shop_Iron", (0.14, 0.16, 0.18), roughness=0.45, metallic=0.82)

    w, h = 5.4, 3.8
    # Outer plaster surround frame (left, right, header lintel, lower sill)
    add_box(bm, (-w / 2 + 0.30, 0.0, h / 2), (0.60, 0.48, h), bevel=0.02, mat_idx=1)
    add_box(bm, (w / 2 - 0.30, 0.0, h / 2), (0.60, 0.48, h), bevel=0.02, mat_idx=1)
    add_box(bm, (0.0, 0.0, h - 0.34), (w, 0.50, 0.68), bevel=0.02, mat_idx=1)
    add_box(bm, (0.0, 0.08, h - 0.04), (w + 0.26, 0.64, 0.18), bevel=0.015, mat_idx=0)
    # Recessed lower wainscot knee wall under shop window
    add_box(bm, (-0.55, 0.0, 0.46), (3.0, 0.40, 0.92), bevel=0.015, mat_idx=0)
    add_box(bm, (-0.55, 0.16, 0.94), (3.12, 0.32, 0.09), bevel=0.012, mat_idx=0)
    # Mullion divider between shop window and recessed door frame
    add_box(bm, (1.02, 0.0, 1.56), (0.16, 0.44, 3.12), bevel=0.012, mat_idx=0)
    add_box(bm, (-0.55, 0.04, 2.02), (0.06, 0.12, 2.16), bevel=0.006, mat_idx=0)
    # Hinged weathered shutters flanking shop window
    add_box(bm, (-2.30, 0.28, 2.02), (0.48, 0.06, 2.10), (0, 0, 0.12), 0.008, 2)
    add_box(bm, (1.08, 0.28, 2.02), (0.34, 0.06, 2.10), (0, 0, -0.18), 0.008, 2)
    # Projecting wrought-iron hanging sign bracket
    add_box(bm, (-2.25, 0.56, 3.15), (0.06, 1.15, 0.06), bevel=0.006, mat_idx=3)
    add_box(bm, (-2.25, 0.36, 2.98), (0.04, 0.72, 0.04), (0.58, 0, 0), 0.004, 3)

    finalize_and_export("city-shop-front", bm, [m_trim, m_wall, m_shutter, m_iron])


# ---------------------------------------------------------------------------
# 10. Hanging wrought-iron market lantern
# ---------------------------------------------------------------------------
def build_street_lantern() -> None:
    bm = bmesh.new()
    m_iron = make_mat("Lant_Iron", (0.12, 0.13, 0.14), roughness=0.48, metallic=0.84)
    m_glow = make_mat("Lant_Glow", (1.0, 0.76, 0.38), roughness=0.2, emission=(1.0, 0.72, 0.30), emission_strength=5.5)

    # Top hanging chain link & conical rain hood
    add_cyl(bm, (0, 0, 0.30), 0.02, 0.02, 0.22, 6, mat_idx=0)
    add_cyl(bm, (0, 0, 0.14), 0.22, 0.05, 0.14, 6, mat_idx=0)
    # Hexagonal glowing warm glass core
    add_cyl(bm, (0, 0, -0.04), 0.11, 0.13, 0.26, 6, mat_idx=1)
    # Cage vertical bars & bottom finial
    for i in range(6):
        a = i * (2.0 * math.pi / 6.0)
        add_box(bm, (math.cos(a) * 0.14, math.sin(a) * 0.14, -0.04), (0.018, 0.018, 0.28), mat_idx=0)
    add_cyl(bm, (0, 0, -0.20), 0.15, 0.04, 0.10, 6, mat_idx=0)

    finalize_and_export("city-street-lantern", bm, [m_iron, m_glow])


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    print(f"Building 10 modular city GLBs into {OUT_DIR} ...")
    clear_scene()
    build_roof_gable()
    build_balcony()
    build_awning()
    build_water_tank()
    build_chimney()
    build_market_stall()
    build_brazier()
    build_wreck()
    build_shop_front()
    build_street_lantern()
    print("Done building all city kit GLBs!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
