"""Mesh tools for the light models: patches laid on cloth, tubes, open edges turned in, clean color borders, texel detail."""
from garment import *
import npart
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def fans(faces):
    """Triangles of a mixed bag of faces, and which face each came from."""
    out, src = [], []
    for i, q in enumerate(faces):
        q = [int(k) for k in q if k >= 0]
        for k in range(1, len(q) - 1):
            out.append([q[0], q[k], q[k + 1]]); src.append(i)
    return out, np.array(src)


def mesh(name, verts, faces):
    """npart's, for faces with different numbers of corners too."""
    return npart.mesh(name, verts, faces if len({len(q) for q in faces}) == 1 else fans(faces)[0])


def tree(d):
    """Rays against a dense piece (arrays, game frame)."""
    f = [[int(i) for i in q if i >= 0] for q in d["f"]]
    return BVHTree.FromPolygons([tuple(p) for p in np.asarray(d["v"], float)], f)


def hit(t, p, d, far=.5):
    r = t.ray_cast(Vector(p), Vector(d), far)
    return None if r[0] is None else (np.array(r[0]), np.array(r[1]), r[3])


def blur(a, n):
    for _ in range(n):
        b = np.pad(a, 1, mode="edge")
        a = (b[1:-1, 1:-1] * 2 + b[:-2, 1:-1] + b[2:, 1:-1] + b[1:-1, :-2] + b[1:-1, 2:]) / 6
    return a


def patch(t, at, normal, up, size, thick, grid, stiff=.5, height=None, corner=.15, sink=.004, bend=None):
    """
    A piece of cloth laid on another: a flap, a pocket, a strap. It is a
    grid projected along -normal onto `t` from around `at`; `stiff` is how
    much it bridges the folds under it. `height(a, b)` adds to the thickness,
    a and b in meters from the middle; `bend(a, b)` moves points in the plane.
    Returns v, f: the top and a skirt that goes into the cloth.
    """
    n = K.unit(normal)
    v = K.unit(np.asarray(up, float) - n * np.dot(up, n))
    u = np.cross(v, n)
    w, h = size
    nu, nv = grid
    a, b = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(-1, 1, nv), indexing="ij")
    # Round the corners off.
    k = 1 - corner * np.maximum(np.abs(a) * np.abs(b), 0) ** 6
    A, B = a * w / 2 * k, b * h / 2 * k
    if bend:
        A, B = bend(A, B)
    O = np.asarray(at, float) + A[..., None] * u + B[..., None] * v
    dep = np.full(A.shape, np.nan)
    for i in range(nu):
        for j in range(nv):
            r = hit(t, O[i, j] + n * .12, -n, .30)
            if r:
                dep[i, j] = r[2]
    bad = np.isnan(dep)
    dep[bad] = np.nanmedian(dep)
    m = max(1, int(stiff * max(nu, nv) ** 1.3 / 2))
    s = blur(dep, m)
    top = np.minimum(dep, s * stiff + dep * (1 - stiff))
    T = thick + (height(A, B) if height else 0)
    P = O + n * (.12 - top + T)[..., None]
    base = O + n * (.12 - dep - sink)[..., None]
    v_, f = list(P.reshape(-1, 3)), []
    I = lambda i, j: i * nv + j
    for i in range(nu - 1):
        for j in range(nv - 1):
            f.append([I(i, j), I(i + 1, j), I(i + 1, j + 1), I(i, j + 1)])
    rim = [(i, 0) for i in range(nu)] + [(nu - 1, j) for j in range(1, nv)] + [(i, nv - 1) for i in range(nu - 2, -1, -1)] + [(0, j) for j in range(nv - 2, 0, -1)]
    o = len(v_)
    v_ += [base[r] for r in rim]
    for i in range(len(rim)):
        j = (i + 1) % len(rim)
        f.append([I(*rim[i]), o + i, o + j, I(*rim[j])])
    return np.array(v_), f


def rounded(w, h, r, t):
    """Height that rolls off to -t over the last r meters."""
    def g(A, B):
        e = np.minimum(w / 2 - np.abs(A), h / 2 - np.abs(B))
        q = np.clip(1 - e / r, 0, 1)
        return -t * (1 - np.sqrt(np.maximum(1 - q * q, 0)))
    return g


