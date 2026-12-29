"""Retarget Quaternius UAL walk/jog/sprint onto Aegis humanoid GLBs.

Source: Universal Animation Library Standard by Quaternius, CC0 1.0.
The retarget writes Walk, Run, and Sprint only. Other clips stay as authored.

Run in foreground, no splash, never stealing focus:
  /home/andrewv/.local/bin/blender --background --factory-startup --python scripts/blender-assets/retarget_ual_locomotion.py -- /tmp/ual-src/AnimationLibrary_Godot_Standard.gltf
"""
from __future__ import annotations

import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from reauthor_locomotion import FILES, MODELS, export_like, find_armature, find_mesh, glb_json  # noqa: E402
from common import reset_scene  # noqa: E402

BONE_MAP = {
    "Hips": "DEF-hips",
    "Spine": "DEF-spine.001",
    "Chest": "DEF-spine.002",
    "Neck": "DEF-neck",
    "Head": "DEF-head",
    "Shoulder.L": "DEF-shoulder.L",
    "UpperArm.L": "DEF-upper_arm.L",
    "ForeArm.L": "DEF-forearm.L",
    "Hand.L": "DEF-hand.L",
    "Shoulder.R": "DEF-shoulder.R",
    "UpperArm.R": "DEF-upper_arm.R",
    "ForeArm.R": "DEF-forearm.R",
    "Hand.R": "DEF-hand.R",
    "Thigh.L": "DEF-thigh.L",
    "Shin.L": "DEF-shin.L",
    "Foot.L": "DEF-foot.L",
    "Thigh.R": "DEF-thigh.R",
    "Shin.R": "DEF-shin.R",
    "Foot.R": "DEF-foot.R",
}

CLIP_MAP = {
    "Walk": "Walk_Loop",
    "Run": "Jog_Fwd_Loop",
    "Sprint": "Sprint_Loop",
}

# Constant planted-foot speed, metres/second. Playback divides ground speed by
# this times the clip duration, so a linear plant stays locked at any pace.
STRIDE_MPS = {
    "Walk": 1.15,
    "Run": 5.6,
    "Sprint": 7.2,
}


def world_matrix(arm, pb):
    return arm.matrix_world @ pb.matrix


def rest_world(arm, name):
    bone = arm.data.bones[name]
    return arm.matrix_world @ bone.matrix_local


def facing_yaw(arm, foot_name, toe_name=None):
    foot = arm.pose.bones.get(foot_name) or arm.data.bones.get(foot_name)
    if hasattr(foot, "tail"):
        head = arm.matrix_world @ foot.head
        tail = arm.matrix_world @ foot.tail
    else:
        head = arm.matrix_world @ foot.head_local
        tail = arm.matrix_world @ foot.tail_local
    direction = tail - head
    return direction.xy.angle_signed(Vector((0.0, 1.0)))


def remove_action(arm, name):
    act = bpy.data.actions.get(name)
    if arm.animation_data:
        for track in list(arm.animation_data.nla_tracks):
            if track.name == name or any(s.name == name for s in track.strips):
                arm.animation_data.nla_tracks.remove(track)
    if act:
        bpy.data.actions.remove(act)


ARM_CHAIN = [
    "Shoulder.L",
    "UpperArm.L",
    "ForeArm.L",
    "Hand.L",
    "Shoulder.R",
    "UpperArm.R",
    "ForeArm.R",
    "Hand.R",
]


def bone_dir(arm, pb):
    return ((arm.matrix_world @ pb.tail) - (arm.matrix_world @ pb.head)).normalized()


def apply_world_delta(src_arm, src_name, dst_arm, dst_name, src_rest, dst_rest, yaw_fix):
    src_pb = src_arm.pose.bones[src_name]
    dst_pb = dst_arm.pose.bones[dst_name]
    src_pose = world_matrix(src_arm, src_pb)
    src_delta = src_pose.to_quaternion() @ src_rest[src_name].to_quaternion().inverted()
    src_delta = yaw_fix @ src_delta @ yaw_fix.inverted()
    target_rot = src_delta @ dst_rest[dst_name].to_quaternion()
    pose = target_rot.to_matrix().to_4x4()
    pose.translation = world_matrix(dst_arm, dst_pb).translation
    dst_pb.matrix = dst_arm.matrix_world.inverted() @ pose
    dst_pb.rotation_mode = "QUATERNION"
    bpy.context.view_layer.update()


