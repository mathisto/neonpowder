"""
The park's hardware: saddles and feet for the rails, floodlight heads and what
holds them, snow bags, beacons and lamp hoods, plus the trim sheet from
trims.py, in one model file and one pair of maps. See docs/models/park.md.

    python art/park/trims.py
    blender -b --factory-startup -t 3 -P art/park/build.py [-- draft | look [piece ...]]

Meters, +y up, each piece at the point it is hung from or stands on. The game
puts them together in game/src/render/parkware.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from steel import *  # noqa: F403
import steel
import npart

reset()
MODE = (args() or ["build"])[0]
M = Model("park", 1024, frost=0.9)
S2 = 2048
add = M.add
SNOW = np.array(SLOTS["snow"][0])
WHITE = np.array([0.72, 0.74, 0.80])


def bolt(at, axis="y", r=0.011, h=0.010, group=None, s="steel", far=0):
    add(lathe(s, [(r, 0.0), (r, h * 0.7), (r * 0.8, h), (0, h)], at, axis, 6), group=group, far=far)


def heap(blobs, base=-0.05, voxel=0.022, tris=170, key=""):
    """Snow packed round something: blobs [(x, z, r, h)], flat below `base`."""
    B = [tuple(b) for b in blobs]

    def field(P):
        d = np.full(len(P), 9.0)
        for x, z, r, h in B:
            d = smin(d, ellipsoid(P, (x, -h * 0.9, z), (r, h * 1.9, r)), 0.07)
        d = d + 0.030 * (fbm(P * 5.0, 3, 3) - 0.5) + 0.016 * (fbm(P * 16.0, 5, 2) - 0.5)
        return np.maximum(d, base - P[:, 1])
    R = max(np.hypot(b[0], b[1]) + b[2] for b in B) * 1.15 + 0.05
    T = max(b[3] for b in B) * 1.4 + 0.05
    o = soft("snow", field, (-R, base - 0.05, -R), (R, T, R), voxel, tris, "heap" + str(B) + key)
    return o


def packed(P, N):
    """Shovel-packed snow: pats and crumbs."""
    return 0.010 * (fbm(P * 9, 41, 3) - 0.5) + 0.006 * (fbm(P * 40, 43, 2) - 0.5)


def snowy(c):
    c.col[:] = SNOW * (0.93 + 0.10 * fbm(c.P * 12, 47, 3))[:, None]


# ---------------------------------------------------------------- rail pieces
# `saddle`: origin at the top of the bar, the bar along z. The bar is 9 cm deep.
g = "saddle"
for s in (-1, 1):
    add(rbox("steel", (s * 0.051, -0.062, 0), (0.006, 0.030, 0.070), 0.004, 1), group=g, far=2)
    for z in (-0.042, 0.042):
        bolt((s * 0.057, -0.058, z), "x" if s > 0 else (-1, 0, 0), 0.010, 0.009, g)
add(rbox("steel", (0, -0.096, 0), (0.060, 0.007, 0.080), 0.004, 1), group=g, far=2)
add(lathe("steel", [(0.030, -0.180), (0.043, -0.180), (0.043, -0.125), (0.046, -0.112), (0.056, -0.102)], (0, 0, 0), "y", 12), group=g, far=2)
for a in (0.25, 0.75):
    d = np.array([np.cos(a * np.pi * 2), 0, np.sin(a * np.pi * 2)])
    add(plate("steel", [(0.035, -0.175), (0.052, -0.104), (0.075, -0.104), (0.042, -0.175)] if a < 0.5 else [(-0.035, -0.175), (-0.042, -0.175), (-0.075, -0.104), (-0.052, -0.104)], -0.004, 0.004, "x", 0.0), group=g, far=1)

# `foot`: origin on the snow. A flange and gussets; `packed` is the snow trodden round it.
g = "foot"
add(lathe("steel", [(0.052, 0.006), (0.043, 0.020), (0.043, 0.110), (0.034, 0.110)], (0, 0, 0), "y", 12), group=g, far=2)
add(rbox("steel", (0, 0.004, 0), (0.12, 0.007, 0.12), 0.006, 1), group=g, far=1)
for i in range(4):
    a = i * np.pi / 2
    q = turn(ay=a)
    o = plate("steel", [(0.040, 0.010), (0.095, 0.010), (0.044, 0.085)], -0.004, 0.004, "x", 0.0)
    add(moved(o, rot=q), group=g, far=1)
    for s in (-1, 1):
        if s > 0:
            bolt((np.cos(a + 0.785) * 0.135, 0.010, np.sin(a + 0.785) * 0.135), "y", 0.012, 0.014, g)
add(heap([(0.02, -0.04, 0.24, 0.055), (-0.16, 0.09, 0.15, 0.040), (0.17, 0.12, 0.13, 0.030), (0.05, -0.20, 0.12, 0.034)]), atlas=True, detail=packed, paint=snowy, group="packed", far=2, dense=0.45, frost=0, wear=0)

# `heap`: only the snow, for posts of other sizes: about 1 m across.
add(heap([(0.0, 0.0, 0.46, 0.14), (-0.30, 0.16, 0.26, 0.10), (0.32, 0.10, 0.24, 0.085), (0.06, -0.34, 0.24, 0.10), (0.12, 0.36, 0.20, 0.06)], -0.12, 0.034, 300), atlas=True, detail=packed, paint=snowy, group="heap", far=2, dense=0.4, frost=0, wear=0)

# ---------------------------------------------------------------- floodlights
# `head`: turned about the origin, shining along +z. 0.60 wide, 0.44 high.
g = "head"
HX, HY = 0.30, 0.215


def fins(P, N):
    """Cooling fins down the back, and the seam where the two castings meet."""
    x, y, z = P.T
    back = (N[:, 2] < -0.5) & (np.abs(x) < HX - 0.035) & (np.abs(y) < HY - 0.03)
    f = np.abs(((x / 0.030) % 1) - 0.5) * 2
    h = np.where(back, -0.009 * step(0.42, 0.70, f), 0)
    return h + groove(z + 0.015, 0.006, 0.004)


def shell_paint(c):
    x, y, z = c.P.T
    c.col[:] = ink(c.col, np.maximum(np.abs(z - 0.055) - 0.010, np.where(np.abs(c.N[:, 2]) < 0.5, 0, 1)), np.array([0.50, 0.012, 0.22]))
    plate_ = np.where(np.abs(c.N[:, 1]) > 0.7, rrect2(x, z, 0.17, -0.055, 0.060, 0.022, 0.004), 1)
    c.col[:] = ink(c.col, plate_, WHITE * 0.8)
    c.col[:] = ink(c.col, np.where(np.abs(c.N[:, 1]) > 0.7, text(x - 0.17, z + 0.055, "NP 1000", 0.018), 1), np.array([0.02, 0.02, 0.02]))


add(plate("ink", [(-HX, -HY), (HX, -HY), (HX, HY), (-HX, HY)], np.full(4, -0.095), np.full(4, 0.085), "z", 0.028, 3), atlas=True, detail=fins, paint=shell_paint, group=g, far=2, dense=1.1)
# Driver box on the back, and its gland.
add(rbox("alu", (0, 0.03, -0.140), (0.115, 0.075, 0.048), 0.012, 2), atlas=True, group=g, far=1, dense=0.8,
    detail=lambda P, N: groove(np.abs(P[:, 2] + 0.150), 0.004, 0.003) + bolts(P, [(sx * 0.098, 0.03 + sy * 0.058, -0.188) for sx in (-1, 1) for sy in (-1, 1)], 0.007, 0.004))
add(tube("rubber", [(0.05, -0.040, -0.150), (0.05, -0.10, -0.165), (0.03, -0.17, -0.13), (0.0, -0.235, -0.05), (0.0, -0.30, -0.02)], 0.009, 6, corner=0.05), group=g, far=1)


# The glass: a frame, and nine lenses behind it.
def lenses(P, N):
    x, y, _ = P.T
    u, v = ((x + 0.255) / 0.170), ((y + 0.174) / 0.116)
    a, b = (u % 1 - 0.5) * 0.170, (v % 1 - 0.5) * 0.116
    r = np.hypot(a, b * 1.3)
    return -0.012 * step(0.062, 0.02, r) + 0.0014 * np.cos(r * 520) * (r < 0.062)


def lens_paint(c):
    x, y, _ = c.P.T
    a, b = (((x + 0.255) / 0.170) % 1 - 0.5) * 0.170, (((y + 0.174) / 0.116) % 1 - 0.5) * 0.116
    r = np.hypot(a, b * 1.3)
    c.col[:] = np.array([0.92, 0.90, 0.84]) * (0.45 + 0.55 * step(0.074, 0.055, r))[:, None]
    c.ao[:] = 1


add(rbox("lamp", (0, 0, 0.082), (0.258, 0.176, 0.010), 0.004, 1), atlas=True, detail=lenses, paint=lens_paint, group=g, far=2, dense=1.0, frost=0, wear=0)
for y0, y1 in ((0.176, 0.200), (-0.200, -0.176)):
    add(rbox("alu", (0, (y0 + y1) / 2, 0.088), (0.284, 0.012, 0.010), 0.003, 1), group=g, far=1)
for s in (-1, 1):
    add(rbox("alu", (s * 0.271, 0, 0.088), (0.013, 0.200, 0.010), 0.003, 1), group=g, far=1)
# A visor: a bent sheet over the top and down both sides.
vis = [(-0.292, -0.05, 0.085), (-0.292, 0.205, 0.085), (0.292, 0.205, 0.085), (0.292, -0.05, 0.085)]
q0 = bend(vis, 0.03, 3)
q1 = [np.array([p[0] * 1.03, p[1] * 1.04 + 0.004, 0.085 + 0.15 * step(-0.06, 0.18, p[1]) + 0.02]) for p in q0]
n = len(q0)
v = [np.asarray(p) for p in q0] + q1 + [np.asarray(p) * [0.985, 0.985, 1] for p in q0] + [p * [0.985, 0.985, 1] for p in q1]
f = []
for i in range(n - 1):
    f += [[i, i + 1, n + i + 1, n + i], [2 * n + i, 3 * n + i, 3 * n + i + 1, 2 * n + i + 1], [n + i, n + i + 1, 3 * n + i + 1, 3 * n + i]]
o = slot(steel._finish(mesh(steel._name("visor"), np.array(v), f), 35), "ink")
steel.EDGES[o.name] = np.zeros((0, 3), np.float32)
steel._orient(o, lambda C: C * [1, 1, 0] * np.where(np.linalg.norm(C[:, :2] / [0.292, 0.205], axis=1) > 0.99, 1, 0)[:, None])
add(o, group=g, far=2)
# Trunnions for the yoke.
for s in (-1, 1):
    add(lathe("steel", [(0.030, 0.298), (0.030, 0.318), (0.016, 0.318), (0.016, 0.352), (0, 0.352)], (0, 0, 0), (s, 0, 0), 10), group=g, far=1)
# Snow lying on it, and rime on the windward side.
add(caps([(-0.12, -0.01, 0.15, 0.075, 0.045), (0.10, -0.02, 0.17, 0.080, 0.060), (0.22, 0.02, 0.07, 0.055, 0.03)], HY, 0.018, 130, 0.05), group=g, far=2)

# `yoke`: the fork that holds the head, for the top of a spot's mast. Origin at the head's pivot, mast below.
g = "yoke"
arm = bend([(-0.335, 0.035, 0), (-0.335, -0.30, 0), (0.335, -0.30, 0), (0.335, 0.035, 0)], 0.07, 4)
add(sweep("galv", arm, rrect(0.026, 0.007, 0.004, 1), up=(0, 0, 1)), group=g, far=2)
add(lathe("galv", [(0.060, -0.62), (0.072, -0.62), (0.072, -0.40), (0.060, -0.385), (0.050, -0.32), (0.050, -0.306), (0, -0.306)], (0, 0, 0), "y", 14), group=g, far=2)
for y in (-0.56, -0.46):
    bolt((0.070, y, 0), "x", 0.012, 0.02, g)
add(caps([(-0.10, 0.0, 0.13, 0.030, 0.035), (0.14, 0.0, 0.10, 0.028, 0.025)], -0.293, 0.015, 60, 0.04), group=g, far=1)

# `crossarm`: a pylon's top. Origin at the lamps' height on the mast; the bar is 0.3 up and 2.2 long.
g = "crossarm"


def arm_detail(P, N):
    d = np.minimum(np.abs(np.abs(P[:, 0]) - 0.19), np.abs(np.abs(P[:, 0]) - 1.02))
    return groove(d, 0.006, 0.003)


add(rbox("galv", (0, 0.30, 0), (1.10, 0.062, 0.050), 0.012, 2), atlas=True, detail=arm_detail, group=g, far=2, dense=0.9)
for s in (-1, 1):
    add(rbox("ink", (s * 1.103, 0.30, 0), (0.006, 0.066, 0.054), 0.004, 1), group=g, far=0)
    # Hangers down to the heads, with the angle scale plates.
    for z in (-0.045, 0.045):
        add(plate("galv", [(s * 0.85 - 0.07, 0.36), (s * 0.85 + 0.07, 0.36), (s * 0.85 + 0.045, 0.10), (s * 0.85 - 0.045, 0.10)], z - 0.005 * np.sign(z) - 0.004, z + 0.012 * np.sign(z) + 0.004, "z", 0.0), group=g, far=2)
        bolt((s * 0.85, 0.30, z + np.sign(z) * 0.012), "z" if z > 0 else (0, 0, -1), 0.016, 0.014, g)
    add(rbox("galv", (s * 0.85, 0.085, 0), (0.20, 0.018, 0.090), 0.008, 1), group=g, far=2)
    # Stays from the mast to the bar.
    add(sweep("galv", [(s * 0.10, -0.12, 0), (s * 0.56, 0.255, 0)], rrect(0.020, 0.016, 0.004, 1), up=(0, 0, 1)), group=g, far=2)
    # Cable: out of the box, along the bar, a drip loop into each head.
    add(tube("rubber", [(s * 0.06, 0.02, 0.10), (s * 0.12, 0.22, 0.085), (s * 0.40, 0.225, 0.075), (s * 0.66, 0.225, 0.075), (s * 0.72, 0.10, 0.10), (s * 0.80, 0.05, 0.06), (s * 0.84, 0.075, 0.03)], 0.010, 6, corner=0.06), group=g, far=1)
    add(caps([(s * 0.35, 0.0, 0.22, 0.045, 0.050), (s * 0.78, 0.0, 0.26, 0.050, 0.065), (s * 0.60, 0.005, 0.12, 0.04, 0.035)], 0.36, 0.020, 110, 0.05), group=g, far=2)
add(rbox("galv", (0, 0.30, 0), (0.175, 0.090, 0.110), 0.010, 1), atlas=True, group=g, far=2, dense=0.9,
    detail=lambda P, N: bolts(P, [(sx * 0.145, 0.30 + sy * 0.062, sz * 0.110) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)], 0.014, 0.009))
add(lathe("galv", [(0.098, -0.30), (0.110, -0.30), (0.110, -0.06), (0.098, -0.04), (0.090, 0.21)], (0, 0, 0), "y", 14), group=g, far=2)
add(lathe("galv", [(0.085, 0.38), (0.085, 0.44), (0.05, 0.475), (0, 0.48)], (0, 0, 0), "y", 12), group=g, far=2)
add(caps([(0.0, 0.0, 0.085, 0.085, 0.05)], 0.46, 0.018, 50, 0.04), group=g, far=1)
# Junction box.
add(rbox("ink", (0, -0.02, 0.150), (0.075, 0.105, 0.045), 0.008, 1), atlas=True, group=g, far=1, dense=1.0,
    detail=lambda P, N: groove(np.where(N[:, 2] > 0.5, rrect2(P[:, 0], P[:, 1], 0, -0.02, 0.062, 0.092, 0.008), 1), 0.005, 0.004),
    paint=lambda c: c.col.__setitem__(slice(None), ink(c.col, np.where(c.N[:, 2] > 0.5, np.maximum(np.abs(c.P[:, 0]) - (0.030 - (c.P[:, 1] + 0.05) * 0.55), np.abs(c.P[:, 1] + 0.022) - 0.030), 1), np.array([0.70, 0.36, 0.02]))))


# `sleeve`: a crash pad laced round the foot of a mast, 1.9 m high, its half width 0.17.
g = "sleeve"
PH = 1.9


def pad_field(P):
    q = np.column_stack([np.abs(P[:, 0]) - 0.115, np.abs(P[:, 1] - PH / 2 - 0.02) - PH / 2 + 0.05, np.abs(P[:, 2]) - 0.115])
    d = np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - 0.05
    # It is cinched by three straps.
    for y in (0.32, 0.98, 1.64):
        d = d + 0.016 * np.exp(-((P[:, 1] - y) / 0.05) ** 2)
    return d


def pad_detail(P, N):
    x, y, z = P.T
    h = np.zeros(len(P))
    for s in (0.32, 0.98, 1.64):
        h += 0.004 * step(0.024, 0.020, np.abs(y - s))
        h += 0.006 * np.sin(np.arctan2(x, z) * 9 + s * 5) * np.exp(-(np.abs(y - s) / 0.13)) * step(0.02, 0.05, np.abs(y - s))
    h += 0.004 * (fbm(P * [5, 2.2, 5], 61, 3) - 0.5)
    return h + groove(np.where(N[:, 0] > 0.5, np.abs(z), 1), 0.008, 0.005)


def pad_paint(c):
    x, y, z = c.P.T
    c.col[:] = ink(c.col, 0.62 - y + 0.10 * np.where(np.abs(c.N[:, 0]) > np.abs(c.N[:, 2]), z, x), np.array(SLOTS["bag"][0]))
    c.col[:] = ink(c.col, np.abs(0.62 - y + 0.10 * np.where(np.abs(c.N[:, 0]) > np.abs(c.N[:, 2]), z, x)) - 0.008, WHITE)
    front = np.abs(c.N[:, 2]) > 0.6
    c.col[:] = ink(c.col, np.where(front, text(np.where(c.N[:, 2] < 0, -x, x) * -1, y - 1.32, "NP", 0.15, 0.16), 1), WHITE)
    for s in (0.32, 0.98, 1.64):
        c.col[:] = ink(c.col, np.abs(y - s) - 0.021, SLOTS["strap"][0])
        c.col[:] = ink(c.col, np.maximum(np.abs(y - s) - 0.027, np.abs(z - 0.09) - 0.022) + np.where(c.N[:, 0] > 0.5, 0, 1), np.array([0.40, 0.41, 0.44]))


add(soft("pad", pad_field, (-0.22, -0.05, -0.22), (0.22, 2.0, 0.22), 0.022, 420, "pad3" + inspect.getsource(pad_field)), atlas=True, field=pad_field, detail=pad_detail, paint=pad_paint, group=g, far=2, dense=0.8, wear=0)
add(heap([(0.0, 0.0, 0.42, 0.20), (-0.26, 0.16, 0.24, 0.12), (0.28, 0.05, 0.22, 0.13), (0.02, -0.30, 0.24, 0.17), (0.10, 0.32, 0.18, 0.08)], -0.12, 0.034, 260), atlas=True, detail=packed, paint=snowy, group=g, far=2, dense=0.35, frost=0, wear=0)

# ---------------------------------------------------------------- gates
# `ballast`: what keeps a post up: a skid of square tube with two bags of snow over it.
g = "ballast"
for s in (-1, 1):
    add(rbox("galv", (s * 0.36, 0.06, 0), (0.035, 0.035, 0.44), 0.008, 1), group=g, far=2)
    add(rbox("galv", (0, 0.06, s * 0.30), (0.36, 0.030, 0.030), 0.008, 1), group=g, far=2)
add(rbox("ink", (0, 0.13, 0), (0.17, 0.10, 0.17), 0.014, 1), group=g, far=2)


def bags(P):
    d = np.full(len(P), 9.0)
    for sx, y, z, w in ((-1, 0.20, 0.03, 0.34), (1, 0.19, -0.03, 0.36)):
        q = np.abs(P - [sx * 0.30, y, z]) - np.array([0.125, 0.10, w]) + 0.085
        b = np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - 0.085
        # Slumped over the tube, pinched at the neck.
        b = b + 0.05 * np.abs(P[:, 2] - z) ** 2 / w ** 2 * (P[:, 1] > y) + 0.016 * np.sin(P[:, 2] * 17 + sx) * 0.5
        d = np.minimum(d, b)
    return d


def bag_detail(P, N):
    h = 0.010 * (fbm(P * [7, 5, 7], 63, 3) - 0.5) + 0.004 * np.sin(P[:, 0] * 60 + 3 * fbm(P * 4, 64, 2)) * step(0.24, 0.34, np.abs(P[:, 2]))
    h += 0.003 * step(0.016, 0.012, np.abs(np.abs(P[:, 2]) - 0.16))
    return h


def bag_paint(c):
    x, y, z = c.P.T
    c.col[x > 0] = np.array(SLOTS["pad"][0])
    c.col[:] = ink(c.col, np.abs(np.abs(z) - 0.16) - 0.014, SLOTS["strap"][0])
    c.col[:] = ink(c.col, np.where((np.abs(c.N[:, 0]) > 0.5), text(np.where(x > 0, z, -z), y - 0.19, "NP", 0.07, 0.17), 1), WHITE)


add(soft("bag", bags, (-0.52, 0.0, -0.46), (0.52, 0.42, 0.46), 0.022, 620, "bags4"), atlas=True, field=bags, detail=bag_detail, paint=bag_paint, group=g, far=2, dense=0.7, wear=0)
add(caps([(-0.30, 0.08, 0.10, 0.17, 0.045), (0.30, -0.12, 0.11, 0.15, 0.05), (0.29, 0.14, 0.08, 0.10, 0.03)], 0.285, 0.020, 150, 0.05), group=g, far=2)
add(heap([(-0.30, 0.30, 0.34, 0.12), (0.34, -0.26, 0.34, 0.13), (0.30, 0.34, 0.26, 0.08), (-0.34, -0.30, 0.26, 0.09), (0.0, -0.44, 0.30, 0.10)], -0.15, 0.036, 300), atlas=True, detail=packed, paint=snowy, group=g, far=2, dense=0.3, frost=0, wear=0)

# `beacon`: the lantern on a checkpoint's post, 0.4 high. Origin at its middle.
g = "beacon"
add(lathe("beacon", [(0.215, -0.135), (0.232, -0.10), (0.232, 0.10), (0.215, 0.135)], (0, 0, 0), "y", 20), group=g, far=2)
add(lathe("ink", [(0.17, -0.22), (0.30, -0.22), (0.31, -0.20), (0.30, -0.155), (0.20, -0.135)], (0, 0, 0), "y", 20), group=g, far=2)
add(lathe("ink", [(0.20, 0.135), (0.30, 0.150), (0.31, 0.175), (0.22, 0.235), (0.06, 0.26), (0, 0.26)], (0, 0, 0), "y", 20), group=g, far=2)
for i in range(6):
    a = i / 6 * 2 * np.pi
    add(tube("ink", [(np.cos(a) * 0.265, -0.17, np.sin(a) * 0.265), (np.cos(a) * 0.265, 0.17, np.sin(a) * 0.265)], 0.011, 5), group=g, far=1)
add(caps([(0.03, 0.02, 0.22, 0.20, 0.07), (-0.10, -0.05, 0.10, 0.12, 0.05)], 0.225, 0.022, 120, 0.05), group=g, far=2)

# `hood`: the bucket round a start lamp, open toward -z. `lens`: what lights up in it.
g = "hood"
add(lathe("ink", [(0.40, -0.02), (0.44, -0.03), (0.455, -0.16), (0.47, -0.17), (0.50, -0.16), (0.50, -0.02), (0.47, 0.0), (0.40, 0.02)], (0, 0, 0), "z", 28), group=g, far=2)
v, f = [], []
for i in range(15):
    a = np.radians(-20 + 220 * i / 14)
    l = 0.30 * np.sin(np.clip((a + 0.35) / (np.pi + 0.7), 0, 1) * np.pi) ** 0.7
    c_, s_ = np.cos(a), np.sin(a)
    v += [[c_ * 0.505, s_ * 0.505, -0.14], [c_ * 0.505, s_ * 0.505, -0.16 - l], [c_ * 0.490, s_ * 0.490, -0.16 - l], [c_ * 0.490, s_ * 0.490, -0.14]]
    if i:
        b, a_ = (i - 1) * 4, i * 4
        f += [[b + j, a_ + j, a_ + (j + 1) % 4, b + (j + 1) % 4] for j in range(3)]
o = slot(steel._finish(mesh(steel._name("brim"), np.array(v), f), 35), "ink")
steel.EDGES[o.name] = np.zeros((0, 3), np.float32)
steel._orient(o, lambda C: C * [1, 1, 0] * np.where(np.hypot(C[:, 0], C[:, 1]) > 0.500, 1, 0)[:, None])
add(o, group=g, far=2)
add(caps([(0.0, -0.20, 0.20, 0.13, 0.05), (0.16, -0.14, 0.12, 0.08, 0.035), (-0.17, -0.18, 0.13, 0.10, 0.04)], lambda x, z: np.sqrt(np.maximum(0.505 ** 2 - x ** 2, 0)), 0.022, 120, 0.05), group=g, far=2)
g = "lens"


def fresnel(P, N):
    r = np.hypot(P[:, 0], P[:, 1])
    return 0.004 * np.abs(((r / 0.035) % 1) - 0.5) + 0.002 * np.cos(P[:, 0] * 2 * np.pi / 0.03) * np.cos(P[:, 1] * 2 * np.pi / 0.03)


def lens_white(c):
    r = np.hypot(c.P[:, 0], c.P[:, 1])
    c.col[:] = np.array([0.9, 0.9, 0.9]) * (0.72 + 0.28 * step(0.7, 0.2, ((r / 0.035) % 1)))[:, None]
    c.ao[:] = 1


add(lathe("white", [(0, -0.072), (0.25, -0.060), (0.42, -0.03), (0.44, 0.0)], (0, 0, 0), "z", 24, angle=60), atlas=True, detail=fresnel, paint=lens_white, group=g, far=2, dense=0.8, frost=0, wear=0)

# ---------------------------------------------------------------- held up in the crowd
# Origin in the glove, +y up, the back of a phone toward +z.
g = "phone"
add(rbox("ink", (0, 0.075, 0), (0.078, 0.040, 0.005), 0.004, 1), group=g, far=2)
add(rbox("lamp", (0, 0.075, -0.0055), (0.072, 0.035, 0.001), 0.0005, 1), group=g, far=2)
add(rbox("cyan", (0.055, 0.090, 0.0055), (0.008, 0.008, 0.001), 0.0005, 1), group=g, far=2)
g = "bell"
add(tube("strap", [(-0.035, 0.055, 0), (-0.035, 0.0, 0), (0.035, 0.0, 0), (0.035, 0.055, 0)], 0.008, 5), group=g, far=2)
add(plate("magenta", [(-0.045, 0.055), (0.045, 0.055), (0.075, 0.190), (-0.075, 0.190)], [-0.030, -0.030, -0.050, -0.050], [0.030, 0.030, 0.050, 0.050], "z", 0.0), group=g, far=2)
add(rbox("white", (0, 0.183, 0), (0.077, 0.008, 0.052), 0.002, 1), group=g, far=2)
for q in ("cyan", "pink"):
    add(tube(q, [(0, -0.05, 0), (0, 0.26, 0)], 0.013, 6), group="stick_" + q, far=2)

GROUPS = list(dict.fromkeys(p["group"] for p in M.parts))
for g in GROUPS:
    log(g, sum(sum(len(f.vertices) - 2 for f in p["o"].data.polygons) for p in M.parts if p["group"] == g), "tris")
#: Where each piece goes for a picture of them all.
SPOT = {"packed": (-1.3, 0, 0), "phone": (1.9, 0.3, 0.6), "bell": (2.1, 0.3, 0.6), "stick_cyan": (2.3, 0.3, 0.6), "stick_pink": (2.4, 0.3, 0.6), "saddle": (-1.3, 0.5, 0), "foot": (-1.3, 0, 0), "heap": (-2.6, 0, 0.3), "head": (0, 1.2, 0), "yoke": (0, 1.2, 0), "crossarm": (0, 2.2, -0.3),
        "sleeve": (1.4, 0, -0.4), "ballast": (0, 0, 0.6), "beacon": (2.4, 1.2, 0), "hood": (2.6, 0.55, 0.9), "lens": (2.6, 0.55, 0.9)}
OUT = os.path.join(SCRATCH, "park")
os.makedirs(OUT, exist_ok=True)
VIEWS = [(2.2, 1.0, -7.5), (-3.0, 1.6, 7.0)]
if MODE == "draft":
    draft([moved(p["o"], SPOT[p["group"]]) for p in M.parts], os.path.join(OUT, "draft.png"), (0, 1.15, 0), VIEWS, (1000, 760), 62, 12, 0.0)
    sys.exit()

M.paint(ao_samples=20)
LEVELS = {}
for g in GROUPS:
    LEVELS[g] = (g, 0, 1)
for g, r in (("foot", 0.45), ("packed", 0.45), ("saddle", 0.5), ("head", 0.3), ("yoke", 0.5), ("crossarm", 0.3), ("sleeve", 0.4), ("ballast", 0.35), ("beacon", 0.5)):
    LEVELS[g + "Far"] = (g, 2, r)
parts = {n: M.level(*a) for n, a in LEVELS.items()}
log("levels", {k: len(v["index"]) // 3 for k, v in parts.items()})
if MODE == "look":
    which = args()[1:]
    if which:
        M.show([dict(parts[g]) for g in which], os.path.join(OUT, "look.png"), (0, 0.15, 0), [(1.4, 0.7, 2.4), (-1.6, 0.5, -2.2)], (900, 700), 50, 16, None)
    else:
        M.show([dict(parts[g], position=parts[g]["position"] + np.array(SPOT[g])) for g in GROUPS], os.path.join(OUT, "look.png"), (0, 1.15, 0), VIEWS, (1000, 760), 62, 16, 0.0)

# The pieces' maps and the trim sheet, in one: trims below, pieces above them on the left, prints on the right.
Z = np.load(os.path.join(OUT, "trims.npz"))
form, col = Z["M"].astype(np.float32), Z["C"].astype(np.float32) ** (1 / 2.2)
k = S2 // 2
form[k:, :k], col[k:, :k] = M.maps[0], M.maps[1]
for p in parts.values():
    p["uv"] = p["uv"] * 0.5 + np.array([0, 0.5], np.float32)
export("park", parts, json.loads(str(Z["meta"])), small=("normal", "mat"))
one = np.ones((S2, S2), np.float32)
save_image(np.dstack([form, one]), "park", 58)
save_image(np.dstack([col, one]), "park-paint", 62)
log("built")
