"""Build the Aegis VK-9 electronic blue sight and side laser module.

Hard-surface Blender 5.2.1 script. Coordinates in this file are Three.js weapon
space: +X right, +Y up, -Z forward (muzzle). The glTF exporter's Y-up conversion
is applied on export.

Run:
  blender -b --factory-startup --python-exit-code 1 -P games/aegis-island/scripts/build_blue_sight.py
"""

from __future__ import annotations

import json
import math
import os
import struct
import sys
import zlib

import bpy
from mathutils import Euler, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(ROOT, "public/assets/models")
SCRATCH = os.environ.get("AEGIS_SIGHT_SCRATCH", "/var/tmp/aegis-blue-sight")
QA_DIR = os.path.join(ROOT, "docs/qa/aegis-blue-sight")


def t3(x: float, y: float, z: float) -> tuple[float, float, float]:
    """Three.js weapon space -> Blender Z-up, +Y forward."""
    return (x, -z, y)


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def principled(name: str, color, metallic: float, roughness: float, **extra):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "ior" in extra:
        bsdf.inputs["IOR"].default_value = extra["ior"]
    if extra.get("transmission"):
        bsdf.inputs["Transmission Weight"].default_value = extra["transmission"]
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else mat.blend_method
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        bsdf.inputs["Alpha"].default_value = extra.get("alpha", 0.42)
    if extra.get("coat"):
        bsdf.inputs["Coat Weight"].default_value = extra["coat"]
        bsdf.inputs["Coat Roughness"].default_value = extra.get("coat_rough", 0.08)
    if extra.get("emission"):
        bsdf.inputs["Emission Color"].default_value = (*extra["emission"], 1.0)
        bsdf.inputs["Emission Strength"].default_value = extra.get("emission_strength", 1.6)
    if extra.get("image"):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = extra["image"]
        tex.interpolation = "Closest"
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if extra.get("reticle_emit"):
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = extra.get("emission_strength", 1.8)
    return mat


def write_png(path: str, w: int, h: int, rgba: bytes) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + rgba[y * w * 4 : (y + 1) * w * 4] for y in range(h))
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def make_reticle_image(path: str, size: int = 512):
    px = bytearray(size * size * 4)
    cx = cy = (size - 1) * 0.5
    for y in range(size):
        for x in range(size):
            dx = x - cx
            dy = y - cy
            r = math.hypot(dx, dy)
            i = (y * size + x) * 4
            # Dark coated glass with a faint blue cast.
            px[i] = 18
            px[i + 1] = 28
            px[i + 2] = 38
            px[i + 3] = 255
            ring = abs(r - 78) < 1.6 or abs(r - 118) < 1.1
            tick = (abs(dx) < 1.15 and 86 < abs(dy) < 132) or (abs(dy) < 1.15 and 86 < abs(dx) < 132)
            inner = abs(r - 18) < 1.2
            dot = r < 3.2
            gap_cross = (abs(dx) < 1.05 and 8 < abs(dy) < 52) or (abs(dy) < 1.05 and 8 < abs(dx) < 52)
            if ring or tick or inner or dot or gap_cross:
                px[i] = 46
                px[i + 1] = 168
                px[i + 2] = 255
                px[i + 3] = 255
    write_png(path, size, size, bytes(px))
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = "sRGB"
    img.pack()
    return img


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mesh_obj(name: str, mesh, mat, loc, rot=(0.0, 0.0, 0.0)):
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = Euler(rot)
    if mat:
        obj.data.materials.append(mat)
    return link(obj)


def apply_mods(obj) -> None:
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)


def shade_smooth(obj, angle=0.7) -> None:
    mesh = obj.data
    for p in mesh.polygons:
        p.use_smooth = True
    if hasattr(mesh, "shade_smooth"):
        try:
            mesh.shade_smooth()
        except Exception:
            pass


