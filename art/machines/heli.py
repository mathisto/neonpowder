"""
The helicopter. The skids, the rotor's place and size and the solid boxes are
the game's (SKID, ROTOR, HELI_BOXES in features/machines/meshes.js). The main
rotor's blades are not here: the game draws them as the smear they are.

    blender -b --factory-startup -t 3 -P art/machines/heli.py -- [draft|tris|full]
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from hard import *  # noqa: F403

MODE = (args() or ["full"])[0]
reset()
M = Model("heli", 2048 if MODE == "full" else 1024, frost=0.35)
add = M.add
MAG = np.array(SLOTS["magenta"][0])
VIO = np.array(SLOTS["violet"][0])
SILVER = (0.50, 0.52, 0.60)

# ----------------------------------------------------------------- fuselage


def body(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    q = P - [0, 1.60, 0.55]
    r = np.column_stack([np.full(len(P), 0.90), np.where(q[:, 1] > 0, 0.94, 0.90), np.where(q[:, 2] > 0, 2.20, 2.95)])
    k0 = np.linalg.norm(q / r, axis=1)
    k1 = np.linalg.norm(q / r ** 2, axis=1)
    d = k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    d = smax(d, np.abs(x) - 0.80, 0.16)
    d = smax(d, 0.74 - y, 0.12)
    # The boom, sweeping up out of the back.
    d = smin(d, capsule(P, (0, 1.86, -1.7), (0, 2.03, -6.25), 0.36, 0.135), 0.42)
    # The doghouse the engine lives in.
    e = P - [0, 2.42, -0.45]
    w = 0.44 - 0.05 * np.clip(-e[:, 2], 0, 2)
    c = np.linalg.norm(np.maximum(np.column_stack([np.abs(e[:, 0]) - w + 0.20, np.abs(e[:, 1] + 0.05 * np.abs(e[:, 2]) ** 1.5) - 0.40 + 0.20, np.abs(e[:, 2]) - 1.38 + 0.20]), 0), axis=1) - 0.20
    return smin(d, c, 0.12)


def front(P):
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    pillar = (1.28 + 0.30 * (y - 1.5)) - z
    d = np.maximum(np.maximum(pillar, 1.20 + 0.10 * (z - 1.3) - y), 0.028 - x)
    return np.maximum(d, y - 2.42)


def chin(P):
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    return np.maximum(np.maximum(y - 1.10 - 0.10 * (z - 1.3), 0.86 - y), np.maximum(0.07 - x, 1.62 - z))


DOOR = [(1.13, 1.40), (1.33, 2.02), (1.10, 2.26), (0.34, 2.30), (0.34, 1.36)]
CABIN_ = [(0.16, 1.36), (0.16, 2.30), (-0.50, 2.20), (-0.78, 1.86), (-0.74, 1.42)]


def door_glass(P):
    return poly2(P[:, 2], P[:, 1], DOOR, 0.05)


def rear_glass(P):
    return poly2(P[:, 2], P[:, 1], CABIN_, 0.05)


def windows(P):
    s = np.where(np.abs(P[:, 0]) > 0.35, np.minimum(door_glass(P), rear_glass(P)), 9)
    return np.minimum(np.minimum(np.where(P[:, 2] > 0.9, front(P), 9), np.where(P[:, 2] > 1.2, chin(P), 9)), s)


def shell_(P):
    d = body(P)
    inner = np.maximum(-d - 0.04, np.maximum(-1.05 - P[:, 2], P[:, 1] - 2.42) * -1)
    return scut(np.where(P[:, 2] > -1.1, np.maximum(d, np.where(P[:, 1] < 2.36, -d - 0.04, -9)), d), windows(P), 0.014)


def sweep_line(z):
    """The magenta's lower edge: climbs from the chin to the boom."""
    return 1.02 + 0.30 * step(2.6, -2.0, z) + 0.60 * step(-0.6, -3.4, z)


