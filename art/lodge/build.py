"""
The lodge and the billboard: one file, three levels of detail each.

    blender -b --factory-startup -t 3 -P art/lodge/build.py -- [tris]

A lodge in its own frame: x across, y up from the deck's boards, z down the
hill, so its front and its deck are at -z and look up at the riders. The sizes
that the game collides with are in game/src/features/lodges/place.js.

There is no texture to unwrap to. Every vertex says what it is made of (KINDS)
and how much sky it sees, and lodge.fragment.wgsl draws logs, boards, stone and
snow from the place on the model. `uv` is only for what has a picture on it:
windows, posters and signs, and it runs left to right for someone reading.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "machines"))
from hard import *  # noqa: F403
from mathutils import Vector
from mathutils.bvhtree import BVHTree

MODE = (args() or ["full"])[0]
reset()
rng = np.random.default_rng(4)

# What a face is made of; the shader has the same numbers. The second number of
# `mat` depends on it: grain axis, palette color, window, poster or sign.
LOG, TIMBER, PLANK, STONE, SNOW, GLASS, PAINT, METAL, AD, SIGN, BULB, LAMP, ICE, AWNING = range(14)
# PAINT colors, by number (the shader's PAINTS).
TRIM, INK, CREAM, RED, TEAL, GOLD, BLUE, WHITE = range(8)

X, Z0, Z1 = 5.0, -4.2, 4.2             # walls
DECK_X, DECK_Z = 6.0, -9.0
WALL_H = 2.75
RIDGE, EAVE_X = 6.7, 5.95              # height of the ridge, reach of the eaves
ROOF0, ROOF1 = Z0 - 1.35, Z1 + 0.85
SLOPE = (RIDGE - WALL_H) / X           # of the roof
BASE = -6.0                            # how deep the stone goes
FALL = 0.27                            # of the hill


class Bag:
    """Pieces of one level of detail."""

    def __init__(self, lod):
        self.lod, self.parts = lod, []

    def add(self, o, kind, p=0, uv=None):
        a = arrays(o)
        n = len(a["position"])
        self.raw(a["position"], a["normal"], a["index"].reshape(-1, 3), kind, p, uv)
        bpy.data.objects.remove(o)

    def raw(self, V, N, F, kind, p=0, uv=None):
        n = len(V)
        self.parts.append(dict(V=np.asarray(V, float), N=np.asarray(N, float), F=np.asarray(F, int), K=np.full(n, kind), P=np.full(n, float(p)),
                               U=np.zeros((n, 2)) if uv is None else np.asarray(uv, float)))

    def box(self, c, half, kind, p=None, r=0.012, rot=None):
        """A box; timber's grain runs along its longest side."""
        if p is None:
            p = int(np.argmax(half)) if kind == TIMBER else 0
        r = r if self.lod == 0 else 0
        self.add(rbox("ink", c, half, r, 1, rot), kind, p)

    def quad(self, o, u, v, nu, nv, kind, p=0, uv=((0, 0), (1, 1)), out=None):
        """A flat grid from corner `o`, `u` to the right and `v` up for whoever looks at it, or facing `out`. (The game's frame is left-handed.)"""
        o, u, v = (np.asarray(q, float) for q in (o, u, v))
        s, t = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1))
        s, t = s.ravel(), t.ravel()
        V = o + s[:, None] * u + t[:, None] * v
        n = np.cross(v, u); n /= np.linalg.norm(n)
        if out is not None and n @ np.asarray(out, float) < 0:
            n = -n
        i = (np.arange(nv)[:, None] * (nu + 1) + np.arange(nu)).ravel()
        F = np.concatenate([np.column_stack([i, i + 1, i + nu + 2]), np.column_stack([i, i + nu + 2, i + nu + 1])])
        (u0, v0), (u1, v1) = uv
        self.raw(V, np.tile(n, (len(V), 1)), F, kind, p, np.column_stack([u0 + (u1 - u0) * s, v0 + (v1 - v0) * t]))


def smooth(V, F):
    n = np.zeros_like(V)
    f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for i in range(3):
        np.add.at(n, F[:, i], f)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]


# A wall to put things on: a point on it, the way that is to the right for
# someone who looks at it from outside, and the way out.
FRONT = (np.array([0, 0, Z0]), np.array([1.0, 0, 0]), np.array([0, 0, -1.0]))
BACK = (np.array([0, 0, Z1]), np.array([-1.0, 0, 0]), np.array([0, 0, 1.0]))
LEFT = (np.array([-X, 0, 0]), np.array([0, 0, -1.0]), np.array([-1.0, 0, 0]))     # faces -x
RIGHT = (np.array([X, 0, 0]), np.array([0, 0, 1.0]), np.array([1.0, 0, 0]))
UP = np.array([0, 1.0, 0])


def onwall(B, wall, a, y, d, half, kind, p=None, r=0.012):
    """A box on a wall: `a` along it, `y` up, `d` out from it; `half` in the same order."""
    o, right, out = wall
    c = o + right * a + UP * y + out * d
    h = np.abs(right) * half[0] + UP * half[1] + np.abs(out) * half[2]
    if p is None and kind == TIMBER:
        p = int(np.argmax(h))
    B.box(c, h, kind, p, r)


def picture(B, wall, a, y, d, w, h, kind, p=0, uv=((0, 0), (1, 1))):
    """A flat picture w by h, centered: readable from outside, never mirrored."""
    o, right, out = wall
    B.quad(o + right * (a - w / 2) + UP * (y - h / 2) + out * d, right * w, UP * h, 1, 1, kind, p, uv)


def framed(B, wall, a, y, w, h, kind, p=0, uv=((0, 0), (1, 1)), frame=0.05, trim=TIMBER, depth=0.03):
    onwall(B, wall, a, y, depth / 2 + 0.05, (w / 2 + frame, h / 2 + frame, depth / 2 + 0.05), trim, TRIM if trim == PAINT else None)
    picture(B, wall, a, y, depth + 0.106 + 0.004 * B.lod, w, h, kind, p, uv)


_room = [0]


