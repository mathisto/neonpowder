"""
Hard-surface side of the modeling kit, for the machines and the lifts.

npart.py sculpts soft things. This adds what machines need: beveled boxes,
plates, bent tubes and turned parts with weighted normals, and a painter that
works out seams, bolts, louvers, numbers, scuffs and frost for every texel of
the finished model from its place in space, so none of them cost triangles.

A `Model` is a list of parts. A part is a Blender object whose faces carry a
slot (SLOTS below: what it is made of), and is one of two kinds:

  atlas    has its own room in the maps; `detail` (height, meters) and `paint`
           functions run over its texels
  swatch   small stuff: every vertex points at a flat patch of its slot's
           color, and its occlusion is stored per vertex

`mirror=True` parts are built on the +x side; the copy shares their texels.

What the game reads (game/src/render/hardware.js): position, normal, uv and
`kind` = which of the file's `mats` (roughness, metal, emission code) and occlusion; `<name>.webp` = normal x, y
and occlusion; `<name>-paint.webp` = color.
"""

import hashlib
import inspect
import json
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "lib"))
from npart import *  # noqa: F403
import npart
import numpy as np

T0 = time.time()


def log(*a):
    print(f"[{time.time() - T0:5.1f}s]", *a, flush=True)


# color (linear), roughness, metal, emission code (see hardware.fragment.wgsl)
SLOTS = {
    "violet": ((0.050, 0.018, 0.140), 0.30, 0.0, 0),    # the fleet's body color, violet black
    "magenta": ((0.560, 0.012, 0.250), 0.30, 0.0, 0),   # the fleet's second color
    "ink": ((0.012, 0.011, 0.017), 0.45, 0.0, 0),       # frames, pillars, housings
    "plastic": ((0.022, 0.022, 0.028), 0.62, 0.0, 0),
    "rubber": ((0.016, 0.016, 0.019), 0.85, 0.0, 0),
    "steel": ((0.300, 0.310, 0.340), 0.42, 0.9, 0),
    "galv": ((0.250, 0.265, 0.290), 0.58, 0.7, 0),      # zinc gray: lift steel
    "alu": ((0.480, 0.490, 0.520), 0.38, 0.9, 0),
    "chrome": ((0.700, 0.710, 0.740), 0.12, 1.0, 0),
    "deck": ((0.330, 0.345, 0.375), 0.55, 0.5, 0),      # tread plate
    "grip": ((0.480, 0.510, 0.580), 0.70, 0.0, 0),      # frosted grip plate: ramps
    "snow": ((0.800, 0.840, 0.910), 0.90, 0.0, 0),
    "concrete": ((0.300, 0.300, 0.300), 0.92, 0.0, 0),
    "white": ((0.720, 0.740, 0.800), 0.40, 0.0, 0),
    "seat": ((0.045, 0.030, 0.070), 0.72, 0.0, 4),      # inside things: lit by the cab lamp
    "trim": ((0.075, 0.070, 0.090), 0.70, 0.0, 4),
    "jacket": ((0.020, 0.300, 0.380), 0.75, 0.0, 4),
    "jackpink": ((0.450, 0.015, 0.200), 0.75, 0.0, 4),
    "jacklime": ((0.200, 0.420, 0.030), 0.75, 0.0, 4),
    "jackorange": ((0.520, 0.150, 0.015), 0.75, 0.0, 4),
    "jackwhite": ((0.450, 0.460, 0.500), 0.75, 0.0, 4),
    "helmet": ((0.420, 0.430, 0.480), 0.35, 0.0, 4),
    "visor": ((0.010, 0.012, 0.020), 0.10, 0.0, 0),
    "cyan": ((0.020, 0.560, 0.680), 0.35, 0.0, 1),      # light bars: what can be ridden
    "beacon": ((0.560, 0.020, 0.300), 0.25, 0.0, 2),
    "pink": ((0.560, 0.020, 0.300), 0.35, 0.0, 3),      # magenta edges
    "lamp": ((0.800, 0.780, 0.720), 0.15, 0.0, 5),
    "screen": ((0.020, 0.160, 0.200), 0.20, 0.0, 6),
    "glass": ((0.010, 0.014, 0.022), 0.06, 0.0, 0),     # opaque, for far away
    "pad": ((0.420, 0.012, 0.190), 0.80, 0.0, 0),       # vinyl pads
    "padcyan": ((0.012, 0.250, 0.320), 0.80, 0.0, 0),
    "gear": ((0.520, 0.150, 0.015), 0.60, 0.0, 0),       # orange things left outside: skis, shovels, hoses
}
NAMES = list(SLOTS)
#: The strip at the bottom of the maps that holds the flat patches.
STRIP = 1 / 16
PATCHES = 32


def _mat(slot):
    m = bpy.data.materials.get(slot)
    if not m:
        m = bpy.data.materials.new(slot)
        c, r, k, e = SLOTS[slot]
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*c, 1)
        b.inputs["Roughness"].default_value = r
        b.inputs["Metallic"].default_value = k
        if e in (1, 2, 3, 5, 6):
            b.inputs["Emission Color"].default_value = (*c, 1)
            b.inputs["Emission Strength"].default_value = 1.5
        m.diffuse_color = (*c, 1)
    return m


def slot(o, name):
    o.data.materials.clear()
    o.data.materials.append(_mat(name))
    return o


def reslot(o, name, where):
    """Give the faces whose center satisfies `where(centers (n, 3), normals (n, 3))` another slot."""
    m = o.data
    c = np.empty(len(m.polygons) * 3, np.float32); m.polygons.foreach_get("center", c)
    n = np.empty(len(m.polygons) * 3, np.float32); m.polygons.foreach_get("normal", n)
    hit = where(c.reshape(-1, 3)[:, [0, 2, 1]], n.reshape(-1, 3)[:, [0, 2, 1]])
    i = m.materials.find(name)
    if i < 0:
        m.materials.append(_mat(name))
        i = len(m.materials) - 1
    idx = np.empty(len(m.polygons), np.int32); m.polygons.foreach_get("material_index", idx)
    idx[hit] = i
    m.polygons.foreach_set("material_index", idx)
    return o


# ------------------------------------------------------------------- shapes

def _finish(o, angle=50):
    """Smooth, sharp where it turns hard, and shaded by its big faces."""
    o.data.shade_smooth()
    o.data.set_sharp_from_angle(angle=np.radians(angle))
    modify(o, "WEIGHTED_NORMAL", keep_sharp=True, weight=80)
    return o


def _edges(o, angle=25):
    """Points every 1.5 cm along the outward corners, for the scuffs."""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data)
    out = []
    for e in b.edges:
        if len(e.link_faces) == 2 and e.is_convex and e.calc_face_angle(0) > np.radians(angle):
            p, q = np.array(e.verts[0].co), np.array(e.verts[1].co)
            n = max(2, int(np.linalg.norm(q - p) / 0.015))
            out.append(p + (q - p) * np.linspace(0, 1, n)[:, None])
    b.free()
    return np.concatenate(out)[:, [0, 2, 1]].astype(np.float32) if out else np.zeros((0, 3), np.float32)


EDGES = {}


def _orient(o, want):
    """
    Open surfaces have no outside of their own: turn every face round if they
    mostly point against `want(centers)`, in the game's frame.
    """
    m = o.data
    c = np.empty(len(m.polygons) * 3, np.float32); m.polygons.foreach_get("center", c)
    n = np.empty(len(m.polygons) * 3, np.float32); m.polygons.foreach_get("normal", n)
    a = np.empty(len(m.polygons), np.float32); m.polygons.foreach_get("area", a)
    w = want(c.reshape(-1, 3)[:, [0, 2, 1]])
    if ((n.reshape(-1, 3)[:, [0, 2, 1]] * w).sum(1) * a).sum() < 0:
        m.flip_normals()
    return o