def add_box(name, size, loc3, mat, bevel=0.0012, segs=3, rot3=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=t3(*loc3))
    obj = bpy.context.active_object
    obj.name = name
    # size is Three (width X, height Y, depth Z). Blender scale: X, Y (forward = -Z), Z (up = Y).
    obj.scale = (size[0], size[2], size[1])
    obj.rotation_euler = Euler((rot3[0], -rot3[2], rot3[1]))
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    if bevel > 0:
        m = obj.modifiers.new("Bevel", "BEVEL")
        m.width = bevel
        m.segments = segs
        m.limit_method = "ANGLE"
        m.angle_limit = math.radians(30)
        apply_mods(obj)
    shade_smooth(obj)
    return obj


def add_cyl(name, r, depth, loc3, mat, axis="z", segs=24, bevel=0.0004, bsegs=2):
    # axis in Three space: x, y, z
    rot = {
        "y": (0.0, 0.0, 0.0),
        "z": (math.pi / 2, 0.0, 0.0),
        "x": (0.0, math.pi / 2, 0.0),
    }[axis]
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=segs, location=t3(*loc3), rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    if bevel > 0:
        m = obj.modifiers.new("Bevel", "BEVEL")
        m.width = bevel
        m.segments = bsegs
        m.limit_method = "ANGLE"
        apply_mods(obj)
    shade_smooth(obj)
    return obj


def project_disk_uv(obj) -> None:
    """Map the lens face onto 0-1 so the reticle texture sits in the glass."""
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv = mesh.uv_layers.active.data
    xs = [v.co.x for v in mesh.vertices]
    zs = [v.co.z for v in mesh.vertices]
    minx, maxx = min(xs), max(xs)
    minz, maxz = min(zs), max(zs)
    dx = max(maxx - minx, 1e-6)
    dz = max(maxz - minz, 1e-6)
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            uv[li].uv = ((v.x - minx) / dx, (v.z - minz) / dz)


def add_torus(name, major, minor, loc3, mat, axis="z", segs=28, rsegs=10):
    rot = {
        "y": (math.pi / 2, 0.0, 0.0),
        "z": (0.0, 0.0, 0.0),
        "x": (0.0, math.pi / 2, 0.0),
    }[axis]
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major,
        minor_radius=minor,
        major_segments=segs,
        minor_segments=rsegs,
        location=t3(*loc3),
        rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    shade_smooth(obj)
    return obj


def add_screw(name, loc3, mat, axis="x", lod=False):
    segs = 10 if lod else 16
    head = add_cyl(name, 0.0017 if lod else 0.00185, 0.0014, loc3, mat, axis=axis, segs=segs, bevel=0.00025, bsegs=1)
    # Slot
    slot = add_box(name + "_slot", (0.0024, 0.00035, 0.00045) if axis == "x" else (0.00045, 0.00035, 0.0024), loc3, mat, bevel=0.0, segs=1)
    return [head, slot]


def tri_count() -> int:
    n = 0
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        mesh.calc_loop_triangles()
        n += len(mesh.loop_triangles)
    return n


def join_named(name: str, objs):
    objs = [o for o in objs if o and o.name in bpy.data.objects]
    if not objs:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    bpy.ops.object.select_all(action="DESELECT")
    return joined


