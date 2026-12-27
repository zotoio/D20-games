"""Generates a high-detail botanical Tropical Coconut Palm GLB in headless Blender 5.2
for Isle of Aegis (curved ringed bark trunk, root buttresses, coconuts, and 22 arched 3D pinnate fronds
with individual V-folded leaflets). Exports two named meshes: PalmTrunk and PalmLeaves."""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (
    bake_pbr_textures,
    box_uv,
    create_sphere,
    export_glb,
    join_objects,
    make_pbr_mat,
    reset_scene,
    set_smooth,
)


def trunk_center(t):
    """Graceful coastal wind-swept palm trunk spine (0..1 -> height 0..8.3m)."""
    x = 1.65 * (t ** 1.55) + 0.18 * math.sin(t * math.pi)
    y = 0.22 * math.sin(t * math.pi * 0.85)
    z = 8.3 * t
    return Vector((x, y, z))


def build_ringed_trunk(mat_bark, mat_nut):
    bm = bmesh.new()
    rings = 30
    segs = 10
    ring_verts = []
    for r in range(rings + 1):
        t = r / rings
        c = trunk_center(t)
        c_next = trunk_center(min(1.0, t + 0.02))
        tang = (c_next - c).normalized()
        up_ref = Vector((0, 1, 0)) if abs(tang.y) < 0.9 else Vector((1, 0, 0))
        side = tang.cross(up_ref).normalized()
        fwd = side.cross(tang).normalized()
        # Flared root buttress at base + tapered shaft + botanical leaf-scar ring ledges!
        buttress = 0.26 * math.exp(-t * 9.0)
        scar_ridge = 0.022 * ((r % 2) * 2 - 1) * (1.0 - math.exp(-t * 5.0))
        rad = 0.22 * (1.0 - 0.34 * t) + buttress + scar_ridge
        rv = []
        for i in range(segs):
            a = (i / segs) * math.tau
            root_lobe = 1.0 + 0.24 * math.exp(-t * 8.0) * math.cos(a * 4.0)
            p = c + (side * math.cos(a) + fwd * math.sin(a)) * (rad * root_lobe)
            rv.append(bm.verts.new(p))
        ring_verts.append(rv)

    for r in range(rings):
        a = ring_verts[r]
        b = ring_verts[r + 1]
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((a[i], a[j], b[j], b[i]))
    # Cap BOTH bottom and top so recalc_face_normals points 100% outward (watertight)!
    bm.faces.new(list(reversed(ring_verts[0])))
    bm.faces.new(ring_verts[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("PalmTrunk")
    bm.to_mesh(mesh)
    bm.free()
    trunk_obj = bpy.data.objects.new("PalmTrunk", mesh)
    bpy.context.collection.objects.link(trunk_obj)
    trunk_obj.data.materials.append(mat_bark)
    set_smooth(trunk_obj)
    box_uv(trunk_obj, scale=0.65)

    # Cluster of 6 sculpted coconuts nestled beneath the crownshaft (same bark material so PalmTrunk stays single-material!).
    top = trunk_center(1.0)
    parts = [trunk_obj]
    for i in range(6):
        ang = (i / 6.0) * math.tau + 0.35
        nut = create_sphere(
            f"Coconut_{i}",
            0.155,
            (top.x + math.cos(ang) * 0.25, top.y + math.sin(ang) * 0.25, top.z - 0.28 - (i % 2) * 0.11),
            mat_bark,
            scale=(0.86, 0.86, 1.15),
            segs=8,
            rings=6,
        )
        parts.append(nut)
    return join_objects(parts, "PalmTrunk")


def build_pinnate_fronds(mat_frond):
    """Builds 22 arched 3D fronds with curved central rachis + individual V-angled pinnate leaflets."""
    top = trunk_center(1.0)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    frond_tiers = [
        # (count, pitch_lift, length, droop, z_off, yaw_off)
        (6, 0.72, 3.3, 1.15, 0.12, 0.15),    # upper young crown fronds
        (8, 0.34, 4.15, 1.85, 0.02, 0.52),   # middle full sweeping fronds
        (8, 0.04, 3.85, 2.35, -0.10, 0.28),  # lower gracefully drooping fronds
    ]

    for count, lift, length, droop, z_off, yaw_off in frond_tiers:
        for fi in range(count):
            yaw = (fi / count) * math.tau + yaw_off + ((fi % 2) * 0.14)
            cy, sy = math.cos(yaw), math.sin(yaw)

            def spine_pt(t):
                r = t * length * (1.0 - 0.08 * t)
                h = math.sin(t * 1.45) * lift * 1.35 - (t * t) * droop
                return Vector((top.x + cy * r, top.y + sy * r, top.z + z_off + h))

            # Central tapered rachis ribbon (6 segments).
            rachis_steps = 6
            prev_l = prev_r = None
            for k in range(rachis_steps + 1):
                t = k / rachis_steps
                p = spine_pt(t)
                side_v = Vector((-sy, cy, 0.0))
                w = 0.048 * (1.0 - 0.72 * t)
                vl = bm.verts.new(p - side_v * w)
                vr = bm.verts.new(p + side_v * w)
                if prev_l is not None:
                    f = bm.faces.new((prev_l, prev_r, vr, vl))
                    for loop, uv in zip(f.loops, [(0.45, t - 0.16), (0.55, t - 0.16), (0.55, t), (0.45, t)]):
                        loop[uv_layer].uv = uv
                prev_l, prev_r = vl, vr

            # 12 pairs of sculpted 3D pinnate leaflets per frond (angled forward, V-folded, drooping tips!).
            pairs = 12
            for pi in range(pairs):
                t = 0.14 + (pi / (pairs - 1)) * 0.82
                p0 = spine_pt(t)
                p1 = spine_pt(min(1.0, t + 0.05))
                tang = (p1 - p0).normalized()
                side_v = Vector((-sy, cy, 0.0))
                envelope = math.sin(min(1.0, (t - 0.05) / 0.95) * math.pi) ** 0.65
                leaf_len = (0.52 + 0.76 * envelope) * (length / 4.0)
                leaf_w = 0.095 + 0.055 * envelope

                for s in (-1.0, 1.0):
                    # Sweep slightly forward along frond, rise into a V, then droop cleanly toward tip.
                    dir_v = (side_v * s * 0.86 + tang * 0.42 + Vector((0, 0, 0.18))).normalized()
                    mid_p = p0 + dir_v * (leaf_len * 0.55) + Vector((0, 0, -0.08 * leaf_len))
                    tip_p = p0 + dir_v * leaf_len + Vector((0, 0, -0.34 * leaf_len))
                    b_dir = tang * (leaf_w * 0.5)

                    v0 = bm.verts.new(p0 - b_dir * 0.6)
                    v1 = bm.verts.new(p0 + b_dir * 0.6)
                    v2 = bm.verts.new(mid_p + b_dir)
                    v3 = bm.verts.new(mid_p - b_dir)
                    v4 = bm.verts.new(tip_p)

                    f1 = bm.faces.new((v0, v1, v2, v3))
                    f2 = bm.faces.new((v3, v2, v4))
                    for loop, uv in zip(f1.loops, [(0.1, 0.0), (0.9, 0.0), (0.95, 0.55), (0.05, 0.55)]):
                        loop[uv_layer].uv = uv
                    for loop, uv in zip(f2.loops, [(0.05, 0.55), (0.95, 0.55), (0.5, 1.0)]):
                        loop[uv_layer].uv = uv

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("PalmLeaves")
    bm.to_mesh(mesh)
    bm.free()
    leaves_obj = bpy.data.objects.new("PalmLeaves", mesh)
    bpy.context.collection.objects.link(leaves_obj)
    leaves_obj.data.materials.append(mat_frond)
    set_smooth(leaves_obj)
    return leaves_obj


def main():
    reset_scene()
    out_path = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "../../games/aegis-island/public/assets/models/palm-hero.glb")
    )
    bark_tex = bake_pbr_textures("palm_bark", 256)
    frond_tex = bake_pbr_textures("palm_frond", 256)

    mat_bark = make_pbr_mat("palm_bark", 0x7c6248, roughness=0.90, metallic=0.0, tex_set=bark_tex, normal_strength=1.15)
    mat_nut = make_pbr_mat("palm_coconut", 0x5c4228, roughness=0.72, metallic=0.0)
    mat_frond = make_pbr_mat("palm_frond", 0x3a7a2c, roughness=0.58, metallic=0.0, tex_set=frond_tex, normal_strength=0.75)

    build_ringed_trunk(mat_bark, mat_nut)
    build_pinnate_fronds(mat_frond)
    export_glb(out_path, with_animations=False)


if __name__ == "__main__":
    main()
