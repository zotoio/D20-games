"""Generates 4 high-detail aerospace Starship Exterior GLBs in headless Blender 5.2
for Helios Drift: vanguard.glb, dart.glb, horizon.glb, mule.glb.
Each GLB aligns to the exact gameplay ShipDef dimensions/nozzles/gear coordinates
(Blender +Y = Three.js -Z forward, Blender +Z = Three.js +Y up), with cleanly separated
Hull / Canopy / ExtFrame / Gear meshes so cockpit interior views stay 100% unobstructed."""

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
    export_glb,
    join_objects,
    make_pbr_mat,
    reset_scene,
)


def oct_y_ring(y_pos, x0, x1, z0, z1, bevel_x=0.5, bevel_z=0.4):
    """8-vertex beveled aerospace cross-section at Blender Y = y_pos (maps to Three.js Z = -y_pos)."""
    bx = min(bevel_x, (x1 - x0) * 0.45)
    bz = min(bevel_z, (z1 - z0) * 0.45)
    return [
        (x0 + bx, y_pos, z0),
        (x1 - bx, y_pos, z0),
        (x1, y_pos, z0 + bz),
        (x1, y_pos, z1 - bz),
        (x1 - bx, y_pos, z1),
        (x0 + bx, y_pos, z1),
        (x0, y_pos, z1 - bz),
        (x0, y_pos, z0 + bz),
    ]


def add_thruster_bell(parts, x, three_y, three_z, radius, mat_dark, mat_chrome, mat_brass, mat_core):
    """Builds a sculpted multi-ring aerospace thruster nozzle at Three.js (x, three_y, three_z)."""
    by = -three_z
    bz = three_y
    # Outer armored cowling shroud.
    parts.append(create_cyl(f"Shroud_{x}_{by}", radius * 1.18, radius * 1.06, radius * 1.1, (x, by + radius * 0.4, bz), mat_dark, rot=(math.pi / 2, 0, 0), segs=22, bevel=radius * 0.04))
    # Flared vectoring nozzle petals ring.
    parts.append(create_cyl(f"Bell_{x}_{by}", radius * 1.08, radius * 0.78, radius * 0.95, (x, by - radius * 0.35, bz), mat_chrome, rot=(math.pi / 2, 0, 0), segs=22))
    # Brass regenerative cooling manifold ring.
    parts.append(create_cyl(f"CoolRing_{x}_{by}", radius * 1.12, radius * 1.12, radius * 0.14, (x, by - radius * 0.05, bz), mat_brass, rot=(math.pi / 2, 0, 0), segs=22))
    # Recessed glowing fusion plasma throat core.
    parts.append(create_cyl(f"PlasmaCore_{x}_{by}", radius * 0.70, radius * 0.56, radius * 0.16, (x, by - radius * 0.48, bz), mat_core, rot=(math.pi / 2, 0, 0), segs=20))


def add_nav_lights(parts, port_pos, stbd_pos, tail_pos, mat_red, mat_green, mat_white):
    parts.append(create_sphere("NavRed", 0.14, (port_pos[0], -port_pos[2], port_pos[1]), mat_red, segs=10, rings=8))
    parts.append(create_sphere("NavGreen", 0.14, (stbd_pos[0], -stbd_pos[2], stbd_pos[1]), mat_green, segs=10, rings=8))
    parts.append(create_sphere("NavTail", 0.14, (tail_pos[0], -tail_pos[2], tail_pos[1]), mat_white, segs=10, rings=8))


def add_gear_strut(gear_parts, x, y_top, y_bot, three_z, rad, mat_dark, mat_chrome):
    by = -three_z
    h = max(0.4, y_top - y_bot)
    ym = (y_top + y_bot) * 0.5
    gear_parts.append(create_cyl(f"Strut_{x}_{by}", rad * 1.25, rad * 1.1, h * 0.58, (x, by, y_top - h * 0.29), mat_dark, segs=12))
    gear_parts.append(create_cyl(f"Piston_{x}_{by}", rad * 0.78, rad * 0.78, h * 0.52, (x, by, y_bot + h * 0.26), mat_chrome, segs=12))
    gear_parts.append(create_box(f"Pad_{x}_{by}", (rad * 5.2, rad * 6.5, rad * 1.1), (x, by, y_bot + rad * 0.55), mat_dark, bevel=rad * 0.25))