def build_sight(mats, lod: bool):
    g, rubber, glass, steel, emit, lens = mats
    segs = 2 if lod else 4
    csegs = 14 if lod else 32
    parts_body = []
    parts_glass = []
    parts_misc = []

    # Compact low-profile optic. Optical axis stays at the day-1 ADS height y=0.116.
    # Envelope is about 20% smaller than the first pass, with a shorter riser so the
    # housing sits closer to the rail and reads sleeker rather than tall and boxy.
    # Picatinny clamp sitting on the day-1 top rail (rail top ~ y=0.066).
    parts_body.append(add_box("Sight_Clamp", (0.020, 0.008, 0.038), (0.0, 0.070, 0.004), g, bevel=0.0007, segs=segs))
    parts_body.append(add_box("Sight_ClampJawL", (0.0034, 0.007, 0.036), (-0.0112, 0.0655, 0.004), g, bevel=0.0004, segs=max(1, segs - 1)))
    parts_body.append(add_box("Sight_ClampJawR", (0.0034, 0.007, 0.036), (0.0112, 0.0655, 0.004), g, bevel=0.0004, segs=max(1, segs - 1)))
    teeth = 4 if lod else 8
    for i in range(teeth):
        z = -0.013 + i * (0.032 / max(1, teeth - 1))
        parts_body.append(add_box(f"Sight_RailToothL{i}", (0.0028, 0.0022, 0.0030), (-0.0096, 0.0634, z), steel, bevel=0.0002, segs=1))
        parts_body.append(add_box(f"Sight_RailToothR{i}", (0.0028, 0.0022, 0.0030), (0.0096, 0.0634, z), steel, bevel=0.0002, segs=1))

    # Cross-bolt and clamp screws
    parts_misc.append(add_cyl("Sight_CrossBolt", 0.0021, 0.026, (0.0, 0.0675, 0.004), steel, axis="x", segs=csegs, bevel=0.0003))
    parts_misc.extend(add_screw("Sight_ClampScrewL", (-0.0132, 0.0675, 0.004), steel, axis="x", lod=lod))
    parts_misc.extend(add_screw("Sight_ClampScrewR", (0.0132, 0.0675, 0.004), steel, axis="x", lod=lod))
    if not lod:
        parts_misc.append(add_cyl("Sight_TorqueNut", 0.0029, 0.0026, (0.0146, 0.0675, 0.004), steel, axis="x", segs=6, bevel=0.0002, bsegs=1))

    # Short saddle on the clamp. The optical axis stays at y=0.116 for ADS.
    parts_body.append(add_box("Sight_Riser", (0.018, 0.012, 0.032), (0.0, 0.080, 0.004), g, bevel=0.0006, segs=segs))
    # Solid lower body fills the span under the window so the optic sits on the
    # rail as one compact piece, rather than a small box on a tall stalk.
    parts_body.append(add_box("Sight_LowerBody", (0.020, 0.016, 0.040), (0.0, 0.092, 0.004), g, bevel=0.0007, segs=segs))
    # Hollow housing around the ADS window at y=0.116.
    parts_body.append(add_box("Sight_WallL", (0.0042, 0.032, 0.046), (-0.0132, 0.114, 0.004), g, bevel=0.0009, segs=segs))
    parts_body.append(add_box("Sight_WallR", (0.0042, 0.032, 0.046), (0.0132, 0.114, 0.004), g, bevel=0.0009, segs=segs))
    parts_body.append(add_box("Sight_WallT", (0.0224, 0.0046, 0.046), (0.0, 0.1282, 0.004), g, bevel=0.0009, segs=segs))
    parts_body.append(add_box("Sight_WallB", (0.0224, 0.0062, 0.046), (0.0, 0.0992, 0.004), g, bevel=0.0008, segs=segs))
    parts_body.append(add_box("Sight_HoodL", (0.0048, 0.033, 0.008), (-0.0128, 0.116, -0.024), g, bevel=0.0007, segs=segs))
    parts_body.append(add_box("Sight_HoodR", (0.0048, 0.033, 0.008), (0.0128, 0.116, -0.024), g, bevel=0.0007, segs=segs))
    parts_body.append(add_box("Sight_HoodT", (0.021, 0.0046, 0.008), (0.0, 0.1304, -0.024), g, bevel=0.0007, segs=segs))
    parts_body.append(add_box("Sight_HoodB", (0.021, 0.0046, 0.008), (0.0, 0.1016, -0.024), g, bevel=0.0007, segs=segs))
    parts_body.append(add_box("Sight_RearHoodL", (0.0042, 0.030, 0.0065), (-0.0124, 0.1155, 0.027), g, bevel=0.0006, segs=segs))
    parts_body.append(add_box("Sight_RearHoodR", (0.0042, 0.030, 0.0065), (0.0124, 0.1155, 0.027), g, bevel=0.0006, segs=segs))
    parts_body.append(add_box("Sight_RearHoodT", (0.021, 0.0042, 0.0065), (0.0, 0.1288, 0.027), g, bevel=0.0006, segs=segs))
    parts_body.append(add_box("Sight_RearHoodB", (0.021, 0.0042, 0.0065), (0.0, 0.1022, 0.027), g, bevel=0.0006, segs=segs))
    # Recessed emitter window frame
    parts_body.append(add_box("Sight_WindowFrameL", (0.0024, 0.022, 0.003), (-0.0108, 0.116, -0.019), steel, bevel=0.00025, segs=1))
    parts_body.append(add_box("Sight_WindowFrameR", (0.0024, 0.022, 0.003), (0.0108, 0.116, -0.019), steel, bevel=0.00025, segs=1))
    parts_body.append(add_box("Sight_WindowFrameT", (0.0192, 0.0024, 0.003), (0.0, 0.126, -0.019), steel, bevel=0.00025, segs=1))
    parts_body.append(add_box("Sight_WindowFrameB", (0.0192, 0.0024, 0.003), (0.0, 0.106, -0.019), steel, bevel=0.00025, segs=1))
    front_lens = add_cyl("Sight_Lens", 0.0101, 0.0014, (0.0, 0.116, -0.018), lens, axis="z", segs=csegs, bevel=0.0002, bsegs=1)
    project_disk_uv(front_lens)
    parts_glass.append(front_lens)
    rear_lens = add_cyl("Sight_RearLens", 0.0095, 0.0012, (0.0, 0.116, 0.024), lens, axis="z", segs=csegs, bevel=0.0002, bsegs=1)
    project_disk_uv(rear_lens)
    parts_glass.append(rear_lens)
    # Inner hood lip so the opening reads as a real optic, not a solid brick.
    parts_body.append(add_box("Sight_HoodLipT", (0.021, 0.0024, 0.005), (0.0, 0.1286, -0.024), steel, bevel=0.00025, segs=1))
    parts_body.append(add_box("Sight_HoodLipB", (0.021, 0.0024, 0.005), (0.0, 0.1034, -0.024), steel, bevel=0.00025, segs=1))
    # Inner emitter
    parts_misc.append(add_box("Sight_Emitter", (0.005, 0.0032, 0.0065), (0.0, 0.103, 0.008), emit, bevel=0.0003, segs=1))
    parts_misc.append(add_cyl("Sight_EmitterLed", 0.0013, 0.0024, (0.0, 0.1054, 0.003), emit, axis="y", segs=10 if lod else 16, bevel=0.0))

    # Battery cap on the left, rubber gasket, coin slot
    parts_body.append(add_cyl("Sight_BatteryCap", 0.0058, 0.0034, (-0.0158, 0.110, 0.008), g, axis="x", segs=csegs, bevel=0.00035))
    parts_misc.append(add_torus("Sight_BatteryGasket", 0.0051, 0.0006, (-0.0142, 0.110, 0.008), rubber, axis="x", segs=csegs, rsegs=6 if lod else 10))
    parts_misc.append(add_box("Sight_BatterySlot", (0.0005, 0.0009, 0.0064), (-0.0176, 0.110, 0.008), steel, bevel=0.0, segs=1))
    if not lod:
        for i in range(12):
            a = i * math.tau / 12
            parts_misc.append(
                add_box(
                    f"Sight_Knurl{i}",
                    (0.0010, 0.0013, 0.0013),
                    (-0.0172, 0.110 + math.sin(a) * 0.0053, 0.008 + math.cos(a) * 0.0053),
                    g,
                    bevel=0.00012,
                    segs=1,
                )
            )

    # Low elevation / windage turrets that stay inside the sleeker silhouette
    parts_body.append(add_cyl("Sight_ElevTurret", 0.0043, 0.0046, (0.0, 0.1294, 0.005), g, axis="y", segs=csegs, bevel=0.00035))
    parts_body.append(add_cyl("Sight_WindTurret", 0.0040, 0.0046, (0.0162, 0.114, 0.005), g, axis="x", segs=csegs, bevel=0.00035))
    parts_misc.append(add_cyl("Sight_ElevCap", 0.0035, 0.0013, (0.0, 0.1322, 0.005), rubber, axis="y", segs=csegs, bevel=0.0002, bsegs=1))
    parts_misc.append(add_cyl("Sight_WindCap", 0.0032, 0.0013, (0.0188, 0.114, 0.005), rubber, axis="x", segs=csegs, bevel=0.0002, bsegs=1))
    if not lod:
        for i in range(24):
            a = i * math.tau / 24
            parts_misc.append(add_box(f"Sight_ElevKnurl{i}", (0.0009, 0.0034, 0.0009), (math.cos(a) * 0.0042, 0.1294, 0.005 + math.sin(a) * 0.0042), steel, bevel=0.0, segs=1))
        for i in range(18):
            a = i * math.tau / 18
            parts_misc.append(add_box(f"Sight_WindKnurl{i}", (0.0034, 0.0009, 0.0009), (0.0162, 0.114 + math.sin(a) * 0.0038, 0.005 + math.cos(a) * 0.0038), steel, bevel=0.0, segs=1))
        for i in range(5):
            parts_body.append(add_box(f"Sight_SideGrooveL{i}", (0.0010, 0.0011, 0.036), (-0.0154, 0.104 + i * 0.0042, 0.004), steel, bevel=0.0, segs=1))
            parts_body.append(add_box(f"Sight_SideGrooveR{i}", (0.0010, 0.0011, 0.036), (0.0154, 0.104 + i * 0.0042, 0.004), steel, bevel=0.0, segs=1))

    # Brightness buttons, rubber
    parts_misc.append(add_cyl("Sight_BtnPlus", 0.0021, 0.0018, (0.0096, 0.1284, 0.014), rubber, axis="y", segs=12 if lod else 18, bevel=0.00025, bsegs=1))
    parts_misc.append(add_cyl("Sight_BtnMinus", 0.0021, 0.0018, (-0.0096, 0.1284, 0.014), rubber, axis="y", segs=12 if lod else 18, bevel=0.00025, bsegs=1))

    # Housing screws
    for i, z in enumerate((-0.014, 0.018)):
        parts_misc.extend(add_screw(f"Sight_BodyScrewL{i}", (-0.0142, 0.106, z), steel, axis="x", lod=lod))
        parts_misc.extend(add_screw(f"Sight_BodyScrewR{i}", (0.0142, 0.106, z), steel, axis="x", lod=lod))

    # Killflash / honeycomb suggestion in the hood (LOD skips)
    if not lod:
        parts_body.append(add_torus("Sight_HoodRing", 0.0106, 0.0007, (0.0, 0.116, -0.0275), steel, axis="z", segs=32, rsegs=8))
        for i in range(6):
            a = i * math.tau / 6
            parts_misc.append(add_cyl(f"Sight_HoodVent{i}", 0.0009, 0.0024, (math.cos(a) * 0.012, 0.116 + math.sin(a) * 0.012, -0.024), steel, axis="z", segs=8, bevel=0.0))

    body = join_named("Sight_Body", parts_body)
    glass_j = join_named("Sight_Glass", parts_glass)
    misc = join_named("Sight_Hardware", parts_misc)
    return [body, glass_j, misc]


