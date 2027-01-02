"""Anatomical wildlife sculpts for Isle of Aegis.

Skin cages give each species a readable silhouette: chest, haunch, neck, joints
and feet. Voxel remesh fuses the cage, then horns, eyes, claws, fins and wing
membranes are joined so those stay sharp. Blender Z-up, head toward +Y, feet on Z=0.
"""
from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Vector


def _link(obj):
    bpy.context.collection.objects.link(obj)
    return obj


def _mesh(name, bm):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return _link(bpy.data.objects.new(name, mesh))


def uv_sphere(name, loc, scale, seg=14, rings=8):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    obj = _mesh(name, bm)
    obj.location = loc
    obj.scale = scale
    return obj


def cone(name, loc, scale, rot=(0, 0, 0), verts=10):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=1.0, radius2=0.04, depth=2.0)
    obj = _mesh(name, bm)
    obj.location = loc
    obj.scale = scale
    obj.rotation_euler = rot
    return obj


def apply_trs(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def join(objs, name):
    objs = [o for o in objs if o is not None]
    for o in objs:
        apply_trs(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    bpy.ops.object.shade_smooth()
    return obj


class Cage:
    """Edge skeleton skinned, subdivided, then voxel-remeshed into one body."""

    def __init__(self):
        self.verts: list[tuple[float, float, float]] = []
        self.edges: list[tuple[int, int]] = []
        self.radii: list[tuple[float, float]] = []

    def add(self, co, rx, ry=None):
        self.verts.append(tuple(co))
        r = max(0.006, float(rx))
        self.radii.append((r, max(0.006, float(ry if ry is not None else rx))))
        return len(self.verts) - 1

    def link(self, a, b):
        self.edges.append((a, b))

    def chain(self, points):
        ids = [self.add(co, rx, ry) for co, rx, ry in points]
        for a, b in zip(ids, ids[1:]):
            self.link(a, b)
        return ids

    def build(self, name, voxel):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, self.edges, [])
        obj = _link(bpy.data.objects.new(name, mesh))
        skin = obj.modifiers.new("Skin", "SKIN")
        skin.use_smooth_shade = True
        sub = obj.modifiers.new("Sub", "SUBSURF")
        sub.levels = 1
        sub.render_levels = 1
        skin_data = mesh.skin_vertices[0].data
        for i, (rx, ry) in enumerate(self.radii):
            skin_data[i].radius = (rx, ry)
        skin_data[0].use_root = True
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier="Skin")
        bpy.ops.object.modifier_apply(modifier="Sub")
        rem = obj.modifiers.new("Remesh", "REMESH")
        rem.mode = "VOXEL"
        rem.voxel_size = max(0.006, voxel)
        rem.use_smooth_shade = True
        bpy.ops.object.modifier_apply(modifier="Remesh")
        smooth = obj.modifiers.new("Smooth", "SMOOTH")
        smooth.factor = 0.55
        smooth.iterations = 6
        bpy.ops.object.modifier_apply(modifier="Smooth")
        bpy.ops.object.shade_smooth()
        return obj


def scaled(data):
    """Species body fields are design metres; height/length/radius already include the variant scale."""
    body = dict(data.get("body") or {})
    design = float(body.get("len") or data["length"] or 1)
    k = data["length"] / max(0.05, design)
    for key, value in list(body.items()):
        if isinstance(value, (int, float)):
            body[key] = float(value) * k
    return body, k


def finish(body, extras, name, target=16000):
    parts = [body] + [e for e in extras if e is not None]
    if len(parts) == 1:
        obj = body
        obj.name = name
    else:
        obj = join(parts, name)
    tris = len(obj.data.polygons) * 2
    if tris > target * 1.08:
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new("cap", "DECIMATE")
        mod.ratio = max(0.18, target / max(1, tris))
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def eyes(extras, head, h, spread=0.42, up=0.16, fwd=0.28):
    r = max(0.007, h * 0.11)
    for s in (-1, 1):
        extras.append(uv_sphere("eye", (head[0] + s * h * spread, head[1] + h * fwd, head[2] + h * up), (r, r * 0.8, r), 10, 6))
        extras.append(uv_sphere("glint", (head[0] + s * h * spread, head[1] + h * fwd + r * 0.4, head[2] + h * up + r * 0.25), (r * 0.28, r * 0.18, r * 0.28), 6, 4))


