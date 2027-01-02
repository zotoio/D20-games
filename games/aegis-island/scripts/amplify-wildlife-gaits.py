#!/usr/bin/env python3
"""Make wildlife walk, trot, run and flee readable, then rewrite stride.

  blender -b --factory-startup -noaudio -P scripts/amplify-wildlife-gaits.py

Quaternius walks only swing the feet a few centimetres. Scaling the leg rotation
away from the first frame keeps the authored timing and makes the cycle visible.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "assets" / "wildlife"
MANIFEST = OUT / "manifest.json"

GAIN = {"walk": 1.7, "trot": 1.55, "run": 1.28, "flee": 1.28}
LEG = (
    "Leg",
    "leg",
    "Shoulder",
    "Foot",
    "FF",
    "UpLeg",
    "LowLeg",
    "Thigh",
    "Shin",
)


def clear() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def is_leg(name: str) -> bool:
    return any(token in name for token in LEG)


def amplify(arm, action, gain: float) -> None:
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = action
    start, end = int(action.frame_range[0]), int(action.frame_range[1])
    bpy.context.scene.frame_set(start)
    bpy.context.view_layer.update()
    base = {}
    for bone in arm.pose.bones:
        if not is_leg(bone.name):
            continue
        bone.rotation_mode = "QUATERNION"
        base[bone.name] = bone.rotation_quaternion.copy()
    samples = []
    for frame in range(start, end + 1):
        bpy.context.scene.frame_set(frame)
        bpy.context.view_layer.update()
        pose = {}
        for name, q0 in base.items():
            bone = arm.pose.bones[name]
            bone.rotation_mode = "QUATERNION"
            delta = q0.inverted() @ bone.rotation_quaternion
            axis, angle = delta.to_axis_angle()
            if angle > math.pi:
                angle -= math.tau
            pose[name] = q0 @ Quaternion(axis, angle * gain)
        samples.append(pose)
    for index, pose in enumerate(samples):
        frame = start + index
        bpy.context.scene.frame_set(frame)
        for name, quat in pose.items():
            bone = arm.pose.bones[name]
            bone.rotation_mode = "QUATERNION"
            bone.rotation_quaternion = quat
            bone.keyframe_insert("rotation_quaternion", frame=frame)


def measure_stride(arm) -> tuple[float, float]:
    action = bpy.data.actions.get("walk")
    if arm is None or action is None:
        return 0.42, 1.0
    arm.animation_data.action = action
    feet = [arm.pose.bones[name] for name in ("FF.L", "FF.R", "FFB.L", "FFB.R", "FrontFoot.L", "BackFoot.L") if name in arm.pose.bones]
    if not feet:
        feet = [bone for bone in arm.pose.bones if "Foot" in bone.name or "Hoof" in bone.name or bone.name.startswith("FF") or "Leg" in bone.name]
    start, end = int(action.frame_range[0]), int(action.frame_range[1])
    fps = bpy.context.scene.render.fps or 24
    travels = []
    tracks = {bone.name: [] for bone in feet}
    for frame in range(start, end + 1):
        bpy.context.scene.frame_set(frame)
        bpy.context.view_layer.update()
        for bone in feet:
            world = arm.matrix_world @ bone.tail
            tracks[bone.name].append((world.x, world.y, world.z))
    for values in tracks.values():
        if not values:
            continue
        # Ground travel can sit on X or Y after glTF import. Use the longer horizontal axis.
        xs = [p[0] for p in values]
        ys = [p[1] for p in values]
        travels.append(max(max(xs) - min(xs), max(ys) - min(ys)))
    stride = max(travels) if travels else 0.42
    seconds = max(0.2, (end - start) / fps)
    return max(0.05, stride), seconds


def export_glb(path: Path) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    export_objs = [obj for obj in bpy.context.scene.objects if obj.type in {"MESH", "ARMATURE"} and not obj.name.lower().startswith("icosphere")]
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


def process(sid: str, measure_only: bool = False) -> tuple[float, float]:
    stride, walk_sec = 0.42, 1.0
    for lod in (0, 1, 2):
        path = OUT / f"{sid}-lod{lod}.glb"
        clear()
        bpy.ops.import_scene.gltf(filepath=str(path))
        for obj in list(bpy.context.scene.objects):
            if obj.type == "MESH" and obj.name.lower().startswith("icosphere"):
                bpy.data.objects.remove(obj, do_unlink=True)
        arm = next((obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"), None)
        if arm is None:
            continue
        if arm.animation_data is None:
            arm.animation_data_create()
        if not measure_only:
            for clip, gain in GAIN.items():
                action = bpy.data.actions.get(clip)
                if action:
                    amplify(arm, action, gain)
        if lod == 0:
            stride, walk_sec = measure_stride(arm)
        if not measure_only:
            export_glb(path)
        else:
            break
    print("gait", sid, round(stride, 3), round(walk_sec, 3), flush=True)
    return stride, walk_sec


def main() -> None:
    only = None
    measure_only = False
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1 :]
        measure_only = "--measure" in args
        args = [arg for arg in args if arg != "--measure"]
        if args:
            only = set(args)
    manifest = json.loads(MANIFEST.read_text())
    for row in manifest:
        sid = row["id"]
        if only and sid not in only:
            continue
        if not (OUT / f"{sid}-lod0.glb").exists():
            continue
        stride, walk_sec = process(sid, measure_only)
        row["stride"] = round(stride, 3)
        row["walkSec"] = round(walk_sec, 3)
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