def window(B, wall, a, y, w, h, nx, ny, sill=True, hollow=True):
    """A window with its casing and bars. The room behind it is drawn by the shader: uv in meters from its middle."""
    _room[0] += 1
    d = 0.045
    picture(B, wall, a, y, d, w, h, GLASS, _room[0] % 16, ((-w / 2, -h / 2), (w / 2, h / 2)))
    t = 0.075
    for s in (-1, 1):
        onwall(B, wall, a + s * (w / 2 + t / 2), y, 0.07, (t / 2 + 0.012, h / 2 + t, 0.07), PAINT, TRIM)
        onwall(B, wall, a, y + s * (h / 2 + t / 2), 0.07 if s > 0 else 0.09, (w / 2 + t + 0.03, t / 2 + 0.012, 0.07 if s > 0 else 0.10), PAINT, TRIM)
    if B.lod < 2:
        for i in range(1, nx):
            onwall(B, wall, a - w / 2 + w * i / nx, y, 0.06, (0.02, h / 2, 0.03), PAINT, TRIM, 0)
        for i in range(1, ny):
            onwall(B, wall, a, y - h / 2 + h * i / ny, 0.06, (w / 2, 0.018, 0.028), PAINT, TRIM, 0)
    if sill and B.lod < 2:
        # Snow on the sill, thicker at one side.
        o, right, out = wall
        n = 8
        prof = [(q, 0.035 + 0.05 * abs(np.sin(q * 2.3 + a * 3 + y)) * (1 - (2 * q / w) ** 4 * 0.8)) for q in np.linspace(-w / 2, w / 2, n)]
        V, F = [], []
        for q, hh in prof:
            for dd, k in ((0.05, 1.0), (0.13, 0.8), (0.185, 0.0)):
                V.append(o + right * (a + q) + UP * (y - h / 2 - 0.0 + hh * k) + out * dd)
        for i in range(n - 1):
            for k in range(2):
                p0, p1, p2, p3 = i * 3 + k, i * 3 + k + 1, i * 3 + k + 4, i * 3 + k + 3
                F += [[p0, p1, p2], [p0, p2, p3]]
        V, F = np.array(V), np.array(F)
        N = smooth(V, F)
        if (N @ (UP + out)).mean() < 0:
            F = F[:, ::-1]; N = -N
        B.raw(V, N, F, SNOW)


def roof_y(x):
    return RIDGE - SLOPE * abs(x)


def snow_load(B):
    """The snow on the roof: a thick quilt that hangs over the eaves, deeper where the wind left it."""
    nx, nz = {0: (30, 22), 1: (14, 8), 2: (6, 2)}[B.lod]
    # Closer columns by the eaves, where it rounds over.
    s = np.linspace(-1, 1, nx + 1)
    s = np.sign(s) * (1 - (1 - np.abs(s)) ** 1.35)
    xs = s * (EAVE_X + 0.10)
    zs = np.linspace(ROOF0 - 0.10, ROOF1 + 0.10, nz + 1)
    Xg, Zg = np.meshgrid(xs, zs, indexing="ij")
    P = np.column_stack([Xg.ravel(), np.zeros(Xg.size), Zg.ravel()])
    n = fbm(P * [0.32, 1, 0.38], 11, 3)
    e = np.minimum((EAVE_X + 0.10 - np.abs(P[:, 0])) / 0.45, np.minimum(P[:, 2] - zs[0], zs[-1] - P[:, 2]) / 0.38)
    e = np.clip(e, 0, 1)
    round_ = np.sqrt(np.clip(1 - (1 - e) ** 2, 0, 1))
    thick = (0.36 + 0.42 * (n - 0.35)) * (0.30 + 0.70 * round_)
    # Slid a little down the slope: thinner at the ridge, fuller at the eaves; melted back round the chimney.
    thick *= 0.86 + 0.30 * np.abs(P[:, 0]) / EAVE_X
    c = np.hypot((P[:, 0] - CH[0]) / 1.15, (P[:, 2] - CH[1]) / 1.0)
    thick *= 0.22 + 0.78 * step(0.62, 1.25, c)
    ridge = np.sqrt(P[:, 0] ** 2 + 0.16)     # no knife edge along the top
    top = RIDGE - SLOPE * ridge + 0.13 + np.maximum(thick, 0.05)
    droop = 0.10 * (1 - e) ** 2
    V = np.column_stack([P[:, 0], top - droop, P[:, 2]])
    m = nz + 1
    F = []
    for i in range(nx):
        for k in range(nz):
            a, b, c_, d = i * m + k, i * m + k + 1, (i + 1) * m + k + 1, (i + 1) * m + k
            F += [[a, b, c_], [a, c_, d]]
    # The lip: down and back under, all the way round.
    edge = [i * m for i in range(nx + 1)] + [nx * m + k for k in range(1, nz + 1)] + [i * m + nz for i in range(nx - 1, -1, -1)] + [k for k in range(nz - 1, 0, -1)]
    rows = [edge]
    inn = np.array([[np.sign(V[i, 0]) if abs(abs(V[i, 0]) - xs[-1]) < 1e-6 else 0, np.sign(V[i, 2] - 0.2) if min(V[i, 2] - zs[0], zs[-1] - V[i, 2]) < 1e-6 else 0] for i in edge])
    under = np.array([roof_y(np.clip(V[i, 0], -EAVE_X, EAVE_X)) + 0.05 for i in edge])
    V = list(V)
    for k, (dn, back) in enumerate(((0.55, -0.045), (1.0, 0.10))):
        row = []
        for q, i in enumerate(edge):
            p = np.array(V[i])
            wob = 0.05 * np.sin(p[0] * 2.1 + p[2] * 3.3) * (k == 1)
            row.append(len(V))
            V.append(np.array([p[0] - inn[q, 0] * back, p[1] + (under[q] - 0.06 - wob - p[1]) * dn, p[2] - inn[q, 1] * back]))
        rows.append(row)
    L = len(edge)
    for a, b in zip(rows, rows[1:]):
        for q in range(L):
            r = (q + 1) % L
            F += [[a[q], b[r], b[q]], [a[q], a[r], b[r]]]
    V, F = np.array(V), np.array(F)
    N = smooth(V, F)
    if N[: (nx + 1) * m, 1].mean() < 0:
        F, N = F[:, ::-1], -N
    B.raw(V, N, F, SNOW)