def apply_aimed_arm(src_arm, src_name, dst_arm, dst_name, yaw_fix):
    """Match the source limb direction. UAL rests in a T-pose; Aegis arms hang."""
    src_pb = src_arm.pose.bones[src_name]
    dst_pb = dst_arm.pose.bones[dst_name]
    desired = (yaw_fix @ bone_dir(src_arm, src_pb)).normalized()
    current = bone_dir(dst_arm, dst_pb)
    swing = current.rotation_difference(desired)
    new_q = swing @ world_matrix(dst_arm, dst_pb).to_quaternion()
    src_z = (yaw_fix @ (world_matrix(src_arm, src_pb).to_3x3() @ Vector((0.0, 0.0, 1.0)))).normalized()
    dst_z = (new_q.to_matrix() @ Vector((0.0, 0.0, 1.0))).normalized()

    def proj(vec, axis):
        flat = vec - axis * vec.dot(axis)
        return flat.normalized() if flat.length > 1e-4 else flat

    a = proj(dst_z, desired)
    b = proj(src_z, desired)
    if a.length > 0.2 and b.length > 0.2:
        new_q = a.rotation_difference(b) @ new_q
    pose = new_q.to_matrix().to_4x4()
    pose.translation = world_matrix(dst_arm, dst_pb).translation
    dst_pb.matrix = dst_arm.matrix_world.inverted() @ pose
    dst_pb.rotation_mode = "QUATERNION"
    bpy.context.view_layer.update()


def plant_hips(src_arm, dst_arm, scale):
    src_l = (src_arm.matrix_world @ src_arm.pose.bones["DEF-foot.L"].head).z
    src_r = (src_arm.matrix_world @ src_arm.pose.bones["DEF-foot.R"].head).z
    dst_l = (dst_arm.matrix_world @ dst_arm.pose.bones["Foot.L"].head).z
    dst_r = (dst_arm.matrix_world @ dst_arm.pose.bones["Foot.R"].head).z
    contact = 0.09
    src_low = min(src_l, src_r)
    dst_low = min(dst_l, dst_r)
    if src_low <= 0.16:
        want = contact
    else:
        want = contact + max(0.025, (src_low - 0.13) * scale)
    delta = want - dst_low
    hips = dst_arm.pose.bones["Hips"]
    hips.location += hips.bone.matrix_local.to_3x3().inverted() @ Vector((0.0, 0.0, delta))
    bpy.context.view_layer.update()


def _aim_bone(arm, pb, tail_target):
    bpy.context.view_layer.update()
    head = arm.matrix_world @ pb.head
    tail = arm.matrix_world @ pb.tail
    current = (tail - head).normalized()
    wanted = (tail_target - head).normalized()
    swing = current.rotation_difference(wanted)
    world = arm.matrix_world @ pb.matrix
    posed = (swing @ world.to_quaternion()).to_matrix().to_4x4()
    posed.translation = world.translation
    pb.matrix = arm.matrix_world.inverted() @ posed
    pb.rotation_mode = "QUATERNION"
    bpy.context.view_layer.update()


def _ik_foot(arm, side, target, pole, foot_rot):
    thigh = arm.pose.bones[f"Thigh.{side}"]
    shin = arm.pose.bones[f"Shin.{side}"]
    foot = arm.pose.bones[f"Foot.{side}"]
    bpy.context.view_layer.update()
    hip = arm.matrix_world @ thigh.head
    knee = arm.matrix_world @ shin.head
    ankle = arm.matrix_world @ foot.head
    upper = (knee - hip).length
    lower = (ankle - knee).length
    reach = target - hip
    dist = reach.length
    limit = upper + lower - 0.012
    if dist > limit:
        target = hip + reach.normalized() * limit
        reach = target - hip
        dist = limit
    axis = reach.normalized()
    pole_dir = pole - hip
    pole_dir = pole_dir - axis * pole_dir.dot(axis)
    if pole_dir.length < 1e-4:
        pole_dir = Vector((0.0, 1.0, 0.0))
        pole_dir = pole_dir - axis * pole_dir.dot(axis)
    pole_dir.normalize()
    cos_a = (upper * upper + dist * dist - lower * lower) / max(1e-5, 2.0 * upper * dist)
    cos_a = max(-1.0, min(1.0, cos_a))
    sin_a = math.sqrt(max(0.0, 1.0 - cos_a * cos_a))
    knee_target = hip + axis * (cos_a * upper) + pole_dir * (sin_a * upper)
    _aim_bone(arm, thigh, knee_target)
    _aim_bone(arm, shin, target)
    world = arm.matrix_world @ foot.matrix
    posed = foot_rot.to_matrix().to_4x4()
    posed.translation = world.translation
    foot.matrix = arm.matrix_world.inverted() @ posed
    foot.rotation_mode = "QUATERNION"
    bpy.context.view_layer.update()