def tube(path, r, sides=5, cap=True):
    """A cord along points."""
    p = np.asarray(path, float)
    r = np.broadcast_to(r, len(p))
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    ref = np.array([0, 0, 1.0]) if abs(t[0][2]) < .8 else np.array([1.0, 0, 0])
    v, f = [], []
    x = np.cross(t[0], ref)
    for i in range(len(p)):
        x = x - t[i] * (x @ t[i]); x /= np.linalg.norm(x)
        y = np.cross(t[i], x)
        for k in range(sides):
            a = k / sides * 2 * np.pi
            v.append(p[i] + (x * np.cos(a) + y * np.sin(a)) * r[i])
    for i in range(len(p) - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            f.append([a, b, b + sides, a + sides])
    if cap:
        f.append(list(range(sides))[::-1])
        f.append([(len(p) - 1) * sides + k for k in range(sides)])
    return np.array(v), f


def merge(*parts):
    v, f, tag, o = [], [], [], 0
    for i, (a, b) in enumerate(parts):
        v.append(np.asarray(a, float)); f += [[int(k) + o for k in q] for q in b]
        tag += [i] * len(b); o += len(a)
    return np.concatenate(v), f, np.array(tag)


def turn_in(o, planes, rim=.005, depth=.03, narrow=.004):
    """Fold every open edge that lies on one of `planes` to the inside, so the cloth has a thickness and a lining."""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data)
    for p, n in planes:
        p, n = np.asarray(p, float)[[0, 2, 1]], np.asarray(n, float)[[0, 2, 1]]
        n = n / np.linalg.norm(n)
        ed = [e for e in b.edges if e.is_boundary and all(abs((np.array(v.co) - p) @ n) < .006 for v in e.verts)]
        if not ed:
            print("turn_in: nothing at", p); continue
        c = np.mean([np.array(v.co) for e in ed for v in e.verts], axis=0)
        for inward, down in ((rim, .0015), (narrow, depth)):
            g = bmesh.ops.extrude_edge_only(b, edges=ed)["geom"]
            vs = [x for x in g if isinstance(x, bmesh.types.BMVert)]
            ed = [x for x in g if isinstance(x, bmesh.types.BMEdge)]
            for v in vs:
                q = np.array(v.co); r = c - q; r -= n * (r @ n); r /= max(np.linalg.norm(r), 1e-6)
                v.co = q + r * inward - n * down
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(o.data); b.free()
    o.data.shade_smooth()
    return o


def seams(o, labels, margin=.006, straight=None):
    """Unwrap with a seam wherever two faces have different labels."""
    m = o.data
    import bmesh
    b = bmesh.new(); b.from_mesh(m); b.faces.ensure_lookup_table()
    for e in b.edges:
        e.seam = len(e.link_faces) != 2 or labels[e.link_faces[0].index] != labels[e.link_faces[1].index]
    b.to_mesh(m); b.free()
    active(o)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=margin)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=margin, rotate=True, scale=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def centers(o):
    m = o.data
    c = np.empty(len(m.polygons) * 3, np.float32); m.polygons.foreach_get("center", c)
    n = np.empty(len(m.polygons) * 3, np.float32); m.polygons.foreach_get("normal", n)
    s = [0, 2, 1]
    return c.reshape(-1, 3)[:, s].astype(float), n.reshape(-1, 3)[:, s].astype(float)


def lines(g, fs, within, slot, near=None):
    """
    Shapes finer than the triangles: split along each straight line f = 0 of
    `fs`, then give the triangles whose middle is `within` the material.
    `near` keeps the splitting to the triangles it is true for.
    """
    for f in fs:
        g = cut(g, f, None, .0006, near)
    t = g["index"].reshape(-1, 3)
    c = g["position"][t].mean(axis=1)
    g["tri"] = np.where(within(c), slot, g["tri"])
    return g


