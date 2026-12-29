"""Shared headless Blender 5.2 utilities: numpy PBR texture baking, sculpted mesh helpers,
19-bone humanoid rigging, smooth skinning weights, and biomechanical NLA animations."""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_smooth(obj):
    mesh = obj.data
    n = len(mesh.polygons)
    if n > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * n)
    mesh.update()


def add_subsurf(obj, levels=1, apply=True):
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    if apply:
        apply_modifiers(obj)


def add_bevel(obj, width=0.015, segments=2, apply=True):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32.0)
    if apply:
        apply_modifiers(obj)


def apply_modifiers(obj):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    new_mesh = bpy.data.meshes.new_from_object(eval_obj)
    old_mesh = obj.data
    obj.modifiers.clear()
    obj.data = new_mesh
    bpy.data.meshes.remove(old_mesh)
    set_smooth(obj)


def box_uv(obj, scale=1.0):
    """Deterministic cubic box-projection UVs for clean tiled PBR shading."""
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    verts = mesh.vertices
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = verts[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer[li].uv = (v.x * scale, v.y * scale)
            elif ax >= ay:
                uv_layer[li].uv = (v.y * scale, v.z * scale)
            else:
                uv_layer[li].uv = (v.x * scale, v.z * scale)


def _write_png_rgba(path, rgba_u8):
    """Minimal deterministic pure-Python RGBA PNG writer (no external deps needed inside Blender)."""
    import struct
    import zlib

    h, w, _ = rgba_u8.shape
    # Flip vertically because Blender image pixels are bottom-up while PNG is top-down.
    flipped = np.flipud(rgba_u8)
    raw = b"".join(b"\x00" + flipped[y].tobytes() for y in range(h))

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def make_image_from_rgba(name, rgba_float, is_data=False):
    """Saves RGBA numpy buffer to a temp PNG and loads+packs into Blender so glTF exports exact pixels."""
    import tempfile

    rgba_u8 = np.clip(rgba_float * 255.0 + 0.5, 0, 255).astype(np.uint8)
    tmp_dir = tempfile.mkdtemp(prefix="blender_pbr_")
    tmp_path = os.path.join(tmp_dir, f"{name}.png")
    _write_png_rgba(tmp_path, rgba_u8)
    img = bpy.data.images.load(tmp_path, check_existing=False)
    img.name = name
    img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
    img.pack()
    try:
        os.remove(tmp_path)
        os.rmdir(tmp_dir)
    except OSError:
        pass
    return img


def height_to_normal(height, strength=3.0):
    """Convert periodic 2D heightfield [0..1] to OpenGL tangent-space normal RGBA."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgba = np.ones((height.shape[0], height.shape[1], 4), dtype=np.float32)
    rgba[..., 0] = nx * inv_len * 0.5 + 0.5
    rgba[..., 1] = ny * inv_len * 0.5 + 0.5
    rgba[..., 2] = nz * inv_len * 0.5 + 0.5
    return rgba


def periodic_fbm(size, seed=7, octaves=4):
    rng = np.random.default_rng(seed)
    out = np.zeros((size, size), dtype=np.float32)
    amp = 0.5
    freq = 4
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    for _ in range(octaves):
        grid = rng.random((freq, freq)).astype(np.float32)
        fx = xx * freq
        fy = yy * freq
        ix = np.floor(fx).astype(np.int32) % freq
        iy = np.floor(fy).astype(np.int32) % freq
        tx = fx - np.floor(fx)
        ty = fy - np.floor(fy)
        tx = tx * tx * (3.0 - 2.0 * tx)
        ty = ty * ty * (3.0 - 2.0 * ty)
        ix1 = (ix + 1) % freq
        iy1 = (iy + 1) % freq
        c00 = grid[iy, ix]
        c10 = grid[iy, ix1]
        c01 = grid[iy1, ix]
        c11 = grid[iy1, ix1]
        val = (c00 * (1 - tx) + c10 * tx) * (1 - ty) + (c01 * (1 - tx) + c11 * tx) * ty
        out += val * amp
        amp *= 0.5
        freq *= 2
    out -= out.min()
    out /= max(out.max(), 1e-6)
    return out


def bake_pbr_textures(kind, size=256):
    """Generates seamless albedo-modulation array, packed normal image, and roughness scalar array.
    Returning raw numpy arrays for albedo & roughness lets make_pbr_mat bake exact per-material
    colors and glTF-native ORM maps with direct Image->BSDF links (no unsupported Mix/Math nodes)."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    fbm = periodic_fbm(size, seed=11 + sum(ord(c) for c in kind), octaves=5)

    if kind == "aerospace_panel":
        gx = np.minimum(np.abs((xx * 4.0) % 1.0), 1.0 - np.abs((xx * 4.0) % 1.0))
        gy = np.minimum(np.abs((yy * 4.0) % 1.0), 1.0 - np.abs((yy * 4.0) % 1.0))
        seam = np.clip(np.minimum(gx, gy) / 0.028, 0.0, 1.0)
        sgx = np.minimum(np.abs((xx * 8.0 + 0.5) % 1.0), 1.0 - np.abs((xx * 8.0 + 0.5) % 1.0))
        sub = np.clip(sgx / 0.018, 0.0, 1.0)
        rx = np.abs(((xx * 32.0) % 1.0) - 0.5)
        ry = np.abs(((yy * 32.0) % 1.0) - 0.5)
        near_seam = ((gx < 0.075) & (gx > 0.032)) | ((gy < 0.075) & (gy > 0.032))
        rivet = np.where(near_seam & (rx * rx + ry * ry < 0.045), 0.14, 0.0)
        brush = np.sin(xx * 240.0 + fbm * 4.0) * 0.018 + fbm * 0.08
        h = seam * 0.72 + sub * 0.18 + rivet + brush
        norm = height_to_normal(h, strength=3.6)
        panel_id = (np.floor(xx * 4.0) * 7.0 + np.floor(yy * 4.0) * 13.0) % 5.0
        tone = (0.86 + panel_id * 0.038 + (fbm - 0.5) * 0.14) * (0.64 + 0.36 * seam)
        alb = np.repeat(tone[..., None], 3, axis=-1)
        rgh = np.clip(0.85 + (1.0 - seam) * 0.45 + (fbm - 0.5) * 0.25, 0.55, 1.45)
        return (alb, make_image_from_rgba(f"{kind}_nrm", norm, is_data=True), rgh)

    if kind == "tactical_cloth":
        weave = (np.sin(xx * 220.0) * np.sin(yy * 220.0)) * 0.20 + 0.5
        rip = np.where(((xx * 24.0) % 1.0 < 0.08) | ((yy * 24.0) % 1.0 < 0.08), 0.14, 0.0)
        folds = np.sin(yy * math.pi * 6.0 + fbm * 3.2) * 0.18 + fbm * 0.42
        h = weave * 0.26 + rip + folds
        norm = height_to_normal(h, strength=1.9)
        tone = 0.84 + fbm * 0.24 - (1.0 - weave) * 0.07
        alb = np.repeat(tone[..., None], 3, axis=-1)
        rgh = np.clip(0.95 + (fbm - 0.5) * 0.18, 0.78, 1.18)
        return (alb, make_image_from_rgba(f"{kind}_nrm", norm, is_data=True), rgh)

    if kind == "palm_bark":
        rings = np.sin(yy * math.pi * 24.0 + fbm * 2.2) * 0.5 + 0.5
        cracks = np.abs(np.sin(xx * math.pi * 30.0 + fbm * 5.2))
        h = rings * 0.62 + cracks * 0.24 + fbm * 0.22
        norm = height_to_normal(h, strength=4.2)
        base = 0.72 + rings * 0.34 + fbm * 0.18
        alb = np.stack([base * 1.05, base * 0.94, base * 0.80], axis=-1)
        rgh = np.clip(0.96 + (1.0 - rings) * 0.16, 0.82, 1.15)
        return (alb, make_image_from_rgba(f"{kind}_nrm", norm, is_data=True), rgh)

    if kind == "palm_frond":
        vein = np.exp(-((xx - 0.5) ** 2) / 0.004)
        ribs = np.sin(yy * math.pi * 36.0) * 0.5 + 0.5
        h = vein * 0.55 + ribs * 0.22 + fbm * 0.18
        norm = height_to_normal(h, strength=1.8)
        alb = np.stack(
            [
                0.76 + vein * 0.36 + fbm * 0.20,
                0.92 + vein * 0.24 + fbm * 0.18,
                0.68 + fbm * 0.16,
            ],
            axis=-1,
        )
        rgh = np.clip(0.92 + fbm * 0.24, 0.72, 1.25)
        return (alb, make_image_from_rgba(f"{kind}_nrm", norm, is_data=True), rgh)

    # Default: eva_ceramic / guardian_armor micro-grain + subtle panel seams.
    gx = np.minimum(np.abs((xx * 3.0) % 1.0), 1.0 - np.abs((xx * 3.0) % 1.0))
    gy = np.minimum(np.abs((yy * 3.0) % 1.0), 1.0 - np.abs((yy * 3.0) % 1.0))
    seam = np.clip(np.minimum(gx, gy) / 0.022, 0.0, 1.0)
    h = seam * 0.62 + fbm * 0.38
    norm = height_to_normal(h, strength=2.2)
    tone = (0.88 + (fbm - 0.5) * 0.16) * (0.74 + 0.26 * seam)
    alb = np.repeat(tone[..., None], 3, axis=-1)
    rgh = np.clip(0.88 + (1.0 - seam) * 0.35 + (fbm - 0.5) * 0.20, 0.65, 1.35)
    return (alb, make_image_from_rgba(f"{kind}_nrm", norm, is_data=True), rgh)


def hex_to_srgb(hex_col):
    return (
        ((hex_col >> 16) & 255) / 255.0,
        ((hex_col >> 8) & 255) / 255.0,
        (hex_col & 255) / 255.0,
    )


def hex_to_linear(hex_col):
    r, g, b = hex_to_srgb(hex_col)

    def s2l(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (s2l(r), s2l(g), s2l(b), 1.0)


def make_pbr_mat(
    name,
    color_hex,
    roughness=0.5,
    metallic=0.0,
    emissive_hex=None,
    emissive_strength=0.0,
    tex_set=None,
    normal_strength=0.8,
    alpha=1.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    col = hex_to_linear(color_hex)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    if alpha < 0.99:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"

    if emissive_hex is not None and emissive_strength > 0:
        bsdf.inputs["Emission Color"].default_value = hex_to_linear(emissive_hex)
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    if tex_set is not None:
        alb_arr, nrm_img, rgh_arr = tex_set
        if alb_arr is not None:
            sr, sg, sb = hex_to_srgb(color_hex)
            rgba = np.ones((alb_arr.shape[0], alb_arr.shape[1], 4), dtype=np.float32)
            rgba[..., 0] = np.clip(alb_arr[..., 0] * sr, 0.0, 1.0)
            rgba[..., 1] = np.clip(alb_arr[..., 1] * sg, 0.0, 1.0)
            rgba[..., 2] = np.clip(alb_arr[..., 2] * sb, 0.0, 1.0)
            alb_img = make_image_from_rgba(f"{name}_alb", rgba, is_data=False)
            t_alb = nt.nodes.new("ShaderNodeTexImage")
            t_alb.image = alb_img
            nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])
        if rgh_arr is not None:
            # glTF 2.0 native metallicRoughnessTexture: G = Roughness, B = Metallic.
            orm = np.ones((rgh_arr.shape[0], rgh_arr.shape[1], 4), dtype=np.float32)
            orm[..., 0] = 1.0
            orm[..., 1] = np.clip(rgh_arr * roughness, 0.08, 0.98)
            orm[..., 2] = float(np.clip(metallic, 0.0, 1.0))
            orm_img = make_image_from_rgba(f"{name}_orm", orm, is_data=True)
            t_orm = nt.nodes.new("ShaderNodeTexImage")
            t_orm.image = orm_img
            sep = nt.nodes.new("ShaderNodeSeparateColor")
            nt.links.new(t_orm.outputs["Color"], sep.inputs["Color"])
            nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
            nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
        if nrm_img is not None:
            t_nrm = nt.nodes.new("ShaderNodeTexImage")
            t_nrm.image = nrm_img
            nrm_map = nt.nodes.new("ShaderNodeNormalMap")
            nrm_map.inputs["Strength"].default_value = normal_strength
            nt.links.new(t_nrm.outputs["Color"], nrm_map.inputs["Color"])
            nt.links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def create_loft_mesh(name, rings, mat, cap_ends=True, subd=0):
    """Creates a smooth closed lofted mesh from a list of rings: [(x,y,z), ...]."""
    bm = bmesh.new()
    bm_rings = []
    for ring in rings:
        bm_rings.append([bm.verts.new(Vector(p)) for p in ring])
    bm.verts.ensure_lookup_table()
    n_seg = len(bm_rings[0])
    for r in range(len(bm_rings) - 1):
        a = bm_rings[r]
        b = bm_rings[r + 1]
        for i in range(n_seg):
            j = (i + 1) % n_seg
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap_ends:
        bm.faces.new(list(reversed(bm_rings[0])))
        bm.faces.new(bm_rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    set_smooth(obj)
    if subd > 0:
        add_subsurf(obj, levels=subd, apply=True)
    box_uv(obj, scale=1.4)
    return obj


def ellipse_ring(cx, cy, cz, rx, ry, segs=16, tilt_x=0.0, flat_front=0.0, flat_back=0.0):
    """Generates a horizontal anatomical ellipse ring in Blender coords (+Y forward, +Z up)."""
    pts = []
    ct, st = math.cos(tilt_x), math.sin(tilt_x)
    for i in range(segs):
        a = (i / segs) * math.tau
        x = math.cos(a) * rx
        y = math.sin(a) * ry
        if flat_front > 0 and y > 0:
            y *= 1.0 - flat_front * (y / max(ry, 1e-4))
        if flat_back > 0 and y < 0:
            y *= 1.0 - flat_back * (-y / max(ry, 1e-4))
        yr = y * ct
        zr = y * st
        pts.append((cx + x, cy + yr, cz + zr))
    return pts


def create_box(name, size, loc, mat, rot=(0, 0, 0), bevel=0.012):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((size[0], size[1], size[2], 1.0)))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2, apply=True)
    else:
        set_smooth(obj)
    box_uv(obj, scale=1.5)
    return obj


