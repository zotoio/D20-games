"""Generates hero-quality first-person viewmodel GLBs for Helios Drift (hard sci-fi aerospace):
  - fp-eva-hand.glb (+ -lod.glb): pressurized EVA gloved right hand & forearm (articulated pleated
    fingers wrapping cleanly around tool grip, silicone fingertip pads, armored dorsal knuckle
    carapace, machined titanium wrist disconnect ring with latch lugs, corrugated bellows, braided
    umbilical hose, wrist telemetry micro-screen, woven thermal cloth sleeve)
  - fp-cutter.glb (+ -lod.glb): hero Plasma Mining Lance (sculpted titanium receiver, ochre hazard
    collar, thermal rangefinder scope with AR lenses, side plasma capacitor cell with brass rings
    & amber gauge, cooling louvers, copper conduits, rubberized grip, trigger guard, reciprocating
    BarrelSlide with 4 brass induction coils & plasma muzzle dome)
  - fp-pulse.glb (+ -lod.glb): hero Tactical Pulse Carbine (chamfered ceramic/gunmetal shroud,
    skeletonized buttstock, elevated optical scope with sapphire lenses, detachable cyan energy
    magazine, ventilated handguard, angled foregrip, laser designator, reciprocating BoltSlide
    with fluted dual-stage barrel & slotted muzzle brake)

Run: /home/andrewv/.local/bin/blender --background --factory-startup --python scripts/blender-assets/build_helios_viewmodel.py
"""

import math
import os
import sys
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hand_kit import (
    add_rounded_box,
    add_sphere,
    add_torus,
    bake_hero_pbr,
    build_sculpted_hand,
    export_viewmodel_glb,
    join_and_clean,
    lathe_profile,
    make_hero_mat,
    report_mesh_stats,
    tube_along_points,
)