def build_laser(mats, lod: bool):
    g, rubber, glass, steel, emit, lens = mats
    segs = 2 if lod else 3
    csegs = 14 if lod else 28
    parts_body = []
    parts_misc = []
    parts_glass = []

    # Right-side rail clamp. Day-1 rifle has side plates around x=±0.028.
    parts_body.append(add_box("Laser_Body", (0.018, 0.022, 0.048), (0.037, 0.018, -0.116), g, bevel=0.0014, segs=segs))
    parts_body.append(add_box("Laser_Clamp", (0.008, 0.016, 0.030), (0.026, 0.018, -0.118), g, bevel=0.0007, segs=segs))
    parts_body.append(add_box("Laser_Jaw", (0.003, 0.012, 0.028), (0.022, 0.018, -0.118), steel, bevel=0.0003, segs=1))
    parts_body.append(add_box("Laser_Rail", (0.004, 0.014, 0.034), (0.0295, 0.018, -0.118), steel, bevel=0.0003, segs=1))
    parts_misc.extend(add_screw("Laser_ClampScrew", (0.026, 0.018, -0.104), steel, axis="y", lod=lod))
    parts_misc.append(add_cyl("Laser_CrossBolt", 0.0018, 0.018, (0.028, 0.018, -0.118), steel, axis="x", segs=csegs, bevel=0.0002))

    # Dual aperture: laser + illuminator, proud of the housing so the front reads as a real module.
    parts_body.append(add_cyl("Laser_Bezel", 0.0058, 0.008, (0.037, 0.0225, -0.146), steel, axis="z", segs=csegs, bevel=0.0003))
    parts_body.append(add_cyl("Laser_IllumBezel", 0.0066, 0.008, (0.037, 0.0122, -0.146), steel, axis="z", segs=csegs, bevel=0.0003))
    parts_glass.append(add_cyl("Laser_Lens", 0.0044, 0.0016, (0.037, 0.0225, -0.1504), lens, axis="z", segs=csegs, bevel=0.00015, bsegs=1))
    parts_glass.append(add_cyl("Laser_IllumLens", 0.0052, 0.0016, (0.037, 0.0122, -0.1504), glass, axis="z", segs=csegs, bevel=0.00015, bsegs=1))
    parts_misc.append(add_cyl("Laser_Diode", 0.0020, 0.004, (0.037, 0.0225, -0.145), emit, axis="z", segs=10 if lod else 14, bevel=0.0))
    parts_misc.append(add_cyl("Laser_IllumDiode", 0.0026, 0.004, (0.037, 0.0122, -0.145), emit, axis="z", segs=10 if lod else 14, bevel=0.0))

    # Mode selector and activation pad
    parts_misc.append(add_cyl("Laser_Mode", 0.0036, 0.003, (0.0446, 0.018, -0.108), rubber, axis="x", segs=csegs, bevel=0.00025, bsegs=1))
    parts_misc.append(add_box("Laser_Pad", (0.0016, 0.008, 0.010), (0.0444, 0.018, -0.128), rubber, bevel=0.0003, segs=1))
    parts_body.append(add_cyl("Laser_Battery", 0.0056, 0.0036, (0.036, 0.018, -0.090), g, axis="z", segs=csegs, bevel=0.0003))
    parts_misc.append(add_torus("Laser_Gasket", 0.0050, 0.00055, (0.036, 0.018, -0.0916), rubber, axis="z", segs=csegs, rsegs=6 if lod else 8))

    if not lod:
        for i, z in enumerate((-0.132, -0.108)):
            parts_misc.extend(add_screw(f"Laser_BodyScrew{i}", (0.0442, 0.024, z), steel, axis="x", lod=lod))
        for i in range(8):
            a = i * math.tau / 8
            parts_misc.append(add_box(f"Laser_ModeKnurl{i}", (0.001, 0.0014, 0.0014), (0.0462, 0.018 + math.sin(a) * 0.0034, -0.108 + math.cos(a) * 0.0034), steel, bevel=0.0, segs=1))

    body = join_named("Laser_Body", parts_body)
    glass_j = join_named("Laser_Glass", parts_glass)
    misc = join_named("Laser_Hardware", parts_misc)
    # Empty at the laser emitter so runtime can parent a beam.
    empty = bpy.data.objects.new("Laser_Emitter", None)
    empty.empty_display_size = 0.01
    empty.location = t3(0.037, 0.0225, -0.152)
    link(empty)
    sight_empty = bpy.data.objects.new("Sight_Window", None)
    sight_empty.empty_display_size = 0.01
    sight_empty.location = t3(0.0, 0.116, -0.018)
    link(sight_empty)
    return [body, glass_j, misc, empty, sight_empty]