def make_ship_mats(hull_hex, plate_hex, stripe_hex):
    panel_tex = bake_pbr_textures("aerospace_panel", 512)
    return {
        "hull": make_pbr_mat("ship_hull", hull_hex, roughness=0.40, metallic=0.42, tex_set=panel_tex, normal_strength=1.15),
        "plate": make_pbr_mat("ship_plate", plate_hex, roughness=0.46, metallic=0.52, tex_set=panel_tex, normal_strength=1.15),
        "stripe": make_pbr_mat("ship_stripe", stripe_hex, roughness=0.28, metallic=0.18, tex_set=panel_tex, normal_strength=0.65),
        "dark": make_pbr_mat("ship_dark", 0x242a30, roughness=0.50, metallic=0.68, tex_set=panel_tex, normal_strength=0.9),
        "chrome": make_pbr_mat("ship_chrome", 0xcbd4de, roughness=0.20, metallic=0.94),
        "brass": make_pbr_mat("ship_brass", 0xc99c52, roughness=0.28, metallic=0.88),
        "canopy": make_pbr_mat("ship_canopy", 0x1e4058, roughness=0.06, metallic=0.35, alpha=0.42),
        "amber": make_pbr_mat("ship_amber", 0xffa838, roughness=0.2, emissive_hex=0xff9c28, emissive_strength=2.8),
        "plasma": make_pbr_mat("ship_plasma", 0x8ce8ff, roughness=0.15, emissive_hex=0x68dcff, emissive_strength=3.6),
        "red": make_pbr_mat("ship_nav_r", 0xff3020, roughness=0.2, emissive_hex=0xff2818, emissive_strength=4.5),
        "green": make_pbr_mat("ship_nav_g", 0x28ff78, roughness=0.2, emissive_hex=0x22ee68, emissive_strength=4.5),
        "white": make_pbr_mat("ship_nav_w", 0xfff4e0, roughness=0.2, emissive_hex=0xfff0d6, emissive_strength=4.2),
    }


