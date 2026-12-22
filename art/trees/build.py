"""
The boughs of the forest: four branches, each modeled with every twig and
needle and its load of snow, then photographed from above and from below into
two maps that the game bends over its cards (game/src/shaders/lib/treeInstance.wgsl).

    blender -b --factory-startup -t 3 -P art/trees/build.py -- [--small]

A bough lies along +z from the trunk (z 0) to its tip (z 1), x across, y up.
Lengths are shares of the bough's length. Kinds, left to right in the maps:

    0 loaded    one heavy pillow with lobes, needles only round the edge
    1 laden     snow along the stem and the fingers, needles between them
    2 dusted    mostly needles, snow in the forks
    3 bare      dead wood with a line of snow, for snags and old lower limbs

Bottom row of the maps: seen from above. Top row: from below, turned over so
both rows share one x.

    trees-form.webp     normal x, normal along, occlusion
    trees-stuff.webp    snow, cover (alpha), tone
"""
import os, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "lib"))
from npart import *

SMALL = "--small" in args()
CW, CH = (256, 384) if SMALL else (512, 768)
#: The part of the plane a cell shows: x -HALF..HALF, z Z0..Z1.
HALF, Z0, Z1 = 0.36, -0.04, 1.04
t0 = time.time()

KINDS = [
    # reach: half-width; gap: between fingers; pillow: snow radius; cover: how far
    # out a finger the snow runs; melt: how much neighbors run together;
    # patchy: how unevenly the fingers are loaded, some of them not at all.
    dict(seed=3, reach=0.330, gap=0.118, pillow=0.064, cover=0.80, melt=0.052, patchy=0.25, needles=1.0),
    dict(seed=8, reach=0.335, gap=0.112, pillow=0.049, cover=0.78, melt=0.040, patchy=0.55, needles=1.0),
    dict(seed=21, reach=0.330, gap=0.108, pillow=0.034, cover=0.64, melt=0.030, patchy=0.95, needles=1.0),
    dict(seed=34, reach=0.270, gap=0.115, pillow=0.011, cover=0.70, melt=0.006, patchy=0.3, needles=0.0),
]


def spade(z, reach):
    """Half-width of a bough at z: full a third of the way out, a point at the tip."""
    z = np.clip(z, 0, 1)
    return reach * np.clip((z + 0.10) / 0.34, 0, 1) ** 0.75 * np.clip((1.02 - z) / 0.70, 0, 1) ** 0.72


def skeleton(k, r):
    """The stem and its fingers: a list of (points, radius, order)."""
    zs = np.linspace(-0.02, 1.0, 15)
    wob = np.cumsum(r.normal(0, 0.004, 15))
    stem = np.column_stack([wob - np.linspace(0, wob[-1], 15), 0 * zs, zs])
    limbs = [(stem, 0.013, 0)]
    z, side = 0.05, 1
    while z < 0.955:
        zz = z + r.uniform(-0.012, 0.012)
        w = spade(zz + 0.05, k["reach"]) * r.uniform(0.74, 1.10)
        L = w * 1.36 + 0.02
        a0 = np.radians(r.uniform(50, 60))
        t = np.linspace(0, 1, 8)
        a = a0 * (1 - 0.40 * t)                       # curls forward toward the tip
        step = L / 7
        x = np.concatenate([[0], np.cumsum(np.sin(a[:-1]) * step)])
        d = np.concatenate([[0], np.cumsum(np.cos(a[:-1]) * step)])
        y = -0.10 * L * t ** 2 + r.uniform(-0.006, 0.006)
        root = np.array([np.interp(zz, zs, stem[:, 0]), 0, zz])
        f = root + np.column_stack([side * x, y, d])
        over = f[:, 2] > 1.02
        f[over, 2] = 1.02
        limbs.append((f, 0.007, 1))
        if k["needles"] or r.random() < 0.7:
            # Side twigs, longest near the middle of the finger.
            n = max(2, int(L / 0.030)) if k["needles"] else 2
            for i in range(n):
                s = (i + 0.7) / (n + 0.6)
                p = np.array([np.interp(s, t, f[:, c]) for c in range(3)])
                fa = np.interp(s, t, a)
                for q in (1, -1):
                    if r.random() < 0.10: continue
                    l2 = (0.052 * min(1, L / 0.25)) * (1 - 0.60 * s) * r.uniform(0.75, 1.2) + 0.010
                    b = fa + q * np.radians(r.uniform(38, 52))
                    e = p + np.array([side * np.sin(b) * l2, -0.010 - 0.012 * r.random(), np.cos(b) * l2])
                    limbs.append((np.linspace(p, e, 4), 0.004, 2))
        side = -side
        if side == 1: z += k["gap"] * (1.0 if z < 0.7 else 0.8)
        else: z += 0.004
    return limbs