def export_glb(path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_animations=False,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
    )


def setup_closeup():
    # Front-right studio close-up. Blender +Y is the muzzle, so the camera sits
    # ahead of the optic and looks back toward the housing and laser apertures.
    cam_data = bpy.data.cameras.new("CloseupCam")
    cam_data.lens = 42
    cam = bpy.data.objects.new("CloseupCam", cam_data)
    # 3/4 from the front-right so the housing, viewing glass, clamp, and laser body read together.
    cam.location = (0.168, 0.318, 0.104)
    link(cam)
    bpy.context.scene.camera = cam
    direction = Vector((0.016, 0.058, 0.056)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()

    bpy.ops.mesh.primitive_plane_add(size=1.2, location=(0.02, 0.04, -0.012))
    floor = bpy.context.active_object
    floor.name = "CloseupFloor"
    floor_mat = principled("CloseupFloor", (0.045, 0.047, 0.05), 0.15, 0.62)
    floor.data.materials.append(floor_mat)

    def lamp(name, loc, energy, size=0.12, look=None):
        data = bpy.data.lights.new(name, "AREA")
        data.energy = energy
        data.size = size
        obj = bpy.data.objects.new(name, data)
        obj.location = loc
        if look is not None:
            obj.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        link(obj)
        return obj

    lamp("Key", (0.18, 0.24, 0.20), 4.2, 0.16, look=(0.02, 0.05, 0.07))
    lamp("Fill", (-0.16, 0.16, 0.10), 1.4, 0.28, look=(0.01, 0.05, 0.07))
    lamp("Rim", (-0.06, -0.08, 0.16), 2.2, 0.12, look=(0.01, 0.04, 0.08))
    lamp("LensKick", (0.04, 0.22, 0.08), 1.6, 0.08, look=(0.01, 0.08, 0.10))

    world = bpy.data.worlds.new("Studio")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.03, 0.033, 0.038, 1)
    bg.inputs[1].default_value = 0.18

    scene = bpy.context.scene
    try:
        bpy.ops.preferences.addon_enable(module="cycles")
    except Exception:
        pass
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
    scene.cycles.device = "GPU"
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = os.path.join(QA_DIR, "blender-sight-laser-closeup.png")
    try:
        scene.view_settings.view_transform = "AgX"
    except TypeError:
        scene.view_settings.view_transform = "Filmic"
    scene.view_settings.exposure = -0.15
    print("AEGIS_SIGHT_ENGINE", scene.render.engine, getattr(scene.cycles, "device", ""))