def fus_paint(c):
    P = c.P
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    c.col[:] = VIO
    lo = sweep_line(z)
    hi = lo + 0.05 + 0.30 * step(2.2, -1.5, z) - 0.33 * step(-2.6, -5.6, z)
    band = np.maximum(lo - y, y - hi)
    c.col[:] = ink(c.col, band, MAG)
    c.col[:] = ink(c.col, np.abs(y - hi - 0.022) - 0.006, SILVER)
    c.col[:] = ink(c.col, np.where(body(P) > -0.02, windows(P) - 0.030, 1), (0.020, 0.020, 0.026))
    inside = (body(P) < -0.028) & (z > -1.12)
    c.col[inside] = SLOTS["trim"][0]
    # Numbers: on the boom, and big on the engine's side.
    u = np.where(P[:, 0] > 0, z, -z)
    at = np.where(P[:, 0] > 0, 1.0, -1.0)
    side = np.abs(c.N[:, 0]) > 0.5
    c.col[:] = ink(c.col, np.where(side, text(u + at * 3.35, y - 1.86, "NP-12", 0.17, 0.17), 1), (0.62, 0.64, 0.72))
    g = rrect2(z, y, -0.42, 2.56, 0.40, 0.095, 0.03)
    c.col[:] = ink(c.col, np.where(side & (x < 0.6), g, 1), (0.022, 0.022, 0.028))
    c.col[:] = ink(c.col, np.where(z < -5.72, np.abs(z + 5.86) - 0.05, 1), SILVER)


def fus_detail(P, N):
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    s = np.abs(N[:, 0]) > 0.35
    d1 = poly2(z, y, [(1.20, 1.02), (1.42, 1.98), (1.14, 2.36), (0.25, 2.40), (0.25, 1.02)], 0.06)
    d2 = poly2(z, y, [(0.22, 1.02), (0.22, 2.40), (-0.56, 2.30), (-0.90, 1.90), (-0.86, 1.02)], 0.06)
    h = np.where(s, groove(d1, 0.007, 0.007) + groove(d2, 0.007, 0.007), 0)
    h = h + groove(windows(P) - 0.030, 0.006, 0.005)
    g = rrect2(z, y, -0.42, 2.56, 0.40, 0.095, 0.03)
    h = h + np.where(s & (x < 0.6), louvers(z, g, 0.05, 0.014) + groove(g - 0.014, 0.006, 0.005), 0)
    # Frames round the boom, with a row of rivets each side of the seam.
    for q in (-1.55, -2.45, -3.95, -5.05):
        h = h + groove(z - q, 0.006, 0.006)
        a = np.arctan2(P[:, 0], y - 1.95)
        t = np.mod(a / (2 * np.pi) * 26, 1) - 0.5
        r = np.hypot(x, y - 1.95)
        b = np.hypot(t / 26 * 2 * np.pi * r, np.abs(z - q) - 0.032)
        h = h + 0.004 * np.sqrt(np.clip(1 - (b / 0.008) ** 2, 0, 1))
    h = h + np.where((z < -1.6) & s, groove(y - 1.95 - 0.02 * z, 0.005, 0.004), 0)
    return h + np.where(s, groove(rrect2(z, y, -1.30, 1.42, 0.24, 0.17, 0.04), 0.006, 0.006), 0)


src = repr((DOOR, CABIN_)) + "".join(inspect.getsource(f) for f in (body, front, chin, windows, shell_))
fus = soft("violet", shell_, (-0.95, 0.66, -6.5), (0.95, 2.95, 2.85), 0.0145, 5600, "hf" + src)
reslot(fus, "trim", lambda c, n: (body(c) < -0.026) & (c[:, 2] > -1.12))
add(fus, atlas=True, detail=fus_detail, paint=fus_paint, dense=1.1, far=1, plain=lambda c, n: (body(c) < -0.026) & (c[:, 2] > -1.12))


def pane(P):
    return body(P) + 0.018


gl = soft("glass", pane, (-0.95, 0.70, -1.05), (0.95, 2.46, 2.85), 0.020, 900, "hg" + src, keep=lambda P: windows(P) < 0.022)
add(gl, group="glass", occludes=False, far=1)
add(copy(gl, "glassfar"), first=1, far=1, occludes=False, keep=0.5)
# The bubble's frame.
for k_, r in (("door", DOOR), ("rear", CABIN_)):
    q = outline(r, 0.052, 0.8)
    P_ = drop(body, (lambda q: lambda t: np.column_stack([t, q[:, 1], q[:, 0]]))(q), np.full(len(q), 0.3), np.full(len(q), 1.2), -0.010)
    add(sweep("ink", P_, ring(0.016, 5), closed=True, up=(1, 0, 0), angle=60), mirror=True, far=0, keep=1.5)
y_ = np.linspace(1.21, 2.40, 14)
ctr = drop(body, lambda t: np.column_stack([0 * y_, y_, t]), np.full(14, 0.8), np.full(14, 3.2), -0.004)
add(sweep("ink", ctr, rrect(0.030, 0.020, 0.008, 1), up=(1, 0, 0), angle=60), far=0)