def build_vanguard(out_dir):
    """Aggressive stealth-corvette gunship: swept reactive armor wedges, canted twin tail fins,
    recessed stern radiator bays, quad heavy cheek railguns, dorsal turret & phased-array mast."""
    reset_scene()
    m = make_ship_mats(0x5d6c78, 0x414d58, 0xc25432)
    hull, canopy, ext_frame, gear = [], [], [], []

    # Main sculpted faceted wedge fuselage (nose tapers cleanly below cockpit sightline!).
    fuselage_rings = [
        oct_y_ring(18.6, -0.35, 0.35, -0.22, 0.16, 0.14, 0.10),
        oct_y_ring(14.0, -3.05, 3.05, -0.48, 0.82, 0.72, 0.28),
        oct_y_ring(10.6, -4.10, 4.10, -0.62, 2.75, 0.95, 0.65),
        oct_y_ring(5.2, -4.95, 4.95, -0.72, 3.25, 1.25, 0.75),
        oct_y_ring(-4.8, -5.15, 5.15, -0.72, 3.60, 1.25, 0.82),
        oct_y_ring(-12.9, -4.85, 4.85, -0.58, 3.55, 1.15, 0.62),
    ]
    hull.append(create_loft_mesh("V_Fuselage", fuselage_rings, m["hull"], cap_ends=True))

    # Recessed stern hangar surround + engineering cowling ribs + twin upper radiator pods (makes rear chase view look AWESOME!).
    hull.append(create_box("V_SternTop", (9.4, 1.2, 0.95), (0, -13.1, 3.25), m["plate"], bevel=0.14))
    hull.append(create_box("V_SternLeft", (3.2, 1.2, 3.8), (-3.25, -13.0, 1.55), m["plate"], bevel=0.12))
    hull.append(create_box("V_SternRight", (3.2, 1.2, 3.8), (3.25, -13.0, 1.55), m["plate"], bevel=0.12))
    hull.append(create_box("V_DorsalSpine", (2.4, 15.6, 1.15), (0, -3.8, 3.82), m["plate"], bevel=0.22))
    hull.append(create_box("V_LiveryCrest", (1.55, 9.2, 0.24), (0, -1.2, 4.44), m["stripe"], bevel=0.06))
    hull.append(create_box("V_BellyKeel", (3.4, 18.5, 0.62), (0, 1.2, -0.82), m["dark"], bevel=0.14))

    # Swept armored weapon shoulders + canted twin vertical stabilizer tails + cheek railguns.
    for s in (-1, 1):
        sh_rings = [
            oct_y_ring(5.8, s * 6.0 - 0.85, s * 6.0 + 0.85, 0.15, 1.85, 0.42, 0.35),
            oct_y_ring(2.8, s * 6.1 - 1.65, s * 6.1 + 1.65, -0.42, 2.78, 0.68, 0.55),
            oct_y_ring(-9.2, s * 6.2 - 1.75, s * 6.2 + 1.75, -0.42, 3.05, 0.72, 0.58),
            oct_y_ring(-12.4, s * 6.1 - 1.55, s * 6.1 + 1.55, -0.25, 2.95, 0.65, 0.52),
        ]
        hull.append(create_loft_mesh(f"V_Shoulder_{s}", sh_rings, m["hull"], cap_ends=True))
        # Stepped reactive armor plate tiles along outer flanks.
        for i in range(4):
            hull.append(create_box(f"V_ArmorTile_{s}_{i}", (0.48, 3.2, 1.55), (s * 7.85, 1.8 - i * 3.5, 1.35), m["plate"] if i % 2 else m["stripe"], rot=(0, s * 0.12, 0), bevel=0.08))
        # Dramatic canted twin aerospace tail stabilizers with stripe trim!
        hull.append(create_box(f"V_TailFin_{s}", (0.34, 6.2, 3.85), (s * 5.75, -9.8, 4.45), m["plate"], rot=(0.24, -s * 0.34, 0), bevel=0.07))
        hull.append(create_box(f"V_TailTip_{s}", (0.38, 2.6, 0.65), (s * 6.32, -11.1, 6.05), m["stripe"], rot=(0.24, -s * 0.34, 0), bevel=0.05))
        # Ventral aerodynamic strake fin.
        hull.append(create_box(f"V_VentralFin_{s}", (0.28, 5.2, 1.35), (s * 5.2, -9.5, -0.82), m["dark"], rot=(0, s * 0.38, 0), bevel=0.05))
        # Recessed glowing amber wing-shoulder strip & stern radiator vanes.
        hull.append(create_box(f"V_LightStrip_{s}", (0.08, 4.8, 0.12), (s * 8.12, -1.8, 2.05), m["amber"], bevel=0.0))
        for k in range(4):
            hull.append(create_box(f"V_RadBlade_{s}_{k}", (1.35, 0.16, 0.28), (s * 3.4, -13.55, 2.65 + k * 0.24), m["dark"], bevel=0.02))
        # Twin cheek heavy railguns.
        hull.append(create_box(f"V_GunHousing_{s}", (1.55, 2.9, 1.68), (s * 5.65, 6.1, 1.1), m["dark"], bevel=0.18))
        for gz in (0.72, 1.48):
            hull.append(create_cyl(f"V_GunBarrel_{s}_{gz}", 0.12, 0.15, 3.4, (s * 5.65, 7.8, gz), m["chrome"], rot=(math.pi / 2, 0, 0), segs=14))
            hull.append(create_cyl(f"V_GunCoil_{s}_{gz}", 0.19, 0.19, 0.32, (s * 5.65, 7.2, gz), m["brass"], rot=(math.pi / 2, 0, 0), segs=14))
        # Gear struts matching Vanguard def.gear = 2.0.
        add_gear_strut(gear, s * 5.2, -0.45, -2.0, 8.7, 0.18, m["dark"], m["chrome"])
        add_gear_strut(gear, s * 1.9, -0.45, -2.0, -10.6, 0.15, m["dark"], m["chrome"])

    # Dorsal point-defense turret + phased-array radar mast.
    hull.append(create_cyl("V_TurretBase", 0.62, 0.78, 0.45, (0, -3.6, 4.55), m["dark"], segs=18, bevel=0.04))
    hull.append(create_box("V_TurretHead", (0.84, 1.25, 0.56), (0, -3.5, 4.92), m["plate"], bevel=0.08))
    hull.append(create_cyl("V_Mast", 0.08, 0.05, 2.45, (0, 0.2, 5.45), m["chrome"], segs=10))
    hull.append(create_box("V_RadarBar", (1.85, 0.18, 0.28), (0, 0.2, 6.42), m["dark"], bevel=0.04))

    # Three massive main thrusters matching Vanguard nozzles: [±5.6, 1.2, 13.4, 1.55], [0, 3.1, 13.4, 1.05].
    add_thruster_bell(hull, -5.6, 1.2, 13.4, 1.55, m["dark"], m["chrome"], m["brass"], m["plasma"])
    add_thruster_bell(hull, 5.6, 1.2, 13.4, 1.55, m["dark"], m["chrome"], m["brass"], m["plasma"])
    add_thruster_bell(hull, 0.0, 3.1, 13.4, 1.05, m["dark"], m["chrome"], m["brass"], m["plasma"])
    add_nav_lights(hull, (-8.1, 1.9, -1.0), (8.1, 1.9, -1.0), (0, 6.7, -0.2), m["red"], m["green"], m["white"])

    # Exterior armored canopy glass & mullions (hidden when seated inside!).
    can_rings = [
        [(-2.5, 14.2, 0.95), (2.5, 14.2, 0.95), (2.3, 14.2, 1.72), (-2.3, 14.2, 1.72)],
        [(-3.26, 13.0, 1.0), (3.26, 13.0, 1.0), (3.05, 13.0, 1.92), (-3.05, 13.0, 1.92)],
        [(-3.92, 11.1, 1.05), (3.92, 11.1, 1.05), (3.72, 11.1, 1.78), (-3.72, 11.1, 1.78)],
    ]
    canopy.append(create_loft_mesh("V_Canopy", can_rings, m["canopy"], cap_ends=False))
    ext_frame.append(create_box("V_ExtTopBar", (4.7, 0.14, 0.12), (0, 14.24, 1.76), m["dark"], bevel=0.02))
    ext_frame.append(create_box("V_ExtBotBar", (5.0, 0.14, 0.12), (0, 14.26, 0.90), m["dark"], bevel=0.02))
    for s in (-1, 1):
        ext_frame.append(create_box(f"V_ExtPost_{s}", (0.12, 0.14, 0.92), (s * 1.38, 14.25, 1.34), m["dark"], bevel=0.02))

    join_objects(hull, "Hull")
    join_objects(canopy, "Canopy")
    join_objects(ext_frame, "ExtFrame")
    join_objects(gear, "Gear")
    export_glb(os.path.join(out_dir, "vanguard.glb"), with_animations=False)


