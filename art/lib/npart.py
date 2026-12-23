"""
Modeling kit for Neon Powder: shapes in, game-ready model out, no window.

    blender -b --factory-startup -t 3 -P art/<model>/build.py -- [args]

(`C:/Program Files/Blender Foundation/Blender 5.3/blender.exe`, version 5.3.1.)

A model is sculpted as a signed distance field (numpy functions below: negative
inside), turned into a dense mesh by OpenVDB, reduced to a light one, and the
difference is baked into a normal map and an occlusion map. Blender's own
tools (cloth, modifiers, bmesh) work on the meshes in between.

Axes. Model in the GAME's frame: x right, y up, z forward, meters. `mesh()`
turns that into Blender's (x, z, y) and `export()` turns it back, so nothing
else has to think about it. The bind pose of a person is in
game/src/character/figure.js (BIND).
"""

import bpy
import gzip
import json
import os
import struct
import sys
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SCRATCH = os.path.join(ROOT, ".scratch")
# NPART_OUT sends a trial build somewhere the game does not ship from.
MODELS = os.environ.get("NPART_OUT") or os.path.join(ROOT, "game", "public", "models")


def args():
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def reset():
    """An empty scene, Cycles on the CPU: the GPU is somebody's game."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module="cycles")
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.use_denoising = True
    return s


# ------------------------------------------------------- distance functions
# Each takes P, an (n, 3) array of points in the game's frame, and returns n
# distances. Angles are radians.

def sphere(P, c, r):
    return np.linalg.norm(P - np.asarray(c), axis=1) - r


def ellipsoid(P, c, r):
    """Close to a distance near the surface, which is all the blends need."""
    r = np.asarray(r, float)
    q = (P - np.asarray(c)) / r
    k0 = np.linalg.norm(q, axis=1)
    k1 = np.linalg.norm(q / r, axis=1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def capsule(P, a, b, ra, rb=None):
    """A tapered limb from a to b."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    rb = ra if rb is None else rb
    d = b - a
    t = np.clip((P - a) @ d / max(d @ d, 1e-12), 0, 1)
    return np.linalg.norm(P - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)


def box(P, c, half, r=0.0, rot=None):
    """A box with corners rounded by r. `rot` is a 3x3 whose rows are its axes."""
    q = P - np.asarray(c)
    if rot is not None:
        q = q @ np.asarray(rot).T
    q = np.abs(q) - np.asarray(half) + r
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r


def union(*d):
    return np.minimum.reduce(d)


def cut(a, b):
    return np.maximum(a, -b)


def smin(a, b, k):
    """Union with a fillet about k meters wide."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def scut(a, b, k):
    """Cut b out of a, with a soft edge."""
    return smax(a, -b, k)


def shell(d, t):
    """Only the outer t meters."""
    return np.maximum(d, -d - t)


# ------------------------------------------------------------------- meshes

def sculpt(name, field, lo, hi, voxel, chunk=2_000_000):
    """The zero surface of `field` in the box lo..hi, as a dense quad mesh."""
    import openvdb
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    n = np.ceil((hi - lo) / voxel).astype(int) + 1
    ax = [lo[i] + voxel * np.arange(n[i]) for i in range(3)]
    out = np.empty(n[0] * n[1] * n[2], np.float32)
    per = max(1, chunk // (n[1] * n[2]))
    Y, Z = np.meshgrid(ax[1], ax[2], indexing="ij")
    for i in range(0, n[0], per):
        X = ax[0][i:i + per]
        P = np.empty((len(X) * Y.size, 3))
        P[:, 0] = np.repeat(X, Y.size)
        P[:, 1] = np.tile(Y.ravel(), len(X))
        P[:, 2] = np.tile(Z.ravel(), len(X))
        out[i * Y.size:(i + len(X)) * Y.size] = field(P)
    band = voxel * 4
    g = openvdb.FloatGrid(band)
    g.copyFromArray(np.clip(out.reshape(n), -band, band))
    pts, quads = g.convertToQuads(0.0)
    if len(pts) == 0:
        raise ValueError(f"{name}: nothing inside the box")
    return mesh(name, pts * voxel + lo, quads[:, ::-1])


def mesh(name, verts, faces):
    """A Blender object from points in the game's frame."""
    v = np.asarray(verts, float)[:, [0, 2, 1]]
    m = bpy.data.meshes.new(name)
    m.from_pydata(v.tolist(), [], faces.tolist() if isinstance(faces, np.ndarray) else list(faces))
    m.validate()
    o = bpy.data.objects.new(name, m)
    bpy.context.collection.objects.link(o)
    _outward(o)
    m.shade_smooth()
    return o


def _outward(o):
    import bmesh
    b = bmesh.new()
    b.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(o.data)
    b.free()


def active(*objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[-1]


def modify(o, kind, **kw):
    """Add a modifier and apply it."""
    active(o)
    m = o.modifiers.new(kind, kind)
    for k, v in kw.items():
        setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)
    return o


def copy(o, name):
    c = o.copy()
    c.data = o.data.copy()
    c.name = name
    bpy.context.collection.objects.link(c)
    return c