def split(o, hit):
    """Take the flagged faces off into an object of their own, or None. Normals stay."""
    if not hit.any():
        return None
    if hit.all():
        return o
    active(o)
    o.data.polygons.foreach_set("select", hit)
    o.data.vertices.foreach_set("select", np.zeros(len(o.data.vertices), bool))
    o.data.edges.foreach_set("select", np.zeros(len(o.data.edges), bool))
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")
    new = [q for q in bpy.context.selected_objects if q is not o][0]
    EDGES[new.name] = np.zeros((0, 3), np.float32)
    return new


def bevel(o, w, seg=2, angle=25):
    EDGES[o.name] = _edges(o)
    if w > 0:
        modify(o, "BEVEL", width=w, segments=seg, limit_method="ANGLE", angle_limit=np.radians(angle),
               use_clamp_overlap=True, miter_outer="MITER_ARC")
    return _finish(o)


_n = [0]


def _name(base):
    _n[0] += 1
    return f"{base}{_n[0]}"


def rbox(s, c, half, r=0.012, seg=None, rot=None):
    """A box with rounded edges. `rot`: 3x3 whose rows are the box's axes."""
    if seg is None or max(half) < 0.2:
        seg = 1
    v = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float) * half
    if rot is not None:
        v = v @ np.asarray(rot)
    f = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
    return slot(bevel(mesh(_name("box"), v + np.asarray(c, float), f), r, seg), s)


def turn(ax=0, ay=0, az=0):
    """Rows of a rotation: about x (nose down), then y, then z; radians."""
    cx, sx, cy, sy, cz, sz = np.cos(ax), np.sin(ax), np.cos(ay), np.sin(ay), np.cos(az), np.sin(az)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, -sy], [0, 1, 0], [sy, 0, cy]])
    Z = np.array([[cz, sz, 0], [-sz, cz, 0], [0, 0, 1]])
    return X @ Y @ Z


def plate(s, pts, lo, hi, axis="x", r=0.012, seg=2):
    """
    An outline drawn out along an axis. Axis x: pts are (z, y); y: (x, z);
    z: (x, y). `lo`, `hi`: numbers, or one per point.
    """
    pts = np.asarray(pts, float)
    n = len(pts)
    order = {"x": lambda a, h: [h, a[1], a[0]], "y": lambda a, h: [a[0], h, a[1]], "z": lambda a, h: [a[0], a[1], h]}[axis]
    lo, hi = np.broadcast_to(lo, n), np.broadcast_to(hi, n)
    v = [order(p, l) for p, l in zip(pts, lo)] + [order(p, h) for p, h in zip(pts, hi)]
    f = [list(range(n)), list(range(n, 2 * n))[::-1]] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    return slot(bevel(mesh(_name("plate"), v, f), r, seg), s)