def build_dart(out_dir):
    """Sleek twin-nacelle supersonic needle starfighter (player starter ship!)."""
    reset_scene()
    m = make_ship_mats(0xdad4c5, 0x8e9296, 0xd48c2c)
    hull, canopy, ext_frame, gear = [], [], [], []

    # Sculpted supersonic fuselage (Three.js z -11.4 bow to +5.0 stern -> Blender y +11.4 to -5.0).
    fuse = [
        oct_y_ring(11.4, -0.14, 0.14, 0.48, 0.68, 0.06, 0.06),
        oct_y_ring(9.2, -0.62, 0.62, 0.14, 1.05, 0.24, 0.20),
        oct_y_ring(6.8, -1.42, 1.42, -0.32, 1.85, 0.52, 0.42),
        oct_y_ring(3.6, -1.72, 1.72, -0.44, 2.44, 0.62, 0.48),
        oct_y_ring(-2.2, -1.76, 1.76, -0.44, 2.48, 0.62, 0.48),
        oct_y_ring(-5.0, -1.66, 1.66, -0.32, 2.38, 0.52, 0.38),
    ]
    hull.append(create_loft_mesh("D_Fuselage", fuse, m["hull"], cap_ends=True))
    hull.append(create_cyl("D_Pitot", 0.025, 0.06, 0.92, (0, 11.85, 0.58), m["chrome"], rot=(math.pi / 2, 0, 0), segs=12))
    hull.append(create_box("D_DorsalSpine", (0.86, 7.6, 0.38), (0, -0.6, 2.58), m["plate"], bevel=0.10))
    hull.append(create_box("D_SpineFin", (0.14, 2.6, 1.05), (0, -2.5, 3.05), m["dark"], rot=(0.35, 0, 0), bevel=0.03))
    hull.append(create_box("D_BellyKeel", (1.58, 8.8, 0.26), (0, 1.2, -0.48), m["dark"], bevel=0.07))
    # Under-nose plasma mining lance.
    hull.append(create_cyl("D_Lance", 0.14, 0.19, 1.05, (0, 7.2, -0.5), m["chrome"], rot=(math.pi / 2, 0, 0), segs=16))
    hull.append(create_cyl("D_LanceCoil", 0.20, 0.20, 0.22, (0, 7.4, -0.5), m["brass"], rot=(math.pi / 2, 0, 0), segs=16))

    for s in (-1, 1):
        x = s * 3.6
        # Sculpted twin aerospace engine nacelles.
        pod = [
            oct_y_ring(3.4, x - 0.55, x + 0.55, 0.18, 1.08, 0.28, 0.26),
            oct_y_ring(2.1, x - 1.02, x + 1.02, -0.34, 1.56, 0.48, 0.44),
            oct_y_ring(-2.8, x - 1.08, x + 1.08, -0.42, 1.66, 0.52, 0.48),
            oct_y_ring(-4.4, x - 0.94, x + 0.94, -0.32, 1.54, 0.46, 0.44),
        ]
        hull.append(create_loft_mesh(f"D_Pod_{s}", pod, m["hull"], cap_ends=True))
        hull.append(create_box(f"D_Intake_{s}", (0.88, 0.55, 0.72), (x, 3.45, 0.62), m["dark"], bevel=0.10))
        hull.append(create_box(f"D_PodStripe_{s}", (2.22, 1.25, 0.34), (x, 0.9, 0.62), m["stripe"], bevel=0.08))
        # Swept delta wing root + canted outer blade tail fin + outer strake.
        hull.append(create_box(f"D_Wing_{s}", (2.6, 4.4, 0.34), (s * 2.1, -0.4, 0.68), m["plate"], rot=(0, 0, -s * 0.22), bevel=0.08))
        hull.append(create_box(f"D_TailBlade_{s}", (0.18, 3.4, 2.25), (s * 4.18, -2.9, 2.38), m["hull"], rot=(0.30, -s * 0.20, 0), bevel=0.04))
        hull.append(create_box(f"D_TailAccent_{s}", (0.22, 1.2, 0.42), (s * 4.35, -3.7, 3.35), m["stripe"], rot=(0.30, -s * 0.20, 0), bevel=0.03))
        hull.append(create_box(f"D_Winglet_{s}", (1.15, 2.4, 0.14), (x + s * 1.35, -1.8, 0.38), m["dark"], rot=(0, s * 0.24, -s * 0.32), bevel=0.03))
        # Underwing twin autocannons.
        hull.append(create_box(f"D_GunPod_{s}", (0.36, 2.3, 0.36), (s * 1.72, 3.7, -0.32), m["dark"], bevel=0.06))
        hull.append(create_cyl(f"D_GunBar_{s}", 0.062, 0.072, 2.35, (s * 1.72, 5.2, -0.34), m["chrome"], rot=(math.pi / 2, 0, 0), segs=12))
        # Main thruster bell matching Dart nozzles: [±3.6, 0.6, 5.3, 0.85].
        add_thruster_bell(hull, x, 0.6, 5.3, 0.85, m["dark"], m["chrome"], m["brass"], m["plasma"])
        add_gear_strut(gear, s * 1.65, -0.3, -1.5, 2.8, 0.11, m["dark"], m["chrome"])

    add_gear_strut(gear, 0.0, -0.3, -1.5, -6.7, 0.10, m["dark"], m["chrome"])
    add_nav_lights(hull, (-4.9, 0.6, 1.6), (4.9, 0.6, 1.6), (0, 3.4, 3.6), m["red"], m["green"], m["white"])

    # Exterior curved canopy (hidden inside cockpit!).
    can_rings = [
        [(-0.74, 8.32, 1.12), (0.74, 8.32, 1.12), (0.64, 8.32, 1.26), (-0.64, 8.32, 1.26)],
        [(-1.48, 6.60, 1.02), (1.48, 6.60, 1.02), (1.02, 6.60, 2.32), (-1.02, 6.60, 2.32)],
        [(-1.66, 4.40, 1.10), (1.66, 4.40, 1.10), (1.12, 4.40, 2.46), (-1.12, 4.40, 2.46)],
    ]
    canopy.append(create_loft_mesh("D_Canopy", can_rings, m["canopy"], cap_ends=False))
    ext_frame.append(create_box("D_ExtArch", (2.1, 0.10, 0.10), (0, 6.6, 2.34), m["dark"], bevel=0.02))

    join_objects(hull, "Hull")
    join_objects(canopy, "Canopy")
    join_objects(ext_frame, "ExtFrame")
    join_objects(gear, "Gear")
    export_glb(os.path.join(out_dir, "dart.glb"), with_animations=False)