CH = (2.35, 1.1)     # the chimney
CH_TOP = 8.0


def icicle(B, x, y, z, h, r):
    n = 4
    a = np.arange(n) / n * 2 * np.pi + rng.random() * 2
    ring0 = np.column_stack([x + np.cos(a) * r, np.full(n, y), z + np.sin(a) * r])
    V = np.vstack([ring0, [[x + (rng.random() - 0.5) * 0.02, y - h, z]]])
    N = np.vstack([np.column_stack([np.cos(a), np.zeros(n) - 0.1, np.sin(a)]), [[0, -1, 0]]])
    F = [[i, (i + 1) % n, n] for i in range(n)]
    if np.dot(np.cross(V[F[0][1]] - V[F[0][0]], V[F[0][2]] - V[F[0][0]]), N[0]) < 0:
        F = [f[::-1] for f in F]
    B.raw(V, N, F, ICE)


def ball(B, c, r, kind, p=0):
    """A bulb: eight faces."""
    d = np.array([[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, 1, 0], [0, -1.25, 0]], float)
    F = [[i, 4, (i + 1) % 4] for i in range(4)] + [[(i + 1) % 4, 5, i] for i in range(4)]
    V = np.asarray(c) + d * r
    f = F[0]
    if np.dot(np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]]), d[0] + d[1] + d[4]) < 0:
        F = [q[::-1] for q in F]
    B.raw(V, d / np.linalg.norm(d, axis=1)[:, None], F, kind, p)


