"""
The gondola cabin. The roof deck, its slot for the cable, the body's box and
the floor are the game's (CABIN in features/machines/meshes.js). The origin is
on top of the cable.

    blender -b --factory-startup -t 3 -P art/machines/cabin.py -- [draft|tris|full]
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import hard  # noqa: E402
from hard import *  # noqa: F403,E402

MODE = (args() or ["full"])[0]
reset()
M = Model("cabin", 2048, frost=0.55, ground=-99)
add = M.add
MAG, VIO, SILVER = np.array(SLOTS["magenta"][0]), np.array(SLOTS["violet"][0]), (0.50, 0.52, 0.60)
HW, HL, DECK, FLOOR = 1.3, 2.7, -0.12, -2.75
TOP = -0.42

# -------------------------------------------------------------------- shell


def body(P):
    x, y, z = np.abs(P[:, 0]), P[:, 1], np.abs(P[:, 2])
    b = ((y + 1.50) / 1.2) ** 2
    belly = step(-2.05, -2.80, y)
    hx, hz = 1.245 - 0.085 * b - 0.27 * belly, 2.42 - 0.10 * b - 0.40 * belly
    r = 0.44
    ex, ez = np.maximum(x - hx + r, 0), np.maximum(z - hz + r, 0)
    side = np.hypot(ex, ez) + np.minimum(np.maximum(x - hx, z - hz) + r, 0) - r
    d = smax(side, y - TOP, 0.16)
    return smax(d, FLOOR - y, 0.20)


def band(y, lo, hi):
    return np.maximum(y - hi, lo - y)


def panes(P):
    x, y, z = np.abs(P[:, 0]), P[:, 1], np.abs(P[:, 2])
    wrap = smax(smax(band(y, -1.58, -0.74), 0.90 - z, 0.09), 0.050 - x, 0.09)
    wrap = np.where(z > 0.7, wrap, 9)
    door = smax(np.maximum(z - 0.70, 0.045 - z), band(y, -2.16, -0.74), 0.09)
    return np.minimum(wrap, np.where(x > 0.8, door, 9))


def shell_(P):
    d = body(P)
    return scut(np.maximum(d, -d - 0.05), panes(P), 0.014)


def wave(z):
    return -1.80 + 0.13 * np.sin(z * 1.15)


def paint(c):
    P = c.P
    y, z = P[:, 1], P[:, 2]
    u = np.where(P[:, 0] > 0, z, -z)
    along = np.where(np.abs(c.N[:, 0]) > np.abs(c.N[:, 2]), u, P[:, 0] * np.where(z > 0, -1, 1))
    c.col[:] = VIO
    w = wave(along)
    c.col[:] = ink(c.col, np.maximum(y - w, -2.52 - y), MAG)
    c.col[:] = ink(c.col, np.abs(y - w - 0.035) - 0.009, SILVER)
    c.col[:] = ink(c.col, np.abs(y + 2.54) - 0.008, SILVER)
    c.col[:] = ink(c.col, np.where(body(P) > -0.02, panes(P) - 0.034, 1), (0.020, 0.020, 0.026))
    inside = inner(P, c.N)
    c.col[inside] = SLOTS["trim"][0]
    side = np.abs(c.N[:, 0]) > 0.6
    # Over the doors, clear of the racks.
    c.col[:] = ink(c.col, np.where(side & ~inside, text(u, y + 0.60, "21", 0.17, 0.17), 1), (0.72, 0.74, 0.80))
    end = np.abs(c.N[:, 2]) > 0.6
    c.col[:] = ink(c.col, np.where(end & ~inside, text(P[:, 0] * np.where(z > 0, -1, 1), y + 2.12, "21", 0.30, 0.17), 1), (0.72, 0.74, 0.80))


def detail(P, N):
    y, z = P[:, 1], np.abs(P[:, 2])
    s = np.abs(N[:, 0]) > 0.5
    door = smax(z - 0.80, band(y, -2.52, -0.62), 0.06)
    h = np.where(s, groove(door, 0.010, 0.010) + groove(np.where(door < 0, np.abs(P[:, 2]), 1), 0.008, 0.009), 0)
    h = h + groove(panes(P) - 0.034, 0.006, 0.005) + groove(y + 2.60, 0.006, 0.006)
    e = np.abs(N[:, 2]) > 0.5
    v = rrect2(P[:, 0], y, 0, -2.42, 0.36, 0.055, 0.02)
    h = h + np.where(e, louvers(y, v, 0.028, 0.008), 0)
    b = [(q * 1.2, yy, zz) for q in (-1, 1) for zz in (-2.02, -1.5, -1.0, 1.0, 1.5, 2.02) for yy in (-2.56,)]
    return h + np.where(s, bolts(P * [0, 1, 1] + [1.2, 0, 0] * np.sign(P[:, :1]), b, 0.013, 0.006), 0)


src = "".join(inspect.getsource(f) for f in (body, band, panes, shell_))
sh = soft("violet", shell_, (-1.32, -2.85, -2.5), (1.32, -0.34, 2.5), 0.0150, 4200, "c1" + src)


def inner(c, n):
    """The shell's inside: deep in the body, and facing deeper."""
    return (body(c) < -0.030) & (body(c + n * 0.03) < body(c))