def tubes(limbs, flare=1.0):
    V, F, N, T = [], [], [], []
    n = 0
    for P, r0, order in limbs:
        d = np.gradient(P, axis=0)
        d /= np.linalg.norm(d, axis=1)[:, None]
        u = np.cross(d, [0, 1, 0]); u /= np.linalg.norm(u, axis=1)[:, None]
        v = np.cross(u, d)
        m = len(P)
        rad = r0 * flare * (1 - 0.7 * np.linspace(0, 1, m))
        for j in range(6):
            a = j / 6 * 2 * np.pi
            nn = np.cos(a) * u + np.sin(a) * v
            V.append(P + nn * rad[:, None]); N.append(nn)
            T.append(np.full(m, 0.25))
        for j in range(6):
            for i in range(m - 1):
                a, b = n + j * m + i, n + (j + 1) % 6 * m + i
                F.append((a, b, b + 1, a + 1))
        n += 6 * m
    return np.vstack(V), F, np.vstack(N), np.concatenate(T)


def needles(limbs, r):
    """Chunky blades all round each twig, leaning toward its tip: a painter's strokes."""
    V, N, T = [], [], []
    for P, _, order in limbs:
        if order == 0: P = P[2:]
        seg = np.linalg.norm(np.diff(P, axis=0), axis=1).sum()
        n = max(6, int(seg / 0.0026))
        s = (np.arange(n) + r.random(n)) / n
        t = np.linspace(0, 1, len(P))
        base = np.column_stack([np.interp(s, t, P[:, c]) for c in range(3)])
        d = np.column_stack([np.interp(s, t, np.gradient(P[:, c])) for c in range(3)])
        d /= np.linalg.norm(d, axis=1)[:, None]
        u = np.cross(d, [0, 1, 0]); u /= np.linalg.norm(u, axis=1)[:, None]
        v = np.cross(u, d)
        a = r.random(n) * 2 * np.pi
        # Most needles lie out to the sides, as on a fir.
        a = a - 0.28 * np.sin(2 * a)
        out = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v * 0.75
        L = r.uniform(0.026, 0.040, n) * (1 - 0.35 * s ** 3)
        tip = base + (d * 0.72 + out * 0.80) * L[:, None]
        wide = np.cross(tip - base, [0, 1, 0]); wide /= np.maximum(np.linalg.norm(wide, axis=1), 1e-6)[:, None]
        w = 0.0030
        mid = base * 0.55 + tip * 0.45
        quad = np.stack([base, mid + wide * w, tip, mid - wide * w], 1)
        V.append(quad.reshape(-1, 3))
        nn = out * 0.9 + np.array([0, 0.35, 0]) + wide * 0.0
        nn /= np.linalg.norm(nn, axis=1)[:, None]
        N.append(np.repeat(nn, 4, 0))
        twig = r.uniform(-0.10, 0.10)
        tone = 0.42 + twig + r.uniform(-0.10, 0.10, n) + 0.16 * s
        T.append(np.column_stack([tone - 0.16, tone, tone + 0.24, tone]).ravel())
    V, N, T = np.vstack(V), np.vstack(N), np.concatenate(T)
    F = np.arange(len(V)).reshape(-1, 4)
    return V, F, N, np.clip(T, 0, 1)