def reduce(o, triangles, name=None, symmetric=False):
    """A light copy of a dense mesh, as triangles."""
    c = copy(o, name or o.name + "_low")
    modify(c, "TRIANGULATE")
    n = len(c.data.polygons)
    if n > triangles:
        modify(c, "DECIMATE", ratio=triangles / n, use_symmetry=symmetric)
    c.data.shade_smooth()
    return c


def join(objs, name):
    active(*objs)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    return o


def unwrap(o, angle=66, margin=0.004):
    active(o)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=np.radians(angle), island_margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake(low, high, size, kinds=("normal", "ao"), reach=0.02, samples=32, margin=8):
    """
    Bake `high` (an object or a list) onto `low`'s UVs. Returns {kind: image}.
    `reach` is how far the ray starts off the light mesh, meters.
    """
    highs = high if isinstance(high, (list, tuple)) else [high]
    mat = bpy.data.materials.new(low.name + "_bake")
    mat.use_nodes = True
    low.data.materials.clear()
    low.data.materials.append(mat)
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    mat.node_tree.nodes.active = node
    s = bpy.context.scene
    s.cycles.samples = samples
    if s.world is None:
        s.world = bpy.data.worlds.new("bake")
    out = {}
    for kind in kinds:
        img = bpy.data.images.new(f"{low.name}_{kind}", size, size, float_buffer=False)
        img.colorspace_settings.name = "Non-Color"
        node.image = img
        active(*highs, low)
        s.cycles.samples = 1 if kind == "normal" else samples
        bpy.ops.object.bake(
            type={"normal": "NORMAL", "ao": "AO", "color": "EMIT"}[kind],
            use_selected_to_active=True, cage_extrusion=reach, max_ray_distance=reach * 2, margin=margin)
        out[kind] = img
    return out


def pixels(img):
    """An image as (h, w, 4) floats, bottom row first."""
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def save_maps(maps, name, quality=90):
    """
    Pack maps into game/public/models/<name>.webp: normal x and y in red and
    green, occlusion in blue. The shader rebuilds z.
    """
    n = pixels(maps["normal"])
    a = pixels(maps["ao"])[..., 0] if "ao" in maps else np.ones(n.shape[:2], np.float32)
    p = np.dstack([n[..., 0], n[..., 1], a, np.ones_like(a)])
    return save_image(p, name, quality)


def save_image(p, name, quality=90):
    img = bpy.data.images.new(name, p.shape[1], p.shape[0])
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.clip(p, 0, 1).astype(np.float32).ravel())
    s = bpy.context.scene.render.image_settings
    s.file_format, s.color_mode, s.quality = "WEBP", "RGB", quality
    bpy.context.scene.view_settings.view_transform = "Raw"
    os.makedirs(MODELS, exist_ok=True)
    path = os.path.join(MODELS, name + ".webp")
    img.save_render(path)
    print(f"wrote {path}: {os.path.getsize(path) / 1024:.0f} KB")
    return path


# ------------------------------------------------------------------- export

# Streams that fit a byte a number, and the steps in 1 (one for all, or one per item).
BYTES = {"boneIdx": 1, "boneWt": 255, "slot": 1, "sway": (16, 255)}
_KIND = {"f32": np.float32, "i8": np.int8, "i16": np.int16, "u16": np.uint16, "u8": np.uint8, "u32": np.uint32}


def arrays(o, extra=None):
    """
    One vertex per corner that differs. Returns game-frame streams: position,
    normal, uv, index, and each per-vertex array of `extra` ({name: (n, k)}).
    """
    m = o.data
    m.calc_loop_triangles()
    nl, nt = len(m.loops), len(m.loop_triangles)
    lv = np.empty(nl, np.int32); m.loops.foreach_get("vertex_index", lv)
    co = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get("co", co)
    nr = np.empty(nl * 3, np.float32); m.corner_normals.foreach_get("vector", nr)
    tri = np.empty(nt * 3, np.int32); m.loop_triangles.foreach_get("loops", tri)
    uv = np.zeros(nl * 2, np.float32)
    if m.uv_layers.active:
        m.uv_layers.active.uv.foreach_get("vector", uv)
    nr, uv = nr.reshape(-1, 3), uv.reshape(-1, 2)
    key = np.column_stack([lv, np.round(nr * 512).astype(np.int32), np.round(uv * 8192).astype(np.int32)])
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    swap = [0, 2, 1]
    out = {
        "position": co.reshape(-1, 3)[lv[first]][:, swap], "normal": nr[first][:, swap], "uv": uv[first],
        "index": back.ravel()[tri].astype(np.uint32),
    }
    for k, a in (extra or {}).items():
        out[k] = np.asarray(a, np.float32).reshape(len(m.vertices), -1)[lv[first]]
    return out