def string(B, a, b, sag, gap):
    """A wire with lamps along it."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = np.linalg.norm(b - a)
    n = max(2, int(round(L / gap)))
    at = lambda t: a + (b - a) * t - UP * sag * 4 * t * (1 - t)
    if B.lod == 0:
        B.add(tube("ink", [at(t) for t in np.linspace(0, 1, 9)], 0.010, 3, caps=False), PAINT, INK)
    if B.lod == 2:
        return
    for i in range(n):
        q = at((i + 0.5) / n)
        r = 0.046 if B.lod == 0 else 0.075
        if B.lod == 1 and i % 2:
            continue
        ball(B, q - UP * (0.07 if B.lod == 0 else 0.03), r, BULB, i % 4)


def ski(B, foot, lean, color, L=1.75, w=0.085, turn_=0.0):
    """One ski stood on its tail, leaning back by `lean`."""
    ys = [0.02, 0.9, L - 0.22, L - 0.08, L]
    off = [0, 0, 0.0, 0.03, 0.085]
    c, s = np.cos(turn_), np.sin(turn_)
    pts = []
    for y, o in zip(ys, off):
        z = y * np.sin(lean) - o
        pts.append((foot[0] + s * z, foot[1] + y * np.cos(lean), foot[2] + c * z))
    B.add(sweep("ink", pts, [(-w / 2, -0.012), (w / 2, -0.012), (w / 2, 0.012), (-w / 2, 0.012)], up=(0, 0, 1), scale=[0.8, 1, 1.12, 0.9, 0.35], angle=40), PAINT, color)


def snowboard(B, foot, lean, color, L=1.52, w=0.27):
    n = 14
    a = np.linspace(0, np.pi, n // 2 + 1)
    top = [(np.cos(t) * w / 2, L - w * 0.55 + np.sin(t) * w * 0.55) for t in a]
    bot = [(-np.cos(t) * w / 2, w * 0.55 - np.sin(t) * w * 0.55) for t in a]
    o = plate("ink", top + bot, -0.007, 0.007, axis="z", r=0, seg=1)
    o = moved(o, foot, rot=np.array([[1, 0, 0], [0, np.cos(lean), np.sin(lean)], [0, -np.sin(lean), np.cos(lean)]]))
    B.add(o, PAINT, color)


def lodge(lod):
    B = Bag(lod)
    _room[0] = 0
    grid = {0: 0.8, 1: 2.4, 2: 20}[lod]
    cut = lambda l: max(1, int(round(l / grid)))

    # --- the stone it stands on, down past the snow
    for wall, w in ((FRONT, 2 * X), (BACK, 2 * X), (LEFT, Z1 - Z0), (RIGHT, Z1 - Z0)):
        o, right, out = wall
        hw = w / 2 + 0.1
        B.quad(o + out * 0.1 - right * hw + UP * BASE, right * 2 * hw, UP * (-BASE - 0.02), cut(w), cut(4), STONE, out=out)
        B.quad(o + out * 0.1 - right * hw - UP * 0.02, right * 2 * hw, -out * 0.1 + UP * 0.03, cut(w), 1, STONE, out=UP)
        # --- log walls
        B.quad(o - right * w / 2, right * w, UP * WALL_H, cut(w), cut(WALL_H), LOG)
    # Gables.
    for wall in (FRONT, BACK):
        o, right, out = wall
        rows = {0: 6, 1: 3, 2: 1}[lod]
        ts = np.linspace(0, 1, rows + 1)
        V, F = [], []
        for t in ts:
            hw = X * (1 - t) + 0.001
            for s in np.linspace(-1, 1, 5):
                V.append(o + right * hw * s + UP * (WALL_H + (RIDGE - WALL_H) * t))
        for i in range(rows):
            for k in range(4):
                a, b, c, d = i * 5 + k, i * 5 + k + 1, i * 5 + k + 6, i * 5 + k + 5
                F += [[a, b, c]] + ([[a, c, d]] if i < rows - 1 else [])
        V = np.array(V)
        F = [f for f in F if np.linalg.norm(np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])) > 1e-5]
        if np.dot(np.cross(V[F[0][1]] - V[F[0][0]], V[F[0][2]] - V[F[0][0]]), out) < 0:
            F = [f[::-1] for f in F]
        B.raw(V, np.tile(out, (len(V), 1)), F, LOG)
    # Corner posts, and the logs' ends past them.
    for sx in (-1, 1):
        for z in (Z0, Z1):
            B.box((sx * X, WALL_H / 2 - 0.1, z), (0.15, WALL_H / 2 + 0.1, 0.15), TIMBER, 1, 0.03)
            if lod == 0:
                for i in range(5):
                    y = 0.28 + i * 0.56
                    B.box((sx * (X + 0.24), y, z), (0.14, 0.115, 0.115), TIMBER, 0, 0.04)
                    B.box((sx * X, y + 0.28 if y < 2.4 else y - 0.1, z + np.sign(z) * 0.24), (0.115, 0.115, 0.14), TIMBER, 2, 0.04)

    # --- roof: two slabs of planks, rafters under the overhangs, bargeboards
    for s in (-1, 1):
        l = np.hypot(EAVE_X, SLOPE * EAVE_X)
        d = np.array([s * EAVE_X, -SLOPE * EAVE_X, 0]) / l
        n = np.array([s * SLOPE, 1.0, 0]) / np.hypot(SLOPE, 1)
        c = np.array([0, RIDGE + 0.02, (ROOF0 + ROOF1) / 2]) + d * l / 2
        R = np.array([d, n, [0, 0, 1.0]])
        B.add(rbox("ink", c, (l / 2, 0.055, (ROOF1 - ROOF0) / 2), 0 if lod else 0.012, 1, R), TIMBER, 2)
        for z in (ROOF0 + 0.03, ROOF1 - 0.03):
            B.add(rbox("ink", np.array([0, RIDGE - 0.06, z]) + d * l / 2, (l / 2 + 0.03, 0.14, 0.04), 0 if lod else 0.012, 1, R), PAINT, TRIM)
        if lod == 0:
            for z in np.linspace(ROOF0 + 0.45, ROOF1 - 0.35, 10):
                e = l * (1 - X / EAVE_X) + 0.15
                B.add(rbox("ink", np.array([0, RIDGE - 0.12, z]) + d * (l - e / 2), (e / 2, 0.075, 0.045), 0.0, 1, R), TIMBER, 0)
        if lod < 2:
            # Purlins carry the front overhang.
            for t in (0.06, 0.52, 0.93):
                x = s * EAVE_X * t
                B.box((x, roof_y(x) - 0.20, (ROOF0 + Z0) / 2 + 0.05), (0.09, 0.11, (Z0 - ROOF0) / 2 - 0.02), TIMBER, 2, 0.02)
    # A braced truss under the front of the roof, which is what the gable is known by.
    if lod < 2:
        z = ROOF0 + 0.14
        B.box((0, 5.05, z), (2.35, 0.09, 0.07), TIMBER, 0, 0.02)
        B.box((0, 5.75, z), (0.08, 0.80, 0.065), TIMBER, 1, 0.02)
    snow_load(B)

    # --- chimney
    B.box((CH[0], (3.0 + CH_TOP) / 2, CH[1]), (0.44, (CH_TOP - 3.0) / 2, 0.44), STONE, 0, 0.03)
    B.box((CH[0], CH_TOP + 0.05, CH[1]), (0.53, 0.07, 0.53), STONE, 0, 0.02)
    if lod < 2:
        B.add(lathe("ink", [(0.17, 0), (0.17, 0.34), (0.13, 0.34), (0.13, 0.05)], (CH[0], CH_TOP + 0.10, CH[1]), "y", 10 if lod == 0 else 6), PAINT, INK)
        for dx, dz, r in ((-0.33, 0.28, 0.17), (0.34, -0.1, 0.16), (0.1, 0.36, 0.14)):
            B.add(lathe("ink", [(r, 0), (r * 0.8, 0.07), (r * 0.4, 0.11), (0, 0.12)], (CH[0] + dx, CH_TOP + 0.11, CH[1] + dz), "y", 7), SNOW)

    # --- the deck: boards, a rim, posts; open to the hill in the middle
    zc, hz = (DECK_Z + Z0) / 2, (Z0 - DECK_Z) / 2
    B.quad((-DECK_X, 0, Z0), (2 * DECK_X, 0, 0), (0, 0, DECK_Z - Z0), cut(12), cut(5), PLANK, out=UP)
    for s in (-1, 1):
        B.box((s * DECK_X, -0.13, zc), (0.05, 0.125, hz), TIMBER, 2)
        # Skirt boards down to the snow and past it.
        B.quad((s * (DECK_X - 0.03), -5.0, zc + s * hz), (0, 0, -2 * s * hz), (0, 4.8, 0), cut(5), cut(4), TIMBER, 1, out=(s, 0, 0))
    B.box((0, -0.13, DECK_Z), (DECK_X, 0.125, 0.05), TIMBER, 0)
    # Boarded in at the front too: where the hill falls away to one side, that corner stands clear of the snow.
    B.quad((-DECK_X, -5.0, DECK_Z + 0.03), (2 * DECK_X, 0, 0), (0, 4.8, 0), cut(10), cut(4), TIMBER, 1, out=(0, 0, -1))
    # Rails at the sides, and across the front as far as the opening.
    RAIL = 1.02
    runs = [((s * (DECK_X - 0.12), Z0 - 0.15), (s * (DECK_X - 0.12), DECK_Z + 0.12)) for s in (-1, 1)] + [((s * (DECK_X - 0.12), DECK_Z + 0.12), (s * 4.0, DECK_Z + 0.12)) for s in (-1, 1)]
    for (x0, z0), (x1, z1) in runs:
        L = np.hypot(x1 - x0, z1 - z0)
        c, h = ((x0 + x1) / 2, (z0 + z1) / 2), (abs(x1 - x0) / 2, abs(z1 - z0) / 2)
        ax = 0 if h[0] > h[1] else 2
        B.box((c[0], RAIL, c[1]), (h[0] + 0.06, 0.045, h[1] + 0.06), TIMBER, ax)
        if lod < 2:
            B.box((c[0], 0.55, c[1]), (h[0] + 0.02, 0.05, h[1] + 0.02) if ax == 0 else (0.02, 0.05, h[1]), TIMBER, ax, 0)
            B.box((c[0], 0.24, c[1]), (h[0] + 0.02, 0.05, h[1] + 0.02) if ax == 0 else (0.02, 0.05, h[1]), TIMBER, ax, 0)
            # Snow along the top.
            n = max(4, int(L / 0.45)) if lod == 0 else 2
            path = [(x0 + (x1 - x0) * t, RAIL + 0.045, z0 + (z1 - z0) * t) for t in np.linspace(0, 1, n + 1)]
            sc = [0.35] + [0.8 + 0.35 * rng.random() for _ in range(n - 1)] + [0.35]
            B.add(sweep("ink", path, [(-0.055, -0.02), (0.055, -0.02), (0.05, 0.05), (0.0, 0.085), (-0.05, 0.05)], scale=sc, angle=80), SNOW)
        for i in range(int(L // 1.7) + 2):
            t = i / (int(L // 1.7) + 1)
            if lod == 2 and 0 < t < 1:
                continue
            B.box((x0 + (x1 - x0) * t, 0.42, z0 + (z1 - z0) * t), (0.06, 0.60, 0.06), TIMBER, 1, 0.01)

    # --- the front, left to right as you ride up to it
    if lod < 2:
        framed(B, FRONT, -4.05, 1.50, 0.92, 1.38, AD, 0)
    window(B, FRONT, -2.25, 1.50, 1.9, 1.35, 3, 2)
    # The door: two leaves, glass above, 2.1 m.
    for s in (-1, 1):
        onwall(B, FRONT, 0.02 + s * 0.46, 1.05, 0.05, (0.445, 1.05, 0.05), PAINT, RED)
        _room[0] += 1
        picture(B, FRONT, 0.02 + s * 0.46, 1.42, 0.106, 0.60, 0.95, GLASS, 3, ((s * 0.46 - 0.3, -0.45), (s * 0.46 + 0.3, 0.5)))
        if lod < 2:
            onwall(B, FRONT, 0.02 + s * 0.46, 1.42, 0.112, (0.018, 0.475, 0.012), PAINT, RED, 0)
            onwall(B, FRONT, 0.02 + s * 0.09, 1.0, 0.13, (0.016, 0.16, 0.03), METAL, 0, 0.01)
    for s in (-1, 1):
        onwall(B, FRONT, 0.02 + s * 0.97, 1.08, 0.08, (0.07, 1.10, 0.08), PAINT, TRIM)
    onwall(B, FRONT, 0.02, 2.19, 0.09, (1.08, 0.08, 0.10), PAINT, TRIM)
    # The hatch: a counter, a lit opening, a striped awning with the name on its fascia, the menu beside it.
    hx = 2.35
    _room[0] = 9
    picture(B, FRONT, hx, 1.55, 0.05, 1.70, 0.95, GLASS, 15, ((-0.85, -0.475), (0.85, 0.475)))
    for s in (-1, 1):
        onwall(B, FRONT, hx + s * 0.90, 1.5, 0.08, (0.05, 0.56, 0.08), PAINT, TRIM)
    onwall(B, FRONT, hx, 1.03, 0.24, (1.02, 0.035, 0.26), TIMBER, 0)
    if lod < 2:
        for s in (-1, 1):
            onwall(B, FRONT, hx + s * 0.8, 0.85, 0.12, (0.03, 0.16, 0.12), TIMBER, 1)
        # Mugs waiting on the counter.
        for i, a in enumerate((-0.55, -0.38, 0.5) if lod == 0 else ()):
            o, right, out = FRONT
            q = o + right * (hx + a) + out * 0.28 + UP * 1.065
            B.add(lathe("ink", [(0.040, 0), (0.043, 0.10), (0.034, 0.10), (0.033, 0.03), (0, 0.03)], q, "y", 8), PAINT, GOLD if i == 0 else CREAM)
        ang = 0.52
        o, right, out = FRONT
        p0 = o + right * (hx - 1.08) + UP * 2.52 + out * 0.04
        dn = out * np.cos(ang) * 0.95 - UP * np.sin(ang) * 0.95
        B.quad(p0 + dn, right * 2.16, -dn, 1, 1, AWNING, 0, ((0, 0), (2.16, 0.95)), out=UP)
        B.quad(p0 + right * 2.16 + dn - UP * 0.012, -right * 2.16, -dn, 1, 1, AWNING, 0, ((0, 0), (2.16, 0.95)), out=-UP)
        # Its fascia, upright, with the name.
        f0 = p0 + dn
        c = f0 + right * 1.08 - UP * 0.145
        B.box(c, np.abs(right) * 1.08 + UP * 0.145 + np.abs(out) * 0.012, AWNING, 1, 0)
        B.quad(c - right * 0.87 - UP * 0.145 + out * (0.015 + 0.004 * lod), right * 1.74, UP * 0.29, 1, 1, SIGN, 0, FASCIA)
        framed(B, FRONT, 4.15, 1.50, 1.05, 1.40, SIGN, 0, MENU, frame=0.045)
    # Lamps either side of the door.
    for s in (-1, 1):
        if lod < 2:
            onwall(B, FRONT, 0.02 + s * 1.17, 2.02, 0.10, (0.055, 0.02, 0.10), METAL, 0, 0)
            onwall(B, FRONT, 0.02 + s * 1.17, 1.88, 0.16, (0.055, 0.10, 0.055), LAMP, 0, 0.01)
            onwall(B, FRONT, 0.02 + s * 1.17, 2.00, 0.16, (0.08, 0.022, 0.08), METAL, 0, 0)
    # The rental sign over the window, at the end where the skis stand.
    framed(B, FRONT, -2.55, 2.62, 1.75, 0.35, SIGN, 1, RENTAL, frame=0.03) if lod < 2 else None
    # Up in the gable, where a rider sees it over the crests: the lodge's first sponsor, 3.8 by 1.9 m,
    # under two lamps, with lit windows at its sides and one in the peak.
    framed(B, FRONT, 0, 3.82, 3.8, 1.9, AD, 5, frame=0.07)
    for s in (-1, 1):
        window(B, FRONT, s * 2.68, 3.40, 0.8, 0.85, 2, 2, sill=lod == 0)
        if lod < 2:
            onwall(B, FRONT, s * 1.0, 5.00, 0.32, (0.02, 0.02, 0.30), PAINT, INK, 0)
            onwall(B, FRONT, s * 1.0, 4.99, 0.66, (0.24, 0.045, 0.11), PAINT, INK, 0)
            onwall(B, FRONT, s * 1.0, 4.935, 0.66, (0.20, 0.012, 0.08), LAMP, 1, 0)
    window(B, FRONT, 0, 5.36, 0.8, 0.6, 2, 1, sill=lod == 0)

    # --- the side that faces -x: posters, the insurer's notice. The eaves hang to 2 m, so
    # everything on the long walls is low enough to be seen under them.
    window(B, LEFT, -2.55, 1.36, 1.5, 1.15, 2, 2)
    window(B, LEFT, 2.75, 1.36, 1.5, 1.15, 2, 2)
    if lod < 2:
        framed(B, LEFT, -0.75, 1.04, 0.92, 1.38, AD, 1)
        framed(B, LEFT, 0.55, 1.04, 0.92, 1.38, AD, 2)
        framed(B, LEFT, 1.48, 1.30, 0.48, 0.64, SIGN, 0, NOTICE, frame=0.03)

    # --- the side that faces +x: departures, posters, firewood
    window(B, RIGHT, 2.75, 1.42, 1.5, 1.15, 2, 2)
    window(B, RIGHT, -2.95, 1.36, 1.1, 1.15, 2, 2)
    if lod < 2:
        framed(B, RIGHT, 0.20, 1.12, 2.30, 1.15, SIGN, 0, DEPART, frame=0.05)
        framed(B, RIGHT, -1.68, 1.04, 0.92, 1.38, AD, 3)
    if lod == 0:
        for i in range(26):
            row = 0 if i < 9 else 1 if i < 17 else 2 if i < 23 else 3
            k = i - (0, 9, 17, 23)[row]
            z = 2.10 + k * 0.205 + row * 0.1
            y = 0.10 + row * 0.175
            r = 0.085 + 0.018 * rng.random()
            B.add(lathe("ink", [(0, 0.52), (r, 0.52), (r, 0.0)], (X + 0.10, y - 0.05, z - 0.25), "x", 7, phase=rng.random()), TIMBER, 3)
        B.box((X + 0.36, -0.03, 2.72), (0.32, 0.03, 1.15), TIMBER, 2, 0)

    # --- the back, bare: two windows and the store under the floor
    window(B, BACK, -2.4, 1.62, 1.5, 1.15, 2, 2)
    window(B, BACK, 2.4, 1.62, 1.5, 1.15, 2, 2)
    window(B, BACK, 0, 4.1, 1.3, 1.1, 2, 2)
    window(B, BACK, -2.4, -1.35, 1.2, 0.7, 3, 1)
    framed(B, BACK, 0.9, 1.52, 0.92, 1.38, AD, 4) if lod < 2 else None

    # --- things left on the deck
    if lod < 2:
        # Skis and boards lean on the rails at both ends of the deck.
        cols = [RED, TEAL, GOLD, BLUE, WHITE, INK, CREAM]
        for side in (-1, 1):
            xr = side * (DECK_X - 0.42)
            for i in range(9 if lod == 0 else 5):
                z = Z0 - 0.55 - i * (0.26 if lod == 0 else 0.46)
                c = cols[int(rng.integers(len(cols)))]
                lean = 0.20 + 0.04 * rng.random()
                R = np.array([[0, 0, -side * 1.0], [0, 1.0, 0], [side * 1.0, 0, 0]])
                if (i + (side > 0)) % 3 == 1:
                    b = Bag(lod)
                    snowboard(b, (0, 0, 0), lean, c)
                    B.parts += [turned(q, R, (xr, 0.015, z)) for q in b.parts]
                else:
                    b = Bag(lod)
                    for k in (-1, 1):
                        ski(b, (k * 0.050, 0, 0), lean + 0.01 * k, c, L=1.62 + 0.2 * rng.random())
                    B.parts += [turned(q, R, (xr, 0.015, z)) for q in b.parts]
        # A bench under the window, and two tables with benches of their own.
        B.box((-2.25, 0.44, Z0 - 0.34), (0.85, 0.03, 0.17), TIMBER, 0)
        for s in (-1, 1):
            B.box((-2.25 + s * 0.7, 0.21, Z0 - 0.34), (0.03, 0.21, 0.14), TIMBER, 1)
        for tx in (-2.6, 2.3):
            tz = -7.05
            B.box((tx, 0.74, tz), (0.95, 0.03, 0.40), TIMBER, 0)
            for s in (-1, 1):
                B.box((tx + s * 0.7, 0.36, tz), (0.04, 0.36, 0.30), TIMBER, 1)
                B.box((tx, 0.43, tz + s * 0.72), (0.95, 0.025, 0.14), TIMBER, 0)
                for q in (-1, 1):
                    B.box((tx + q * 0.7, 0.21, tz + s * 0.72), (0.03, 0.21, 0.11), TIMBER, 1)
            o_ = [(-0.8, -0.02), (0.8, -0.02), (0.78, 0.045), (0.3, 0.085), (-0.3, 0.07), (-0.78, 0.04)]
            B.add(plate("ink", [(tx + a, 0.78 + b) for a, b in o_], tz - 0.34, tz + 0.34, axis="z", r=0.03 if lod == 0 else 0, seg=1), SNOW)
        # Poles at the deck's corners for the lights.
    P = [(-DECK_X + 0.12, DECK_Z + 0.12), (DECK_X - 0.12, DECK_Z + 0.12)]
    for x, z in P:
        B.box((x, 1.75, z), (0.055, 1.75, 0.055), TIMBER, 1, 0.01)
    if lod < 2:
        tops = [np.array([x, 3.42, z]) for x, z in P]
        eave = [np.array([s * 5.55, roof_y(5.55) - 0.24, ROOF0 + 0.02]) for s in (-1, 1)]
        # Beside the gable's picture, never across it.
        peak = [np.array([s * 3.1, roof_y(3.1) - 0.30, ROOF0 + 0.02]) for s in (-1, 1)]
        for i in range(2):
            string(B, tops[i], eave[i], 0.22, 0.42)
            string(B, tops[i], peak[i], 0.40, 0.42)
        string(B, tops[0], tops[1], 0.75, 0.42)
    # Icicles, in bunches along the eaves.
    if lod == 0:
        for s in (-1, 1):
            for i in range(46):
                z = ROOF0 + 0.1 + (ROOF1 - ROOF0 - 0.2) * rng.random()
                k = 0.35 + 0.65 * abs(np.sin(z * 1.7 + s))
                icicle(B, s * (EAVE_X + 0.02), roof_y(EAVE_X) - 0.02, z, (0.12 + 0.50 * rng.random() ** 1.6) * k, 0.014 + 0.012 * rng.random())
    elif lod == 1:
        for s in (-1, 1):
            for i in range(14):
                z = ROOF0 + 0.2 + (ROOF1 - ROOF0 - 0.4) * (i + rng.random() * 0.6) / 14
                icicle(B, s * (EAVE_X + 0.02), roof_y(EAVE_X), z, 0.28 + 0.2 * rng.random(), 0.035)
    return B


def turned(q, R, d):
    """A piece turned (rows are its axes in the frame) and moved."""
    return dict(q, V=q["V"] @ R + np.asarray(d, float), N=q["N"] @ R)


# The signs' sheet is drawn by the game (features/lodges/signs.js): where each
# one is, [[u0, v0], [u1, v1]] with v up. `RENTAL` is the first of nine.
SW, SH = 2048, 1024


def cell(x, y, w, h):
    return ((x / SW, 1 - (y + h) / SH), ((x + w) / SW, 1 - y / SH))


MENU = cell(8, 8, 576, 768)
NOTICE = cell(600, 8, 324, 432)
DEPART = cell(940, 8, 1100, 550)
FASCIA = cell(8, 800, 1152, 192)
RENTAL = cell(1180, 580, 420, 84)


# --------------------------------------------------------------- billboard

def board(lod):
    """The panel's middle is over the origin; its face looks to -z, up the hill."""
    B = Bag(lod)
    W, Y0, Y1 = 3.0, 2.38, 5.38
    F_ = (np.array([0, 0, 0.0]), np.array([-1.0, 0, 0]), np.array([0, 0, -1.0]))
    yc = (Y0 + Y1) / 2
    B.quad((-W, Y0, -0.06), (2 * W, 0, 0), (0, Y1 - Y0, 0), {0: 8, 1: 1, 2: 1}[lod], {0: 5, 1: 1, 2: 1}[lod], AD, 0)
    t = 0.09
    for s in (-1, 1):
        B.box((s * (W + t / 2), yc, -0.03), (t / 2 + 0.01, (Y1 - Y0) / 2 + t, 0.065), PAINT, INK)
        B.box((0, yc + s * ((Y1 - Y0) / 2 + t / 2), -0.03), (W + t, t / 2 + 0.01, 0.065), PAINT, INK)
        # Posts, sunk, with a strut behind each.
        B.box((s * 2.2, (Y1 - 0.3 - 3.0) / 2, 0.22), (0.14, (Y1 - 0.3 + 3.0) / 2, 0.14), TIMBER, 1, 0.025)
        if lod < 2:
            a, b = np.array([s * 2.2, 3.4, 0.36]), np.array([s * 2.2, -1.6, 2.15])
            d = b - a; L = np.linalg.norm(d); d /= L
            R = np.array([[1.0, 0, 0], d, np.cross([1.0, 0, 0], d)])
            B.add(rbox("ink", (a + b) / 2, (0.08, L / 2, 0.08), 0 if lod else 0.015, 1, R), TIMBER, 1)
            # Snow on the posts' heads would melt off the lamps; it lies on the struts' feet instead.
    # Its back: boards on three rails, bare.
    B.quad((W, Y0, 0.0), (-2 * W, 0, 0), (0, Y1 - Y0, 0), {0: 8, 1: 1, 2: 1}[lod], {0: 4, 1: 1, 2: 1}[lod], TIMBER, 0)
    if lod < 2:
        for y in (Y0 + 0.45, yc, Y1 - 0.45):
            B.box((0, y, 0.05), (W, 0.07, 0.045), TIMBER, 0)
        # Lamps on arms, leaning out over the top.
        for x in (-2.0, 0.0, 2.0):
            if lod == 0:
                B.add(tube("ink", [(x, Y1 + 0.05, 0.02), (x, Y1 + 0.42, -0.10), (x, Y1 + 0.50, -0.80)], 0.022, 5, corner=0.2, seg=2), PAINT, INK)
            hood = np.array([[1.0, 0, 0], [0, 0.90, 0.436], [0, -0.436, 0.90]])
            B.add(rbox("ink", (x, Y1 + 0.50, -0.86), (0.27, 0.05, 0.12), 0, 1, hood), PAINT, INK)
            B.add(rbox("ink", (x, Y1 + 0.445, -0.835), (0.23, 0.012, 0.09), 0, 1, hood), LAMP)
    # Snow along the top edge.
    n = {0: 22, 1: 8, 2: 1}[lod]
    path = [(q, Y1 + 0.085, -0.02) for q in np.linspace(-W - 0.08, W + 0.08, n + 1)]
    sc = [0.5] + [0.75 + 0.5 * fbm(np.array([[q[0] * 0.8, 0, 0]]), 5, 2)[0] for q in path[1:-1]] + [0.45]
    sec = [(-0.13, -0.03), (0.13, -0.03), (0.135, 0.09), (0.08, 0.20), (0.0, 0.235), (-0.08, 0.20), (-0.135, 0.09)]
    B.add(sweep("ink", path, sec if lod < 2 else [sec[0], sec[1], (0.1, 0.2), (-0.1, 0.2)], scale=sc, angle=80), SNOW)
    return B


