#!/usr/bin/env python3
"""Re-render wildlife turntables and impostors from the head side."""
from __future__ import annotations

import math
import subprocess
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
GLB = ROOT / "public" / "assets" / "wildlife"
TEX = GLB / "tex"
IMP = GLB / "impostor"
QA = ROOT / "docs" / "qa" / "wildlife" / "turntable"
TMP = ROOT / "artifacts" / "tmp" / "wildlife-albedo"
KTX = "/home/andrewv/.cache/d20-treegen/ktx-4.4.2/bin/ktx"

SPECIES = [
    "strand-crab", "sailwing", "reef-darter", "shellback", "tide-stalker", "brine-lantern",
    "wire-rat", "slate-dove", "alley-hound", "duct-roach", "stilt-fox", "lamp-moth",
    "moss-tapir", "thornback", "plume-glider", "pond-leaper", "jade-mantis", "vine-serpent", "fernstrider",
    "ridge-ram", "hollow-bat", "blind-newt", "shard-crawler", "pale-weaver", "drift-lantern",
    "ember-skink", "ash-vulture", "magma-beetle", "basalt-ox", "cinder-wyrm", "soot-hopper",
]


def clear() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def albedo_png(sid: str) -> Path:
    TMP.mkdir(parents=True, exist_ok=True)
    out = TMP / f"{sid}-albedo.png"
    if not out.exists():
        subprocess.check_call([KTX, "extract", "--transcode", "rgba8", str(TEX / f"{sid}-albedo.ktx2"), str(out)])
    return out


def setup():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    if scene.world is None:
        scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.42, 0.46, 0.4, 1)
    bg.inputs[1].default_value = 0.9
    key = bpy.data.lights.new("key", "SUN")
    key.energy = 3.2
    ko = bpy.data.objects.new("key", key)
    bpy.context.collection.objects.link(ko)
    ko.rotation_euler = (math.radians(48), math.radians(20), math.radians(25))
    fill = bpy.data.lights.new("fill", "SUN")
    fill.energy = 1.1
    fo = bpy.data.objects.new("fill", fill)
    bpy.context.collection.objects.link(fo)
    fo.rotation_euler = (math.radians(25), math.radians(-35), math.radians(-15))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    return cam


def frame(cam, obj, yaw: float) -> None:
    deps = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    coords = [ev.matrix_world @ v.co for v in ev.data.vertices]
    xs = [c.x for c in coords]
    ys = [c.y for c in coords]
    zs = [c.z for c in coords]
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5
    cz = (min(zs) + max(zs)) * 0.5
    span = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs), 0.3)
    dist = span * 1.7
    cam.location = (cx + math.sin(yaw) * dist, cy + math.cos(yaw) * dist, cz + span * 0.28)
    direction = Vector((cx, cy, cz)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def paint(mesh, png: Path) -> None:
    mat = bpy.data.materials.new(mesh.name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(png))
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.55
    mesh.data.materials.clear()
    mesh.data.materials.append(mat)


def main() -> None:
    QA.mkdir(parents=True, exist_ok=True)
    IMP.mkdir(parents=True, exist_ok=True)
    for sid in SPECIES:
        clear()
        cam = setup()
        bpy.ops.import_scene.gltf(filepath=str(GLB / f"{sid}-lod0.glb"))
        mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH" and o.name.startswith(sid))
        arm = next((o for o in bpy.context.scene.objects if o.type == "ARMATURE"), None)
        if arm and arm.animation_data:
            arm.animation_data.action = None
            for track in arm.animation_data.nla_tracks:
                track.mute = True
        if arm:
            bpy.context.view_layer.objects.active = arm
            bpy.ops.object.mode_set(mode="POSE")
            bpy.ops.pose.select_all(action="SELECT")
            bpy.ops.pose.transforms_clear()
            bpy.ops.object.mode_set(mode="OBJECT")
        paint(mesh, albedo_png(sid))
        for i, yaw in enumerate((0.35, 1.15, 1.95, 2.75)):
            frame(cam, mesh, yaw)
            bpy.context.scene.render.filepath = str(QA / f"{sid}-{i}.png")
            bpy.ops.render.render(write_still=True)
        bpy.context.scene.render.film_transparent = True
        frame(cam, mesh, 0.7)
        bpy.context.scene.render.filepath = str(IMP / f"{sid}.png")
        bpy.ops.render.render(write_still=True)
        print("TURN", sid, flush=True)
    print("DONE", len(SPECIES), flush=True)


if __name__ == "__main__":
    main()