reslot(sh, "trim", inner)
add(sh, atlas=True, detail=detail, paint=paint, far=2, plain=inner)
gl = soft("glass", lambda P: body(P) + 0.022, (-1.32, -2.3, -2.5), (1.32, -0.6, 2.5), 0.022, 700, "cg1" + src, keep=lambda P: panes(P) < 0.022)
add(gl, group="glass", occludes=False, far=1)
add(copy(gl, "glassfar"), first=2, far=2, occludes=False)
# Rubber where the door leaves meet, a rail to hold, the step.
add(rbox("rubber", (1.232, -1.55, 0), (0.012, 0.86, 0.018), 0.006, 1), mirror=True, far=0)
for z in (-0.12, 0.12):
    add(tube("steel", [(1.225, -1.86, z), (1.285, -1.84, z), (1.285, -1.42, z), (1.235, -1.40, z)], 0.012, 6, 0.03), mirror=True, far=0)
add(rbox("ink", (1.13, -2.60, 0), (0.10, 0.030, 0.74), 0.012, 1), mirror=True, far=1)
add(rbox("ink", (0, -0.455, 1.0), (0.70, 0.05, 0.24), 0.03, 2), far=0)
add(rbox("ink", (0, -0.455, -1.0), (0.70, 0.05, 0.24), 0.03, 2), far=0)
# A lit line round the waist, in its own channel.
for z0, z1 in ((0.90, 1.93), (-1.93, -0.90)):
    zz = np.linspace(z0, z1, 5)
    q = drop(body, lambda t: np.column_stack([t, np.full(5, -1.68), zz]), np.full(5, 0.6), np.full(5, 1.6), -0.004)
    add(sweep("pink", q, rrect(0.012, 0.013, 0.006, 1)), mirror=True, far=1, keep=3)
# Bumpers.
for s in (-1, 1):
    add(rbox("rubber", (0, -2.56, s * 2.13), (0.62, 0.055, 0.06), 0.03, 2), far=1)
    add(rbox("beacon", (0.52, -2.36, s * 2.26), (0.07, 0.032, 0.02), 0.012, 1), mirror=True, far=1)

# --------------------------------------------------------------------- roof


def deck_detail(P, N):
    d = rrect2(np.abs(P[:, 0]), P[:, 2], 0.70, 0, 0.52, 2.60, 0.05)
    top = N[:, 1] > 0.6
    rib = np.abs(np.mod(P[:, 2] / 0.54 + 0.5, 1) - 0.5) * 0.54
    h = np.where(d < 0, np.maximum(tread(P[:, 0], P[:, 2], 0.075, 0.004), 0.012 * step(0.020, 0.012, rib)), 0) + groove(d, 0.006, 0.005)
    return np.where(top, h, 0)