def sheet(name, origin, axis_u, axis_v, nu, nv, thick=0.004):
    """Thin double-sided sheet. axis_u and axis_v are tip vectors from origin."""
    bm = bmesh.new()
    grid = []
    ou, ov = Vector(axis_u), Vector(axis_v)
    base = Vector(origin)
    normal = ou.cross(ov)
    if normal.length < 1e-6:
        normal = Vector((0, 0, 1))
    normal.normalize()
    for j in range(nv + 1):
        row = []
        v = j / nv
        for i in range(nu + 1):
            u = i / nu
            # Pinch the trailing edge so wings and fins taper.
            taper = 0.35 + 0.65 * math.sin(u * math.pi) if nu > 1 else 1
            p = base + ou * u + ov * (v * taper)
            row.append(bm.verts.new(p + normal * thick))
        grid.append(row)
    bm.verts.ensure_lookup_table()
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    obj = _mesh(name, bm)
    return obj


def quadruped(data, feat):
    H, L, R = data["height"], data["length"], data["radius"]
    body, _k = scaled(data)
    form = data.get("form") or {}
    low = bool(form.get("low"))
    girth = float(body.get("girth", R))
    leg = float(body.get("leg", H * 0.42))
    neck_l = float(body.get("neck", H * 0.22))
    head_s = float(body.get("head", H * 0.16))
    snout = float(body.get("snout", head_s * 0.7)) * feat.get("snout", 1.0)
    tail_l = float(body.get("tail", L * 0.2))
    ear = float(body.get("ear", 0.08))
    horn = float(body.get("horn", 0.0))
    bulk = feat.get("bulk", 1.0)
    z = leg + girth * (0.42 if low else 0.55)
    cage = Cage()
    tail = cage.add((0, -L * 0.48 - tail_l * 0.15, z - girth * 0.04), girth * 0.06 * bulk)
    rump = cage.add((0, -L * 0.34, z), girth * 0.62 * bulk, girth * 0.52 * bulk)
    loin = cage.add((0, -L * 0.14, z - girth * 0.02), girth * 0.66 * bulk, girth * 0.50 * bulk)
    belly = cage.add((0, L * 0.04, z - girth * 0.06), girth * 0.62 * bulk, girth * 0.48 * bulk)
    chest = cage.add((0, L * 0.22, z + girth * 0.04), girth * 0.58 * bulk, girth * 0.54 * bulk)
    withers = cage.add((0, L * 0.16, z + girth * 0.38), girth * 0.22 * bulk, girth * 0.12)
    cage.link(tail, rump)
    cage.link(rump, loin)
    cage.link(loin, belly)
    cage.link(belly, chest)
    cage.link(chest, withers)
    neck = cage.add((0, L * 0.22 + neck_l * 0.55, z + girth * 0.18 + neck_l * 0.35), head_s * 0.42, head_s * 0.46)
    skull = cage.add((0, L * 0.28 + neck_l * 0.95, z + girth * 0.16 + neck_l * (0.2 if low else 0.55)), head_s * 0.46, head_s * 0.42)
    cage.link(chest, neck)
    cage.link(neck, skull)
    drop = head_s * (0.38 if data["id"] == "moss-tapir" else 0.12)
    sn = cage.add((0, L * 0.28 + neck_l * 0.95 + head_s * 0.35 + snout, z + girth * 0.1 + neck_l * 0.35 - drop), head_s * 0.22, head_s * 0.18)
    nose = cage.add((0, L * 0.34 + neck_l + head_s * 0.4 + snout * 1.15, z + girth * 0.06 + neck_l * 0.28 - drop), head_s * 0.12, head_s * 0.1)
    cage.link(skull, sn)
    cage.link(sn, nose)
    if data["id"] == "moss-tapir":
        moss = cage.add((0, -L * 0.02, z + girth * 0.55), girth * 0.28, girth * 0.08)
        cage.link(loin, moss)
    if form.get("shell"):
        dome = cage.add((0, -L * 0.04, z + girth * 0.55), girth * 0.7, girth * 0.28)
        cage.link(loin, dome)
    ear_kind = feat.get("ears", "point")
    head_co = cage.verts[skull]
    if ear > 0.01:
        for s in (-1, 1):
            if ear_kind == "long":
                tip = (s * head_s * 0.28, head_co[1] - head_s * 0.05, head_co[2] + ear)
                rad = (ear * 0.08, ear * 0.03)
            elif ear_kind == "round":
                tip = (s * head_s * 0.42, head_co[1] - head_s * 0.02, head_co[2] + ear * 0.7)
                rad = (ear * 0.16, ear * 0.06)
            else:
                tip = (s * head_s * 0.36, head_co[1] - head_s * 0.08, head_co[2] + ear * 0.85)
                rad = (ear * 0.1, ear * 0.035)
            e = cage.add(tip, rad[0], rad[1])
            cage.link(skull, e)
    thick = girth * (0.24 if low else 0.20)
    for x, y, front in ((-girth * 0.48, L * 0.18, True), (girth * 0.48, L * 0.18, True), (-girth * 0.50, -L * 0.26, False), (girth * 0.50, -L * 0.26, False)):
        hip = cage.add((x, y, z - girth * 0.18), thick, thick)
        knee = cage.add((x, y, leg * 0.52), thick * 0.72, thick * 0.72)
        ankle = cage.add((x, y + (0.02 if front else -0.01) * L, leg * 0.18), thick * 0.52, thick * 0.52)
        foot = cage.add((x, y + (0.06 if front else 0.01) * L, max(0.02, thick * 0.32)), thick * 0.48, thick * 0.7)
        cage.link(chest if front else rump, hip)
        cage.link(hip, knee)
        cage.link(knee, ankle)
        cage.link(ankle, foot)
    if tail_l > 0.04:
        tip = cage.add((0, -L * 0.48 - tail_l, z - tail_l * 0.15), girth * (0.08 if feat.get("brush") else 0.035))
        cage.link(tail, tip)
    mesh = cage.build(data["id"], max(0.008, H * 0.012))
    extras = []
    head = Vector(cage.verts[skull])
    eyes(extras, head, head_s)
    if data["id"] == "ridge-ram" and horn > 0.04:
        for s in (-1, 1):
            base = head + Vector((s * head_s * 0.34, -head_s * 0.02, head_s * 0.38))
            for i in range(1, 10):
                t = i / 9
                ang = t * math.radians(270)
                nxt = base + Vector((s * math.sin(ang) * horn * 0.34, -math.cos(ang) * horn * 0.12 - t * horn * 0.08, math.sin(min(ang, math.pi)) * horn * 0.42))
                extras.append(uv_sphere("horn", nxt, (horn * 0.055 * (1 - t * 0.55),) * 3, 8, 5))
    elif horn > 0.04:
        for s in (-1, 1):
            extras.append(cone("horn", head + Vector((s * (head_s * 0.4 + horn * 0.28), horn * 0.05, head_s * 0.42)), (horn * 0.08, horn * 0.08, horn * 0.42), rot=(math.radians(-25), 0, s * 0.7)))
    if form.get("tusks"):
        for s in (-1, 1):
            extras.append(cone("tusk", head + Vector((s * head_s * 0.42, head_s * 0.85, -head_s * 0.05)), (head_s * 0.07, head_s * 0.07, head_s * 0.28), rot=(math.radians(-40), 0, s * 0.3)))
    if form.get("gills"):
        for s in (-1, 1):
            for i in range(3):
                extras.append(cone("gill", head + Vector((s * head_s * 0.55, -head_s * 0.25, head_s * (0.2 - i * 0.12))), (head_s * 0.05, head_s * 0.04, head_s * 0.28), rot=(math.radians(70), 0, s * 0.8)))
    spike = float(body.get("spike", 0))
    if spike > 0.1:
        for i in range(8):
            t = i / 7
            extras.append(cone("spike", (0, L * 0.18 - t * L * 0.55, z + girth * 0.42), (spike * 0.07, spike * 0.07, spike * 0.22)))
    return finish(mesh, extras, data["id"], 18000)