# ------------------------------------------------------------------- inside

add(plate("trim", [(-0.50, -0.95), (0.50, -0.95), (0.56, 0.4), (0.50, 1.3), (0.30, 1.9), (-0.30, 1.9), (-0.50, 1.3), (-0.56, 0.4)], 0.985, 1.03, axis="y", r=0.008, seg=1), far=1)
add(plate("trim", [(-0.30, 1.0), (0.30, 1.0), (0.60, 1.25), (0.70, 1.6), (0.60, 2.1), (0.40, 2.32), (-0.40, 2.32), (-0.60, 2.1), (-0.70, 1.6), (-0.60, 1.25)], -1.00, -0.95, axis="z", r=0.01, seg=1), far=1)


def seat(x, z=0.55):
    add(rbox("seat", (x, 1.20, z + 0.18), (0.20, 0.055, 0.21), 0.035, 2), far=1)
    add(rbox("seat", (x, 1.50, z - 0.07), (0.19, 0.27, 0.045), 0.035, 2, turn(ax=0.14)), far=1)
    add(rbox("seat", (x, 1.84, z - 0.12), (0.11, 0.07, 0.035), 0.03, 2), far=1)
    add(rbox("ink", (x, 1.08, z + 0.16), (0.14, 0.07, 0.16), 0.01, 1), far=1)


seat(0.33); seat(-0.33)
add(rbox("seat", (0, 1.20, -0.55), (0.56, 0.06, 0.22), 0.04, 2), far=1)
add(rbox("seat", (0, 1.52, -0.80), (0.56, 0.28, 0.05), 0.04, 2, turn(ax=0.12)), far=1)


def pilot(P):
    q = P - [0.33, -0.12, 0.36]
    m = np.column_stack([np.abs(q[:, 0]), q[:, 1:]])
    d = capsule(q, (0, 1.44, 0.06), (0, 1.66, 0.04), 0.135, 0.150)
    d = smin(d, capsule(m, (0.17, 1.70, 0.03), (0.22, 1.48, 0.20), 0.062, 0.055), 0.05)
    d = smin(d, capsule(m, (0.22, 1.48, 0.20), (0.07, 1.46, 0.44), 0.052, 0.042), 0.03)
    d = smin(d, capsule(m, (0.09, 1.40, 0.12), (0.12, 1.42, 0.52), 0.085, 0.07), 0.05)
    d = smin(d, capsule(m, (0.12, 1.42, 0.52), (0.13, 1.16, 0.68), 0.07, 0.055), 0.04)
    return smin(d, capsule(q, (0, 1.74, 0.05), (0, 1.80, 0.06), 0.06), 0.04)


add(soft("jacket", pilot, (-0.05, 0.95, 0.1), (0.75, 1.8, 1.2), 0.013, 620, "p2"), far=1)
hd = soft("helmet", lambda P: ellipsoid(P, (0.33, 1.80, 0.44), (0.115, 0.135, 0.135)), (0.1, 1.6, 0.2), (0.6, 2.0, 0.7), 0.013, 220, "ph2")
reslot(hd, "visor", lambda c, n: (c[:, 2] > 0.49) & (c[:, 1] > 1.735) & (c[:, 1] < 1.855))
add(hd, far=1)
# Panel, stick, screens.
add(plate("trim", [(1.62, 1.00), (1.62, 1.36), (1.48, 1.48), (1.30, 1.44), (1.34, 1.00)], -0.46, 0.46, r=0.03, seg=1), far=1)
add(tube("ink", [(0.33, 1.0, 0.98), (0.33, 1.36, 0.86)], 0.016, 5), far=0)
for x in (-0.30, 0.0, 0.30):
    add(rbox("screen", (x, 1.40, 1.318), (0.115, 0.055, 0.006), 0.002, 1, turn(ax=-0.12)), far=0)
add(rbox("screen", (0, 2.40, 0.65), (0.16, 0.008, 0.10), 0.004, 1), far=1)

# ------------------------------------------------------------- engine, mast