def cut(g, f, slot, snap=.0012, near=None):
    """
    Give the inside of f(P) < 0 its own material, splitting triangles along
    the line f = 0 so the border is clean. g is a dict of position, normal,
    uv, index and tri (one slot per triangle).
    """
    P, N, T = [g[k].astype(float) for k in ("position", "normal", "uv")]
    d = f(P)
    d = np.where(np.abs(d) < snap, 0, d)
    V = {"position": list(P), "normal": list(N), "uv": list(T)}
    made, idx, tri = {}, [], []
    T3 = g["index"].reshape(-1, 3)
    # Away from `near` only edges shared with a split neighbor are split, so no gap opens.
    here = near(P[T3].mean(axis=1)) if near else np.ones(len(T3), bool)
    key = lambda a, b: (min(a, b), max(a, b))
    open_ = {key(int(t[i]), int(t[(i + 1) % 3])) for t in T3[here] for i in range(3)} if near else None

    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in made:
            t = d[a] / (d[a] - d[b])
            made[k] = len(V["position"])
            V["position"].append(P[a] + (P[b] - P[a]) * t)
            n = N[a] + (N[b] - N[a]) * t
            V["normal"].append(n / np.linalg.norm(n))
            V["uv"].append(T[a] + (T[b] - T[a]) * t)
        return made[k]
    for (a, b, c), s, on in zip(T3, g["tri"], here):
        q = [int(a), int(b), int(c)]
        if not on:
            e = [i for i in range(3) if key(q[i], q[(i + 1) % 3]) in open_ and np.sign(d[q[i]]) * np.sign(d[q[(i + 1) % 3]]) < 0]
            if not e:
                idx.append(q); tri.append(s); continue
            ring = []
            for i in range(3):
                ring.append(q[i])
                if i in e:
                    ring.append(mid(q[i], q[(i + 1) % 3]))
            k = ring.index(mid(q[e[0]], q[(e[0] + 1) % 3]))
            ring = ring[k:] + ring[:k]
            for i in range(1, len(ring) - 1):
                idx.append([ring[0], ring[i], ring[i + 1]]); tri.append(s)
            continue
        s0 = np.sign(d[q])
        if (s0 >= 0).all() or (s0 <= 0).all():
            idx.append(q); tri.append(slot if s0.min() < 0 and slot is not None else s); continue
        poly = {1: [], -1: []}
        for i in range(3):
            i0, i1 = q[i], q[(i + 1) % 3]
            for side in (1, -1):
                if np.sign(d[i0]) in (side, 0):
                    poly[side].append(i0)
            if np.sign(d[i0]) * np.sign(d[i1]) < 0:
                m = mid(i0, i1)
                poly[1].append(m); poly[-1].append(m)
        for side in (1, -1):
            p = poly[side]
            for i in range(1, len(p) - 1):
                idx.append([p[0], p[i], p[i + 1]]); tri.append(slot if side < 0 and slot is not None else s)
    return {**{k: np.array(v) for k, v in V.items()}, "index": np.array(idx).ravel(), "tri": np.array(tri)}


def join_arrays(*gs):
    out = {k: [] for k in gs[0]}
    o = 0
    for g in gs:
        for k in out:
            out[k].append(g[k] + o if k == "index" else g[k])
        o += len(g["position"])
    return {k: np.concatenate(v) for k, v in out.items()}


def split_slots(g):
    """One material per vertex: vertices on a border are doubled. Adds `slot`, drops `tri`."""
    key = g["index"].astype(np.int64) * 64 + np.repeat(g["tri"], 3)
    u, back = np.unique(key, return_inverse=True)
    src = u // 64
    out = {k: v[src] for k, v in g.items() if k not in ("index", "tri")}
    out["slot"] = (u % 64).astype(float)
    out["index"] = back.ravel()
    return out


def raster(uv, idx, size, values):
    """Interpolate per-vertex `values` (n, k) over UV space. Returns (size, size, k) and a mask, bottom row first."""
    img = np.zeros((size, size, values.shape[1]), np.float32)
    ok = np.zeros((size, size), bool)
    px = uv * size - .5
    for t in idx.reshape(-1, 3):
        p = px[t]
        lo = np.maximum(np.floor(p.min(axis=0)).astype(int), 0)
        hi = np.minimum(np.ceil(p.max(axis=0)).astype(int) + 1, size)
        if (hi <= lo).any():
            continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
        a, b, c = p
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        l0 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den
        l1 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den
        l2 = 1 - l0 - l1
        m = (l0 >= -.02) & (l1 >= -.02) & (l2 >= -.02)
        if m.any():
            v = values[t]
            img[y[m], x[m]] = l0[m][:, None] * v[0] + l1[m][:, None] * v[1] + l2[m][:, None] * v[2]
            ok[y[m], x[m]] = True
    return img, ok