def hopper(data, feat):
    H, L, R = data["height"], data["length"], data["radius"]
    body, _k = scaled(data)
    girth = float(body.get("girth", R))
    frog = data["id"] == "pond-leaper"
    cage = Cage()
    z = girth * (0.7 if frog else 0.95)
    rump = cage.add((0, -L * 0.16, z), girth * (0.7 if frog else 0.42), girth * 0.38)
    chest = cage.add((0, L * 0.12, z + girth * 0.06), girth * 0.4, girth * 0.34)
    cage.link(rump, chest)
    head = cage.add((0, L * 0.34, z + girth * (0.18 if frog else 0.42)), girth * 0.32, girth * 0.28)
    cage.link(chest, head)
    extras = []
    if frog:
        for s in (-1, 1):
            eye = cage.add((s * girth * 0.22, L * 0.32, z + girth * 0.28), girth * 0.16)
            cage.link(head, eye)
            hip = cage.add((s * girth * 0.4, -L * 0.04, z * 0.7), girth * 0.16)
            knee = cage.add((s * girth * 0.85, -L * 0.28, z * 0.38), girth * 0.1)
            foot = cage.add((s * girth * 0.55, L * 0.06, girth * 0.06), girth * 0.08, girth * 0.14)
            cage.link(rump, hip)
            cage.link(hip, knee)
            cage.link(knee, foot)
            arm = cage.add((s * girth * 0.28, L * 0.28, girth * 0.08), girth * 0.05)
            cage.link(chest, arm)
        mesh = cage.build(data["id"], max(0.006, H * 0.02))
        eyes(extras, Vector(cage.verts[head]), girth * 0.55, spread=0.7, up=0.15, fwd=0.2)
    else:
        ear = float(body.get("ear", 0.16))
        for s in (-1, 1):
            tip = cage.add((s * girth * 0.16, L * 0.3, z + girth * 0.42 + ear), ear * 0.07, ear * 0.025)
            cage.link(head, tip)
            hip = cage.add((s * girth * 0.28, -L * 0.08, z * 0.62), girth * 0.12)
            knee = cage.add((s * girth * 0.4, -L * 0.26, z * 0.32), girth * 0.08)
            foot = cage.add((s * girth * 0.28, -L * 0.02, girth * 0.05), girth * 0.06, girth * 0.12)
            cage.link(rump, hip)
            cage.link(hip, knee)
            cage.link(knee, foot)
            paw = cage.add((s * girth * 0.18, L * 0.26, girth * 0.05), girth * 0.045)
            cage.link(chest, paw)
        tail = float(body.get("tail", L * 0.4))
        tip = cage.add((0, -L * 0.28 - tail, z - tail * 0.2), girth * 0.04)
        cage.link(rump, tip)
        mesh = cage.build(data["id"], max(0.006, H * 0.018))
        eyes(extras, Vector(cage.verts[head]), girth * 0.7)
    return finish(mesh, extras, data["id"], 14000)