def deck_paint(c):
    x, z = np.abs(c.P[:, 0]), c.P[:, 2]
    top = c.N[:, 1] > 0.6
    # Arrows both ways out from the middle: it is ridden from either end.
    v = np.mod((np.abs(z) - np.abs(x - 0.68) * 0.75) / 0.9 + 0.1, 1)
    lane = np.maximum(np.abs(x - 0.68) - 0.36, np.maximum(0.25 - v, v - 0.55) * 0.9)
    worn = 0.3 + 0.7 * step(0.34, 0.50, fbm(c.P * [14, 14, 4], 60, 3))[:, None]
    k = c.col.copy()
    c.col[:] = ink(c.col, np.where(top, lane, 1), (0.42, 0.012, 0.21))
    c.col[:] = k + (c.col - k) * worn


pts = [(0.095, -HL + 0.03), (HW - 0.10, -HL + 0.03), (HW - 0.03, -HL + 0.10), (HW - 0.03, HL - 0.10), (HW - 0.10, HL - 0.03), (0.095, HL - 0.03)]
add(plate("grip", pts, DECK - 0.055, DECK, axis="y", r=0.010, seg=1), atlas=True, mirror=True, detail=deck_detail, paint=deck_paint, far=2, dense=0.8, frost=0.9, plain=lambda c, n: n[:, 1] < 0.3)
rim = [(0.12, DECK - 0.020, HL - 0.01), (HW - 0.09, DECK - 0.020, HL - 0.01), (HW - 0.01, DECK - 0.020, HL - 0.09), (HW - 0.01, DECK - 0.020, -HL + 0.09), (HW - 0.09, DECK - 0.020, -HL + 0.01), (0.12, DECK - 0.020, -HL + 0.01)]
add(sweep("ink", rim, rrect(0.034, 0.034, 0.010, 1)), mirror=True, far=1, keep=1.5)
glow = [np.array(p) + [0.026 if 0 < i < 5 else 0, 0.012, 0.026 * (1 if i < 2 else -1 if i > 3 else 0)] for i, p in enumerate(rim)]
add(sweep("cyan", glow, rrect(0.016, 0.014, 0.010, 2)), mirror=True, far=2, keep=3)
# Under it: beams, ribs, dampers down to the cabin, and the grips holding the cable from below.
add(rbox("violet", (0.42, -0.215, 0), (0.045, 0.045, 2.55), 0.010, 1), mirror=True, far=1)
add(rbox("violet", (1.02, -0.200, 0), (0.030, 0.030, 2.45), 0.008, 1), mirror=True, far=1)
for z in (-2.3, -1.3, -0.45, 0.45, 1.3, 2.3):
    add(rbox("steel", (0.62, -0.205, z), (0.60, 0.022, 0.030), 0.005, 1), mirror=True, far=0)
for z in (-1.75, 1.75):
    add(lathe("rubber", [(0.055, -0.46), (0.075, -0.42), (0.055, -0.39), (0.075, -0.355), (0.055, -0.325), (0.075, -0.29), (0.055, -0.25)], (0.42, 0, z), "y", 12), mirror=True, far=1)
    add(rbox("steel", (0.42, -0.45, z), (0.12, 0.018, 0.12), 0.006, 1), mirror=True, far=0)
for z in (-1.05, 1.05):
    add(rbox("ink", (0, -0.265, z), (0.30, 0.075, 0.30), 0.03, 2), far=1)
    add(rbox("steel", (0.087, -0.135, z), (0.010, 0.085, 0.20), 0.004, 1), mirror=True, far=1)
    add(lathe("magenta", [(0.05, -0.20), (0.062, -0.17), (0.05, -0.12), (0.062, -0.07), (0.05, -0.02), (0.062, 0.03), (0.05, 0.08), (0.062, 0.13), (0.05, 0.18)], (0.215, -0.26, z), "z", 9), mirror=True, far=0)
    for dz in (-0.40, 0.40):
        add(lathe("rubber", [(0.075, -0.025), (0.085, -0.015), (0.085, 0.015), (0.075, 0.025), (0, 0.025)], (0.20, -0.275, z + dz), "x", 14), mirror=True, far=0)
        add(tube("steel", [(0, -0.275, z + dz), (0.25, -0.275, z + dz)], 0.02, 6), mirror=True, far=0)