def bend(pts, r, seg=4):
    """Round the corners of a polyline."""
    pts = [np.asarray(p, float) for p in pts]
    out = [pts[0]]
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        u, v = a - b, c - b
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        u, v = u / lu, v / lv
        ang = np.arccos(np.clip(u @ v, -1, 1))
        if ang > 3.05:
            out.append(b); continue
        d = min(r / np.tan(ang / 2), lu * 0.48, lv * 0.48)
        p, q = b + u * d, b + v * d
        for i in range(seg + 1):
            t = i / seg
            out.append((1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q)
    out.append(pts[-1])
    return out


def sweep(s, pts, section, caps=True, up=(0, 1, 0), closed=False, angle=35, scale=None):
    """
    A section [(side, up)] carried along a path; corners are mitered. `scale`
    is one number per point.
    """
    P = np.asarray(pts, float)
    S = np.asarray(section, float)
    n, k = len(P), len(S)
    up = np.asarray(up, float)
    t = np.empty_like(P)
    d = P[1:] - P[:-1]
    d /= np.linalg.norm(d, axis=1)[:, None]
    if closed:
        dl = P[0] - P[-1]; dl /= np.linalg.norm(dl)
        D = np.vstack([d, dl])
        inn, out_ = np.vstack([dl, d]), D
    else:
        inn, out_ = np.vstack([d[:1], d]), np.vstack([d, d[-1:]])
    t = inn + out_
    t /= np.linalg.norm(t, axis=1)[:, None]
    v = []
    side0 = None
    for i in range(n):
        side = np.cross(up, t[i])
        l = np.linalg.norm(side)
        side = side / l if l > 1e-3 else (side0 if side0 is not None else np.array([1.0, 0, 0]))
        if side0 is not None and l < 0.25:   # running along `up`: keep the last frame, do not spin
            side = side0 - t[i] * (side0 @ t[i]); side /= np.linalg.norm(side)
        side0 = side
        u = np.cross(t[i], side)
        # Miter: stretch across the bend.
        c = np.sqrt(max(0.2, (1 + inn[i] @ out_[i]) / 2))
        b = out_[i] - inn[i]
        lb = np.linalg.norm(b)
        b = b / lb if lb > 1e-6 else None
        q = side * S[:, :1] + u * S[:, 1:]
        if scale is not None:
            q = q * scale[i]
        if b is not None and c < 0.999:
            q = q + np.outer(q @ b, b) * (1 / c - 1)
        v.append(P[i] + q)
    f = []
    for i in range(n if closed else n - 1):
        a, b = i * k, ((i + 1) % n) * k
        f += [[a + j, a + (j + 1) % k, b + (j + 1) % k, b + j] for j in range(k)]
    if caps and not closed:
        f += [list(range(k))[::-1], [(n - 1) * k + j for j in range(k)]]
    o = mesh(_name("sweep"), np.vstack(v), f)
    EDGES[o.name] = np.zeros((0, 3), np.float32)
    return slot(_finish(o, angle), s)


def ring(r, sides, ry=None):
    a = (np.arange(sides) + 0.5) / sides * 2 * np.pi
    return np.column_stack([np.cos(a) * r, np.sin(a) * (ry or r)])


def tube(s, pts, r, sides=8, corner=0.0, caps=True, seg=4, up=(0, 1, 0), closed=False, scale=None):
    if corner:
        pts = bend(pts, corner, seg)
    return sweep(s, pts, ring(r, sides), caps, up, closed, angle=50, scale=scale)


def rrect(w, h, r, seg=2):
    """A rounded rectangle section, half sizes."""
    out = []
    for cx, cy, a0 in ((w - r, h - r, 0), (-w + r, h - r, 1), (-w + r, -h + r, 2), (w - r, -h + r, 3)):
        for i in range(seg + 1):
            a = (a0 + i / seg) * np.pi / 2
            out.append((cx + np.cos(a) * r, cy + np.sin(a) * r))
    return out


def lathe(s, profile, c, axis="x", sides=24, angle=35, phase=0.5):
    """Turned about an axis through `c`: profile [(radius, along)]."""
    prof = np.asarray(profile, float)
    A = {"x": ([1, 0, 0], [0, 1, 0], [0, 0, 1]), "y": ([0, 1, 0], [0, 0, 1], [1, 0, 0]), "z": ([0, 0, 1], [1, 0, 0], [0, 1, 0])}[axis] \
        if isinstance(axis, str) else _frame(axis)
    A = np.asarray(A, float)
    a = (np.arange(sides) + phase) / sides * 2 * np.pi
    v, f, rows = [], [], []
    for r, t in prof:
        if r < 1e-6:
            rows.append([len(v)]); v.append(np.asarray(c) + A[0] * t)
        else:
            rows.append(list(range(len(v), len(v) + sides)))
            v += list(np.asarray(c) + A[0] * t + (np.cos(a)[:, None] * A[1] + np.sin(a)[:, None] * A[2]) * r)
    for p, q in zip(rows, rows[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            if len(p) == 1 and len(q) == 1:
                continue
            if len(p) == 1:
                f.append([p[0], q[i], q[j]])
            elif len(q) == 1:
                f.append([p[i], p[j], q[0]])
            else:
                f.append([p[i], p[j], q[j], q[i]])
    o = mesh(_name("lathe"), v, f)
    # Outside is to the left of the profile as it runs: out along the axis' start, over, and back in at its end.
    pr, pt = prof[:, 0], prof[:, 1]
    ds = np.hypot(np.diff(pr), np.diff(pt))
    i = int(np.argmax(ds * (pr[1:] + pr[:-1])))
    out = np.array([pt[i + 1] - pt[i], -(pr[i + 1] - pr[i])]) / ds[i]
    mid = np.array([(pr[i] + pr[i + 1]) / 2, (pt[i] + pt[i + 1]) / 2])

    def want(C):
        q = C - np.asarray(c, float)
        t = q @ A[0]
        rad = q - t[:, None] * A[0]
        r = np.linalg.norm(rad, axis=1)
        near = (np.abs(t - mid[1]) < abs(pt[i + 1] - pt[i]) / 2 + 1e-3) & (np.abs(r - mid[0]) < abs(pr[i + 1] - pr[i]) / 2 + 0.02 * mid[0] + 1e-3)
        return (rad / np.maximum(r, 1e-9)[:, None] * out[0] + A[0] * out[1]) * near[:, None]
    _orient(o, want)
    EDGES[o.name] = _edges(o)
    return slot(_finish(o, angle), s)


def _frame(d):
    d = np.asarray(d, float); d /= np.linalg.norm(d)
    u = np.cross([0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0], d); u /= np.linalg.norm(u)
    return [d, u, np.cross(d, u)]


def soft(s, field, lo, hi, voxel, tris, key="", keep=None, angle=60):
    """
    Sculpted from a field and reduced; cached by the field's source, so a
    rerun is quick. Its true normals come from the field when it is painted.
    `keep(P)`: only faces whose corners all satisfy it.
    """
    src = inspect.getsource(field) + inspect.getsource(npart.smin) + f"{lo}{hi}{voxel}{tris}{key}" + (inspect.getsource(keep) if keep else "")
    h = hashlib.sha1(src.encode()).hexdigest()[:16]
    f = os.path.join(npart.SCRATCH, "cache", h + ".npz")
    if os.path.exists(f):
        d = np.load(f)
        o = mesh(_name("soft"), d["v"], d["f"])
    else:
        hi_ = sculpt(_name("dense"), field, lo, hi, voxel)
        if keep:
            import bmesh
            b = bmesh.new(); b.from_mesh(hi_.data)
            P = np.array([v.co for v in b.verts])[:, [0, 2, 1]]
            bad = ~keep(P)
            bmesh.ops.delete(b, geom=[v for v, k in zip(b.verts, bad) if k], context="VERTS")
            b.to_mesh(hi_.data); b.free()
        o = reduce(hi_, tris, _name("soft"))
        bpy.data.objects.remove(hi_)
        m = o.data
        v = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get("co", v)
        t = np.empty(len(m.polygons) * 3, np.int32); m.polygons.foreach_get("vertices", t)
        os.makedirs(os.path.dirname(f), exist_ok=True)
        np.savez(f, v=v.reshape(-1, 3)[:, [0, 2, 1]], f=t.reshape(-1, 3))
        log("sculpted", o.name, len(m.polygons), "tris")
    if keep:
        _orient(o, lambda C: grad(field, C, voxel))
    o.data.shade_smooth()
    # Shade by the field itself, not by the thin triangles the reduction leaves.
    m = o.data
    v = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get("co", v)
    n = grad(field, v.reshape(-1, 3)[:, [0, 2, 1]], voxel)
    o.data.set_sharp_from_angle(angle=np.radians(angle))
    m.normals_split_custom_set_from_vertices(n[:, [0, 2, 1]].tolist())
    EDGES[o.name] = np.zeros((0, 3), np.float32)
    return slot(o, s)


def grad(field, P, e):
    P = np.asarray(P, float)
    g = np.column_stack([field(P + d) - field(P - d) for d in np.eye(3) * e])
    return g / np.maximum(np.linalg.norm(g, axis=1), 1e-9)[:, None]


def outline(pts, r, step_=0.05):
    """A polygon grown by r with round corners, as evenly spaced points."""
    pts = np.asarray(pts, float)
    if np.sum(pts[:, 0] * np.roll(pts[:, 1], -1) - np.roll(pts[:, 0], -1) * pts[:, 1]) < 0:
        pts = pts[::-1]
    out = []
    n = len(pts)
    for i in range(n):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
        u, v = (b - a) / np.linalg.norm(b - a), (c - b) / np.linalg.norm(c - b)
        na, nb = np.array([u[1], -u[0]]), np.array([v[1], -v[0]])
        t0, t1 = np.arctan2(na[1], na[0]), np.arctan2(nb[1], nb[0])
        t1 = t0 + np.mod(t1 - t0 + np.pi, 2 * np.pi) - np.pi
        for t in np.linspace(t0, t1, 4):
            out.append(b + r * np.array([np.cos(t), np.sin(t)]))
    out = np.array(out)
    full = []
    for p, q in zip(out, np.roll(out, -1, 0)):
        k = max(1, int(np.linalg.norm(q - p) / step_ / 3))
        full += [p + (q - p) * i / k for i in range(k)]
    return np.array(full)


def drop(field, put, lo, hi, level=0.0):
    """Slide points along a line `put(t)` (n, 3) until they meet the surface field = level, coming from t = hi."""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    for _ in range(30):
        m = (lo + hi) / 2
        out = field(put(m)) > level
        hi, lo = np.where(out, m, hi), np.where(out, lo, m)
    return put((lo + hi) / 2)


def caps(blobs, base, voxel=0.02, tris=140, k=0.06):
    """Snow lying on something flat: blobs [(x, z, rx, rz, h)] merged, standing on height `base` (number or f(x, z))."""
    B = np.array(blobs, float)
    at = base if callable(base) else (lambda x, z: np.full_like(x, base))

    def field(P):
        d = np.full(len(P), 9.0)
        y0 = at(P[:, 0], P[:, 2])
        for x, z, rx, rz, h in B:
            q = np.column_stack([P[:, 0], P[:, 1] - y0, P[:, 2]])
            d = smin(d, ellipsoid(q, (x, -h * 1.2, z), (rx * 1.2, h * 2.2, rz * 1.2)), k)
        d = d + 0.022 * (fbm(P * 6.0, 3, 3) - 0.5)
        return np.maximum(d, y0 - 0.012 - P[:, 1])
    ys = [at(np.array([b[0]]), np.array([b[1]]))[0] for b in B]
    lo = (B[:, 0] - B[:, 2] * 1.2).min() - 0.05, min(ys) - 0.12, (B[:, 1] - B[:, 3] * 1.2).min() - 0.05
    hi = (B[:, 0] + B[:, 2] * 1.2).max() + 0.05, max(ys) + B[:, 4].max() + 0.12, (B[:, 1] + B[:, 3] * 1.2).max() + 0.05
    key = repr(B.tolist()) + repr(base if not callable(base) else inspect.getsource(base)) + str(k)
    return soft("snow", field, lo, hi, voxel, tris, key)


def moved(o, d=(0, 0, 0), rot=None, flip=False, name=None):
    """A copy, turned about the origin (rows of a 3x3), mirrored in x if `flip`, and moved."""
    c = copy(o, name or _name(o.name))
    m = c.data
    v = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get("co", v)
    nr = np.empty(len(m.loops) * 3, np.float32); m.corner_normals.foreach_get("vector", nr)
    v, nr = v.reshape(-1, 3)[:, [0, 2, 1]], nr.reshape(-1, 3)[:, [0, 2, 1]]
    if rot is not None:
        v, nr = v @ np.asarray(rot), nr @ np.asarray(rot)
    if flip:
        v, nr = v * [-1, 1, 1], nr * [-1, 1, 1]
    v = v + np.asarray(d, float)
    m.vertices.foreach_set("co", v[:, [0, 2, 1]].astype(np.float32).ravel())
    if flip:
        # Corner order turns round with the faces: carry the normals per vertex pair.
        ls = np.empty(len(m.polygons), np.int32); m.polygons.foreach_get("loop_start", ls)
        lt = np.empty(len(m.polygons), np.int32); m.polygons.foreach_get("loop_total", lt)
        perm = np.concatenate([np.r_[s, np.arange(s + t - 1, s, -1)] for s, t in zip(ls, lt)])
        m.flip_normals()
        nr = nr[perm]
    m.normals_split_custom_set(nr[:, [0, 2, 1]].tolist())
    e = EDGES.get(o.name)
    if e is not None and len(e):
        e = e @ np.asarray(rot) if rot is not None else e
        e = e * [-1, 1, 1] if flip else e
        EDGES[c.name] = (e + np.asarray(d)).astype(np.float32)
    else:
        EDGES[c.name] = np.zeros((0, 3), np.float32)
    return c


# -------------------------------------------------------------------- noise

def _hash(i, j, k, s):
    h = (i.astype(np.uint32) * np.uint32(374761393) + j.astype(np.uint32) * np.uint32(668265263)
         + k.astype(np.uint32) * np.uint32(2147483647) + np.uint32(s * 974711 & 0xffffffff))
    h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
    h ^= h >> np.uint32(16)
    return h.astype(np.float32) / 4294967295.0


def noise(P, seed=0):
    """Smooth value noise, 0..1, one cell a unit."""
    with np.errstate(over="ignore"):
        q = np.floor(P)
        f = (P - q).astype(np.float32)
        f = f * f * (3 - 2 * f)
        i, j, k = (q[:, a].astype(np.int64) for a in range(3))
        out = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    w = (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
                    out = out + w * _hash(i + a, j + b, k + c, seed)
        return out


def fbm(P, seed=0, octaves=4):
    out, a, s = 0, 0.5, 0
    for o in range(octaves):
        out = out + a * noise(P * 2.03 ** o, seed + o)
        s += a
        a *= 0.5
    return out / s


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ----------------------------------------------------------- detail: heights

def groove(d, w=0.006, depth=0.004):
    """A seam where |d| is small."""
    return -depth * np.exp(-(d / w) ** 2)


def rrect2(u, v, cu, cv, hu, hv, r):
    """Distance to a rounded rectangle in the plane."""
    qu, qv = np.abs(u - cu) - hu + r, np.abs(v - cv) - hv + r
    return np.hypot(np.maximum(qu, 0), np.maximum(qv, 0)) + np.minimum(np.maximum(qu, qv), 0) - r


def poly2(u, v, pts, r=0.0):
    """Distance to a polygon (negative inside), corners rounded outward by r."""
    pts = np.asarray(pts, float)
    d = np.full(len(u), 1e9)
    s = np.zeros(len(u), bool)
    for (x0, y0), (x1, y1) in zip(pts, np.roll(pts, -1, 0)):
        ex, ey = x1 - x0, y1 - y0
        wx, wy = u - x0, v - y0
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.minimum(d, np.hypot(wx - ex * t, wy - ey * t))
        c = (y0 <= v) != (y1 <= v)
        s ^= c & (wx < ex * np.divide(wy, ey, out=np.zeros_like(wy), where=np.abs(ey) > 1e-9))
    return np.where(s, -d, d) - r


def bolts(P, pts, r=0.011, h=0.006):
    """Domed heads at points of space."""
    out = np.zeros(len(P))
    for p in pts:
        d = np.linalg.norm(P - np.asarray(p), axis=1)
        out = np.maximum(out, h * np.sqrt(np.clip(1 - (d / r) ** 2, 0, 1)))
    return out


def louvers(t, across, pitch=0.045, depth=0.012):
    """Slats: ramps along t, inside `across` (distance, negative inside)."""
    f = np.mod(t / pitch, 1.0)
    return np.where(across < 0, -depth * f * step(0, 0.006, -across), 0)


def tread(a, b, pitch=0.055, h=0.0035):
    """Tread plate: bars in two directions."""
    ia, ib = np.floor(a / pitch), np.floor(b / pitch)
    u, v = (a / pitch - ia - 0.5), (b / pitch - ib - 0.5)
    sw = (ia + ib) % 2 == 0
    p, q = np.where(sw, u + v, u - v) * 0.707, np.where(sw, u - v, u + v) * 0.707
    d = np.hypot(p / 0.40, q / 0.115)
    return h * step(1.0, 0.6, d)


# --------------------------------------------------------------------- text

_G = {
    "0": "03 05 16 26 35 31 20 10 01 03", "1": "05 16 10", "2": "05 16 26 35 34 00 30", "3": "05 16 26 35 34 23 13;23 32 31 20 10 01",
    "4": "26 02 32;24 20", "5": "36 06 04 24 33 31 20 10 01", "6": "35 26 16 05 01 10 20 31 32 23 03", "7": "06 36 35 10",
    "8": "13 04 05 16 26 35 34 23 13 02 01 10 20 31 32 23", "9": "33 13 04 05 16 26 35 31 20 10 01", "-": "13 23", " ": "",
    "N": "00 06 30 36", "P": "00 06 26 35 34 23 03", "C": "35 26 16 05 01 10 20 31", "A": "00 05 16 26 35 30;03 33", "T": "06 36;16 10",
    "H": "00 06;30 36;03 33", "E": "36 06 00 30;03 23", "L": "06 00 30", "I": "10 16", "R": "00 06 26 35 34 23 03;13 30", "S": "35 26 16 05 04 13 23 32 31 20 10 01",
    "O": "01 05 16 26 35 31 20 10 01", "D": "00 06 26 35 31 20 00", "G": "35 26 16 05 01 10 20 31 33 23", "K": "00 06;36 03 30", "M": "00 06 23 36 30",
    "U": "06 01 10 20 31 36", "V": "06 10 26",  "W": "06 00 13 20 26",
}


def text(u, v, s, h, w=0.13):
    """Distance to lettering of height h, centered on the origin, u to the reader's right."""
    k = h / 6
    adv = 4.4
    x0 = -(len(s) * adv - adv + 3) * k / 2
    d = np.full(len(u), 9.0)
    for i, ch in enumerate(s):
        for run in _G[ch].split(";"):
            q = [(x0 + (i * adv + int(p[0])) * k, (int(p[1]) - 3) * k) for p in run.split()]
            for (ax, ay), (bx, by) in zip(q, q[1:]):
                ex, ey = bx - ax, by - ay
                t = np.clip(((u - ax) * ex + (v - ay) * ey) / max(ex * ex + ey * ey, 1e-12), 0, 1)
                d = np.minimum(d, np.hypot(u - ax - ex * t, v - ay - ey * t))
    return d - h * w * 0.5


def ink(col, d, c, soft=0.002):
    """Paint where d is negative."""
    k = step(soft, -soft, d)[:, None]
    return col * (1 - k) + np.asarray(c) * k


# ---------------------------------------------------------------- the model

class Ctx:
    """What a paint function gets: texels of one part. P, N, slot (index), col (changed in place), edge (m to the nearest corner)."""


class Model:
    def __init__(self, name, size=2048, paint_size=None, frost=0.0, ground=0.0):
        self.name, self.size = name, size
        #: Height of the snow it stands on: spray sticks to what is near it.
        self.ground = ground
        self.paint_size = paint_size or size
        self.parts = []
        self._tree = None, None
        #: Frost blown over the whole machine: strength.
        self.frost = frost

    def add(self, o, atlas=False, mirror=False, detail=None, paint=None, field=None, far=1, keep=1.0, wear=1.0, frost=1.0, group=None, dense=1.0, first=0, occludes=True, plain=None):
        """
        `first`, `far`: the levels of detail it is seen at, from and to. `keep`: how many of its
        triangles the first cut may keep, against the model's own share.
        `group`: a separate piece of the file instead of the body. `dense`:
        texels against the others. `occludes`: darkens its neighbors (glass
        does not). `plain(centers, normals)`: faces of an atlas part that need
        no texels of their own (insides, undersides); buried ones are found.
        """
        self.parts.append(dict(o=o, atlas=atlas, mirror=mirror, detail=detail, paint=paint, field=field, far=far, keep=keep, wear=wear, frost=frost, group=group or "body", dense=dense, first=first, occludes=occludes, plain=plain))
        return o

    # ------------------------------------------------------------- the maps

    def light(self, pts, side, mirror=True, far=1, glow="cyan", up=(0, 1, 0), w=1.0, group=None):
        """A light bar: a dark housing with a lens let into its outer face. `side`: outward, +-1 for x or a direction."""
        out = np.array([side, 0, 0]) if np.isscalar(side) else np.asarray(side, float)
        self.add(sweep("ink", pts, [(x * w, y * w) for x, y in rrect(0.032, 0.030, 0.008, 1)], up=up), mirror=mirror, far=min(far, 1), keep=1.5, group=group)
        self.add(sweep(glow, [np.asarray(p) + out * 0.024 * w + [0, 0.010 * w, 0] for p in pts], [(x * w, y * w) for x, y in rrect(0.017, 0.013, 0.011, 2)], up=up),
            mirror=mirror, far=far, keep=3, group=group)

    def weigh(self, n=50):
        """Print the parts with the most triangles."""
        t = [(sum(len(f.vertices) - 2 for f in p["o"].data.polygons) * (2 if p["mirror"] else 1), p["o"].name, p["group"], p["o"].dimensions) for p in self.parts]
        for a, b, g, d in sorted(t, key=lambda r: -r[0])[:n]:
            print("tris", a, b, g, "%.2f x %.2f x %.2f" % (d[0], d[2], d[1]))

    def _hide(self):
        """Faces of the atlas parts nobody sees go to the swatches, so the rest get their room."""
        from mathutils import Vector
        from mathutils.bvhtree import BVHTree
        rng = np.random.default_rng(3)
        D = rng.normal(size=(16, 3)); D /= np.linalg.norm(D, axis=1)[:, None]
        new = []
        for p in [p for p in self.parts if p["atlas"]]:
            tree = self._occluders(p["group"])
            m = p["o"].data
            m.calc_loop_triangles()
            n = len(m.polygons)
            c = np.empty(n * 3, np.float32); m.polygons.foreach_get("center", c)
            q = np.empty(n * 3, np.float32); m.polygons.foreach_get("normal", q)
            c, q = c.reshape(-1, 3)[:, [0, 2, 1]], q.reshape(-1, 3)[:, [0, 2, 1]]
            hit = p["plain"](c, q) if p["plain"] else np.zeros(n, bool)
            P, _, _, _ = self._corners(p)
            P = P.reshape(-1, 3, 3)
            tp = np.array([t.polygon_index for t in m.loop_triangles])
            seen = np.zeros(n, bool)
            for t, (a, i) in enumerate(zip(P, tp)):
                if seen[i] or hit[i]:
                    continue
                big = np.linalg.norm(np.cross(a[1] - a[0], a[2] - a[0]))
                for w in rng.dirichlet((1, 1, 1), 2 if big < 0.01 else 8):
                    o = Vector(w @ a + q[i] * 0.004)
                    for d in D:
                        if d @ q[i] > 0.1 and tree.ray_cast(o, Vector(d), 1.5)[0] is None:
                            seen[i] = True
                            break
                    if seen[i]:
                        break
            b = split(p["o"], hit | ~seen)
            if b is p["o"]:
                p["atlas"] = False
            elif b is not None:
                r = dict(p); r.update(o=b, atlas=False)
                new.append(r)
        self.parts += new
        log("hidden faces set apart")

    def _occluders(self, group):
        from mathutils.bvhtree import BVHTree
        if self._tree[0] != group:
            Q = [p for p in self.parts if p["group"] == group and p["occludes"] and p["first"] == 0]
            V = [self._corners(p)[0] for p in Q]
            V += [v * [-1, 1, 1] for v, p in zip(V, Q) if p["mirror"]]
            V = np.concatenate(V) if V else np.zeros((3, 3))
            self._tree = group, BVHTree.FromPolygons(V.tolist(), np.arange(len(V)).reshape(-1, 3).tolist())
        return self._tree[1]

    def _unwrap(self):
        A = [p for p in self.parts if p["atlas"]]
        ids = []
        copies = []
        for i, p in enumerate(A):
            c = copy(p["o"], f"uv{i}")
            if p["dense"] != 1:
                c.scale = [p["dense"]] * 3
                active(c); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            ids.append(len(c.data.loops))
            copies.append(c)
        j = join(copies[::-1], "uvall")   # join puts the active (last) first
        active(j)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=np.radians(68), island_margin=0.0, area_weight=0.8)
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="ADD", margin=4 / self.size, shape_method="CONVEX")
        bpy.ops.object.mode_set(mode="OBJECT")
        uv = np.empty(len(j.data.loops) * 2, np.float32)
        j.data.uv_layers.active.uv.foreach_get("vector", uv)
        uv = uv.reshape(-1, 2)
        uv = uv * [1, 1 - STRIP] + [0, STRIP]
        # Loops come in the order the objects were joined: active first, then the rest as they were made.
        at = 0
        order = [A[0]] + A[1:]
        sizes = [len(p["o"].data.loops) for p in order]
        assert sum(sizes) == len(uv)
        names = self._join_order(j, sizes, order)
        for p in names:
            n = len(p["o"].data.loops)
            p["uv"] = uv[at:at + n]
            at += n
        bpy.data.objects.remove(j)

    @staticmethod
    def _join_order(j, sizes, order):
        """Which part each run of the joined mesh came from, told by its corners."""
        m = j.data
        co = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get("co", co)
        lv = np.empty(len(m.loops), np.int32); m.loops.foreach_get("vertex_index", lv)
        first = co.reshape(-1, 3)[lv]
        left, at, out = list(order), 0, []
        while left:
            for p in left:
                q = p["o"].data
                n = len(q.loops)
                c = np.empty(len(q.vertices) * 3, np.float32); q.vertices.foreach_get("co", c)
                l = np.empty(n, np.int32); q.loops.foreach_get("vertex_index", l)
                if at + n <= len(first) and np.abs(first[at:at + n] - c.reshape(-1, 3)[l] * p["dense"]).max() < 1e-3:
                    out.append(p); left.remove(p); at += n
                    break
            else:
                raise RuntimeError("lost track of the joined parts")
        return out

    def _corners(self, p, o=None):
        """Triangles of a part: corner positions, normals (game frame), uv, slot."""
        o = o or p["o"]
        m = o.data
        m.calc_loop_triangles()
        nt, nl = len(m.loop_triangles), len(m.loops)
        tl = np.empty(nt * 3, np.int32); m.loop_triangles.foreach_get("loops", tl)
        tp = np.empty(nt, np.int32); m.loop_triangles.foreach_get("polygon_index", tp)
        mi = np.empty(len(m.polygons), np.int32); m.polygons.foreach_get("material_index", mi)
        lv = np.empty(nl, np.int32); m.loops.foreach_get("vertex_index", lv)
        co = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get("co", co)
        nr = np.empty(nl * 3, np.float32); m.corner_normals.foreach_get("vector", nr)
        sl = np.array([NAMES.index(k.name) for k in m.materials])[mi][tp]
        P = co.reshape(-1, 3)[lv][tl][:, [0, 2, 1]]
        N = nr.reshape(-1, 3)[tl][:, [0, 2, 1]]
        if "uv" in p and o is p["o"]:
            U = p["uv"][tl]
        elif m.uv_layers.active and p["atlas"]:
            u = np.empty(nl * 2, np.float32); m.uv_layers.active.uv.foreach_get("vector", u)
            U = u.reshape(-1, 2)[tl]
        else:
            s3 = np.repeat(sl, 3)
            U = np.column_stack([(s3 + 0.5) / PATCHES, np.full(len(s3), STRIP / 2)]).astype(np.float32)
        return P, N, U, sl

    def paint(self, ao_samples=24, ao_size=1024):
        self._hide()
        self._unwrap()
        log("unwrapped")
        for p in self.parts:       # keep the uv with the mesh, for the lighter levels
            if p["atlas"]:
                m = p["o"].data
                l = m.uv_layers.active or m.uv_layers.new(name="uv")
                l.uv.foreach_set("vector", p["uv"].astype(np.float32).ravel())
        S = self.size
        A = [p for p in self.parts if p["atlas"]]
        hit = np.full(S * S, -1, np.int32)      # triangle under each texel
        bary = np.zeros((S * S, 3), np.float32)
        allP, allN, allU, allS, part = [], [], [], [], []
        for i, p in enumerate(A):
            P, N, U, sl = self._corners(p)
            allP.append(P); allN.append(N); allU.append(U); allS.append(sl); part += [i] * len(sl)
        P, N, U, sl, part = np.concatenate(allP), np.concatenate(allN), np.concatenate(allU), np.concatenate(allS), np.array(part)
        T = (U * S).reshape(-1, 3, 2)
        for t in range(len(T)):
            a, b, c = T[t]
            x0, y0 = np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int)
            x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int)
            x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, S), min(y1, S)
            det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if abs(det) < 1e-9 or x1 <= x0 or y1 <= y0:
                continue
            X, Y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
            w1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / det
            w2 = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / det
            w0 = 1 - w1 - w2
            # A little past the edge, so the filter finds something there.
            e = -0.6 * np.sqrt(((np.roll(T[t], -1, 0) - T[t]) ** 2).sum(1).max()) / abs(det)
            k = (w0 > e) & (w1 > e) & (w2 > e)
            if not k.any():
                continue
            inside = np.minimum(np.minimum(w0, w1), w2)
            i = (np.arange(y0, y1)[:, None] * S + np.arange(x0, x1))
            old = hit[i]
            k &= (old < 0) | (inside >= 0)
            hit[i[k]] = t
            bary[i[k]] = np.column_stack([w0[k], w1[k], w2[k]])
        tex = np.nonzero(hit >= 0)[0]
        log(f"raster: {len(T)} triangles, {len(tex) / S / S:.0%} of the map used")
        h = hit[tex]
        W = bary[tex]
        tp, tn = P.reshape(-1, 3, 3)[h], N.reshape(-1, 3, 3)[h]
        Pt = np.einsum("ij,ijk->ik", W, tp)
        Nt = np.einsum("ij,ijk->ik", W, tn)
        Nt /= np.maximum(np.linalg.norm(Nt, axis=1), 1e-9)[:, None]
        # Tangents: the way u and v run over each triangle.
        e1, e2 = P.reshape(-1, 3, 3)[:, 1] - P.reshape(-1, 3, 3)[:, 0], P.reshape(-1, 3, 3)[:, 2] - P.reshape(-1, 3, 3)[:, 0]
        d1, d2 = (T[:, 1] - T[:, 0]) / S, (T[:, 2] - T[:, 0]) / S
        dt = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
        dt = np.where(np.abs(dt) < 1e-12, 1, dt)[:, None]
        Tu = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / dt
        Tv = (e2 * d1[:, :1] - e1 * d2[:, :1]) / dt
        Tt, Bt = Tu[h], Tv[h]
        Tt -= Nt * (Tt * Nt).sum(1)[:, None]; Tt /= np.maximum(np.linalg.norm(Tt, axis=1), 1e-9)[:, None]
        Bt -= Nt * (Bt * Nt).sum(1)[:, None]; Bt /= np.maximum(np.linalg.norm(Bt, axis=1), 1e-9)[:, None]
        slots, pid = sl[h], part[h]
        base = np.array([SLOTS[k][0] for k in NAMES])
        col = base[slots].copy()
        nrm = Nt.copy()
        ao_img = self._ao(ao_size, ao_samples)
        ys, xs = tex // S, tex % S
        ao = _sample(ao_img, (xs + 0.5) / S, (ys + 0.5) / S)
        from mathutils.kdtree import KDTree
        painted = np.isin(slots, [NAMES.index(k) for k in ("violet", "magenta", "ink", "deck", "galv", "white")])
        for i, p in enumerate(A):
            k = np.nonzero(pid == i)[0]
            if not len(k):
                continue
            q, n = Pt[k].astype(np.float64), nrm[k].astype(np.float64)
            if p["field"]:
                n = grad(p["field"], q, 0.004)
                n = np.where((n * Nt[k]).sum(1)[:, None] > 0.3, n, Nt[k])
            if p["detail"]:
                e = 0.0016
                H = p["detail"]
                t, b = Tt[k], Bt[k]
                gu = (H(q + t * e, n) - H(q - t * e, n)) / (2 * e)
                gv = (H(q + b * e, n) - H(q - b * e, n)) / (2 * e)
                n = n - t * np.clip(gu, -1.5, 1.5)[:, None] - b * np.clip(gv, -1.5, 1.5)[:, None]
                n /= np.linalg.norm(n, axis=1)[:, None]
                # Seams and gaps are dark at the bottom.
                ao[k] *= np.clip(1 + np.minimum(H(q, n), 0) * 110, 0.35, 1)
            nrm[k] = n
            c = Ctx()
            c.P, c.N, c.slot, c.col, c.ao = q, Nt[k], slots[k], col[k], ao[k]
            E = EDGES.get(p["o"].name)
            c.edge = np.full(len(k), 1.0)
            if E is not None and len(E) and p["wear"] > 0:
                kd = KDTree(len(E))
                for a, v in enumerate(E):
                    kd.insert(v, a)
                kd.balance()
                w = np.nonzero(painted[k])[0]
                c.edge[w] = [kd.find(v)[2] for v in q[w]]
            if p["paint"]:
                p["paint"](c)
            self._weather(c, p, painted[k])
            col[k] = c.col
        log("painted")
        nx, ny = (nrm * Tt).sum(1), (nrm * Bt).sum(1)
        M = np.zeros((S * S, 3), np.float32); M[:] = (0.5, 0.5, 1)
        C = np.zeros((S * S, 3), np.float32)
        M[tex] = np.column_stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, ao])
        C[tex] = np.clip(col, 0, 1) ** (1 / 2.2)
        full = hit >= 0
        M, C = _spread(M.reshape(S, S, 3), C.reshape(S, S, 3), full.reshape(S, S), 6)
        n = int(round(STRIP * S))
        M[:n] = (0.5, 0.5, 1)
        for i, k in enumerate(NAMES):
            C[:n, i * S // PATCHES:(i + 1) * S // PATCHES] = np.array(SLOTS[k][0]) ** (1 / 2.2)
        self.maps = M, C
        return self

    def _weather(self, c, p, painted):
        """Scuffs along the corners down to gray primer, and frost where the wind lays it."""
        P, N = c.P, c.N
        if p["wear"] > 0:
            n1 = fbm(P * 26, 11, 3)
            n2 = noise(P * [7, 7, 7], 12)
            k = step(0.022, 0.002, c.edge) * step(0.42, 0.62, n1 * 0.7 + n2 * 0.5) * p["wear"]
            chips = step(0.74, 0.80, fbm(P * 55, 15, 2)) * step(0.60, 0.80, noise(P * 2.7, 16)) * 0.5 * p["wear"]
            k = np.where(painted, np.maximum(k * 0.85, chips), 0)[:, None]
            c.col[:] = c.col * (1 - k) + np.array([0.24, 0.23, 0.26]) * k
            # Broad paint is never one color: a hair of fade and dirt.
            c.col *= (0.88 + 0.24 * fbm(P * 2.3, 21, 3))[:, None]
        f = self.frost * p["frost"]
        if f > 0:
            # A thin dusting on what faces up, thicker in the corners, and spray along the bottom.
            top = step(0.45, 0.98, N[:, 1])
            low = step(0.85, 0.1, P[:, 1] - self.ground) * 0.45
            n = fbm(P * [4, 9, 4], 31, 4)
            fine = fbm(P * 45, 33, 2)
            corner = step(0.9, 0.3, c.ao)
            k = top * (0.16 + 0.55 * step(0.42, 0.72, n) + 0.55 * corner) + low * step(0.35, 0.7, n)
            k = np.clip(k * f, 0, 0.92) * (0.72 + 0.56 * fine)
            c.col[:] = c.col * (1 - k[:, None]) + np.array([0.60, 0.64, 0.72]) * k[:, None]

    def _ao(self, size, samples):
        """Occlusion of the atlas parts among everything else, as Cycles sees it."""
        s = bpy.context.scene
        A = [p for p in self.parts if p["atlas"]]
        for p in self.parts:
            p["o"].hide_render = False
        extra = [moved(p["o"], flip=True) for p in self.parts if p["mirror"]]
        # Separate pieces are modeled at their own origin: bake each in a place of its own.
        groups = sorted({p["group"] for p in self.parts})
        shift = {g: (groups.index(g) - groups.index("body")) * 40.0 if "body" in groups else groups.index(g) * 40.0 for g in groups}
        for p in self.parts:
            p["o"].location.x = shift[p["group"]]
        for o, p in zip(extra, [p for p in self.parts if p["mirror"]]):
            o.location.x = shift[p["group"]]
        js = []
        for p in A:
            c = copy(p["o"], _name("bake"))
            l = c.data.uv_layers.active
            l.uv.foreach_set("vector", p["uv"].astype(np.float32).ravel())
            js.append(c)
            p["o"].hide_render = True
        j = join(js, "aotarget")
        mat = bpy.data.materials.new("ao"); mat.use_nodes = True
        img = bpy.data.images.new("ao", size, size); img.colorspace_settings.name = "Non-Color"
        node = mat.node_tree.nodes.new("ShaderNodeTexImage"); node.image = img
        mat.node_tree.nodes.active = node
        j.data.materials.clear(); j.data.materials.append(mat)
        if s.world is None:
            s.world = bpy.data.worlds.new("bake")
        s.world.light_settings.distance = 1.2
        s.cycles.samples = samples
        active(j)
        bpy.ops.object.bake(type="AO", use_selected_to_active=False, margin=6)
        a = pixels(img)[..., 0].copy()
        for o in extra + [j]:
            bpy.data.objects.remove(o)
        for p in self.parts:
            p["o"].hide_render = False
            p["o"].location.x = 0
        log("occlusion baked")
        return a

    # ------------------------------------------------------------ the levels

    def _vertex_ao(self, V, N, tree, rays=24, far=1.0):
        """For the parts with no texels."""
        from mathutils import Vector
        rng = np.random.default_rng(7)
        i = np.arange(rays) + 0.5
        ph, z = i * 2.399963, 1 - i / rays
        r = np.sqrt(1 - z * z)
        D = np.column_stack([np.cos(ph) * r, np.sin(ph) * r, z * 0.9 + 0.1])
        D /= np.linalg.norm(D, axis=1)[:, None]
        w = D[:, 2] / D[:, 2].sum()
        out = np.empty(len(V))
        for a in range(len(V)):
            n = N[a]
            t = np.cross(n, [0, 1, 0] if abs(n[1]) < 0.9 else [1, 0, 0]); t /= np.linalg.norm(t)
            b = np.cross(n, t)
            q = D @ np.array([t, b, n])
            o = Vector(V[a] + n * 0.012)
            s = 0.0
            for d, k in zip(q, w):
                hit = tree.ray_cast(o, Vector(d), far)
                s += k if hit[0] is None else k * min(1, hit[3] / far) ** 0.7 * 0.8
            out[a] = s
        return out

    def level(self, group, lod, ratio):
        """Streams of one group at one level: 0 full, then lighter ones."""
        P, N, U, S, AO = [], [], [], [], []
        tree = self._occluders(group)
        for p in self.parts:
            if p["group"] != group or not p["first"] <= lod <= p["far"]:
                continue
            o = p["o"]
            made = None
            n = sum(len(f.vertices) - 2 for f in o.data.polygons)
            # Up close only the heavy parts give any up.
            if ratio < 1 and (lod or n > 180):
                k = min(1, ratio * p["keep"])
                if n * k < n and n > 12:
                    made = copy(o, _name("lod"))
                    a = made.data.uv_layers.active
                    modify(made, "TRIANGULATE")
                    modify(made, "DECIMATE", ratio=max(k, 8 / n))
                    made.data.shade_smooth()
                    made.data.set_sharp_from_angle(angle=np.radians(52 if lod else 42))
                    o = made
            v, n, u, s = self._corners(p, o)
            n = np.where(np.linalg.norm(n, axis=1)[:, None] > 0.5, n, [0.0, 1.0, 0.0])
            key = np.column_stack([np.round(v * 5000), np.round(n * 60)]).astype(np.int64)
            if p["atlas"]:
                a = np.ones(len(v))
            else:
                _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
                a = self._vertex_ao(v[first], n[first], tree)[back.ravel()]
            sides = [(v, n, u)]
            if p["mirror"]:
                m = np.arange(len(v)).reshape(-1, 3)[:, [0, 2, 1]].ravel()
                sides.append((v[m] * [-1, 1, 1], n[m] * [-1, 1, 1], u[m]))
                a = np.concatenate([a, a[m]])
                s = np.concatenate([s, s])
            for q in sides:
                P.append(q[0]); N.append(q[1]); U.append(q[2])
            S.append(s); AO.append(a)
            if made:
                bpy.data.objects.remove(made)
        P, N, U, S, AO = (np.concatenate(k) for k in (P, N, U, S, AO))
        N = np.where(np.linalg.norm(N, axis=1)[:, None] > 0.5, N, [0.0, 1.0, 0.0])
        if lod:
            # A corner the reduction left facing away from its own triangle takes the triangle's normal.
            t = P.reshape(-1, 3, 3)
            f = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
            f /= np.maximum(np.linalg.norm(f, axis=1), 1e-12)[:, None]
            m = N.reshape(-1, 3, 3)
            f *= np.sign((f * m.sum(1)).sum(1))[:, None]
            m = np.where(((m * f[:, None]).sum(2) < 0.05)[..., None], f[:, None], m)
            N = m.reshape(-1, 3)
            N = np.where(np.linalg.norm(N, axis=1)[:, None] > 0.5, N, [0.0, 1.0, 0.0])
        T = np.array([[SLOTS[k][1], SLOTS[k][2], SLOTS[k][3]] for k in NAMES])
        mat = np.column_stack([T[np.repeat(S, 3)], np.clip(AO, 0, 1)])
        # Told apart no finer than can be seen: near by, two degrees between normals; farther off, six.
        key = np.column_stack([np.round(P * 5000), np.round(N * (10 if lod else 30)), np.round(U * 6000), np.round(mat * 24)]).astype(np.int64)
        _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
        tri = back.ravel().reshape(-1, 3)
        tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
        if lod:                 # and what the reduction left as thin as a hair is dropped
            e = P[first][tri]
            long = np.max([np.linalg.norm(e[:, i] - e[:, i - 1], axis=1) for i in range(3)], axis=0)
            tri = tri[np.linalg.norm(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]), axis=1) > (0.0003 if lod == 1 else 0.002) * long]
        # Slivers left by the reduction may lie over on their backs: the normals say which way is out.
        p, n = P[first], N[first]
        d = (np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]) * n[tri].sum(1)).sum(1)
        over = d < 0 if (d > 0).mean() > 0.5 else d > 0
        tri[over] = tri[over][:, [0, 2, 1]]
        first, tri = _cache_order(first, tri)
        # The game's winding: npart's meshes are built in Blender's mirrored frame.
        return {"position": P[first].astype(np.float32), "normal": N[first].astype(np.float32), "uv": U[first].astype(np.float32),
                "mat": mat[first].astype(np.float32), "index": tri.ravel().astype(np.uint32)}

    def save(self, levels, meta=None, quality=58):
        """`levels`: {part name: (group, lod, ratio)}, or a list of (group, lod, ratio, (x, y, z), side) to put together in one piece."""
        parts = {}
        for name, what in levels.items():
            parts[name] = self.level(*what) if isinstance(what, tuple) else _join([(self.level(*w[:3]), *w[3:]) for w in what])
        log("levels", {k: len(v["index"]) // 3 for k, v in parts.items()})
        # Roughness, metal and emission come from the slot: one byte says which of the few there are, one is the occlusion.
        T = np.unique(np.array([v[1:] for v in SLOTS.values()], np.float32), axis=0)
        out = {}
        for k, v in parts.items():
            m = v["mat"]
            out[k] = {a: b for a, b in v.items() if a != "mat"}
            out[k]["kind"] = np.column_stack([((m[:, None, :3] - T[None]) ** 2).sum(2).argmin(1), np.round(m[:, 3] * 255)]).astype(np.uint8)
        slim(export(self.name, out, {**(meta or {}), "mats": np.round(T.astype(float), 4).tolist()}, small=("normal",)))
        M, C = self.maps
        save_image(np.dstack([M, np.ones(M.shape[:2], np.float32)]), self.name, quality)
        if self.paint_size != self.size:
            k = self.size // self.paint_size
            C = C.reshape(self.paint_size, k, self.paint_size, k, 3).mean((1, 3))
        save_image(np.dstack([C, np.ones(C.shape[:2], np.float32)]), self.name + "-paint", quality)
        return parts

    # -------------------------------------------------------------- pictures

    def show(self, parts, path, at, views, size=(760, 560), lens=60, samples=20, ground=0.0, extra=(), night=False):
        """The exported parts with their maps on, by the kit's preview light."""
        for o in list(bpy.data.objects):
            o.hide_render = True
        M, C = self.maps
        ims = []
        for a, n, space in ((M, "n", "Non-Color"), (C, "c", "sRGB")):
            im = bpy.data.images.new(self.name + n, a.shape[1], a.shape[0], float_buffer=True)
            im.colorspace_settings.name = "Non-Color"
            im.pixels.foreach_set(np.dstack([a if n == "n" else a ** 2.2, np.ones(a.shape[:2])]).astype(np.float32).ravel())
            ims.append(im)
        made = []
        for q, off in [(p, None) for p in parts] + [(p, o) for p, o in extra]:
            v = q["position"]
            tri = q["index"].reshape(-1, 3)
            for x in (off if off is not None else [None]):
                w = v if x is None else v @ x[:3, :3] + x[3, :3]
                o = mesh(_name("show"), w, tri)
                m = o.data
                l = np.empty(len(m.loops), np.int32); m.loops.foreach_get("vertex_index", l)
                m.uv_layers.new(name="uv").uv.foreach_set("vector", q["uv"][l].ravel())
                nn = q["normal"] if x is None else q["normal"] @ x[:3, :3]
                m.normals_split_custom_set_from_vertices(nn[:, [0, 2, 1]].tolist())
                a = m.color_attributes.new("mat", "FLOAT_COLOR", "POINT")
                a.data.foreach_set("color", q["mat"].astype(np.float32).ravel())
                m.materials.append(self._look(ims))
                made.append(o)
        preview(path, at, views, size, lens, samples, ground)
        for o in made:
            bpy.data.objects.remove(o)
        for o in bpy.data.objects:
            o.hide_render = False

    def _look(self, ims):
        k = bpy.data.materials.get("look_" + self.name)
        if k:
            return k
        k = bpy.data.materials.new("look_" + self.name)
        k.use_nodes = True
        n, l = k.node_tree.nodes, k.node_tree.links
        b = n["Principled BSDF"]
        t, c = n.new("ShaderNodeTexImage"), n.new("ShaderNodeTexImage")
        t.image, c.image = ims
        sep = n.new("ShaderNodeSeparateColor"); l.new(t.outputs[0], sep.inputs[0])
        com = n.new("ShaderNodeCombineColor"); com.inputs[2].default_value = 1
        l.new(sep.outputs[0], com.inputs[0]); l.new(sep.outputs[1], com.inputs[1])
        nm = n.new("ShaderNodeNormalMap"); l.new(com.outputs[0], nm.inputs["Color"]); l.new(nm.outputs[0], b.inputs["Normal"])
        a = n.new("ShaderNodeAttribute"); a.attribute_name = "mat"
        s2 = n.new("ShaderNodeSeparateColor"); l.new(a.outputs["Color"], s2.inputs[0])
        l.new(s2.outputs[0], b.inputs["Roughness"]); l.new(s2.outputs[1], b.inputs["Metallic"])
        l.new(c.outputs[0], b.inputs["Base Color"])
        l.new(c.outputs[0], b.inputs["Emission Color"])
        g = n.new("ShaderNodeMath"); g.operation = "GREATER_THAN"; g.inputs[1].default_value = 0.5
        l.new(s2.outputs[2], g.inputs[0])
        h = n.new("ShaderNodeMath"); h.operation = "MULTIPLY"; h.inputs[1].default_value = 0.8
        l.new(g.outputs[0], h.inputs[0]); l.new(h.outputs[0], b.inputs["Emission Strength"])
        return k


def slim(path):
    """Six figures are enough for the header's numbers; json writes seventeen."""
    b = open(path, "rb").read()
    n = int.from_bytes(b[4:8], "little")
    j = json.loads(b[8:8 + n], parse_float=lambda s: float(f"{float(s):.6g}"))
    j = json.dumps(j, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    with open(path, "wb") as f:
        f.write(b[:4] + len(j).to_bytes(4, "little") + j + b[8 + n:])


def _cache_order(first, tri):
    """Vertices in the order the triangles first use them: kinder to the GPU's cache, and to gzip."""
    u, i = np.unique(tri.ravel(), return_index=True)
    order = u[np.argsort(i)]
    new = np.full(len(first), -1, np.int64); new[order] = np.arange(len(order))
    return first[order], new[tri]


def _sample(img, u, v):
    h, w = img.shape
    x, y = np.clip(u * w - 0.5, 0, w - 1.001), np.clip(v * h - 0.5, 0, h - 1.001)
    i, j = x.astype(int), y.astype(int)
    fx, fy = x - i, y - j
    return (img[j, i] * (1 - fx) + img[j, i + 1] * fx) * (1 - fy) + (img[j + 1, i] * (1 - fx) + img[j + 1, i + 1] * fx) * fy


def _spread(M, C, full, n):
    """Grow the islands by n texels, so the smaller mips do not bleed."""
    for _ in range(n):
        w = np.zeros(full.shape, np.float32)
        m, c = np.zeros_like(M), np.zeros_like(C)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            f = np.roll(full, (dy, dx), (0, 1))
            w += f
            m += np.roll(M, (dy, dx), (0, 1)) * f[..., None]
            c += np.roll(C, (dy, dx), (0, 1)) * f[..., None]
        k = ~full & (w > 0)
        M[k] = m[k] / w[k][:, None]; C[k] = c[k] / w[k][:, None]
        full = full | k
    return M, C


def draft(objs, path, at, views, size=(760, 560), lens=60, samples=16, ground=0.0):
    """Shapes only, in their slot colors: for finding the big forms."""
    for o in bpy.data.objects:
        o.hide_render = o not in objs
    preview(path, at, views, size, lens, samples, ground)


def _join(pieces):
    """Several parts as one: [(streams, (x, y, z), side)], turned over in x where `side` is -1."""
    out, n = {k: [] for k in ("position", "normal", "uv", "mat", "index")}, 0
    for q, at, side in pieces:
        out["position"].append(q["position"] * [side, 1, 1] + at)
        out["normal"].append(q["normal"] * [side, 1, 1])
        out["uv"].append(q["uv"]); out["mat"].append(q["mat"])
        i = q["index"].reshape(-1, 3)
        out["index"].append((i if side > 0 else i[:, [0, 2, 1]]).ravel() + n)
        n += len(q["position"])
    return {k: np.concatenate(v).astype(np.uint32 if k == "index" else np.float32) for k, v in out.items()}
