"""
The gondola line's towers and stations. Heights, widths, the thin saddles the
cabins' roofs pass under, the core, the posts and the roof are the game's
(gondola.js `_build`, STATION in meshes.js).

    blender -b --factory-startup -t 3 -P art/machines/line.py -- [draft|tris|full]

Pieces: `base` stands on the ground, `pole` is POLE meters tall and stretched
to fit, `head` hangs at the cable, `station` on the ground, `bull` turns.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from hard import *  # noqa: F403

MODE = (args() or ["full"])[0]
reset()
M = Model("line", 2048, frost=0.5, ground=0)
add = M.add
MAG, VIO, SILVER = np.array(SLOTS["magenta"][0]), np.array(SLOTS["violet"][0]), (0.50, 0.52, 0.60)
DARK = (0.022, 0.022, 0.028)
HALF, HW = 3.4, 1.3
POLE = 16.0


def cylinder(r0, r1, h, sides, y0=0.0, rows=2):
    t = np.linspace(0, 1, rows)
    return [(r0 + (r1 - r0) * k, y0 + h * k) for k in t]


# --------------------------------------------------------------------- pole

def pole_r(y):
    return 0.60 - 0.24 * y / POLE


def pole_paint(c):
    y = c.P[:, 1]
    c.col[:] = ink(c.col, 3.6 - y, np.array(SLOTS["galv"][0]))
    c.col[:] = ink(c.col, np.abs(y - 3.6) - 0.05, SILVER)
    for q in (13.6, 14.3):
        c.col[:] = ink(c.col, np.abs(y - q) - 0.16, MAG)
    # Streaks run down from the seams.
    a = np.arctan2(c.P[:, 0], c.P[:, 2])
    s = fbm(np.column_stack([a * 5, y * 0.25, a * 0]), 70, 3)
    c.col *= (0.72 + 0.5 * s)[:, None]


def pole_detail(P, N):
    y = P[:, 1]
    h = np.zeros(len(P))
    for q in (3.2, 6.4, 9.6, 12.8):
        h += 0.012 * np.exp(-((y - q) / 0.022) ** 2) * (0.8 + 0.4 * noise(P * 40, 3))
    a = np.arctan2(P[:, 0], P[:, 2])
    return h + 0.010 * np.exp(-((a - 2.4 + 0.3 * np.floor(y / 3.2)) * 0.5 / 0.018) ** 2)


prof = [(pole_r(0) , 0.0), (pole_r(POLE), POLE), (0.0, POLE + 0.02)]
pole = lathe("violet", [(pole_r(y), y) for y in (0, 5.3, 10.6, POLE)] + [(0, POLE + 0.02)], (0, 0, 0), "y", 20)
add(pole, atlas=True, group="pole", paint=pole_paint, detail=pole_detail, far=2, dense=0.42, wear=0.0, frost=0.4)
# The ladder up its back, on standoffs.
for s in (-1, 1):
    add(sweep("steel", [(s * 0.2, y, -pole_r(y) - 0.17) for y in (2.6, POLE - 0.3)], rrect(0.022, 0.012, 0.004, 1), up=(1, 0, 0)), group="pole", far=1)
for i in range(38):
    y = 2.8 + i * 0.345
    add(tube("steel", [(-0.2, y, -pole_r(y) - 0.17), (0.2, y, -pole_r(y) - 0.17)], 0.013, 4, caps=False), group="pole", far=0)
for y in (3.0, 6.0, 9.0, 12.0, 15.2):
    add(rbox("steel", (0, y, -pole_r(y) - 0.09), (0.21, 0.018, 0.09), 0.005, 1), group="pole", far=0)

# --------------------------------------------------------------------- base


def base_paint(c):
    s = step(0.42, 0.62, fbm(c.P * [2.2, 5, 2.2], 80, 4))[:, None] * (0.35 + 0.65 * (c.N[:, 1] > 0.5))[:, None]
    c.col *= (0.75 + 0.45 * fbm(c.P * 7, 81, 3))[:, None]
    c.col[:] = c.col * (1 - s) + np.array([0.70, 0.74, 0.82]) * s


add(rbox("concrete", (0, 0.0, 0), (1.2, 0.5, 1.2), 0.06, 2), atlas=True, group="base", paint=base_paint, far=2, wear=0, frost=0, dense=0.5, plain=lambda c, n: n[:, 1] < -0.5)
add(lathe("galv", [(0.86, 0.49), (0.86, 0.56), (0.84, 0.58), (0.62, 0.58)], (0, 0, 0), "y", 20), group="base", far=1)
for i in range(12):
    a = i / 12 * 2 * np.pi
    add(lathe("steel", [(0.045, 0.57), (0.045, 0.63), (0.022, 0.635), (0.022, 0.69), (0, 0.69)], (np.cos(a) * 0.76, 0, np.sin(a) * 0.76), "y", 6), group="base", far=0)
for i in range(8):
    R = turn(ay=(i + 0.5) / 8 * 2 * np.pi)
    add(moved(plate("galv", [(0.58, 0.57), (0.80, 0.57), (0.60, 0.92)], -0.012, 0.012, r=0.003, seg=1), rot=R), group="base", far=0)


# Crash pads, strapped on.
def pad(P):
    a, r = np.arctan2(P[:, 0], P[:, 2]), np.hypot(P[:, 0], P[:, 2])
    t = np.mod(a / (2 * np.pi) * 6, 1) - 0.5
    q = np.column_stack([t / 6 * 2 * np.pi * 0.72, P[:, 1] - 1.95, r - 0.715])
    e = np.maximum(np.abs(q) - np.array([0.36, 0.95, 0.085]) + 0.06, 0)
    d = np.linalg.norm(e, axis=1) - 0.06
    for y in (1.35, 1.95, 2.55):
        d = d + 0.022 * np.exp(-((P[:, 1] - y) / 0.05) ** 2)
    return d


def pad_paint(c):
    y = c.P[:, 1]
    a = np.arctan2(c.P[:, 0], c.P[:, 2])
    c.col[:] = ink(c.col, np.where(np.mod(np.floor(a / (2 * np.pi) * 6 + 0.0), 2) > 0, -1, 1), (0.055, 0.020, 0.150))
    for q in (1.35, 2.55):
        c.col[:] = ink(c.col, np.abs(y - q) - 0.035, DARK)


add(soft("pad", pad, (-0.9, 0.9, -0.9), (0.9, 3.0, 0.9), 0.022, 1300, "pad2", keep=lambda P: np.hypot(P[:, 0], P[:, 2]) > 0.68), atlas=True, group="base", paint=pad_paint, far=1, dense=0.7, wear=0, frost=0.8)
add(lathe("pad", [(0.80, 1.0), (0.80, 2.88), (0.60, 2.92)], (0, 0, 0), "y", 8), group="base", first=2, far=2, occludes=False, keep=3)

# --------------------------------------------------------------------- head
# Origin at the top of the cables. Nothing but the saddles beyond x = INNER.
INNER = HALF - HW - 0.35
beam = [(0.0, -1.35), (0.55, -1.30), (INNER, -0.50), (INNER, -0.05), (0.55, 0.22), (0.0, 0.34)]


def beam_detail(P, N):
    x, y = np.abs(P[:, 0]), P[:, 1]
    f = np.abs(N[:, 2]) > 0.6
    h = np.zeros(len(P))
    for cx, cy, r in ((0.62, -0.52, 0.25), (1.10, -0.42, 0.19), (1.48, -0.33, 0.13)):
        d = np.hypot(x - cx, y - cy) - r
        h = h + groove(d, 0.03, 0.05) + np.where(d < 0, -0.05, 0) + 0.012 * np.exp(-((d - 0.025) / 0.018) ** 2)
    return np.where(f, h, 0)


def beam_paint(c):
    x, y = np.abs(c.P[:, 0]), c.P[:, 1]
    f = np.abs(c.N[:, 2]) > 0.6
    for cx, cy, r in ((0.62, -0.52, 0.25), (1.10, -0.42, 0.19), (1.48, -0.33, 0.13)):
        c.col[:] = ink(c.col, np.where(f, np.hypot(x - cx, y - cy) - r, 1), (0.006, 0.006, 0.009))
    c.col[:] = ink(c.col, 1.62 - x, MAG)


add(plate("violet", [(x, y) for x, y in beam], -0.30, 0.30, axis="z", r=0.02, seg=1), atlas=True, mirror=True, group="head", detail=beam_detail, paint=beam_paint, far=2, dense=0.8, wear=0.25, frost=0.3)
add(plate("steel", [(INNER - 0.1, -0.063), (HALF + 0.19, -0.063), (HALF + 0.20, -0.045), (HALF + 0.19, -0.027), (INNER - 0.1, -0.027)], -0.55, 0.55, axis="z", r=0.004, seg=1), mirror=True, group="head", far=2, keep=3)
add(rbox("pink", (HALF + 0.205, -0.045, 0), (0.012, 0.016, 0.53), 0.005, 1), mirror=True, group="head", far=2, keep=3)
add(lathe("violet", [(0.37, -1.6), (0.37, 0.40), (0.33, 0.50), (0, 0.51)], (0, 0, 0), "y", 18), group="head", far=2, keep=2)
add(lathe("ink", [(0.16, 0.50), (0.16, 0.56), (0.12, 0.58)], (0, 0, 0), "y", 12), group="head", far=1)
add(lathe("beacon", [(0.12, 0.57), (0.12, 0.70), (0.09, 0.76), (0, 0.79)], (0, 0, 0), "y", 12), group="head", far=2, keep=2)
# A platform to work from, railed, each side of the pole.
for s in (-1, 1):
    add(rbox("deck", (0, -1.72, s * 0.80), (1.05, 0.02, 0.40), 0.006, 1), group="head", far=1)
    rail = [(-1.03, -1.72, s * 0.42), (-1.03, -0.72, s * 0.42), (-1.03, -0.72, s * 1.18), (1.03, -0.72, s * 1.18), (1.03, -0.72, s * 0.42), (1.03, -1.72, s * 0.42)]
    add(tube("steel", rail, 0.022, 5), group="head", far=0)
    add(tube("steel", [(-1.03, -1.22, s * 1.18), (1.03, -1.22, s * 1.18)], 0.018, 5), group="head", far=0)
    for x in (-1.03, 0, 1.03):
        add(tube("steel", [(x, -1.72, s * 1.18), (x, -0.72, s * 1.18)], 0.020, 5), group="head", far=0)
    add(tube("violet", [(0, -2.35, s * 0.34), (0, -1.76, s * 1.05)], 0.05, 6), group="head", far=0)
# Rope hardware by the saddles' roots: rollers on a rocker.
for z in (-0.36, -0.12, 0.12, 0.36):
    add(lathe("rubber", [(0.085, -0.05), (0.10, -0.04), (0.10, 0.04), (0.085, 0.05), (0, 0.05)], (INNER - 0.24, 0.10, z), "x", 12), mirror=True, group="head", far=0)
add(rbox("violet", (INNER - 0.24, 0.03, 0), (0.09, 0.05, 0.50), 0.015, 1), mirror=True, group="head", far=0)
# A lamp under each arm.
add(rbox("ink", (0.85, -1.20, 0), (0.18, 0.045, 0.10), 0.02, 1, turn(az=0.45)), mirror=True, group="head", far=0)
add(rbox("lamp", (0.87, -1.245, 0), (0.15, 0.010, 0.075), 0.006, 1, turn(az=0.45)), mirror=True, group="head", far=1)

# ------------------------------------------------------------------ station
HX, HZ, CORE, COREZ, CABLE, ROOF = 6.4, 6.2, 1.5, 3.6, 5.6, 9.1
S = "station"
sadd = lambda o, **k: add(o, group=S, **k)  # noqa: E731


def panes_core(P):
    side = np.maximum(rrect2(P[:, 2], P[:, 1], 0, 2.62, 2.85, 0.66, 0.08), np.maximum(0.045 - np.abs(np.abs(P[:, 2]) - 0.98), -9))
    side = np.where(np.abs(P[:, 0]) > 1.2, side, 9)
    ends = np.where(np.abs(P[:, 2]) > 3.3, rrect2(P[:, 0], P[:, 1], 0.45, 2.62, 0.72, 0.66, 0.08), 9)
    return np.minimum(side, ends)


def core_box(P):
    q = np.maximum(np.abs(P - [0, 1.6, 0]) - np.array([CORE, 2.4, COREZ]) + 0.18, 0)
    return np.linalg.norm(q, axis=1) - 0.18 + np.minimum(np.max(np.abs(P - [0, 1.6, 0]) - np.array([CORE, 2.4, COREZ]) + 0.18, axis=1), 0)


def core_shell(P):
    d = core_box(P)
    return scut(np.maximum(d, -d - 0.10), panes_core(P), 0.02)


def core_paint(c):
    P = c.P
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    side = np.abs(c.N[:, 0]) > 0.6
    u = np.where(side, np.where(x > 0, z, -z), np.where(z > 0, -x, x))
    w = 1.38 + 0.30 * np.clip(u / 3.6, -1, 1)
    c.col[:] = ink(c.col, y - w, MAG)
    c.col[:] = ink(c.col, np.abs(y - w - 0.06) - 0.016, SILVER)
    c.col[:] = ink(c.col, np.where(core_box(P) > -0.03, panes_core(P) - 0.055, 1), DARK)
    c.col[:] = ink(c.col, np.where(side, text(u + 2.55, y - 0.92, "1", 0.8, 0.17), 1), (0.72, 0.74, 0.80))
    v = rrect2(z, y, 1.9, 0.72, 0.85, 0.30, 0.05)
    c.col[:] = ink(c.col, np.where(side, v, 1), DARK)
    c.col[core_box(P) < -0.07] = SLOTS["trim"][0]


def core_detail(P, N):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    side = np.abs(N[:, 0]) > 0.6
    h = np.zeros(len(P))
    for q in (-2.4, -1.2, 0, 1.2, 2.4):
        h = h + np.where(side, groove(z - q, 0.010, 0.012), 0)
    h = h + groove(panes_core(P) - 0.055, 0.010, 0.008)
    v = rrect2(z, y, 1.9, 0.72, 0.85, 0.30, 0.05)
    h = h + np.where(side, louvers(y, v, 0.075, 0.022) + groove(v - 0.02, 0.012, 0.010), 0)
    door = rrect2(x, y, -0.72, 1.55, 0.42, 1.05, 0.04)
    return h + np.where(np.abs(N[:, 2]) > 0.6, groove(door, 0.012, 0.014), 0)


src = "".join(inspect.getsource(f) for f in (core_box, core_shell, panes_core))
core = soft("violet", core_shell, (-1.6, -0.9, -3.7), (1.6, 4.1, 3.7), 0.030, 2600, "k1" + src)
reslot(core, "trim", lambda c, n: core_box(c) < -0.075)
sadd(core, atlas=True, paint=core_paint, detail=core_detail, far=2, dense=0.55, plain=lambda c, n: (core_box(c) < -0.075) | (c[:, 1] < -0.5))
gl = soft("glass", lambda P: core_box(P) + 0.05, (-1.6, 1.8, -3.7), (1.6, 3.4, 3.7), 0.05, 400, "kg1" + src, keep=lambda P: panes_core(P) < 0.03)
add(gl, group="sglass", occludes=False, far=1)
add(copy(gl, "glassfar"), group=S, first=2, far=2, occludes=False)
sadd(plate("ink", [(-CORE - 0.14, -COREZ - 0.14), (CORE + 0.14, -COREZ - 0.14), (CORE + 0.14, COREZ + 0.14), (-CORE - 0.14, COREZ + 0.14)], 3.98, 4.14, axis="y", r=0.04, seg=2), far=2)
for s in (-1, 1):
    M.light([(CORE + 0.16, 4.06, -COREZ - 0.1), (CORE + 0.16, 4.06, COREZ + 0.1)], 1, far=2, glow="pink", w=1.6, group=S) if s > 0 else None
    M.light([(-CORE - 0.1, 4.06, s * (COREZ + 0.16)), (CORE + 0.1, 4.06, s * (COREZ + 0.16))], (0, 0, s), mirror=False, far=2, glow="pink", w=1.6, group=S)
# Inside: floor, a desk with screens, the operator, lamps.
sadd(rbox("trim", (0, 1.05, 0), (1.38, 0.04, 3.45), 0.01, 1), far=1)
sadd(rbox("lamp", (0.6, 3.82, 0), (0.05, 0.02, 2.9), 0.008, 1), mirror=True, far=1)
sadd(rbox("trim", (0.95, 1.95, 0.4), (0.34, 0.05, 1.5), 0.02, 1), mirror=True, far=1)
for z in (-0.5, 0.35, 1.2):
    sadd(rbox("ink", (1.02, 2.28, z), (0.025, 0.21, 0.34), 0.01, 1), mirror=True, far=0)
    sadd(rbox("screen", (0.99, 2.28, z), (0.008, 0.18, 0.31), 0.004, 1), mirror=True, far=1)
for x, z, j in ((0.45, 0.4, "jacket"), (-0.4, -1.6, "jackpink")):
    sadd(soft(j, lambda P, x=x, z=z: smin(capsule(P, (x, 1.1, z), (x, 2.36, z), 0.20, 0.21), capsule(P, (x - 0.02, 2.4, z), (x + 0.24, 2.12, z + 0.30), 0.09, 0.06), 0.05), (x - 0.4, 1.0, z - 0.4), (x + 0.5, 2.7, z + 0.6), 0.025, 260, f"op{x}{z}"), far=1)
    sadd(soft("helmet", lambda P, x=x, z=z: ellipsoid(P, (x, 2.72, z), (0.12, 0.15, 0.14)), (x - 0.2, 2.5, z - 0.2), (x + 0.2, 2.95, z + 0.2), 0.02, 90, f"oh{x}{z}"), far=1)
# The drive on top, the shaft up to the wheel.
sadd(lathe("violet", [(0.95, 4.10), (0.95, 4.35), (0.70, 4.62), (0.48, 4.75), (0.44, 5.30), (0.40, 5.70), (0, 5.72)], (0, 0, 0), "y", 24), far=2)
for s in (-1, 1):
    sadd(lathe("magenta", [(0, -0.95), (0.30, -0.93), (0.36, -0.80), (0.36, 0.50), (0.30, 0.62), (0.16, 0.66), (0.16, 0.95)], (0, 4.62, s * 2.0), (0, 0, -s), 18), far=1)
    for k in range(5):
        sadd(lathe("ink", [(0.37, -0.02), (0.385, 0), (0.37, 0.02)], (0, 4.62, s * (1.75 + k * 0.22)), "z", 18), far=0)
    sadd(rbox("ink", (0, 4.24, s * 2.1), (0.36, 0.12, 0.62), 0.03, 1), far=1)
# Steps to the door, a rail.
for s in (-1, 1):
    for i in range(4):
        sadd(rbox("deck", (-0.72 * -s * -1, 0.86 - i * 0.26, s * (3.74 + i * 0.26)), (0.46, 0.022, 0.14), 0.006, 1), far=1 if i % 2 else 0)
    sadd(tube("steel", [(-1.20 * s * s, 1.0, s * 3.66), (-1.20, 1.95, s * 3.66), (-1.20, 0.95, s * 4.70), (-1.20, -0.2, s * 4.70)], 0.022, 6), far=0)

# Posts, with arms spreading into the roof.
for px, pz in ((HX - 0.3, HZ - 0.5), (HX - 0.3, -HZ + 0.5)):
    sg = np.sign(pz)
    sadd(lathe("violet", [(0.21, -0.6), (0.21, 0.9), (0.165, 3.0), (0.15, 7.6), (0.17, ROOF + 0.02)], (px, 0, pz), "y", 14), mirror=True, far=2, keep=2)
    sadd(lathe("pad", [(0.22, 0.25), (0.31, 0.30), (0.31, 2.05), (0.22, 2.10)], (px, 0, pz), "y", 12), mirror=True, far=1)
    for y in (0.75, 1.6):
        sadd(lathe("ink", [(0.312, y - 0.03), (0.320, y), (0.312, y + 0.03)], (px, 0, pz), "y", 12), mirror=True, far=0)
    for a, b in (((px - 0.05, 7.2, pz), (px - 2.0, ROOF, pz)), ((px, 7.2, pz - sg * 0.05), (px, ROOF, pz - sg * 2.0))):
        sadd(tube("violet", [a, b], 0.085, 8), mirror=True, far=1)
# The roof: a shallow vault with lit rims, ribs below, snow above.
n = 13
xs = np.linspace(-HX, HX, n)
top = lambda x: ROOF + 0.30 + 0.16 * (1 - (x / HX) ** 2)  # noqa: E731
outline_ = [(x, ROOF + 0.02 + 0.10 * (1 - (x / HX) ** 2)) for x in xs] + [(x, top(x)) for x in xs[::-1]]
sadd(plate("ink", outline_, -HZ, HZ, axis="z", r=0.035, seg=1), far=2, keep=2)
for z in np.linspace(-HZ + 0.5, HZ - 0.5, 7):
    sadd(sweep("violet", [(x, ROOF - 0.02 + 0.10 * (1 - (x / HX) ** 2), z) for x in np.linspace(-HX + 0.2, HX - 0.2, 7)], rrect(0.05, 0.10, 0.01, 1)), far=0)
for s in (-1, 1):
    M.light([(x, ROOF + 0.16 + 0.12 * (1 - (x / HX) ** 2), s * (HZ + 0.03)) for x in np.linspace(-HX, HX, 7)], (0, 0, s), mirror=False, far=2, w=2.0, group=S)
M.light([(HX + 0.03, ROOF + 0.17, -HZ), (HX + 0.03, ROOF + 0.17, HZ)], 1, far=2, glow="pink", w=2.0, group=S)
for z in (-4.2, 0, 4.2):
    sadd(rbox("ink", (HALF, ROOF - 0.10, z), (0.16, 0.05, 0.75), 0.02, 1), mirror=True, far=1)
    sadd(rbox("lamp", (HALF, ROOF - 0.155, z), (0.12, 0.012, 0.70), 0.006, 1), mirror=True, far=2, keep=2)
sadd(caps([(-2.6, -1.2, 3.6, 4.6, 0.30), (2.9, 1.0, 3.3, 4.7, 0.34), (0.2, 3.2, 4.0, 2.4, 0.22), (3.6, -4.2, 2.3, 1.6, 0.2)], lambda x, z: 9.38 + 0.16 * (1 - (x / 6.4) ** 2), 0.09, 900, 0.5), far=2, keep=1.2)


# The sign, on both faces: letters that burn at night.
def sign_paint(c):
    x, y = c.P[:, 0] * np.where(c.P[:, 2] > 0, -1, 1), c.P[:, 1]
    f = np.abs(c.N[:, 2]) > 0.6
    c.col[:] = (0.004, 0.003, 0.010)
    c.col[:] = ink(c.col, np.where(f, text(x, y - 8.28, "NEON POWDER", 0.62, 0.15), 1), (0.90, 0.06, 0.52))
    c.col[:] = ink(c.col, np.where(f, np.abs(rrect2(x, y, 0, 8.28, 3.10, 0.46, 0.10)) - 0.022, 1), (0.03, 0.75, 0.90))


for s in (-1, 1):
    sadd(rbox("screen", (0, 8.28, s * (HZ - 0.25)), (3.25, 0.58, 0.07), 0.05, 2), atlas=True, paint=sign_paint, far=2, dense=1.1, wear=0, frost=0, plain=lambda c, n, s=s: n[:, 2] * s < 0.5)
    sadd(rbox("ink", (0, 8.28, s * (HZ - 0.36)), (3.30, 0.62, 0.06), 0.03, 1), far=1)
    for x in (-2.4, 2.4):
        sadd(tube("violet", [(x, 8.8, s * (HZ - 0.34)), (x, ROOF + 0.05, s * (HZ - 0.34))], 0.045, 6), far=0)

# ------------------------------------------------------------ the bull wheel
R = HALF
rim_ = [(R * np.cos(a), 0, R * np.sin(a)) for a in np.arange(48) / 48 * 2 * np.pi]
add(sweep("violet", rim_, [(-0.10, -0.09), (0.02, -0.12), (0.06, -0.12), (0.06, -0.085), (-0.005, -0.03), (-0.005, 0.03), (0.06, 0.085), (0.06, 0.12), (0.02, 0.12), (-0.10, 0.09)], closed=True, up=(0, 1, 0), angle=40), group="bull", far=2)
add(sweep("rubber", rim_, [(-0.004, -0.045), (0.012, -0.03), (0.012, 0.03), (-0.004, 0.045)], closed=True, up=(0, 1, 0)), group="bull", far=0)
for i in range(8):
    a = (i + 0.5) / 8 * 2 * np.pi
    d = np.array([np.cos(a), 0, np.sin(a)])
    add(sweep("violet", [d * 0.35, d * (R - 0.08)], rrect(0.05, 0.11, 0.012, 1), up=(0, 1, 0), scale=[1.4, 0.8]), group="bull", far=2, keep=3)
    b = (i + 1) / 8 * 2 * np.pi
    add(sweep("magenta", [np.array([np.cos(q), 0, np.sin(q)]) * 1.9 for q in np.linspace(a, a + np.pi / 4, 5)], rrect(0.03, 0.06, 0.01, 1), up=(0, 1, 0), caps=False), group="bull", far=1)
add(lathe("steel", [(0.52, -0.16), (0.56, -0.12), (0.56, 0.12), (0.52, 0.16), (0.30, 0.18), (0.28, 0.30), (0, 0.31)], (0, 0, 0), "y", 20), group="bull", far=2)
for i in range(10):
    a = i / 10 * 2 * np.pi
    add(lathe("steel", [(0.028, 0.15), (0.028, 0.195), (0, 0.2)], (np.cos(a) * 0.43, 0, np.sin(a) * 0.43), "y", 6), group="bull", far=0)
log("parts", len(M.parts), sum(sum(len(f.vertices) - 2 for f in p["o"].data.polygons) * (2 if p["mirror"] else 1) for p in M.parts), "tris")

if MODE == "tris":
    M.weigh()
    sys.exit()
if MODE == "draft":
    def gather(g, d):
        out = [moved(p["o"], d) for p in M.parts if p["group"] == g and p["first"] == 0]
        return out + [moved(moved(p["o"], flip=True), d) for p in M.parts if p["mirror"] and p["group"] == g and p["first"] == 0]
    objs = gather("base", (14, 0, 0)) + gather("pole", (14, 0, 0)) + gather("head", (14, 15.5, 0)) + gather("station", (0, 0, 0)) + gather("bull", (0, 5.55, 0))
    draft(objs, os.path.join(SCRATCH, "line-draft.png"), (6, 6.6, 0), [(13, 1.5, 26), (-14, 7, 20)], (900, 640), 46, 12, 0.0)
    sys.exit()

M.paint(ao_samples=20)
O = (0, 0, 0)
M.save({
    "base0": ("base", 0, 1), "pole0": ("pole", 0, 1), "head0": ("head", 0, 1), "head1": ("head", 1, 0.4),
    # Farther off, what stands together is one piece.
    "mast1": [("base", 1, 0.35, O, 1), ("pole", 1, 0.6, O, 1)],
    "tower2": [("base", 2, 0.2, O, 1), ("pole", 2, 0.3, O, 1), ("head", 2, 0.08, (0, POLE, 0), 1)],
    "station0": ("station", 0, 1), "station1": ("station", 1, 0.45), "sglass": ("sglass", 0, 1),
    "station2": [("station", 2, 0.16, O, 1), ("bull", 2, 0.12, (0, CABLE - 0.075, 0), 1)],
    "bull0": ("bull", 0, 1), "bull1": ("bull", 1, 0.4),
}, {"pole": POLE})
log("done")
