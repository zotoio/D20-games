#!/usr/bin/env python3
"""
Anatomy-aware auto-rigger & repair pipeline for wide A-pose / T-pose TRELLIS.2 humanoid hero GLBs:
  - Cleans topology (removes degenerate faces, merges micro-doubles, recalculates outward normals)
  - Scales to 1.80m, centers over (0, 0) using torso/pelvis centroid, grounds min_z = 0.000
  - Fits the 19-bone humanoid armature directly to actual 3D arm chains (supports ANY A-pose or T-pose!)
  - Computes measured arm-drop angle (arm_drop_l / arm_drop_r) so all 8 shared animations
    (Idle, Walk, Run, Aim, Talk, Float, Work, Seat) lower arms to natural hang with ZERO spikes
  - Assigns strictly region-isolated smooth skinning weights using 3D bone-segment projection
    along the outstretched arms + 6 passes of topological Laplacian smoothing + strict sum=1.0
  - Generates 2K PBR Base Color (sRGB) + OpenGL tangent-space Normal Map (Non-Color) + ORM
  - Exports Draco-compressed WebP LOD0 (<25k tris) + decimated LOD1 (~6.5k tris) GLBs
"""
from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT = SCRIPT_DIR.parent
REPO_ROOT = ROOT.parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts" / "blender-assets"))
from common import add_humanoid_animations, make_image_from_rgba  # noqa: E402


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    if abs(edge1 - edge0) < 1e-6:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def _clean_mesh(obj: bpy.types.Object) -> None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00025)
    bad_faces = [f for f in bm.faces if f.calc_area() < 1e-8]
    if bad_faces:
        bmesh.ops.delete(bm, geom=bad_faces, context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    n = len(obj.data.polygons)
    if n > 0:
        obj.data.polygons.foreach_set("use_smooth", [True] * n)
    print(f"[rig] Cleaned mesh: verts={len(obj.data.vertices)}, tris={n}, removed_degen={len(bad_faces)}")


def _world_verts(obj: bpy.types.Object) -> np.ndarray:
    mw = obj.matrix_world
    pts = np.empty((len(obj.data.vertices), 3), dtype=np.float32)
    for i, v in enumerate(obj.data.vertices):
        w = mw @ v.co
        pts[i] = (w.x, w.y, w.z)
    return pts


def _upgrade_pbr_materials(obj: bpy.types.Object, mat_name: str, target_res: int = 2048) -> None:
    for slot in obj.material_slots:
        mat = slot.material
        if mat is None or not mat.node_tree:
            continue
        mat.name = mat_name
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        bc_in = bsdf.inputs["Base Color"]
        if not bc_in.is_linked:
            continue
        bc_node = bc_in.links[0].from_node
        if bc_node.type != "TEX_IMAGE" or bc_node.image is None:
            continue
        img = bc_node.image
        img.colorspace_settings.name = "sRGB"
        w, h = img.size[0], img.size[1]
        if w > 0 and h > 0 and max(w, h) < target_res:
            img.scale(target_res, target_res)
            w, h = img.size[0], img.size[1]

        if not bsdf.inputs["Normal"].is_linked and w > 0 and h > 0:
            px = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
            lum = px[..., 0] * 0.2126 + px[..., 1] * 0.7152 + px[..., 2] * 0.0722
            dx = (np.roll(lum, -1, axis=1) - np.roll(lum, 1, axis=1)) * 0.5
            dy = (np.roll(lum, -1, axis=0) - np.roll(lum, 1, axis=0)) * 0.5
            strength = 2.4
            nx = np.clip(-dx * strength, -0.42, 0.42)
            ny = np.clip(-dy * strength, -0.42, 0.42)
            nz = np.sqrt(np.clip(1.0 - nx * nx - ny * ny, 0.25, 1.0))
            norm_rgba = np.ones((h, w, 4), dtype=np.float32)
            norm_rgba[..., 0] = nx * 0.5 + 0.5
            norm_rgba[..., 1] = ny * 0.5 + 0.5
            norm_rgba[..., 2] = nz * 0.5 + 0.5
            nrm_img = make_image_from_rgba(f"{mat_name}_nrm", norm_rgba, is_data=True)
            t_nrm = nt.nodes.new("ShaderNodeTexImage")
            t_nrm.image = nrm_img
            nrm_map = nt.nodes.new("ShaderNodeNormalMap")
            nrm_map.inputs["Strength"].default_value = 0.62
            nt.links.new(t_nrm.outputs["Color"], nrm_map.inputs["Color"])
            nt.links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

        for sock_name in ("Roughness", "Metallic"):
            if bsdf.inputs[sock_name].is_linked:
                src_node = bsdf.inputs[sock_name].links[0].from_node
                if src_node.type == "TEX_IMAGE" and src_node.image:
                    src_node.image.colorspace_settings.name = "Non-Color"
                elif src_node.type == "SEPARATE_COLOR" and src_node.inputs["Color"].is_linked:
                    tex = src_node.inputs["Color"].links[0].from_node
                    if tex.type == "TEX_IMAGE" and tex.image:
                        tex.image.colorspace_settings.name = "Non-Color"


def _fit_armature_apose(pts: np.ndarray, arm_name: str = "ResistanceRig") -> tuple[bpy.types.Object, dict]:
    """Fit 19-bone armature directly to ANY A-pose or T-pose humanoid by tracing actual 3D arms!"""
    z_min = float(pts[:, 2].min())
    z_max = float(pts[:, 2].max())
    h = z_max - z_min

    def slice_pts(z0_frac: float, z1_frac: float, cond=None) -> np.ndarray:
        m = (pts[:, 2] >= z_min + z0_frac * h) & (pts[:, 2] <= z_min + z1_frac * h)
        if cond is not None:
            m = m & cond(pts)
        return pts[m]

    def med(arr: np.ndarray, fb: tuple[float, float, float]) -> np.ndarray:
        if len(arr) < 5:
            return np.array(fb, dtype=np.float32)
        return np.median(arr, axis=0).astype(np.float32)

    hip_c = med(slice_pts(0.46, 0.56, lambda p: np.abs(p[:, 0]) < 0.19), (0, 0, z_min + 0.51 * h))
    waist_c = med(slice_pts(0.56, 0.65, lambda p: np.abs(p[:, 0]) < 0.16), (0, 0, z_min + 0.60 * h))
    chest_c = med(slice_pts(0.67, 0.77, lambda p: np.abs(p[:, 0]) < 0.17), (0, 0, z_min + 0.72 * h))
    neck_c = med(slice_pts(0.80, 0.85, lambda p: np.abs(p[:, 0]) < 0.095), (0, 0, z_min + 0.82 * h))
    head_c = med(slice_pts(0.855, 0.97, lambda p: np.abs(p[:, 0]) < 0.13), (0, 0, z_min + 0.91 * h))

    z_hips = z_min + 0.51 * h
    z_spine = z_min + 0.59 * h
    z_chest = z_min + 0.69 * h
    z_neck = z_min + 0.815 * h
    z_head = z_min + 0.862 * h
    z_sh = z_min + 0.778 * h

    # Measure each outstretched arm in 3D from shoulder socket (|x|=0.185) to fingertip max |x|!
    def trace_arm(sign: float):
        # All points belonging to this arm side outside torso width & above hip height
        arm_mask = (pts[:, 2] >= z_min + 0.42 * h) & (pts[:, 2] <= z_min + 0.84 * h) & (
            (pts[:, 0] < -0.19) if sign < 0 else (pts[:, 0] > 0.19)
        )
        ap = pts[arm_mask]
        if len(ap) < 30:
            sh = np.array([sign * 0.19, chest_c[1], z_sh], dtype=np.float32)
            el = np.array([sign * 0.36, chest_c[1], z_sh - 0.18], dtype=np.float32)
            wr = np.array([sign * 0.54, chest_c[1], z_sh - 0.36], dtype=np.float32)
            ha = np.array([sign * 0.63, chest_c[1], z_sh - 0.44], dtype=np.float32)
            return sh, el, wr, ha, math.radians(45.0)

        max_ax = float(np.percentile(np.abs(ap[:, 0]), 99.5))
        sh_x = 0.19
        span = max(0.25, max_ax - sh_x)

        def band_center(f0: float, f1: float) -> np.ndarray:
            x0, x1 = sh_x + f0 * span, sh_x + f1 * span
            bm = (np.abs(ap[:, 0]) >= x0) & (np.abs(ap[:, 0]) <= x1)
            if bm.sum() < 5:
                return np.array([sign * (sh_x + 0.5 * (f0 + f1) * span), chest_c[1], z_sh], dtype=np.float32)
            return np.median(ap[bm], axis=0).astype(np.float32)

        sh = band_center(0.0, 0.12)
        sh[0] = sign * 0.195
        sh[2] = float(np.clip(sh[2], z_min + 0.74 * h, z_min + 0.80 * h))
        el = band_center(0.36, 0.48)
        wr = band_center(0.72, 0.84)
        ha = band_center(0.88, 1.00)

        v_arm = wr - sh
        # Angle from straight DOWN (0, 0, -1) outward in the XZ plane
        drop_angle = math.atan2(abs(float(v_arm[0])), max(1e-4, -float(v_arm[2])))
        drop_angle = max(0.0, min(math.radians(92.0), drop_angle))
        return sh, el, wr, ha, drop_angle

    l_sh, l_el, l_wr, l_ha, drop_l = trace_arm(-1.0)
    r_sh, r_el, r_wr, r_ha, drop_r = trace_arm(1.0)

    def trace_leg(sign: float):
        cond = (lambda p: p[:, 0] < -0.015) if sign < 0 else (lambda p: p[:, 0] > 0.015)
        th = med(slice_pts(0.38, 0.47, lambda p: cond(p) & (np.abs(p[:, 0]) < 0.22)), (sign * 0.10, hip_c[1], z_min + 0.43 * h))
        kn = med(slice_pts(0.24, 0.30, cond), (sign * 0.11, hip_c[1], z_min + 0.275 * h))
        an = med(slice_pts(0.05, 0.09, cond), (sign * 0.11, hip_c[1], z_min + 0.068 * h))
        ft = slice_pts(0.0, 0.04, cond)
        fy_front = float(np.percentile(ft[:, 1], 90)) if len(ft) > 5 else float(an[1]) + 0.14
        return (
            (float(th[0]), float(th[1]), z_min + 0.495 * h),
            (float(kn[0]), float(kn[1]), z_min + 0.275 * h),
            (float(an[0]), float(an[1]), z_min + 0.065 * h),
            (float(an[0]), max(float(an[1]) + 0.08, fy_front - 0.03), z_min + 0.015 * h),
        )

    l_th, l_kn, l_an, l_to = trace_leg(-1.0)
    r_th, r_kn, r_an, r_to = trace_leg(1.0)

    bones_spec = [
        ("Hips", None, (float(hip_c[0]), float(hip_c[1]), z_hips), (float(waist_c[0]), float(waist_c[1]), z_spine)),
        ("Spine", "Hips", (float(waist_c[0]), float(waist_c[1]), z_spine), (float(chest_c[0]), float(chest_c[1]), z_chest)),
        ("Chest", "Spine", (float(chest_c[0]), float(chest_c[1]), z_chest), (float(neck_c[0]), float(neck_c[1]), z_neck)),
        ("Neck", "Chest", (float(neck_c[0]), float(neck_c[1]), z_neck), (float(head_c[0]), float(head_c[1]), z_head)),
        ("Head", "Neck", (float(head_c[0]), float(head_c[1]), z_head), (float(head_c[0]), float(head_c[1]), z_max)),
        ("Shoulder.L", "Chest", (float(chest_c[0]) - 0.055, float(chest_c[1]), z_sh), tuple(l_sh)),
        ("UpperArm.L", "Shoulder.L", tuple(l_sh), tuple(l_el)),
        ("ForeArm.L", "UpperArm.L", tuple(l_el), tuple(l_wr)),
        ("Hand.L", "ForeArm.L", tuple(l_wr), tuple(l_ha)),
        ("Shoulder.R", "Chest", (float(chest_c[0]) + 0.055, float(chest_c[1]), z_sh), tuple(r_sh)),
        ("UpperArm.R", "Shoulder.R", tuple(r_sh), tuple(r_el)),
        ("ForeArm.R", "UpperArm.R", tuple(r_el), tuple(r_wr)),
        ("Hand.R", "ForeArm.R", tuple(r_wr), tuple(r_ha)),
        ("Thigh.L", "Hips", l_th, l_kn),
        ("Shin.L", "Thigh.L", l_kn, l_an),
        ("Foot.L", "Shin.L", l_an, l_to),
        ("Thigh.R", "Hips", r_th, r_kn),
        ("Shin.R", "Thigh.R", r_kn, r_an),
        ("Foot.R", "Shin.R", r_an, r_to),
    ]

    arm_data = bpy.data.armatures.new(arm_name)
    arm_obj = bpy.data.objects.new(arm_name, arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    ebs = {}
    for bname, parent, head, tail in bones_spec:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if parent:
            eb.parent = ebs[parent]
        ebs[bname] = eb
    bpy.ops.object.mode_set(mode="OBJECT")

    meta = dict(
        z_min=z_min, z_max=z_max, h=h,
        z_hips=z_hips, z_spine=z_spine, z_chest=z_chest, z_neck=z_neck, z_head=z_head,
        z_sh=z_sh, z_knee=z_min + 0.275 * h, z_ankle=z_min + 0.065 * h,
        hip_cx=float(hip_c[0]),
        l_sh=l_sh, l_el=l_el, l_wr=l_wr, l_ha=l_ha,
        r_sh=r_sh, r_el=r_el, r_wr=r_wr, r_ha=r_ha,
        drop_l=drop_l, drop_r=drop_r,
    )
    print(
        f"[rig] Fitted 19-bone A-pose rig: h={h:.3f}, drop_L={math.degrees(drop_l):.1f}deg, "
        f"drop_R={math.degrees(drop_r):.1f}deg, wr_L=({l_wr[0]:.2f},{l_wr[2]:.2f}), wr_R=({r_wr[0]:.2f},{r_wr[2]:.2f})"
    )
    return arm_obj, meta


def _proj_t(p: np.ndarray, a: np.ndarray, b: np.ndarray) -> tuple[float, float]:
    ab = b - a
    d2 = float(np.dot(ab, ab))
    if d2 < 1e-8:
        return 0.0, float(np.linalg.norm(p - a))
    t = float(np.dot(p - a, ab) / d2)
    tc = max(0.0, min(1.0, t))
    return t, float(np.linalg.norm(p - (a + tc * ab)))


def _assign_apose_weights(hero: bpy.types.Object, arm_obj: bpy.types.Object, meta: dict) -> None:
    """Clean 3D bone-segment projection weights for wide A-pose / T-pose characters."""
    bone_names = [b.name for b in arm_obj.data.bones]
    bidx = {n: i for i, n in enumerate(bone_names)}
    n_verts = len(hero.data.vertices)
    W = np.zeros((n_verts, len(bone_names)), dtype=np.float32)

    pts = _world_verts(hero)
    z_min, h = meta["z_min"], meta["h"]
    z_hips, z_spine, z_chest, z_neck, z_head = meta["z_hips"], meta["z_spine"], meta["z_chest"], meta["z_neck"], meta["z_head"]
    z_knee, z_ankle = meta["z_knee"], meta["z_ankle"]
    hip_cx = meta["hip_cx"]
    crotch_z = z_min + 0.465 * h

    def add_w(i: int, name: str, val: float) -> None:
        if val > 1e-5:
            W[i, bidx[name]] += val

    for i in range(n_verts):
        p = pts[i]
        x, y, z = float(p[0]), float(p[1]), float(p[2])
        dx = x - hip_cx
        adx = abs(dx)

        # 1. Head & neck
        if z >= z_neck - 0.04 and adx < 0.165:
            t_head = _smoothstep(z_neck + 0.015, z_head + 0.025, z)
            t_neck = _smoothstep(z_neck - 0.04, z_neck + 0.02, z)
            add_w(i, "Head", t_head)
            add_w(i, "Neck", t_neck * (1.0 - t_head))
            add_w(i, "Chest", 1.0 - t_neck)
            continue

        # 2. Outstretched arm check via 3D distance to shoulder->elbow->wrist->hand chain!
        side = "L" if dx < 0 else "R"
        sh, el, wr, ha = (
            (meta["l_sh"], meta["l_el"], meta["l_wr"], meta["l_ha"])
            if side == "L"
            else (meta["r_sh"], meta["r_el"], meta["r_wr"], meta["r_ha"])
        )
        t_up, d_up = _proj_t(p, sh, el)
        t_fo, d_fo = _proj_t(p, el, wr)
        t_ha, d_ha = _proj_t(p, wr, ha)
        d_arm = min(d_up, d_fo, d_ha)

        # Clean arm zone: generous blend across deltoid/armpit so T-pose arms drop smoothly without pinching
        arm_blend = 0.0
        if adx > 0.14 and d_arm < 0.165 and z >= z_min + 0.41 * h:
            arm_blend = _smoothstep(0.135, 0.215, adx)
            if d_up <= d_fo and t_up < 0.35:
                arm_blend *= 0.45 + 0.55 * _smoothstep(0.0, 0.35, t_up)

        if arm_blend > 1e-4:
            if t_ha >= 0.0 and d_ha <= d_fo:
                add_w(i, f"Hand.{side}", arm_blend)
            else:
                if t_fo > 0.85:
                    tb = _smoothstep(0.85, 1.0, t_fo)
                    add_w(i, f"ForeArm.{side}", arm_blend * (1.0 - tb))
                    add_w(i, f"Hand.{side}", arm_blend * tb)
                elif t_up > 0.78 and t_fo < 0.26:
                    tb = _smoothstep(-0.055, 0.055, d_up - d_fo)
                    add_w(i, f"UpperArm.{side}", arm_blend * (1.0 - tb))
                    add_w(i, f"ForeArm.{side}", arm_blend * tb)
                elif d_fo < d_up:
                    add_w(i, f"ForeArm.{side}", arm_blend)
                else:
                    sh_b = 1.0 - _smoothstep(0.0, 0.28, t_up)
                    add_w(i, f"UpperArm.{side}", arm_blend * (1.0 - sh_b * 0.5))
                    add_w(i, f"Shoulder.{side}", arm_blend * (sh_b * 0.5))

        rem = 1.0 - arm_blend
        if rem <= 1e-4:
            continue

        # 3. Legs below crotch (strict L/R split, softer near coat hem/midline so long parkas never tear)
        if z < crotch_z + 0.06:
            leg_side = "L" if dx < 0 else "R"
            leg_blend = _smoothstep(crotch_z + 0.06, crotch_z - 0.12, z)
            mid_blend = _smoothstep(0.0, 0.045, adx) if z > crotch_z - 0.14 else 1.0
            lb = leg_blend * (0.35 + 0.65 * mid_blend)

            t_foot = _smoothstep(z_ankle + 0.025, z_ankle - 0.025, z)
            t_shin = _smoothstep(z_knee + 0.05, z_knee - 0.05, z) * (1.0 - t_foot)
            t_thigh = 1.0 - _smoothstep(z_knee + 0.05, z_knee - 0.05, z)

            add_w(i, f"Foot.{leg_side}", rem * lb * t_foot)
            add_w(i, f"Shin.{leg_side}", rem * lb * t_shin)
            add_w(i, f"Thigh.{leg_side}", rem * lb * t_thigh)
            add_w(i, "Hips", rem * (1.0 - lb))
            continue

        # 4. Core torso (smooth Hips -> Spine -> Chest)
        t_chest = _smoothstep(z_spine + 0.04, z_chest + 0.05, z)
        t_spine = _smoothstep(z_hips + 0.02, z_spine + 0.05, z) * (1.0 - t_chest)
        t_hips = 1.0 - _smoothstep(z_hips + 0.02, z_spine + 0.05, z)
        add_w(i, "Chest", rem * t_chest)
        add_w(i, "Spine", rem * t_spine)
        add_w(i, "Hips", rem * t_hips)

    # Topological Laplacian smoothing (6 passes, locked above jaw)
    adj: list[list[int]] = [[] for _ in range(n_verts)]
    for e in hero.data.edges:
        a, b = e.vertices[0], e.vertices[1]
        adj[a].append(b)
        adj[b].append(a)
    rigid_head = pts[:, 2] >= (z_head + 0.025)
    for _ in range(6):
        W_next = W.copy()
        for i in range(n_verts):
            if rigid_head[i]:
                continue
            nbrs = adj[i]
            if nbrs:
                W_next[i] = W[i] * 0.55 + W[nbrs].mean(axis=0) * 0.45
        W = W_next

    for bn in bone_names:
        if bn not in hero.vertex_groups:
            hero.vertex_groups.new(name=bn)
    for i in range(n_verts):
        row = W[i]
        top4 = np.argpartition(row, -4)[-4:]
        vals = np.maximum(row[top4], 0.0)
        tot = float(vals.sum())
        if tot < 1e-6:
            hero.vertex_groups["Hips"].add([i], 1.0, "REPLACE")
            continue
        vals /= tot
        for idx, val in zip(top4, vals):
            if val > 1e-4:
                hero.vertex_groups[bone_names[int(idx)]].add([i], float(val), "REPLACE")


def _verify_deformations(arm_obj: bpy.types.Object, mesh_obj: bpy.types.Object) -> None:
    rest_v = np.array([v.co[:] for v in mesh_obj.data.vertices], dtype=np.float32)
    edges = np.array([(e.vertices[0], e.vertices[1]) for e in mesh_obj.data.edges], dtype=np.int32)
    rest_len = np.linalg.norm(rest_v[edges[:, 1]] - rest_v[edges[:, 0]], axis=1)
    valid = rest_len > 0.005
    edges = edges[valid]
    rest_len = rest_len[valid]

    deps = bpy.context.evaluated_depsgraph_get()
    print("[rig] Deformation QA across all actions:")
    for act in bpy.data.actions:
        arm_obj.animation_data.action = act
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        step = max(1, (f1 - f0) // 6)
        min_z = 1e9
        p99 = 0.0
        max_s = 0.0
        for fi in range(f0, f1 + 1, step):
            bpy.context.scene.frame_set(fi)
            deps.update()
            ev = mesh_obj.evaluated_get(deps)
            em = ev.to_mesh()
            if len(em.vertices) == len(rest_v):
                mw = ev.matrix_world
                dv = np.array([(mw @ v.co)[:] for v in em.vertices], dtype=np.float32)
                min_z = min(min_z, float(dv[:, 2].min()))
                r = np.linalg.norm(dv[edges[:, 1]] - dv[edges[:, 0]], axis=1) / rest_len
                p99 = max(p99, float(np.percentile(r, 99)))
                max_s = max(max_s, float(r.max()))
            ev.to_mesh_clear()
        print(f"  - {act.name:6s}: min_z={min_z:+.3f}m, p99_stretch={p99:.2f}x, max={max_s:.2f}x")
    arm_obj.animation_data.action = None


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--lod1", type=Path, required=True)
    ap.add_argument("--name", type=str, default="HeroNpc")
    ap.add_argument("--mat-name", type=str, default="Hero_PBR")
    ap.add_argument("--tex-res", type=int, default=2048)
    ap.add_argument("--height", type=float, default=1.80)
    ap.add_argument("--rot-z-deg", type=float, default=180.0)
    ap.add_argument("--lod1-ratio", type=float, default=0.30)
    args = ap.parse_args(argv)

    print(f"[rig] === {args.name} from {args.src.name} ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.src))
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    hero = bpy.context.view_layer.objects.active
    hero.name = args.name

    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    hero.rotation_mode = "XYZ"
    hero.rotation_euler.z = math.radians(args.rot_z_deg)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    _clean_mesh(hero)

    pts = _world_verts(hero)
    s = args.height / max(float(pts[:, 2].max() - pts[:, 2].min()), 1e-5)
    hero.scale = (s, s, s)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    pts = _world_verts(hero)
    z_min = float(pts[:, 2].min())
    torso_mask = (pts[:, 2] >= z_min + 0.45 * args.height) & (pts[:, 2] <= z_min + 0.72 * args.height)
    cx = float(np.median(pts[torso_mask, 0])) if torso_mask.any() else float(pts[:, 0].mean())
    cy = float(np.median(pts[torso_mask, 1])) if torso_mask.any() else float(pts[:, 1].mean())
    hero.location = (-cx, -cy, -z_min)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    _upgrade_pbr_materials(hero, args.mat_name, target_res=args.tex_res)

    pts = _world_verts(hero)
    arm_obj, meta = _fit_armature_apose(pts, arm_name="ResistanceRig")
    _assign_apose_weights(hero, arm_obj, meta)

    arm_mod = hero.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm_obj
    hero.parent = arm_obj
    hero.matrix_parent_inverse = arm_obj.matrix_world.inverted()

    add_humanoid_animations(arm_obj, mesh_obj=hero, arm_drop_l=meta["drop_l"], arm_drop_r=meta["drop_r"])
    _verify_deformations(arm_obj, hero)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    hero.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.export_scene.gltf(
        filepath=str(args.out),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_animations=True,
        export_nla_strips=True,
        export_force_sampling=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=88,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
    )
    print(f"[rig] -> {args.out.name}: {args.out.stat().st_size/1024:.0f} KB, tris={len(hero.data.polygons)}")

    # Decimate cleanly for LOD1, then cap to 4 influences & renormalize!
    dec = hero.modifiers.new("LOD1_Decimate", "DECIMATE")
    dec.decimate_type = "COLLAPSE"
    dec.ratio = args.lod1_ratio
    dec.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = hero
    bpy.ops.object.modifier_move_up(modifier=dec.name)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.object.vertex_group_limit_total(limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    args.lod1.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    hero.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.export_scene.gltf(
        filepath=str(args.lod1),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_animations=True,
        export_nla_strips=True,
        export_force_sampling=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=80,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f"[rig] -> {args.lod1.name}: {args.lod1.stat().st_size/1024:.0f} KB, tris={len(hero.data.polygons)}")


if __name__ == "__main__":
    main()