def export(name, parts, meta=None, small=()):
    """
    Write game/public/models/<name>.npm, read by game/src/core/model.js.
    `parts` is {part name: arrays(...)}: a level of detail, or a piece.
    `small`: streams for which a byte a number is enough.
    """
    head, blob = {"meta": meta or {}, "parts": {}}, b""
    for part, streams in parts.items():
        h = head["parts"][part] = {}
        for k, a in streams.items():
            a = np.asarray(a)
            items = 1 if a.ndim == 1 else a.shape[1]
            e = {"items": items, "count": len(a)}
            if k == "index":
                kind = "u16" if a.max(initial=0) < 65536 else "u32"
            elif a.dtype in (np.int8, np.uint8, np.uint16):
                kind = {"int8": "i8", "uint8": "u8", "uint16": "u16"}[a.dtype.name]  # as they are: bone numbers, packed colors
            elif k in small:
                lo = np.full(items, -1.0) if k == "normal" else np.atleast_1d(a.min(axis=0))
                span = np.full(items, 2.0) if k == "normal" else np.atleast_1d(np.ptp(a, axis=0))
                span = np.where(span > 0, span, 1)
                kind, a = "u8", np.round(np.clip((a - lo) / span, 0, 1) * 255)
                e["scale"], e["base"] = (span / 255).tolist(), lo.tolist()
            elif k == "normal":
                kind, a = "i16", np.round(np.clip(a, -1, 1) * 32767)
                e["scale"] = [1 / 32767] * items
            elif k in BYTES:
                kind, b = "u8", np.broadcast_to(BYTES[k], items)
                a, e["scale"] = np.round(a * b), (1 / b).tolist()
            else:
                lo, hi = a.min(axis=0), a.max(axis=0)
                span = np.where(hi > lo, hi - lo, 1)
                kind = "u16"
                a = np.round((a - lo) / span * 65535)
                e["scale"], e["base"] = np.atleast_1d(span / 65535).tolist(), np.atleast_1d(lo).tolist()
            blob += b"\0" * (-len(blob) % 4)
            e["type"], e["at"] = kind, len(blob)
            blob += a.astype(_KIND[kind]).tobytes()
            h[k] = e
    j = json.dumps(head, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    os.makedirs(MODELS, exist_ok=True)
    path = os.path.join(MODELS, name + ".npm")
    with open(path, "wb") as f:
        payload = b"NPM1" + struct.pack("<I", len(j)) + j + blob
        f.write(b"NPMZ" + gzip.compress(payload, compresslevel=9, mtime=0))
    size = os.path.getsize(path) / 1024
    print(f"wrote {path}: {size:.0f} KB, " + ", ".join(
        f"{p} {len(s['position'])} verts {len(s['index']) // 3} tris" for p, s in parts.items()))
    return path


# ------------------------------------------------------------------ preview

def paint(o, color, rough=0.6, metal=0.0, maps=None):
    """A plain material for previews; `maps` from bake() shows the light mesh as the game will."""
    m = bpy.data.materials.new(o.name + "_look")
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if maps:
        t = n.new("ShaderNodeTexImage"); t.image = maps["normal"]
        k = n.new("ShaderNodeNormalMap")
        l.new(t.outputs[0], k.inputs["Color"]); l.new(k.outputs[0], b.inputs["Normal"])
    o.data.materials.clear()
    o.data.materials.append(m)


def preview(path, at, views, size=(640, 640), lens=70, samples=24, ground=None):
    """
    One picture with a tile per view. `at` is the point looked at and each view
    an offset from it, in the game's frame. Low sun, blue sky, as on the hill.
    """
    s = bpy.context.scene
    s.view_settings.view_transform = "AgX"
    w = s.world or bpy.data.worlds.new("sky")
    s.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background") or w.node_tree.nodes.new("ShaderNodeBackground")
    bg.inputs[0].default_value = (0.35, 0.5, 0.8, 1)
    bg.inputs[1].default_value = 0.7
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.data.color = 4, 0.03, (1, 0.86, 0.68)
    sun.rotation_euler = (np.radians(62), 0, np.radians(35))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = lens
    made = [sun, cam]
    for o in made:
        bpy.context.collection.objects.link(o)
    if ground is not None:
        g = mesh("ground", [[-9, ground, -9], [9, ground, -9], [9, ground, 9], [-9, ground, 9]], [[0, 1, 2, 3]])
        paint(g, (0.8, 0.82, 0.86), 0.8)
        made.append(g)
    s.camera = cam
    s.render.resolution_x, s.render.resolution_y = size
    s.cycles.samples = samples
    s.render.image_settings.file_format = "PNG"
    from mathutils import Vector
    at = Vector((at[0], at[2], at[1]))
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    tiles = []
    for i, v in enumerate(views):
        cam.location = at + Vector((v[0], v[2], v[1]))
        cam.rotation_euler = (at - cam.location).to_track_quat("-Z", "Y").to_euler()
        s.render.filepath = f"{path}.{i}.png"
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(s.render.filepath)
        tiles.append(pixels(img))
        bpy.data.images.remove(img)
        os.remove(s.render.filepath)
    sheet = np.hstack(tiles)
    img = bpy.data.images.new("sheet", sheet.shape[1], sheet.shape[0])
    img.pixels.foreach_set(sheet.ravel())
    img.filepath_raw, img.file_format = path, "PNG"
    img.save()
    for o in made:
        bpy.data.objects.remove(o)
    print("wrote", path)