def strider(data, feat):
    H, L, R = data["height"], data["length"], data["radius"]
    body, _k = scaled(data)
    form = data.get("form") or {}
    girth = float(body.get("girth", R))
    leg = float(body.get("leg", H * 0.5))
    cage = Cage()
    z = leg + girth * 0.42
    rump = cage.add((0, -L * 0.22, z), girth * 0.48, girth * 0.42)
    chest = cage.add((0, L * 0.16, z + girth * 0.04), girth * 0.46, girth * 0.44)
    cage.link(rump, chest)
    neck_l = float(body.get("neck", H * 0.3))
    neck = cage.add((0, L * 0.12, z + neck_l * 0.45), girth * 0.1, girth * 0.1)
    head = cage.add((0, L * 0.16, z + neck_l * 0.95), girth * 0.14, girth * 0.12)
    cage.link(chest, neck)
    cage.link(neck, head)
    for s in (-1, 1):
        hip = cage.add((s * girth * 0.22, 0.0, z - girth * 0.08), girth * 0.12)
        knee = cage.add((s * girth * 0.22, 0.02, leg * 0.52), girth * 0.08)
        foot = cage.add((s * girth * 0.22, 0.08, 0.02), girth * 0.07, girth * 0.11)
        cage.link(chest, hip)
        cage.link(hip, knee)
        cage.link(knee, foot)
    tail = float(body.get("tail", L * 0.22))
    tip = cage.add((0, -L * 0.28 - tail, z - tail * 0.08), girth * 0.04)
    cage.link(rump, tip)
    mesh = cage.build(data["id"], max(0.007, H * 0.012))
    extras = []
    eyes(extras, Vector(cage.verts[head]), girth * 0.32)
    beak = float(form.get("beak", body.get("snout", 0.16)))
    hc = Vector(cage.verts[head])
    extras.append(cone("beak", hc + Vector((0, girth * 0.18 + beak * 0.35, -girth * 0.02)), (girth * 0.06, girth * 0.05, beak * 0.45), rot=(math.radians(90), 0, 0)))
    if form.get("fan") or float(body.get("horn", 0)) > 0.04:
        extras.append(cone("crest", hc + Vector((0, -girth * 0.02, girth * 0.28)), (girth * 0.05, girth * 0.16, girth * 0.24), rot=(math.radians(-15), 0, 0)))
    return finish(mesh, extras, data["id"], 14000)