for s in (1,):
    # Intakes with a lip, and the exhausts, blued by heat.
    add(lathe("ink", [(0.10, -0.06), (0.125, 0.05), (0.110, 0.075), (0.088, 0.05), (0.075, -0.05), (0, -0.05)], (0.30, 2.62, 0.78), "z", 14), mirror=True, far=1)
    add(tube("steel", [(0.30, 2.50, -1.30), (0.36, 2.60, -1.62), (0.50, 2.66, -1.95)], 0.105, 12, 0.18, caps=False), mirror=True, far=1)
    add(tube("ink", [(0.30, 2.50, -1.30), (0.36, 2.60, -1.62), (0.49, 2.655, -1.93)], 0.090, 10, 0.18), mirror=True, far=0)
    add(lathe("steel", [(0.112, -0.02), (0.118, 0.0), (0.112, 0.02)], (0.415, 2.62, -1.74), (0.5, 0.2, -1), 12), mirror=True, far=0)
RZ, RY = 0.1, 3.35
add(lathe("violet", [(0.36, 2.74), (0.30, 2.86), (0.20, 2.94), (0.15, 2.96), (0, 2.97)], (0, 0, RZ), "y", 20), far=1)
add(lathe("steel", [(0.062, 2.9), (0.062, RY + 0.02), (0, RY + 0.02)], (0, 0, RZ), "y", 12), far=1)
# Swash plate.
add(lathe("alu", [(0.10, 3.03), (0.19, 3.04), (0.20, 3.07), (0.19, 3.10), (0.09, 3.115)], (0, 0, RZ), "y", 18), far=0)
for a in np.arange(3) * 2.094 + 0.4:
    add(tube("steel", [(np.cos(a) * 0.16, 2.90, RZ + np.sin(a) * 0.16), (np.cos(a) * 0.17, 3.06, RZ + np.sin(a) * 0.17)], 0.013, 5), far=0)

# The hub turns: yokes, grips and the blades' roots, coned a little upward.
hub = "hub"
add(lathe("steel", [(0.15, -0.045), (0.17, -0.02), (0.17, 0.03), (0.12, 0.06), (0.075, 0.075), (0.06, 0.13), (0, 0.14)], (0, 0, 0), "y", 18), group=hub, far=1)
for i in range(4):
    a = i / 4 * 2 * np.pi
    R = turn(ay=a)
    def g(p): return (np.asarray(p, float)[None] @ R)[0]
    add(sweep("alu", [g((0, 0.0, 0.10)), g((0, 0.012, 0.34)), g((0, 0.030, 0.62))], rrect(0.055, 0.032, 0.012, 1), up=(0, 1, 0)), group=hub, far=1)
    add(sweep("ink", [g((0, 0.028, 0.55)), g((0, 0.050, 0.95)), g((0, 0.075, 1.35))], [(-0.12, 0.004), (-0.05, 0.016), (0.06, 0.014), (0.13, 0), (0.06, -0.012), (-0.05, -0.012)], up=(0, 1, 0), angle=50), group=hub, far=1)
    for z in (0.40, 0.52):
        add(lathe("steel", [(0.018, 0.02), (0.018, 0.055), (0, 0.058)], g((0, 0.012, z)), "y", 6), group=hub, far=0)
    add(tube("steel", [g((0.075, -0.24, 0.16)), g((0.085, 0.01, 0.30))], 0.012, 5), group=hub, far=0)

# --------------------------------------------------------------------- tail


def fin_paint(c):
    y, z = c.P[:, 1], c.P[:, 2]
    c.col[:] = MAG
    k = y - 2.05 - (z + 6.3) * -0.8
    c.col[:] = ink(c.col, np.maximum(np.abs(k - 0.30) - 0.07, -1), VIO)
    c.col[:] = ink(c.col, np.abs(k - 0.43) - 0.012, SILVER)
    s = np.abs(c.N[:, 0]) > 0.6
    u = np.where(c.P[:, 0] > 0, z, -z)
    at = np.where(c.P[:, 0] > 0, 1.0, -1.0)
    c.col[:] = ink(c.col, np.where(s, text(u + at * 6.58, y - 2.80, "12", 0.24, 0.17), 1), (0.72, 0.74, 0.80))


fin = [(-5.55, 2.02), (-6.02, 2.42), (-6.42, 3.06), (-6.52, 3.12), (-6.92, 3.12), (-6.96, 3.05), (-6.62, 2.10), (-6.62, 1.88), (-6.84, 1.42), (-6.80, 1.36), (-6.50, 1.36), (-6.10, 1.86)]
add(plate("magenta", fin, -0.045, 0.045, r=0.030, seg=2), atlas=True, paint=fin_paint, dense=0.9,
    detail=lambda P, N: groove(P[:, 2] + 6.60 + 0.30 * (P[:, 1] - 2.5) * -1.0 - 0.0, 0.006, 0.006) + bolts(P, [(q * 0.045, y, -6.45 - 0.3 * (y - 2.5) * 0.9) for q in (-1, 1) for y in np.arange(2.2, 3.0, 0.12)], 0.009, 0.004))
