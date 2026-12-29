#!/usr/bin/env python3
"""
Transfers the 19-bone rigged armature, animation actions, and skin weights from
`public/assets/models/resistance-human.glb` onto the ComfyUI+TRELLIS.2 hero mesh
`artifacts/comfy-hq/trellis_raw/resistance_commander.glb` using Blender DataTransfer
(`POLYINTERP_NEAREST` vertex weight projection), exporting a Draco-compressed animated
SkinnedMesh GLB at `public/assets/models/resistance-commander-rigged.glb`.
"""
from __future__ import annotations

import math
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
SRC_RIG = ROOT / "public" / "assets" / "models" / "resistance-human.glb"
SRC_HERO = ROOT / "artifacts" / "comfy-hq" / "trellis_raw" / "resistance_commander.glb"
OUT_GLB = ROOT / "public" / "assets" / "models" / "resistance-commander-rigged.glb"


def bbox(obj):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for c in obj.bound_box:
        wc = obj.matrix_world @ Vector(c)
        mins.x = min(mins.x, wc.x)
        mins.y = min(mins.y, wc.y)
        mins.z = min(mins.z, wc.z)
        maxs.x = max(maxs.x, wc.x)
        maxs.y = max(maxs.y, wc.y)
        maxs.z = max(maxs.z, wc.z)
    return mins, maxs


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import existing animated resistance humanoid rig & mesh
    bpy.ops.import_scene.gltf(filepath=str(SRC_RIG))
    arm = next((o for o in bpy.context.scene.objects if o.type == "ARMATURE"), None)
    if arm is None:
        raise RuntimeError("No armature found in resistance-human.glb")
    donor_meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    # Join donor meshes temporarily for clean nearest-surface weight transfer
    bpy.ops.object.select_all(action="DESELECT")
    for m in donor_meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = donor_meshes[0]
    if len(donor_meshes) > 1:
        bpy.ops.object.join()
    donor = bpy.context.view_layer.objects.active
    donor.name = "DonorBody"

    d_min, d_max = bbox(donor)
    target_h = d_max.z - d_min.z
    d_cx = (d_min.x + d_max.x) * 0.5
    d_cy = (d_min.y + d_max.y) * 0.5
    print(f"[rig] Donor height={target_h:.3f}, z=[{d_min.z:.3f},{d_max.z:.3f}], bones={len(arm.data.bones)}")

    # Ensure armature is in rest pose during weight transfer
    old_pos = arm.data.pose_position
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()

    # 2. Import TRELLIS.2 hero commander mesh
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(SRC_HERO))
    new_objs = [o for o in bpy.context.scene.objects if o not in before and o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in new_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = new_objs[0]
    if len(new_objs) > 1:
        bpy.ops.object.join()
    hero = bpy.context.view_layer.objects.active
    hero.name = "ResistanceCommander"

    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # glTF imports use QUATERNION rotation mode; switch to XYZ so the 180 deg Z flip applies cleanly.
    hero.rotation_mode = "XYZ"
    hero.rotation_euler.z = math.pi
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    h_min, h_max = bbox(hero)
    s = target_h / max(h_max.z - h_min.z, 1e-5)
    hero.scale = (s, s, s)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    h_min, h_max = bbox(hero)
    hero.location = (d_cx - (h_min.x + h_max.x) * 0.5, d_cy - (h_min.y + h_max.y) * 0.5, d_min.z - h_min.z)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    bpy.ops.object.shade_smooth()

    # Clean duplicate vertices slightly so weights interpolate smoothly
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.0005)
    bpy.ops.object.mode_set(mode="OBJECT")

    # 3. Transfer ALL vertex groups (bone weights) from DonorBody -> ResistanceCommander
    for vg in donor.vertex_groups:
        if vg.name not in hero.vertex_groups:
            hero.vertex_groups.new(name=vg.name)

    dt = hero.modifiers.new(name="WeightTransfer", type="DATA_TRANSFER")
    dt.object = donor
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    dt.layers_vgroup_select_src = "ALL"
    dt.layers_vgroup_select_dst = "NAME"
    bpy.ops.object.select_all(action="DESELECT")
    hero.select_set(True)
    bpy.context.view_layer.objects.active = hero
    bpy.ops.object.modifier_apply(modifier=dt.name)

    # Lock vertices above the collarbone/neck seam rigidly to Head so facial features & goggles never shear during animations.
    head_z = d_min.z + target_h * 0.845
    if "Head" in hero.vertex_groups:
        head_vg = hero.vertex_groups["Head"]
        other_vgs = [vg for vg in hero.vertex_groups if vg.name != "Head"]
        locked = 0
        for v in hero.data.vertices:
            if v.co.z >= head_z:
                for vg in other_vgs:
                    vg.remove([v.index])
                head_vg.add([v.index], 1.0, "REPLACE")
                locked += 1
        print(f"[rig] Locked {locked} cranium/face vertices rigidly to Head (z >= {head_z:.3f})")

    # Normalize weights cleanly & parent hero mesh to the armature
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.object.vertex_group_limit_total(limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    arm_mod = hero.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm
    hero.parent = arm
    hero.matrix_parent_inverse = arm.matrix_world.inverted()

    # Remove donor mesh cleanly while keeping armature & all NLA animation tracks
    bpy.data.objects.remove(donor, do_unlink=True)
    arm.data.pose_position = old_pos
    bpy.context.view_layer.update()

    # Export Draco-compressed animated SkinnedMesh GLB
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB),
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_animations=True,
        export_animation_mode="ACTIONS",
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
    print(f"[rig] -> {OUT_GLB.name}: {OUT_GLB.stat().st_size/1024:.0f}KB, actions={len(bpy.data.actions)}")


if __name__ == "__main__":
    main()