def pillow(k, limbs, r):
    """The snow: fat capsules along the stem and fingers, run together."""
    caps = []
    for P, _, order in limbs:
        if order == 2: continue
        if order == 0:
            zs = P[:, 2]
            m = (zs > -0.01) & (zs < 0.60 + 0.34 * k["cover"])
            Q = P[m]
            s = np.linspace(0, 1, len(Q))
            R = k["pillow"] * 1.12 * (1 - 0.55 * s ** 2) * np.clip(0.55 + 2.2 * s, 0, 1)
        else:
            s = np.linspace(0, 1, 6)
            held = 1 - k["patchy"] * r.random()
            if held < 0.45: continue
            Q = np.column_stack([np.interp(s * k["cover"] * held * r.uniform(0.88, 1.08), np.linspace(0, 1, len(P)), P[:, c]) for c in range(3)])
            size = np.linalg.norm(P[-1] - P[0]) / 0.40
            R = k["pillow"] * (0.50 + 0.50 * min(1, size)) * (1.0 - 0.45 * s ** 2) * r.uniform(0.85, 1.15) * (0.6 + 0.4 * held)
        for i in range(len(Q) - 1):
            caps.append((Q[i], Q[i + 1], R[i], R[i + 1]))

    lumps = [(r.uniform(-0.2, 0.2), r.uniform(0.1, 0.85), r.uniform(0.05, 0.10), r.uniform(-1, 1)) for _ in range(14)]

    def field(P):
        d = np.full(len(P), 9.0)
        lift = np.array([0, 0.012, 0])
        for a, b, ra, rb in caps:
            lo, hi = np.minimum(a, b) - ra - 0.07, np.maximum(a, b) + ra + 0.07
            m = np.all((P > lo) & (P < hi), axis=1)
            if not m.any(): continue
            q = P[m]
            c = capsule(q, a + lift + [0, ra * 0.35, 0], b + lift + [0, rb * 0.35, 0], ra, rb)
            d[m] = smin(d[m], c, k["melt"])
        # Settled unevenly: broad swells, so the fingers do not read as ribs.
        for x, z, w, h in lumps:
            d -= 0.30 * k["pillow"] * h * np.exp(-((P[:, 0] - x) ** 2 + (P[:, 2] - z) ** 2) / (2 * w * w))
        # Flat underneath, where it lies on the needles.
        return smax(d, 0.004 - P[:, 1] - 0.10 * (P[:, 0] ** 2) / 0.1, 0.012)
    o = sculpt("snow", field, (-0.40, -0.05, -0.08), (0.40, 0.17, 1.08), 0.0055 if SMALL else 0.0042)
    modify(o, "SMOOTH", factor=0.5, iterations=4)
    return o


def attributes(o, normal, tone, snow):
    """What the camera reads off the model: its shading normal, tone, snow."""
    m = o.data
    a = m.color_attributes.new("nrm", "FLOAT_COLOR", "POINT")
    c = np.ones((len(m.vertices), 4), np.float32)
    c[:, :3] = normal * 0.5 + 0.5
    a.data.foreach_set("color", c.ravel())
    b = m.color_attributes.new("stuff", "FLOAT_COLOR", "POINT")
    c = np.ones((len(m.vertices), 4), np.float32)
    c[:, 0], c[:, 1] = snow, tone
    b.data.foreach_set("color", c.ravel())


def raw(name, V, F):
    """A mesh as it is, without `mesh()` turning blades round."""
    m = bpy.data.meshes.new(name)
    V = np.asarray(V, np.float32)[:, [0, 2, 1]]
    F = np.asarray(F, np.int32)
    m.vertices.add(len(V)); m.vertices.foreach_set("co", V.ravel())
    m.loops.add(F.size); m.loops.foreach_set("vertex_index", F.ravel())
    m.polygons.add(len(F)); m.polygons.foreach_set("loop_start", np.arange(0, F.size, 4))
    m.update(calc_edges=True)
    o = bpy.data.objects.new(name, m)
    bpy.context.collection.objects.link(o)
    return o


def lens():
    """A material that shows the attributes as light, one set at a time."""
    m = bpy.data.materials.new("lens")
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    out, em = n.new("ShaderNodeOutputMaterial"), n.new("ShaderNodeEmission")
    l.new(em.outputs[0], out.inputs[0])
    nrm = n.new("ShaderNodeVertexColor"); nrm.layer_name = "nrm"
    st = n.new("ShaderNodeVertexColor"); st.layer_name = "stuff"
    ao = n.new("ShaderNodeAmbientOcclusion"); ao.samples = 8; ao.inputs["Distance"].default_value = 0.10
    sep, com = n.new("ShaderNodeSeparateColor"), n.new("ShaderNodeCombineColor")
    l.new(st.outputs[0], sep.inputs[0])
    l.new(sep.outputs[0], com.inputs[0]); l.new(sep.outputs[1], com.inputs[1]); l.new(ao.outputs[1], com.inputs[2])

    def show(what):
        l.new({"normal": nrm.outputs[0], "stuff": com.outputs[0]}[what], em.inputs[0])
    return m, show


def shoot(top):
    """One orthographic picture of the plane, (h, w, 4), from above or below."""
    s = bpy.context.scene
    cam = s.camera
    mid = (Z0 + Z1) / 2
    cam.location = (0, mid, 2 if top else -2)
    cam.rotation_euler = (0, 0, 0) if top else (np.pi, 0, 0)
    path = os.path.join(SCRATCH, "shot.exr")
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    a = pixels(img).copy()
    bpy.data.images.remove(img)
    os.remove(path)
    return a if top else a[::-1]


