#!/usr/bin/env python3
"""Build Isle of Aegis first-person tactical arms from the CC0 Godot XR Tools gloves.

The source mesh is a real rigged, skinned MakeHuman glove (CC0), not a capsule kit.
This script adds a forearm bone, extrudes a skinned Cordura sleeve from the
authored wrist loop, a slim cuff, dorsal knuckle pads, and tactical PBR maps,
then exports Draco-compressed GLBs.

Headless:
  blender --background --factory-startup -P games/aegis-island/scripts/build_fps_arms.py
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "src" / "fps-arms"
TEX = ROOT / "artifacts" / "fps-arms" / "textures"
OUT = ROOT / "public" / "assets" / "models"
OUT.mkdir(parents=True, exist_ok=True)
WEAPONS = ("rifle", "scatter", "rail", "arc")
FINGERS = ("Index", "Middle", "Ring", "Little")


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)


def load_image(path: Path, non_color: bool) -> bpy.types.Image:
    img = bpy.data.images.load(str(path))
    img.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    return img


def make_pbr(name: str, stem: str, roughness: float, metallic: float, nstr: float) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = 1.0
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.0
    elif "Transmission" in bsdf.inputs:
        bsdf.inputs["Transmission"].default_value = 0.0
    mat.blend_method = "OPAQUE"
    if hasattr(mat, "shadow_method"):
        mat.shadow_method = "OPAQUE"
    mat.use_backface_culling = True

    albedo = nt.nodes.new("ShaderNodeTexImage")
    albedo.image = load_image(TEX / f"{stem}_albedo.png", False)
    nt.links.new(albedo.outputs["Color"], bsdf.inputs["Base Color"])

    orm = nt.nodes.new("ShaderNodeTexImage")
    orm.image = load_image(TEX / f"{stem}_orm.png", True)
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])

    ntex = nt.nodes.new("ShaderNodeTexImage")
    ntex.image = load_image(TEX / f"{stem}_normal.png", True)
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = nstr
    nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def import_glove(side: str) -> tuple[bpy.types.Object, bpy.types.Object]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SRC / f"Hand_Glove_{side}.gltf"))
    imported = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in imported if o.type == "ARMATURE")
    mesh = next(o for o in imported if o.type == "MESH" and o.name.startswith("mesh_Glove_"))
    arm.name = f"Armature_{side}"
    arm.data.name = f"Armature_{side}"
    mesh.name = f"Hand_{side}"
    mesh.data.name = f"Hand_{side}"
    scene_col = bpy.context.scene.collection
    for obj in (arm, mesh):
        if obj.name not in scene_col.objects:
            scene_col.objects.link(obj)
    for extra in imported:
        if extra not in (arm, mesh):
            bpy.data.objects.remove(extra, do_unlink=True)
    bpy.context.view_layer.objects.active = mesh
    mesh.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    # Keep the authored CC0 topology. Welding across UV seams crumpled the palm.
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth()
    if hasattr(mesh.data, "use_auto_smooth"):
        mesh.data.use_auto_smooth = True
        mesh.data.auto_smooth_angle = math.radians(55)
    return arm, mesh


def bone_world(arm: bpy.types.Object, name: str) -> tuple[Vector, Vector]:
    bone = arm.data.bones[name]
    head = arm.matrix_world @ bone.head_local
    tail = arm.matrix_world @ bone.tail_local
    return head, tail


def add_forearm_bone(arm: bpy.types.Object, side: str) -> None:
    """Build a two-bone FPS arm so runtime IK can plant the wrist on a grip socket."""
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    wrist = arm.data.edit_bones[f"Wrist_{side}"]
    direction = (wrist.tail - wrist.head).normalized()
    elbow = wrist.head - direction * 0.275
    shoulder = elbow - direction * 0.295
    upper = arm.data.edit_bones.new(f"UpperArm_{side}")
    upper.head = shoulder
    upper.tail = elbow.copy()
    upper.parent = None
    forearm = arm.data.edit_bones.new(f"ForeArm_{side}")
    forearm.head = elbow.copy()
    forearm.tail = wrist.head.copy()
    forearm.parent = upper
    forearm.use_connect = True
    wrist.parent = forearm
    wrist.use_connect = True
    bpy.ops.object.mode_set(mode="OBJECT")


def hand_frame(arm: bpy.types.Object, side: str) -> tuple[Vector, Vector, Vector]:
    """Return palm origin, finger direction, and dorsal normal (out of the back of the hand)."""
    palm_head, _ = bone_world(arm, f"Palm_{side}")
    wrist_head, _ = bone_world(arm, f"Wrist_{side}")
    index_head, _ = bone_world(arm, f"Index_Tip_{side}")
    little_head, _ = bone_world(arm, f"Little_Tip_{side}")
    thumb_head, _ = bone_world(arm, f"Thumb_Tip_{side}")
    finger_dir = (index_head - wrist_head).normalized()
    across = (little_head - index_head).normalized()
    dorsal = finger_dir.cross(across).normalized()
    # Thumb sits on the palm side, so dorsal points away from the thumb.
    if (thumb_head - palm_head).dot(dorsal) > 0.0:
        dorsal = -dorsal
    return palm_head, finger_dir, dorsal


def assign_glove_materials(
    mesh: bpy.types.Object,
    arm: bpy.types.Object,
    side: str,
    leather: bpy.types.Material,
    fabric: bpy.types.Material,
    knuckle: bpy.types.Material,
) -> None:
    mesh.data.materials.clear()
    mesh.data.materials.append(leather)
    mesh.data.materials.append(fabric)
    mesh.data.materials.append(knuckle)
    for i, mat in enumerate((leather, fabric, knuckle)):
        if len(mesh.material_slots) > i:
            mesh.material_slots[i].link = "DATA"
            mesh.material_slots[i].material = mat
    print(f"[MAT] {mesh.name} slots={[s.material.name if s.material else None for s in mesh.material_slots]}")
    palm_head, finger_dir, dorsal = hand_frame(arm, side)
    print(f"[DORSAL] {side} {tuple(round(v, 3) for v in dorsal)} finger {tuple(round(v, 3) for v in finger_dir)}")
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    bm.faces.ensure_lookup_table()
    bm.verts.ensure_lookup_table()
    world = mesh.matrix_world
    rot = world.to_3x3()
    # Classify vertices first so the leather/fabric seam follows the hand, then
    # majority-vote each face and smooth sawteeth. Knuckle pads sit on the
    # dorsal proximal loops so the carbon shells read at FPS distance.
    prox_heads = [bone_world(arm, f"{finger}_Proximal_{side}")[0] for finger in FINGERS]
    inter_heads = [bone_world(arm, f"{finger}_Intermediate_{side}")[0] for finger in FINGERS]
    vert_mat = []
    for vert in bm.verts:
        p = world @ vert.co
        n = (rot @ vert.normal).normalized()
        dorsal_vert = (p - palm_head).dot(dorsal) > 0.0015 and n.dot(dorsal) > 0.05
        nearest_knuckle = min((p - h).length for h in prox_heads + inter_heads)
        if dorsal_vert and nearest_knuckle < 0.016:
            vert_mat.append(2)
        elif dorsal_vert:
            vert_mat.append(1)
        else:
            vert_mat.append(0)
    for face in bm.faces:
        votes = [vert_mat[v.index] for v in face.verts]
        if votes.count(2) >= 2:
            face.material_index = 2
        elif votes.count(1) > votes.count(0):
            face.material_index = 1
        else:
            face.material_index = 0
    for _ in range(8):
        updates = {}
        for face in bm.faces:
            neigh = [face.material_index]
            for edge in face.edges:
                for other in edge.link_faces:
                    if other is not face:
                        neigh.append(other.material_index)
            if neigh.count(2) >= 3:
                updates[face.index] = 2
            elif neigh.count(1) + neigh.count(2) > neigh.count(0):
                updates[face.index] = 1 if face.material_index != 2 else 2
            else:
                updates[face.index] = 0
        for face in bm.faces:
            face.material_index = updates[face.index]
    leather_n = sum(1 for f in bm.faces if f.material_index == 0)
    fabric_n = sum(1 for f in bm.faces if f.material_index == 1)
    knuckle_n = sum(1 for f in bm.faces if f.material_index == 2)
    bm.to_mesh(mesh.data)
    bm.free()
    mesh.data.update()
    print(f"[MAT] {side} leather={leather_n} fabric={fabric_n} knuckle={knuckle_n}")


def inflate_knuckle_pads(mesh: bpy.types.Object, arm: bpy.types.Object, side: str) -> None:
    """Raise the authored knuckle loops so the padding reads without stuck-on spheres."""
    palm_head, _, dorsal = hand_frame(arm, side)
    prox_heads = [bone_world(arm, f"{finger}_Proximal_{side}")[0] for finger in FINGERS]
    inv = mesh.matrix_world.inverted()
    rot = mesh.matrix_world.to_3x3()
    moved = 0
    for vert in mesh.data.vertices:
        p = mesh.matrix_world @ vert.co
        if (p - palm_head).dot(dorsal) < 0.0:
            continue
        nearest = min((p - h).length for h in prox_heads)
        if nearest > 0.018:
            continue
        n = (rot @ vert.normal).normalized()
        lift = 0.0042 * (1.0 - nearest / 0.018)
        vert.co = inv @ (p + n * lift + dorsal * lift * 0.55)
        moved += 1
    mesh.data.update()
    print(f"[PAD] {side} inflated {moved} knuckle verts")


def ensure_armature_mod(mesh: bpy.types.Object, arm: bpy.types.Object) -> None:
    mesh.parent = arm
    for old in list(mesh.modifiers):
        if old.type == "ARMATURE":
            mesh.modifiers.remove(old)
    mod = mesh.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    mod.use_vertex_groups = True


def skin_to_bones(mesh: bpy.types.Object, arm: bpy.types.Object, names: list[str]) -> None:
    mesh.vertex_groups.clear()
    segs = []
    for name in names:
        head, tail = bone_world(arm, name)
        segs.append((name, head, tail))
        mesh.vertex_groups.new(name=name)
    for vert in mesh.data.vertices:
        p = mesh.matrix_world @ vert.co
        scored = []
        for name, head, tail in segs:
            ab = tail - head
            denom = ab.length_squared
            t = 0.0 if denom < 1e-10 else max(0.0, min(1.0, (p - head).dot(ab) / denom))
            d = (p - (head + ab * t)).length
            scored.append((d, name))
        scored.sort(key=lambda item: item[0])
        top = scored[:2]
        weights = [(name, 1.0 / max(d, 0.002) ** 2) for d, name in top]
        total = sum(w for _, w in weights) or 1.0
        for name, w in weights:
            mesh.vertex_groups[name].add([vert.index], w / total, "REPLACE")
    ensure_armature_mod(mesh, arm)


def wrist_radius(mesh: bpy.types.Object, wrist_head: Vector, axis: Vector) -> float:
    radii = []
    for vert in mesh.data.vertices:
        p = mesh.matrix_world @ vert.co
        along = (p - wrist_head).dot(axis)
        if -0.004 < along < 0.010:
            radii.append((p - wrist_head - axis * along).length)
    radii.sort()
    return radii[len(radii) // 2] if radii else 0.024


def _cylinder(name: str, radius: float, depth: float, location: Vector, axis: Vector, fill: str) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=36,
        radius=radius,
        depth=depth,
        location=location,
        end_fill_type=fill,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = axis.to_track_quat("Z", "Y")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return obj


def add_wrist_cap(arm: bpy.types.Object, side: str, mat: bpy.types.Material) -> bpy.types.Object:
    """Close the open MakeHuman wrist so the FPS camera never sees a hollow tube."""
    wrist_head, _ = bone_world(arm, f"Wrist_{side}")
    forearm_head, _ = bone_world(arm, f"ForeArm_{side}")
    axis = (wrist_head - forearm_head).normalized()
    mesh = next(o for o in bpy.data.objects if o.type == "MESH" and o.name == f"Hand_{side}")
    wrist_r = wrist_radius(mesh, wrist_head, axis)
    bpy.ops.mesh.primitive_circle_add(
        vertices=28,
        radius=wrist_r * 0.96,
        fill_type="NGON",
        location=wrist_head - axis * 0.001,
    )
    cap = bpy.context.active_object
    cap.name = f"WristCap_{side}"
    cap.rotation_mode = "QUATERNION"
    cap.rotation_quaternion = axis.to_track_quat("Z", "Y")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    cap.data.materials.append(mat)
    # The cap closes the glove, so it has to follow the wrist when the pistol grip bends.
    skin_sleeve_weights(cap, arm, side, wrist_until=1.0, blend_until=1.0)
    cap.data.name = f"WristCap_{side}"
    return cap


def _open_wrist_and_loop(mesh: bpy.types.Object, wrist: Vector, axis: Vector) -> list[Vector]:
    """Open the closed MakeHuman wrist and return the authored rim the sleeve continues from."""
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    world = mesh.matrix_world
    rot = world.to_3x3()
    cap = []
    for face in bm.faces:
        center = world @ face.calc_center_median()
        along = (center - wrist).dot(axis)
        normal = (rot @ face.normal).normalized()
        if along < -0.005 and (center - wrist).length < 0.042 and normal.dot(-axis) > 0.32:
            cap.append(face)
    if len(cap) < 8:
        bm.free()
        raise RuntimeError(f"{mesh.name}: wrist cap too small to open ({len(cap)} faces)")
    print(f"[WRIST] {mesh.name} opened {len(cap)} cap faces")
    bmesh.ops.delete(bm, geom=cap, context="FACES")
    bm.edges.ensure_lookup_table()
    rim = []
    for edge in bm.edges:
        if not edge.is_boundary:
            continue
        mid = world @ ((edge.verts[0].co + edge.verts[1].co) * 0.5)
        if (mid - wrist).length < 0.05:
            rim.append(world @ edge.verts[0].co)
            rim.append(world @ edge.verts[1].co)
    bm.to_mesh(mesh.data)
    mesh.data.update()
    bm.free()
    if len(rim) < 12:
        raise RuntimeError(f"{mesh.name}: opened wrist rim is too small")
    center = sum(rim, Vector()) / len(rim)
    radial = (rim[0] - center) - axis * (rim[0] - center).dot(axis)
    if radial.length < 1e-6:
        radial = axis.orthogonal()
    radial.normalize()
    bitan = axis.cross(radial).normalized()
    # UV seams duplicate rim verts. Bin by angle so the sleeve follows the real opening.
    bins = 36
    chosen: list[Vector | None] = [None] * bins
    best = [-1.0] * bins
    for point in rim:
        offset = point - center
        angle = math.atan2(offset.dot(bitan), offset.dot(radial))
        idx = int((angle + math.pi) / (2 * math.pi) * bins) % bins
        radius = (offset - axis * offset.dot(axis)).length
        if radius > best[idx]:
            best[idx] = radius
            chosen[idx] = point
    loop = [p for p in chosen if p is not None]
    if len(loop) < 16:
        raise RuntimeError(f"{mesh.name}: wrist rim collapsed to {len(loop)} samples")
    return loop


def add_sleeve(arm: bpy.types.Object, side: str, mat: bpy.types.Material, lod: bool) -> bpy.types.Object:
    """Extrude a skinned Cordura sleeve from the CC0 glove wrist loop so the arm never ends in a cut cuff."""
    wrist_head, _ = bone_world(arm, f"Wrist_{side}")
    palm_head, _ = bone_world(arm, f"Palm_{side}")
    forearm_head, _ = bone_world(arm, f"ForeArm_{side}")
    # Palm-to-wrist is the authored hand axis. The forearm bone can sit on a different line.
    hand_axis = (palm_head - wrist_head).normalized()
    axis = (wrist_head - forearm_head).normalized()
    mesh = next(o for o in bpy.data.objects if o.type == "MESH" and o.name == f"Hand_{side}")
    loop = _open_wrist_and_loop(mesh, wrist_head, hand_axis)
    if lod and len(loop) > 24:
        loop = loop[::2]
    center = sum(loop, Vector()) / len(loop)
    # Start the cloth on the glove so a bent pistol-grip wrist stays covered.
    overlap = 0.042
    loop = [center + (p - center) * 1.08 + axis * overlap for p in loop]
    depth = 0.58
    rings = 12 if lod else 18
    n = len(loop)
    verts: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int, int]] = []
    uvs: list[tuple[float, float]] = []
    # Dense rings through the wrist so the cloth can bend instead of shearing.
    spans = [0.0]
    for i in range(1, rings):
        t = i / (rings - 1)
        spans.append(t * t * (3.0 - 2.0 * t) * 0.42 + t * 0.58)
    for i, t in enumerate(spans):
        along = overlap - (depth + overlap) * t
        # Stay wide over the glove, then settle to a forearm tube.
        cover = 1.08 if t < 0.08 else 1.0 + 0.14 * min(1.0, (t - 0.08) / 0.55)
        fold = 1.0 + 0.012 * math.sin(t * math.pi * 4.0)
        ring_center = center + axis * along
        for j, p in enumerate(loop):
            radial = (p - center) * cover * fold
            wrinkle = 0.0011 * math.sin(j * 0.7 + t * 9.0) * math.sin(t * math.pi)
            world = ring_center + radial + radial.normalized() * wrinkle
            verts.append((world.x, world.y, world.z))
            uvs.append((j / n, t))
    for i in range(rings - 1):
        for j in range(n):
            a = i * n + j
            b = i * n + (j + 1) % n
            c = (i + 1) * n + (j + 1) % n
            d = (i + 1) * n + j
            faces.append((a, b, c, d))
    # Cap the far end. Runtime planting keeps that cap past the frame edge.
    cap_center_index = len(verts)
    far_center = center - axis * depth
    verts.append((far_center.x, far_center.y, far_center.z))
    uvs.append((0.5, 1.0))
    last = (rings - 1) * n
    cap_faces = []
    for j in range(n):
        cap_faces.append((last + j, last + (j + 1) % n, cap_center_index))

    mesh_data = bpy.data.meshes.new(f"Sleeve_{side}")
    mesh_data.from_pydata(verts, [], faces + cap_faces)
    mesh_data.update()
    bm = bmesh.new()
    bm.from_mesh(mesh_data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh_data)
    bm.free()
    mesh_data.update()
    uv_layer = mesh_data.uv_layers.new(name="UVMap")
    for poly in mesh_data.polygons:
        for li in poly.loop_indices:
            vi = mesh_data.loops[li].vertex_index
            uv_layer.data[li].uv = uvs[vi]
    sleeve = bpy.data.objects.new(f"Sleeve_{side}", mesh_data)
    bpy.context.scene.collection.objects.link(sleeve)
    sleeve.data.materials.append(mat)
    bpy.ops.object.select_all(action="DESELECT")
    sleeve.select_set(True)
    bpy.context.view_layer.objects.active = sleeve
    bpy.ops.object.shade_smooth()
    if hasattr(sleeve.data, "use_auto_smooth"):
        sleeve.data.use_auto_smooth = True
        sleeve.data.auto_smooth_angle = math.radians(80)
    skin_sleeve_weights(sleeve, arm, side, wrist_until=0.045, blend_until=0.13)
    sleeve.data.name = f"Sleeve_{side}"
    wrist_r = wrist_radius(mesh, wrist_head, axis)
    print(
        f"[SLEEVE] {side} loop={n} wrist_r={wrist_r:.4f} depth={depth:.3f} rings={rings} lod={lod}"
    )
    return sleeve


def skin_sleeve_weights(
    mesh: bpy.types.Object,
    arm: bpy.types.Object,
    side: str,
    wrist_until: float,
    blend_until: float,
) -> None:
    """Blend the wrist join into the forearm so the sleeve bends instead of opening a cut."""
    mesh.vertex_groups.clear()
    wrist_name = f"Wrist_{side}"
    fore_name = f"ForeArm_{side}"
    mesh.vertex_groups.new(name=wrist_name)
    mesh.vertex_groups.new(name=fore_name)
    wrist_head, _ = bone_world(arm, wrist_name)
    forearm_head, _ = bone_world(arm, fore_name)
    axis = (wrist_head - forearm_head).normalized()
    for vert in mesh.data.vertices:
        point = mesh.matrix_world @ vert.co
        behind = (wrist_head - point).dot(axis)
        if behind <= wrist_until:
            wrist_w = 1.0
        elif behind >= blend_until:
            wrist_w = 0.0
        else:
            u = (behind - wrist_until) / max(1e-5, blend_until - wrist_until)
            wrist_w = 1.0 - (u * u * (3.0 - 2.0 * u))
        if wrist_w > 0.001:
            mesh.vertex_groups[wrist_name].add([vert.index], wrist_w, "REPLACE")
        if wrist_w < 0.999:
            mesh.vertex_groups[fore_name].add([vert.index], 1.0 - wrist_w, "REPLACE")
    ensure_armature_mod(mesh, arm)


def add_cuff(arm: bpy.types.Object, side: str, mat: bpy.types.Material) -> bpy.types.Object:
    wrist_head, _ = bone_world(arm, f"Wrist_{side}")
    forearm_head, _ = bone_world(arm, f"ForeArm_{side}")
    axis = (wrist_head - forearm_head).normalized()
    mesh = next(o for o in bpy.data.objects if o.type == "MESH" and o.name == f"Hand_{side}")
    wrist_r = wrist_radius(mesh, wrist_head, axis)
    cuff_r = wrist_r + 0.0042
    depth = 0.036
    mid = wrist_head - axis * 0.006
    cuff = _cylinder(f"Cuff_{side}", cuff_r, depth, mid, axis, "NOTHING")
    solid = cuff.modifiers.new("CuffSolid", "SOLIDIFY")
    solid.thickness = 0.0018
    solid.offset = 1.0
    bpy.context.view_layer.objects.active = cuff
    bpy.ops.object.modifier_apply(modifier=solid.name)
    print(f"[CUFF] {side} wrist_r={wrist_r:.4f} cuff_r={cuff_r:.4f}")
    cuff.data.materials.append(mat)
    bpy.ops.object.select_all(action="DESELECT")
    cuff.select_set(True)
    bpy.context.view_layer.objects.active = cuff
    bpy.ops.object.shade_smooth()
    skin_sleeve_weights(cuff, arm, side, wrist_until=0.012, blend_until=0.034)
    cuff.data.name = f"Cuff_{side}"
    return cuff


def report(label: str) -> None:
    tris = 0
    verts = 0
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        mesh.calc_loop_triangles()
        tris += len(mesh.loop_triangles)
        verts += len(mesh.vertices)
    print(f"[STATS] {label}: {verts} verts, {tris} tris")


def export_glb(path: Path) -> None:
    for obj in list(bpy.data.objects):
        if obj.name.startswith("Icosphere"):
            bpy.data.objects.remove(obj, do_unlink=True)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_animations=False,
        export_skins=True,
        export_apply=False,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_jpeg_quality=90,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
    )
    print(f"[EXPORT] {path} ({path.stat().st_size / 1024:.1f} KB)")


def build_pair(lod: bool) -> None:
    clear_scene()
    leather = make_pbr("GloveLeather", "glove_leather", 0.78, 0.0, 0.55)
    fabric = make_pbr("GloveFabric", "glove_fabric", 0.88, 0.0, 0.45)
    knuckle = make_pbr("GloveCarbon", "glove_knuckle", 0.62, 0.06, 0.35)
    sleeve = make_pbr("SleeveCordura", "sleeve_cordura", 0.92, 0.0, 0.55)
    for side in ("L", "R"):
        arm, mesh = import_glove(side)
        add_forearm_bone(arm, side)
        assign_glove_materials(mesh, arm, side, leather, fabric, knuckle)
        inflate_knuckle_pads(mesh, arm, side)
        mesh.data.name = f"Hand_{side}"
        ensure_armature_mod(mesh, arm)
        add_wrist_cap(arm, side, leather)
        add_sleeve(arm, side, sleeve, lod)
        if not lod:
            add_cuff(arm, side, sleeve)
        print("[MESH]", mesh.name, "verts", len(mesh.data.vertices), "mats", [s.material.name if s.material else None for s in mesh.material_slots])
        # Rest-pose diagnostics for grip authoring.
        wrist, _ = bone_world(arm, f"Wrist_{side}")
        palm_h, palm_t = bone_world(arm, f"Palm_{side}")
        idx, _ = bone_world(arm, f"Index_Tip_{side}")
        th, _ = bone_world(arm, f"Thumb_Tip_{side}")
        print(f"[REST] {side} wrist={tuple(round(v, 4) for v in wrist)} palm={tuple(round(v, 4) for v in palm_h)}->{tuple(round(v, 4) for v in palm_t)} index={tuple(round(v, 4) for v in idx)} thumb={tuple(round(v, 4) for v in th)}")
    report("lod1" if lod else "hero")


def main() -> None:
    missing = [p for p in (SRC / "Hand_Glove_L.gltf", SRC / "Hand_Glove_R.gltf") if not p.exists()]
    if missing:
        raise SystemExit(f"missing CC0 source: {missing}")
    if not (TEX / "glove_leather_albedo.png").exists():
        raise SystemExit("run gen_fps_arm_textures.py first")
    build_pair(lod=False)
    export_glb(OUT / "fp-arms.glb")
    build_pair(lod=True)
    export_glb(OUT / "fp-arms-lod.glb")
    print("exported shared fp-arms rig")


if __name__ == "__main__":
    main()
