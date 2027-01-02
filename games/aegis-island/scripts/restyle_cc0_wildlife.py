#!/usr/bin/env python3
"""Restyle CC0 Quaternius animals into Aegis wildlife GLBs.

  blender -b --factory-startup -noaudio -P scripts/restyle_cc0_wildlife.py -- moss-tapir

Sources stay outside the repo under /var/tmp/aegis-w. Shipping meshes are restyled
derivatives: species scale, Aegis coat colours, UVs, renamed clips and ragdoll bones.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "artifacts" / "wildlife-src"
OUT = ROOT / "public" / "assets" / "wildlife"
QA = ROOT / "docs" / "qa" / "wildlife"
PACK = Path("/var/tmp/aegis-w")

CLIPS = [
    "idle", "idle2", "graze", "alert", "walk", "trot", "run", "flee",
    "threat", "attack", "hurtL", "hurtR", "hurtF", "death",
]

# species -> (glb, pack label)
BASE = {
    "moss-tapir": PACK / "quaternius" / "Cow.glb",
    "basalt-ox": PACK / "quaternius" / "Bull.glb",
    "ridge-ram": PACK / "quaternius" / "Stag.glb",
    "thornback": PACK / "cc0" / "dino" / "Triceratops.glb",
    "alley-hound": PACK / "quaternius" / "Wolf.glb",
    "stilt-fox": PACK / "quaternius" / "Fox.glb",
    "wire-rat": PACK / "cc0" / "enemies" / "Rat.glb",
    "ember-skink": PACK / "cc0" / "enemies" / "Rat.glb",
    "fernstrider": PACK / "quaternius" / "Deer.glb",
    "tide-stalker": PACK / "quaternius" / "Deer.glb",
    "soot-hopper": PACK / "cc0" / "enemies" / "Frog.glb",
    "pond-leaper": PACK / "cc0" / "enemies" / "Frog.glb",
    "blind-newt": PACK / "cc0" / "enemies" / "Frog.glb",
    "vine-serpent": PACK / "cc0" / "enemies" / "Snake.glb",
    "cinder-wyrm": PACK / "cc0" / "enemies" / "Snake_angry.glb",
    "reef-darter": PACK / "cc0" / "fish" / "Fish2.glb",
    "duct-roach": PACK / "cc0" / "enemies" / "Spider.glb",
    "magma-beetle": PACK / "cc0" / "enemies" / "Spider.glb",
    "shard-crawler": PACK / "cc0" / "enemies" / "Spider.glb",
    "pale-weaver": PACK / "cc0" / "enemies" / "Spider.glb",
    "jade-mantis": PACK / "cc0" / "enemies" / "Spider.glb",
}

BONE_MAP = {
    "Body": "root",
    "Torso": "spine",
    "Torso2": "chest",
    "Neck1": "neck",
    "Head": "head",
    "Tail1": "tail",
    "FrontUpperLeg.L": "thigh.FL",
    "FrontLowerLeg.L": "shin.FL",
    "FrontUpperLeg.R": "thigh.FR",
    "FrontLowerLeg.R": "shin.FR",
    "BackUpperLeg.L": "thigh.BL",
    "BackLowerLeg.L": "shin.BL",
    "BackUpperLeg.R": "thigh.BR",
    "BackLowerLeg.R": "shin.BR",
    "FF.L": "foot.FL",
    "FF.R": "foot.FR",
    "FFB.L": "foot.BL",
    "FFB.R": "foot.BR",
}


def clear() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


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


def meshes():
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def armature():
    arms = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
    return arms[0] if arms else None


def world_bounds(objs):
    pts = []
    for obj in objs:
        pts.extend(obj.matrix_world @ Vector(c) for c in obj.bound_box)
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    zs = [p.z for p in pts]
    return min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)


def bind_bone_meshes(arm) -> None:
    """Bone-parented extras such as antlers must skin to the head or they drift when the rig is scaled."""
    if arm is None:
        return
    for obj in meshes():
        if obj.parent != arm or obj.parent_type != "BONE":
            continue
        bone = obj.parent_bone
        world = obj.matrix_world.copy()
        obj.parent = arm
        obj.parent_type = "OBJECT"
        obj.matrix_world = world
        group = obj.vertex_groups.new(name=bone)
        group.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        print("BIND", obj.name, bone, len(obj.vertex_groups), flush=True)


def apply_scale(factor: float) -> None:
    for obj in list(bpy.context.scene.objects):
        if obj.parent is None:
            obj.scale = (obj.scale[0] * factor, obj.scale[1] * factor, obj.scale[2] * factor)
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def sit_on_ground() -> None:
    objs = meshes()
    _, _, _, _, z0, _ = world_bounds(objs)
    for obj in bpy.context.scene.objects:
        if obj.parent is None:
            obj.location.z -= z0
    bpy.context.view_layer.update()


def face_minus_y() -> None:
    """Blender +Y export becomes -Z in glTF only after a 180 yaw if the head is on -Y."""
    arm = armature()
    head = None
    if arm:
        for name in ("Head", "head", "Frog", "Rat_Head"):
            if name in arm.pose.bones:
                head = arm.matrix_world @ arm.pose.bones[name].head
                break
    objs = meshes()
    x0, x1, y0, y1, z0, z1 = world_bounds(objs)
    cy = (y0 + y1) * 0.5
    # Quaternius quadrupeds face +Y in this importer. Game bind pose faces -Z, which is +Y in Blender.
    # If the head sits on the -Y side, turn the animal around.
    head_y = head.y if head is not None else y1
    print("FACE", "head_y", round(head_y, 3), "cy", round(cy, 3), flush=True)
    # Blender glTF export maps -Y to +Z. The game bind pose faces -Z, so the head must sit on +Y.
    if head_y < cy:
        for obj in bpy.context.scene.objects:
            if obj.parent is None:
                obj.rotation_mode = "XYZ"
                obj.rotation_euler[2] += math.pi
        bpy.context.view_layer.update()
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)


# One coat tile covers this many metres, so fur clumps and hide folds stay large enough to read.
TILE = {
    "moss-tapir": 0.55,
    "basalt-ox": 0.7,
    "ridge-ram": 0.58,
    "alley-hound": 0.46,
    "stilt-fox": 0.42,
    "wire-rat": 0.26,
    "fernstrider": 0.62,
    "tide-stalker": 0.62,
    "thornback": 0.4,
    "shellback": 0.28,
}
TUBE = {"vine-serpent", "cinder-wyrm", "reef-darter", "ember-skink", "blind-newt"}
SKIP_BONE = ("pole", "mouth", "tongue", "jaw", "ik")


def spine_points(arm) -> list:
    bones = [bone for bone in arm.data.bones if not any(token in bone.name.lower() for token in SKIP_BONE)]
    if len(bones) < 2:
        return []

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
    cleaned = [points[0]]
    for point in points[1:]:
        if (point - cleaned[-1]).length > 1e-4:
            cleaned.append(point)
    return cleaned


def unwrap_tube(obj, tile: float) -> None:
    """Lay scales along the spine so a coil does not shatter into islands."""
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    arm = armature()
    points = spine_points(arm) if arm else []
    if len(points) < 2:
        return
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


def unwrap_box(obj, tile: float) -> None:
    """Box-map each face on its dominant axis so fur keeps detail on the flanks and legs."""
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv = mesh.uv_layers.active.data
    normal_matrix = obj.matrix_world.to_3x3()
    for poly in mesh.polygons:
        normal = (normal_matrix @ poly.normal).normalized()
        ax = max(range(3), key=lambda i: abs(normal[i]))
        for loop_index in poly.loop_indices:
            vert = mesh.vertices[mesh.loops[loop_index].vertex_index]
            world = obj.matrix_world @ vert.co
            if ax == 0:
                uv[loop_index].uv = (world.y / tile, world.z / tile)
            elif ax == 1:
                uv[loop_index].uv = (world.x / tile, world.z / tile)
            else:
                uv[loop_index].uv = (world.x / tile, world.y / tile)


def unwrap(obj, sid: str) -> None:
    """Project coats at a readable tile size. Smart islands made fur read as static."""
    if obj.name.startswith("glint") or "sphere" in obj.name.lower():
        return
    tile = TILE.get(sid, 0.38 if sid in TUBE else 0.5)
    if sid in TUBE:
        unwrap_tube(obj, tile)
        return
    unwrap_box(obj, tile)


def as_rgb(value):
    if isinstance(value, (list, tuple)):
        h, s, l = float(value[0]), float(value[1]), float(value[2])
        if max(h, s, l) <= 1.0:
            return hsl_rgb(h, s, l)
        return (h, s, l)
    n = int(value) if isinstance(value, (int, float)) else int(str(value).lstrip("#"), 16)
    return ((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255


def tint_materials(hide, mark, sid: str = "") -> None:
    hide_c = as_rgb(hide)
    mark_c = as_rgb(mark)
    for mat in bpy.data.materials:
        name = (mat.name or "").lower()
        if any(k in name for k in ("eye", "nose", "hoof", "teeth", "tooth", "muzzle")):
            if sid == "moss-tapir" and any(k in name for k in ("nose", "muzzle")) and mat.use_nodes:
                nose = mat.node_tree.nodes.get("Principled BSDF")
                if nose:
                    nose.inputs["Base Color"].default_value = (0.12, 0.1, 0.08, 1)
                    nose.inputs["Roughness"].default_value = 0.48
            if "eye" in name:
                mat.name = "eye"
                if mat.use_nodes:
                    eye = mat.node_tree.nodes.get("Principled BSDF")
                    if eye:
                        eye.inputs["Roughness"].default_value = 0.06
                        eye.inputs["Metallic"].default_value = 0.08
            if "hoof" in name:
                mat.name = "hoof"
                if mat.use_nodes:
                    hoof = mat.node_tree.nodes.get("Principled BSDF")
                    if hoof:
                        hoof.inputs["Base Color"].default_value = (0.05, 0.045, 0.04, 1)
                        hoof.inputs["Roughness"].default_value = 0.4
            continue
        if not mat.use_nodes:
            continue
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if not bsdf:
            continue
        base = bsdf.inputs["Base Color"].default_value
        lum = 0.3 * base[0] + 0.5 * base[1] + 0.2 * base[2]
        coat = hide_c
        lift = 1.18 if "light" in name else 0.62 if "dark" in name or "hair" in name else 1.0
        _ = (mark_c, lum)
        bsdf.inputs["Base Color"].default_value = (
            min(1.0, coat[0] * lift),
            min(1.0, coat[1] * lift),
            min(1.0, coat[2] * lift),
            1,
        )
        bsdf.inputs["Roughness"].default_value = 0.62
        if "Sheen Weight" in bsdf.inputs:
            bsdf.inputs["Sheen Weight"].default_value = 0.35
            bsdf.inputs["Sheen Roughness"].default_value = 0.55
        mat.name = "Main" if "light" not in name else "Main_Light"


def _smooth(edge0: float, edge1: float, value: float) -> float:
    t = min(1.0, max(0.0, (value - edge0) / max(1e-5, edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def reshape_tapir() -> None:
    """Turn the cow into a tapir: stocky barrel, short neck, blunt face, short legs."""
    arm = armature()
    objs = [o for o in meshes() if o.vertex_groups and not o.name.startswith("glint") and "sphere" not in o.name.lower()]
    if not objs or arm is None or "Head" not in arm.pose.bones:
        print("TAPIR skip", flush=True)
        return
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    x0, x1, y0, y1, z0, z1 = world_bounds(objs)
    length = max(0.05, y1 - y0)
    height = max(0.05, z1 - z0)
    mid_y = (y0 + y1) * 0.5
    head = arm.matrix_world @ arm.pose.bones["Head"].head
    neck = arm.matrix_world @ arm.pose.bones["Neck1"].head if "Neck1" in arm.pose.bones else head
    fwd = 1.0 if head.y >= neck.y else -1.0
    muzzle_tip = y1 if fwd > 0 else y0
    muzzle_len = max(0.04, abs(muzzle_tip - head.y))
    chest_y = neck.y - fwd * 0.02 * length
    moved = 0
    for obj in objs:
        mesh = obj.data
        inv = obj.matrix_world.inverted()
        for vert in mesh.vertices:
            co = obj.matrix_world @ vert.co
            along = (co.y - head.y) * fwd
            front = (co.y - y0) / length
            up = (co.z - z0) / height
            dx = dy = dz = 0.0
            horn_w = _smooth(head.z + 0.01 * height, head.z + 0.06 * height, co.z) * _smooth(0.04 * height, 0.1 * height, abs(co.x)) * (1.0 - _smooth(0.08 * length, 0.16 * length, abs(along)))
            if horn_w > 0.0:
                dz -= (co.z - (head.z + 0.01 * height)) * horn_w
                dx -= co.x * 0.55 * horn_w
            ear_w = _smooth(head.z - 0.02 * height, head.z + 0.04 * height, co.z) * _smooth(0.03 * height, 0.09 * height, abs(co.x)) * (1.0 - horn_w) * (1.0 - _smooth(0.04 * length, 0.1 * length, abs(along)))
            if ear_w > 0.0:
                # Fold the cow ears away. Small tapir ears are added on the skull.
                dx -= co.x * 0.82 * ear_w
                dz -= max(0.0, co.z - (head.z + 0.02 * height)) * 0.88 * ear_w
                dy -= fwd * 0.01 * length * ear_w
            # Shorten the cow neck so the head sits close to the shoulder, without swallowing the skull.
            neck_w = _smooth(-0.2 * length, -0.04 * length, along) * (1.0 - _smooth(0.02 * length, 0.1 * length, along)) * _smooth(0.32, 0.56, up)
            if neck_w > 0.0:
                dy += (chest_y - co.y) * 0.72 * neck_w
                dz -= 0.06 * height * neck_w
                dx -= co.x * 0.1 * neck_w
            # Drop and shorten the skull into a tapir wedge, with the crown still above the snout.
            head_w = _smooth(-0.07 * length, 0.02 * length, along) * (1.0 - _smooth(0.09 * length, 0.17 * length, along)) * _smooth(0.38, 0.58, up)
            if head_w > 0.0:
                dz -= 0.055 * height * head_w
                dy -= fwd * 0.035 * length * head_w
                dx -= co.x * 0.04 * head_w
            muzzle_start = -0.005 * length
            muzzle_w = _smooth(muzzle_start, muzzle_start + 0.025 * length, along) * (1.0 - horn_w) * (1.0 - ear_w)
            if muzzle_w > 0.0:
                # Pull the cow muzzle back so the hooked trunk is the face, not a second snout.
                dy -= fwd * min(0.07 * length, muzzle_len * 0.55) * muzzle_w
                dz -= 0.02 * height * muzzle_w
                dx -= co.x * 0.22 * muzzle_w
            udder_w = _smooth(0.16, 0.28, front) * (1.0 - _smooth(0.5, 0.64, front)) * (1.0 - _smooth(0.28, 0.4, up))
            dz += (z0 + 0.38 * height - co.z) * udder_w
            # A tapir is shorter, deeper and rounder through the barrel than a cow.
            barrel_w = _smooth(0.1, 0.26, front) * (1.0 - _smooth(0.74, 0.92, front)) * _smooth(0.2, 0.44, up)
            if barrel_w > 0.0:
                dy += (mid_y - co.y) * 0.32 * barrel_w
                dx += co.x * 0.22 * barrel_w
                dz -= 0.02 * height * barrel_w
            belly_w = _smooth(0.18, 0.32, front) * (1.0 - _smooth(0.64, 0.8, front)) * (1.0 - _smooth(0.26, 0.42, up))
            if belly_w > 0.0:
                dz -= 0.045 * height * belly_w
            rump_w = (1.0 - _smooth(0.12, 0.28, front if fwd > 0 else 1.0 - front)) * _smooth(0.4, 0.6, up)
            if rump_w > 0.0:
                dz += 0.05 * height * rump_w
            leg_w = (1.0 - _smooth(0.2, 0.38, up)) * (1.0 - muzzle_w)
            if leg_w > 0.0 and co.z > z0 + 0.02 * height:
                dz -= (co.z - z0) * 0.2 * leg_w
                dx += co.x * 0.1 * leg_w
            tail_w = (1.0 - _smooth(0.08, 0.18, front if fwd > 0 else 1.0 - front)) * _smooth(0.42, 0.62, up)
            if tail_w > 0.0:
                dy += (mid_y - co.y) * 0.22 * tail_w
            # Whole-body stock: shorten the cow silhouette without collapsing the head.
            stock_w = 1.0 - 0.35 * muzzle_w
            dy += (mid_y - co.y) * 0.1 * stock_w
            dx += co.x * 0.06 * stock_w
            if abs(dx) + abs(dy) + abs(dz) > 1e-6:
                co.x += dx
                co.y += dy
                co.z += dz
                moved += 1
            vert.co = inv @ co
        mesh.update()
    print(
        "TAPIR",
        moved,
        "head",
        round(head.y, 3),
        round(head.z, 3),
        "fwd",
        fwd,
        "muzzle",
        round(muzzle_len, 3),
        "y",
        round(y0, 3),
        round(y1, 3),
        flush=True,
    )
    arm.data.pose_position = "POSE"


def widen_tapir(arm, factor: float = 1.38) -> None:
    """The restyled cow stays too narrow. Widen the mesh and the rest bones together so the walk still plants."""
    if arm is None:
        return
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    objs = [o for o in meshes() if not o.name.startswith("Icosphere")]
    x0, x1, y0, y1, z0, z1 = world_bounds(objs)
    cx = (x0 + x1) * 0.5
    for obj in objs:
        inv = obj.matrix_world.inverted()
        for vert in obj.data.vertices:
            co = obj.matrix_world @ vert.co
            co.x = cx + (co.x - cx) * factor
            vert.co = inv @ co
        obj.data.update()
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    inv = arm.matrix_world.inverted()
    for bone in arm.data.edit_bones:
        for attr in ("head", "tail"):
            world = arm.matrix_world @ getattr(bone, attr)
            world.x = cx + (world.x - cx) * factor
            setattr(bone, attr, inv @ world)
    bpy.ops.object.mode_set(mode="OBJECT")
    arm.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    x0, x1, y0, y1, z0, z1 = world_bounds(objs)
    print("WIDEN", round(x1 - x0, 3), round(y1 - y0, 3), round(z1 - z0, 3), flush=True)


def add_tapir_snout(arm, fwd: float, height: float) -> None:
    """A short blunt trunk reads as a tapir. A long hanging tube reads as a donkey or anteater."""
    if arm is None or "Head" not in arm.pose.bones:
        return
    skull = [o for o in meshes() if o.vertex_groups and o.name != "tapir-snout"]
    x0, x1, y0, y1, z0, z1 = world_bounds(skull or meshes())
    tip_y = y1 if fwd > 0 else y0
    # Start the trunk inside the shortened muzzle so the join reads as one snout.
    root_y = tip_y - fwd * 0.09 * height
    root_z = z0 + 0.54 * (z1 - z0)
    root_x = (x0 + x1) * 0.5
    mat = bpy.data.materials.get("Main") or bpy.data.materials.new("Main")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.12, 0.1, 0.09, 1)
        bsdf.inputs["Roughness"].default_value = 0.62
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=1.0, location=(0, 0, 0))
    snout = bpy.context.object
    snout.name = "tapir-snout"
    reach = 0.145 * height
    inv = arm.matrix_world.inverted()
    for vert in snout.data.vertices:
        t = (vert.co.y + 1.0) * 0.5
        # Short and thick at the face, then a clear downward hook to a blunt tapir tip.
        taper = 1.42 - 0.5 * t
        world = Vector((
            root_x + vert.co.x * 0.086 * height * taper,
            root_y + fwd * reach * t,
            root_z + vert.co.z * 0.058 * height * taper - 0.15 * height * t * t,
        ))
        vert.co = inv @ world
    snout.location = (0.0, 0.0, 0.0)
    snout.data.materials.append(mat)
    # Bone-parent the trunk so it follows the head in idle and walk, the same way the eye glints do.
    world = snout.matrix_world.copy()
    snout.parent = arm
    snout.parent_type = "BONE"
    snout.parent_bone = "Head"
    snout.matrix_world = world
    bpy.context.view_layer.update()
    sx0, sx1, sy0, sy1, sz0, sz1 = world_bounds([snout])
    print("SNOUT", round(root_y, 3), round(root_z, 3), "y", round(sy0, 3), round(sy1, 3), "z", round(sz0, 3), round(sz1, 3), flush=True)
    bpy.ops.object.shade_smooth()


def add_tapir_ears(arm, fwd: float, height: float) -> None:
    """Small rounded ears on the skull, so the cow ears no longer read as a donkey."""
    if arm is None or "Head" not in arm.pose.bones:
        return
    skull = [o for o in meshes() if o.vertex_groups and not o.name.startswith("tapir-")]
    x0, x1, y0, y1, z0, z1 = world_bounds(skull or meshes())
    length = max(0.05, y1 - y0)
    span = max(0.05, z1 - z0)
    # Reshape moves the skull off the cow head bone, so seat the ears on the front of the mesh.
    crown = []
    for obj in skull:
        for vert in obj.data.vertices:
            co = obj.matrix_world @ vert.co
            front = (co.y - y0) / length
            ahead = front > 0.7 if fwd > 0 else front < 0.3
            if ahead and co.z > z0 + 0.48 * span:
                crown.append(co)
    if crown:
        top = max(p.z for p in crown)
        high = [p for p in crown if p.z > top - 0.04 * span] or crown
        crown_x = sum(p.x for p in high) / len(high)
        crown_y = sum(p.y for p in high) / len(high)
        crown_z = top - 0.006 * height
    else:
        crown_x, crown_y, crown_z = 0.0, (y1 if fwd > 0 else y0) - fwd * 0.12 * height, z0 + 0.72 * span
    mat = bpy.data.materials.get("Main") or bpy.data.materials.new("Main")
    for side in (-1.0, 1.0):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=1.0, location=(0, 0, 0))
        ear = bpy.context.object
        ear.name = f"tapir-ear{int(side)}"
        inv = arm.matrix_world.inverted()
        for vert in ear.data.vertices:
            world = Vector((
                crown_x + side * (0.048 * height + vert.co.x * 0.016 * height),
                crown_y + vert.co.y * 0.014 * height,
                crown_z + vert.co.z * 0.026 * height,
            ))
            vert.co = inv @ world
        ear.location = (0.0, 0.0, 0.0)
        ear.data.materials.append(mat)
        world = ear.matrix_world.copy()
        ear.parent = arm
        ear.parent_type = "BONE"
        ear.parent_bone = "Head"
        ear.matrix_world = world
        bpy.ops.object.shade_smooth()
    print("EARS", round(crown_x, 3), round(crown_y, 3), round(crown_z, 3), flush=True)


def add_ram_horns(arm) -> None:
    """Replace stag antlers with a pair of curled ram horns."""
    if arm is None:
        return
    for obj in list(meshes()):
        if "horn" in obj.name.lower() or "antler" in obj.name.lower():
            bpy.data.objects.remove(obj, do_unlink=True)
    bone = "Head" if "Head" in arm.pose.bones else "head" if "head" in arm.pose.bones else None
    if not bone:
        return
    head = arm.matrix_world @ arm.pose.bones[bone].head
    skull = [o for o in meshes() if o.vertex_groups]
    x0, x1, y0, y1, z0, z1 = world_bounds(skull or meshes())
    half = max(0.04, (x1 - x0) * 0.22)
    mat = bpy.data.materials.new("hoof")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.46, 0.36, 0.22, 1)
    bsdf.inputs["Roughness"].default_value = 0.42
    for side in (-1, 1):
        curve = bpy.data.curves.new(f"horn{side}", "CURVE")
        curve.dimensions = "3D"
        curve.bevel_depth = 0.02
        curve.bevel_resolution = 3
        spline = curve.splines.new("NURBS")
        spline.points.add(11)
        for i, point in enumerate(spline.points):
            t = i / 11
            ang = t * math.pi * 1.35
            # Root in the temple, then a curl that stays beside the skull and above the jaw.
            point.co = (
                head.x + side * (half * 0.55 + half * 0.55 * math.sin(ang)),
                head.y - 0.01 - 0.06 * (1 - math.cos(ang)),
                head.z + 0.04 + 0.055 * math.sin(ang) - 0.02 * t,
                1,
            )
        spline.use_endpoint_u = True
        obj = bpy.data.objects.new(f"horn.{side}", curve)
        bpy.context.collection.objects.link(obj)
        # Convert only the curve. A leftover selection applies the armature and strips skin weights.
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.convert(target="MESH")
        horn = bpy.context.object
        horn.data.materials.append(mat)
        horn.parent = arm
        horn.parent_type = "OBJECT"
        horn.matrix_parent_inverse = arm.matrix_world.inverted()
        group = horn.vertex_groups.new(name=bone)
        group.add(list(range(len(horn.data.vertices))), 1.0, "REPLACE")
        mod = horn.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        horn.select_set(False)
    ensure_skinned(arm)


def shade_smooth() -> None:
    for obj in meshes():
        if obj.name.startswith("glint"):
            continue
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        if obj.data.has_custom_normals:
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.0004)
        bpy.ops.object.mode_set(mode="OBJECT")
        bpy.ops.object.shade_smooth()
        # One subdivision keeps the authored rig and softens the Quaternius facets.
        if len(obj.data.polygons) < 6000:
            sub = obj.modifiers.new("CoatSmooth", "SUBSURF")
            sub.levels = 1
            sub.render_levels = 1
            bpy.ops.object.modifier_apply(modifier=sub.name)
            bpy.ops.object.shade_smooth()


def coat_preview(sid: str) -> None:
    albedo = OUT / "tex" / f"{sid}-albedo.png"
    normal = OUT / "tex" / f"{sid}-normal.png"
    rough = OUT / "tex" / f"{sid}-rough.png"
    if not albedo.exists():
        return
    images = {
        "albedo": bpy.data.images.load(str(albedo)),
        "normal": bpy.data.images.load(str(normal)) if normal.exists() else None,
        "rough": bpy.data.images.load(str(rough)) if rough.exists() else None,
    }
    if images["normal"]:
        images["normal"].colorspace_settings.name = "Non-Color"
    if images["rough"]:
        images["rough"].colorspace_settings.name = "Non-Color"
    for mat in bpy.data.materials:
        if not (mat.name == "Main" or mat.name.startswith("Main")):
            continue
        if not mat.use_nodes:
            continue
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        if not bsdf:
            continue
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = images["albedo"]
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if images["rough"]:
            rtex = nt.nodes.new("ShaderNodeTexImage")
            rtex.image = images["rough"]
            nt.links.new(rtex.outputs["Color"], bsdf.inputs["Roughness"])
        if images["normal"]:
            ntex = nt.nodes.new("ShaderNodeTexImage")
            ntex.image = images["normal"]
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = 0.85
            nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])


def add_glints(arm) -> None:
    if arm is None:
        return
    bone = "Head" if "Head" in arm.pose.bones else "head" if "head" in arm.pose.bones else None
    if not bone:
        return
    eyes = []
    for obj in meshes():
        eye_slots = {i for i, slot in enumerate(obj.material_slots) if slot.material and slot.material.name.startswith("eye")}
        if not eye_slots:
            continue
        pts = []
        for poly in obj.data.polygons:
            if poly.material_index not in eye_slots:
                continue
            for vi in poly.vertices:
                pts.append(obj.matrix_world @ obj.data.vertices[vi].co)
        if pts:
            mid = sum(p.x for p in pts) / len(pts)
            left = [p for p in pts if p.x < mid - 0.004]
            right = [p for p in pts if p.x >= mid + 0.004]
            if left and right:
                eyes.extend((left, right))
            else:
                eyes.append(pts)
    if not eyes:
        return
    mat = bpy.data.materials.new("glint")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.95, 0.96, 0.92, 1)
    bsdf.inputs["Roughness"].default_value = 0.04
    bsdf.inputs["Emission Color"].default_value = (1, 1, 0.96, 1)
    bsdf.inputs["Emission Strength"].default_value = 0.55
    for index, pts in enumerate(eyes):
        xs = [p.x for p in pts]
        ys = [p.y for p in pts]
        zs = [p.z for p in pts]
        cx, cy, cz = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5
        radius = max(0.004, min(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)) * 0.28)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=radius, location=(cx, cy + radius * 1.6, cz + radius * 0.7))
        spark = bpy.context.object
        spark.name = f"glint.{index}"
        spark.data.materials.append(mat)
        world = spark.matrix_world.copy()
        spark.parent = arm
        spark.parent_type = "BONE"
        spark.parent_bone = bone
        spark.matrix_world = world


def rename_bones(arm) -> None:
    if arm is None:
        return
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for old, new in BONE_MAP.items():
        bone = arm.data.edit_bones.get(old)
        if bone and new not in arm.data.edit_bones:
            bone.name = new
    # A jaw marker keeps the beast bone contract even when the source has no jaw.
    if "head" in arm.data.edit_bones and "jaw" not in arm.data.edit_bones:
        head = arm.data.edit_bones["head"]
        jaw = arm.data.edit_bones.new("jaw")
        jaw.head = head.head
        jaw.tail = head.tail
        jaw.parent = head
    bpy.ops.object.mode_set(mode="OBJECT")


def clip_table(action_names: list[str]) -> dict[str, str]:
    lower = {n.lower(): n for n in action_names}

    def find(*needles):
        for needle in needles:
            for key, original in lower.items():
                if key.endswith(needle) or needle in key:
                    return original
        return action_names[0] if action_names else ""

    walk = find("|walk", "_walk", "swim", "|jump", "_jump")
    run = find("|gallop", "|run", "_run", "|walk", "swim", "|jump")
    idle = find("|idle", "_idle", "swim")
    death = find("|death", "_death", "|idle")
    attack = find("attack", "headbutt")
    eat = find("eating", "idle_headlow", "|idle")
    hit_l = find("hitreact_left", "hitreact1", "|idle")
    hit_r = find("hitreact_right", "hitreact2", "hitreact_left", "|idle")
    idle2 = find("idle_2", "|idle")
    return {
        "idle": idle,
        "idle2": idle2,
        "graze": eat,
        "alert": idle2,
        "walk": walk,
        "trot": walk,
        "run": run,
        "flee": run,
        "threat": attack or idle,
        "attack": attack or idle,
        "hurtL": hit_l,
        "hurtR": hit_r,
        "hurtF": hit_l,
        "death": death,
    }


def rename_clips(arm) -> None:
    if arm is None or arm.animation_data is None:
        return
    names = [a.name for a in bpy.data.actions]
    table = clip_table(names)
    # Copy actions onto the contract names. Source actions stay until export selection.
    for dest, src in table.items():
        src_action = bpy.data.actions.get(src)
        if not src_action:
            continue
        copied = src_action.copy()
        copied.name = dest
        copied.use_fake_user = True
    # Drop NLA and bind the idle action so the exporter writes the renamed clips.
    arm.animation_data.action = bpy.data.actions.get("idle")
    while arm.animation_data.nla_tracks:
        arm.animation_data.nla_tracks.remove(arm.animation_data.nla_tracks[0])
    for clip in CLIPS:
        action = bpy.data.actions.get(clip)
        if not action:
            continue
        track = arm.animation_data.nla_tracks.new()
        track.name = clip
        track.strips.new(clip, 1, action)


def ensure_skinned(arm) -> None:
    """Keep every weighted body mesh bound to the armature after mesh edits."""
    if arm is None:
        return
    for obj in meshes():
        if not obj.vertex_groups:
            continue
        if not any(mod.type == "ARMATURE" for mod in obj.modifiers):
            mod = obj.modifiers.new("Armature", "ARMATURE")
            mod.object = arm
        if obj.parent != arm:
            world = obj.matrix_world.copy()
            obj.parent = arm
            obj.parent_type = "OBJECT"
            obj.matrix_world = world


def measure_stride(arm) -> tuple[float, float]:
    """Forward travel of the planted feet across one walk cycle, and the cycle length in seconds."""
    if arm is None or "walk" not in bpy.data.actions:
        return 0.42, 1.0
    action = bpy.data.actions["walk"]
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = action
    body = [o for o in meshes() if o.vertex_groups and "horn" not in o.name.lower() and not o.name.startswith("glint")]
    if not body:
        return 0.42, 1.0
    mesh = max(body, key=lambda o: len(o.data.vertices))
    start, end = int(action.frame_range[0]), int(action.frame_range[1])
    fps = bpy.context.scene.render.fps or 24
    bpy.context.scene.frame_set(start)
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    ev = mesh.evaluated_get(deps)
    rest = [ev.matrix_world @ v.co for v in ev.data.vertices]
    zcut = sorted(p.z for p in rest)[max(1, len(rest) // 14)]
    feet = [i for i, p in enumerate(rest) if p.z <= zcut]
    ys = {i: [] for i in feet}
    for frame in range(start, end + 1):
        bpy.context.scene.frame_set(frame)
        bpy.context.view_layer.update()
        ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mw = ev.matrix_world
        for i in feet:
            ys[i].append((mw @ ev.data.vertices[i].co).y)
    travels = sorted((max(v) - min(v) for v in ys.values()), reverse=True)
    stride = travels[max(0, len(travels) // 12)] if travels else 0.42
    seconds = max(0.2, (end - start) / fps)
    return max(0.03, stride), seconds


def setup_world():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    if scene.world is None:
        scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.42, 0.46, 0.4, 1)
    bg.inputs[1].default_value = 0.9
    light = bpy.data.lights.new("key", "SUN")
    light.energy = 3.0
    lo = bpy.data.objects.new("key", light)
    bpy.context.collection.objects.link(lo)
    lo.rotation_euler = (math.radians(48), math.radians(12), math.radians(28))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    return cam


def frame_camera(cam, yaw=0.85) -> None:
    objs = meshes()
    x0, x1, y0, y1, z0, z1 = world_bounds(objs)
    cx, cy, cz = (x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5
    span = max(x1 - x0, y1 - y0, z1 - z0, 0.3)
    dist = span * 1.7
    cam.location = (cx + math.sin(yaw) * dist, cy + math.cos(yaw) * dist, cz + span * 0.28)
    direction = Vector((cx, cy, cz)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def export_glb(path: Path, objs) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
        obj.hide_viewport = False
    bpy.context.view_layer.objects.active = objs[0]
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


def build_one(data: dict) -> dict:
    sid = data["id"]
    src = BASE[sid]
    if not src.exists():
        raise FileNotFoundError(src)
    clear()
    cam = setup_world()
    bpy.ops.import_scene.gltf(filepath=str(src))
    # Drop importer helper meshes that are not part of the animal.
    for obj in list(meshes()):
        if obj.name.startswith("Icosphere"):
            bpy.data.objects.remove(obj, do_unlink=True)
    arm = armature()
    bind_bone_meshes(arm)
    objs = meshes()
    x0, x1, y0, y1, z0, z1 = world_bounds(objs)
    height = max(0.05, z1 - z0)
    apply_scale(float(data["height"]) / height)
    face_minus_y()
    sit_on_ground()
    if sid == "moss-tapir":
        reshape_tapir()
        sit_on_ground()
        head_bone = arm.matrix_world @ arm.pose.bones["Head"].head
        neck_bone = arm.matrix_world @ arm.pose.bones["Neck1"].head if "Neck1" in arm.pose.bones else head_bone
        fwd = 1.0 if head_bone.y >= neck_bone.y else -1.0
        add_tapir_snout(arm, fwd, float(data["height"]))
        add_tapir_ears(arm, fwd, float(data["height"]))
        widen_tapir(arm)
    if sid == "ridge-ram":
        add_ram_horns(arm)
    tint_materials(data["hide"], data["mark"], sid)
    shade_smooth()
    for obj in meshes():
        unwrap(obj, sid)
    ensure_skinned(arm)
    for obj in list(meshes()):
        if obj.name.startswith("Icosphere") or obj.name.startswith("icosphere"):
            bpy.data.objects.remove(obj, do_unlink=True)
    coat_preview(sid)
    add_glints(arm)
    # Keep source bone names. Renaming detached the stag antlers from their bones.
    rename_clips(arm)
    stride, walk_sec = measure_stride(arm)
    if arm and arm.animation_data:
        arm.animation_data.action = bpy.data.actions.get("idle")
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    QA.joinpath("turntable").mkdir(parents=True, exist_ok=True)
    turns = []
    for i, yaw in enumerate((0.25, 1.05, 1.85, 2.65)):
        frame_camera(cam, yaw)
        path = QA / "turntable" / f"{sid}-{i}.png"
        bpy.context.scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        turns.append(path.name)
    # Impostor
    imp = OUT / "impostor"
    imp.mkdir(parents=True, exist_ok=True)
    bpy.context.scene.render.film_transparent = True
    frame_camera(cam, 0.85)
    bpy.context.scene.render.filepath = str(imp / f"{sid}.png")
    bpy.ops.render.render(write_still=True)
    bpy.context.scene.render.film_transparent = False
    export_objs = [o for o in bpy.context.scene.objects if o.type in {"MESH", "ARMATURE"}]
    tris = 0
    for obj in meshes():
        obj.data.calc_loop_triangles()
        tris += len(obj.data.loop_triangles)
    for lod in (0, 1, 2):
        export_glb(OUT / f"{sid}-lod{lod}.glb", export_objs)
    bones = [b.name for b in arm.data.bones] if arm else []
    return {
        "id": sid,
        "plan": data["plan"],
        "lod0": tris,
        "lod1": tris,
        "lod2": tris,
        "anims": CLIPS,
        "bones": bones,
        "stride": round(stride, 3),
        "walkSec": round(walk_sec, 3),
        "source": f"Quaternius CC0 {src.name}, restyled in Blender 5.2 on zoto",
        "licence": "CC0-1.0",
        "turntable": turns,
    }


def main() -> None:
    only = None
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1 :]
        if args:
            only = set(args)
    report = []
    for sid, _src in BASE.items():
        if only and sid not in only:
            continue
        data = json.loads((SRC / f"{sid}.json").read_text())
        print("RESTYLE", sid, flush=True)
        try:
            report.append(build_one(data))
        except Exception as exc:
            print("FAIL", sid, exc, flush=True)
            report.append({"id": sid, "error": str(exc)})
    previous = {}
    if (QA / "build-report.json").exists():
        previous = {row["id"]: row for row in json.loads((QA / "build-report.json").read_text()) if "id" in row}
    for row in report:
        previous[row["id"]] = row
    merged = [previous[k] for k in sorted(previous)]
    (OUT / "manifest.json").write_text(json.dumps(merged, indent=2))
    (QA / "build-report.json").write_text(json.dumps(merged, indent=2))
    print("DONE", len(report), flush=True)


if __name__ == "__main__":
    main()
