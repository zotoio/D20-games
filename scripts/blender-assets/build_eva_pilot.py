"""Generates a high-detail, 19-bone rigged EVA Spacesuit Pilot GLB with 7 skeletal AnimationClips
for Helios Drift (player pilot + station marshallers/traders/engineers/EVA techs)."""

import math
import os
import sys
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (
    add_humanoid_animations,
    assign_rigid_or_blended_weights,
    bake_pbr_textures,
    build_humanoid_armature,
    create_box,
    create_cyl,
    create_loft_mesh,
    create_sphere,
    ellipse_ring,
    export_glb,
    make_pbr_mat,
    reset_scene,
)


def main():
    reset_scene()
    out_path = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "../../games/helios-drift/public/assets/models/eva-pilot.glb")
    )

    cloth_tex = bake_pbr_textures("tactical_cloth", 256)
    armor_tex = bake_pbr_textures("eva_ceramic", 256)

    # Neutral high-value albedo on runtime-tinted materials so pilot/crew themes multiply with exact fidelity!
    mat_suit = make_pbr_mat("suit_cloth", 0xf4f4f2, roughness=0.76, metallic=0.0, tex_set=cloth_tex, normal_strength=0.65)
    mat_armor = make_pbr_mat("suit_armor", 0xf6f6f4, roughness=0.40, metallic=0.08, tex_set=armor_tex, normal_strength=0.55)
    mat_trim = make_pbr_mat("trim_clay", 0xf4f4f2, roughness=0.48, metallic=0.05, tex_set=armor_tex, normal_strength=0.5)
    mat_accent = make_pbr_mat("accent_pack", 0xf0f0ee, roughness=0.50, metallic=0.22, tex_set=armor_tex, normal_strength=0.6)
    mat_dark = make_pbr_mat("dark_rubber", 0x262b32, roughness=0.68, metallic=0.08, tex_set=cloth_tex, normal_strength=0.6)
    mat_chrome = make_pbr_mat("chrome_titanium", 0xc0cad4, roughness=0.26, metallic=0.88)
    mat_brass = make_pbr_mat("brass_valves", 0xc99c52, roughness=0.30, metallic=0.84)
    mat_visor = make_pbr_mat("visor_gold", 0xd8a642, roughness=0.10, metallic=0.92)
    mat_led_amber = make_pbr_mat("emissive_amber", 0xffb347, roughness=0.2, emissive_hex=0xffaa33, emissive_strength=3.2)
    mat_led_cyan = make_pbr_mat("emissive_cyan", 0x62e2ff, roughness=0.2, emissive_hex=0x52dcff, emissive_strength=3.0)
    mat_led_red = make_pbr_mat("emissive_red", 0xff4030, roughness=0.2, emissive_hex=0xff3322, emissive_strength=3.6)
    mat_lamp = make_pbr_mat("emissive_lamp", 0xfff5dc, roughness=0.15, emissive_hex=0xfff2d2, emissive_strength=5.0)

    parts = []

    # ---- Sculpted continuous Torso + Pelvis (full pressurized EVA silhouette, subd-compensated) ----
    torso_rings = [
        ellipse_ring(0, 0.0, 0.79, 0.185, 0.145, 18),
        ellipse_ring(0, 0.005, 0.91, 0.225, 0.165, 18),
        ellipse_ring(0, 0.008, 1.04, 0.205, 0.152, 18),
        ellipse_ring(0, 0.012, 1.15, 0.212, 0.160, 18),
        ellipse_ring(0, 0.015, 1.27, 0.254, 0.188, 18, flat_back=0.14),
        ellipse_ring(0, 0.010, 1.38, 0.268, 0.192, 18, flat_back=0.18),
        ellipse_ring(0, 0.002, 1.46, 0.198, 0.158, 18),
        ellipse_ring(0, 0.0, 1.54, 0.115, 0.115, 18),
    ]
    torso_mesh = create_loft_mesh("EVA_TorsoSuit", torso_rings, mat_suit, cap_ends=True, subd=1)

    def w_torso(co):
        z = co.z
        if z < 1.02:
            return [("Hips", 1.0)]
        if z < 1.16:
            t = (z - 1.02) / 0.14
            return [("Hips", 1.0 - t), ("Spine", t)]
        if z < 1.32:
            t = (z - 1.16) / 0.16
            return [("Spine", 1.0 - t), ("Chest", t)]
        if z < 1.47:
            return [("Chest", 1.0)]
        t = min(1.0, (z - 1.47) / 0.08)
        return [("Chest", 1.0 - t), ("Neck", t)]

    parts.append((torso_mesh, w_torso))

    # Hard Upper Torso (HUT) contoured ceramic cuirass shell + shoulder yoke.
    hut_rings = [
        ellipse_ring(0, 0.016, 1.19, 0.195, 0.152, 18, flat_back=0.16),
        ellipse_ring(0, 0.022, 1.31, 0.236, 0.174, 18, flat_back=0.18),
        ellipse_ring(0, 0.016, 1.42, 0.232, 0.168, 18, flat_back=0.18),
        ellipse_ring(0, 0.004, 1.49, 0.162, 0.140, 18),
    ]
    parts.append((create_loft_mesh("EVA_HUT", hut_rings, mat_armor, cap_ends=True, subd=1), "Chest"))

    # Waist bearing belt + hip pouches + titanium buckle.
    parts.append((create_cyl("EVA_WaistBelt", 0.185, 0.188, 0.072, (0, 0.004, 1.02), mat_dark, segs=24, bevel=0.008), "Hips"))
    parts.append((create_box("EVA_BeltBuckle", (0.095, 0.036, 0.068), (0, 0.185, 1.02), mat_chrome, bevel=0.008), "Hips"))
    for s in (-1, 1):
        parts.append((create_box(f"EVA_HipPouch_{s}", (0.085, 0.125, 0.135), (s * 0.205, 0.01, 0.96), mat_trim, bevel=0.016), "Hips"))
        parts.append((create_box(f"EVA_ShoulderStrap_{s}", (0.058, 0.275, 0.28), (s * 0.148, 0.025, 1.36), mat_trim, bevel=0.014), "Chest"))
        parts.append((create_cyl(f"EVA_ScyeRing_{s}", 0.092, 0.092, 0.032, (s * 0.215, 0.0, 1.39), mat_chrome, rot=(0, math.pi / 2, 0), segs=20), "Chest"))

    # Neck disconnect collar ring.
    parts.append((create_cyl("EVA_NeckRing", 0.138, 0.145, 0.042, (0, 0.0, 1.50), mat_dark, segs=24, bevel=0.006), "Chest"))
    parts.append((create_cyl("EVA_NeckChrome", 0.142, 0.142, 0.016, (0, 0.0, 1.522), mat_chrome, segs=24), "Chest"))

    # Chest Display & Control Module (DCM) telemetry console with glowing OLED readouts & valves.
    parts.append((create_box("EVA_DCM_Body", (0.21, 0.075, 0.155), (0, 0.195, 1.31), mat_dark, rot=(-0.10, 0, 0), bevel=0.014), "Chest"))
    parts.append((create_box("EVA_DCM_Amber", (0.075, 0.01, 0.022), (-0.042, 0.233, 1.345), mat_led_amber, rot=(-0.10, 0, 0), bevel=0.0), "Chest"))
    parts.append((create_box("EVA_DCM_Cyan", (0.115, 0.01, 0.014), (0.01, 0.231, 1.315), mat_led_cyan, rot=(-0.10, 0, 0), bevel=0.0), "Chest"))
    parts.append((create_cyl("EVA_DCM_Valve", 0.022, 0.022, 0.028, (0.068, 0.23, 1.27), mat_brass, rot=(math.pi / 2, 0, 0), segs=14), "Chest"))

    # ---- Sculpted PLSS Life-Support Backpack (attached to Chest) ----
    parts.append((create_box("EVA_PLSS_Main", (0.34, 0.185, 0.46), (0, -0.235, 1.31), mat_accent, bevel=0.032), "Chest"))
    parts.append((create_box("EVA_PLSS_Cap", (0.29, 0.058, 0.17), (0, -0.33, 1.42), mat_armor, bevel=0.016), "Chest"))
    parts.append((create_box("EVA_PLSS_Radiator", (0.22, 0.035, 0.17), (0, -0.325, 1.21), mat_dark, bevel=0.008), "Chest"))
    for i in range(5):
        parts.append((create_box(f"EVA_RadFin_{i}", (0.195, 0.022, 0.012), (0, -0.342, 1.155 + i * 0.028), mat_chrome, bevel=0.002), "Chest"))
    parts.append((create_box("EVA_PLSS_Bar", (0.19, 0.014, 0.018), (0, -0.332, 1.335), mat_led_amber, bevel=0.0), "Chest"))
    for s in (-1, 1):
        # Twin high-pressure oxygen tanks + brass caps + RCS nozzle bells + rear red strobes.
        parts.append((create_cyl(f"EVA_O2Tank_{s}", 0.056, 0.056, 0.39, (s * 0.202, -0.245, 1.31), mat_chrome, segs=18, bevel=0.008), "Chest"))
        parts.append((create_sphere(f"EVA_O2Dome_{s}", 0.056, (s * 0.202, -0.245, 1.505), mat_chrome, scale=(1, 1, 0.65), segs=16, rings=10), "Chest"))
        parts.append((create_cyl(f"EVA_O2Valve_{s}", 0.022, 0.026, 0.045, (s * 0.202, -0.245, 1.545), mat_brass, segs=12), "Chest"))
        parts.append((create_cyl(f"EVA_Thruster_{s}", 0.054, 0.032, 0.095, (s * 0.115, -0.245, 1.04), mat_dark, segs=16), "Chest"))
        parts.append((create_box(f"EVA_Strobe_{s}", (0.034, 0.016, 0.046), (s * 0.125, -0.335, 1.50), mat_led_red, bevel=0.003), "Chest"))
    parts.append((create_cyl("EVA_Antenna", 0.006, 0.004, 0.36, (-0.125, -0.29, 1.69), mat_chrome, segs=8), "Chest"))
    parts.append((create_sphere("EVA_AntTip", 0.012, (-0.125, -0.29, 1.875), mat_led_cyan, segs=10, rings=8), "Chest"))

    # ---- Sculpted Panoramic EVA Helmet + Gold Reflective Visor (attached to Head) ----
    parts.append((create_sphere("EVA_HelmetShell", 0.158, (0, -0.015, 1.67), mat_armor, scale=(0.98, 1.05, 1.04), segs=26, rings=18), "Head"))
    parts.append((create_sphere("EVA_VisorGlass", 0.146, (0, 0.038, 1.665), mat_visor, scale=(0.92, 0.88, 0.78), segs=26, rings=18), "Head"))
    parts.append((create_box("EVA_HelmetCrest", (0.056, 0.235, 0.036), (0, -0.01, 1.83), mat_trim, bevel=0.014), "Head"))
    parts.append((create_box("EVA_HelmetBrow", (0.195, 0.075, 0.026), (0, 0.085, 1.78), mat_dark, rot=(-0.22, 0, 0), bevel=0.008), "Head"))
    parts.append((create_box("EVA_ChinGuard", (0.165, 0.095, 0.052), (0, 0.075, 1.555), mat_dark, rot=(0.14, 0, 0), bevel=0.014), "Head"))
    for s in (-1, 1):
        parts.append((create_cyl(f"EVA_EarPod_{s}", 0.048, 0.048, 0.048, (s * 0.158, -0.005, 1.665), mat_dark, rot=(0, math.pi / 2, 0), segs=16, bevel=0.006), "Head"))
        parts.append((create_box(f"EVA_LampPod_{s}", (0.048, 0.095, 0.048), (s * 0.148, 0.055, 1.745), mat_accent, bevel=0.012), "Head"))
        parts.append((create_cyl(f"EVA_LampLens_{s}", 0.017, 0.017, 0.012, (s * 0.148, 0.105, 1.745), mat_lamp, rot=(math.pi / 2, 0, 0), segs=12), "Head"))

    # ---- Sculpted Anatomical Arms (full pressurized EVA sleeves + pauldrons + elbow bellows + gloves) ----
    for side, s in [("L", -1.0), ("R", 1.0)]:
        arm_rings = [
            ellipse_ring(s * 0.215, 0.0, 1.42, 0.094, 0.094, 14),
            ellipse_ring(s * 0.238, 0.0, 1.26, 0.086, 0.086, 14),
            ellipse_ring(s * 0.252, 0.005, 1.12, 0.076, 0.078, 14),
            ellipse_ring(s * 0.264, 0.014, 0.98, 0.072, 0.074, 14),
            ellipse_ring(s * 0.272, 0.020, 0.84, 0.058, 0.058, 14),
        ]
        arm_mesh = create_loft_mesh(f"EVA_Arm_{side}", arm_rings, mat_suit, cap_ends=True, subd=1)

        def make_w_arm(sd):
            def fn(co):
                z = co.z
                if z > 1.18:
                    return [(f"UpperArm.{sd}", 1.0)]
                if z > 1.06:
                    t = (1.18 - z) / 0.12
                    return [(f"UpperArm.{sd}", 1.0 - t), (f"ForeArm.{sd}", t)]
                return [(f"ForeArm.{sd}", 1.0)]
            return fn

        parts.append((arm_mesh, make_w_arm(side)))
        # Sculpted ceramic shoulder pauldron + elbow rib pad + wrist cuff + sculpted tactical glove.
        parts.append((create_sphere(f"EVA_Pauldron_{side}", 0.106, (s * 0.242, 0.0, 1.385), mat_trim, scale=(0.98, 1.14, 1.18), segs=18, rings=12), f"UpperArm.{side}"))
        parts.append((create_cyl(f"EVA_ElbowBellow_{side}", 0.076, 0.076, 0.062, (s * 0.254, 0.005, 1.12), mat_dark, segs=16, bevel=0.008), f"ForeArm.{side}"))
        parts.append((create_cyl(f"EVA_WristRing_{side}", 0.058, 0.058, 0.040, (s * 0.272, 0.022, 0.855), mat_chrome, segs=16), f"ForeArm.{side}"))
        parts.append((create_box(f"EVA_Glove_{side}", (0.074, 0.098, 0.118), (s * 0.276, 0.032, 0.785), mat_dark, bevel=0.024), f"Hand.{side}"))

    # ---- Sculpted Anatomical Legs (full pressurized EVA trousers + knee pads + heavy magnetic boots) ----
    for side, s in [("L", -1.0), ("R", 1.0)]:
        leg_rings = [
            ellipse_ring(s * 0.106, 0.0, 0.97, 0.126, 0.132, 16),
            ellipse_ring(s * 0.110, 0.008, 0.72, 0.112, 0.118, 16),
            ellipse_ring(s * 0.112, 0.012, 0.49, 0.096, 0.102, 16),
            ellipse_ring(s * 0.112, -0.004, 0.30, 0.098, 0.104, 16),
            ellipse_ring(s * 0.112, -0.010, 0.10, 0.078, 0.084, 16),
        ]
        leg_mesh = create_loft_mesh(f"EVA_Leg_{side}", leg_rings, mat_suit, cap_ends=True, subd=1)

        def make_w_leg(sd):
            def fn(co):
                z = co.z
                if z > 0.56:
                    return [(f"Thigh.{sd}", 1.0)]
                if z > 0.42:
                    t = (0.56 - z) / 0.14
                    return [(f"Thigh.{sd}", 1.0 - t), (f"Shin.{sd}", t)]
                return [(f"Shin.{sd}", 1.0)]
            return fn

        parts.append((leg_mesh, make_w_leg(side)))
        # Beveled knee armor shell + shin greave + sculpted heavy magnetic EVA boot.
        parts.append((create_box(f"EVA_KneePad_{side}", (0.098, 0.068, 0.115), (s * 0.110, 0.072, 0.49), mat_armor, bevel=0.024), f"Shin.{side}"))
        parts.append((create_cyl(f"EVA_AnkleCuff_{side}", 0.068, 0.072, 0.055, (s * 0.110, -0.005, 0.13), mat_trim, segs=16, bevel=0.006), f"Shin.{side}"))
        parts.append((create_box(f"EVA_BootUpper_{side}", (0.118, 0.245, 0.105), (s * 0.110, 0.052, 0.062), mat_dark, bevel=0.026), f"Foot.{side}"))
        parts.append((create_box(f"EVA_BootSole_{side}", (0.126, 0.262, 0.036), (s * 0.110, 0.054, 0.018), mat_chrome, bevel=0.008), f"Foot.{side}"))

    arm_obj = build_humanoid_armature("EVAPilotRig")
    assign_rigid_or_blended_weights(arm_obj, parts)
    add_humanoid_animations(arm_obj)
    export_glb(out_path, with_animations=True)


if __name__ == "__main__":
    main()
