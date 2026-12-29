#!/usr/bin/env python3
"""
Headless Blender 5.2.1 LTS post-processor & turntable QA renderer for TRELLIS.2 hero GLBs.
Run via:
  /home/andrewv/.local/bin/blender -b --factory-startup -P games/aegis-island/scripts/blender_postprocess_heroes.py
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "artifacts" / "comfy-hq" / "trellis_raw"
OUT_MODELS = ROOT / "public" / "assets" / "models"
OUT_TURNTABLES = ROOT / "artifacts" / "comfy-hq" / "turntables"

# (src_name, out_name, target_dim, dim_axis, center_vertically, yaw_deg)
TARGETS = [
    ("boulder_volcanic", "boulder-volcanic", 2.1, "max_xz", True, 0.0),
    ("cave_crystal", "cave-crystal", 2.6, "z", False, 0.0),
    ("aegis_drone", "aegis-drone", 1.5, "max_xz", True, 180.0),
    ("aegis_crate", "aegis-crate", 1.4, "max_xz", False, 0.0),
    ("aegis_relay", "aegis-relay", 8.0, "z", False, 0.0),
    ("resistance_commander", "resistance-commander", 1.76, "z", False, 0.0),
]


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def world_bbox(objs):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for obj in objs:
        if obj.type != "MESH":
            continue
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            mins.x = min(mins.x, wc.x)
            mins.y = min(mins.y, wc.y)
            mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x)
            maxs.y = max(maxs.y, wc.y)
            maxs.z = max(maxs.z, wc.z)
    return mins, maxs


def setup_studio(center: Vector, radius: float):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.14, 0.16, 0.19, 1.0)
        bg.inputs[1].default_value = 1.1

    def add_area(name: str, loc: tuple[float, float, float], power: float, color=(1, 1, 1), size=3.0):
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = power
        ldata.color = color
        ldata.size = size
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = Vector(loc) * radius + center
        direction = center - lobj.location
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lobj)

    add_area("Key", (2.6, -2.4, 2.5), 140.0 * radius * radius, (1.0, 0.96, 0.90), radius * 1.4)
    add_area("Fill", (-2.8, -1.8, 1.2), 55.0 * radius * radius, (0.78, 0.88, 1.0), radius * 1.8)
    add_area("Rim", (-0.8, 2.8, 2.0), 95.0 * radius * radius, (0.88, 0.95, 1.0), radius * 1.2)

    cdata = bpy.data.cameras.new("Cam")
    cdata.lens = 45
    cobj = bpy.data.objects.new("Cam", cdata)
    scene.collection.objects.link(cobj)
    scene.camera = cobj
    return cobj


def render_turntable(out_path: Path, center: Vector, radius: float):
    import numpy as np

    cobj = setup_studio(center, radius)
    scene = bpy.context.scene
    angles = [
        ("front", 0.0, 0.16),
        ("right", math.pi * 0.5, 0.16),
        ("back", math.pi, 0.16),
        ("hero", math.pi * 0.22, 0.34),
    ]
    tmp_dir = OUT_TURNTABLES / "_tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    tiles = []
    dist = radius * 3.1
    for label, az, el in angles:
        x = center.x + math.sin(az) * math.cos(el) * dist
        y = center.y - math.cos(az) * math.cos(el) * dist
        z = center.z + math.sin(el) * dist
        cobj.location = (x, y, z)
        direction = center - cobj.location
        cobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        p = tmp_dir / f"{out_path.stem}_{label}.png"
        scene.render.filepath = str(p)
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(str(p))
        arr = np.array(im.pixels[:], dtype=np.float32).reshape((im.size[1], im.size[0], 4))
        tiles.append(arr)
        bpy.data.images.remove(im)

    # Blender images are bottom-to-top rows.
    top = np.concatenate([tiles[0], tiles[1]], axis=1)
    bot = np.concatenate([tiles[2], tiles[3]], axis=1)
    canvas = np.concatenate([bot, top], axis=0)
    out_im = bpy.data.images.new(out_path.stem, width=1024, height=1024, alpha=True)
    out_im.pixels.foreach_set(canvas.ravel())
    out_im.filepath_raw = str(out_path)
    out_im.file_format = "PNG"
    out_im.save()
    bpy.data.images.remove(out_im)


def process_one(src_name: str, out_name: str, target_dim: float, dim_axis: str, center_vert: bool, yaw_deg: float) -> dict | None:
    src = RAW_DIR / f"{src_name}.glb"
    if not src.exists():
        print(f"[blender] SKIP missing {src.name}")
        return None
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(src))
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        print(f"[blender] ERROR no meshes in {src.name}")
        return None

    # Join into single mesh per hero prop for 1-draw instancing!
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = out_name

    # Apply existing transforms, rotate yaw if needed.
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if abs(yaw_deg) > 1e-3:
        obj.rotation_euler.z = math.radians(yaw_deg)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    mins, maxs = world_bbox([obj])
    size = maxs - mins
    cur = size.z if dim_axis == "z" else max(size.x, size.y)
    scale_f = target_dim / max(cur, 1e-5)
    obj.scale = (scale_f, scale_f, scale_f)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    mins, maxs = world_bbox([obj])
    cx = (mins.x + maxs.x) * 0.5
    cy = (mins.y + maxs.y) * 0.5
    cz = (mins.z + maxs.z) * 0.5 if center_vert else mins.z
    obj.location = (-cx, -cy, -cz)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # Repair minor single-view backside pinholes cleanly on solid props without distorting silhouettes.
    if src_name in ("aegis_crate", "aegis_relay"):
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.0008)
        bpy.ops.mesh.fill_holes(sides=12)
        bpy.ops.mesh.normals_make_consistent(inside=False)
        bpy.ops.object.mode_set(mode="OBJECT")

    # Decimate heavily-instanced cave crystals cleanly so 1,000+ instances render at 100+ FPS.
    if src_name == "cave_crystal":
        dec = obj.modifiers.new(name="WebDecimate", type="DECIMATE")
        dec.ratio = 0.22
        bpy.ops.object.modifier_apply(modifier=dec.name)

    # Smooth normals cleanly while keeping UV seams intact.
    bpy.ops.object.shade_smooth()

    # Keep crystal & rock slightly sharper with clean metallic/roughness tuning for game PBR.
    for mat in bpy.data.materials:
        if mat and mat.use_nodes:
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if bsdf and src_name == "cave_crystal":
                if "Roughness" in bsdf.inputs:
                    bsdf.inputs["Roughness"].default_value = 0.14
            if bsdf and src_name == "boulder_volcanic":
                if "Roughness" in bsdf.inputs:
                    bsdf.inputs["Roughness"].default_value = 0.88

    OUT_MODELS.mkdir(parents=True, exist_ok=True)
    out_glb = OUT_MODELS / f"{out_name}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=84,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
        use_selection=False,
    )

    mins, maxs = world_bbox([obj])
    center = (mins + maxs) * 0.5
    radius = max(0.35, (maxs - mins).length * 0.5)
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)

    OUT_TURNTABLES.mkdir(parents=True, exist_ok=True)
    render_turntable(OUT_TURNTABLES / f"{out_name}.png", center, radius)

    sz = out_glb.stat().st_size
    info = {
        "name": out_name,
        "glb": str(out_glb.relative_to(ROOT)),
        "bytes": sz,
        "tris": tris,
        "bbox_min": [round(mins.x, 3), round(mins.y, 3), round(mins.z, 3)],
        "bbox_max": [round(maxs.x, 3), round(maxs.y, 3), round(maxs.z, 3)],
    }
    print(f"[blender] -> {out_name}.glb: {sz/1024:.0f}KB, {tris} tris")
    return info


def main():
    argv = sys.argv
    only = set(argv[argv.index("--") + 1 :]) if "--" in argv else None
    results = []
    for t in TARGETS:
        if only and t[0] not in only and t[1] not in only:
            continue
        r = process_one(*t)
        if r:
            results.append(r)
    (OUT_TURNTABLES / "manifest.json").write_text(json.dumps(results, indent=2))
    print(f"[blender] DONE {len(results)} heroes.")


if __name__ == "__main__":
    main()