def crawler(data, feat):
    H, L, R = data["height"], data["length"], data["radius"]
    body, _k = scaled(data)
    form = data.get("form") or {}
    girth = float(body.get("girth", R))
    wide = float(form.get("wide", 1.0))
    cage = Cage()
    z = max(H * 0.38, girth * 0.5)
    abdomen = cage.add((0, -L * 0.22, z * 0.9), girth * 0.42 * wide, girth * 0.22)
    thorax = cage.add((0, L * 0.02, z), girth * 0.5 * wide, girth * 0.26)
    cage.link(abdomen, thorax)
    head = cage.add((0, L * 0.32, z * 0.95), girth * 0.2, girth * 0.16)
    cage.link(thorax, head)
    crab = bool(form.get("claws") or data["id"] == "strand-crab")
    if crab:
        for s in (-1, 1):
            arm = cage.add((s * girth * 0.7, L * 0.22, z), girth * 0.08)
            claw = cage.add((s * girth * 0.95, L * 0.38, z * 0.92), girth * 0.18, girth * 0.12)
            cage.link(thorax, arm)
            cage.link(arm, claw)
            stalk = cage.add((s * girth * 0.16, L * 0.34, z + girth * 0.42), girth * 0.03)
            cage.link(head, stalk)
    pairs = max(3, int(form.get("legs", 3)))
    for i in range(pairs):
        y = L * 0.18 - i * (L * 0.42 / max(1, pairs - 1))
        for s in (-1, 1):
            knee = cage.add((s * girth * 0.72 * wide, y, z * 0.55), girth * 0.07)
            foot = cage.add((s * girth * 1.05 * wide, y, 0.02), girth * 0.04)
            cage.link(thorax, knee)
            cage.link(knee, foot)
    if form.get("scythes"):
        for s in (-1, 1):
            elbow = cage.add((s * girth * 0.35, L * 0.28, z + girth * 0.45), girth * 0.04)
            tip = cage.add((s * girth * 0.2, L * 0.55, z + girth * 0.15), girth * 0.025)
            cage.link(thorax, elbow)
            cage.link(elbow, tip)
    if form.get("antennae"):
        for s in (-1, 1):
            tip = cage.add((s * girth * 0.28, L * 0.55, z + girth * 0.35), girth * 0.012)
            cage.link(head, tip)
    mesh = cage.build(data["id"], max(0.005, H * 0.02))
    extras = []
    hc = Vector(cage.verts[head])
    if crab:
        for s in (-1, 1):
            extras.append(uv_sphere("eye", hc + Vector((s * girth * 0.16, girth * 0.04, girth * 0.48)), (girth * 0.055,) * 3, 8, 5))
            extras.append(cone("pincer", (s * girth * 0.95, L * 0.48, z * 0.9), (girth * 0.05, girth * 0.045, girth * 0.12), rot=(math.radians(78), 0, s * 0.35)))
    else:
        eyes(extras, hc, girth * 0.36)
    if form.get("scythes"):
        for s in (-1, 1):
            extras.append(cone("blade", (s * girth * 0.22, L * 0.62, z + girth * 0.05), (girth * 0.04, girth * 0.025, girth * 0.26), rot=(math.radians(70), 0, 0)))
    horn = float(body.get("horn", 0))
    if horn > 0.08:
        extras.append(cone("horn", hc + Vector((0, girth * 0.12, girth * 0.28)), (horn * 0.09, horn * 0.09, horn * 0.4), rot=(math.radians(50), 0, 0)))
    if form.get("crystals"):
        for x, y in ((-0.16, -0.08), (0.14, 0.04), (0.0, -0.2), (0.1, -0.26)):
            extras.append(cone("crystal", (x * L, y * L, z + girth * 0.36), (girth * 0.06, girth * 0.06, girth * 0.24)))
    if form.get("shell"):
        extras.append(uv_sphere("shell", (0, -L * 0.02, z + girth * 0.16), (girth * 0.55 * wide, L * 0.28, girth * 0.16), 12, 7))
    return finish(mesh, extras, data["id"], 16000)


