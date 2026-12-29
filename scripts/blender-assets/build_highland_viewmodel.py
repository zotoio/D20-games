"""Generates hero-quality first-person viewmodel GLBs for Highland Fury (woolly stop-motion diorama):
  - fp-hands.glb (+ -lod.glb): sculpted left (carry) & right (grip) hands with knuckles, fingernails,
    cosy oatmeal cable-knit fingerless gloves, ribbed cuffs & wool tweed sweater sleeves
  - fp-brush-boar.glb (+ -lod.glb): Oiled-Oak Boar Brush (lathed handle, leather thong, riveted brass ferrule,
    oval oak paddle, layered curved bristle tuft clusters)
  - fp-brush-amber.glb (+ -lod.glb): Amber Static Comb (walnut grip, brass yoke, glowing golden amber resin spine,
    wound static induction coils, sculpted tapered amber teeth)
  - fp-brush-kelp.glb (+ -lod.glb): Driftwood Kelp-Whisk (gnarled bleached driftwood handle, twine lashings,
    brass prong cradle + glowing sea-glass pearl, layered wavy emerald kelp fronds)
  - fp-forage.glb (+ -lod.glb): sculpted diorama forage treats (seaweed, hay, clover, kelpBun,
    heatherBerry, barnacleTruffle, goldenSeed)

2K (2048x2048) procedural PBR albedo/normal/ORM textures packed as WEBP at Ultra, 512px for LOD.
Run: /home/andrewv/.local/bin/blender --background --factory-startup --python scripts/blender-assets/build_highland_viewmodel.py
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hand_kit import (
    add_rounded_box,
    add_sphere,
    add_torus,
    bake_hero_pbr,
    build_sculpted_hand,
    export_viewmodel_glb,
    finalize_mesh,
    join_and_clean,
    lathe_profile,
    loft_rings,
    make_hero_mat,
    report_mesh_stats,
    tube_along_points,
)

OUT_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "../../games/highland-fury/public/assets/models")
)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_hands(tex_size=2048, lod=False):
    reset_scene()
    skin_tex = bake_hero_pbr("warm_skin", tex_size, seed=101)
    knit_tex = bake_hero_pbr("cable_knit", tex_size, seed=202)
    tweed_tex = bake_hero_pbr("wool_tweed", tex_size, seed=303)
    brass_tex = bake_hero_pbr("aged_brass", min(1024, tex_size), seed=404)

    mat_skin = make_hero_mat("HF_Skin", 0xFFFFFF, roughness=0.62, tex_set=skin_tex, normal_strength=0.65, sheen=0.18)
    mat_nail = make_hero_mat("HF_Nail", 0xF3DDD0, roughness=0.28, coat=0.55, coat_rough=0.18)
    mat_knit = make_hero_mat("HF_KnitGlove", 0xFFFFFF, roughness=0.92, tex_set=knit_tex, normal_strength=1.15, sheen=0.88)
    mat_tweed = make_hero_mat("HF_TweedSleeve", 0xFFFFFF, roughness=0.94, tex_set=tweed_tex, normal_strength=1.05, sheen=0.82)
    mat_cuff = make_hero_mat("HF_RibbedCuff", 0xE6D8BE, roughness=0.93, tex_set=knit_tex, normal_strength=1.2, sheen=0.9)
    mat_brass = make_hero_mat("HF_CuffButton", 0xFFFFFF, roughness=0.32, metallic=0.88, tex_set=brass_tex, normal_strength=0.55)

    # Left hand (open cupped carry pose for forage & golden seeds)
    left_parts = build_sculpted_hand(
        "LeftHand", side=-1,
        skin_mat=mat_skin, nail_mat=mat_nail,
        glove_mat=mat_knit, cuff_mat=mat_cuff, sleeve_mat=mat_tweed, button_mat=mat_brass,
        pose="carry", lod=lod, sleeve_length=0.58, fingerless=True,
    )
    left_mesh = join_and_clean("Hand_Left", left_parts)
    # Turn slightly palm-up for cradling treats
    left_mesh.rotation_euler = (0.0, math.pi, 0.0)
    bpy.ops.object.select_all(action="DESELECT")
    left_mesh.select_set(True)
    bpy.context.view_layer.objects.active = left_mesh
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    # Right hand (warm tactile grip pose around brush handles)
    right_parts = build_sculpted_hand(
        "RightHand", side=1,
        skin_mat=mat_skin, nail_mat=mat_nail,
        glove_mat=mat_knit, cuff_mat=mat_cuff, sleeve_mat=mat_tweed, button_mat=mat_brass,
        pose="grip", lod=lod, sleeve_length=0.58, fingerless=True,
    )
    right_mesh = join_and_clean("Hand_Right", right_parts)

    suffix = "-lod" if lod else ""
    tris = report_mesh_stats(f"hf-hands{suffix}")
    assert tris <= (8000 if lod else 28000), f"Tri budget exceeded: {tris}"
    export_viewmodel_glb(os.path.join(OUT_DIR, f"fp-hands{suffix}.glb"), image_format="WEBP", image_quality=88 if not lod else 78)


def build_brush_boar(tex_size=2048, lod=False):
    reset_scene()
    oak_tex = bake_hero_pbr("oiled_oak", tex_size, seed=11)
    brass_tex = bake_hero_pbr("aged_brass", min(1024, tex_size), seed=22)
    bristle_tex = bake_hero_pbr("boar_bristle", tex_size, seed=33)

    mat_oak = make_hero_mat("Boar_OiledOak", 0xFFFFFF, roughness=0.46, tex_set=oak_tex, normal_strength=0.95, coat=0.25, coat_rough=0.35)
    mat_brass = make_hero_mat("Boar_Brass", 0xFFFFFF, roughness=0.28, metallic=0.90, tex_set=brass_tex, normal_strength=0.65)
    mat_leather = make_hero_mat("Boar_Leather", 0x5A321C, roughness=0.68, sheen=0.18)
    mat_bristle = make_hero_pbr_bristle = make_hero_mat("Boar_Bristles", 0xFFFFFF, roughness=0.88, tex_set=bristle_tex, normal_strength=1.1, sheen=0.72)

    segs = 14 if lod else 24
    # Ergonomic waisted lathed oak handle extending along +Y (grip at y=0, brush head at y=+0.22..+0.34)
    profile = [
        (0.011, -0.095),
        (0.020, -0.088),
        (0.023, -0.062),
        (0.020, -0.018),
        (0.017,  0.032),
        (0.019,  0.082),
        (0.024,  0.118),
        (0.020,  0.132),
    ]
    handle = lathe_profile("Boar_Handle", profile, mat_oak, segs=segs, rot=(-math.pi / 2, 0, 0), uv_scale=6.0)
    handle.scale = (1.08, 1.0, 0.86)

    # Leather lanyard thong looping out the pommel
    thong = tube_along_points(
        "Boar_Thong",
        [(0.0, -0.088, 0.0), (0.022, -0.118, -0.012), (0.018, -0.155, -0.028), (-0.008, -0.162, -0.026), (-0.020, -0.125, -0.010), (0.0, -0.088, 0.0)],
        [0.0042] * 6,
        mat_leather,
        segs=8 if lod else 10,
    )

    # Riveted aged-brass ferrule collar joining handle to paddle head
    ferrule = lathe_profile(
        "Boar_Ferrule",
        [(0.021, 0.114), (0.026, 0.118), (0.027, 0.148), (0.024, 0.154)],
        mat_brass, segs=segs, rot=(-math.pi / 2, 0, 0), uv_scale=8.0,
    )
    ferrule.scale = (1.12, 1.0, 0.84)

    rivets = []
    if not lod:
        for s in (-1, 1):
            for ry in (0.126, 0.142):
                rivets.append(add_sphere(f"Boar_Rivet_{s}_{ry}", 0.0036, (s * 0.028, ry, 0.0), mat_brass, segs=8, rings=6))

    # Sculpted curved oval oak paddle back (wider & thicker dome on top, flat underside for bristle bed)
    head_rings = []
    h_stations = [
        (0.148, 0.024, 0.014, 0.008),
        (0.175, 0.044, 0.017, 0.012),
        (0.215, 0.056, 0.018, 0.014),
        (0.260, 0.054, 0.017, 0.013),
        (0.298, 0.040, 0.015, 0.010),
        (0.320, 0.018, 0.010, 0.006),
    ]
    for hy, hw, hh, z_off in h_stations:
        ring = []
        for i in range(segs):
            a = (i / segs) * 2.0 * math.pi
            x = math.cos(a) * hw
            z = math.sin(a) * hh
            if z < 0:
                z *= 0.45  # flat bristle socket bed underneath
            ring.append(Vector((x, hy, z + z_off)))
        head_rings.append(ring)
    paddle = loft_rings("Boar_Paddle", head_rings, mat_oak, cap_ends=True, subd=0 if lod else 1, uv_scale=6.5)

    # Brass rim bezel band around paddle edge
    trim = tube_along_points(
        "Boar_BrassRim",
        [(math.cos(a) * 0.052, 0.235 + math.sin(a) * 0.078, 0.006) for a in [i / (14 if lod else 24) * 2 * math.pi for i in range((14 if lod else 24) + 1)]],
        [0.0042] * ((14 if lod else 24) + 1),
        mat_brass,
        segs=8,
    )

    static_parts = [handle, thong, ferrule, paddle, trim, *rivets]
    body_obj = join_and_clean("Brush_Boar_Body", static_parts)

    # Separate bristle object (`BristleBed`) so runtime can dynamically flex/bend bristles on brush stroke!
    bristle_parts = []
    # Base dense felt cushion pad
    bristle_parts.append(add_rounded_box("Bristle_Pad", (0.088, 0.132, 0.016), (0.0, 0.236, -0.002), mat_leather, bevel=0.004, segs=1))

    # Multi-row curved tapered boar-bristle tuft clusters
    rows_x = 3 if lod else 5
    rows_y = 5 if lod else 7
    b_segs = 5 if lod else 7
    for ix in range(rows_x):
        fx = (ix / max(1, rows_x - 1)) * 2.0 - 1.0
        for iy in range(rows_y):
            fy = (iy / max(1, rows_y - 1)) * 2.0 - 1.0
            if (fx * fx + fy * fy) > 1.18:
                continue
            bx = fx * 0.038
            by = 0.236 + fy * 0.058
            splay_x = fx * 0.014
            splay_y = fy * 0.012 - 0.008  # slight trailing curve
            pts = [
                Vector((bx, by, -0.004)),
                Vector((bx + splay_x * 0.4, by + splay_y * 0.4, -0.028)),
                Vector((bx + splay_x, by + splay_y - 0.004, -0.056)),
            ]
            rads = [0.0076, 0.0062, 0.0026]
            bristle_parts.append(tube_along_points(f"Tuft_{ix}_{iy}", pts, rads, mat_bristle, segs=b_segs, uv_scale=14.0))

    bristle_obj = join_and_clean("BristleBed", bristle_parts)

    suffix = "-lod" if lod else ""
    tris = report_mesh_stats(f"fp-brush-boar{suffix}")
    assert tris <= (6000 if lod else 18000), f"Tri budget exceeded: {tris}"
    export_viewmodel_glb(os.path.join(OUT_DIR, f"fp-brush-boar{suffix}.glb"), image_format="WEBP", image_quality=88 if not lod else 78)


def build_brush_amber(tex_size=2048, lod=False):
    reset_scene()
    oak_tex = bake_hero_pbr("oiled_oak", tex_size, seed=44)
    amber_tex = bake_hero_pbr("amber_resin", tex_size, seed=55)
    brass_tex = bake_hero_pbr("aged_brass", min(1024, tex_size), seed=66)

    mat_walnut = make_hero_mat("Amber_Walnut", 0x3D2516, roughness=0.44, tex_set=oak_tex, normal_strength=0.95, coat=0.35, coat_rough=0.28)
    mat_amber = make_hero_mat("Amber_Resin", 0xFFFFFF, roughness=0.14, tex_set=amber_tex, normal_strength=0.55, coat=1.0, coat_rough=0.06, emissive_hex=0xB86212, emissive_strength=0.55)
    mat_brass = make_hero_mat("Amber_Brass", 0xFFFFFF, roughness=0.26, metallic=0.92, tex_set=brass_tex, normal_strength=0.6)
    mat_coil = make_hero_mat("Amber_StaticCoil", 0x74D4FF, roughness=0.15, emissive_hex=0x58BFFF, emissive_strength=2.6)

    segs = 14 if lod else 22
    handle = lathe_profile(
        "Amber_Handle",
        [(0.010, -0.095), (0.019, -0.085), (0.021, -0.048), (0.017, 0.010), (0.020, 0.068), (0.022, 0.095)],
        mat_walnut, segs=segs, rot=(-math.pi / 2, 0, 0), uv_scale=6.0,
    )
    ferrule = lathe_profile(
        "Amber_Ferrule",
        [(0.020, 0.085), (0.025, 0.090), (0.025, 0.118), (0.021, 0.124)],
        mat_brass, segs=segs, rot=(-math.pi / 2, 0, 0), uv_scale=8.0,
    )

    # Sculpted curved translucent amber resin spine with beveled edges
    spine_pts = [
        Vector((0.0, 0.112, 0.014)),
        Vector((0.0, 0.165, 0.020)),
        Vector((0.0, 0.235, 0.020)),
        Vector((0.0, 0.295, 0.012)),
        Vector((0.0, 0.328, -0.002)),
    ]
    spine = tube_along_points("Amber_Spine", spine_pts, [0.022, 0.024, 0.023, 0.020, 0.012], mat_amber, segs=segs, flat_scale=(0.82, 1.15), uv_scale=6.0)

    # Brushed brass dorsal mounting strap + dual static induction coils
    strap = tube_along_points(
        "Amber_BrassStrap",
        [p + Vector((0, 0, 0.018)) for p in spine_pts[:4]],
        [0.008, 0.009, 0.008, 0.006],
        mat_brass, segs=10, flat_scale=(1.6, 0.45),
    )
    coil_parts = []
    for cy in (0.106, 0.132):
        coil_parts.append(add_torus(f"Amber_Coil_{cy}", 0.026, 0.0042, (0.0, cy, 0.012), mat_coil, rot=(math.pi / 2, 0, 0), segs=18 if lod else 26, ring_segs=8))
    coil_parts.append(add_sphere("Amber_CoreGem", 0.014, (0.0, 0.119, 0.032), mat_coil, segs=12, rings=8))

    body_obj = join_and_clean("Brush_Amber_Body", [handle, ferrule, spine, strap, *coil_parts])

    # Curved sculpted amber comb teeth (separate node for subtle flex & spark glow!)
    teeth_parts = []
    n_teeth = 7 if lod else 11
    for i in range(n_teeth):
        t = i / (n_teeth - 1)
        ty = 0.134 + t * 0.172
        z_top = 0.016 - abs(t - 0.5) * 0.010
        tooth_len = 0.068 - abs(t - 0.5) * 0.014
        pts = [
            Vector((0.0, ty, z_top)),
            Vector((0.0, ty - 0.003, z_top - tooth_len * 0.55)),
            Vector((0.0, ty - 0.009, z_top - tooth_len)),
        ]
        teeth_parts.append(tube_along_points(f"CombTooth_{i}", pts, [0.0064, 0.0048, 0.0022], mat_amber, segs=8 if lod else 12, uv_scale=10.0))
        # Tiny brass bead collar on root of every tooth
        if not lod:
            teeth_parts.append(add_sphere(f"CombRoot_{i}", 0.0066, (0.0, ty, z_top - 0.002), mat_brass, scale=(1.0, 1.0, 0.65), segs=8, rings=6))
    teeth_obj = join_and_clean("BristleBed", teeth_parts)

    suffix = "-lod" if lod else ""
    tris = report_mesh_stats(f"fp-brush-amber{suffix}")
    assert tris <= (6000 if lod else 18000), f"Tri budget exceeded: {tris}"
    export_viewmodel_glb(os.path.join(OUT_DIR, f"fp-brush-amber{suffix}.glb"), image_format="WEBP", image_quality=88 if not lod else 78)


def build_brush_kelp(tex_size=2048, lod=False):
    reset_scene()
    drift_tex = bake_hero_pbr("driftwood", tex_size, seed=77)
    kelp_tex = bake_hero_pbr("kelp_frond", tex_size, seed=88)
    brass_tex = bake_hero_pbr("aged_brass", min(1024, tex_size), seed=99)

    mat_drift = make_hero_mat("Kelp_Driftwood", 0xFFFFFF, roughness=0.88, tex_set=drift_tex, normal_strength=1.2)
    mat_twine = make_hero_mat("Kelp_Twine", 0x9C845D, roughness=0.94, sheen=0.55)
    mat_brass = make_hero_mat("Kelp_Brass", 0xFFFFFF, roughness=0.30, metallic=0.88, tex_set=brass_tex, normal_strength=0.6)
    mat_pearl = make_hero_mat("Kelp_SeaGlassPearl", 0x8EF5CF, roughness=0.10, coat=1.0, coat_rough=0.04, emissive_hex=0x3FE8B0, emissive_strength=2.4)
    mat_kelp = make_hero_mat("Kelp_Frond", 0xFFFFFF, roughness=0.34, tex_set=kelp_tex, normal_strength=0.95, coat=0.65, coat_rough=0.22, emissive_hex=0x0E5C3B, emissive_strength=0.35)

    segs = 12 if lod else 18
    # Organically curved gnarled Scottish driftwood handle
    pts = [
        Vector((-0.008, -0.095, -0.004)),
        Vector(( 0.004, -0.042,  0.002)),
        Vector(( 0.006,  0.018,  0.004)),
        Vector((-0.005,  0.075,  0.006)),
        Vector(( 0.000,  0.128,  0.008)),
    ]
    handle = tube_along_points("Kelp_Handle", pts, [0.015, 0.022, 0.019, 0.021, 0.025], mat_drift, segs=segs, uv_scale=6.0)

    # Multi-turn whipped twine lashings
    lashings = []
    for i in range(4 if lod else 6):
        ly = 0.088 + i * 0.0085
        lashings.append(add_torus(f"Kelp_Twine_{i}", 0.024, 0.0042, (-0.002, ly, 0.007), mat_twine, rot=(math.pi / 2, 0.08, 0), segs=16, ring_segs=7))

    # 3 curved brass prongs cradling a luminous sea-glass pearl
    prongs = []
    for i in range(3):
        ang = (i / 3) * 2.0 * math.pi + 0.4
        cx, cz = math.cos(ang), math.sin(ang)
        prongs.append(tube_along_points(
            f"Kelp_Prong_{i}",
            [
                Vector((cx * 0.020, 0.122, 0.008 + cz * 0.020)),
                Vector((cx * 0.030, 0.148, 0.008 + cz * 0.030)),
                Vector((cx * 0.018, 0.172, 0.008 + cz * 0.018)),
            ],
            [0.0042, 0.0036, 0.0028],
            mat_brass, segs=8,
        ))
    pearl = add_sphere("Kelp_Pearl", 0.024, (0.0, 0.152, 0.008), mat_pearl, segs=16 if not lod else 10, rings=12 if not lod else 8)

    body_obj = join_and_clean("Brush_Kelp_Body", [handle, pearl, *lashings, *prongs])

    # Flowing undulating emerald sea-kelp fronds (`BristleBed` for runtime sway & stroke bend!)
    fronds = []
    n_fronds = 7 if lod else 12
    for i in range(n_fronds):
        layer = 0 if i < (n_fronds // 2) else 1
        ang = (i / n_fronds) * 2.0 * math.pi
        rad_base = 0.014 if layer == 0 else 0.024
        rad_flare = 0.042 if layer == 0 else 0.068
        f_len = 0.165 if layer == 0 else 0.145
        cx, cz = math.cos(ang), math.sin(ang)
        f_pts = []
        f_rads = []
        steps = 5 if lod else 8
        for s in range(steps):
            u = s / (steps - 1)
            wave = math.sin(u * math.pi * 2.2 + i * 1.1) * 0.014 * u
            r = rad_base + (rad_flare - rad_base) * (u ** 1.15)
            f_pts.append(Vector((cx * r - cz * wave, 0.132 + u * f_len, 0.008 + cz * r + cx * wave)))
            w = math.sin(max(0.08, u) * math.pi) * 0.015 + 0.004 * (1.0 - u) + 0.0018
            f_rads.append(w)
        fronds.append(tube_along_points(f"KelpFrond_{i}", f_pts, f_rads, mat_kelp, segs=6 if lod else 10, flat_scale=(1.45, 0.28), uv_scale=8.0))

    frond_obj = join_and_clean("BristleBed", fronds)

    suffix = "-lod" if lod else ""
    tris = report_mesh_stats(f"fp-brush-kelp{suffix}")
    assert tris <= (6000 if lod else 18000), f"Tri budget exceeded: {tris}"
    export_viewmodel_glb(os.path.join(OUT_DIR, f"fp-brush-kelp{suffix}.glb"), image_format="WEBP", image_quality=88 if not lod else 78)


def build_forage(tex_size=1024, lod=False):
    """Builds all 6 hero diorama forage foods + goldenSeed as distinct named meshes inside fp-forage.glb."""
    reset_scene()
    kelp_tex = bake_hero_pbr("kelp_frond", tex_size, seed=121)
    oak_tex = bake_hero_pbr("oiled_oak", tex_size, seed=131)
    brass_tex = bake_hero_pbr("aged_brass", min(512, tex_size), seed=141)

    mat_kelp = make_hero_mat("Food_Kelp", 0xFFFFFF, roughness=0.32, tex_set=kelp_tex, normal_strength=0.9, coat=0.6)
    mat_bun = make_hero_mat("Food_BunCrust", 0xD9A25B, roughness=0.72, tex_set=oak_tex, normal_strength=0.5, sheen=0.25)
    mat_bun_glow = make_hero_mat("Food_KelpRibbon", 0x2FD68E, roughness=0.26, coat=0.7, emissive_hex=0x1FB878, emissive_strength=0.8)
    mat_sesame = make_hero_mat("Food_Sesame", 0xF5E7C4, roughness=0.68)
    mat_berry = make_hero_mat("Food_HeatherBerry", 0xC83E8F, roughness=0.18, coat=0.9, emissive_hex=0xFF66B8, emissive_strength=0.65)
    mat_twig = make_hero_mat("Food_Twig", 0x4E3824, roughness=0.88)
    mat_truffle = make_hero_mat("Food_TruffleBody", 0x284D63, roughness=0.38, coat=0.65, emissive_hex=0x5CE0FF, emissive_strength=0.75)
    mat_barnacle = make_hero_mat("Food_BarnacleGold", 0xF2D480, roughness=0.34, metallic=0.65, tex_set=brass_tex, emissive_hex=0xFFE48F, emissive_strength=0.5)
    mat_hay = make_hero_mat("Food_Hay", 0xD2A94F, roughness=0.88, sheen=0.45)
    mat_clover = make_hero_mat("Food_Clover", 0x4D9E52, roughness=0.62, sheen=0.3)
    mat_blossom = make_hero_mat("Food_Blossom", 0xFFE680, roughness=0.72)
    mat_seed = make_hero_mat("Food_GoldenSeed", 0xF6C744, roughness=0.22, metallic=0.55, coat=0.9, emissive_hex=0xFFC83D, emissive_strength=0.95)
    mat_seed_wing = make_hero_mat("Food_SeedWing", 0xFFE9A8, roughness=0.45, sheen=0.4, emissive_hex=0xFFD766, emissive_strength=0.45)

    # 1. kelpBun: glazed golden brioche bun wrapped in glowing emerald kelp band + sesame seeds
    bun_parts = [
        add_sphere("BunBase", 0.052, (0, 0, 0), mat_bun, scale=(1.05, 1.05, 0.72), segs=16 if not lod else 10, rings=10 if not lod else 7),
        add_torus("BunKelpBand", 0.052, 0.011, (0, 0, -0.002), mat_bun_glow, segs=18 if not lod else 12, ring_segs=8),
    ]
    if not lod:
        for i in range(7):
            a = (i / 7) * 2.0 * math.pi
            bun_parts.append(add_sphere(f"Sesame_{i}", 0.0055, (math.cos(a) * 0.022, math.sin(a) * 0.022, 0.036), mat_sesame, scale=(0.7, 1.3, 0.45), segs=6, rings=5))
    join_and_clean("Forage_kelpBun", bun_parts)

    # 2. heatherBerry: woody sprig cluster of plump glossy fizzing magenta berries
    berry_parts = [
        tube_along_points("BerryStem", [Vector((-0.02, -0.04, -0.03)), Vector((0.0, 0.0, 0.0)), Vector((0.015, 0.03, 0.04))], [0.004, 0.0035, 0.0025], mat_twig, segs=6),
    ]
    b_offsets = [(0.0, 0.0, 0.022), (0.028, 0.012, 0.008), (-0.024, 0.018, 0.004), (0.008, -0.026, 0.010), (-0.018, -0.016, 0.026), (0.024, -0.012, 0.028)]
    for i, bp in enumerate(b_offsets[:(4 if lod else 6)]):
        berry_parts.append(add_sphere(f"Berry_{i}", 0.022, bp, mat_berry, segs=12 if not lod else 8, rings=8 if not lod else 6))
    join_and_clean("Forage_heatherBerry", berry_parts)

    # 3. barnacleTruffle: sculpted fluted iridescent truffle dome crowned with golden barnacle rosettes
    truffle_parts = [
        add_sphere("TruffleCap", 0.048, (0, 0, 0), mat_truffle, scale=(1.08, 0.96, 0.88), segs=16 if not lod else 10, rings=10 if not lod else 7),
    ]
    for i in range(4 if lod else 6):
        a = (i / (4 if lod else 6)) * 2.0 * math.pi
        bx, by, bz = math.cos(a) * 0.034, math.sin(a) * 0.032, 0.022
        truffle_parts.append(lathe_profile(
            f"Barnacle_{i}",
            [(0.018, 0.0), (0.014, 0.016), (0.008, 0.020)],
            mat_barnacle, segs=8, loc=(bx, by, bz), rot=(math.sin(a) * 0.65, -math.cos(a) * 0.65, 0),
        ))
    join_and_clean("Forage_barnacleTruffle", truffle_parts)

    # 4. seaweed: bundled glossy curled kelp ribbons
    sw_parts = []
    for i in range(4 if lod else 6):
        a = (i / (4 if lod else 6)) * 2.0 * math.pi
        sw_parts.append(tube_along_points(
            f"Seaweed_{i}",
            [Vector((0, 0, -0.02)), Vector((math.cos(a) * 0.028, math.sin(a) * 0.028, 0.01)), Vector((math.cos(a + 0.5) * 0.044, math.sin(a + 0.5) * 0.044, 0.045))],
            [0.012, 0.016, 0.006], mat_kelp, segs=6, flat_scale=(1.5, 0.3),
        ))
    join_and_clean("Forage_seaweed", sw_parts)

    # 5. hay: tied golden straw sheaf with twine sash
    hay_parts = [
        add_torus("HayBand", 0.032, 0.007, (0, 0, 0), mat_twig, rot=(0, math.pi / 2, 0), segs=12, ring_segs=6),
    ]
    for i in range(5 if lod else 9):
        a = (i / (5 if lod else 9)) * 2.0 * math.pi
        hay_parts.append(tube_along_points(
            f"Straw_{i}",
            [Vector((-0.055, math.cos(a) * 0.028, math.sin(a) * 0.028)), Vector((0.0, math.cos(a) * 0.016, math.sin(a) * 0.016)), Vector((0.055, math.cos(a) * 0.030, math.sin(a) * 0.030))],
            [0.008, 0.007, 0.008], mat_hay, segs=6,
        ))
    join_and_clean("Forage_hay", hay_parts)

    # 6. clover: 3 sculpted leaf pads with sunlit blossom
    cl_parts = [
        add_sphere("CloverBloom", 0.018, (0, 0, 0.034), mat_blossom, scale=(1, 1, 0.8), segs=10, rings=7),
    ]
    for i in range(3):
        a = (i / 3) * 2.0 * math.pi
        cl_parts.append(add_sphere(f"Leaf_{i}", 0.026, (math.cos(a) * 0.026, math.sin(a) * 0.026, 0.012), mat_clover, scale=(1.1, 0.9, 0.25), segs=10, rings=6, rot=(0, 0, a)))
    join_and_clean("Forage_clover", cl_parts)

    # 7. goldenSeed: glowing sculpted winged seed pod with spiral gold ring
    gs_parts = [
        lathe_profile("SeedCore", [(0.004, -0.042), (0.026, -0.018), (0.032, 0.010), (0.018, 0.036), (0.003, 0.050)], mat_seed, segs=14 if not lod else 8),
        add_torus("SeedHalo", 0.040, 0.0048, (0, 0, 0.006), mat_seed_wing, rot=(0.55, 0.35, 0), segs=18 if not lod else 10, ring_segs=6),
    ]
    for s in (-1, 1):
        gs_parts.append(add_sphere(f"SeedWing_{s}", 0.026, (s * 0.032, 0, 0.022), mat_seed_wing, scale=(1.35, 0.18, 0.55), segs=10, rings=6, rot=(0, -s * 0.45, 0)))
    join_and_clean("Forage_goldenSeed", gs_parts)

    # Arrange cleanly in place at origin? Keep every forage object centered at (0,0,0)! (runtime positions them!)
    suffix = "-lod" if lod else ""
    tris = report_mesh_stats(f"fp-forage{suffix}")
    assert tris <= (6000 if lod else 14000), f"Tri budget exceeded: {tris}"
    export_viewmodel_glb(os.path.join(OUT_DIR, f"fp-forage{suffix}.glb"), image_format="WEBP", image_quality=86 if not lod else 76)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    # Ultra hero (2K PBR)
    build_hands(tex_size=2048, lod=False)
    build_brush_boar(tex_size=2048, lod=False)
    build_brush_amber(tex_size=2048, lod=False)
    build_brush_kelp(tex_size=2048, lod=False)
    build_forage(tex_size=1024, lod=False)
    # Simplified LOD variants (512px PBR)
    build_hands(tex_size=512, lod=True)
    build_brush_boar(tex_size=512, lod=True)
    build_brush_amber(tex_size=512, lod=True)
    build_brush_kelp(tex_size=512, lod=True)
    build_forage(tex_size=512, lod=True)
    print("HIGHLAND FURY hero viewmodel GLBs complete!")


if __name__ == "__main__":
    main()