OUT_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "../../games/helios-drift/public/assets/models")
)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_eva_hand(tex_size=1024, lod=False):
    reset_scene()
    cloth_tex = bake_hero_pbr("tactical_cloth", tex_size, seed=21)
    ti_tex = bake_hero_pbr("eva_titanium", tex_size, seed=31)
    rub_tex = bake_hero_pbr("eva_rubber", min(512, tex_size), seed=41)

    mat_cloth = make_hero_mat("EVA_ThermalCloth", 0xFFFFFF, roughness=0.78, tex_set=cloth_tex, normal_strength=0.95)
    mat_rubber = make_hero_mat("EVA_GloveRubber", 0xFFFFFF, roughness=0.68, tex_set=rub_tex, normal_strength=0.9)
    mat_silicon = make_hero_mat("EVA_SiliconePads", 0x454E58, roughness=0.45)
    mat_ti = make_hero_mat("EVA_Titanium", 0xFFFFFF, roughness=0.28, metallic=0.88, tex_set=ti_tex, normal_strength=0.6)
    mat_clay = make_hero_mat("EVA_TrimClay", 0xB85A38, roughness=0.46, metallic=0.08)
    mat_cyan = make_hero_mat("EVA_TelemetryCyan", 0x62E2FF, roughness=0.2, emissive_hex=0x52DCFF, emissive_strength=2.6)
    mat_amber = make_hero_mat("EVA_LatchAmber", 0xFFB040, roughness=0.3, emissive_hex=0xFFA228, emissive_strength=1.8)

    parts = build_sculpted_hand(
        "EvaRight", side=1,
        skin_mat=mat_rubber, nail_mat=mat_silicon,
        glove_mat=mat_cloth, cuff_mat=mat_ti, sleeve_mat=mat_cloth,
        pose="grip", lod=lod, sleeve_length=0.58, fingerless=False,
        armored_knuckles=mat_ti,
    )

    # Machined titanium wrist disconnect ring with anodized latch lugs & red/amber lock tab
    parts.append(add_torus("EVA_WristRingDark", 0.049, 0.010, (0.0, -0.042, 0.0), mat_rubber, rot=(math.pi / 2, 0, 0), segs=22 if not lod else 14, ring_segs=8))
    parts.append(add_torus("EVA_WristRingChrome", 0.052, 0.0055, (0.0, -0.056, 0.0), mat_ti, rot=(math.pi / 2, 0, 0), segs=22 if not lod else 14, ring_segs=8))
    parts.append(add_rounded_box("EVA_LatchTab", (0.024, 0.032, 0.012), (0.048, -0.052, 0.008), mat_clay, bevel=0.003, segs=1))

    # Forearm wrist telemetry display module + glowing readout bars
    parts.append(add_rounded_box("EVA_WristPad", (0.048, 0.088, 0.014), (0.004, -0.142, 0.042), mat_rubber, rot=(-0.08, 0, 0), bevel=0.004, segs=1))
    parts.append(add_rounded_box("EVA_WristScreen", (0.036, 0.056, 0.004), (0.004, -0.142, 0.050), mat_cyan, rot=(-0.08, 0, 0), bevel=0.0, segs=0))
    parts.append(add_rounded_box("EVA_WristLED", (0.010, 0.008, 0.004), (0.016, -0.178, 0.050), mat_amber, rot=(-0.08, 0, 0), bevel=0.0, segs=0))

    # Corrugated forearm pressure bellows rings
    for i in range(3 if lod else 5):
        by = -0.086 - i * 0.046
        parts.append(add_torus(f"EVA_Bellow_{i}", 0.052 + i * 0.0028, 0.0065, (i * 0.003, by, -i * 0.006), mat_rubber, rot=(math.pi / 2, 0, 0), segs=20 if not lod else 12, ring_segs=7))

    # Braided pressure umbilical hose looping along the outer wrist
    parts.append(tube_along_points(
        "EVA_Umbilical",
        [Vector((0.046, -0.068, -0.018)), Vector((0.072, -0.155, -0.035)), Vector((0.082, -0.285, -0.052)), Vector((0.068, -0.44, -0.078))],
        [0.0105, 0.011, 0.011, 0.0115], mat_rubber, segs=10 if not lod else 6,
    ))

    join_and_clean("EVA_Hand_Right", parts)

    suffix = "-lod" if lod else ""
    tris = report_mesh_stats(f"hd-eva-hand{suffix}")
    assert tris <= (7000 if lod else 22000), f"Tri budget exceeded: {tris}"
    export_viewmodel_glb(os.path.join(OUT_DIR, f"fp-eva-hand{suffix}.glb"), image_format="WEBP", image_quality=88 if not lod else 78)