def fill(rgb, a):
    """Spread the colors of covered texels outward, so mips and edges stay clean."""
    w = a[..., None].copy()
    c = rgb * w
    levels = [(c, w)]
    while min(c.shape[:2]) > 3:
        h, k = c.shape[0] // 2 * 2, c.shape[1] // 2 * 2
        q = lambda m: (m[0:h:2, 0:k:2] + m[1:h:2, 0:k:2] + m[0:h:2, 1:k:2] + m[1:h:2, 1:k:2]) / 4
        c, w = q(c), q(w)
        levels.append((c, w))
    out = levels[-1][0] / np.maximum(levels[-1][1], 1e-5)
    for c, w in levels[-2::-1]:
        up = np.repeat(np.repeat(out, 2, 0), 2, 1)
        pad = [(0, max(0, c.shape[i] - up.shape[i])) for i in (0, 1)] + [(0, 0)]
        up = np.pad(up, pad, "edge")[:c.shape[0], :c.shape[1]]
        k = np.clip(w, 0, 1)
        out = np.where(w > 0.999, c / np.maximum(w, 1e-5), (c / np.maximum(w, 1e-5)) * k + up * (1 - k))
    return out


reset()
s = bpy.context.scene
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
bpy.context.collection.objects.link(cam)
cam.data.type = "ORTHO"
cam.data.ortho_scale = Z1 - Z0
s.camera = cam
s.render.resolution_x, s.render.resolution_y = CW, CH
s.render.film_transparent = True
s.cycles.use_denoising = False
s.cycles.samples = 16
s.cycles.max_bounces = 0
s.render.image_settings.file_format = "OPEN_EXR"
s.render.image_settings.color_mode = "RGBA"
s.render.image_settings.color_depth = "32"
s.view_settings.view_transform = "Raw"
mat, show = lens()

form = np.zeros((CH * 2, CW * 4, 4), np.float32)
stuff = np.zeros((CH * 2, CW * 4, 4), np.float32)
for i, k in enumerate(KINDS):
    r = np.random.default_rng(k["seed"])
    limbs = skeleton(k, r)
    made = []
    V, F, N, T = tubes(limbs, 1.0 if k["needles"] else 1.5)
    o = raw("wood", V, F)
    attributes(o, N, T if k["needles"] else T * 0 + 0.5, np.zeros(len(V)))
    made.append(o)
    if k["needles"]:
        V, F, N, T = needles(limbs, r)
        o = raw("needles", V, F)
        # Snow dust on what faces up, thickest near the pillow: the load turns it on.
        dust = np.clip(0.28 + 0.34 * N[:, 1] - 0.30 * T + 0.9 * V[:, 1], 0.02, 0.62)
        attributes(o, N, T, dust)
        made.append(o)
    o = pillow(k, limbs, r)
    m = o.data
    nv = np.empty(len(m.vertices) * 3, np.float32); m.vertex_normals.foreach_get("vector", nv)
    attributes(o, nv.reshape(-1, 3)[:, [0, 2, 1]], np.full(len(m.vertices), 0.5), np.ones(len(m.vertices)))
    made.append(o)
    for o in made:
        o.data.materials.clear(); o.data.materials.append(mat)
    for row, top in enumerate((True, False)):
        show("normal"); a = shoot(top)
        show("stuff"); b = shoot(top)
        al = a[..., 3]
        n = fill(a[..., :3] / np.maximum(al, 1e-4)[..., None], al) * 2 - 1
        t = fill(b[..., :3] / np.maximum(al, 1e-4)[..., None], al)
        if not top: n[..., 1] *= -1                   # toward whoever looks
        n[..., 1] = np.maximum(n[..., 1], 0.15)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        y, x = slice(row * CH, (row + 1) * CH), slice(i * CW, (i + 1) * CW)
        form[y, x] = np.dstack([n[..., 0] * 0.5 + 0.5, n[..., 2] * 0.5 + 0.5, t[..., 2], np.ones_like(al)])
        stuff[y, x] = np.dstack([t[..., 0], al, t[..., 1], np.ones_like(al)])
    print(f"bough {i}: {sum(len(o.data.polygons) for o in made)} faces, {time.time() - t0:.0f} s")
    for o in made: bpy.data.objects.remove(o)

save_image(form, "trees-form", 76)
save_image(stuff, "trees-stuff", 80)
print(f"boughs: {time.time() - t0:.0f} s")
