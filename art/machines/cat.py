"""
The snowcat. Its ride line (CAT_LINE in game/src/features/machines/meshes.js),
the ramps' width and the solid boxes are the game's; everything here fits them.

    blender -b --factory-startup -t 3 -P art/machines/cat.py -- [draft|full]
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from hard import *  # noqa: F403

MODE = (args() or ["full"])[0]
reset()

LINE = [(6.1, 0.05), (5.0, 0.38), (3.9, 0.95), (2.8, 1.62), (1.7, 2.2), (0.7, 2.5),
        (-0.9, 2.5), (-2.0, 2.2), (-3.1, 1.62), (-4.2, 0.95), (-5.3, 0.38), (-6.4, 0.05)]
HW = 1.55
M = Model("cat", 2048 if MODE == "full" else 1024, frost=0.75)
add = M.add


def line_y(z):
    p = LINE[::-1]
    return np.interp(z, [a[0] for a in p], [a[1] for a in p])


# -------------------------------------------------------------- running gear
# (z, y, r): sprocket, road wheels, idler. The belt runs round them.
SPROCKET, IDLER = (-2.16, 0.53, 0.35), (2.10, 0.51, 0.33)
ROAD = [(-1.60 + i * 0.624, 0.335, 0.300) for i in range(6)]
BELT = 0.026
TX = 1.42


def belt_path(off, step=np.radians(15)):
    a = np.arange(0, 2 * np.pi, step)
    pts = np.concatenate([np.column_stack([z + np.cos(a) * (r + off), y + np.sin(a) * (r + off)]) for z, y, r in (SPROCKET, ROAD[0], ROAD[-1], IDLER)])
    pts = np.unique(pts.round(6), axis=0)

    def half(q):
        h = []
        for p in q:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0:
                h.pop()
            h.append(p)
        return h
    lo, hi = half(pts), half(pts[::-1])
    return np.array(lo[:-1] + hi[:-1])


belt = belt_path(BELT / 2)
for off in (-0.40, 0.0, 0.40):
    add(sweep("rubber", [(TX + off, y, z) for z, y in belt], rrect(0.10, BELT / 2, 0.004, 1), closed=True), mirror=True, far=1, keep=0.6)

slab = belt_path(BELT + 0.05, np.radians(40))
add(plate("rubber", slab, TX - 0.5, TX + 0.5, r=0.004, seg=1), mirror=True, first=2, far=2, keep=3, occludes=False)
for z, y, r in ROAD:
    add(lathe("magenta", [(0.20, 0.515), (0, 0.52)], (TX, y, z), "x", 8), mirror=True, first=2, far=2, keep=3, occludes=False)

# The cleats' way round, evenly spaced, for the game to move them along: z, y and the outward normal.
dense = belt_path(BELT, np.radians(2))
seg_ = np.roll(dense, -1, 0) - dense
cum = np.r_[0, np.cumsum(np.hypot(*seg_.T))]
LOOP = cum[-1]
N_LOOP = 128
u = np.arange(N_LOOP) / N_LOOP * LOOP
track = np.column_stack([np.interp(u, cum, np.r_[dense[:, k], dense[0, k]]) for k in (0, 1)])


def wheel(r, w, rim, holes, group):
    tire = lathe("rubber", [(r - 0.075, -w), (r - 0.012, -w), (r, -w + 0.016), (r, w - 0.016), (r - 0.012, w), (r - 0.070, w), (r - 0.078, w - 0.012)], (0, 0, 0), "x", 22)
    add(tire, group=group, far=1)
    dish = lathe(rim, [(r - 0.074, w - 0.014), (r - 0.095, w - 0.030), (r - 0.150, w - 0.052), (0.105, w - 0.052), (0.085, w - 0.010), (0.080, w + 0.012), (0.055, w + 0.026), (0, w + 0.028)], (0, 0, 0), "x", 22)

    def paint(c):
        a, q = np.arctan2(c.P[:, 1], c.P[:, 2]), np.hypot(c.P[:, 1], c.P[:, 2])
        t = np.mod(a / (2 * np.pi) * holes, 1) - 0.5
        d = np.hypot(t / holes * 2 * np.pi * q, (q - (r - 0.118)) * 1.0) - 0.034
        c.col[:] = ink(c.col, d, (0.004, 0.004, 0.006))
        c.col[:] = ink(c.col, np.abs(q - (r - 0.080)) - 0.006, (0.30, 0.30, 0.33))
        hub = q < 0.088
        c.col[hub] = (0.26, 0.27, 0.30)
        s = step(0.55, 0.75, fbm(c.P * 14 + 5, 3))[:, None] * step(0.1, r, q)[:, None] * 0.8
        c.col[:] = c.col * (1 - s) + np.array([0.66, 0.70, 0.78]) * s

    def detail(P, N):
        a, q = np.arctan2(P[:, 1], P[:, 2]), np.hypot(P[:, 1], P[:, 2])
        t = np.mod(a / (2 * np.pi) * holes, 1) - 0.5
        d = np.hypot(t / holes * 2 * np.pi * q, q - (r - 0.118)) - 0.034
        h = groove(d, 0.006, 0.006)
        t = np.mod(a / (2 * np.pi) * 8, 1) - 0.5
        b = np.hypot(t / 8 * 2 * np.pi * q, q - 0.066)
        return h + 0.007 * np.sqrt(np.clip(1 - (b / 0.011) ** 2, 0, 1))
    add(dish, atlas=True, group=group, paint=paint, detail=detail, wear=0, frost=0, dense=1.2)


wheel(0.300, 0.085, "magenta", 7, "wheel")
wheel(0.330, 0.085, "violet", 6, "idler")
# The sprocket: a toothed steel wheel.
a = np.arange(0, 48) / 48 * 2 * np.pi
rr = np.where((np.arange(48) // 2) % 2 == 0, 0.355, 0.318)
add(plate("steel", np.column_stack([np.cos(a) * rr, np.sin(a) * rr]), -0.05, 0.05, r=0.006, seg=1), group="sprocket", far=1)
add(lathe("violet", [(0.24, 0.04), (0.24, 0.075), (0.15, 0.095), (0.12, 0.13), (0, 0.135)], (0, 0, 0), "x", 18), group="sprocket", far=1)
for i in range(8):
    b = i / 8 * 2 * np.pi
    add(lathe("steel", [(0.016, 0.075), (0.016, 0.1), (0, 0.102)], (0, np.cos(b) * 0.185, np.sin(b) * 0.185), "x", 6), group="sprocket", far=0)

# One cleat: an aluminum bar across the belts with a blade that bites; and one with snow packed behind it.
bar = [(-0.046, 0), (0.046, 0), (0.046, 0.014), (0.015, 0.026), (0.009, 0.064), (-0.009, 0.064), (-0.015, 0.026), (-0.046, 0.014)]
for g in ("cleat", "cleatSnow"):
    add(sweep("alu", [(-0.50, 0, 0), (-0.47, 0, 0), (0.47, 0, 0), (0.50, 0, 0)], bar, up=(0, 1, 0), angle=30, scale=[0.7, 1, 1, 0.7]), group=g, far=1, keep=2)
add(caps([(-0.30, 0.09, 0.13, 0.055, 0.040), (0.02, 0.10, 0.16, 0.05, 0.034), (0.33, 0.09, 0.12, 0.058, 0.044)], 0.0, 0.014, 90, 0.03), group="cleatSnow", far=1)

# --------------------------------------------------------------------- hull

def hull_paint(c):
    c.col[:] = ink(c.col, np.abs(c.P[:, 1] - 0.93) - 0.012, (0.30, 0.012, 0.14))


add(plate("violet", [(2.46, 0.50), (2.60, 0.74), (2.50, 1.0), (-2.52, 1.0), (-2.66, 0.76), (-2.50, 0.48), (-2.2, 0.40), (2.2, 0.40)], -0.90, 0.90, r=0.035, seg=2),
    atlas=True, dense=0.55, paint=hull_paint, far=2, plain=lambda c, n: np.abs(n[:, 0]) > 0.5,
    detail=lambda P, N: np.where(np.abs(N[:, 2]) > 0.5, bolts(P, [(x, 0.84, z) for x in (-0.8, -0.5, 0.5, 0.8) for z in (2.55, -2.60)], 0.016, 0.01), 0))
# Tow eyes and the frame the blade hangs on.
for x in (-0.3, 0.3):
    add(tube("steel", [(x, 0.62, 2.58), (x, 0.62, 2.72), (x, 0.52, 2.72), (x, 0.52, 2.56)], 0.022, 6, 0.04), far=0)


def deck_detail(P, N):
    d = rrect2(P[:, 0], P[:, 2], 1.42, 0.0, 0.42, 2.02, 0.05)
    h = np.where((N[:, 1] > 0.7) & (d < 0), tread(P[:, 0], P[:, 2], 0.06, 0.004), 0) + np.where(N[:, 1] > 0.3, groove(d, 0.006, 0.004), 0)
    return h + bolts(P, [(x, 1.025, z) for x in (0.96, 1.88) for z in np.arange(-2.0, 2.1, 0.5)], 0.012, 0.006)


def deck_paint(c):
    d = rrect2(c.P[:, 0], c.P[:, 2], 1.42, 0.0, 0.42, 2.02, 0.05)
    c.col[:] = ink(c.col, np.where(c.N[:, 1] > 0.7, d, 1), (0.020, 0.020, 0.026))


fender = bend([(TX, 0.70, 2.53), (TX, 0.93, 2.40), (TX, 1.0, 2.16), (TX, 1.0, -2.22), (TX, 0.94, -2.50), (TX, 0.78, -2.64)], 0.10, 3)
add(slot(bevel(sweep("violet", fender, [(-0.52, -0.022), (0.52, -0.022), (0.52, 0.022), (-0.52, 0.022)]), 0.010, 1), "violet"),
    atlas=True, mirror=True, detail=deck_detail, paint=deck_paint, far=2, frost=1.2, plain=lambda c, n: n[:, 1] < -0.2)


M.light([(1.945, 1.005, z) for z in (2.12, -2.16)], 1)
# Ladder to the deck.
for z in (0.36, 0.78):
    add(tube("steel", [(1.93, 1.02, z), (2.01, 0.98, z), (2.01, 0.36, z)], 0.016, 6, 0.05), mirror=True, far=0)
for y in (0.38, 0.60, 0.82):
    add(rbox("deck", (2.01, y, 0.57), (0.035, 0.010, 0.215), 0.004, 1), mirror=True, far=1)

# ---------------------------------------------------------------------- cab

PANES = {
    "front": ([(-0.80, 1.47), (0.80, 1.47), (0.69, 2.015), (-0.69, 2.015)], 0.045),
    "door": ([(1.60, 1.40), (1.10, 1.965), (0.07, 1.965), (0.07, 1.33), (1.22, 1.24), (1.50, 1.28)], 0.040),
    "quarter": ([(-0.13, 1.40), (-0.13, 1.965), (-0.55, 1.935), (-0.61, 1.40)], 0.040),
    "rear": ([(-0.66, 1.52), (0.66, 1.52), (0.58, 1.96), (-0.58, 1.96)], 0.040),
}


def windshield(P):
    return poly2(P[:, 0], P[:, 1], *PANES["front"])


def door_glass(P):
    return poly2(P[:, 2], P[:, 1], *PANES["door"])


def quarter_glass(P):
    return poly2(P[:, 2], P[:, 1], *PANES["quarter"])


def rear_glass(P):
    return poly2(P[:, 0], P[:, 1], *PANES["rear"])


def cab(P):
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    side = (x - (0.985 - 0.155 * (y - 1.1)) + 0.035 * ((z - 0.5) / 1.3) ** 2) * 0.985
    f = z + 0.13 * x * x
    glass = (y - 1.42) * 0.6615 + (f - 1.945) * 0.7497
    nose = -(y - 1.42) * 0.30 + (f - 1.945) * 0.954
    roof = y - 2.165 + 0.05 * x * x + 0.02 * (z - 0.4) ** 2
    back = (-(z + 0.80) + 0.10 * (y - 1.6)) * 0.995
    d = smax(smax(glass, nose, 0.05), side, 0.16)
    d = smax(d, back, 0.14)
    d = smax(d, roof, 0.13)
    return smax(d, 1.03 - y, 0.03)


def windows(P):
    w = np.where(P[:, 2] > 1.0, windshield(P), 9)
    s = np.where(np.abs(P[:, 0]) > 0.6, np.minimum(door_glass(P), quarter_glass(P)), 9)
    b = np.where(P[:, 2] < -0.5, rear_glass(P), 9)
    return np.minimum(np.minimum(w, s), b)


def cab_shell(P):
    d = cab(P)
    return scut(np.maximum(d, -d - 0.045), windows(P), 0.016)


def cab_paint(c):
    P = c.P
    # Violet below a line that climbs to the back; magenta above.
    belt_ = P[:, 1] - (1.235 + 0.075 * step(1.2, -0.8, P[:, 2]))
    violet = np.array(SLOTS["violet"][0])
    c.col[:] = ink(c.col, belt_, violet)
    c.col[:] = ink(c.col, np.abs(belt_ - 0.022) - 0.006, (0.50, 0.52, 0.60))
    inner = cab(P) < -0.03
    w = windows(P)
    c.col[:] = ink(c.col, np.where(inner, 1, w - 0.032), (0.010, 0.010, 0.014))
    c.col[inner] = SLOTS["trim"][0]


def door_line(P):
    return poly2(P[:, 2], P[:, 1], [(1.68, 1.36), (1.13, 2.03), (0.0, 2.03), (0.0, 1.10), (1.56, 1.10)], 0.03)


def cab_detail(P, N):
    s = np.abs(N[:, 0]) > 0.5
    h = np.where(s, groove(door_line(P), 0.005, 0.006), 0)
    h = h + groove(windows(P) - 0.032, 0.005, 0.004)
    # A pressed line along the nose, and its grille.
    g = rrect2(P[:, 0], P[:, 1], 0, 1.235, 0.44, 0.075, 0.03)
    f = N[:, 2] > 0.6
    h = h + np.where(f, groove(g, 0.006, 0.006) + louvers(P[:, 1], g, 0.026, 0.010), 0)
    # Roof: two pressed ribs.
    r = N[:, 1] > 0.7
    h = h + np.where(r, 0.010 * np.exp(-((np.abs(P[:, 0]) - 0.52) / 0.035) ** 4) * step(0.95, 0.75, np.abs(P[:, 2] - 0.3)), 0)
    return h + bolts(P, [(sx * 0.99, y, 0.03) for sx in (-1, 1) for y in (1.16,)], 0.010, 0.005)


def grille_paint(c):
    cab_paint(c)
    g = rrect2(c.P[:, 0], c.P[:, 1], 0, 1.235, 0.44, 0.075, 0.03)
    c.col[:] = ink(c.col, np.where(c.N[:, 2] > 0.6, g, 1), (0.026, 0.026, 0.033))


shell_ = soft("magenta", cab_shell, (-1.08, 0.98, -0.95), (1.08, 2.24, 2.05), 0.0105, 3400, "cab7" + repr(PANES) + inspect.getsource(cab) + inspect.getsource(windows) + inspect.getsource(door_glass) + inspect.getsource(windshield) + inspect.getsource(quarter_glass) + inspect.getsource(rear_glass))
reslot(shell_, "trim", lambda c, n: cab(c) < -0.028)
add(shell_, atlas=True, detail=cab_detail, plain=lambda c, n: cab(c) < -0.028, paint=grille_paint, far=2, frost=0.8, dense=1.15)


def cab_glass(P):
    return cab(P) + 0.020


gl = soft("glass", cab_glass, (-1.08, 1.15, -0.95), (1.08, 2.12, 2.05), 0.016, 420, "g5" + repr(PANES) + inspect.getsource(cab) + inspect.getsource(door_glass) + inspect.getsource(windshield), keep=lambda P: windows(P) < 0.022)
add(gl, group="glass", occludes=False, far=1)
add(copy(gl, "glassfar"), first=2, far=2, occludes=False)
# Rubber round every pane, which also makes the edge of the opening crisp.
for k_, put, lo, hi, m_ in (
    ("front", lambda q: (lambda t: np.column_stack([q, t])), 0.9, 2.3, False), ("rear", lambda q: (lambda t: np.column_stack([q, -t])), 0.3, 1.2, False),
    ("door", lambda q: (lambda t: np.column_stack([t, q[:, 1], q[:, 0]])), 0.3, 1.2, True), ("quarter", lambda q: (lambda t: np.column_stack([t, q[:, 1], q[:, 0]])), 0.3, 1.2, True),
):
    q = outline(PANES[k_][0], PANES[k_][1] + 0.002, 0.8 if m_ else 0.5)
    P_ = drop(cab, put(q), np.full(len(q), lo), np.full(len(q), hi), -0.010)
    add(sweep("ink", P_, ring(0.017, 5), closed=True, up=(1, 0, 0) if m_ else (0, 1, 0), angle=60), mirror=m_, far=1, keep=1.5)
# Wipers.
for x in (-0.1, 0.42):
    add(tube("ink", [(x, 1.44, 1.955), (x - 0.10, 1.66, 1.745), (x - 0.30, 1.86, 1.545)], 0.008, 5), far=0)

# Inside.
add(rbox("trim", (0, 1.09, 0.45), (0.90, 0.03, 1.15), 0.01, 1), far=1)
add(rbox("trim", (0, 1.30, -0.60), (0.86, 0.22, 0.13), 0.03, 1), far=1)


def seat(x, driver):
    add(rbox("seat", (x, 1.33, 0.18), (0.21, 0.055, 0.21), 0.035, 2), far=1)
    add(rbox("seat", (x, 1.60, -0.07), (0.20, 0.25, 0.045), 0.035, 2, turn(ax=0.14)), far=1)
    add(rbox("seat", (x, 1.90, -0.115), (0.12, 0.065, 0.035), 0.03, 2), far=1)
    add(rbox("ink", (x, 1.20, 0.18), (0.14, 0.09, 0.16), 0.01, 1), far=1)


seat(0.34, True)
seat(-0.38, False)


def driver(P):
    q = P - [0.34, 0, 0]
    x = np.abs(q[:, 0])
    m = np.column_stack([x, q[:, 1:]])
    d = capsule(q, (0, 1.44, 0.06), (0, 1.66, 0.04), 0.135, 0.150)
    d = smin(d, capsule(m, (0.17, 1.70, 0.03), (0.23, 1.50, 0.20), 0.062, 0.055), 0.05)
    d = smin(d, capsule(m, (0.23, 1.50, 0.20), (0.15, 1.52, 0.47), 0.052, 0.042), 0.03)
    d = smin(d, capsule(m, (0.09, 1.42, 0.12), (0.12, 1.42, 0.52), 0.085, 0.07), 0.05)
    return smin(d, capsule(q, (0, 1.74, 0.05), (0, 1.80, 0.06), 0.06), 0.04)


add(soft("jacket", driver, (-0.05, 1.2, -0.25), (0.75, 1.9, 0.75), 0.012, 520, "d2"), far=1)


def head(P):
    d = ellipsoid(P, (0.34, 1.905, 0.075), (0.105, 0.125, 0.125))
    return d


hd = soft("helmet", head, (0.1, 1.7, -0.15), (0.6, 2.1, 0.3), 0.012, 220, "h1")
reslot(hd, "visor", lambda c, n: (c[:, 2] > 0.12) & (c[:, 1] > 1.845) & (c[:, 1] < 1.955))
add(hd, far=1)
# Dash, wheel, screens.
add(plate("trim", [(1.86, 1.10), (1.84, 1.40), (1.55, 1.44), (1.18, 1.36), (1.22, 1.10)], -0.86, 0.86, r=0.03, seg=1), far=1)
add(tube("ink", [(0.34 + 0.15 * np.cos(t), 1.52 + 0.13 * np.sin(t), 0.62 - 0.06 * np.sin(t)) for t in np.arange(10) / 10 * 2 * np.pi], 0.013, 5, closed=True), far=0)
add(tube("ink", [(0.34, 1.52, 0.62), (0.34, 1.36, 0.95)], 0.022, 6), far=0)
for x, w_ in ((-0.05, 0.14), (0.72, 0.09)):
    add(rbox("ink", (x, 1.52, 1.18), (w_ + 0.012, 0.088, 0.016), 0.006, 1, turn(ax=-0.35)), far=0)
    add(rbox("screen", (x, 1.518, 1.160), (w_, 0.074, 0.006), 0.002, 1, turn(ax=-0.35)), far=0)
add(rbox("screen", (0, 2.095, 0.55), (0.10, 0.008, 0.16), 0.004, 1), far=1)

# On the roof: lamp bar, beacons, an antenna puck.
bar_ = [(-0.80, 2.185, 1.02), (-0.4, 2.20, 1.16), (0, 2.203, 1.20), (0.4, 2.20, 1.16), (0.80, 2.185, 1.02)]
add(sweep("ink", bar_, rrect(0.058, 0.044, 0.018, 2)), far=2)
for x, z, t in ((0.66, 1.075, 0.36), (0.47, 1.14, 0.30), (0.17, 1.19, 0.10)):
    r = turn(ay=t)
    add(rbox("alu", (x, 2.196, z + 0.055), (0.088, 0.034, 0.010), 0.008, 1, r), mirror=True, far=1)
    add(rbox("lamp", (x + 0.006 * t, 2.196, z + 0.064), (0.074, 0.024, 0.008), 0.006, 2, r), mirror=True, far=2)
add(rbox("ink", (0.72, 2.13, -0.60), (0.09, 0.05, 0.09), 0.02, 2), mirror=True, far=1)
add(lathe("ink", [(0.075, 2.16), (0.075, 2.235), (0.060, 2.245), (0, 2.245)], (0.72, 0, -0.60), "y", 14), mirror=True, far=1)
add(lathe("beacon", [(0.062, 2.243), (0.062, 2.335), (0.052, 2.365), (0.025, 2.38), (0, 2.382)], (0.72, 0, -0.60), "y", 14), mirror=True, far=2)
add(lathe("white", [(0.085, 2.13), (0.085, 2.165), (0.05, 2.195), (0, 2.20)], (0, 0, -0.28), "y", 14), far=0)

# Mirrors, grab rails, handles.
for y in (1.94, 1.72):
    add(tube("ink", [(0.90, y, 1.38), (1.24, y + 0.02, 1.60)], 0.013, 5), mirror=True, far=0)
add(rbox("ink", (1.29, 1.83, 1.62), (0.030, 0.17, 0.085), 0.025, 2, turn(ay=0.2)), mirror=True, far=1)
add(rbox("chrome", (1.287, 1.83, 1.533), (0.022, 0.145, 0.003), 0.002, 1, turn(ay=0.2 - np.pi / 2) @ turn(ay=np.pi / 2)), mirror=True, far=0)
add(tube("steel", [(0.96, 1.16, -0.045), (1.03, 1.18, -0.045), (0.95, 1.86, -0.045), (0.87, 1.88, -0.045)], 0.013, 6, 0.03), mirror=True, far=0)
add(rbox("ink", (0.975, 1.22, 0.16), (0.014, 0.018, 0.075), 0.008, 1), mirror=True, far=0)

# Headlamps in the nose.
for x in (0.62, 0.80):
    z = 1.90 - 0.13 * x * x
    add(lathe("ink", [(0.085, -0.05), (0.085, 0.022), (0.074, 0.030), (0.068, 0.018), (0, 0.018)], (x, 1.215, z), "z", 16), mirror=True, far=1)
    add(lathe("lamp", [(0.068, 0.016), (0.050, 0.030), (0, 0.036)], (x, 1.215, z), "z", 14), mirror=True, far=2)

# ------------------------------------------------------------------- engine

def hw_(y):
    return 0.965 - 0.13 * (y - 1.02)


hood_pts = [(-0.83, 1.02), (-0.83, 1.93), (-1.05, 1.92), (-2.02, 1.68), (-2.50, 1.48), (-2.62, 1.34), (-2.66, 1.02)]


def hood_detail(P, N):
    z, y, x = P[:, 2], P[:, 1], P[:, 0]
    s = np.abs(N[:, 0]) > 0.6
    v = rrect2(z, y, -1.27, 1.42, 0.31, 0.22, 0.05)
    h = np.where(s, louvers(z, v, 0.058, 0.016) + groove(v - 0.018, 0.006, 0.005), 0)
    pan = rrect2(z, y, -2.10, 1.27, 0.40, 0.17, 0.04)
    h = h + np.where(s, groove(pan, 0.005, 0.006), 0)
    h = h + np.where(s, bolts(P, [(q * hw_(yy), yy, zz) for q in (-1, 1) for zz in (-2.44, -1.76) for yy in (1.40, 1.14)], 0.013, 0.007), 0)
    t = N[:, 1] > 0.6
    g = rrect2(x, z, 0, -1.62, 0.42, 0.24, 0.05)
    h = h + np.where(t, louvers(z, g, 0.05, 0.014) + groove(g - 0.02, 0.006, 0.005) + groove(np.abs(x) - 0.62, 0.005, 0.005), 0)
    b = N[:, 2] < -0.5
    r = rrect2(x, y, 0, 1.20, 0.60, 0.10, 0.03)
    mesh_ = np.maximum(np.abs(np.mod(x / 0.024, 1) - 0.5), np.abs(np.mod(y / 0.024, 1) - 0.5)) - 0.36
    return h + np.where(b, groove(r - 0.012, 0.006, 0.005) + np.where(r < 0, -0.006 * step(0.06, -0.06, mesh_), 0), 0)


def hood_paint(c):
    z, y, x = c.P[:, 2], c.P[:, 1], c.P[:, 0]
    s = np.abs(c.N[:, 0]) > 0.6
    # The magenta runs back from the cab as a wedge.
    top = c.N[:, 1] > 0.6
    mag = np.array(SLOTS["magenta"][0])
    c.col[:] = ink(c.col, np.where(s, -(y - (1.31 + 0.02) - np.maximum(0, -(z + 1.62)) * 0.9), np.where(top, np.abs(x) - 0.62 + 5 * (z < -2.2), 1)), mag)
    c.col[:] = ink(c.col, np.where(s, np.abs(y - 1.31 - np.maximum(0, -(z + 1.62)) * 0.9) - 0.007, 1), (0.50, 0.52, 0.60))
    dark = (0.030, 0.030, 0.038)
    c.col[:] = ink(c.col, np.where(s, rrect2(z, y, -1.27, 1.42, 0.31, 0.22, 0.05), 1), dark)
    c.col[:] = ink(c.col, np.where(top, rrect2(x, z, 0, -1.62, 0.42, 0.24, 0.05), 1), dark)
    c.col[:] = ink(c.col, np.where(c.N[:, 2] < -0.5, rrect2(x, y, 0, 1.20, 0.60, 0.10, 0.03), 1), dark)
    u_ = np.where(x > 0, z, -z)
    cz = np.where(x > 0, -2.10, 2.10)
    c.col[:] = ink(c.col, np.where(s, text(u_ - cz, y - 1.255, "07", 0.235, 0.17), 1), (0.62, 0.64, 0.72))


add(plate("violet", hood_pts, [-hw_(y) for _, y in hood_pts], [hw_(y) for _, y in hood_pts], r=0.045, seg=3), atlas=True, detail=hood_detail, paint=hood_paint, far=2, frost=0.8)
# Exhaust in its heat shield, and the air cleaner.
add(tube("chrome", [(0.70, 1.72, -1.10), (0.70, 2.24, -1.10), (0.70, 2.36, -1.26)], 0.052, 9, 0.10), far=1)
add(lathe("alu", [(0.080, 1.78), (0.080, 2.12), (0.070, 2.13)], (0.70, 0, -1.10), "y", 12), far=1)
for y in (1.84, 1.93, 2.02):
    add(lathe("ink", [(0.082, y), (0.083, y + 0.02), (0.082, y + 0.04)], (0.70, 0, -1.10), "y", 12), far=0)
add(tube("ink", [(-0.70, 1.72, -1.12), (-0.70, 2.0, -1.12)], 0.06, 10), far=1)
add(lathe("ink", [(0.06, 1.98), (0.115, 2.0), (0.120, 2.08), (0.10, 2.13), (0, 2.15)], (-0.70, 0, -1.12), "y", 14), far=1)
# Tail lamps.
for x in (0.84,):
    add(rbox("ink", (x, 1.28, -2.655), (0.085, 0.065, 0.02), 0.012, 1), mirror=True, far=1)
    add(rbox("beacon", (x, 1.28, -2.676), (0.068, 0.048, 0.010), 0.008, 1), mirror=True, far=2)

# ------------------------------------------------------- the rail over the top

rail = [(0.30, y - 0.050, z) for z, y in LINE[3:9]]
rail[0] = (0.30, line_y(2.95) - 0.05, 2.95)
rail[-1] = (0.30, line_y(-3.25) - 0.05, -3.25)
add(tube("ink", rail, 0.050, 7), mirror=True, far=1, keep=2)
add(sweep("cyan", [np.array(p) + [0.036, 0.030, 0] for p in rail], [(x * 0.021, y * 0.021) for x, y in ring(1, 6)], angle=60), mirror=True, far=2, keep=3)
for i, (z, y) in enumerate(LINE[4:8]):
    add(tube("steel", [(-0.29, y - 0.06, z), (0.29, y - 0.06, z)], 0.022, 6), far=1)
    add(rbox("steel", (0.30, y - 0.055, z), (0.062, 0.060, 0.030), 0.010, 1), mirror=True, far=0)
for z in (2.25, 1.2, 0.17, -0.37, -1.45, -2.55):
    y = line_y(z)
    add(tube("steel", [(-0.29, y - 0.06, z), (0.29, y - 0.06, z)], 0.018, 6), far=0)
# The cage it stands on.
cage = [
    [(0.30, 2.14, 1.70), (0.66, 2.06, 1.72), (1.02, 1.42, 2.02), (0.98, 1.0, 2.06)],
    [(0.30, 2.43, -0.90), (0.70, 2.32, -0.90), (0.96, 1.96, -0.92), (1.06, 1.02, -0.95)],
    [(0.30, 2.13, -2.00), (0.62, 2.02, -2.02), (0.84, 1.60, -2.04)],
]
for c_ in cage:
    add(tube("violet", c_, 0.036, 7, 0.10, seg=3), mirror=True, far=1, keep=1.5)
add(tube("violet", [(0.70, 2.32, -0.90), (0.66, 2.27, 0.2), (0.62, 2.31, 0.70), (0.30, 2.43, 0.70)], 0.028, 6, 0.08), mirror=True, far=1)
for p in ((0.98, 1.02, 2.06), (1.06, 1.03, -0.95), (0.84, 1.62, -2.04)):
    add(rbox("steel", p, (0.065, 0.016, 0.065), 0.008, 1), mirror=True, far=0)

# -------------------------------------------------------------------- ramps

def ramp(pts, sgn):
    P = np.array(pts, float)
    d = np.diff(P, axis=0)
    L = np.r_[0, np.cumsum(np.hypot(*d.T))]

    def along(z):
        o = np.argsort(P[:, 0])
        return np.interp(z, P[o, 0], L[o])
    top = [(z, y - 0.018) for z, y in P]
    n = np.array([[-d[min(i, len(d) - 1)][1], d[min(i, len(d) - 1)][0]] for i in range(len(P))])
    n /= np.hypot(*n.T)[:, None]
    n *= np.sign(n[:, 1:])
    bot = [(z - a * 0.055, y - 0.018 - b * 0.055) for (z, y), (a, b) in zip(P, n)]
    bot[0] = (P[0][0], P[0][1] - 0.05)

    def detail(Q, N):
        s = along(Q[:, 2])
        up = N[:, 1] > 0.4
        x = np.abs(Q[:, 0])
        inn = rrect2(x, s, HW / 2 + 0.02, L[-1] / 2, HW / 2 - 0.09, L[-1] / 2 - 0.10, 0.05)
        h = np.where(inn < 0, tread(Q[:, 0], s, 0.075, 0.004), 0)
        f = np.abs(np.mod(s / 0.42, 1) - 0.5) * 0.42
        h = np.where(inn < 0.02, np.maximum(h, 0.016 * step(0.024, 0.014, f)), h) + groove(inn, 0.006, 0.005)
        return np.where(up, h, 0)

    def paint(c):
        s = along(c.P[:, 2])
        x = c.P[:, 0]
        up = c.N[:, 1] > 0.4
        # Chevrons up the ramp, scraped by edges.
        v = np.mod((s - np.abs(x) * 0.62) / 1.05, 1)
        lane = np.maximum(np.abs(x) - 1.12, np.maximum(0.30 - v, v - 0.62) * 1.05)
        lane = np.maximum(lane, 0.16 - np.abs(x))
        worn = 0.35 + 0.65 * step(0.30, 0.46, fbm(c.P * [14, 14, 3.5], 40, 3))[:, None]
        k = c.col.copy()
        c.col[:] = ink(c.col, np.where(up, lane, 1), (0.42, 0.012, 0.21))
        c.col[:] = k + (c.col - k) * worn
        # Boards have polished the middle and packed snow in the corners.
        pack = step(0.56, 0.72, fbm(np.column_stack([x * 3, s * 1.6, s * 0]), 41, 4) + 0.10 * step(0.55, 0.1, np.abs(x - 0.75)))[:, None] * up[:, None] * 0.92
        c.col[:] = c.col * (1 - pack) + np.array([0.66, 0.70, 0.78]) * pack
    ends = top + bot[::-1]
    add(plate("grip", ends, 0.006, HW - 0.02, r=0.010, seg=1), atlas=True, mirror=True, detail=detail, paint=paint, far=2, dense=0.8, frost=0.3, plain=lambda c, n: n[:, 1] < 0.3)
    under = [(HW - 0.07, y - 0.13, z) for z, y in P]
    under[0] = (HW - 0.07, P[0][1] - 0.02, P[0][0] - sgn * 0.35)
    add(sweep("violet", under, rrect(0.030, 0.062, 0.008, 1)), mirror=True, far=1)
    add(sweep("violet", [(0.45, p[1], p[2]) for p in under], rrect(0.026, 0.055, 0.008, 1)), mirror=True, far=0)
    for s in np.arange(0.9, L[-1] - 0.1, 0.62):
        z, y = np.interp(s, L, P[:, 0]), np.interp(s, L, P[:, 1])
        add(rbox("violet", (0, y - 0.13, z), (HW - 0.08, 0.030, 0.026), 0.006, 1), far=0)
    M.light([(HW + 0.010, y - 0.002, z) for z, y in P], 1, far=2)
    # The lip, and the flap on the snow.
    z, y = P[-1]
    add(tube("ink", [(0.36, y - 0.03, z), (HW, y - 0.03, z)], 0.036, 8), mirror=True, far=1)
    add(sweep("cyan", [(0.37, y - 0.004, z + 0.012 * -sgn), (HW - 0.02, y - 0.004, z + 0.012 * -sgn)], ring(0.020, 6)), mirror=True, far=2, keep=3)
    z, y = P[0]
    add(rbox("ink", (0, y - 0.03, z), (HW, 0.026, 0.055), 0.012, 1), far=1)
    add(rbox("cyan", (0, y - 0.004, z + sgn * 0.014), (HW - 0.03, 0.013, 0.018), 0.008, 1), far=2)


ramp(LINE[0:4], 1)
ramp(LINE[8:12][::-1], -1)
# Trusses from the ramps to the hull.
for q in (
    [(1.42, 1.44, 2.86), (1.02, 1.0, 2.36)], [(1.42, 1.44, 2.86), (1.05, 0.50, 3.62)], [(1.42, 0.80, 3.90), (1.05, 0.50, 3.62)], [(0.45, 1.44, 2.86), (0.60, 0.98, 2.52)],
    [(1.42, 1.44, -3.16), (1.02, 1.0, -2.46)], [(1.42, 1.44, -3.16), (1.18, 0.74, -3.55)], [(1.42, 0.80, -4.20), (1.18, 0.74, -3.55)], [(0.45, 1.44, -3.16), (0.60, 0.98, -2.60)],
):
    add(tube("violet", q, 0.034, 7), mirror=True, far=1)

# -------------------------------------------------------------------- blade

xs = np.r_[np.linspace(0, 1.60, 4), 1.72, 1.98, 2.36]
arc = [(0.20, -0.015), (0.075, 0.07), (0.015, 0.20), (0.0, 0.34), (0.035, 0.47), (0.11, 0.565)]
rows = []
for x in xs:
    w = max(0.0, x - 1.60)
    k = 1 + 0.36 * step(0.0, 0.2, w)
    rows.append([(x, y * k if y > 0 else y, 4.30 + z * k + w * 0.42) for z, y in arc])
v = np.array(rows).reshape(-1, 3)
n_ = len(arc)
f = [[i * n_ + j, i * n_ + j + 1, (i + 1) * n_ + j + 1, (i + 1) * n_ + j] for i in range(len(xs) - 1) for j in range(n_ - 1)]
bl = mesh("blade", v, f)
modify(bl, "SOLIDIFY", thickness=0.045, offset=0.0)
bevel(bl, 0.010, 1, 40)


def blade_paint(c):
    c.col[:] = ink(c.col, c.P[:, 1] - 0.085, (0.34, 0.35, 0.38))
    x = c.P[:, 0]
    c.col[:] = ink(c.col, np.where(c.N[:, 2] > 0.2, np.maximum(np.abs(np.mod((x + c.P[:, 1] * 0.9) / 0.34, 1) - 0.5) - 0.25, 1.70 - x) * 0.3, 1), (0.40, 0.012, 0.20))
    s = step(0.45, 0.62, fbm(c.P * [3, 7, 5], 50, 4))[:, None] * step(0.42, 0.05, c.P[:, 1])[:, None] * 0.9
    c.col[:] = c.col * (1 - s) + np.array([0.66, 0.70, 0.78]) * s


add(slot(bl, "violet"), atlas=True, mirror=True, paint=blade_paint, far=2, dense=0.8,
    detail=lambda P, N: bolts(P, [(x, 0.045, z) for x in np.arange(0.2, 2.3, 0.3) for z in (4.40, 4.46)], 0.02, 0.01) + groove(P[:, 1] - 0.09, 0.005, 0.005))
for x in (0.35, 0.95, 1.55):
    add(plate("violet", [(4.30, 0.06), (4.27, 0.50), (4.20, 0.46), (4.12, 0.30), (4.14, 0.10)], x - 0.018, x + 0.018, r=0.006, seg=1), mirror=True, far=0)
wing = [(1.70, 0.765, 4.47), (2.36, 0.765, 4.74)]
add(sweep("pink", [np.array(p) + [0, 0.022, 0] for p in wing], rrect(0.018, 0.014, 0.010, 1)), mirror=True, far=2, keep=3)
# Push arms, and rams with bright rods.
add(tube("violet", [(0.62, 0.52, 2.45), (0.80, 0.44, 3.2), (0.95, 0.30, 4.16)], 0.062, 8), mirror=True, far=1)


def ram(a, b, r=0.045, far=1, mirror=True):
    a, b = np.array(a, float), np.array(b, float)
    m = a + (b - a) * 0.56
    add(tube("ink", [a, m], r, 9), mirror=mirror, far=far)
    add(tube("steel", [m - (m - a) * 0.06, m + (b - m) * 0.05], r * 1.22, 9), mirror=mirror, far=0)
    add(tube("chrome", [m, b], r * 0.5, 8), mirror=mirror, far=far)
    for p in (a, b):
        add(lathe("steel", [(0, -0.04), (r * 1.1, -0.04), (r * 1.1, 0.04), (0, 0.04)], p, "x", 9), mirror=mirror, far=0)


ram((0.40, 0.86, 2.55), (0.55, 0.42, 4.14))
ram((0.78, 0.66, 2.55), (1.45, 0.34, 4.16), 0.038)
for q in ([(0.30, 0.90, 2.52), (0.34, 1.10, 2.72), (0.44, 0.84, 2.98), (0.47, 0.76, 3.0)], [(0.26, 0.84, 2.54), (0.28, 1.02, 2.8), (0.50, 0.70, 3.2)]):
    add(tube("rubber", q, 0.014, 5, 0.12), mirror=True, far=0)

# ------------------------------------------------------------------- tiller

cover = [(-2.96, 0.36), (-2.98, 0.52), (-3.14, 0.68), (-3.45, 0.75), (-3.80, 0.70), (-4.02, 0.50), (-4.08, 0.36), (-4.00, 0.34), (-3.93, 0.46), (-3.75, 0.62), (-3.45, 0.67), (-3.18, 0.61), (-3.05, 0.47), (-3.03, 0.36)]


def tiller_detail(P, N):
    o = np.abs(np.mod(P[:, 0] / 0.76, 1) - 0.5) * 0.76
    h = groove(o - 0.33, 0.006, 0.005)
    return h + bolts(P, [(x, y, z) for x in np.arange(0.15, 2.2, 0.38) for y, z in ((0.705, -3.22), (0.735, -3.66))], 0.016, 0.009)


add(plate("violet", cover, 0.0, 2.28, r=0.010, seg=1), atlas=True, mirror=True, detail=tiller_detail, far=2, dense=0.7, frost=1.3,
    paint=lambda c: c.col.__setitem__(slice(None), ink(c.col, 2.02 - c.P[:, 0], SLOTS["magenta"][0])))
add(plate("violet", [(-2.94, 0.40), (-3.04, 0.64), (-3.26, 0.78), (-3.56, 0.80), (-3.86, 0.72), (-4.06, 0.46), (-3.98, 0.22), (-3.72, 0.08), (-3.36, 0.06), (-3.06, 0.18)], 2.275, 2.33, r=0.016, seg=1), mirror=True, far=2)
add(lathe("steel", [(0.13, 0.0), (0.13, 0.022), (0.10, 0.034), (0.045, 0.036), (0.040, 0.055), (0, 0.056)], (2.33, 0.40, -3.50), "x", 14), mirror=True, far=1)
add(sweep("pink", [(2.335, 0.70, -3.16), (2.335, 0.735, -3.50), (2.335, 0.67, -3.84)], ring(0.012, 5)), mirror=True, far=1)
add(tube("steel", [(-2.26, 0.27, -3.50), (2.26, 0.27, -3.50)], 0.12, 10), far=1)
for i in range(22):
    a_ = i * 1.9
    add(rbox("steel", (-2.15 + i * 0.205, 0.27 + 0.15 * np.sin(a_), -3.50 + 0.15 * np.cos(a_)), (0.035, 0.06, 0.012), 0.003, 1, turn(ax=a_ - np.pi / 2)), far=0)


def comb_detail(P, N):
    t = np.mod(P[:, 0] / 0.125, 1) - 0.5
    return -0.022 * step(0.10, 0.02, np.abs(np.abs(t) - 0.5)) * step(-4.02, -4.12, P[:, 2]) + 0.006 * np.cos(P[:, 2] * 60) * step(-4.5, -4.6, P[:, 2])


add(plate("rubber", [(-3.98, 0.40), (-4.35, 0.22), (-4.72, 0.06), (-4.98, 0.015), (-4.98, -0.01), (-4.70, 0.02), (-4.33, 0.18), (-3.98, 0.35)], 0.0, 2.24, r=0.004, seg=1),
    atlas=True, mirror=True, detail=comb_detail, far=1, dense=0.7, frost=1.6)
ram((0.42, 0.90, -2.62), (0.42, 0.74, -3.30), 0.042)
add(tube("violet", [(0.72, 0.60, -2.50), (0.80, 0.62, -3.10)], 0.06, 8), mirror=True, far=1)

# --------------------------------------------------------------------- snow

add(caps([(1.30, 1.55, 0.26, 0.42, 0.10), (1.58, 1.95, 0.24, 0.26, 0.07), (1.12, 1.98, 0.14, 0.20, 0.06)], 1.022, 0.02, 150), mirror=False, far=1)
add(caps([(1.30, -1.35, 0.28, 0.62, 0.12), (1.60, -1.90, 0.24, 0.30, 0.08), (1.15, -0.55, 0.16, 0.30, 0.05)], 1.022, 0.02, 170), far=1)
add(caps([(-1.36, -1.10, 0.30, 0.75, 0.13), (-1.62, -0.35, 0.18, 0.35, 0.06)], 1.022, 0.02, 160), far=1)
add(caps([(-1.40, 1.70, 0.32, 0.40, 0.11)], 1.022, 0.02, 110), far=1)
add(caps([(-0.35, -2.24, 0.42, 0.17, 0.07), (0.42, -2.28, 0.34, 0.13, 0.05)], lambda x, z: 1.60 + (z + 2.2) * 0.42, 0.02, 160), far=1)
add(caps([(-1.95, -3.50, 0.30, 0.22, 0.08), (-1.45, -3.46, 0.34, 0.16, 0.05)], lambda x, z: 0.745 - 1.0 * (z + 3.48) ** 2, 0.02, 120), far=1)
add(caps([(1.80, -3.46, 0.42, 0.20, 0.09)], lambda x, z: 0.745 - 1.0 * (z + 3.48) ** 2, 0.02, 90), far=1)
add(caps([(-0.40, -0.45, 0.28, 0.22, 0.05), (0.42, -0.30, 0.20, 0.26, 0.04)], 2.135, 0.02, 120), far=1)
log("parts", len(M.parts), sum(sum(len(f.vertices) - 2 for f in p["o"].data.polygons) * (2 if p["mirror"] else 1) for p in M.parts), "tris")

if MODE == "tris":
    M.weigh()
    sys.exit()

if MODE == "draft":
    objs = [p["o"] for p in M.parts if p["group"] == "body" and p["first"] == 0]
    objs += [moved(p["o"], flip=True) for p in M.parts if p["mirror"] and p["group"] == "body"]
    draft(objs, os.path.join(SCRATCH, "cat-draft.png"), (0, 1.0, 0), [(7.5, 2.2, 7.5), (-9, 3.5, -7)], (900, 560), 58, 12, 0.0)
    sys.exit()

M.paint(ao_samples=20 if MODE == "full" else 6)
parts = M.save({
    "body0": ("body", 0, 0.72), "body1": ("body", 1, 0.22), "body2": ("body", 2, 0.10), "glass": ("glass", 0, 1),
    "wheel0": ("wheel", 0, 1), "wheel1": ("wheel", 1, 0.5), "idler": ("idler", 0, 1), "sprocket": ("sprocket", 0, 1),
    "cleat": ("cleat", 0, 1), "cleatSnow": ("cleatSnow", 0, 1),
}, {
    "loop": LOOP, "track": [[round(float(a), 4), round(float(b), 4)] for a, b in track], "trackX": TX,
    "wheels": [[*map(float, w)] for w in ROAD], "idler": list(IDLER), "sprocket": list(SPROCKET), "wheelX": 0.20,
}, quality=42)


def at(x, y, z, rot=None, flip=1):
    m = np.eye(4)
    if rot is not None:
        m[:3, :3] = rot
    if flip < 0:
        m[:3, :3] = m[:3, :3] @ np.diag([-1.0, 1, 1])
    m[3, :3] = x, y, z
    return m


ex = []
for s in (-1, 1):
    ex.append((parts["wheel0"], [at(s * (TX + 0.2), y, z, flip=s) for z, y, r in ROAD]))
    ex.append((parts["idler"], [at(s * (TX + 0.2), IDLER[1], IDLER[0], flip=s)]))
    ex.append((parts["sprocket"], [at(s * (TX + 0.2), SPROCKET[1], SPROCKET[0], flip=s)]))
    cl = []
    for i in range(54):
        p = i / 54 * N_LOOP
        a, b = track[int(p) % N_LOOP], track[(int(p) + 1) % N_LOOP]
        q = a + (b - a) * (p % 1)
        t = (b - a) / np.hypot(*(b - a))
        # Outward: to the right of the way round.
        n = np.array([t[1], -t[0]])
        cl.append(at(s * TX, q[1], q[0], np.array([[1, 0, 0], [0, n[1], n[0]], [0, t[1], t[0]]])))
    ex.append((parts["cleat"], cl[::2])); ex.append((parts["cleatSnow"], cl[1::2]))
which = args()[1:]
if "a" in which:
    M.show([parts["body0"]], os.path.join(SCRATCH, "cat.png"), (0, 1.0, 0.3), [(7.0, 1.6, 7.0), (-8.0, 3.2, -6.5)], (960, 600), 58, 24, 0.0, ex)
if "b" in which:
    M.show([parts["body0"]], os.path.join(SCRATCH, "cat-near.png"), (0.6, 1.3, 0.2), [(4.2, 0.7, 3.0), (3.8, 1.0, -3.6)], (960, 640), 50, 24, 0.0, ex)
log("done")