def _contact_runs(heights, thresh):
    n = len(heights)
    flags = [z <= thresh for z in heights]
    runs = []
    i = 0
    while i < n:
        if not flags[i]:
            i += 1
            continue
        j = i
        while j < n and flags[j]:
            j += 1
        runs.append([i, j - 1])
        i = j
    if len(runs) >= 2 and runs[0][0] == 0 and runs[-1][1] == n - 1:
        runs[0][0] = runs[-1][0] - n
        runs.pop()
    return [r for r in runs if r[1] - r[0] >= 1]


def lock_stride(arm, act, frames, speed):
    """Rewrite each plant to a constant backward speed and reconnect the swing."""
    arm.animation_data.action = act
    scene = bpy.context.scene
    fps = scene.render.fps or 24
    count = frames + 1
    feet = {"L": [], "R": []}
    poles = {"L": [], "R": []}
    rots = {"L": [], "R": []}
    for fi in range(count):
        scene.frame_set(fi)
        bpy.context.view_layer.update()
        for side in ("L", "R"):
            feet[side].append((arm.matrix_world @ arm.pose.bones[f"Foot.{side}"].head).copy())
            poles[side].append((arm.matrix_world @ arm.pose.bones[f"Shin.{side}"].head).copy())
            foot = arm.pose.bones[f"Foot.{side}"]
            rots[side].append((arm.matrix_world @ foot.matrix).to_quaternion())

    targets = {"L": [p.copy() for p in feet["L"]], "R": [p.copy() for p in feet["R"]]}
    for side in ("L", "R"):
        heights = [p.z for p in feet[side]]
        runs = _contact_runs(heights, min(heights) + 0.028)
        if not runs:
            continue
        locked = []
        for a, b in runs:
            start = feet[side][a % count]
            end = feet[side][b % count]
            travel = end - start
            travel.z = 0.0
            if travel.length < 1e-4:
                direction = Vector((0.0, -1.0, 0.0))
            else:
                direction = travel.normalized()
            mid = (start + end) * 0.5
            half = direction * (speed * ((b - a) / fps) * 0.5)
            new_start = mid - half
            new_end = mid + half
            new_start.z = min(start.z, end.z)
            new_end.z = min(start.z, end.z)
            locked.append((a, b, start, end, new_start, new_end))
            for fi in range(a, b + 1):
                t = (fi - a) / (b - a)
                pos = new_start + (new_end - new_start) * t
                targets[side][fi % count] = pos
        # Reconnect swing frames so the foot leaves and arrives on the locked plants.
        for i, (a, b, start, end, new_start, new_end) in enumerate(locked):
            nxt = locked[(i + 1) % len(locked)]
            c = nxt[0]
            if c <= b:
                c += count
            span = c - b
            if span <= 1:
                continue
            corr_a = new_end - end
            corr_c = nxt[4] - nxt[2]
            for fi in range(b + 1, c):
                u = (fi - b) / span
                src = feet[side][fi % count]
                pos = src + corr_a * (1.0 - u) + corr_c * u
                pos.z = src.z
                targets[side][fi % count] = pos
        print(f"[retarget] lock {side} contacts={[(a, b) for a, b, *_ in locked]} speed={speed:.2f}")

    for _pass in range(2):
        for fi in range(count):
            scene.frame_set(fi)
            bpy.context.view_layer.update()
            for side in ("L", "R"):
                _ik_foot(arm, side, targets[side][fi], poles[side][fi], rots[side][fi])
                err = ((arm.matrix_world @ arm.pose.bones[f"Foot.{side}"].head) - targets[side][fi]).length
                if err > 0.02:
                    print(f"[retarget] ik miss {side} f{fi} {err:.3f}")
                for bone_name in (f"Thigh.{side}", f"Shin.{side}", f"Foot.{side}"):
                    pb = arm.pose.bones[bone_name]
                    pb.keyframe_insert("rotation_quaternion", frame=fi)
                    pb.keyframe_insert("location", frame=fi)