def build_horizon(out_dir):
    """Deep-space scientific explorer vessel: wide panoramic bow bridge, brass & ivory styling,
    dorsal telescope/sensor array, twin outrigger engine sponsons."""
    reset_scene()
    m = make_ship_mats(0xded9cb, 0x62707a, 0xc99642)
    hull, canopy, ext_frame, gear = [], [], [], []

    fuse = [
        oct_y_ring(20.5, -2.6, 2.6, 0.6, 2.1, 0.85, 0.55),
        oct_y_ring(16.2, -5.6, 5.6, -0.5, 4.1, 1.5, 1.0),
        oct_y_ring(6.0, -6.5, 6.5, -0.7, 4.8, 1.6, 1.1),
        oct_y_ring(-9.0, -6.4, 6.4, -0.7, 4.9, 1.6, 1.1),
        oct_y_ring(-18.8, -5.6, 5.6, -0.4, 4.2, 1.4, 0.9),
    ]
    hull.append(create_loft_mesh("H_Fuselage", fuse, m["hull"], cap_ends=True))
    hull.append(create_box("H_UpperDeck", (7.4, 21.0, 1.85), (0, -2.0, 5.15), m["plate"], bevel=0.35))
    hull.append(create_box("H_BrassTrim", (7.6, 19.5, 0.28), (0, -2.0, 4.75), m["stripe"], bevel=0.06))
    # Scientific dorsal parabolic scanner dish & optical dome.
    hull.append(create_cyl("H_DishPedestal", 0.72, 0.95, 1.15, (0, 2.5, 6.45), m["dark"], segs=18))
    hull.append(create_cyl("H_Dish", 2.35, 0.45, 0.72, (0, 2.8, 7.25), m["hull"], rot=(0.35, 0, 0), segs=24, bevel=0.08))
    hull.append(create_sphere("H_SensorCore", 0.42, (0, 3.05, 7.45), m["amber"], segs=14, rings=10))

    for s in (-1, 1):
        hull.append(create_box(f"H_Sponson_{s}", (3.2, 16.5, 2.4), (s * 7.8, -7.2, 1.9), m["plate"], bevel=0.32))
        hull.append(create_box(f"H_WingStrut_{s}", (2.4, 10.5, 0.95), (s * 6.4, -6.5, 1.8), m["hull"], bevel=0.18))
        hull.append(create_box(f"H_SponsonStripe_{s}", (3.35, 11.0, 0.32), (s * 7.8, -7.2, 2.15), m["stripe"], bevel=0.06))
        hull.append(create_box(f"H_TailFin_{s}", (0.36, 7.4, 3.6), (s * 8.4, -14.5, 4.4), m["hull"], rot=(0.28, -s * 0.24, 0), bevel=0.08))
        # Horizon nozzles: [±7.8, 1.9, 18.8, 1.45], [±3.4, 2.2, 19.2, 1.35].
        add_thruster_bell(hull, s * 7.8, 1.9, 18.8, 1.45, m["dark"], m["chrome"], m["brass"], m["plasma"])
        add_thruster_bell(hull, s * 3.4, 2.2, 19.2, 1.35, m["dark"], m["chrome"], m["brass"], m["plasma"])
        add_gear_strut(gear, s * 6.5, -0.5, -2.4, 10.5, 0.22, m["dark"], m["chrome"])
        add_gear_strut(gear, s * 3.2, -0.5, -2.4, -13.0, 0.20, m["dark"], m["chrome"])

    add_nav_lights(hull, (-9.6, 2.2, 4.0), (9.6, 2.2, 4.0), (0, 6.4, 18.0), m["red"], m["green"], m["white"])
    canopy.append(create_box("H_BridgeGlass", (5.2, 0.22, 1.55), (0, 20.4, 2.45), m["canopy"], rot=(0.28, 0, 0), bevel=0.04))
    ext_frame.append(create_box("H_BridgeBar", (5.4, 0.16, 0.14), (0, 20.5, 3.15), m["brass"], bevel=0.02))

    join_objects(hull, "Hull")
    join_objects(canopy, "Canopy")
    join_objects(ext_frame, "ExtFrame")
    join_objects(gear, "Gear")
    export_glb(os.path.join(out_dir, "horizon.glb"), with_animations=False)