# --------------------------------------------------------- racks on the doors


def ski(x, y, z, col, lean):
    t = np.linspace(-0.84, 0.86, 9)
    curl = 0.075 * np.clip((t - 0.60) / 0.26, 0, 1) ** 2 + 0.02 * np.clip((-0.72 - t) / 0.12, 0, 1)
    w = 0.046 + 0.018 * (t / 0.85) ** 2
    w[-1] = 0.022
    return add(_strip(col, x + curl, y + t, z + t * lean, w), far=1, keep=1.4)


def _strip(col, X, Y, Z, w, th=0.012):
    """A thin board standing on end: a row of corners at each station."""
    v, f = [], []
    for x, y, z, h in zip(X, Y, Z, w):
        v += [(x, y, z - h), (x + th, y, z - h), (x + th, y, z + h), (x, y, z + h)]
    for i in range(len(X) - 1):
        a, b = i * 4, i * 4 + 4
        f += [[a + k, a + (k + 1) % 4, b + (k + 1) % 4, b + k] for k in range(4)]
    f += [[3, 2, 1, 0], [len(v) - 4 + k for k in range(4)]]
    o = mesh(f"ski{len(M.parts)}", v, f)
    _recalc(o)
    return slot(hard._finish(o, 40), col)


def _recalc(o):
    active(o)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")


for s in (-1, 1):
    for z in (-1.33, 1.33):
        for y in (-1.72, -2.36):
            add(tube("ink", [(s * 1.20, y, z - 0.34), (s * 1.33, y, z - 0.34), (s * 1.33, y, z + 0.34), (s * 1.20, y, z + 0.34)], 0.015, 6, 0.04, seg=2), far=1)
            for k in range(4):
                add(tube("ink", [(s * 1.20, y, z - 0.20 + k * 0.135), (s * 1.33, y, z - 0.20 + k * 0.135)], 0.011, 5), far=0)
        add(rbox("ink", (s * 1.27, -2.44, z), (0.075, 0.014, 0.34), 0.006, 1), far=1)
ski(1.255, -1.57, 1.17, "white", 0.02); ski(1.285, -1.57, 1.20, "white", 0.03)
ski(1.255, -1.60, 1.43, "gear", -0.02); ski(1.285, -1.60, 1.46, "gear", -0.01)
ski(-1.275, -1.58, 1.20, "padcyan", 0.02); ski(-1.305, -1.58, 1.23, "padcyan", 0.03)
ski(-1.275, -1.62, -1.24, "white", 0.015); ski(-1.305, -1.62, -1.27, "white", 0.02)
# One snowboard.
t = np.linspace(-0.76, 0.76, 11)
w = 0.128 + 0.022 * (t / 0.6) ** 2
w[[0, -1]] = 0.05; w[[1, -2]] = 0.125
add(_strip("padcyan", 1.265 + 0.06 * np.clip((np.abs(t) - 0.56) / 0.2, 0, 1) ** 2, -1.64 + t, -1.30 + t * 0.03, w, 0.014), far=1, keep=1.4)
for y in (-1.40, -1.88):
    add(rbox("ink", (1.305, y, -1.31), (0.035, 0.055, 0.10), 0.02, 2), far=0)

# ------------------------------------------------------------------- inside

add(plate("trim", [(-0.95, -1.75), (-0.75, -1.98), (0.75, -1.98), (0.95, -1.75), (0.95, 1.75), (0.75, 1.98), (-0.75, 1.98), (-0.95, 1.75)], -2.665, -2.63, axis="y", r=0.008, seg=1), far=1)
for s in (-1, 1):
    add(rbox("seat", (0, -2.22, s * 1.86), (0.80, 0.050, 0.21), 0.035, 2), far=1)
    add(rbox("trim", (0, -2.44, s * 1.90), (0.72, 0.18, 0.12), 0.02, 1), far=1)
    add(rbox("seat", (0, -1.88, s * 2.17), (0.80, 0.24, 0.035), 0.03, 2, turn(ax=-0.10 * s)), far=1)
    add(tube("steel", [(0, -2.64, s * 0.95), (0, -0.50, s * 0.95)], 0.019, 7), far=0)