# ------------------------------------------------------------------ finish

def occlusion(B, tree, ground, far, rays=64):
    """The share of the sky each vertex sees, near things only."""
    g = np.random.default_rng(9)
    u = (np.arange(rays) + 0.5) / rays
    ph = np.arange(rays) * 2.399963
    r, z = np.sqrt(u), np.sqrt(1 - u)
    H = np.column_stack([np.cos(ph) * r, np.sin(ph) * r, z])
    out = []
    for q in B.parts:
        V, N = q["V"], q["N"]
        c = q["F"][:, :].copy()
        # Look from a little inside its triangles, so a corner does not see into the wall beside it.
        mid = np.zeros_like(V); cnt = np.zeros(len(V))
        m = V[c].mean(1)
        for i in range(3):
            np.add.at(mid, c[:, i], m); np.add.at(cnt, c[:, i], 1)
        mid /= np.maximum(cnt, 1)[:, None]
        l = np.linalg.norm(mid - V, axis=1)
        P = V + (mid - V) * np.minimum(0.25, 0.06 / np.maximum(l, 1e-6))[:, None] + N * 0.012
        # A drift is round: a point moved inward would be under its surface.
        soft = (q["K"] == SNOW)[:, None]
        P = np.where(soft, V + N * 0.06, P)
        a = np.empty(len(V))
        for i in range(len(V)):
            n = N[i]
            t = np.cross(n, [0, 1, 0] if abs(n[1]) < 0.9 else [1, 0, 0]); t /= np.linalg.norm(t)
            D = H[:, :1] * t + H[:, 1:2] * np.cross(n, t) + H[:, 2:] * n
            s = 0.0
            for d in D:
                hit = tree.ray_cast(Vector(P[i]), Vector(d), far)
                k = 1.0 if hit[0] is None else min(1.0, hit[3] / far) ** 0.8 * 0.6
                # The hill below is snow: it blocks, and gives back what it got.
                y0 = ground(P[i])
                if y0 is not None and d[1] + FALL * d[2] * 1.0 < 0:
                    h = (P[i][1] - y0) / -(d[1] + FALL * d[2])
                    if h < far:
                        k = min(k, 0.45 + 0.55 * max(0.0, h) / far)
                s += k
            a[i] = s / rays
        out.append(np.clip(a, 0, 1))
    return out