def create_cyl(name, r1, r2, height, loc, mat, rot=(0, 0, 0), segs=16, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r1,
        radius2=r2,
        depth=height,
    )
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2, apply=True)
    else:
        set_smooth(obj)
    box_uv(obj, scale=1.6)
    return obj


def create_sphere(name, radius, loc, mat, scale=(1, 1, 1), segs=24, rings=16):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.data.materials.append(mat)
    set_smooth(obj)
    box_uv(obj, scale=1.8)
    return obj


def join_objects(objs, name):
    """Joins a list of mesh objects into one single mesh preserving all material slots & UVs."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    merged = bpy.context.view_layer.objects.active
    merged.name = name
    set_smooth(merged)
    return merged


# ---------------------------------------------------------------------------
# 19-Bone Humanoid Armature (+Y Forward -> -Z in Three.js, +Z Up -> +Y in Three.js)
# ---------------------------------------------------------------------------

HUMANOID_BONES = [
    ("Hips", None, (0.0, 0.0, 0.94), (0.0, 0.0, 1.07)),
    ("Spine", "Hips", (0.0, 0.0, 1.07), (0.0, 0.0, 1.24)),
    ("Chest", "Spine", (0.0, 0.0, 1.24), (0.0, 0.0, 1.46)),
    ("Neck", "Chest", (0.0, 0.0, 1.46), (0.0, 0.0, 1.56)),
    ("Head", "Neck", (0.0, 0.0, 1.56), (0.0, 0.0, 1.80)),
    # Left arm (-X in Blender, +X on screen from front; in Three.js -X is character's left when facing -Z)
    ("Shoulder.L", "Chest", (-0.06, 0.0, 1.41), (-0.21, 0.0, 1.41)),
    ("UpperArm.L", "Shoulder.L", (-0.21, 0.0, 1.41), (-0.25, 0.0, 1.12)),
    ("ForeArm.L", "UpperArm.L", (-0.25, 0.0, 1.12), (-0.27, 0.02, 0.85)),
    ("Hand.L", "ForeArm.L", (-0.27, 0.02, 0.85), (-0.28, 0.04, 0.74)),
    # Right arm (+X)
    ("Shoulder.R", "Chest", (0.06, 0.0, 1.41), (0.21, 0.0, 1.41)),
    ("UpperArm.R", "Shoulder.R", (0.21, 0.0, 1.41), (0.25, 0.0, 1.12)),
    ("ForeArm.R", "UpperArm.R", (0.25, 0.0, 1.12), (0.27, 0.02, 0.85)),
    ("Hand.R", "ForeArm.R", (0.27, 0.02, 0.85), (0.28, 0.04, 0.74)),
    # Left leg (-X)
    ("Thigh.L", "Hips", (-0.105, 0.0, 0.92), (-0.11, 0.01, 0.49)),
    ("Shin.L", "Thigh.L", (-0.11, 0.01, 0.49), (-0.11, -0.01, 0.09)),
    ("Foot.L", "Shin.L", (-0.11, -0.01, 0.09), (-0.11, 0.14, 0.02)),
    # Right leg (+X)
    ("Thigh.R", "Hips", (0.105, 0.0, 0.92), (0.11, 0.01, 0.49)),
    ("Shin.R", "Thigh.R", (0.11, 0.01, 0.49), (0.11, -0.01, 0.09)),
    ("Foot.R", "Shin.R", (0.11, -0.01, 0.09), (0.11, 0.14, 0.02)),
]


def build_humanoid_armature(name="HumanoidRig"):
    arm_data = bpy.data.armatures.new(name)
    arm_obj = bpy.data.objects.new(name, arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    edit_bones = {}
    for bname, parent, head, tail in HUMANOID_BONES:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if parent:
            eb.parent = edit_bones[parent]
        edit_bones[bname] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def assign_rigid_or_blended_weights(arm_obj, parts_with_bone):
    """
    `parts_with_bone` is a list of `(mesh_obj, bone_name_or_fn)` where `bone_name_or_fn` is either
    a single bone name string (for hard armor/helmets/packs) OR a callable `fn(co) -> [(bone, w), ...]`.
    Joins all parts into one clean SkinnedMesh parented to `arm_obj` with smooth normalized weights!
    """
    all_bone_names = [b[0] for b in HUMANOID_BONES]
    for obj, spec in parts_with_bone:
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

        vgroups = {bn: obj.vertex_groups.new(name=bn) for bn in all_bone_names}
        for v in obj.data.vertices:
            if isinstance(spec, str):
                vgroups[spec].add([v.index], 1.0, "REPLACE")
            else:
                weights = spec(v.co)
                tot = sum(w for _, w in weights) or 1.0
                for bn, w in weights:
                    if w > 1e-4:
                        vgroups[bn].add([v.index], w / tot, "REPLACE")

    merged = join_objects([p[0] for p in parts_with_bone], f"{arm_obj.name}_Mesh")
    merged.parent = arm_obj
    mod = merged.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    return merged


def _set_world_delta(pb, rx=0.0, ry=0.0, rz=0.0, pre_ry=0.0):
    """Apply a desired rotation around character-space axes (+X pitch forward, +Y roll, +Z yaw)
    regardless of the bone's rest roll. When `pre_ry != 0`, first rotates the rest arm around +Y
    (lowering A-pose/T-pose arms to vertical hang), THEN applies (rx, ry, rz) in character space."""
    pb.rotation_mode = "QUATERNION"
    q_pose = Euler((rx, ry, rz), "XYZ").to_quaternion()
    q_drop = Euler((0.0, pre_ry, 0.0), "XYZ").to_quaternion() if abs(pre_ry) > 1e-5 else None
    q_world = (q_pose @ q_drop) if q_drop is not None else q_pose
    rest_mat = pb.bone.matrix_local.to_3x3()
    r_local = rest_mat.inverted() @ q_world.to_matrix() @ rest_mat
    pb.rotation_quaternion = r_local.to_quaternion()


def _set_pose_rot(pb, rx=0.0, ry=0.0, rz=0.0):
    _set_world_delta(pb, rx, ry, rz)


def _ground_clip_on_mesh(arm_obj, mesh_obj, act, frames, mode="min"):
    """Evaluate deformed mesh vertices across all frames of `act` and shift Hips world-Z
    so standing clips never sink below z=0.000. `mode='min'` shifts by the lowest point across
    all frames; `mode='per_frame'` locks the planted foot to z=0.000 on each frame."""
    if mesh_obj is None:
        return
    arm_obj.animation_data.action = act
    deps = bpy.context.evaluated_depsgraph_get()
    hips = arm_obj.pose.bones.get("Hips")
    if hips is None:
        return
    hips_rest_inv = hips.bone.matrix_local.to_3x3().inverted()

    z_mins = []
    for fi in range(frames + 1):
        bpy.context.scene.frame_set(fi)
        deps.update()
        eval_obj = mesh_obj.evaluated_get(deps)
        eval_mesh = eval_obj.to_mesh()
        if len(eval_mesh.vertices) > 0:
            mat_w = eval_obj.matrix_world
            min_z = min((mat_w @ v.co).z for v in eval_mesh.vertices)
        else:
            min_z = 0.0
        eval_obj.to_mesh_clear()
        z_mins.append(min_z)

    global_min = min(z_mins) if z_mins else 0.0
    for fi in range(frames + 1):
        bpy.context.scene.frame_set(fi)
        if mode == "per_frame":
            shift_z = -z_mins[fi]
        elif mode == "flight":
            # Plant a stance foot, but leave a short flight phase so a run can leave the ground.
            shift_z = -z_mins[fi] if z_mins[fi] < 0.028 else -min(0.0, z_mins[fi] - 0.028)
        else:
            shift_z = -global_min
        if abs(shift_z) > 1e-5:
            local_shift = hips_rest_inv @ Vector((0.0, 0.0, shift_z))
            hips.location = hips.location + local_shift
            hips.keyframe_insert(data_path="location", frame=fi)


def _stance_spans(heights, frames, slack):
    """Contiguous planted windows, wrapping the loop so a stance across frame 0 stays one span."""
    planted = [h <= (min(heights) + slack) for h in heights[:frames]]
    if not any(planted):
        return []
    spans = []
    i = 0
    while i < frames:
        if not planted[i]:
            i += 1
            continue
        start = i
        while i < frames and planted[i]:
            i += 1
        spans.append([start, i - 1])
    merged = []
    for span in spans:
        if merged and span[0] - merged[-1][1] <= 2:
            merged[-1][1] = span[1]
        else:
            merged.append(span)
    if len(merged) >= 2 and merged[0][0] == 0 and merged[-1][1] == frames - 1:
        first = merged.pop(0)
        last = merged.pop(-1)
        merged.append([last[0], first[1] + frames])
    return merged


def _bake_leg(arm_obj, side, frame):
    names = (f"Thigh.{side}", f"Shin.{side}", f"Foot.{side}")
    bpy.context.view_layer.update()
    visual = {name: arm_obj.pose.bones[name].matrix.copy() for name in names}
    for name in names:
        pb = arm_obj.pose.bones[name]
        for c in pb.constraints:
            c.mute = True
    bpy.context.view_layer.update()
    for name in names:
        pb = arm_obj.pose.bones[name]
        pb.matrix = visual[name]
        bpy.context.view_layer.update()
        pb.rotation_mode = "QUATERNION"
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
    for name in names:
        for c in arm_obj.pose.bones[name].constraints:
            c.mute = False


def _linearize_stance(arm_obj, act, frames, slack=0.016):
    """Keep each planted foot travelling backward at a constant speed so playback can match ground."""
    arm_obj.animation_data.action = act
    bpy.context.view_layer.update()
    samples = {"L": [], "R": []}
    for fi in range(frames + 1):
        bpy.context.scene.frame_set(fi)
        bpy.context.view_layer.update()
        for side in ("L", "R"):
            foot = arm_obj.pose.bones.get(f"Foot.{side}")
            samples[side].append((arm_obj.matrix_world @ foot.head).copy())

    targets = {}
    for side in ("L", "R"):
        empty = bpy.data.objects.new(f"Plant.{side}", None)
        bpy.context.scene.collection.objects.link(empty)
        targets[side] = empty
        shin = arm_obj.pose.bones.get(f"Shin.{side}")
        if shin is None:
            continue
        ik = shin.constraints.new("IK")
        ik.target = empty
        ik.chain_count = 2
        ik.use_tail = True
        ik.mute = True

    for side in ("L", "R"):
        pts = samples[side]
        spans = _stance_spans([p.z for p in pts], frames, slack)
        ik = next((c for c in arm_obj.pose.bones[f"Shin.{side}"].constraints if c.type == "IK"), None)
        for start, end in spans:
            if end - start < 2 or ik is None:
                continue
            p0 = pts[start]
            p1 = pts[end] if end <= frames else pts[end - frames]
            for fi in range(start, end + 1):
                u = (fi - start) / (end - start)
                src = pts[fi] if fi <= frames else pts[fi - frames]
                frame = fi if fi <= frames else fi - frames
                bpy.context.scene.frame_set(frame)
                ik.mute = True
                bpy.context.view_layer.update()
                targets[side].location = Vector((src.x, p0.y + (p1.y - p0.y) * u, src.z))
                ik.mute = False
                _bake_leg(arm_obj, side, frame)
            if start == 0 or end >= frames:
                bpy.context.scene.frame_set(0)
                bpy.context.view_layer.update()
                for bone_name in (f"Thigh.{side}", f"Shin.{side}", f"Foot.{side}"):
                    pb = arm_obj.pose.bones[bone_name]
                    pb.keyframe_insert(data_path="rotation_quaternion", frame=0)
                    pb.keyframe_insert(data_path="rotation_quaternion", frame=frames)

    for side in ("L", "R"):
        shin = arm_obj.pose.bones.get(f"Shin.{side}")
        if shin:
            for c in list(shin.constraints):
                if c.type == "IK":
                    shin.constraints.remove(c)
        empty = targets.get(side)
        if empty:
            bpy.data.objects.remove(empty, do_unlink=True)


def add_humanoid_animations(arm_obj, fps=24, mesh_obj=None, arm_drop_l=0.0, arm_drop_r=0.0):
    """Creates smooth looping biomechanical Actions (Idle, Walk, Run, Aim, Talk, Float, Work, Seat) as NLA strips."""
    bpy.context.scene.render.fps = fps
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

    def _arm_rot(pb, side, rx, ry, rz):
        # +Y right-hand rule: R arm down = +drop, L arm down = -drop
        _set_world_delta(pb, rx, ry, rz, pre_ry=(-arm_drop_l if side == "L" else arm_drop_r))

    def build_action(act_name, frames, pose_fn, ground=None):
        act = bpy.data.actions.new(name=act_name)
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        hips = arm_obj.pose.bones.get("Hips")
        hips_rest_inv = hips.bone.matrix_local.to_3x3().inverted() if hips else Matrix.Identity(3)

        for fi in range(frames + 1):
            t = (fi / frames) * math.tau
            for pb in arm_obj.pose.bones:
                pb.rotation_mode = "QUATERNION"
                pb.location = (0.0, 0.0, 0.0)
                pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
            pose_fn(arm_obj.pose.bones, t, hips_rest_inv)
            for pb in arm_obj.pose.bones:
                pb.keyframe_insert(data_path="rotation_quaternion", frame=fi)
                if pb.name == "Hips":
                    pb.keyframe_insert(data_path="location", frame=fi)

        if ground and mesh_obj is not None:
            _ground_clip_on_mesh(arm_obj, mesh_obj, act, frames, mode=ground)
        if act_name in ("Walk", "Run"):
            _linearize_stance(arm_obj, act, frames, slack=0.048 if act_name == "Walk" else 0.07)

        track = arm_obj.animation_data.nla_tracks.new()
        track.name = act_name
        strip = track.strips.new(act_name, 0, act)
        strip.name = act_name
        arm_obj.animation_data.action = None

    def set_hips_world(b, hri, dx, dy, dz):
        b["Hips"].location = hri @ Vector((dx, dy, dz))

    # 1. Idle: organic breathing, subtle weight shift, relaxed arms slightly away from hips.
    def pose_idle(b, t, hri):
        breath = math.sin(t)
        sway = math.sin(t * 0.5)
        set_hips_world(b, hri, sway * 0.008, 0.0, breath * 0.004)
        _set_world_delta(b["Hips"], 0.0, sway * 0.015, 0.0)
        _set_world_delta(b["Spine"], breath * 0.018, -sway * 0.015, 0.0)
        _set_world_delta(b["Chest"], breath * 0.024, 0.0, math.sin(t) * 0.015)
        _set_world_delta(b["Neck"], -breath * 0.01, 0.0, math.cos(t * 0.5) * 0.03)
        _set_world_delta(b["Head"], -breath * 0.015 + math.sin(t * 0.5) * 0.025, 0.0, math.cos(t * 0.5) * 0.06)
        # Right-hand rule around +Y: v=(0,0,-1) rotates to x'=-sin(ry), so R arm outward = -ry, L arm outward = +ry
        # Keep natural ~11deg clearance so hands never clip wide parkas, holsters, or thigh pouches.
        _arm_rot(b["UpperArm.L"], "L", 0.06 + breath * 0.015, 0.20, 0.0)
        _arm_rot(b["UpperArm.R"], "R", 0.06 + breath * 0.015, -0.20, 0.0)
        _set_world_delta(b["ForeArm.L"], 0.18, 0.0, 0.0)
        _set_world_delta(b["ForeArm.R"], 0.18, 0.0, 0.0)
        _set_world_delta(b["Thigh.L"], 0.02, 0.02, 0.0)
        _set_world_delta(b["Thigh.R"], -0.02, -0.02, 0.0)

    # 2. Walk: 28-frame (~1.17s, 2.4 m/s) stride. Contact at t=0 / π, knee flexes in swing.
    def pose_walk(b, t, hri):
        s = math.sin(t)
        c = math.cos(t)
        # Pelvis drops through mid-stance and rises over the vault, matching a planted walk.
        drop = max(0.0, math.cos(t - 0.42)) ** 1.15 + max(0.0, math.cos(t - 0.42 + math.pi)) ** 1.15
        bounce = 0.010 - 0.018 * drop
        set_hips_world(b, hri, s * 0.016, 0.0, bounce)
        _set_world_delta(b["Hips"], 0.025, c * 0.035, s * 0.07)
        _set_world_delta(b["Spine"], 0.04, -c * 0.03, -s * 0.06)
        _set_world_delta(b["Chest"], 0.03, -c * 0.028, -s * 0.08)
        _set_world_delta(b["Head"], -0.04, 0.0, s * 0.035)

        for side, ph in [("L", 0.0), ("R", math.pi)]:
            a = t + ph
            thigh = math.cos(a) * 0.52 + 0.02
            stance_absorb = 0.16 * max(0.0, math.cos(a - 0.38))
            swing_flex = max(0.0, -math.sin(a)) ** 1.12 * 0.92
            knee = 0.10 + stance_absorb + swing_flex
            ankle = (
                0.10 * max(0.0, math.cos(a))
                - 0.22 * max(0.0, -math.cos(a))
                + 0.16 * max(0.0, math.sin(a))
            )
            _set_world_delta(b[f"Thigh.{side}"], thigh, 0.0, 0.0)
            _set_world_delta(b[f"Shin.{side}"], -knee, 0.0, 0.0)
            _set_world_delta(b[f"Foot.{side}"], ankle, 0.0, 0.0)

            arm_sw = -math.cos(a) * 0.34
            elbow = 0.26 + max(0.0, -math.cos(a)) * 0.30
            sgn = 1.0 if side == "L" else -1.0
            _arm_rot(b[f"UpperArm.{side}"], side, arm_sw, sgn * 0.08, 0.0)
            _set_world_delta(b[f"ForeArm.{side}"], elbow, 0.0, 0.0)

    # 3. Run: 18-frame (0.75s, 5.6 m/s) athletic cycle with swing-phase knee drive and flight.
    def pose_run(b, t, hri):
        s = math.sin(t)
        c = math.cos(t)
        drop = max(0.0, math.cos(t - 0.38)) ** 1.2 + max(0.0, math.cos(t - 0.38 + math.pi)) ** 1.2
        flight = max(0.0, math.sin(t * 2.0)) ** 1.4
        bounce = 0.006 - 0.026 * drop + 0.018 * flight
        set_hips_world(b, hri, s * 0.018, 0.0, bounce)
        _set_world_delta(b["Hips"], 0.08, c * 0.05, s * 0.10)
        _set_world_delta(b["Spine"], 0.11, -c * 0.045, -s * 0.09)
        _set_world_delta(b["Chest"], 0.09, -c * 0.04, -s * 0.12)
        _set_world_delta(b["Head"], -0.14, 0.0, s * 0.045)

        for side, ph in [("L", 0.0), ("R", math.pi)]:
            a = t + ph
            thigh = math.cos(a) * 0.92 + 0.04
            stance_absorb = 0.22 * max(0.0, math.cos(a - 0.32))
            swing_flex = max(0.0, -math.sin(a)) ** 1.05 * 1.38
            knee = 0.16 + stance_absorb + swing_flex
            ankle = (
                0.08 * max(0.0, math.cos(a))
                - 0.28 * max(0.0, -math.cos(a - 0.15))
                + 0.20 * max(0.0, math.sin(a))
            )
            _set_world_delta(b[f"Thigh.{side}"], thigh, 0.0, 0.0)
            _set_world_delta(b[f"Shin.{side}"], -knee, 0.0, 0.0)
            _set_world_delta(b[f"Foot.{side}"], ankle, 0.0, 0.0)

            arm_sw = -math.cos(a) * 0.68
            elbow = 0.92 + max(0.0, -math.cos(a)) * 0.28
            sgn = 1.0 if side == "L" else -1.0
            _arm_rot(b[f"UpperArm.{side}"], side, arm_sw, sgn * 0.10, 0.0)
            _set_world_delta(b[f"ForeArm.{side}"], elbow, 0.0, 0.0)

    # 4. Aim: disciplined rifle-ready stance — arms cleanly FORWARD (+X pitch), NEVER splayed sideways!
    def pose_aim(b, t, hri):
        breath = math.sin(t)
        set_hips_world(b, hri, 0.0, 0.0, breath * 0.004)
        _set_world_delta(b["Hips"], 0.03, 0.0, -0.16)
        _set_world_delta(b["Spine"], 0.05 + breath * 0.012, 0.0, 0.12)
        _set_world_delta(b["Chest"], 0.04 + breath * 0.012, 0.0, 0.12)
        _set_world_delta(b["Neck"], -0.02, 0.0, -0.04)
        _set_world_delta(b["Head"], -0.04, 0.0, -0.08)
        _set_world_delta(b["Thigh.L"], 0.16, -0.04, 0.04)
        _set_world_delta(b["Shin.L"], -0.22, 0.0, 0.0)
        _set_world_delta(b["Foot.L"], 0.06, 0.0, 0.0)
        _set_world_delta(b["Thigh.R"], -0.14, 0.04, -0.04)
        _set_world_delta(b["Shin.R"], -0.10, 0.0, 0.0)
        _set_world_delta(b["Foot.R"], 0.20, 0.0, 0.0)
        # Right arm: slightly forward & tucked in at chest, forearm raised holding pistol grip
        _arm_rot(b["UpperArm.R"], "R", 0.52 + breath * 0.012, 0.06, 0.0)
        _set_world_delta(b["ForeArm.R"], 0.88, 0.08, 0.0)
        # Left arm: reached forward & angled across torso (-ry moves arm toward +X centerline)
        _arm_rot(b["UpperArm.L"], "L", 0.78 + breath * 0.012, -0.16, 0.0)
        _set_world_delta(b["ForeArm.L"], 0.62, -0.22, 0.0)

    # 5. Talk: expressive conversational NPC loop (gentle head nods, relaxed open hand gestures).
    def pose_talk(b, t, hri):
        s = math.sin(t)
        s2 = math.sin(t * 2.0)
        c = math.cos(t)
        set_hips_world(b, hri, c * 0.014, 0.0, s * 0.005)
        _set_world_delta(b["Hips"], 0.0, c * 0.02, s * 0.03)
        _set_world_delta(b["Spine"], 0.02 + s * 0.02, -c * 0.015, 0.0)
        _set_world_delta(b["Chest"], 0.03 + s * 0.025, 0.0, c * 0.04)
        _set_world_delta(b["Neck"], -0.02 + s2 * 0.03, 0.0, s * 0.05)
        _set_world_delta(b["Head"], -0.03 + s2 * 0.055, c * 0.03, s * 0.09)
        _arm_rot(b["UpperArm.R"], "R", 0.34 + s * 0.14, -0.20, 0.0)
        _set_world_delta(b["ForeArm.R"], 0.72 + s2 * 0.18, 0.12, 0.0)
        _arm_rot(b["UpperArm.L"], "L", 0.22 - s * 0.10, 0.20, 0.0)
        _set_world_delta(b["ForeArm.L"], 0.52 - c * 0.14, -0.10, 0.0)
        _set_world_delta(b["Thigh.L"], 0.03, 0.02, 0.0)
        _set_world_delta(b["Thigh.R"], -0.02, -0.02, 0.0)

    # 6. Float: zero-G / jetpack EVA hover.
    def pose_float(b, t, hri):
        s = math.sin(t)
        c = math.cos(t)
        set_hips_world(b, hri, 0.0, 0.0, s * 0.04)
        _set_world_delta(b["Hips"], 0.12 + s * 0.05, c * 0.04, 0.0)
        _set_world_delta(b["Spine"], -0.06 + c * 0.03, 0.0, 0.0)
        _set_world_delta(b["Thigh.L"], 0.34 + s * 0.12, 0.04, 0.0)
        _set_world_delta(b["Shin.L"], -0.68 - c * 0.1, 0.0, 0.0)
        _set_world_delta(b["Thigh.R"], 0.34 - s * 0.12, -0.04, 0.0)
        _set_world_delta(b["Shin.R"], -0.68 + c * 0.1, 0.0, 0.0)
        _arm_rot(b["UpperArm.L"], "L", 0.42 + c * 0.1, 0.22, 0.0)
        _set_world_delta(b["ForeArm.L"], 0.55, 0.0, 0.0)
        _arm_rot(b["UpperArm.R"], "R", 0.42 - c * 0.1, -0.22, 0.0)
        _set_world_delta(b["ForeArm.R"], 0.55, 0.0, 0.0)

    # 7. Work: console inspection / deck marshalling gesture.
    def pose_work(b, t, hri):
        s = math.sin(t)
        set_hips_world(b, hri, math.sin(t * 0.5) * 0.012, 0.0, 0.0)
        _set_world_delta(b["Chest"], 0.06, 0.0, math.sin(t * 0.5) * 0.05)
        _set_world_delta(b["Head"], -0.08 + s * 0.04, 0.0, math.cos(t * 0.5) * 0.12)
        _arm_rot(b["UpperArm.L"], "L", 0.65 + s * 0.18, -0.10, 0.0)
        _set_world_delta(b["ForeArm.L"], 0.78 - s * 0.14, -0.16, 0.0)
        _arm_rot(b["UpperArm.R"], "R", 0.68 - s * 0.16, 0.10, 0.0)
        _set_world_delta(b["ForeArm.R"], 0.74 + s * 0.14, 0.16, 0.0)

    # 8. Seat: helm / rover seated pilot posture.
    def pose_seat(b, t, hri):
        breath = math.sin(t)
        set_hips_world(b, hri, 0.0, 0.0, -0.40)
        _set_world_delta(b["Spine"], -0.08 + breath * 0.015, 0.0, 0.0)
        _set_world_delta(b["Thigh.L"], 1.48, 0.06, 0.0)
        _set_world_delta(b["Shin.L"], -1.36, 0.0, 0.0)
        _set_world_delta(b["Thigh.R"], 1.48, -0.06, 0.0)
        _set_world_delta(b["Shin.R"], -1.36, 0.0, 0.0)
        _arm_rot(b["UpperArm.L"], "L", 0.64, 0.06, 0.0)
        _set_world_delta(b["ForeArm.L"], 0.76, -0.14, 0.0)
        _arm_rot(b["UpperArm.R"], "R", 0.64, -0.06, 0.0)
        _set_world_delta(b["ForeArm.R"], 0.76, 0.14, 0.0)

    build_action("Idle", 48, pose_idle, ground="per_frame")
    build_action("Walk", 28, pose_walk, ground="per_frame")
    build_action("Run", 18, pose_run, ground="flight")
    build_action("Aim", 36, pose_aim, ground="per_frame")
    build_action("Talk", 48, pose_talk, ground="per_frame")
    build_action("Float", 48, pose_float, ground=None)
    build_action("Work", 48, pose_work, ground="per_frame")
    build_action("Seat", 36, pose_seat, ground=None)

    bpy.ops.object.mode_set(mode="OBJECT")


def export_glb(filepath, with_animations=True, use_selection=False, draco=False):
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    kwargs = dict(
        filepath=filepath,
        export_format="GLB",
        use_selection=use_selection,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_jpeg_quality=88,
        export_animations=with_animations,
        export_nla_strips=with_animations,
        export_force_sampling=with_animations,
    )
    if draco:
        kwargs["export_draco_mesh_compression_enable"] = True
        kwargs["export_draco_mesh_compression_level"] = 6
    bpy.ops.export_scene.gltf(**kwargs)
    sz = os.path.getsize(filepath) / 1024.0
    print(f"[blender] Exported {filepath} ({sz:.1f} KB)")