def build(lod: bool):
    reset_scene()
    os.makedirs(SCRATCH, exist_ok=True)
    os.makedirs(QA_DIR, exist_ok=True)
    reticle = make_reticle_image(os.path.join(SCRATCH, "reticle.png"), 256 if lod else 512)
    mats = (
        principled("AnodisedGunmetal", (0.055, 0.058, 0.062), 0.90, 0.48),
        principled("SightRubber", (0.035, 0.036, 0.038), 0.0, 0.74),
        principled("CoatedGlass", (0.22, 0.32, 0.40), 0.0, 0.06, transmission=0.86, alpha=0.38, ior=1.52, coat=0.4, coat_rough=0.04),
        principled("SightSteel", (0.28, 0.30, 0.32), 0.95, 0.34),
        principled("ElectricBlueEmit", (0.04, 0.14, 0.26), 0.1, 0.28, emission=(0.18, 0.62, 1.0), emission_strength=2.4),
        principled("ReticleLens", (0.06, 0.12, 0.18), 0.0, 0.04, transmission=0.38, alpha=0.62, ior=1.5, coat=0.45, coat_rough=0.04, image=reticle, reticle_emit=True, emission_strength=4.6),
    )
    build_sight(mats, lod)
    build_laser(mats, lod)
    return tri_count()


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(SCRATCH, exist_ok=True)
    os.makedirs(QA_DIR, exist_ok=True)

    ultra_tris = build(False)
    ultra_path = os.path.join(OUT_DIR, "vk9-blue-sight.glb")
    export_glb(ultra_path)
    setup_closeup()
    bpy.ops.render.render(write_still=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCRATCH, "vk9-blue-sight.blend"))

    lod_tris = build(True)
    lod_path = os.path.join(OUT_DIR, "vk9-blue-sight-lod.glb")
    export_glb(lod_path)

    report = {
        "ultra": {"path": ultra_path, "tris": ultra_tris, "bytes": os.path.getsize(ultra_path)},
        "lod": {"path": lod_path, "tris": lod_tris, "bytes": os.path.getsize(lod_path)},
        "closeup": os.path.join(QA_DIR, "blender-sight-laser-closeup.png"),
    }
    with open(os.path.join(SCRATCH, "build-report.json"), "w", encoding="utf8") as f:
        json.dump(report, f, indent=2)
    print("AEGIS_SIGHT_REPORT", json.dumps(report))
    if not (15000 <= ultra_tris <= 20000):
        print(f"WARNING ultra tris {ultra_tris} outside 15-20k", file=sys.stderr)
    if lod_tris >= ultra_tris:
        raise SystemExit("LOD tris must be below Ultra")


if __name__ == "__main__":
    main()