def pack(B, ao):
    V = np.vstack([q["V"] for q in B.parts]); N = np.vstack([q["N"] for q in B.parts])
    U = np.vstack([q["U"] for q in B.parts])
    n0, F = 0, []
    for q in B.parts:
        F.append(q["F"] + n0); n0 += len(q["V"])
    F = np.vstack(F)
    mat = np.column_stack([np.concatenate([q["K"] for q in B.parts]), np.concatenate([q["P"] for q in B.parts]), np.concatenate(ao)])
    # Winding as the game has it: the corners the other way round from Blender's.
    f = np.einsum("ij,ij->i", np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), N[F[:, 0]])
    F[f > 0] = F[f > 0][:, ::-1]
    log(len(V), "verts", len(F), "tris")
    return {"position": V.astype(np.float32), "normal": (N / np.linalg.norm(N, axis=1)[:, None]).astype(np.float32), "uv": U.astype(np.float32),
            "kind": np.column_stack([mat[:, 0], mat[:, 1]]).astype(np.uint8), "ao": mat[:, 2:3].astype(np.float32), "index": F.ravel().astype(np.uint32)}


def tree_of(B):
    n0, V, F = 0, [], []
    for q in B.parts:
        # Not what is thinner than the rays' reach would like: wires, bulbs, ice.
        if q["K"][0] in (BULB, ICE):
            continue
        V.append(q["V"]); F.append(q["F"] + n0); n0 += len(q["V"])
    return BVHTree.FromPolygons(np.vstack(V).tolist(), np.vstack(F).tolist())


