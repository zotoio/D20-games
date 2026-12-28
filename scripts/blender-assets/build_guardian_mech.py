"""Generates a menacing, high-detail sci-fi Guardian War-Walker GLB in headless Blender 5.2
for Helios Drift. Exports cleanly separated named parts (Body, Head, LegUpper, LegLower)
so Helios's existing aim/stride/stomp controller animates them seamlessly."""

import math
import os
import sys
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (
    bake_pbr_textures,
    create_box,
    create_cyl,
    create_loft_mesh,
    create_sphere,
    ellipse_ring,
    export_glb,
    join_objects,
    make_pbr_mat,
    reset_scene,
)


def main():
    reset_scene()
    out_path = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "../../games/helios-drift/public/assets/models/guardian-mech.glb")
    )

    armor_tex = bake_pbr_textures("aerospace_panel", 256)

    mat_armor = make_pbr_mat("guard_armor", 0xb2bcc6, roughness=0.38, metallic=0.46, tex_set=armor_tex, normal_strength=0.9)
    mat_livery = make_pbr_mat("guard_ochre", 0xe69830, roughness=0.36, metallic=0.14, tex_set=armor_tex, normal_strength=0.65)
    mat_dark = make_pbr_mat("guard_chassis", 0x363d44, roughness=0.52, metallic=0.58, tex_set=armor_tex, normal_strength=0.75)
    mat_chrome = make_pbr_mat("guard_piston", 0xd4dee8, roughness=0.20, metallic=0.92)
    mat_brass = make_pbr_mat("guard_coils", 0xdca84c, roughness=0.28, metallic=0.86)
    mat_eye = make_pbr_mat("guard_eye", 0xff3b18, roughness=0.12, emissive_hex=0xff3212, emissive_strength=6.8)
    mat_vent = make_pbr_mat("guard_vent", 0xffa834, roughness=0.2, emissive_hex=0xff9424, emissive_strength=3.6)

    # ---- 1. BODY (pelvic turntable + armored undercarriage centered at origin, standing ~2.25m high) ----
    body_parts = []
    # Hexagonal heavy armored pelvis carriage at z = 2.05m (Three.js y = 2.05m).
    pelvis_rings = [
        ellipse_ring(0, 0, 1.72, 0.72, 0.85, 8),
        ellipse_ring(0, 0, 1.98, 1.08, 1.18, 8),
        ellipse_ring(0, 0, 2.22, 0.94, 1.02, 8),
    ]
    body_parts.append(create_loft_mesh("G_Pelvis", pelvis_rings, mat_dark, cap_ends=True, subd=0))
    body_parts.append(create_cyl("G_TurretRing", 0.78, 0.84, 0.22, (0, 0, 2.26), mat_chrome, segs=24, bevel=0.015))
    body_parts.append(create_box("G_BellyReactor", (0.72, 0.92, 0.26), (0, 0, 1.66), mat_armor, bevel=0.04))
    body_parts.append(create_box("G_ReactorGlow", (0.32, 0.42, 0.08), (0, 0, 1.54), mat_vent, bevel=0.01))
    # 4 armored hip gimbal housings matching hips at (±0.95, ±0.95, 2.05).
    for sx in (-1, 1):
        for sy in (-1, 1):
            body_parts.append(create_cyl(f"G_HipMount_{sx}_{sy}", 0.26, 0.28, 0.34, (sx * 0.88, sy * 0.88, 2.05), mat_livery, rot=(0, math.pi / 2, math.atan2(sy, sx)), segs=14, bevel=0.018))
            body_parts.append(create_sphere(f"G_HipBall_{sx}_{sy}", 0.21, (sx * 0.98, sy * 0.98, 2.05), mat_chrome, segs=14, rings=10))
    join_objects(body_parts, "Body")

    # ---- 2. HEAD / AIMING TURRET (local origin at neck pivot (0,0,0), mounted at y=2.36m in Three.js) ----
    head_parts = []
    # Sloped reactive-armor hexagonal warhead hull (+Y forward in Blender -> -Z in Three.js).
    hull_rings = [
        ellipse_ring(0, 0.05, 0.04, 0.95, 1.18, 8),
        ellipse_ring(0, 0.08, 0.44, 1.24, 1.48, 8),
        ellipse_ring(0, -0.05, 0.96, 1.02, 1.22, 8),
        ellipse_ring(0, -0.15, 1.18, 0.68, 0.82, 8),
    ]
    head_parts.append(create_loft_mesh("G_HeadHull", hull_rings, mat_armor, cap_ends=True, subd=0))
    # Sloped ochre/titanium brow glacis armor & rear reactor bustle.
    head_parts.append(create_box("G_Glacis", (1.42, 0.62, 0.24), (0, 1.12, 0.82), mat_livery, rot=(-0.38, 0, 0), bevel=0.035))
    head_parts.append(create_box("G_Bustle", (1.28, 0.72, 0.68), (0, -1.18, 0.62), mat_dark, bevel=0.045))
    # Glowing dorsal cooling louvers.
    for i in range(4):
        head_parts.append(create_box(f"G_Vent_{i}", (0.82, 0.08, 0.06), (0, -1.56, 0.44 + i * 0.14), mat_vent, bevel=0.008))
    # Menacing recessed glowing crimson optical iris & armored visor cowl.
    head_parts.append(create_cyl("G_OpticBezel", 0.36, 0.42, 0.28, (0, 1.38, 0.52), mat_dark, rot=(math.pi / 2, 0, 0), segs=20, bevel=0.02))
    head_parts.append(create_cyl("G_OpticChrome", 0.32, 0.32, 0.08, (0, 1.50, 0.52), mat_chrome, rot=(math.pi / 2, 0, 0), segs=20))
    head_parts.append(create_sphere("G_OpticCore", 0.24, (0, 1.51, 0.52), mat_eye, scale=(1.0, 0.48, 1.0), segs=18, rings=12))
    # Twin heavy shoulder-mounted rotary plasma cannons (+Y forward).
    for s in (-1, 1):
        head_parts.append(create_box(f"G_GunPod_{s}", (0.46, 1.28, 0.52), (s * 1.34, 0.35, 0.52), mat_dark, bevel=0.04))
        head_parts.append(create_box(f"G_GunShield_{s}", (0.14, 1.15, 0.56), (s * 1.58, 0.32, 0.55), mat_livery, bevel=0.025))
        head_parts.append(create_cyl(f"G_BarrelTop_{s}", 0.085, 0.098, 1.85, (s * 1.34, 1.65, 0.62), mat_chrome, rot=(math.pi / 2, 0, 0), segs=14))
        head_parts.append(create_cyl(f"G_BarrelBot_{s}", 0.085, 0.098, 1.85, (s * 1.34, 1.65, 0.42), mat_chrome, rot=(math.pi / 2, 0, 0), segs=14))
        head_parts.append(create_cyl(f"G_Coil_{s}", 0.145, 0.145, 0.26, (s * 1.34, 1.48, 0.52), mat_brass, rot=(math.pi / 2, 0, 0), segs=16, bevel=0.015))
        head_parts.append(create_cyl(f"G_MuzzleGlow_{s}", 0.068, 0.068, 0.06, (s * 1.34, 2.58, 0.62), mat_eye, rot=(math.pi / 2, 0, 0), segs=12))
    # Sensor mast & radar dish on dorsal hull.
    head_parts.append(create_cyl("G_Mast", 0.032, 0.024, 0.92, (-0.42, -0.58, 1.56), mat_chrome, segs=10))
    head_parts.append(create_sphere("G_AntBeacon", 0.055, (-0.42, -0.58, 2.04), mat_eye, segs=10, rings=8))
    join_objects(head_parts, "Head")

    # ---- 3. LEG UPPER (hanging down -Z from hip origin (0,0,0) to knee at (0,0,-1.28)) ----
    upper_parts = []
    upper_parts.append(create_box("G_ThighCore", (0.28, 0.34, 1.24), (0, 0.0, -0.62), mat_dark, bevel=0.035))
    upper_parts.append(create_box("G_ThighArmor", (0.34, 0.22, 0.96), (0, 0.16, -0.58), mat_armor, bevel=0.03))
    upper_parts.append(create_cyl("G_ThighPiston", 0.062, 0.062, 0.98, (0, -0.18, -0.62), mat_chrome, segs=12))
    upper_parts.append(create_cyl("G_KneeJoint", 0.22, 0.22, 0.38, (0, 0, -1.28), mat_livery, rot=(0, math.pi / 2, 0), segs=16, bevel=0.02))
    join_objects(upper_parts, "LegUpper")

    # ---- 4. LEG LOWER (hanging down -Z from knee origin (0,0,0) to heavy 3-toed foot at -1.55) ----
    lower_parts = []
    lower_parts.append(create_cyl("G_ShinStrut", 0.11, 0.16, 1.44, (0, 0, -0.72), mat_dark, segs=14, bevel=0.015))
    lower_parts.append(create_box("G_ShinGreave", (0.28, 0.20, 0.98), (0, 0.14, -0.66), mat_armor, bevel=0.03))
    lower_parts.append(create_box("G_ShinStripe", (0.29, 0.06, 0.22), (0, 0.23, -0.52), mat_livery, bevel=0.012))
    lower_parts.append(create_cyl("G_ShinPiston", 0.048, 0.048, 1.15, (0, -0.15, -0.68), mat_chrome, segs=12))
    # Heavy 3-toed mechanical anchor foot.
    lower_parts.append(create_cyl("G_AnkleBlock", 0.22, 0.18, 0.24, (0, 0, -1.44), mat_dark, segs=12, bevel=0.02))
    for i in range(3):
        a = (i / 3.0) * math.tau + math.pi / 6
        lower_parts.append(create_box(f"G_Toe_{i}", (0.16, 0.42, 0.12), (math.cos(a) * 0.26, math.sin(a) * 0.26, -1.54), mat_armor, rot=(0, 0, a - math.pi / 2), bevel=0.02))
    join_objects(lower_parts, "LegLower")

    export_glb(out_path, with_animations=False)


if __name__ == "__main__":
    main()
