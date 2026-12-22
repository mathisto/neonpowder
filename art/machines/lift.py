"""
The chairlift: chairs, towers, terminals. Heights, the clear top of the rope,
the seats the passengers sit on, the footrest the board hangs from and every
solid part are the game's (game/src/world/lifts.js).

    blender -b --factory-startup -t 3 -P art/machines/lift.py -- [draft|tris|full]

Chairs have their origin on the rope, +x out from the line, +z the way they
go. A tower is `base` on the snow, `pole` (POLE meters, stretched to fit),
`arm` at the rope's height (WIDE from pole to rope, stretched to fit), a
`train` under each rope and its `sheave` wheels. A terminal is `drive`,
`canopy` and `bull` (both stretched to fit) and a `hut`.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import hard  # noqa: E402
from hard import *  # noqa: F403,E402

MODE = (args() or ["full"])[0]
reset()
M = Model("lift", 2048, frost=0.5, ground=0)
add = M.add
MAG, VIO, SILVER = np.array(SLOTS["magenta"][0]), np.array(SLOTS["violet"][0]), (0.50, 0.52, 0.60)
DARK = (0.022, 0.022, 0.028)
POLE, WIDE, TERM_H, ROPE_R = 12.0, 2.6, 5.2, 0.045
YS = -2.45

# ------------------------------------------------------------------- chairs


def pad_detail(cx, y0, y1, face):
    """Piping round a cushion and two stitched seams across it."""
    def f(P, N):
        x = np.abs(P[:, 0]) - cx
        v = P[:, 1] if face == "z" else P[:, 2]
        on = np.abs(N[:, 2 if face == "z" else 1]) > 0.6
        d = rrect2(x, v, 0, (y0 + y1) / 2, 0.235, (y1 - y0) / 2 - 0.035, 0.05)
        h = 0.006 * np.exp(-(d / 0.007) ** 2)
        for k in (0.36, 0.64):
            q = v - y0 - (y1 - y0) * k
            h = h - np.where(d < 0, 0.007 * np.exp(-(q / 0.009) ** 2), 0)
        return np.where(on, h, 0)
    return f


def pad_paint(cx, y0, y1, face):
    def f(c):
        x = np.abs(c.P[:, 0]) - cx
        v = c.P[:, 1] if face == "z" else c.P[:, 2]
        d = rrect2(x, v, 0, (y0 + y1) / 2, 0.235, (y1 - y0) / 2 - 0.035, 0.05)
        c.col[:] = ink(c.col, 0.004 - d, c.col * 0.45)
        # Cracked and rubbed pale where people slide on.
        w = step(0.55, 0.75, fbm(c.P * [9, 9, 9], 91, 4))[:, None]
        c.col[:] = c.col * (1 - 0.35 * w) + np.array([0.30, 0.28, 0.32]) * 0.35 * w
        if face == "z":
            back = c.N[:, 2] < -0.6
            e = np.abs(np.abs(x) * 0.8 + (v - (y0 + y1) / 2) * 1.0 - 0.02)
            c.col[:] = ink(c.col, np.where(back, np.maximum(e - 0.022, np.abs(x) - 0.13), 1), (0.72, 0.74, 0.80))
    return f


def chair(name, seats, pad):
    a = lambda o, **k: add(o, group=name, **k)  # noqa: E731
    hw = seats * 0.29
    # Grip: a body on the rope's outer flank, a jaw below it, its spring and lever. Nothing above the rope.
    a(rbox("galv", (0.105, -0.005, 0), (0.055, 0.052, 0.20), 0.018, 1), far=1)
    a(rbox("steel", (0.045, -0.062, 0), (0.060, 0.016, 0.13), 0.008, 1), far=0)
    a(lathe("magenta", [(0.030, -0.15), (0.040, -0.13)] + [(0.034 + 0.007 * (i % 2), -0.12 + i * 0.022) for i in range(12)] + [(0.030, 0.16)], (0.178, -0.005, 0), "z", 8), far=0)
    a(tube("steel", [(0.12, -0.03, 0.17), (0.20, 0.03, 0.27), (0.20, 0.05, 0.33)], 0.013, 5), far=0)
    a(lathe("rubber", [(0.02, -0.015), (0.035, -0.012), (0.035, 0.012), (0.02, 0.015)], (0.20, 0.055, 0.33), "x", 8), far=0)
    # Hanger: one bent tube, swelling where it meets the frame.
    path = [(0.10, -0.02, 0), (0.36, -0.28, 0), (0.36, -1.36, 0), (0.0, -1.80, -0.34)]
    a(tube("violet", path, 0.036, 8, 0.14, seg=4, up=(0.3, 0.2, 1)), far=2, keep=1.6)
    a(rbox("violet", (0.36, -0.56, 0), (0.044, 0.09, 0.044), 0.012, 1), far=0)
    a(rbox("ink", (0.0, -1.80, -0.345), (0.085, 0.060, 0.060), 0.02, 2), far=1)
    for x in (-0.05, 0.05):
        a(lathe("steel", [(0.014, -0.07), (0.014, 0.07), (0, 0.072)], (x, -1.80, -0.345), "z", 6), far=0)
    # Frame: a hoop at each end, rails between.
    e = hw + 0.035
    hoop = [(0, -1.83, -0.36), (e, -1.83, -0.36), (e, YS - 0.085, -0.335), (e, YS - 0.095, 0.24)]
    a(tube("violet", hoop, 0.026, 8, 0.10, seg=3, up=(1, 1, 1)), mirror=True, far=2, keep=1.4)
    a(tube("violet", [(0, YS - 0.085, 0.20), (e, YS - 0.085, 0.20)], 0.020, 6), mirror=True, far=1)
    a(tube("violet", [(0, YS - 0.085, -0.24), (e, YS - 0.085, -0.24)], 0.020, 6), mirror=True, far=1)
    a(tube("violet", [(0, YS + 0.10, -0.405), (e, YS + 0.10, -0.36)], 0.016, 6), mirror=True, far=0)
    arm = [(e, YS + 0.27, -0.35), (e, YS + 0.27, 0.20), (e, YS - 0.07, 0.235)]
    a(tube("violet", arm, 0.020, 6, 0.07, seg=2, up=(1, 0, 0)), mirror=True, far=1)
    a(rbox("rubber", (e, YS + 0.285, -0.07), (0.032, 0.020, 0.17), 0.015, 1), mirror=True, far=1)
    a(lathe("magenta", [(0, -0.012), (0.045, -0.012), (0.045, 0.012), (0, 0.012)], (e + 0.022, -1.83, -0.36), "x", 12), mirror=True, far=0)
    # Slats behind and below, cushions on them.
    for y in (YS + 0.14, YS + 0.27, YS + 0.40, YS + 0.53):
        a(rbox("deck", (0, y, -0.392), (hw - 0.01, 0.040, 0.010), 0.004, 1), far=1)
    for z in (-0.24, -0.11, 0.02, 0.15):
        a(rbox("deck", (0, YS - 0.066, z), (hw - 0.01, 0.010, 0.045), 0.004, 1), far=0)
    for i in range(seats // 2):
        cx = 0.29 + i * 0.58
        a(rbox(pad, (cx, YS - 0.028, -0.035), (0.275, 0.036, 0.285), 0.030, 3), atlas=True, mirror=True, far=2, keep=0.8,
            detail=pad_detail(cx, -0.32, 0.25, "y"), paint=pad_paint(cx, -0.32, 0.25, "y"), wear=0, frost=0.5, plain=lambda c, n: n[:, 1] < -0.5)
        a(rbox(pad, (cx, YS + 0.335, -0.345), (0.275, 0.255, 0.036), 0.030, 3), atlas=True, mirror=True, far=2, keep=0.8,
            detail=pad_detail(cx, YS + 0.08, YS + 0.59, "z"), paint=pad_paint(cx, YS + 0.08, YS + 0.59, "z"), wear=0, frost=0.5)
    # A line of light along the top rail, and snow that has settled on it.
    a(sweep("ink", [(0.12, -1.83, -0.394), (e - 0.09, -1.83, -0.394)], rrect(0.014, 0.014, 0.005, 1)), mirror=True, far=0)
    a(sweep("pink", [(0.13, -1.83, -0.406), (e - 0.10, -1.83, -0.406)], rrect(0.009, 0.009, 0.004, 1)), mirror=True, far=2, keep=3)
    a(caps([(hw * 0.52, -0.36, hw * 0.34, 0.030, 0.035), (hw * 0.75, -0.36, hw * 0.2, 0.034, 0.045)], -1.808, 0.012, 44, 0.03), mirror=True, far=0)


def bar(name, seats):
    """The safety bar, turning about its hinge on the hoops: origin there, lying as it is when down."""
    a = lambda o, **k: add(o, group=name, **k)  # noqa: E731
    hw = seats * 0.29
    y, z = YS + 0.62, -0.36                        # the hinge
    q = lambda *p: [(x, b - y, c - z) for x, b, c in p]  # noqa: E731
    a(tube("violet", q((hw - 0.02, y, z), (hw - 0.02, YS + 0.36, 0.38), (0, YS + 0.36, 0.38)), 0.020, 7, 0.09, seg=3), mirror=True, far=1, keep=1.5)
    a(lathe("ink", [(0, -0.03), (0.036, -0.03), (0.036, 0.03), (0, 0.03)], (hw - 0.02, 0, 0), "x", 10), mirror=True, far=0)
    for i in range(seats // 2):
        x = 0.29 + i * 0.58
        a(tube("rubber", q((x - 0.16, YS + 0.36, 0.38), (x + 0.16, YS + 0.36, 0.38)), 0.028, 7), mirror=True, far=0)
    for x in ((0.50,) if seats == 2 else (0.58,)):      # between the passengers' legs, clear of the hanger when up
        a(tube("violet", q((x, YS + 0.36, 0.38), (x, YS - 0.10, 0.44), (x, YS - 0.52, 0.50)), 0.018, 6, 0.1, seg=2), mirror=True, far=1)
    # The footrest: a flat step with a tread and a lit front edge, for boards and for hands.
    f = hw * 0.9
    a(rbox("deck", (0, YS - 0.52 - y, 0.50 - z), (f, 0.016, 0.052), 0.008, 1), far=1)
    for k in (-0.022, 0.0, 0.022):
        a(rbox("rubber", (0, YS - 0.503 - y, 0.50 - z + k), (f - 0.03, 0.004, 0.006), 0.002, 1), far=0)
    a(sweep("cyan", q((-f, YS - 0.52, 0.556), (f, YS - 0.52, 0.556)), rrect(0.008, 0.012, 0.004, 1)), far=1, keep=3)
    a(lathe("ink", [(0, -0.012), (0.03, -0.012), (0.03, 0.012), (0, 0.012)], (f + 0.008, YS - 0.52 - y, 0.51 - z), "x", 8), mirror=True, far=0)


chair("chair4", 4, "pad")
chair("chair2", 2, "padcyan")
bar("bar4", 4)
bar("bar2", 2)

# -------------------------------------------------------------------- tower


def pole_r(y):
    return 0.42 - 0.16 * y / POLE


def pole_paint(c):
    y = c.P[:, 1]
    c.col[:] = ink(c.col, 2.9 - y, np.array(SLOTS["galv"][0]))
    c.col[:] = ink(c.col, np.abs(y - 2.9) - 0.035, SILVER)
    for q in (9.3, 9.75):
        c.col[:] = ink(c.col, np.abs(y - q) - 0.11, MAG)
    a = np.arctan2(c.P[:, 0], c.P[:, 2])
    c.col *= (0.72 + 0.5 * fbm(np.column_stack([a * 5, y * 0.3, a * 0]), 70, 3))[:, None]


def pole_detail(P, N):
    y = P[:, 1]
    a = np.arctan2(P[:, 0], P[:, 2])
    h = 0.008 * np.exp(-((a - 2.4) * 0.35 / 0.014) ** 2)
    for q in (2.4, 4.8, 7.2, 9.6):
        h = h + 0.010 * np.exp(-((y - q) / 0.018) ** 2) * (0.8 + 0.4 * noise(P * 40, 3))
    return h


add(lathe("violet", [(pole_r(y), y) for y in (0, 4, 8, POLE)] + [(0, POLE + 0.02)], (0, 0, 0), "y", 18), atlas=True, group="pole", paint=pole_paint,
    detail=pole_detail, far=2, dense=0.45, wear=0.0, frost=0.4)
for s in (-1, 1):
    add(sweep("steel", [(s * 0.17, 2.0, 0.55), (s * 0.17, POLE - 0.1, 0.47)], rrect(0.018, 0.010, 0.004, 1), up=(1, 0, 0)), group="pole", far=1)
for i in range(29):
    y = 2.15 + i * 0.34
    z = 0.55 - 0.08 * (y - 2) / (POLE - 2)
    add(tube("steel", [(-0.17, y, z), (0.17, y, z)], 0.012, 4, caps=False), group="pole", far=0)
for y in (2.4, 4.9, 7.4, 9.9, 11.7):
    z = 0.55 - 0.08 * (y - 2) / (POLE - 2)
    add(rbox("steel", (0, y, (z + pole_r(y)) / 2), (0.18, 0.014, (z - pole_r(y)) / 2 + 0.02), 0.004, 1), group="pole", far=0)


def base_paint(c):
    s = step(0.42, 0.62, fbm(c.P * [2.6, 5, 2.6], 80, 4))[:, None] * (0.35 + 0.65 * (c.N[:, 1] > 0.5))[:, None]
    c.col *= (0.75 + 0.45 * fbm(c.P * 7, 81, 3))[:, None]
    c.col[:] = c.col * (1 - s) + np.array([0.70, 0.74, 0.82]) * s


add(rbox("concrete", (0, -0.05, 0), (0.85, 0.42, 0.85), 0.05, 2), atlas=True, group="base", paint=base_paint, far=2, wear=0, frost=0, dense=0.5, plain=lambda c, n: n[:, 1] < -0.5)
add(lathe("galv", [(0.62, 0.36), (0.62, 0.41), (0.60, 0.425), (0.43, 0.425)], (0, 0, 0), "y", 18), group="base", far=1)
for i in range(10):
    a = (i + 0.5) / 10 * 2 * np.pi
    add(lathe("steel", [(0.034, 0.41), (0.034, 0.455), (0.016, 0.46), (0.016, 0.50), (0, 0.50)], (np.cos(a) * 0.54, 0, np.sin(a) * 0.54), "y", 6), group="base", far=0)


def tpad(P):
    a, r = np.arctan2(P[:, 0], P[:, 2]), np.hypot(P[:, 0], P[:, 2])
    t = np.mod(a / (2 * np.pi) * 5, 1) - 0.5
    q = np.column_stack([t / 5 * 2 * np.pi * 0.50, P[:, 1] - 1.36, r - 0.500])
    e = np.maximum(np.abs(q) - np.array([0.305, 0.82, 0.075]) + 0.055, 0)
    d = np.linalg.norm(e, axis=1) - 0.055
    for y in (0.90, 1.36, 1.82):
        d = d + 0.020 * np.exp(-((P[:, 1] - y) / 0.045) ** 2)
    return d


def tpad_paint(c):
    y, a = c.P[:, 1], np.arctan2(c.P[:, 0], c.P[:, 2])
    c.col[:] = ink(c.col, 1.36 - y, (0.055, 0.020, 0.150))
    c.col[:] = ink(c.col, np.abs(y - 1.36) - 0.02, DARK)
    for q in (0.90, 1.82):
        c.col[:] = ink(c.col, np.abs(y - q) - 0.03, DARK)


add(soft("pad", tpad, (-0.65, 0.45, -0.65), (0.65, 2.3, 0.65), 0.018, 1000, "tp1", keep=lambda P: np.hypot(P[:, 0], P[:, 2]) > 0.47), atlas=True, group="base", paint=tpad_paint, far=1, dense=0.7, wear=0, frost=0.8)
add(lathe("pad", [(0.57, 0.52), (0.57, 2.16), (0.42, 2.20)], (0, 0, 0), "y", 7), group="base", first=2, far=2, occludes=False, keep=3)

# The arm. Its origin is the rope's height; WIDE from the pole to each rope.
ARM = -0.78


def arm_detail(P, N):
    x, y = np.abs(P[:, 0]), P[:, 1]
    f = np.abs(N[:, 2]) > 0.6
    h = groove(x - 0.42, 0.012, 0.010) + groove(x - WIDE + 0.25, 0.010, 0.008)
    b = [(xx, yy, 0) for xx in (0.32, 0.52, WIDE - 0.33, WIDE - 0.17) for yy in (ARM - 0.12, ARM + 0.12)]
    return np.where(f, h + bolts(np.column_stack([x, y, x * 0]), b, 0.018, 0.010), 0)


def arm_paint(c):
    x = np.abs(c.P[:, 0])
    c.col[:] = ink(c.col, WIDE - 0.25 - x, MAG)
    v = np.mod((x + c.P[:, 1]) / 0.16, 1)
    c.col[:] = ink(c.col, np.maximum(WIDE + 0.10 - x, np.abs(v - 0.5) * 0.16 - 0.04), (0.72, 0.74, 0.80))


add(sweep("violet", [(0, ARM, 0), (1.1, ARM, 0), (WIDE + 0.27, ARM, 0)], rrect(0.168, 0.188, 0.022, 1), up=(0, 1, 0), scale=[1, 1, 0.92]), atlas=True, mirror=True,
    group="arm", detail=arm_detail, paint=arm_paint, far=2, dense=0.8, wear=0.3, frost=0.3)
add(tube("violet", [(0.16, ARM - 1.75, 0), (WIDE * 0.72, ARM - 0.16, 0)], 0.072, 8), mirror=True, group="arm", far=2, keep=2)
add(rbox("ink", (0.27, ARM - 1.66, 0), (0.05, 0.16, 0.10), 0.02, 1), mirror=True, group="arm", far=0)
add(lathe("violet", [(0.275, ARM - 0.42), (0.31, ARM - 0.38), (0.31, ARM + 0.24), (0.26, ARM + 0.28), (0, ARM + 0.29)], (0, 0, 0), "y", 16), group="arm", far=1)
add(lathe("ink", [(0.10, ARM + 0.27), (0.10, ARM + 0.32), (0.08, ARM + 0.33)], (0, 0, 0), "y", 10), group="arm", far=0)
add(lathe("beacon", [(0.078, ARM + 0.32), (0.078, ARM + 0.41), (0.055, ARM + 0.45), (0, ARM + 0.465)], (0, 0, 0), "y", 10), group="arm", far=2, keep=1.5)
# Plate for the tower's number, on both faces of the pole.
for s in (-1, 1):
    add(rbox("ink", (0, ARM - 0.95, s * 0.335), (0.30, 0.235, 0.014), 0.012, 1), group="arm", far=1)
    add(sweep("pink", [(-0.30, ARM - 1.20, s * 0.335), (0.30, ARM - 1.20, s * 0.335)], rrect(0.013, 0.013, 0.005, 1)), group="arm", far=1, keep=3)
# Snow along the top.
add(caps([(0.9, 0, 0.62, 0.13, 0.07), (1.7, 0.01, 0.45, 0.12, 0.055), (2.62, 0, 0.2, 0.11, 0.05)], ARM + 0.18, 0.03, 110, 0.05), mirror=True, group="arm", far=1)

# A sheave train: its frame hangs from the arm and rocks under the rope; +x is away from the pole, where the chairs' hangers pass.
WHEELS = (-1.0, -0.34, 0.34, 1.0)
WY = -2 * ROPE_R - 0.17
t = "train"
add(rbox("violet", (0, -0.55, 0), (0.075, 0.13, 0.11), 0.02, 1), group=t, far=1)
beam = [(-1.30, -0.40), (-1.20, -0.36), (1.20, -0.36), (1.30, -0.40), (1.20, -0.47), (0.35, -0.54), (-0.35, -0.54), (-1.20, -0.47)]
for s in (-1, 1):
    o = plate("magenta", beam, s * 0.098 - 0.010, s * 0.098 + 0.010, axis="x", r=0.004, seg=1)
    add(o, group=t, far=1, keep=2)
    for z in WHEELS:
        add(sweep("magenta", [(s * 0.098, -0.42, z), (s * 0.098, WY - 0.02, z)], rrect(0.009, 0.045, 0.004, 1), up=(0, 0, 1)), group=t, far=0)
        add(lathe("steel", [(0.028, -0.012), (0.028, 0.012), (0, 0.014)], (s * 0.112, WY, z), "x", 6), group=t, far=0)
add(lathe("steel", [(0, -0.14), (0.05, -0.14), (0.05, 0.14), (0, 0.14)], (0, -0.45, 0), "x", 10), group=t, far=0)
# Rope catchers at both ends, and wheels that stand still for far away.
for s in (-1, 1):
    add(tube("steel", [(-0.10, -0.42, s * 1.26), (-0.10, -0.13, s * 1.36), (-0.17, -0.10, s * 1.40)], 0.014, 5), group=t, far=0)
for z in WHEELS:
    add(lathe("rubber", [(0, -0.06), (0.17, -0.06), (0.17, 0.06), (0, 0.06)], (0, WY, z), "x", 8), group=t, first=1, far=1, keep=3, occludes=False)
add(plate("rubber", [(-1.15, WY - 0.15), (1.15, WY - 0.15), (1.15, WY + 0.15), (-1.15, WY + 0.15)], -0.06, 0.06, axis="x", r=0, seg=1), group=t, first=2, far=2, keep=9, occludes=False)
# A catwalk inside the train, over the arm: the chairs' hangers pass outside.
add(rbox("deck", (-0.46, -0.565, 0), (0.17, 0.014, 1.35), 0.004, 1), group=t, far=1)
for z in (-1.3, 0, 1.3):
    add(tube("steel", [(-0.62, -0.565, z), (-0.62, -0.13, z)], 0.015, 5), group=t, far=0)
add(tube("steel", [(-0.62, -0.13, -1.32), (-0.62, -0.13, 1.32)], 0.017, 5), group=t, far=1)
add(tube("steel", [(-0.62, -0.35, -1.32), (-0.62, -0.35, 1.32)], 0.012, 5), group=t, far=0)
for z in (-0.9, 0.9):
    add(rbox("violet", (-0.33, -0.60, z), (0.30, 0.022, 0.035), 0.008, 1), group=t, far=0)

add(lathe("rubber", [(0.115, -0.058), (0.165, -0.058), (0.170, -0.045), (0.158, 0), (0.170, 0.045), (0.165, 0.058), (0.115, 0.058)], (0, 0, 0), "x", 16), group="sheave")
for s in (-1, 1):
    add(lathe("galv", [(0.118, 0.0), (0.118, 0.045), (0.085, 0.030), (0.050, 0.030), (0.045, 0.060), (0, 0.062)] if s > 0 else [(0, -0.062), (0.045, -0.060), (0.050, -0.030), (0.085, -0.030), (0.118, -0.045), (0.118, 0.0)], (0, 0, 0), "x", 12), group="sheave")
    for k in range(4):
        R = turn(ax=k * np.pi / 2)
        add(moved(rbox("ink", (s * 0.032, 0.068, 0), (0.004, 0.013, 0.013), 0.003, 1), rot=R), group="sheave")
    add(moved(rbox("white", (s * 0.038, 0.10, 0), (0.003, 0.010, 0.022), 0.002, 1), rot=turn(ax=0.8)), group="sheave")

# Digits for the number plates, 0.32 m high, facing +z.
for n in range(10):
    k = 0.32 / 6
    for run in hard._G[str(n)].split(";"):
        q = [((int(p[0]) - 1.5) * k, (int(p[1]) - 3) * k, 0) for p in run.split()]
        # Read from +z: +x is to the left there in this frame, so mirror.
        q = [(-x, y, z) for x, y, z in q]
        add(sweep("white", q, rrect(0.022, 0.004, 0.002, 1), up=(0, 0, 1)), group=f"n{n}", occludes=False)

# ----------------------------------------------------------------- terminal
WYT = TERM_H - ROPE_R
d = "drive"
add(rbox("concrete", (0, -0.05, 0), (1.2, 0.45, 1.2), 0.05, 2), atlas=True, group=d, paint=base_paint, far=2, wear=0, frost=0, dense=0.4, plain=lambda c, n: n[:, 1] < -0.5)


def col_paint(c):
    y = c.P[:, 1]
    c.col[:] = ink(c.col, np.abs(y - 3.55) - 0.24, MAG)
    for q in (3.24, 3.86):
        c.col[:] = ink(c.col, np.abs(y - q) - 0.02, SILVER)
    c.col *= (0.8 + 0.35 * fbm(c.P * [3, 0.6, 3], 72, 3))[:, None]


add(lathe("violet", [(0.60, 0.3), (0.58, 0.9), (0.50, 3.2), (0.50, 4.1), (0.62, 4.3), (0.62, 4.72), (0.36, 4.86), (0.36, WYT + 0.55), (0, WYT + 0.56)], (0, 0, 0), "y", 24), atlas=True, group=d, paint=col_paint, far=2, dense=0.5, keep=1.5)
add(lathe("pad", [(0.62, 0.45), (0.71, 0.52), (0.71, 2.15), (0.62, 2.22)], (0, 0, 0), "y", 16), group=d, far=1)
for y in (0.9, 1.75):
    add(lathe("ink", [(0.71, y - 0.035), (0.722, y), (0.71, y + 0.035)], (0, 0, 0), "y", 16), group=d, far=0)
for s in (-1, 1):
    add(lathe("magenta", [(0, 0.42), (0.20, 0.44), (0.24, 0.52), (0.24, 1.10), (0.20, 1.18), (0, 1.20)], (0, 4.45, 0), (0, 0, s), 16), group=d, far=1)
    for k in range(4):
        add(lathe("ink", [(0.245, -0.015), (0.262, 0), (0.245, 0.015)], (0, 4.45, s * (0.62 + k * 0.13)), "z", 16), group=d, far=0)
add(rbox("ink", (0.60, 3.55, 0), (0.10, 0.34, 0.24), 0.03, 2), group=d, far=1)
add(rbox("screen", (0.705, 3.62, 0), (0.008, 0.16, 0.17), 0.004, 1), group=d, far=1)

# Canopy: a rounded, shallow shell on four arms, lit under its rim.
CH = WIDE + 0.7
CY = WYT + 0.97


def shell(P):
    x, y, z = np.abs(P[:, 0]), P[:, 1] - CY, np.abs(P[:, 2])
    r = 1.15
    ex, ez = np.maximum(x - CH + r, 0), np.maximum(z - CH + r, 0)
    side = np.hypot(ex, ez) + np.minimum(np.maximum(x, z) - CH + r, 0) - r
    dome = 0.38 - 0.22 * (1 - np.clip(-side / 2.4, 0, 1)) ** 2
    return smax(smax(side, y - dome, 0.09), -y + 0.10 * np.clip(-side / 2.4 - 0.05, 0, 1), 0.03)


def shell_paint(c):
    P = c.P
    x, z = P[:, 0], P[:, 2]
    up = c.N[:, 1] > 0.35
    under = c.N[:, 1] < -0.5
    r = np.maximum(np.abs(x), np.abs(z))
    c.col[:] = ink(c.col, np.where(up, np.abs(np.abs(x) - 1.7) - 0.30, 1), MAG)
    c.col[under] = np.array([0.030, 0.026, 0.045])
    # Drifted snow, thin where the wind takes it.
    s = step(0.36, 0.56, fbm(P * [0.9, 0.9, 0.9], 85, 4) + 0.10 - 0.10 * r / CH)[:, None] * np.clip((c.N[:, 1] - 0.35) * 3, 0, 1)[:, None]
    c.col[:] = c.col * (1 - s) + np.array([0.74, 0.78, 0.86]) * s


def shell_detail(P, N):
    x, z = P[:, 0], P[:, 2]
    up = np.abs(N[:, 1]) > 0.35
    h = groove(np.abs(np.mod(x / 1.32 + 0.5, 1) - 0.5) * 1.32, 0.012, 0.012) + groove(np.abs(np.mod(z / 2.2, 1) - 0.5) * 2.2, 0.012, 0.012)
    return np.where(up, h, 0)


add(soft("violet", shell, (-3.4, CY - 0.1, -3.4), (3.4, CY + 0.5, 3.4), 0.05, 1500, "sh3"), atlas=True, group="canopy", paint=shell_paint, detail=shell_detail, far=2, dense=0.45, frost=0.2)
rim = []
for i in range(4):
    for k in range(5):
        a = (i + k / 4) * np.pi / 2
        cx, cz = [(1, 1), (-1, 1), (-1, -1), (1, -1)][i]
        rim.append((cx * (CH - 1.15) + np.cos(a) * 1.155, CY + 0.075, cz * (CH - 1.15) + np.sin(a) * 1.155))
# The roof's edge hangs down as a deep fascia with a drip lip, and the soffit behind it is ribbed.
add(sweep("violet", [(x * 0.986, y - 0.135, z * 0.986) for x, y, z in rim], rrect(0.050, 0.165, 0.022, 2), closed=True, up=(0, 1, 0)), group="canopy", far=2, keep=3)
add(sweep("ink", [(x * 0.992, y - 0.305, z * 0.992) for x, y, z in rim], rrect(0.062, 0.022, 0.010, 1), closed=True, up=(0, 1, 0)), group="canopy", far=1, keep=2)
add(sweep("magenta", [(x * 1.004, y - 0.185, z * 1.004) for x, y, z in rim], rrect(0.012, 0.045, 0.005, 1), closed=True, up=(0, 1, 0)), group="canopy", far=1, keep=2)
for x in (-0.95, 0.95):
    add(rbox("violet", (x, CY - 0.045, 0), (0.045, 0.085, CH - 0.12), 0.012, 1), group="canopy", far=1)
for z in (-CH * 0.62, 0.0, CH * 0.62):
    add(rbox("violet", (0, CY - 0.030, z), (CH - 0.12, 0.060, 0.035), 0.010, 1), group="canopy", far=1)
add(sweep("pink", [(x * 1.009, y, z * 1.009) for x, y, z in rim], rrect(0.016, 0.018, 0.007, 1), closed=True, up=(0, 1, 0)), group="canopy", far=2, keep=3)
for sx in (-1, 1):
    for sz in (-1, 1):
        add(sweep("violet", [(sx * 0.24, WYT + 0.36, sz * 0.24), (sx * 1.0, WYT + 0.62, sz * 1.0), (sx * CH * 0.8, CY + 0.02, sz * CH * 0.8)], rrect(0.045, 0.085, 0.015, 1), up=(0, 1, 0), scale=[1.2, 1, 0.6]), group="canopy", far=1, keep=2)
    add(rbox("ink", (sx * 1.7, CY - 0.005, 0), (0.10, 0.035, 1.1), 0.015, 1), group="canopy", far=0)
    add(rbox("lamp", (sx * 1.7, CY - 0.044, 0), (0.07, 0.010, 1.05), 0.005, 1), group="canopy", far=2, keep=3)

# The bull wheel, its rim lined with rubber. Origin at the rope's middle.
R = WIDE
ring_ = [(R * np.cos(a), 0, R * np.sin(a)) for a in np.arange(40) / 40 * 2 * np.pi]
add(sweep("violet", ring_, [(-0.10, -0.12), (0.0, -0.15), (0.035, -0.14), (0.035, -0.055), (-0.045, -0.040), (-0.045, 0.035), (0.0, 0.045), (0.0, 0.065), (-0.10, 0.05)], closed=True, up=(0, 1, 0), angle=40), group="bull", far=2)
for i in range(6):
    a = i / 6 * 2 * np.pi
    q = np.array([np.cos(a), 0, np.sin(a)])
    b = a + np.pi / 6
    add(sweep("violet", [q * 0.3 + [0, -0.05, 0], q * (R - 0.07) + [0, -0.05, 0]], rrect(0.045, 0.085, 0.012, 1), up=(0, 1, 0), scale=[1.5, 0.8]), group="bull", far=2, keep=3)
    c0, c1 = np.array([np.cos(b - 0.5), 0, np.sin(b - 0.5)]), np.array([np.cos(b + 0.5), 0, np.sin(b + 0.5)])
    add(sweep("magenta", [c0 * 1.35 + [0, -0.05, 0], c1 * 1.35 + [0, -0.05, 0]], rrect(0.025, 0.05, 0.008, 1), up=(0, 1, 0)), group="bull", far=1)
add(lathe("steel", [(0.40, -0.20), (0.44, -0.16), (0.44, 0.06), (0.40, 0.10), (0.38, 0.11)], (0, 0, 0), "y", 18), group="bull", far=1)
for i in range(8):
    a = (i + 0.5) / 8 * 2 * np.pi
    add(lathe("steel", [(0.024, 0.09), (0.024, 0.135), (0, 0.137)], (np.cos(a) * 0.405, 0, np.sin(a) * 0.405), "y", 6), group="bull", far=0)

# --------------------------------------------------------------------- hut
# Origin on the snow in its middle; the line is at -x, uphill passengers at +z.
h_ = lambda o, **k: add(o, group="hut", **k)  # noqa: E731


def hut_box(P):
    c = np.array([1.5, 1.6, 1.6])
    y = P[:, 1]
    q = np.abs(P - [0, 1.0, 0]) - c + 0.16
    return np.linalg.norm(np.maximum(q, 0), axis=1) - 0.16 + np.minimum(np.max(q, axis=1), 0)


def hut_panes(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    front = np.where(x < -1.2, rrect2(z, y, 0, 1.68, 1.28, 0.50, 0.10), 9)
    side = np.where(np.abs(z) > 1.3, rrect2(x, y, -0.42, 1.68, 0.78, 0.50, 0.10), 9)
    return np.minimum(front, side)


def hut_shell(P):
    d = hut_box(P)
    return scut(np.maximum(d, -d - 0.09), hut_panes(P), 0.016)


def hut_paint(c):
    P = c.P
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    side = np.abs(c.N[:, 0]) > 0.6
    u = np.where(side, z, x)
    w = 0.72 + 0.12 * u
    c.col[:] = ink(c.col, y - w, MAG)
    c.col[:] = ink(c.col, np.abs(y - w - 0.045) - 0.012, SILVER)
    c.col[:] = ink(c.col, np.where(hut_box(P) > -0.03, hut_panes(P) - 0.05, 1), DARK)
    c.col[hut_box(P) < -0.06] = SLOTS["trim"][0]


def hut_detail(P, N):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    h = groove(hut_panes(P) - 0.05, 0.010, 0.008)
    side = np.abs(N[:, 0]) > 0.6
    # Corrugated below the windows, a door in the back wall.
    door = np.where(x > 1.2, rrect2(z, y, 0, 1.15, 0.46, 1.05, 0.04), 9)
    rib = 0.010 * np.sin(np.where(side, z, x) * 2 * np.pi / 0.16)
    h = h + np.where((y < 1.02) & (y > -0.5) & (door > 0.06), rib, 0) + groove(door, 0.012, 0.012)
    return h


src = "".join(inspect.getsource(f) for f in (hut_box, hut_panes, hut_shell))
shed = soft("violet", hut_shell, (-1.6, -0.7, -1.7), (1.6, 2.7, 1.7), 0.026, 1700, "h2" + src)
reslot(shed, "trim", lambda c, n: hut_box(c) < -0.065)
h_(shed, atlas=True, paint=hut_paint, detail=hut_detail, far=2, dense=0.55, plain=lambda c, n: (hut_box(c) < -0.065) | (c[:, 1] < -0.45))
gl = soft("glass", lambda P: hut_box(P) + 0.045, (-1.6, 1.0, -1.7), (1.6, 2.4, 1.7), 0.045, 300, "hg1" + src, keep=lambda P: hut_panes(P) < 0.03)
add(gl, group="hglass", occludes=False, far=1)
add(copy(gl, "glassfar"), group="hut", first=2, far=2, occludes=False)
h_(plate("ink", [(-1.70, -1.82), (1.70, -1.82), (1.70, 1.82), (-1.70, 1.82)], 2.57, 2.70, axis="y", r=0.03, seg=2), far=2, keep=2)
h_(sweep("ink", [(-1.72, 2.63, -1.75), (-1.72, 2.63, 1.75)], rrect(0.030, 0.034, 0.008, 1)), far=0)
h_(sweep("pink", [(-1.75, 2.63, -1.75), (-1.75, 2.63, 1.75)], rrect(0.013, 0.016, 0.006, 1)), far=2, keep=3)
h_(caps([(-0.75, -0.8, 0.85, 0.9, 0.13), (0.7, -0.75, 0.88, 0.95, 0.16), (-0.7, 0.8, 0.9, 0.92, 0.17), (0.72, 0.8, 0.85, 0.9, 0.12), (0, 0, 1.3, 1.4, 0.19)], 2.70, 0.05, 420, 0.3), far=2, keep=0.8)
h_(lathe("galv", [(0.09, 2.6), (0.09, 3.22), (0.07, 3.22)], (0.95, 0, -0.9), "y", 10), far=1)
h_(lathe("ink", [(0.15, 3.24), (0.15, 3.27), (0, 3.36)], (0.95, 0, -0.9), "y", 10), far=1)
h_(rbox("trim", (0, 0.62, 0), (1.38, 0.03, 1.48), 0.01, 1), far=1)
h_(rbox("trim", (-1.12, 1.10, 0), (0.24, 0.035, 1.35), 0.012, 1), far=1)
h_(rbox("ink", (-1.10, 1.24, 0.55), (0.10, 0.11, 0.28), 0.02, 1), far=1)
h_(rbox("screen", (-0.995, 1.26, 0.55), (0.006, 0.08, 0.24), 0.003, 1), far=1)
h_(rbox("lamp", (-0.2, 2.42, 0), (0.05, 0.015, 1.0), 0.006, 1), far=1)
h_(rbox("deck", (1.72, 0.10, 0), (0.24, 0.03, 0.55), 0.01, 1), far=1)
h_(rbox("deck", (1.86, -0.18, 0), (0.24, 0.03, 0.55), 0.01, 1), far=0)
h_(rbox("beacon", (-1.56, 2.36, 1.25), (0.04, 0.06, 0.10), 0.02, 1), far=1)
# A shovel by the door, as at every lift.
h_(tube("white", [(1.55, -0.1, 0.95), (1.60, 1.15, 0.92)], 0.016, 6), far=0)
h_(rbox("gear", (1.555, -0.05, 0.95), (0.015, 0.20, 0.15), 0.01, 1), far=1)

log("parts", len(M.parts), sum(sum(len(f.vertices) - 2 for f in p["o"].data.polygons) * (2 if p["mirror"] else 1) for p in M.parts), "tris")

if MODE == "tris":
    M.weigh()
    sys.exit()
if MODE == "draft":
    def gather(g, at, rot=None):
        out = [moved(p["o"], at, rot) for p in M.parts if p["group"] == g and p["first"] == 0]
        return out + [moved(moved(p["o"], flip=True), at, rot) for p in M.parts if p["mirror"] and p["group"] == g and p["first"] == 0]
    if len(args()) > 1:
        objs = gather("chair4", (0, 3.4, 0)) + gather("bar4", (0, 3.4 + YS + 0.62, -0.36)) + gather("chair2", (-2.8, 3.4, 0.6)) + gather("bar2", (-2.8, 3.4 + YS + 0.62, 0.24), turn(ax=-1.9))
        draft(objs, os.path.join(SCRATCH, "lift-draft.png"), (-1.0, 1.9, 0), [(3.0, 1.0, 5.2), (-4.2, 1.8, -4.4)], (900, 640), 46, 12, 0.0)
    else:
        objs = gather("base", (9, 0, 0)) + gather("pole", (9, 0, 0)) + gather("arm", (9, 11.2, 0)) + gather("train", (9 + WIDE, 11.2, 0)) + gather("drive", (0, 0, 0)) + gather("canopy", (0, 0, 0)) + gather("bull", (0, WYT, 0)) + gather("hut", (-6.0, 0, 2), turn(ay=np.pi))
        for z in WHEELS:
            objs += gather("sheave", (9 + WIDE, 11.2 + WY, z))
        draft(objs, os.path.join(SCRATCH, "lift-draft.png"), (1.5, 5.2, 0), [(10, 2.0, 19), (-12, 5, 17)], (900, 640), 50, 12, 0.0)
    sys.exit()

M.paint(ao_samples=16)
O = (0, 0, 0)
L = {
    "base0": ("base", 0, 1), "pole0": ("pole", 0, 1), "arm0": ("arm", 0, 1), "train0": ("train", 0, 1), "sheave": ("sheave", 0, 1),
    "drive0": ("drive", 0, 1), "canopy0": ("canopy", 0, 1), "bull0": ("bull", 0, 1), "bull1": ("bull", 1, 0.45),
    # Farther off, what stands together is one piece: a mast and its head, then a whole tower.
    "mast1": [("base", 1, 0.35, O, 1), ("pole", 1, 0.55, O, 1)],
    "head1": [("arm", 1, 0.5, O, 1), ("train", 1, 0.55, (WIDE, 0, 0), 1), ("train", 1, 0.55, (-WIDE, 0, 0), -1)],
    "tower2": [("base", 2, 0.12, O, 1), ("pole", 2, 0.25, O, 1), ("arm", 2, 0.12, (0, POLE - ARM, 0), 1), ("train", 2, 1, (WIDE, POLE - ARM, 0), 1), ("train", 2, 1, (-WIDE, POLE - ARM, 0), -1)],
    "term1": [("drive", 1, 0.5, O, 1), ("canopy", 1, 0.4, O, 1)],
    "term2": [("drive", 2, 0.15, O, 1), ("canopy", 2, 0.10, O, 1), ("bull", 2, 0.18, (0, WYT, 0), 1)],
    "hut0": ("hut", 0, 1), "hut1": ("hut", 1, 0.4), "hut2": ("hut", 2, 0.10), "hglass": ("hglass", 0, 1),
}
for s in ("4", "2"):
    L |= {f"chair{s}a": ("chair" + s, 0, 1), f"chair{s}b": ("chair" + s, 1, 0.35), f"chair{s}c": ("chair" + s, 2, 0.05 if s == "4" else 0.10),
          f"bar{s}a": ("bar" + s, 0, 1), f"bar{s}b": ("bar" + s, 1, 0.5)}
for n in range(10):
    L[f"n{n}"] = (f"n{n}", 0, 1)
M.save(L, {"pole": POLE, "wide": WIDE, "wheels": list(WHEELS), "wheelY": WY})
log("done")