wing = [(-4.62, 0.0), (-4.70, 0.028), (-4.90, 0.026), (-5.14, 0.004), (-5.14, -0.004), (-4.90, -0.018), (-4.70, -0.022)]
add(plate("violet", [(z, 2.02 + y) for z, y in wing], -1.02, 1.02, r=0.004, seg=1), atlas=True, dense=0.6, far=1, paint=lambda c: c.col.__setitem__(slice(None), ink(c.col, 0.78 - np.abs(c.P[:, 0]), MAG)))
add(plate("magenta", [(-4.55, 1.90), (-4.72, 2.30), (-5.10, 2.42), (-5.28, 2.40), (-5.18, 1.96), (-5.02, 1.80)], 1.00, 1.04, r=0.014, seg=1), mirror=True, far=1)
add(rbox("pink", (1.045, 2.12, -4.94), (0.006, 0.016, 0.20), 0.004, 1), mirror=True, far=1)
# Tail gearbox, guard.
add(lathe("ink", [(0.11, -0.10), (0.12, 0.0), (0.09, 0.12), (0.05, 0.15), (0, 0.15)], (0, 2.15, -6.5), (-1, 0, 0), 14), far=1)
add(tube("steel", [(0, 1.42, -6.60), (0, 1.22, -6.95), (0, 1.30, -7.22), (0, 1.52, -7.30)], 0.018, 6, 0.14), far=1)
# Tail rotor's hub. Its blades turn too fast to see: the game draws the blur.
add(lathe("steel", [(0.075, -0.05), (0.075, 0.03), (0.035, 0.07), (0, 0.07)], (-0.2, 2.15, -6.5), (-1, 0, 0), 12), far=1)
# The main blades, for their shadow only.
for i in range(4):
    R = turn(ay=i / 4 * 2 * np.pi)
    v = np.array([(-0.12, 0.07, 1.3), (0.13, 0.07, 1.3), (0.13, 0.23, 4.68), (-0.12, 0.23, 4.68)]) @ R
    add(slot(mesh(f"blade{i}", v, [[0, 1, 2, 3], [3, 2, 1, 0]]), "ink"), group="blades", far=0)

# -------------------------------------------------------------------- skids

SX, SZ = 1.42, 2.35
sk = [(SX, -0.055, -SZ - 0.02), (SX, -0.055, SZ - 0.02), (SX, 0.02, SZ + 0.20), (SX, 0.16, SZ + 0.38)]
add(tube("ink", sk, 0.055, 9, 0.14, seg=3), mirror=True, far=1, keep=2)
led = [(SX + 0.030, -0.028, -SZ + 0.06), (SX + 0.030, -0.028, SZ - 0.06)]
add(sweep("cyan", led, ring(0.031, 7), up=(0, 1, 0), angle=60), mirror=True, far=1, keep=3)
add(sweep("cyan", [(SX - 0.030, y, z) for _, y, z in led], ring(0.031, 7), up=(0, 1, 0), angle=60), mirror=True, far=1, keep=3)
add(rbox("steel", (SX, -0.118, 0.0), (0.030, 0.014, SZ - 0.15), 0.006, 1), mirror=True, far=1)
for z in (-1.15, 1.20):
    arch = [(SX, -0.03, z), (SX - 0.05, 0.14, z), (1.02, 0.62, z), (0.55, 0.76, z), (0, 0.78, z)]
    add(sweep("violet", bend(arch, 0.22, 4), [(x * 0.042, y * 0.060) for x, y in ring(1, 9)], up=(0, 0, 1), angle=60), mirror=True, far=1)
    add(rbox("steel", (SX, -0.045, z), (0.068, 0.058, 0.055), 0.016, 1), mirror=True, far=0)
    add(rbox("ink", (0.42, 0.775, z), (0.07, 0.05, 0.075), 0.015, 1), mirror=True, far=0)
add(tube("steel", [(1.18, 0.42, -1.15), (1.18, 0.42, 1.20)], 0.022, 6), mirror=True, far=1)
add(rbox("deck", (1.18, 0.445, 0.62), (0.085, 0.012, 0.26), 0.006, 1), mirror=True, far=0)
add(rbox("deck", (1.18, 0.445, -0.35), (0.085, 0.012, 0.22), 0.006, 1), mirror=True, far=0)

