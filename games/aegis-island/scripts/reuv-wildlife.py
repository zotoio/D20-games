#!/usr/bin/env python3
"""Unwrap shipping wildlife so coat maps keep a steady texel size.

  blender -b --factory-startup -noaudio -P scripts/reuv-wildlife.py
  blender -b --factory-startup -noaudio -P scripts/reuv-wildlife.py -- moss-tapir basalt-ox
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "assets" / "wildlife"

# One coat tile covers this many metres. Fur clumps and hide folds stay large enough to read.
TILE = {
    "moss-tapir": 0.62,
    "basalt-ox": 0.78,
    "ridge-ram": 0.64,
    "alley-hound": 0.52,
    "stilt-fox": 0.48,
    "wire-rat": 0.28,
    "fernstrider": 0.7,
    "tide-stalker": 0.7,
    "thornback": 0.42,
    "shellback": 0.28,
}
TUBE = {"vine-serpent", "cinder-wyrm", "reef-darter", "ember-skink", "blind-newt"}
SKIP_BONE = ("pole", "mouth", "tongue", "jaw", "ik")

RESTYLED = [
    "moss-tapir", "basalt-ox", "ridge-ram", "thornback", "alley-hound", "stilt-fox",
    "wire-rat", "ember-skink", "fernstrider", "tide-stalker", "soot-hopper", "pond-leaper",
    "blind-newt", "vine-serpent", "cinder-wyrm", "reef-darter", "duct-roach", "magma-beetle",
    "shard-crawler", "pale-weaver", "jade-mantis",
    "shellback",
]


def clear() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def armature():
    return next((obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"), None)


def spine_points(arm) -> list[Vector]:
    """Polyline through the body bones, head to tail, skipping control bones."""
    bones = [
        bone
        for bone in arm.data.bones
        if not any(token in bone.name.lower() for token in SKIP_BONE)
    ]
    if len(bones) < 2:
        return []
    # Walk from a root-most body bone toward the tip with the most descendants.
    roots = [bone for bone in bones if bone.parent is None or bone.parent not in bones]
    start = roots[0] if roots else bones[0]

    def depth(bone):
        count = 0
        walk = bone
        while walk.parent is not None:
            count += 1
            walk = walk.parent
        return count

    start = min(bones, key=depth)
    chain = [start]
    while True:
        kids = [bone for bone in bones if bone.parent == chain[-1]]
        if not kids:
            break
        kids.sort(key=lambda bone: len(bone.children), reverse=True)
        chain.append(kids[0])
    points = [arm.matrix_world @ chain[0].head_local]
    for bone in chain:
        points.append(arm.matrix_world @ bone.tail_local)
    # Drop zero-length steps so the frame stays stable.
    cleaned = [points[0]]
    for point in points[1:]:
        if (point - cleaned[-1]).length > 1e-4:
            cleaned.append(point)
    return cleaned


def unwrap_tube(obj, tile: float) -> None:
    """Lay scales along the spine so a coil does not shatter into UV islands."""
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    arm = armature()
    points = spine_points(arm) if arm else []
    if len(points) < 2:
        coords = [obj.matrix_world @ vert.co for vert in mesh.vertices]
        axis = max(range(3), key=lambda i: max(c[i] for c in coords) - min(c[i] for c in coords))
        lo = min(c[axis] for c in coords)
        hi = max(c[axis] for c in coords)
        points = []
        for t in (0.0, 1.0):
            point = Vector((0, 0, 0))
            point[axis] = lo + (hi - lo) * t
            points.append(point)
    lengths = [0.0]
    for a, b in zip(points, points[1:]):
        lengths.append(lengths[-1] + (b - a).length)
    uv = mesh.uv_layers.active.data
    for poly in mesh.polygons:
        for loop_index in poly.loop_indices:
            vert = mesh.vertices[mesh.loops[loop_index].vertex_index]
            world = obj.matrix_world @ vert.co
            best = 1e9
            along = 0.0
            radial = Vector((1, 0, 0))
            tangent = Vector((0, 1, 0))
            for i, (a, b) in enumerate(zip(points, points[1:])):
                span = b - a
                denom = max(span.length_squared, 1e-8)
                t = max(0.0, min(1.0, (world - a).dot(span) / denom))
                hit = a + span * t
                dist = (world - hit).length
                if dist < best:
                    best = dist
                    along = lengths[i] + span.length * t
                    radial = world - hit
                    tangent = span.normalized()
            up = Vector((0, 0, 1))
            if abs(tangent.dot(up)) > 0.92:
                up = Vector((1, 0, 0))
            side = tangent.cross(up).normalized()
            normal = side.cross(tangent).normalized()
            angle = math.atan2(radial.dot(normal), radial.dot(side))
            radius = max(best, 0.02)
            uv[loop_index].uv = ((angle / math.tau) * (math.tau * radius) / tile, along / tile)
        poly.use_smooth = True


def unwrap_box(obj, tile: float) -> None:
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.cube_project(cube_size=tile, correct_aspect=True, clip_to_bounds=False, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    for poly in mesh.polygons:
        poly.use_smooth = True


def shade(obj) -> None:
    if obj.name.startswith("glint") or "sphere" in obj.name.lower():
        return
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if obj.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bpy.ops.object.shade_smooth()


def export_glb(path: Path) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    export_objs = [o for o in bpy.context.scene.objects if o.type in {"MESH", "ARMATURE"}]
    for obj in export_objs:
        obj.select_set(True)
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
        export_image_format="NONE",
        use_selection=True,
    )


def reuv(sid: str) -> None:
    tile = TILE.get(sid, 0.42 if sid in TUBE else 0.55)
    for lod in (0, 1, 2):
        src = OUT / f"{sid}-lod{lod}.glb"
        if not src.exists():
            raise FileNotFoundError(src)
        clear()
        bpy.ops.import_scene.gltf(filepath=str(src))
        for obj in list(bpy.context.scene.objects):
            if obj.type == "MESH" and obj.name.lower().startswith("icosphere"):
                bpy.data.objects.remove(obj, do_unlink=True)
        for obj in list(bpy.context.scene.objects):
            if obj.type != "MESH":
                continue
            if obj.name.lower().startswith("glint") or obj.name.lower().startswith("sphere"):
                continue
            if sid in TUBE:
                unwrap_tube(obj, tile)
            else:
                unwrap_box(obj, tile)
            if lod == 0:
                shade(obj)
        export_glb(src)
    print("reuv", sid, flush=True)


def main() -> None:
    only = None
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1 :]
        if args:
            only = set(args)
    for sid in RESTYLED:
        if only and sid not in only:
            continue
        reuv(sid)


if __name__ == "__main__":
    main()
