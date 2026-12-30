#!/usr/bin/env python3
"""Headless Blender cleanup for TRELLIS weapon meshes.

Orients each mesh into Aegis weapon space (Blender: muzzle +Y, up +Z),
decimates to the Ultra budget, unwraps, projects the concept sheet into
PBR maps, splits a magazine and slide, and exports Draco GLBs.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

SCRATCH = Path("/var/tmp/fps-viewmodel-comfyui")
MESH_DIR = SCRATCH / "meshes"
CONCEPT_DIR = SCRATCH / "concepts"
OUT_DIR = SCRATCH / "clean"
PREVIEW_DIR = SCRATCH / "previews"
OUT_DIR.mkdir(parents=True, exist_ok=True)
PREVIEW_DIR.mkdir(parents=True, exist_ok=True)

# Match the current hero lengths so sockets, ADS, and coverage stay in family.
WEAPONS = {
    "rifle": {
        "length": 0.871,
        "mag": "VK9_Mag",
        "slide": "VK9_Slide",
        "body": "VK9_Body",
        "mat": "Mat_gun_rifle_Gunmetal",
        "hero": "vk9-rifle-hero.glb",
        "lod": "vk9-rifle-lod1.glb",
        "target_tris": 14000,
    },
    "scatter": {
        "length": 0.950,
        "mag": "Scatter_Mag",
        "slide": "Scatter_Slide",
        "body": "Scatter_Body",
        "mat": "Mat_gun_scatter_Gunmetal",
        "hero": "breaker-scatter-hero.glb",
        "lod": "breaker-scatter-lod1.glb",
        "target_tris": 14000,
    },
    "rail": {
        "length": 1.246,
        "mag": "Rail_Mag",
        "slide": "Rail_Slide",
        "body": "Rail_Body",
        "mat": "Mat_gun_rail_Gunmetal",
        "hero": "longshore-rail-hero.glb",
        "lod": "longshore-rail-lod1.glb",
        "target_tris": 15000,
    },
    "arc": {
        "length": 0.854,
        "mag": "Arc_Mag",
        "slide": "Arc_Slide",
        "body": "Arc_Body",
        "mat": "Mat_gun_arc_Gunmetal",
        "hero": "kiln-arc-hero.glb",
        "lod": "kiln-arc-lod1.glb",
        "target_tris": 14000,
    },
}

TEX = 2048


def reset() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mesh_objects() -> list[bpy.types.Object]:
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def join_meshes() -> bpy.types.Object:
    objs = mesh_objects()
    if not objs:
        raise RuntimeError("no mesh")
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def world_verts(obj: bpy.types.Object) -> np.ndarray:
    mesh = obj.data
    n = len(mesh.vertices)
    co = np.empty(n * 3, dtype=np.float64)
    mesh.vertices.foreach_get("co", co)
    co = co.reshape(n, 3)
    mw = np.array(obj.matrix_world, dtype=np.float64)
    homo = np.concatenate([co, np.ones((n, 1))], axis=1)
    return (homo @ mw.T)[:, :3]


def apply_matrix(obj: bpy.types.Object, mat: Matrix) -> None:
    obj.matrix_world = mat @ obj.matrix_world
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def orient(obj: bpy.types.Object) -> None:
    verts = world_verts(obj)
    mins = verts.min(axis=0)
    maxs = verts.max(axis=0)
    size = maxs - mins
    axis = int(np.argmax(size))
    # Rotate the long axis onto +Y.
    if axis == 0:
        apply_matrix(obj, Matrix.Rotation(math.radians(90.0), 4, "Z"))
    elif axis == 2:
        apply_matrix(obj, Matrix.Rotation(math.radians(-90.0), 4, "X"))

    verts = world_verts(obj)
    mins = verts.min(axis=0)
    maxs = verts.max(axis=0)
    length = maxs[1] - mins[1]
    # Thinner end is the muzzle. Sample a slab at each end.
    def slab_radius(y0: float, y1: float) -> float:
        sel = verts[(verts[:, 1] >= y0) & (verts[:, 1] <= y1)]
        if len(sel) < 8:
            return 1e9
        c = sel[:, [0, 2]].mean(axis=0)
        return float(np.linalg.norm(sel[:, [0, 2]] - c, axis=1).mean())

    r_lo = slab_radius(mins[1], mins[1] + length * 0.08)
    r_hi = slab_radius(maxs[1] - length * 0.08, maxs[1])
    if r_hi > r_lo:
        # Muzzle is the thin end; we want it at +Y, so flip if the thin end is at -Y... 
        # r_hi > r_lo means +Y end is thicker, so muzzle is at -Y. Flip 180 around Z.
        apply_matrix(obj, Matrix.Rotation(math.radians(180.0), 4, "Z"))

    # Roll around Y so the magazine hangs toward -Z.
    best_score = -1e18
    best_deg = 0
    base = obj.matrix_world.copy()
    for deg in range(0, 360, 15):
        obj.matrix_world = Matrix.Rotation(math.radians(deg), 4, "Y") @ base
        bpy.context.view_layer.update()
        verts = world_verts(obj)
        mins = verts.min(axis=0)
        maxs = verts.max(axis=0)
        length = maxs[1] - mins[1]
        y0 = mins[1] + length * 0.28
        y1 = mins[1] + length * 0.72
        band = verts[(verts[:, 1] >= y0) & (verts[:, 1] <= y1)]
        if len(band) < 16:
            continue
        z = band[:, 2]
        low = float(np.percentile(z, 4))
        high = float(np.percentile(z, 96))
        barrel_z = float(np.median(z))
        hang = barrel_z - low
        rise = high - barrel_z
        score = hang * 2.2 + rise * 0.6 - abs(float(np.median(band[:, 0]))) * 0.4
        if score > best_score:
            best_score = score
            best_deg = deg
    obj.matrix_world = base
    bpy.context.view_layer.update()
    if best_deg:
        apply_matrix(obj, Matrix.Rotation(math.radians(best_deg), 4, "Y"))
    else:
        apply_matrix(obj, Matrix.Identity(4))

    # If the optic ended up below the mag, flip 180 around Y.
    verts = world_verts(obj)
    mins = verts.min(axis=0)
    maxs = verts.max(axis=0)
    length = maxs[1] - mins[1]
    y0 = mins[1] + length * 0.30
    y1 = mins[1] + length * 0.70
    band = verts[(verts[:, 1] >= y0) & (verts[:, 1] <= y1)]
    if len(band):
        barrel_z = float(np.median(band[:, 2]))
        if (barrel_z - float(band[:, 2].min())) < (float(band[:, 2].max()) - barrel_z) * 0.55:
            apply_matrix(obj, Matrix.Rotation(math.radians(180.0), 4, "Y"))


def scale_and_pivot(obj: bpy.types.Object, length: float) -> dict[str, float]:
    verts = world_verts(obj)
    mins = verts.min(axis=0)
    maxs = verts.max(axis=0)
    cur = float(maxs[1] - mins[1])
    s = length / max(cur, 1e-6)
    apply_matrix(obj, Matrix.Scale(s, 4))
    verts = world_verts(obj)
    mins = verts.min(axis=0)
    maxs = verts.max(axis=0)
    # Place the receiver origin like the current heroes: barrel near Z=0.014,
    # stock behind the origin, muzzle forward.
    y_span = float(maxs[1] - mins[1])
    # Current rifle: stock at Y=-0.326, muzzle at Y=0.545, so origin is 37% from stock.
    origin_y = float(mins[1] + y_span * 0.37)
    barrel = verts[(verts[:, 1] > origin_y) & (verts[:, 1] < origin_y + y_span * 0.25)]
    barrel_z = float(np.median(barrel[:, 2])) if len(barrel) else float((mins[2] + maxs[2]) * 0.5)
    barrel_x = float(np.median(verts[:, 0]))
    apply_matrix(obj, Matrix.Translation(Vector((-barrel_x, -origin_y, -barrel_z + 0.014))))
    verts = world_verts(obj)
    mins = verts.min(axis=0)
    maxs = verts.max(axis=0)
    return {
        "min": [float(v) for v in mins],
        "max": [float(v) for v in maxs],
        "muzzle": [0.0, float(maxs[1]), 0.014],
    }


def tris_of(obj: bpy.types.Object) -> int:
    mesh = obj.data
    mesh.calc_loop_triangles()
    return len(mesh.loop_triangles)


def cleanup_mesh(obj: bpy.types.Object, target_tris: int) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    # Keep the TRELLIS silhouette. A light smooth only knocks down speckles.
    smooth = obj.modifiers.new("Smooth", "SMOOTH")
    smooth.factor = 0.25
    smooth.iterations = 2
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    current = tris_of(obj)
    if current > target_tris:
        dec = obj.modifiers.new("Decimate", "DECIMATE")
        dec.ratio = max(0.08, target_tris / current)
        bpy.ops.object.modifier_apply(modifier=dec.name)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.00015)
    bpy.ops.mesh.delete_loose()
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.012)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth()


def load_concept(path: Path) -> np.ndarray:
    img = bpy.data.images.load(str(path))
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, img.channels)
    bpy.data.images.remove(img)
    rgb = px[:, :, :3]
    # Concept muzzle points left; our mesh muzzle is +Y. Flip so stock is -Y / left of projection? 
    # We'll project from +X looking toward -X, with +Y to the right of the image after mapping.
    return rgb


def concept_bounds(concept: np.ndarray) -> tuple[int, int, int, int]:
    lum = concept.mean(axis=2)
    mask = lum < 0.78
    rows = np.where(mask.any(axis=1))[0]
    cols = np.where(mask.any(axis=0))[0]
    if len(rows) < 4 or len(cols) < 4:
        return 0, concept.shape[0] - 1, 0, concept.shape[1] - 1
    return int(rows[0]), int(rows[-1]), int(cols[0]), int(cols[-1])


def sample_concept(concept: np.ndarray, bounds: tuple[int, int, int, int], pts: np.ndarray, mins: np.ndarray, maxs: np.ndarray) -> np.ndarray:
    y0, y1, x0, x1 = bounds
    ty = (pts[:, 1] - mins[1]) / max(1e-6, maxs[1] - mins[1])
    tz = (pts[:, 2] - mins[2]) / max(1e-6, maxs[2] - mins[2])
    ix = np.clip(np.rint(x1 - ty * (x1 - x0)).astype(np.int32), 0, concept.shape[1] - 1)
    iy = np.clip(np.rint(y0 + tz * (y1 - y0)).astype(np.int32), 0, concept.shape[0] - 1)
    return concept[iy, ix]


def raster_uv(obj: bpy.types.Object, fill) -> np.ndarray:
    """Fill a TEX atlas. `fill(points, normals)` returns RGB for each covered texel."""
    mesh = obj.data
    mesh.calc_loop_triangles()
    uv_layer = mesh.uv_layers.active.data
    verts = world_verts(obj)
    atlas = np.zeros((TEX, TEX, 3), dtype=np.float32)
    atlas[:] = (0.18, 0.19, 0.20)
    covered = np.zeros((TEX, TEX), dtype=bool)
    for tri in mesh.loop_triangles:
        uvs = np.array([[uv_layer[li].uv.x, uv_layer[li].uv.y] for li in tri.loops], dtype=np.float64)
        pts = verts[list(tri.vertices)]
        pix = uvs * (TEX - 1)
        minx = max(0, int(math.floor(pix[:, 0].min())))
        maxx = min(TEX - 1, int(math.ceil(pix[:, 0].max())))
        miny = max(0, int(math.floor(pix[:, 1].min())))
        maxy = min(TEX - 1, int(math.ceil(pix[:, 1].max())))
        if maxx < minx or maxy < miny:
            continue
        ax, ay = pix[0]
        bx, by = pix[1]
        cx, cy = pix[2]
        denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(denom) < 1e-8:
            continue
        xs = np.arange(minx, maxx + 1)
        ys = np.arange(miny, maxy + 1)
        grid_x, grid_y = np.meshgrid(xs, ys)
        w0 = ((by - cy) * (grid_x - cx) + (cx - bx) * (grid_y - cy)) / denom
        w1 = ((cy - ay) * (grid_x - cx) + (ax - cx) * (grid_y - cy)) / denom
        w2 = 1.0 - w0 - w1
        mask = (w0 >= -0.01) & (w1 >= -0.01) & (w2 >= -0.01)
        if not mask.any():
            continue
        ww0 = w0[mask][:, None]
        ww1 = w1[mask][:, None]
        ww2 = w2[mask][:, None]
        points = pts[0] * ww0 + pts[1] * ww1 + pts[2] * ww2
        e1 = pts[1] - pts[0]
        e2 = pts[2] - pts[0]
        normal = np.cross(e1, e2)
        ln = np.linalg.norm(normal)
        normal = normal / ln if ln > 1e-10 else np.array([0.0, 0.0, 1.0])
        rgb = fill(points, normal)
        atlas[grid_y[mask], grid_x[mask]] = rgb
        covered[grid_y[mask], grid_x[mask]] = True
    # Dilate once so UV seams do not show the clear colour.
    for _ in range(2):
        up = np.roll(atlas, 1, axis=0)
        down = np.roll(atlas, -1, axis=0)
        left = np.roll(atlas, 1, axis=1)
        right = np.roll(atlas, -1, axis=1)
        grow = (~covered) & (
            np.roll(covered, 1, axis=0) | np.roll(covered, -1, axis=0) | np.roll(covered, 1, axis=1) | np.roll(covered, -1, axis=1)
        )
        atlas[grow] = (up + down + left + right)[grow] / 4.0
        covered |= grow
    return atlas


def project_albedo(obj: bpy.types.Object, concept: np.ndarray) -> np.ndarray:
    verts = world_verts(obj)
    mins = verts.min(axis=0)
    maxs = verts.max(axis=0)
    bounds = concept_bounds(concept)

    def fill(points: np.ndarray, _normal: np.ndarray) -> np.ndarray:
        sampled = sample_concept(concept, bounds, points, mins, maxs)
        lum = sampled.mean(axis=1)
        sat = sampled.max(axis=1) - sampled.min(axis=1)
        backdrop = (lum > 0.74) & (sat < 0.08)
        height = (points[:, 2] - mins[2]) / max(1e-6, maxs[2] - mins[2])
        fallback = np.zeros_like(sampled)
        olive = height < 0.42
        fallback[olive] = (0.22, 0.25, 0.18)
        fallback[~olive] = (0.16, 0.17, 0.18)
        sampled[backdrop] = fallback[backdrop]
        return sampled

    return raster_uv(obj, fill)


def make_normal(obj: bpy.types.Object) -> np.ndarray:
    """Flat tangent-space normal. Mesh normals carry the form; a bad object-space
    map in the tangent slot made the shaded gun disappear."""
    del obj
    atlas = np.zeros((TEX, TEX, 3), dtype=np.float32)
    atlas[:] = (0.5, 0.5, 1.0)
    return atlas


def make_orm(albedo: np.ndarray) -> np.ndarray:
    lum = albedo.mean(axis=2)
    orm = np.zeros((TEX, TEX, 3), dtype=np.float32)
    # R = AO, G = roughness, B = metalness. Olive furniture is less metallic.
    olive = (albedo[:, :, 1] > albedo[:, :, 2] + 0.02) & (albedo[:, :, 1] > 0.18)
    orm[:, :, 0] = 0.92
    orm[:, :, 1] = np.where(olive, 0.52, 0.34)
    orm[:, :, 2] = np.where(olive, 0.18, 0.72)
    # Dark recesses read rougher and less metallic.
    dark = lum < 0.12
    orm[:, :, 1] = np.where(dark, 0.62, orm[:, :, 1])
    orm[:, :, 2] = np.where(dark, 0.35, orm[:, :, 2])
    return orm


def save_image(name: str, rgb: np.ndarray, path: Path, non_color: bool) -> bpy.types.Image:
    img = bpy.data.images.new(name, TEX, TEX, alpha=False)
    rgba = np.ones((TEX, TEX, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    # Blender image rows start at the bottom.
    img.pixels = rgba.reshape(-1).tolist()
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    # Saving after switching to Non-Color wrote black PNGs in Blender 5.2.
    img.save()
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    return img


def assign_material(obj: bpy.types.Object, mat_name: str, albedo: bpy.types.Image, normal: bpy.types.Image, orm: bpy.types.Image) -> None:
    mat = bpy.data.materials.new(mat_name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tex_a = nt.nodes.new("ShaderNodeTexImage")
    tex_n = nt.nodes.new("ShaderNodeTexImage")
    tex_o = nt.nodes.new("ShaderNodeTexImage")
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    tex_a.image = albedo
    tex_n.image = normal
    tex_o.image = orm
    tex_n.image.colorspace_settings.name = "Non-Color"
    tex_o.image.colorspace_settings.name = "Non-Color"
    nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(tex_o.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def split_region(obj: bpy.types.Object, name: str, predicate) -> bpy.types.Object | None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    chosen = [f for f in bm.faces if predicate(f.calc_center_median())]
    if len(chosen) < 12:
        bm.free()
        print(f"[clean] mag split skipped, only {len(chosen)} faces")
        return None
    mag_mesh = bpy.data.meshes.new(name)
    mag_bm = bmesh.new()
    src_uv = bm.loops.layers.uv.active
    dst_uv = mag_bm.loops.layers.uv.new("UVMap")
    vert_map = {}
    for face in chosen:
        verts = []
        for v in face.verts:
            if v.index not in vert_map:
                vert_map[v.index] = mag_bm.verts.new(v.co)
            verts.append(vert_map[v.index])
        try:
            new_face = mag_bm.faces.new(verts)
        except ValueError:
            continue
        if src_uv is not None:
            for src_loop, dst_loop in zip(face.loops, new_face.loops):
                dst_loop[dst_uv].uv = src_loop[src_uv].uv
    mag_bm.to_mesh(mag_mesh)
    mag_bm.free()
    bmesh.ops.delete(bm, geom=chosen, context="FACES")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    mag_obj = bpy.data.objects.new(name, mag_mesh)
    bpy.context.scene.collection.objects.link(mag_obj)
    if obj.data.materials:
        mag_obj.data.materials.append(obj.data.materials[0])
    print(f"[clean] split {name}: {len(chosen)} faces")
    return mag_obj


def add_empty(name: str, loc: tuple[float, float, float]) -> bpy.types.Object:
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.location = loc
    bpy.context.scene.collection.objects.link(empty)
    return empty


def sockets_for(obj: bpy.types.Object) -> dict[str, tuple[float, float, float]]:
    verts = world_verts(obj)
    mins = verts.min(axis=0)
    maxs = verts.max(axis=0)
    # Mag: lowest cluster in the receiver half.
    low = verts[verts[:, 2] < np.percentile(verts[:, 2], 12)]
    if len(low) < 8:
        low = verts
    mag = low.mean(axis=0)
    # Pistol grip: the low cluster immediately behind the magazine.
    # Averaging every rear vertex pulls the socket onto the stock.
    grip_band = verts[(verts[:, 1] < mag[1] - 0.02) & (verts[:, 1] > mag[1] - 0.16) & (verts[:, 2] < -0.05)]
    if len(grip_band) < 8:
        grip_band = verts[(verts[:, 1] < mag[1] - 0.01) & (verts[:, 2] < -0.04)]
    grip = grip_band.mean(axis=0) if len(grip_band) else np.array([0.03, -0.07, -0.10])
    # Foregrip: underside of the handguard, forward of the mag.
    fore_band = verts[(verts[:, 1] > mag[1] + 0.06) & (verts[:, 1] < maxs[1] - 0.12) & (verts[:, 2] < 0.02)]
    if len(fore_band) < 8:
        fore_band = verts[verts[:, 1] > 0.12]
    fore = fore_band.mean(axis=0) if len(fore_band) else np.array([-0.02, 0.20, -0.04])
    muzzle = np.array([0.0, float(maxs[1]) - 0.01, 0.014])
    slide = np.array([0.028, float(grip[1]) + 0.02, 0.034])
    return {
        "mag": (float(mag[0]), float(mag[1]), float(mag[2])),
        "grip_r": (0.034, float(grip[1]), float(min(grip[2], -0.06))),
        "grip_l": (-0.026, float(fore[1]), float(min(fore[2], -0.03))),
        "muzzle": (float(muzzle[0]), float(muzzle[1]), float(muzzle[2])),
        "slide": (float(slide[0]), float(slide[1]), float(slide[2])),
        "sight": (0.0, 0.02, float(maxs[2]) - 0.01),
    }


def make_slide(name: str, loc: tuple[float, float, float], mat: bpy.types.Material) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    slide = bpy.context.view_layer.objects.active
    slide.name = name
    slide.scale = (0.012, 0.028, 0.010)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    slide.data.materials.append(mat)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.02)
    bpy.ops.object.mode_set(mode="OBJECT")
    return slide


def export_glb(path: Path, quality: int) -> None:
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=quality,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )


def render_preview(path: Path) -> None:
    objs = mesh_objects()
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            mins = Vector((min(mins.x, w.x), min(mins.y, w.y), min(mins.z, w.z)))
            maxs = Vector((max(maxs.x, w.x), max(maxs.y, w.y), max(maxs.z, w.z)))
    center = (mins + maxs) / 2
    size = maxs - mins
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = max(size) * 1.25
    cam = bpy.data.objects.new("cam", cam_data)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    cam.location = center + Vector((max(size) * 2.0, 0.0, 0.0))
    cam.rotation_euler = (math.radians(90.0), 0.0, math.radians(90.0))
    light_data = bpy.data.lights.new("key", "SUN")
    light = bpy.data.objects.new("key", light_data)
    bpy.context.scene.collection.objects.link(light)
    light.rotation_euler = (0.6, 0.2, 0.8)
    world = bpy.data.worlds.new("w")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.16, 0.18, 0.20, 1)
    bpy.context.scene.render.engine = "BLENDER_EEVEE"
    bpy.context.scene.render.resolution_x = 1280
    bpy.context.scene.render.resolution_y = 720
    bpy.context.scene.render.filepath = str(path)
    bpy.context.scene.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)


def process(weapon_id: str) -> None:
    spec = WEAPONS[weapon_id]
    reset()
    bpy.ops.import_scene.gltf(filepath=str(MESH_DIR / f"{weapon_id}-raw.glb"))
    obj = join_meshes()
    orient(obj)
    info = scale_and_pivot(obj, spec["length"])
    cleanup_mesh(obj, spec["target_tris"])
    concept = load_concept(CONCEPT_DIR / f"{weapon_id}.png")
    albedo_np = project_albedo(obj, concept)
    normal_np = make_normal(obj)
    orm_np = make_orm(albedo_np)
    albedo = save_image(f"{weapon_id}_albedo", albedo_np, OUT_DIR / f"{weapon_id}-albedo.png", False)
    normal = save_image(f"{weapon_id}_normal", normal_np, OUT_DIR / f"{weapon_id}-normal.png", True)
    orm = save_image(f"{weapon_id}_orm", orm_np, OUT_DIR / f"{weapon_id}-orm.png", True)
    assign_material(obj, spec["mat"], albedo, normal, orm)
    obj.name = spec["body"]
    socks = sockets_for(obj)
    verts = world_verts(obj)
    # Magazine is the lowest hanging mass under the receiver, forward of the pistol grip.
    low = verts[verts[:, 2] < np.percentile(verts[:, 2], 8)]
    mag_y = float(np.median(low[:, 1])) if len(low) else socks["mag"][1]
    mag_z_cut = float(np.percentile(verts[:, 2], 18))

    def is_mag(c: Vector) -> bool:
        return c.z < mag_z_cut and abs(c.y - mag_y) < 0.07 and abs(c.x) < 0.045

    mag = split_region(obj, spec["mag"], is_mag)
    if mag is None:
        # Widen the cut once before giving up on a separate magazine mesh.
        def is_mag_wide(c: Vector) -> bool:
            return c.z < mag_z_cut + 0.02 and abs(c.y - mag_y) < 0.09 and abs(c.x) < 0.05

        mag = split_region(obj, spec["mag"], is_mag_wide)
    if mag is None:
        raise RuntimeError(f"{weapon_id}: could not separate magazine")
    mat = obj.data.materials[0]
    make_slide(spec["slide"], socks["slide"], mat)
    add_empty("MuzzleSocket", socks["muzzle"])
    add_empty("MagSocket", socks["mag"])
    add_empty("GripSocket_L", socks["grip_l"])
    add_empty("GripSocket_R", socks["grip_r"])
    add_empty("SightSocket", socks["sight"])
    render_preview(PREVIEW_DIR / f"{weapon_id}-clean.png")
    hero = OUT_DIR / spec["hero"]
    lod = OUT_DIR / spec["lod"]
    export_glb(hero, 88)
    # LOD1: decimate remaining meshes.
    for o in mesh_objects():
        if len(o.data.polygons) > 80:
            bpy.context.view_layer.objects.active = o
            mod = o.modifiers.new("LOD1", "DECIMATE")
            mod.ratio = 0.42
            bpy.ops.object.modifier_apply(modifier=mod.name)
    export_glb(lod, 70)
    body_tris = tris_of(obj) if obj.name in bpy.data.objects else 0
    print(
        f"[clean] {weapon_id}: body_tris={tris_of(bpy.data.objects[spec['body']]) if spec['body'] in bpy.data.objects else '?'} "
        f"bbox={info} sockets={socks} hero={hero.stat().st_size} lod={lod.stat().st_size}"
    )


def main() -> None:
    wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(WEAPONS)
    if not wanted:
        wanted = list(WEAPONS)
    for weapon_id in wanted:
        process(weapon_id)


if __name__ == "__main__":
    main()
