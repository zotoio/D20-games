"""Generates a high-detail, 19-bone rigged Resistance Humanoid GLB with 7 skeletal AnimationClips
for Isle of Aegis (Commander Okafor, Resistance NPCs, Chaos Bots, Remote Players)."""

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
        os.path.join(os.path.dirname(__file__), "../../games/aegis-island/public/assets/models/resistance-human.glb")
    )

    cloth_tex = bake_pbr_textures("tactical_cloth", 256)
    armor_tex = bake_pbr_textures("eva_ceramic", 256)

    mat_skin = make_pbr_mat("skin_face", 0x946246, roughness=0.68, metallic=0.0)
    mat_lips = make_pbr_mat("skin_lips", 0x703e34, roughness=0.58, metallic=0.0)
    mat_hair = make_pbr_mat("hair_dark", 0x1c1512, roughness=0.84, metallic=0.0, tex_set=cloth_tex, normal_strength=0.5)
    mat_eye_w = make_pbr_mat("eye_sclera", 0xd8cfc4, roughness=0.18, metallic=0.0)
    mat_eye_i = make_pbr_mat("eye_iris", 0x1a1410, roughness=0.10, metallic=0.0)
    # Neutral high-value albedo on runtime-tinted cloth/armor so per-NPC tints multiply cleanly!
    mat_suit = make_pbr_mat("suit_cloth", 0xf0f0ee, roughness=0.84, metallic=0.0, tex_set=cloth_tex, normal_strength=0.75)
    mat_armor = make_pbr_mat("armor_plate", 0xf0f0ee, roughness=0.46, metallic=0.12, tex_set=armor_tex, normal_strength=0.65)
    mat_gear = make_pbr_mat("gear_carbon", 0x22262c, roughness=0.62, metallic=0.12, tex_set=cloth_tex, normal_strength=0.6)
    mat_metal = make_pbr_mat("metal_chrome", 0xaeb8c2, roughness=0.30, metallic=0.85)
    mat_visor = make_pbr_mat("visor_goggles", 0x245d68, roughness=0.12, metallic=0.75)
    mat_accent = make_pbr_mat("accent_glow", 0x48e4c8, roughness=0.25, emissive_hex=0x38d8be, emissive_strength=2.4)

    parts = []

    # ---- Sculpted Anatomical Jacket + Cargo Pelvis (full athletic silhouette, subd-compensated) ----
    torso_rings = [
        ellipse_ring(0, 0.0, 0.79, 0.175, 0.130, 18),
        ellipse_ring(0, 0.004, 0.90, 0.210, 0.148, 18),
        ellipse_ring(0, 0.006, 1.04, 0.182, 0.136, 18),
        ellipse_ring(0, 0.010, 1.18, 0.200, 0.148, 18),
        ellipse_ring(0, 0.014, 1.32, 0.236, 0.164, 18, flat_back=0.14),
        ellipse_ring(0, 0.008, 1.43, 0.244, 0.160, 18, flat_back=0.16),
        ellipse_ring(0, 0.0, 1.50, 0.148, 0.122, 18),
    ]
    torso_mesh = create_loft_mesh("Res_Torso", torso_rings, mat_suit, cap_ends=True, subd=1)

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
        return [("Chest", 1.0)]

    parts.append((torso_mesh, w_torso))

    # Sculpted SAPI Ballistic Ceramic Plate Carrier (front/back plates, shoulder yoke, MOLLE pouches & radio).
    parts.append((create_box("Res_FrontPlate", (0.295, 0.072, 0.295), (0, 0.135, 1.29), mat_armor, rot=(-0.06, 0, 0), bevel=0.024), "Chest"))
    parts.append((create_box("Res_UpperSternum", (0.22, 0.036, 0.11), (0, 0.162, 1.355), mat_armor, rot=(-0.12, 0, 0), bevel=0.012), "Chest"))
    parts.append((create_box("Res_BackPlate", (0.30, 0.068, 0.31), (0, -0.132, 1.29), mat_armor, bevel=0.024), "Chest"))
    parts.append((create_cyl("Res_ScarfCollar", 0.095, 0.112, 0.065, (0, 0.0, 1.495), mat_gear, segs=20, bevel=0.012), "Chest"))
    parts.append((create_box("Res_AccentTag", (0.095, 0.012, 0.020), (0.065, 0.184, 1.385), mat_accent, bevel=0.0), "Chest"))
    for i in (-1, 0, 1):
        parts.append((create_box(f"Res_MagPouch_{i}", (0.072, 0.052, 0.112), (i * 0.088, 0.182, 1.19), mat_gear, bevel=0.012), "Chest"))
    parts.append((create_box("Res_Radio", (0.062, 0.044, 0.115), (-0.115, 0.174, 1.33), mat_gear, bevel=0.010), "Chest"))
    parts.append((create_cyl("Res_RadioAnt", 0.006, 0.004, 0.22, (-0.13, 0.172, 1.47), mat_metal, segs=8), "Chest"))
    for s in (-1, 1):
        parts.append((create_box(f"Res_Strap_{s}", (0.076, 0.24, 0.042), (s * 0.118, 0.005, 1.448), mat_armor, bevel=0.012), "Chest"))

    # Tactical belt, holsters & buckle.
    parts.append((create_cyl("Res_Belt", 0.172, 0.175, 0.062, (0, 0.004, 1.00), mat_gear, segs=22, bevel=0.006), "Hips"))
    parts.append((create_box("Res_Buckle", (0.078, 0.032, 0.058), (0, 0.175, 1.00), mat_metal, bevel=0.006), "Hips"))
    for s in (-1, 1):
        parts.append((create_box(f"Res_Holster_{s}", (0.075, 0.105, 0.135), (s * 0.188, 0.0, 0.94), mat_gear, bevel=0.014), "Hips"))

    # ---- Sculpted Anatomical Head (neck, jawline, cranium, nose, lips, eyes, layered hair, forehead goggles) ----
    neck_rings = [
        ellipse_ring(0, -0.004, 1.48, 0.058, 0.058, 14),
        ellipse_ring(0, 0.0, 1.57, 0.050, 0.052, 14),
    ]
    parts.append((create_loft_mesh("Res_Neck", neck_rings, mat_skin, cap_ends=True, subd=1), "Neck"))
    # Organic sculpted head profile.
    head_rings = [
        ellipse_ring(0, 0.038, 1.572, 0.038, 0.048, 18),  # chin
        ellipse_ring(0, 0.025, 1.615, 0.068, 0.078, 18),  # jaw
        ellipse_ring(0, 0.014, 1.665, 0.088, 0.098, 18),  # cheeks
        ellipse_ring(0, 0.006, 1.715, 0.092, 0.105, 18),  # brow
        ellipse_ring(0, -0.004, 1.765, 0.086, 0.102, 18),  # forehead
        ellipse_ring(0, -0.008, 1.805, 0.058, 0.070, 18),  # crown
    ]
    parts.append((create_loft_mesh("Res_HeadSculpt", head_rings, mat_skin, cap_ends=True, subd=1), "Head"))
    parts.append((create_box("Res_Nose", (0.020, 0.032, 0.042), (0, 0.108, 1.672), mat_skin, rot=(0.18, 0, 0), bevel=0.008), "Head"))
    parts.append((create_box("Res_Lips", (0.036, 0.014, 0.012), (0, 0.096, 1.622), mat_lips, bevel=0.004), "Head"))
    for s in (-1, 1):
        parts.append((create_sphere(f"Res_Ear_{s}", 0.020, (s * 0.088, -0.005, 1.675), mat_skin, scale=(0.45, 0.85, 1.3), segs=10, rings=8), "Head"))
        parts.append((create_sphere(f"Res_EyeW_{s}", 0.012, (s * 0.032, 0.096, 1.692), mat_eye_w, scale=(1.15, 0.45, 0.65), segs=10, rings=8), "Head"))
        parts.append((create_sphere(f"Res_EyeI_{s}", 0.0075, (s * 0.032, 0.101, 1.692), mat_eye_i, scale=(0.95, 0.40, 0.92), segs=10, rings=8), "Head"))
        parts.append((create_box(f"Res_Brow_{s}", (0.034, 0.012, 0.007), (s * 0.032, 0.102, 1.708), mat_hair, rot=(0, 0, -s * 0.12), bevel=0.002), "Head"))

    # Layered sculpted hair crown + side locks + low tactical bun.
    parts.append((create_sphere("Res_HairCrown", 0.102, (0, -0.012, 1.735), mat_hair, scale=(0.98, 1.06, 0.96), segs=20, rings=14), "Head"))
    parts.append((create_sphere("Res_HairBun", 0.056, (0, -0.112, 1.695), mat_hair, scale=(0.92, 0.96, 1.08), segs=14, rings=10), "Head"))
    # Forehead-mounted tactical goggles (pushed up so face/eyes stay clear!).
    parts.append((create_box("Res_GoggleFrame", (0.155, 0.036, 0.038), (0, 0.092, 1.758), mat_gear, rot=(0.35, 0, 0), bevel=0.010), "Head"))
    for s in (-1, 1):
        parts.append((create_box(f"Res_GoggleLens_{s}", (0.058, 0.016, 0.028), (s * 0.038, 0.106, 1.762), mat_visor, rot=(0.35, 0, 0), bevel=0.004), "Head"))

    # ---- Sculpted Arms (fuller tactical sleeves + shoulder armor + gloved hands) ----
    for side, s in [("L", -1.0), ("R", 1.0)]:
        arm_rings = [
            ellipse_ring(s * 0.205, 0.0, 1.42, 0.084, 0.086, 14),
            ellipse_ring(s * 0.232, 0.0, 1.26, 0.074, 0.076, 14),
            ellipse_ring(s * 0.250, 0.005, 1.12, 0.064, 0.066, 14),
            ellipse_ring(s * 0.262, 0.014, 0.98, 0.062, 0.064, 14),
            ellipse_ring(s * 0.270, 0.022, 0.84, 0.048, 0.050, 14),
        ]
        arm_mesh = create_loft_mesh(f"Res_Arm_{side}", arm_rings, mat_suit, cap_ends=True, subd=1)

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
        parts.append((create_box(f"Res_ShoulderPad_{side}", (0.082, 0.145, 0.138), (s * 0.238, 0.0, 1.375), mat_armor, rot=(0, -s * 0.18, 0), bevel=0.024), f"UpperArm.{side}"))
        parts.append((create_box(f"Res_Bracer_{side}", (0.082, 0.092, 0.122), (s * 0.266, 0.018, 0.92), mat_gear, bevel=0.018), f"ForeArm.{side}"))
        parts.append((create_box(f"Res_Glove_{side}", (0.066, 0.088, 0.112), (s * 0.276, 0.032, 0.785), mat_gear, bevel=0.018), f"Hand.{side}"))

    # ---- Sculpted Legs (full athletic cargo trousers overlapping pelvis + knee pads + combat boots) ----
    for side, s in [("L", -1.0), ("R", 1.0)]:
        leg_rings = [
            ellipse_ring(s * 0.098, 0.0, 0.97, 0.116, 0.122, 16),
            ellipse_ring(s * 0.105, 0.008, 0.72, 0.100, 0.106, 16),
            ellipse_ring(s * 0.108, 0.012, 0.49, 0.084, 0.088, 16),
            ellipse_ring(s * 0.108, -0.004, 0.30, 0.086, 0.092, 16),
            ellipse_ring(s * 0.108, -0.010, 0.10, 0.068, 0.072, 16),
        ]
        leg_mesh = create_loft_mesh(f"Res_Leg_{side}", leg_rings, mat_suit, cap_ends=True, subd=1)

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
        parts.append((create_box(f"Res_ThighPouch_{side}", (0.048, 0.112, 0.145), (s * 0.175, 0.005, 0.72), mat_gear, bevel=0.014), f"Thigh.{side}"))
        parts.append((create_box(f"Res_KneePad_{side}", (0.086, 0.058, 0.105), (s * 0.110, 0.064, 0.49), mat_armor, bevel=0.020), f"Shin.{side}"))
        parts.append((create_box(f"Res_Boot_{side}", (0.106, 0.235, 0.115), (s * 0.110, 0.048, 0.060), mat_gear, bevel=0.024), f"Foot.{side}"))

    arm_obj = build_humanoid_armature("ResistanceRig")
    assign_rigid_or_blended_weights(arm_obj, parts)
    add_humanoid_animations(arm_obj)
    export_glb(out_path, with_animations=True)


if __name__ == "__main__":
    main()