def shrunk(B):
    """What casts the shadows is plainer than what is drawn: a little thinner too, so it never darkens it."""
    for q in B.parts:
        if q["K"][0] in (SNOW, LOG, STONE):
            q["V"] = q["V"] - q["N"] * 0.12
    return B


def joined(a, b):
    """A lodge's part and a board's in one, so one draw does for both. `pick` says which a vertex is of; the copy's tag, which it is."""
    out = {k: np.concatenate([a[k], b[k]]) for k in a if k != "index"}
    out["pick"] = np.concatenate([np.zeros(len(a["position"]), np.uint8), np.ones(len(b["position"]), np.uint8)])
    out["index"] = np.concatenate([a["index"], b["index"] + len(a["position"])]).astype(np.uint32)
    return out


made = {}
for name, make, lods, ground, far in (("lodge", lodge, 3, lambda p: -FALL * (p[2] - DECK_Z), 2.4), ("board", board, 2, lambda p: -FALL * p[2], 2.0)):
    for lod in range(lods):
        rng = np.random.default_rng(4)
        B = make(lod)
        if lod == lods - 1:
            made[name + "-shade"] = pack(shrunk(B), [np.ones(len(q["V"])) for q in B.parts])
            continue
        ao = [np.ones(len(q["V"])) for q in B.parts] if MODE == "tris" else occlusion(B, tree_of(B), ground, far)
        made[f"{name}{lod}"] = pack(B, ao)
if MODE != "tris":
    shade = joined(made["lodge-shade"], made["board-shade"])
    parts = {
        "near": dict(made["lodge0"], pick=np.zeros(len(made["lodge0"]["position"]), np.uint8)),
        "far": joined(made["lodge1"], made["board0"]),
        "shade": {k: shade[k] for k in ("position", "normal", "uv", "pick", "index")},
    }
    export("lodge", parts, {"chimney": [CH[0], CH_TOP + 0.45, CH[1]], "signs": [SW, SH], "rental": [1180, 580, 420, 84]}, small=("normal", "ao"))
log("done")