def flyer(data, feat):
    H, L, R = max(data["height"], 0.18), data["length"], data["radius"]
    body, _k = scaled(data)
    form = data.get("form") or {}
    girth = float(body.get("girth", R))
    wing = float(body.get("wing", L * 1.2))
    bat = bool(form.get("bat"))
    moth = bool(form.get("moth"))
    cage = Cage()
    z = H * 0.48
    tail = cage.add((0, -L * 0.28, z - girth * 0.04), girth * 0.08)
    belly = cage.add((0, -L * 0.04, z), girth * 0.55, girth * 0.42)
    chest = cage.add((0, L * 0.16, z + girth * 0.04), girth * 0.5, girth * 0.4)
    cage.link(tail, belly)
    cage.link(belly, chest)
    head = cage.add((0, L * 0.36, z + girth * 0.16), girth * 0.18, girth * 0.16)
    cage.link(chest, head)
    if bat:
        ear = float(body.get("ear", 0.1))
        for s in (-1, 1):
            tip = cage.add((s * girth * 0.16, L * 0.32, z + girth * 0.16 + ear), ear * 0.08, ear * 0.025)
            cage.link(head, tip)
    if moth:
        for s in (-1, 1):
            tip = cage.add((s * girth * 0.28, L * 0.5, z + girth * 0.4), girth * 0.012)
            cage.link(head, tip)
    mesh = cage.build(data["id"], max(0.005, H * 0.02))
    extras = []
    hc = Vector(cage.verts[head])
    eyes(extras, hc, girth * 0.4)
    if not bat and not moth:
        beak = float(form.get("beak", body.get("snout", 0.08)))
        extras.append(cone("beak", hc + Vector((0, girth * 0.22 + beak * 0.3, -girth * 0.02)), (girth * 0.06, girth * 0.05, beak * 0.45), rot=(math.radians(90), 0, 0)))
    chord = L * (0.7 if moth else 0.48)
    for s in (-1, 1):
        extras.append(sheet("wing", (s * girth * 0.2, L * 0.04, z), (s * wing, -chord * 0.15, -girth * 0.04), (0, -chord, 0), 6, 3, thick=girth * 0.012))
        if not bat and not moth:
            for k in range(4):
                extras.append(cone("feather", (s * wing * (0.78 + k * 0.05), -chord * 0.55, z - girth * 0.02), (girth * 0.02, girth * 0.01, wing * 0.08), rot=(math.radians(100), 0, s * 0.12)))
    if form.get("fan"):
        extras.append(sheet("fan", (0, -L * 0.28, z), (0, -L * 0.28, 0), (girth * 0.35, 0, 0), 2, 2, thick=0.004))
    tail_l = float(body.get("tail", L * 0.22))
    extras.append(sheet("tail", (0, -L * 0.26, z), (0, -tail_l, -girth * 0.04), (girth * 0.16, 0, 0), 2, 2, thick=0.003))
    return finish(mesh, extras, data["id"], 14000)


def fish(data, feat):
    L, R, H = data["length"], data["radius"], data["height"]
    cage = Cage()
    z = H * 0.5
    tail = cage.add((0, -L * 0.42, z), R * 0.08, H * 0.08)
    body = cage.add((0, -L * 0.08, z), R * 0.28, H * 0.28)
    head = cage.add((0, L * 0.28, z), R * 0.22, H * 0.2)
    snout = cage.add((0, L * 0.42, z - H * 0.02), R * 0.1, H * 0.08)
    cage.link(tail, body)
    cage.link(body, head)
    cage.link(head, snout)
    mesh = cage.build(data["id"], max(0.004, H * 0.025))
    extras = []
    eyes(extras, Vector(cage.verts[head]), R * 0.55, spread=0.55, up=0.1, fwd=0.12)
    extras.append(sheet("dorsal", (0, -L * 0.02, z + H * 0.22), (0, -L * 0.22, H * 0.02), (0, 0, H * 0.22), 3, 2, thick=R * 0.02))
    extras.append(sheet("caudal", (0, -L * 0.42, z), (0, -L * 0.16, 0), (0, 0, H * 0.28), 2, 3, thick=R * 0.015))
    for s in (-1, 1):
        extras.append(sheet("pectoral", (s * R * 0.2, L * 0.08, z - H * 0.04), (s * R * 0.35, -L * 0.04, -H * 0.02), (0, -L * 0.12, 0), 2, 2, thick=R * 0.012))
    return finish(mesh, extras, data["id"], 10000)