# ------------------------------------------------ lamps, probes, small things

d = np.array([0, -0.55, 0.85]); d /= np.linalg.norm(d)
add(lathe("ink", [(0, -0.20), (0.075, -0.19), (0.125, -0.08), (0.150, 0.04), (0.140, 0.055), (0.128, 0.035), (0, 0.030)], (0, 0.50, 1.93), d, 18), far=1)
add(lathe("lamp", [(0.128, 0.032), (0.09, 0.05), (0, 0.058)], (0, 0.50, 1.93), d, 16), far=1)
add(tube("steel", [(0.16, 0.50, 1.90), (0.17, 0.66, 1.80), (0.07, 0.80, 1.76)], 0.018, 5), mirror=True, far=0)
add(lathe("beacon", [(0.055, 0), (0.050, 0.05), (0, 0.075)], (0, 0.70, -0.6), (0, -1, 0), 12), far=1)
add(lathe("ink", [(0.075, -0.05), (0.075, 0.01), (0.05, 0.02)], (0, 0.70, -0.6), (0, -1, 0), 12), far=0)
add(lathe("beacon", [(0.045, 3.11), (0.042, 3.16), (0, 3.19)], (0, 0, -6.72), "y", 12), far=1)
# Hook and its cable drum.
add(rbox("ink", (0, 0.68, 0.15), (0.13, 0.07, 0.20), 0.03, 2), far=1)
add(tube("steel", [(0, 0.62, 0.15), (0, 0.45, 0.15), (0.05, 0.40, 0.15), (0.05, 0.34, 0.15), (0, 0.31, 0.15), (-0.045, 0.35, 0.15)], 0.014, 5, 0.03), far=0)
# Cable cutter, pitot, whip antenna, handles, wiper.
add(plate("ink", [(1.62, 2.46), (1.80, 2.44), (1.52, 2.78), (1.40, 2.78)], -0.012, 0.012, r=0.004, seg=1), far=0)
add(tube("steel", [(0.14, 1.22, 2.50), (0.14, 1.22, 2.98)], 0.012, 5), far=0)
add(tube("ink", [(0, 2.12, -3.1), (0, 2.62, -3.38)], 0.009, 4), far=0)
add(rbox("ink", (0, 2.20, -2.55), (0.012, 0.09, 0.09), 0.006, 1), far=0)
for z in (0.36, -0.72):
    add(rbox("steel", (0.815, 1.22, z), (0.012, 0.016, 0.07), 0.006, 1), mirror=True, far=0)
add(tube("ink", [(0.10, 1.30, 2.62), (0.12, 1.62, 2.66), (0.20, 1.88, 2.50)], 0.008, 4), mirror=True, far=0)
log("parts", len(M.parts), sum(sum(len(f.vertices) - 2 for f in p["o"].data.polygons) * (2 if p["mirror"] else 1) for p in M.parts), "tris")

if MODE == "tris":
    M.weigh()
    sys.exit()
if MODE == "draft":
    objs = [p["o"] for p in M.parts if p["group"] == "body" and p["first"] == 0]
    objs += [moved(p["o"], flip=True) for p in M.parts if p["mirror"] and p["group"] == "body"]
    objs += [moved(p["o"], (0, RY, RZ)) for p in M.parts if p["group"] == "hub"]
    draft(objs, os.path.join(SCRATCH, "heli-draft.png"), (0, 1.5, -1.2), [(7.5, 1.2, 8.5), (-9, 2.5, -7)], (900, 560), 58, 12, -1.0)
    sys.exit()

M.paint(ao_samples=20)
parts = M.save({
    "body0": ("body", 0, 1), "body1": ("body", 1, 0.40), "glass": ("glass", 0, 1), "hub": ("hub", 0, 1), "blades": ("blades", 0, 1),
})


def at(x, y, z):
    m = np.eye(4)
    m[3, :3] = x, y, z
    return m


if "pic" not in args():
    sys.exit()
ex = [(parts["hub"], [at(0, RY, RZ)])]
M.show([parts["body0"]], os.path.join(SCRATCH, "heli.png"), (0, 1.5, -0.6), [(6.0, 0.8, 7.0), (-6.5, 1.6, -6.5)], (960, 600), 52, 20, -1.0, ex)
log("done")