def retarget_clip(src_arm, dst_arm, src_action, dst_name, yaw_fix):
    src_arm.animation_data.action = src_action
    start, end = [int(round(v)) for v in src_action.frame_range]
    frames = max(1, end - start)
    fps = bpy.context.scene.render.fps or 30
    act = bpy.data.actions.new(name=dst_name)
    dst_arm.animation_data_create()
    dst_arm.animation_data.action = act

    src_rest = {src: rest_world(src_arm, src) for src in BONE_MAP.values() if src_arm.pose.bones.get(src)}
    dst_rest = {dst: rest_world(dst_arm, dst) for dst in BONE_MAP if dst_arm.pose.bones.get(dst)}
    src_hips_rest_z = (src_arm.matrix_world @ src_arm.data.bones["DEF-hips"].head_local).z
    scale = max(0.4, dst_arm.data.bones["Hips"].length / max(1e-4, src_arm.data.bones["DEF-hips"].length))

    for fi in range(frames + 1):
        bpy.context.scene.frame_set(start + fi)
        bpy.context.view_layer.update()
        for dst_name_bone, src_name in BONE_MAP.items():
            if dst_name_bone in ARM_CHAIN:
                continue
            if not src_arm.pose.bones.get(src_name) or not dst_arm.pose.bones.get(dst_name_bone):
                continue
            apply_world_delta(src_arm, src_name, dst_arm, dst_name_bone, src_rest, dst_rest, yaw_fix)
            dst_arm.pose.bones[dst_name_bone].keyframe_insert(data_path="rotation_quaternion", frame=fi)

        src_hips = world_matrix(src_arm, src_arm.pose.bones["DEF-hips"]).translation
        dst_hips = dst_arm.pose.bones["Hips"]
        bob = (src_hips.z - src_hips_rest_z) * scale
        dst_hips.location = dst_hips.bone.matrix_local.to_3x3().inverted() @ Vector((0.0, 0.0, bob))
        bpy.context.view_layer.update()

        for dst_name_bone in ARM_CHAIN:
            src_name = BONE_MAP[dst_name_bone]
            if not src_arm.pose.bones.get(src_name) or not dst_arm.pose.bones.get(dst_name_bone):
                continue
            apply_aimed_arm(src_arm, src_name, dst_arm, dst_name_bone, yaw_fix)
            dst_arm.pose.bones[dst_name_bone].keyframe_insert(data_path="rotation_quaternion", frame=fi)

        # UAL hips drop ~23 cm on a jog. Aegis legs are shorter, so that drop
        # folds the knees. Re-seat the hips from the planted foot, and keep a
        # flight gap when both source feet are off the ground.
        plant_hips(src_arm, dst_arm, scale)
        dst_hips.keyframe_insert(data_path="location", frame=fi)
        for dst_name_bone in BONE_MAP:
            if dst_arm.pose.bones.get(dst_name_bone):
                dst_arm.pose.bones[dst_name_bone].keyframe_insert(data_path="rotation_quaternion", frame=fi)

    lock_stride(dst_arm, act, frames, STRIDE_MPS[dst_name])
    track = dst_arm.animation_data.nla_tracks.new()
    track.name = dst_name
    strip = track.strips.new(dst_name, 0, act)
    strip.name = dst_name
    dst_arm.animation_data.action = None
    print(f"[retarget] {dst_name} frames={frames} src={src_action.name} fps={fps}")
    return frames


def retarget_file(path, src_path):
    src_json_unused = path
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src_path)
    src_arm = find_armature()
    src_actions = {a.name: a for a in bpy.data.actions}
    # Keep source objects, import target into the same scene.
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    dst_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE" and o not in before)
    mesh = find_mesh(dst_arm)
    bpy.context.view_layer.objects.active = dst_arm
    bpy.ops.object.mode_set(mode="POSE")
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()

    src_face = facing_yaw(src_arm, "DEF-foot.L")
    dst_face = facing_yaw(dst_arm, "Foot.L")
    yaw = dst_face - src_face
    yaw_fix = Matrix.Rotation(yaw, 3, "Z").to_quaternion()
    print(f"[retarget] {os.path.basename(path)} yaw_fix={yaw:.3f}")

    for dst_name, src_name in CLIP_MAP.items():
        src_action = src_actions.get(src_name)
        if src_action is None:
            raise RuntimeError(f"missing source clip {src_name}")
        remove_action(dst_arm, dst_name)
        retarget_clip(src_arm, dst_arm, src_action, dst_name, yaw_fix)

    # Drop the UAL rig and its actions so export writes only the game clips.
    keep_actions = {a.name for a in bpy.data.actions if a.name not in src_actions}
    keep_meshes = {
        o
        for o in bpy.data.objects
        if o.type == "MESH" and any(m.type == "ARMATURE" and m.object == dst_arm for m in o.modifiers)
    }
    for obj in list(bpy.data.objects):
        if obj == dst_arm or obj in keep_meshes:
            continue
        bpy.data.objects.remove(obj, do_unlink=True)
    for act in list(bpy.data.actions):
        if act.name not in keep_actions:
            bpy.data.actions.remove(act)
    bpy.ops.object.mode_set(mode="OBJECT")
    export_like(path, dst_arm, mesh, glb_json(path))


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if not args:
        raise SystemExit("usage: retarget_ual_locomotion.py -- <ual.gltf> [glb...]")
    src = args[0]
    names = args[1:] or FILES
    for name in names:
        print(f"[retarget] {name}")
        retarget_file(os.path.join(MODELS, name), src)


if __name__ == "__main__":
    main()