def serpent(data, feat):
    L, R, H = data["length"], data["radius"], data["height"]
    body, _k = scaled(data)
    form = data.get("form") or {}
    cage = Cage()
    n = 16
    ids = []
    for i in range(n):
        t = i / (n - 1)
        y = (0.46 - t) * L * 0.9
        wave = math.sin(t * math.pi * 2.4) * R * 1.8
        r = R * (0.55 + 0.2 * math.sin(min(1.0, t * 1.3) * math.pi)) * (1 - t * 0.35)
        ids.append(cage.add((wave, y, H * 0.38), max(0.012, r), max(0.01, r * 0.75)))
        if i:
            cage.link(ids[i - 1], ids[i])
    head = cage.add((0, L * 0.5, H * 0.46), R * 0.42, R * 0.28)
    cage.link(ids[0], head)
    snout = cage.add((0, L * 0.58, H * 0.42), R * 0.18, R * 0.12)
    cage.link(head, snout)
    if form.get("hood"):
        hood = cage.add((0, L * 0.42, H * 0.5), R * 0.7, R * 0.16)
        cage.link(head, hood)
    mesh = cage.build(data["id"], max(0.006, R * 0.08))
    extras = []
    eyes(extras, Vector(cage.verts[head]), R * 0.7)
    horn = float(body.get("horn", 0))
    if horn > 0.05:
        hc = Vector(cage.verts[head])
        for s in (-1, 1):
            extras.append(cone("horn", hc + Vector((s * R * 0.28, -R * 0.05, R * 0.4)), (R * 0.08, R * 0.08, horn * 0.38)))
    return finish(mesh, extras, data["id"], 14000)


def jelly(data, feat):
    H, R = data["height"], data["radius"]
    body, _k = scaled(data)
    cage = Cage()
    bell = cage.add((0, 0, H * 0.62), R * 0.72, R * 0.72)
    rim = cage.add((0, 0, H * 0.46), R * 0.62, R * 0.62)
    cage.link(bell, rim)
    mesh = cage.build(data["id"], max(0.006, R * 0.06))
    tail = min(float(body.get("tail", H * 0.8)), H * 1.35)
    extras = []
    for i in range(8):
        a = i / 8 * math.tau
        x, y = math.cos(a) * R * 0.34, math.sin(a) * R * 0.34
        extras.append(uv_sphere("tent", (x, y, H * 0.42 - tail * 0.5), (R * 0.025, R * 0.025, tail * 0.5), 8, 6))
    return finish(mesh, extras, data["id"], 10000)


FEATURES = {
    "moss-tapir": {"snout": 1.7, "ears": "round", "bulk": 1.15},
    "thornback": {"snout": 1.15, "ears": "round", "bulk": 1.1},
    "shellback": {"snout": 0.7, "ears": "round", "bulk": 1.05},
    "alley-hound": {"snout": 1.35, "ears": "point", "bulk": 0.88},
    "stilt-fox": {"snout": 1.25, "ears": "point", "bulk": 0.76, "brush": True},
    "wire-rat": {"snout": 1.2, "ears": "round", "bulk": 0.95},
    "ridge-ram": {"snout": 0.95, "ears": "point", "bulk": 1.0},
    "basalt-ox": {"snout": 0.9, "ears": "round", "bulk": 1.2},
    "blind-newt": {"snout": 0.9, "ears": "round", "bulk": 0.9},
    "ember-skink": {"snout": 1.05, "ears": "round", "bulk": 0.82},
    "soot-hopper": {"ears": "long"},
}


def sculpt_animal(data):
    feat = FEATURES.get(data["id"], {})
    plan = data["plan"]
    if plan == "beast":
        return quadruped(data, feat)
    if plan == "hopper":
        return hopper(data, feat)
    if plan == "strider":
        return strider(data, feat)
    if plan == "crawler":
        return crawler(data, feat)
    if plan == "flyer":
        return flyer(data, feat)
    if plan == "fish":
        return fish(data, feat)
    if plan == "serpent":
        return serpent(data, feat)
    return jelly(data, feat)