add(rbox("lamp", (0.45, -0.490, 0), (0.030, 0.008, 1.55), 0.004, 1), mirror=True, far=1)
add(tube("steel", [(0.80, -0.66, -1.5), (0.80, -0.66, 1.5)], 0.013, 5), mirror=True, far=0)


def person(P):
    """Standing, hands low, 1.68 m to the top of the helmet; feet at 0."""
    x = np.abs(P[:, 0])
    m = np.column_stack([x, P[:, 1:]])
    d = capsule(m, (0.10, 0.10, 0.0), (0.10, 0.80, 0.0), 0.075, 0.095)
    d = smin(d, capsule(m, (0.10, 0.045, -0.04), (0.11, 0.045, 0.12), 0.055), 0.03)
    d = smin(d, capsule(P, (0, 0.86, -0.01), (0, 1.24, -0.01), 0.150, 0.165), 0.06)
    d = smin(d, capsule(m, (0.19, 1.27, -0.01), (0.27, 0.98, 0.03), 0.070, 0.058), 0.05)
    d = smin(d, capsule(m, (0.27, 0.98, 0.03), (0.19, 0.80, 0.17), 0.055, 0.045), 0.03)
    d = smin(d, capsule(P, (0, 1.34, 0.0), (0, 1.42, 0.02), 0.07), 0.05)
    return smin(d, ellipsoid(P, (0, 1.54, 0.02), (0.115, 0.135, 0.135)), 0.015)


who = soft("jacket", person, (-0.42, -0.05, -0.25), (0.42, 1.75, 0.3), 0.014, 760, "w1" + inspect.getsource(person))


def rider(group, x, z, yaw, jacket, pants="seat", helmet="helmet"):
    o = copy(who, f"who{len(M.parts)}")
    EDGES[o.name] = np.zeros((0, 3), np.float32)
    reslot(o, jacket, lambda c, n: (c[:, 1] > 0.74) & (c[:, 1] < 1.40))
    reslot(o, pants, lambda c, n: (c[:, 1] <= 0.74))
    reslot(o, helmet, lambda c, n: c[:, 1] >= 1.40)
    reslot(o, "visor", lambda c, n: (c[:, 1] > 1.485) & (c[:, 1] < 1.60) & (c[:, 2] > 0.06))
    p = moved(o, (x, -2.63, z), turn(ay=yaw))
    bpy.data.objects.remove(o)
    add(p, group=group, far=1)


rider("ridersA", 0.72, -0.35, 1.4, "jacket")
rider("ridersA", -0.70, 0.50, -1.7, "jackorange")
rider("ridersA", 0.55, 1.25, 0.5, "jacklime", helmet="jackwhite")
rider("ridersB", -0.72, -0.45, -1.3, "jackpink")
rider("ridersB", 0.66, 0.42, 1.8, "jackwhite", helmet="jacket")
log("parts", len(M.parts), sum(sum(len(f.vertices) - 2 for f in p["o"].data.polygons) * (2 if p["mirror"] else 1) for p in M.parts), "tris")

if MODE == "tris":
    M.weigh()
    sys.exit()
if MODE == "draft":
    ok = ("body", "ridersA")
    objs = [p["o"] for p in M.parts if p["group"] in ok and p["first"] == 0]
    objs += [moved(p["o"], flip=True) for p in M.parts if p["mirror"] and p["group"] in ok]
    draft(objs, os.path.join(SCRATCH, "cabin-draft.png"), (0, -1.45, 0), [(5.0, 0.6, 5.6), (-5.5, 2.6, 5)], (900, 560), 58, 12, -3.4)
    sys.exit()

M.paint(ao_samples=20)
M.save({
    "body0": ("body", 0, 1), "body1": ("body", 1, 0.28), "body2": ("body", 2, 0.065), "glass": ("glass", 0, 1),
    "ridersA0": ("ridersA", 0, 1), "ridersA1": ("ridersA", 1, 0.2), "ridersB0": ("ridersB", 0, 1), "ridersB1": ("ridersB", 1, 0.2),
})
log("done")
