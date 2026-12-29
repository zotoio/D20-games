"""Rebuild Walk/Run on existing Aegis humanoid GLBs without regenerating meshes.

Run in foreground, no splash, never stealing focus:
  /home/andrewv/.local/bin/blender --background --factory-startup --python scripts/blender-assets/reauthor_locomotion.py
"""
from __future__ import annotations

import json
import math
import os
import struct
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import add_humanoid_animations, reset_scene  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
MODELS = os.path.join(ROOT, "games/aegis-island/public/assets/models")
FILES = [
    "resistance-human.glb",
    "resistance-human-lod1.glb",
    "resistance-trooper.glb",
    "resistance-trooper-lod1.glb",
    "resistance-commander-rigged.glb",
    "resistance-commander-lod1.glb",
    "npc-okafor.glb",
    "npc-okafor-lod1.glb",
    "npc-rourke.glb",
    "npc-rourke-lod1.glb",
    "npc-moss.glb",
    "npc-moss-lod1.glb",
    "npc-wick.glb",
    "npc-wick-lod1.glb",
    "npc-sable.glb",
    "npc-sable-lod1.glb",
]


def glb_json(path: str) -> dict:
    with open(path, "rb") as f:
        data = f.read()
    offset = 12
    while offset + 8 <= len(data):
        chunk_len, chunk_type = struct.unpack_from("<II", data, offset)
        chunk = data[offset + 8 : offset + 8 + chunk_len]
        if chunk_type == 0x4E4F534A:
            return json.loads(chunk.decode("utf-8"))
        offset += 8 + chunk_len
    raise RuntimeError(f"no JSON chunk in {path}")


def detect_arm_drop(arm_obj) -> tuple[float, float]:
    """A-pose arms need a pre-drop so authored clips hang naturally."""
    drops = []
    for side in ("L", "R"):
        bone = arm_obj.data.bones.get(f"UpperArm.{side}")
        if bone is None:
            drops.append(0.0)
            continue
        direction = (bone.tail_local - bone.head_local).normalized()
        # Rest hang is roughly -Z in Blender. Sideways A-pose has a large |X|.
        hang = Vector((0.0, 0.0, -1.0))
        angle = direction.angle(hang)
        drops.append(angle if abs(direction.x) > 0.35 else 0.0)
    # _arm_rot uses -drop on L and +drop on R.
    return drops[0], drops[1]


def find_armature():
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if not arms:
        raise RuntimeError("imported GLB has no armature")
    return arms[0]


def find_mesh(arm_obj):
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    skinned = [o for o in meshes if any(m.type == "ARMATURE" and m.object == arm_obj for m in o.modifiers)]
    return (skinned or meshes or [None])[0]


def export_like(path: str, arm_obj, mesh_obj, src: dict) -> None:
    used = set(src.get("extensionsUsed") or [])
    draco = "KHR_draco_mesh_compression" in used
    images = src.get("images") or []
    mime = (images[0].get("mimeType") if images else "") or ""
    image_format = "WEBP" if "webp" in mime else "JPEG"
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    if mesh_obj:
        mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    kwargs = dict(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format=image_format,
        export_jpeg_quality=88,
        export_animations=True,
        export_nla_strips=True,
        export_force_sampling=True,
        export_skins=True,
    )
    if image_format == "WEBP":
        kwargs["export_image_quality"] = 88
    if draco:
        kwargs["export_draco_mesh_compression_enable"] = True
        kwargs["export_draco_mesh_compression_level"] = 6
    bpy.ops.export_scene.gltf(**kwargs)
    print(f"[reauthor] {os.path.basename(path)} ({os.path.getsize(path) / 1024:.1f} KB) drop={detect_arm_drop(arm_obj)}")


def reauthor(name: str) -> None:
    path = os.path.join(MODELS, name)
    src = glb_json(path)
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=path)
    arm = find_armature()
    mesh = find_mesh(arm)
    if arm.animation_data:
        arm.animation_data_clear()
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    # Resistance troopers were authored from a hanging rest pose. Hero NPCs keep an A-pose drop.
    if name.startswith("resistance-human") or name.startswith("resistance-trooper"):
        drop_l, drop_r = 0.0, 0.0
    else:
        drop_l, drop_r = detect_arm_drop(arm)
    add_humanoid_animations(arm, mesh_obj=mesh, arm_drop_l=drop_l, arm_drop_r=drop_r)
    export_like(path, arm, mesh, src)


def main() -> None:
    only = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    names = only or FILES
    for name in names:
        print(f"[reauthor] {name}")
        reauthor(name)


if __name__ == "__main__":
    main()