def build_cutter(tex_size=1024, lod=False):
    reset_scene()
    ti_tex = bake_hero_pbr("eva_titanium", tex_size, seed=51)
    brass_tex = bake_hero_pbr("aged_brass", min(512, tex_size), seed=61)
    rub_tex = bake_hero_pbr("eva_rubber", min(512, tex_size), seed=71)

    mat_ti = make_hero_mat("Cut_Titanium", 0xFFFFFF, roughness=0.34, metallic=0.82, tex_set=ti_tex, normal_strength=0.65)
    mat_dark = make_hero_mat("Cut_Anodized", 0x2B3138, roughness=0.46, metallic=0.68, tex_set=ti_tex, normal_strength=0.55)
    mat_ochre = make_hero_mat("Cut_OchreHazard", 0xD29534, roughness=0.42, metallic=0.14)
    mat_brass = make_hero_mat("Cut_Brass", 0xFFFFFF, roughness=0.28, metallic=0.92, tex_set=brass_tex, normal_strength=0.6)
    mat_rubber = make_hero_mat("Cut_GripRubber", 0xFFFFFF, roughness=0.72, tex_set=rub_tex, normal_strength=0.95)
    mat_lens = make_hero_mat("Cut_OpticLens", 0x163850, roughness=0.06, metallic=0.3, coat=1.0, coat_rough=0.03)
    mat_amber = make_hero_mat("Cut_AmberGlow", 0xFFB040, roughness=0.2, emissive_hex=0xFF9C24, emissive_strength=2.2)
    mat_green = make_hero_mat("Cut_ReadyGreen", 0x5CE89A, roughness=0.2, emissive_hex=0x44DC86, emissive_strength=2.0)

    segs = 14 if lod else 22
    # Blender +Y = forward muzzle (-Z in Three.js!), +Z = up (+Y in Three.js!)
    body = []

    # Sculpted beveled receiver chassis & hazard collar
    body.append(add_rounded_box("Cut_LowerRec", (0.082, 0.39, 0.082), (0, 0.015, -0.018), mat_dark, bevel=0.012, segs=2))
    body.append(add_rounded_box("Cut_UpperShroud", (0.090, 0.34, 0.064), (0, -0.005, 0.028), mat_ti, bevel=0.014, segs=2))
    body.append(add_rounded_box("Cut_HazardCollar", (0.098, 0.118, 0.044), (0, 0.082, 0.034), mat_ochre, bevel=0.010, segs=2))

    # Rear bulkhead cap + pressure dial + charge LEDs
    body.append(add_rounded_box("Cut_RearCap", (0.072, 0.042, 0.072), (0, -0.186, 0.006), mat_dark, bevel=0.009, segs=2))
    body.append(lathe_profile("Cut_RearValve", [(0.018, 0.0), (0.018, 0.024)], mat_ti, segs=14, loc=(0, -0.205, 0.024), rot=(math.pi / 2, 0, 0)))
    body.append(add_rounded_box("Cut_LedG", (0.022, 0.006, 0.008), (-0.019, -0.208, 0.046), mat_green, bevel=0.0, segs=0))
    body.append(add_rounded_box("Cut_LedA", (0.022, 0.006, 0.008), (0.019, -0.208, 0.046), mat_amber, bevel=0.0, segs=0))

    # Picatinny rail + machined thermal rangefinder scope with AR lenses
    body.append(add_rounded_box("Cut_Rail", (0.036, 0.22, 0.014), (0, 0.015, 0.068), mat_dark, bevel=0.003, segs=1))
    if not lod:
        for i in range(8):
            body.append(add_rounded_box(f"Cut_RailLug_{i}", (0.038, 0.012, 0.005), (0, -0.072 + i * 0.024, 0.077), mat_ti, bevel=0.001, segs=0))
    body.append(lathe_profile("Cut_ScopeTube", [(0.017, -0.056), (0.017, 0.056), (0.022, 0.074), (0.023, 0.098)], mat_dark, segs=segs, loc=(0, 0.046, 0.100), rot=(-math.pi / 2, 0, 0)))
    body.append(add_rounded_box("Cut_ScopeMountA", (0.026, 0.018, 0.026), (0, 0.014, 0.082), mat_dark, bevel=0.003, segs=1))
    body.append(add_rounded_box("Cut_ScopeMountB", (0.026, 0.018, 0.026), (0, 0.078, 0.082), mat_dark, bevel=0.003, segs=1))
    body.append(add_sphere("Cut_LensRear", 0.015, (0, -0.009, 0.100), mat_lens, scale=(1, 0.35, 1), segs=14, rings=8))
    body.append(add_sphere("Cut_LensFront", 0.020, (0, 0.144, 0.100), mat_lens, scale=(1, 0.35, 1), segs=14, rings=8))

    # Side cooling louvers & twin copper/brass thermal conduits
    for s in (-1, 1):
        for i in range(4 if lod else 6):
            body.append(add_rounded_box(f"Cut_Fin_{s}_{i}", (0.014, 0.012, 0.036), (s * 0.048, 0.018 + i * 0.022, 0.010), mat_ti, rot=(0.22, 0, 0), bevel=0.002, segs=1))
        body.append(tube_along_points(
            f"Cut_Pipe_{s}",
            [Vector((s * 0.040, -0.06, -0.034)), Vector((s * 0.050, 0.08, -0.034)), Vector((s * 0.044, 0.22, -0.018))],
            [0.0062, 0.0062, 0.0056], mat_brass, segs=8,
        ))

    # Left-side quick-release Plasma Capacitor Cell with brass retaining rings & amber gauge
    body.append(lathe_profile("Cut_CapCell", [(0.029, -0.075), (0.029, 0.075), (0.022, 0.090)], mat_dark, segs=segs, loc=(-0.058, -0.042, -0.014), rot=(-math.pi / 2, 0, 0)))
    for cy in (-0.092, 0.008):
        body.append(add_torus(f"Cut_CapRing_{cy}", 0.031, 0.0055, (-0.058, cy, -0.014), mat_brass, rot=(math.pi / 2, 0, 0), segs=segs, ring_segs=8))
    body.append(add_rounded_box("Cut_CapGlow", (0.008, 0.098, 0.018), (-0.084, -0.042, -0.014), mat_amber, bevel=0.002, segs=1))

    # Ergonomic rubber grip, trigger guard, trigger & forward stabilizer shroud
    body.append(add_rounded_box("Cut_Grip", (0.052, 0.068, 0.168), (0, -0.096, -0.118), mat_rubber, rot=(-0.30, 0, 0), bevel=0.014, segs=2))
    body.append(add_rounded_box("Cut_Guard", (0.024, 0.096, 0.010), (0, -0.018, -0.095), mat_dark, bevel=0.003, segs=1))
    body.append(add_rounded_box("Cut_Trigger", (0.010, 0.012, 0.032), (0, -0.036, -0.070), mat_ti, rot=(-0.35, 0, 0), bevel=0.002, segs=1))
    body.append(add_rounded_box("Cut_FwdShroud", (0.072, 0.175, 0.064), (0, 0.236, -0.028), mat_dark, bevel=0.012, segs=2))

    join_and_clean("Cutter_Body", body)

    # Reciprocating forward Plasma Focusing Lance assembly (`BarrelSlide`)
    slide = []
    slide.append(lathe_profile("Cut_BarrelOuter", [(0.027, 0.215), (0.024, 0.355), (0.019, 0.492)], mat_dark, segs=segs, rot=(-math.pi / 2, 0, 0)))
    slide.append(lathe_profile("Cut_BarrelInner", [(0.015, 0.220), (0.012, 0.506)], mat_ti, segs=14, rot=(-math.pi / 2, 0, 0)))
    for s in (-1, 1):
        slide.append(add_rounded_box(f"Cut_RailSide_{s}", (0.015, 0.24, 0.024), (s * 0.036, 0.345, 0.004), mat_dark, bevel=0.004, segs=1))
        slide.append(tube_along_points(f"Cut_RailRod_{s}", [Vector((s * 0.036, 0.215, 0.004)), Vector((s * 0.036, 0.492, 0.004))], [0.0062, 0.0062], mat_ti, segs=8))
    for cy, r in ((0.265, 0.038), (0.325, 0.036), (0.385, 0.033), (0.445, 0.029)):
        slide.append(add_torus(f"Cut_Coil_{cy}", r, 0.0066, (0, cy, 0.004), mat_brass, rot=(math.pi / 2, 0, 0), segs=segs, ring_segs=8))
    slide.append(add_sphere("Cut_EmitterCore", 0.014, (0, 0.498, 0.004), mat_amber, scale=(1, 0.55, 1), segs=14, rings=8))
    slide.append(add_sphere("Cut_MuzzleLens", 0.018, (0, 0.505, 0.004), mat_lens, scale=(1, 0.40, 1), segs=14, rings=8))
    join_and_clean("BarrelSlide", slide)

    suffix = "-lod" if lod else ""
    tris = report_mesh_stats(f"hd-cutter{suffix}")
    assert tris <= (6000 if lod else 18000), f"Tri budget exceeded: {tris}"
    export_viewmodel_glb(os.path.join(OUT_DIR, f"fp-cutter{suffix}.glb"), image_format="WEBP", image_quality=88 if not lod else 78)


