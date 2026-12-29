"""Generates hero-quality NPR first-person viewmodel GLBs for Quiet Hours (charcoal-on-cotton-paper):
  - fp-mara-hands.glb (+ -lod.glb): Mara's sculpted left (lantern grip) & right (charcoal holder grip)
    hands with articulated knuckles, fingernails, tendons, turned wool coat cuffs & brass buttons
  - fp-brass-lantern.glb (+ -lod.glb): Victorian 8-wire caged harbour lantern (stepped base plinth,
    oil filler cap, wick thumbwheel, curved riveted bail handle, louvered chimney dome, inner glass
    globe, burner cone, layered teardrop flame core)
  - fp-charcoal-pencil.glb (+ -lod.glb): fluted hexagonal cedar charcoal holder, sculpted grip rings,
    crimped brass ferrule collar & faceted sharpened willow-charcoal tip

Clean rounded silhouettes tuned specifically for Quiet Hours' wobbly Sobel ink edges & 4-layer
willow-charcoal cross-hatching shader.
Run: /home/andrewv/.local/bin/blender --background --factory-startup --python scripts/blender-assets/build_quiet_hours_viewmodel.py
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hand_kit import (
    add_rounded_box,
    add_sphere,
    add_torus,
    build_sculpted_hand,
    export_viewmodel_glb,
    finalize_mesh,
    join_and_clean,
    lathe_profile,
    make_hero_mat,
    report_mesh_stats,
    tube_along_points,
)

OUT_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "../../games/quiet-hours/public/assets/models")
)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_mara_hands(lod=False):
    reset_scene()
    # Named materials cleanly map to Quiet Hours' NPR charcoal shader palettes at runtime!
    mat_skin = make_hero_mat("QH_Skin", 0xEDD9C5, roughness=0.78)
    mat_nail = make_hero_mat("QH_Nail", 0xF5E5D6, roughness=0.35)
    mat_cuff = make_hero_mat("QH_Cuff", 0x2C333C, roughness=0.92)
    mat_sleeve = make_hero_mat("QH_Sleeve", 0x3B434E, roughness=0.92)
    mat_brass = make_hero_mat("QH_Brass", 0xB88A48, roughness=0.35, metallic=0.85)

    left_parts = build_sculpted_hand(
        "MaraLeft", side=-1,
        skin_mat=mat_skin, nail_mat=mat_nail,
        cuff_mat=mat_cuff, sleeve_mat=mat_sleeve, button_mat=mat_brass,
        pose="lantern", lod=lod, sleeve_length=0.88, fingerless=False,
    )
    join_and_clean("Hand_Left", left_parts)

    right_parts = build_sculpted_hand(
        "MaraRight", side=1,
        skin_mat=mat_skin, nail_mat=mat_nail,
        cuff_mat=mat_cuff, sleeve_mat=mat_sleeve, button_mat=mat_brass,
        pose="pencil", lod=lod, sleeve_length=0.88, fingerless=False,
    )
    join_and_clean("Hand_Right", right_parts)

    suffix = "-lod" if lod else ""
    tris = report_mesh_stats(f"qh-mara-hands{suffix}")
    assert tris <= (7000 if lod else 24000), f"Tri budget exceeded: {tris}"
    export_viewmodel_glb(os.path.join(OUT_DIR, f"fp-mara-hands{suffix}.glb"), image_format="NONE")


def build_brass_lantern(lod=False):
    reset_scene()
    mat_iron = make_hero_mat("QH_LanternIron", 0x3F3830, roughness=0.68, metallic=0.65)
    mat_brass = make_hero_mat("QH_LanternBrass", 0x9C7842, roughness=0.38, metallic=0.88)
    mat_glass = make_hero_mat("QH_LanternGlass", 0xFFD884, roughness=0.14, emissive_hex=0xFFD06A, emissive_strength=0.9, alpha=0.65)
    mat_flame_outer = make_hero_mat("QH_FlameOuter", 0xFFCE6A, roughness=0.2, emissive_hex=0xFFC24D, emissive_strength=2.2)
    mat_flame_inner = make_hero_mat("QH_FlameInner", 0xFFF7D6, roughness=0.1, emissive_hex=0xFFF4C8, emissive_strength=3.6)

    segs = 14 if lod else 28
    # Origin at the TOP bail hinge point (0, 0, 0) so pendulum swing pivots naturally in Mara's hand!
    # Vertical axis inside Blender = Z (hanging downward toward -Z!)
    body_parts = []

    # Curved brass bail handle + side hinge lugs
    bail_pts = []
    bail_steps = 12 if lod else 22
    for i in range(bail_steps + 1):
        a = (i / bail_steps) * math.pi  # 0 (right) -> pi/2 (top) -> pi (left)
        bx = math.cos(a) * 0.088
        bz = -0.095 + math.sin(a) * 0.092
        bail_pts.append(Vector((bx, 0.0, bz)))
    body_parts.append(tube_along_points("Lantern_Bail", bail_pts, [0.0062] * len(bail_pts), mat_brass, segs=8 if lod else 12))

    # Top suspension ring
    body_parts.append(add_torus("Lantern_TopRing", 0.024, 0.0055, (0.0, 0.0, -0.072), mat_brass, rot=(math.pi / 2, 0, 0), segs=18, ring_segs=8))

    # Riveted side hinge lugs on chimney collar
    for s in (-1, 1):
        body_parts.append(add_rounded_box(f"Lantern_Lug_{s}", (0.022, 0.018, 0.026), (s * 0.088, 0.0, -0.098), mat_brass, bevel=0.004, segs=1))

    # Domed louvered brass chimney cap (centered around z = -0.10..-0.18)
    cap_profile = [
        (0.018, -0.072),
        (0.036, -0.082),
        (0.042, -0.105),
        (0.056, -0.120),
        (0.086, -0.145),
        (0.104, -0.168),
        (0.114, -0.182),
        (0.104, -0.188),
        (0.078, -0.184),
    ]
    body_parts.append(lathe_profile("Lantern_Cap", cap_profile, mat_iron, segs=segs))

    # Louvered vent rings on chimney neck
    if not lod:
        for vz in (-0.112, -0.126, -0.140):
            body_parts.append(add_torus(f"Lantern_Vent_{vz}", 0.046 + (-vz - 0.112) * 0.9, 0.0045, (0.0, 0.0, vz), mat_brass, segs=24, ring_segs=6))

    # Stepped flared brass oil reservoir base plinth (z = -0.34..-0.42)
    base_profile = [
        (0.002, -0.415),
        (0.108, -0.415),
        (0.112, -0.402),
        (0.100, -0.388),
        (0.092, -0.360),
        (0.082, -0.345),
        (0.072, -0.338),
        (0.002, -0.338),
    ]
    body_parts.append(lathe_profile("Lantern_Base", base_profile, mat_iron, segs=segs))

    # Decorative brass collar rings around base & mid waist
    body_parts.append(add_torus("Lantern_BaseRim", 0.096, 0.006, (0.0, 0.0, -0.355), mat_brass, segs=segs, ring_segs=8))
    body_parts.append(add_torus("Lantern_MidGuard", 0.092, 0.0065, (0.0, 0.0, -0.262), mat_brass, segs=segs, ring_segs=8))
    body_parts.append(add_torus("Lantern_UpperRim", 0.086, 0.006, (0.0, 0.0, -0.186), mat_brass, segs=segs, ring_segs=8))

    # Oil filler cap & wick thumbwheel stem on base
    body_parts.append(lathe_profile("Lantern_FillerCap", [(0.014, 0.0), (0.016, 0.014), (0.012, 0.020)], mat_brass, segs=12, loc=(0.056, -0.048, -0.362), rot=(0.35, 0.45, 0)))
    body_parts.append(tube_along_points("Lantern_WickStem", [Vector((0.0, 0.0, -0.345)), Vector((0.098, 0.0, -0.345))], [0.004, 0.004], mat_brass, segs=8))
    body_parts.append(lathe_profile("Lantern_WickWheel", [(0.016, -0.004), (0.016, 0.004)], mat_brass, segs=14, loc=(0.102, 0.0, -0.345), rot=(0, math.pi / 2, 0)))

    # Brass burner cone inside glass globe
    burner_profile = [
        (0.036, -0.340),
        (0.032, -0.320),
        (0.016, -0.304),
        (0.010, -0.296),
        (0.002, -0.296),
    ]
    body_parts.append(lathe_profile("Lantern_Burner", burner_profile, mat_brass, segs=16))

    # 8 curved brass cage guard wires bowing slightly outward around the glass globe
    n_struts = 6 if lod else 8
    for i in range(n_struts):
        a = (i / n_struts) * 2.0 * math.pi + math.pi / n_struts
        ca, sa = math.cos(a), math.sin(a)
        s_pts = [
            Vector((ca * 0.085, sa * 0.085, -0.184)),
            Vector((ca * 0.098, sa * 0.098, -0.228)),
            Vector((ca * 0.098, sa * 0.098, -0.294)),
            Vector((ca * 0.089, sa * 0.089, -0.352)),
        ]
        body_parts.append(tube_along_points(f"Lantern_Wire_{i}", s_pts, [0.0052] * 4, mat_brass, segs=6 if lod else 8))

    join_and_clean("Lantern_Frame", body_parts)

    # Bulged inner glass chimney globe (separate mesh so runtime skips Sobel edge pass & tints warmly!)
    glass_profile = [
        (0.064, -0.338),
        (0.078, -0.312),
        (0.080, -0.268),
        (0.072, -0.214),
        (0.062, -0.184),
    ]
    glass = lathe_profile("Lantern_Glass", glass_profile, mat_glass, segs=segs)
    finalize_mesh(glass, mat=mat_glass, smooth=True)

    # Layered sculpted teardrop flame core (separate node `flameCore` for live flicker scaling!)
    flame_outer = lathe_profile(
        "Flame_Outer",
        [(0.002, 0.0), (0.022, 0.016), (0.026, 0.036), (0.016, 0.064), (0.004, 0.092), (0.001, 0.098)],
        mat_flame_outer, segs=12, loc=(0, 0, -0.296),
    )
    flame_inner = lathe_profile(
        "Flame_Inner",
        [(0.002, 0.0), (0.012, 0.014), (0.013, 0.032), (0.006, 0.056), (0.001, 0.066)],
        mat_flame_inner, segs=10, loc=(0, 0, -0.294),
    )
    join_and_clean("flameCore", [flame_outer, flame_inner])

    suffix = "-lod" if lod else ""
    tris = report_mesh_stats(f"qh-brass-lantern{suffix}")
    assert tris <= (5000 if lod else 15000), f"Tri budget exceeded: {tris}"
    export_viewmodel_glb(os.path.join(OUT_DIR, f"fp-brass-lantern{suffix}.glb"), image_format="NONE")


def build_charcoal_pencil(lod=False):
    reset_scene()
    mat_cedar = make_hero_mat("QH_Cedar", 0x8A5D3E, roughness=0.72)
    mat_brass = make_hero_mat("QH_FerruleBrass", 0xC69850, roughness=0.30, metallic=0.88)
    mat_wood_cone = make_hero_mat("QH_SharpenedWood", 0xD8B992, roughness=0.82)
    mat_graphite = make_hero_mat("QH_CharcoalTip", 0x1A1C22, roughness=0.92)

    # Origin at the grip midpoint, shaft extending forward along +Z (matches runtime pencil angle!)
    shaft_segs = 6  # Authentic hexagonal drafting pencil silhouette — catches Sobel edges exquisitely!
    shaft = lathe_profile(
        "Pencil_Shaft",
        [(0.0085, -0.135), (0.0108, -0.125), (0.0112, 0.082), (0.0104, 0.095)],
        mat_cedar, segs=shaft_segs,
    )
    # Turned end cap finial
    cap = lathe_profile(
        "Pencil_EndCap",
        [(0.002, -0.148), (0.0095, -0.144), (0.0114, -0.132), (0.0114, -0.120)],
        mat_brass, segs=12 if lod else 18,
    )
    # Sculpted knurled/ribbed brass ferrule collar & sliding clutch ring
    ferrule = lathe_profile(
        "Pencil_Ferrule",
        [(0.0114, 0.074), (0.0126, 0.078), (0.0126, 0.118), (0.0108, 0.124)],
        mat_brass, segs=12 if lod else 20,
    )
    rings = []
    if not lod:
        for rz in (0.084, 0.096, 0.108):
            rings.append(add_torus(f"Pencil_Ring_{rz}", 0.0126, 0.0018, (0, 0, rz), mat_brass, segs=20, ring_segs=6))
        # Subtle turned finger-grip grooves on cedar barrel
        for gz in (-0.018, -0.006, 0.006):
            rings.append(add_torus(f"Pencil_Grip_{gz}", 0.0108, 0.0014, (0, 0, gz), mat_brass, segs=14, ring_segs=6))

    # Tapered sharpened cedar collar leading into faceted willow-charcoal stick!
    wood_cone = lathe_profile(
        "Pencil_WoodCone",
        [(0.0104, 0.120), (0.0068, 0.152), (0.0046, 0.165)],
        mat_wood_cone, segs=10 if lod else 16,
    )
    charcoal_tip = lathe_profile(
        "Pencil_GraphiteTip",
        [(0.0052, 0.158), (0.0040, 0.180), (0.0012, 0.198)],
        mat_graphite, segs=7 if lod else 10,
    )

    join_and_clean("Charcoal_Pencil", [shaft, cap, ferrule, wood_cone, charcoal_tip, *rings])

    suffix = "-lod" if lod else ""
    tris = report_mesh_stats(f"qh-charcoal-pencil{suffix}")
    assert tris <= (3000 if lod else 8000), f"Tri budget exceeded: {tris}"
    export_viewmodel_glb(os.path.join(OUT_DIR, f"fp-charcoal-pencil{suffix}.glb"), image_format="NONE")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    build_mara_hands(lod=False)
    build_brass_lantern(lod=False)
    build_charcoal_pencil(lod=False)
    build_mara_hands(lod=True)
    build_brass_lantern(lod=True)
    build_charcoal_pencil(lod=True)
    print("QUIET HOURS hero viewmodel GLBs complete!")


if __name__ == "__main__":
    main()