def build_mule(out_dir):
    """Heavy industrial bulk freighter: ribbed cargo frame, modular hazard-striped pods, massive quad bells."""
    reset_scene()
    m = make_ship_mats(0x7c786a, 0x4c5154, 0xd89c28)
    hull, canopy, ext_frame, gear = [], [], [], []

    fuse = [
        oct_y_ring(15.2, -3.2, 3.2, -0.2, 3.2, 0.7, 0.6),
        oct_y_ring(10.5, -5.2, 5.2, -0.8, 5.0, 1.0, 0.8),
        oct_y_ring(-12.5, -5.4, 5.4, -0.8, 5.2, 1.0, 0.8),
        oct_y_ring(-16.2, -4.6, 4.6, -0.5, 4.6, 0.9, 0.7),
    ]
    hull.append(create_loft_mesh("M_Fuselage", fuse, m["hull"], cap_ends=True))
    # External structural spaceframe ribs along the cargo hull.
    for y in (-10.0, -5.0, 0.0, 5.0, 9.5):
        hull.append(create_box(f"M_Rib_{y}", (11.4, 0.65, 6.2), (0, y, 2.2), m["dark"], bevel=0.10))
    # Modular armored side cargo pods with industrial yellow hazard trim.
    for s in (-1, 1):
        for i in range(3):
            cy = 4.5 - i * 5.2
            hull.append(create_box(f"M_CargoPod_{s}_{i}", (2.4, 4.2, 3.4), (s * 6.5, cy, 1.8), m["plate"], bevel=0.16))
            hull.append(create_box(f"M_PodStripe_{s}_{i}", (2.48, 0.55, 3.48), (s * 6.5, cy, 1.8), m["stripe"], bevel=0.05))
        # Quad industrial thrusters matching Mule nozzles.
        add_thruster_bell(hull, s * 3.8, 1.2, 16.5, 1.55, m["dark"], m["chrome"], m["brass"], m["plasma"])
        add_thruster_bell(hull, s * 3.8, 3.8, 16.5, 1.35, m["dark"], m["chrome"], m["brass"], m["plasma"])
        add_gear_strut(gear, s * 5.2, -0.7, -2.2, 9.5, 0.24, m["dark"], m["chrome"])
        add_gear_strut(gear, s * 5.2, -0.7, -2.2, -10.5, 0.24, m["dark"], m["chrome"])

    hull.append(create_box("M_BridgeTower", (4.6, 5.2, 2.2), (0, 11.2, 5.6), m["plate"], bevel=0.18))
    canopy.append(create_box("M_BridgeGlass", (4.0, 0.22, 1.15), (0, 13.82, 5.75), m["canopy"], bevel=0.04))
    ext_frame.append(create_box("M_BridgeFrame", (4.2, 0.14, 0.14), (0, 13.88, 6.28), m["dark"], bevel=0.02))
    add_nav_lights(hull, (-7.9, 2.0, -2.0), (7.9, 2.0, -2.0), (0, 6.8, -11.0), m["red"], m["green"], m["white"])

    join_objects(hull, "Hull")
    join_objects(canopy, "Canopy")
    join_objects(ext_frame, "ExtFrame")
    join_objects(gear, "Gear")
    export_glb(os.path.join(out_dir, "mule.glb"), with_animations=False)


def main():
    out_dir = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "../../games/helios-drift/public/assets/models/ships")
    )
    os.makedirs(out_dir, exist_ok=True)
    build_vanguard(out_dir)
    build_dart(out_dir)
    build_horizon(out_dir)
    build_mule(out_dir)


if __name__ == "__main__":
    main()