def build_pulse(tex_size=1024, lod=False):
    reset_scene()
    ti_tex = bake_hero_pbr("eva_titanium", tex_size, seed=81)
    rub_tex = bake_hero_pbr("eva_rubber", min(512, tex_size), seed=91)

    mat_dark = make_hero_mat("Pulse_Anodized", 0x262C34, roughness=0.46, metallic=0.72, tex_set=ti_tex, normal_strength=0.55)
    mat_slate = make_hero_mat("Pulse_Slate", 0x45505A, roughness=0.42, metallic=0.62, tex_set=ti_tex, normal_strength=0.5)
    mat_ceramic = make_hero_mat("Pulse_Ceramic", 0xD2D8DE, roughness=0.28, coat=0.75, coat_rough=0.14)
    mat_chrome = make_hero_mat("Pulse_Chrome", 0xB8C4CE, roughness=0.22, metallic=0.92)
    mat_rubber = make_hero_mat("Pulse_Rubber", 0xFFFFFF, roughness=0.72, tex_set=rub_tex, normal_strength=0.95)
    mat_lens = make_hero_mat("Pulse_SapphireLens", 0x0B2C44, roughness=0.05, metallic=0.35, coat=1.0, coat_rough=0.02)
    mat_cyan = make_hero_mat("Pulse_CyanGlow", 0x52DCFF, roughness=0.18, emissive_hex=0x38D0FF, emissive_strength=2.5)

    segs = 14 if lod else 22
    body = []

    # Receiver + ceramic upper accent plate + skeletonized buttstock
    body.append(add_rounded_box("Pulse_Rec", (0.068, 0.42, 0.088), (0, 0.04, -0.010), mat_dark, bevel=0.012, segs=2))
    body.append(add_rounded_box("Pulse_Shroud", (0.074, 0.36, 0.052), (0, 0.035, 0.032), mat_slate, bevel=0.012, segs=2))
    body.append(add_rounded_box("Pulse_Ceramic", (0.078, 0.145, 0.026), (0, 0.14, 0.040), mat_ceramic, bevel=0.008, segs=2))
    body.append(add_rounded_box("Pulse_StockTop", (0.044, 0.18, 0.028), (0, -0.24, 0.028), mat_dark, bevel=0.006, segs=1))
    body.append(add_rounded_box("Pulse_ButtPad", (0.048, 0.024, 0.098), (0, -0.34, -0.012), mat_rubber, bevel=0.008, segs=1))
    body.append(tube_along_points("Pulse_StockStrut", [Vector((0, -0.16, -0.042)), Vector((0, -0.32, -0.048))], [0.0095, 0.0095], mat_chrome, segs=8))

    # Full-length Picatinny rail + elevated tactical optical scope
    body.append(add_rounded_box("Pulse_Rail", (0.034, 0.36, 0.012), (0, 0.065, 0.064), mat_dark, bevel=0.003, segs=1))
    if not lod:
        for i in range(12):
            body.append(add_rounded_box(f"Pulse_Lug_{i}", (0.036, 0.012, 0.005), (0, -0.088 + i * 0.024, 0.072), mat_chrome, bevel=0.001, segs=0))
    body.append(lathe_profile("Pulse_Scope", [(0.022, -0.072), (0.018, -0.040), (0.018, 0.078), (0.026, 0.105), (0.026, 0.125)], mat_dark, segs=segs, loc=(0, 0.045, 0.108), rot=(-math.pi / 2, 0, 0)))
    body.append(add_rounded_box("Pulse_MountA", (0.024, 0.022, 0.032), (0, -0.005, 0.084), mat_slate, bevel=0.003, segs=1))
    body.append(add_rounded_box("Pulse_MountB", (0.024, 0.022, 0.032), (0, 0.085, 0.084), mat_slate, bevel=0.003, segs=1))
    body.append(add_sphere("Pulse_LensRear", 0.020, (0, -0.028, 0.108), mat_lens, scale=(1, 0.35, 1), segs=14, rings=8))
    body.append(add_sphere("Pulse_LensFront", 0.023, (0, 0.170, 0.108), mat_lens, scale=(1, 0.35, 1), segs=14, rings=8))
    body.append(add_rounded_box("Pulse_ScopeLED", (0.012, 0.006, 0.006), (0, -0.032, 0.108), mat_cyan, bevel=0.0, segs=0))

    # Detachable cyan energy magazine + charge cells
    body.append(add_rounded_box("Pulse_Mag", (0.046, 0.078, 0.145), (0, 0.115, -0.108), mat_slate, rot=(0.18, 0, 0), bevel=0.008, segs=1))
    for s in (-1, 1):
        for i in range(4):
            body.append(add_rounded_box(f"Pulse_Cell_{s}_{i}", (0.006, 0.046, 0.012), (s * 0.025, 0.11 + i * 0.004, -0.075 - i * 0.022), mat_cyan, rot=(0.18, 0, 0), bevel=0.0, segs=0))

    # Pistol grip, angled foregrip, handguard & laser designator
    body.append(add_rounded_box("Pulse_Grip", (0.050, 0.064, 0.165), (0, -0.095, -0.118), mat_rubber, rot=(-0.28, 0, 0), bevel=0.014, segs=2))
    body.append(add_rounded_box("Pulse_ForeGrip", (0.044, 0.046, 0.095), (0, 0.32, -0.086), mat_rubber, rot=(0.22, 0, 0), bevel=0.010, segs=1))
    body.append(add_rounded_box("Pulse_Handguard", (0.068, 0.25, 0.076), (0, 0.36, 0.008), mat_slate, bevel=0.012, segs=2))
    for s in (-1, 1):
        body.append(add_rounded_box(f"Pulse_SideStrip_{s}", (0.006, 0.18, 0.008), (s * 0.036, 0.355, -0.012), mat_cyan, bevel=0.0, segs=0))
    body.append(add_rounded_box("Pulse_Laser", (0.042, 0.11, 0.032), (0, 0.42, -0.046), mat_dark, bevel=0.006, segs=1))
    body.append(add_sphere("Pulse_LaserLens", 0.011, (0, 0.476, -0.046), mat_lens, scale=(1, 0.4, 1), segs=12, rings=6))

    join_and_clean("Pulse_Body", body)

    # Reciprocating bolt carrier + fluted dual-stage railgun barrel & slotted muzzle brake (`BarrelSlide`)
    slide = []
    slide.append(add_rounded_box("Pulse_Bolt", (0.012, 0.09, 0.026), (0.036, -0.02, 0.018), mat_chrome, bevel=0.003, segs=1))
    slide.append(lathe_profile("Pulse_BarrelTop", [(0.018, 0.440), (0.015, 0.692)], mat_chrome, segs=segs, rot=(-math.pi / 2, 0, 0), loc=(0, 0, 0.014)))
    slide.append(lathe_profile("Pulse_BarrelBot", [(0.010, 0.430), (0.010, 0.655)], mat_chrome, segs=12, rot=(-math.pi / 2, 0, 0), loc=(0, 0, -0.014)))
    slide.append(add_rounded_box("Pulse_Brake", (0.034, 0.088, 0.044), (0, 0.668, 0.006), mat_dark, bevel=0.006, segs=1))
    slide.append(add_sphere("Pulse_MuzzleCore", 0.012, (0, 0.715, 0.014), mat_cyan, scale=(1, 0.45, 1), segs=12, rings=6))
    join_and_clean("BarrelSlide", slide)

    suffix = "-lod" if lod else ""
    tris = report_mesh_stats(f"hd-pulse{suffix}")
    assert tris <= (6000 if lod else 18000), f"Tri budget exceeded: {tris}"
    export_viewmodel_glb(os.path.join(OUT_DIR, f"fp-pulse{suffix}.glb"), image_format="WEBP", image_quality=88 if not lod else 78)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    build_eva_hand(tex_size=1024, lod=False)
    build_cutter(tex_size=1024, lod=False)
    build_pulse(tex_size=1024, lod=False)
    build_eva_hand(tex_size=512, lod=True)
    build_cutter(tex_size=512, lod=True)
    build_pulse(tex_size=512, lod=True)
    print("HELIOS DRIFT hero viewmodel GLBs complete!")


if __name__ == "__main__":
    main()
