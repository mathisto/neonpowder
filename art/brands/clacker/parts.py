"""The binding, right foot, in millimeters: x toward the toe, y toward the little toe, z up from the board."""
import math

import numpy as np

from iso import block, box, cut, disc, join, lathe, loft, panel, poly, tube, Solid

HALF, HEEL = 56.0, -62.0  # half the inside width, and where the heel starts to turn


def rail_map(t=3.4):
    """Along the lateral side from the toe, around the heel, back up the big-toe side. u is path length, 0 at the heel."""
    arc = HALF * math.pi / 2

    def f(u, v, w):
        r = HALF + w * t + 3 * np.clip(v / 80, 0, 1)
        a = np.clip(u / HALF, -math.pi / 2, math.pi / 2)
        over = np.maximum(np.abs(u) - arc, 0)
        flare = 5 * np.clip((over - 60) / 120, 0, 1)
        return HEEL - r * np.cos(a) * 1.08 + over, (r + flare) * np.sin(a), v

    return f, arc


def base(mat=0, metal=1):
    f, arc = rail_map()
    X = lambda x: arc + (x - HEEL)  # path length at a given x on the straight side
    side = [(X(-118), 0), (X(122), 0), (X(126), 20), (X(112), 28), (X(78), 32), (X(40), 24), (X(6), 27), (X(-22), 50), (X(-46), 74), (X(-70), 80), (X(-90), 80)]

    def sd(u, v):
        a = np.abs(u)
        s = poly(a, v, side, 5)
        hoop = box(u, v, 0, 63, 2 * X(-60), 36, 6)
        low = box(u, v, 0, 18, 2 * X(-84), 56, 12)
        s = cut(join(s, hoop), low)
        for x, z, r in ((-34, 44, 4.6), (92, 17, 4.2), (72, 17, 4.2)):
            s = cut(s, disc(a, v, X(x), z, r))
        s = cut(s, box(a, v, X(-70), 64, 20, 8, 4))
        return cut(s, poly(a, v, [(X(-20), 11), (X(48), 11), (X(48), 17), (X(8), 18), (X(-20), 32)], 3))

    rails = panel(sd, (-330, 330), (-2, 90), 330, 60, f, mat)
    outline = [(-84, -56), (120, -61), (130, -40), (130, 40), (120, 61), (-84, 56), (-72, 34), (-70, 0), (-72, -34)]

    def floor(u, v):
        s = poly(u, v, outline, 8)
        s = cut(s, disc(u, v, 14, 0, 47))
        for y in (-34, 0, 34):
            s = cut(s, box(u, v, 96, y, 26, 18, 6))
        return s

    plate = panel(floor, (-90, 136), (-66, 66), 150, 90, lambda u, v, w: (u, v, 5 + 5 * w), mat)
    ring = panel(lambda u, v: cut(disc(u, v, 14, 0, 47), teeth(u - 14, v, 41, 44)), (-40, 68), (-54, 54), 140, 140, lambda u, v, w: (u, v, 3 + 3 * w), mat)
    return rails + plate + ring


def teeth(u, v, r0, r1, n=36):
    a, r = np.arctan2(v, u), np.hypot(u, v)
    tri = np.abs(((a * n / (2 * math.pi)) % 1) * 2 - 1)
    return r - (r0 + (r1 - r0) * tri)


def mount(mat=0):
    """The disc: a toothed plug under a wider flange, slotted for the four screws of a 4 x 4 pattern."""
    def slots(u, v):
        return join(*[box(u, v, sx * 20, sy * 20, 17, 7.4, 3.7) for sx in (-1, 1) for sy in (-1, 1)])

    def dish(u, v):
        return join(*[box(u, v, sx * 20, sy * 20, 27, 16, 8) for sx in (-1, 1) for sy in (-1, 1)])

    top = panel(lambda u, v: cut(disc(u, v, 0, 0, 50), dish(u, v)), (-52, 52), (-52, 52), 130, 130, lambda u, v, w: (u, v, 11 + 2.5 * w), mat)
    floor = panel(lambda u, v: cut(disc(u, v, 0, 0, 49), slots(u, v)), (-52, 52), (-52, 52), 130, 130, lambda u, v, w: (u, v, 7.5 + 1.5 * w), mat)
    plug = panel(lambda u, v: cut(teeth(u, v, 40, 43.5), slots(u, v)), (-52, 52), (-52, 52), 150, 150, lambda u, v, w: (u, v, 3 + 3 * w), mat)
    return top + floor + plug


def screw(mat=0, r=7.6, shank=3.6, long=20, pitch=3.4):
    """M6 pan head, No. 3 cross. The thread is drawn coarse so it reads as one."""
    prof = [(1.5, -long - 1), (shank - 0.4, -long)]
    z = -long
    while z < -4:
        prof += [(shank + 0.7, z + pitch * 0.45), (shank - 0.9, z + pitch * 0.9)]
        z += pitch
    prof += [(shank, -0.4), (r, 0), (r, 2.6)]
    body = lathe(prof, mat, 36)
    cross = lambda u, v: join(box(u, v, 0, 0, 10, 2.9, 0.8), box(u, v, 0, 0, 2.9, 10, 0.8))
    cap = panel(lambda u, v: cut(disc(u, v, 0, 0, r - 0.3), cross(u, v)), (-r, r), (-r, r), 70, 70, lambda u, v, w: (u, v, 3.6 + 1.2 * w - 0.02 * (u * u + v * v) * (w > 0)), mat)
    return body + cap


def nut(mat=0):
    """A T-nut: flange and barrel, lying along y with its barrel toward +y."""
    return lathe([(7.5, 0), (7.5, 2.2), (4.2, 2.2), (4.2, 9), (2.4, 9), (2.4, 5)], mat, 30).turn("x", -90)


def footbed(mat=0, grip=1):
    out = [(-86, -40), (-70, -49), (40, -52), (118, -54), (128, -30), (128, 30), (118, 54), (40, 52), (-70, 49), (-86, 40), (-92, 0)]
    ramp = lambda u: 7 * np.clip((u - 70) / 55, 0, 1) + 4 * np.clip((-40 - u) / 30, 0, 1)
    pad = panel(lambda u, v: poly(u, v, out, 14), (-96, 132), (-58, 58), 130, 66, lambda u, v, w: (u, v, 5 + 5 * w + ramp(u) * (w > 0)), mat)

    def ribs(u, v):
        # The tread is the ratchet's own teeth, laid flat.
        s = poly(u, v, out, 14) + 7
        chev = np.abs(((u + np.abs(v) * 0.55) / 23) % 1 - 0.5) * 23 - 6.2
        keep = np.minimum(box(u, v, -52, 0, 70, 90, 6), box(u, v, 94, 0, 62, 100, 6))
        return np.maximum(np.maximum(s, chev), keep)

    top = panel(ribs, (-96, 132), (-58, 58), 260, 130, lambda u, v, w: (u, v, 11 + 1.6 * w + ramp(u)), grip)
    return pad + top


def highback(mat=0, t=2.6):
    side = [(-88, -6), (-88, 26), (-70, 40), (-55, 76), (-50, 140), (-46, 186), (-26, 204), (20, 208), (42, 196), (52, 150), (57, 78), (70, 40), (88, 26), (88, -6), (60, -8), (36, 2), (-36, 2), (-60, -8)]

    def sd(u, v):
        s = poly(u, v, side, 9)
        for m in (-1, 1):
            s = cut(s, disc(u, v, m * 76, 10, 4.4))
        for i, z in enumerate((66, 100, 134)):
            w = 30 - i * 2
            s = cut(s, poly(u, v, [(-w, z + 15), (0, z - 3), (w, z + 15), (w, z + 30), (0, z + 12), (-w, z + 30)], 3))
        return cut(s, box(u, v, 0, 30, 34, 12, 5))

    def f(u, v, w):
        a = u * math.pi / 180
        h = np.clip(v / 208, 0, 1)
        r = 60 - 4 * h + 7 * np.sin(h * math.pi) * -0.5 + w * t
        return HEEL + 1 - r * np.cos(a) * 1.08 + 34 * h, r * np.sin(a), 62 + v

    return panel(sd, (-94, 94), (-14, 212), 150, 170, f, mat)


def lean(mat=0):
    """The forward-lean block that rides on the back of the highback."""
    b = panel(lambda u, v: poly(u, v, [(-17, -20), (17, -20), (17, 8), (9, 20), (-9, 20), (-17, 8)], 4), (-20, 20), (-24, 24), 50, 60, lambda u, v, w: (7 * w, u, v), mat)
    lever = panel(lambda u, v: box(u, v, 0, 2, 18, 26, 4), (-14, 14), (-16, 20), 36, 44, lambda u, v, w: (11 + 3 * w, u, v), mat)
    return b + lever


def arch(x0, zc, half, high, tilt):
    """Over the boot: u is the angle from the big-toe side (-90) to the little-toe side (+90), v runs along the foot."""
    def f(u, v, w, t=3.0):
        a = u * math.pi / 180
        up = np.cos(a)
        r = 1 + w * t / half
        z = zc + high * np.maximum(up, 0) ** 0.8 * r - np.maximum(np.abs(u) - 90, 0) * half * math.pi / 180
        y = half * np.sin(np.clip(a, -math.pi / 2, math.pi / 2)) * r
        return x0 + tilt * (z - zc) + v * 0.93, y, z - v * tilt * 0.45
    return f


def strap(f, wide, narrow, mat=0, shell=1, to=34):
    pts = [(-112, -narrow), (-78, -narrow), (-48, -wide), (4, -wide), (to, -narrow), (to, narrow), (4, wide), (-48, wide), (-78, narrow), (-112, narrow)]
    pad = panel(lambda u, v: poly(u, v, pts, 8), (-116, to + 4), (-wide - 2, wide + 2), 120, 60, lambda u, v, w: f(u, v, w, 4.5), mat)
    small = [(-120, -narrow + 3), (-80, -narrow + 3), (-50, -wide + 8), (2, -wide + 8), (to + 4, -narrow + 3), (to + 4, narrow - 3), (2, wide - 8), (-50, wide - 8), (-80, narrow - 3), (-120, narrow - 3)]

    def top(u, v):
        s = poly(u, v, small, 5)
        for m in (-1, 1):
            s = cut(s, poly(u, v, [(-46, m * 6), (0, m * 6), (-6, m * (wide - 14)), (-42, m * (wide - 14))], 3))
        for k in (-94, -104, -114):
            s = cut(s, disc(u * 1.0, v, k, 0, 2.8))
        return s

    skin = panel(top, (-124, to + 8), (-wide, wide), 200, 80, lambda u, v, w: tuple(f(u, v, 1.9 + 0.5 * w, 4.5)), shell)
    return pad + skin


def ladder(f, wide=11, a0=0, a1=112, pitch=5.2, mat=0):
    """The toothed tongue: a steep face toward the anchor, a slope the pawl can climb."""
    def g(u, v, w):
        saw = ((u - a0) / pitch) % 1.0
        on = (u < 84)
        return f(u, v, np.where(w > 0, 0.45 + 1.5 * saw * on, -0.4), 3.0)

    shape = [(a0, -wide * 0.5), (a0 + 6, -wide), (a1 - 5, -wide), (a1, -wide * 0.6), (a1, wide * 0.6), (a1 - 5, wide), (a0 + 6, wide), (a0, wide * 0.5)]
    sd = lambda u, v: cut(poly(u, v, shape, 1.5), disc(u, v * 1.0, a1 - 8, 0, 3.4))
    n = int((a1 - a0 + 4) / pitch * 10)
    return panel(sd, (a0 - 2, a0 - 2 + n * pitch / 10), (-wide - 1, wide + 1), n, 26, g, mat)


def buckle(mat=0, arm=1, open_=0.0):
    """Lying flat: the strap runs along x, the ladder comes in from +x. Two cheeks, a lever on a pin, a release tab."""
    cheek = [(-30, 0), (26, 0), (30, 6), (22, 15), (4, 21), (-10, 19), (-30, 8)]
    g = Solid()
    for y in (-15, 15):
        g += panel(lambda u, v: cut(poly(u, v, cheek, 3), disc(u, v, 2, 12, 2.6)), (-34, 34), (-2, 24), 80, 34, lambda u, v, w, y=y: (u, y + 2 * w, v), mat)
    g += block(-29, -14, 0, 25, 14, 2.5, mat)
    lev = [(-6, 9), (6, 7), (14, 12), (10, 21), (-6, 25), (-40, 21), (-54, 26), (-56, 20), (-40, 14)]
    L = panel(lambda u, v: poly(u, v, lev, 2.5), (-58, 18), (4, 30), 90, 34, lambda u, v, w: (u, 12.2 * w, v), arm)
    if open_:
        L = L.turn("y", open_, (2, 0, 12))
    pin = lathe([(2.4, -20), (3.6, -20), (3.6, -18), (2.2, -18), (2.2, 18), (3.6, 18), (3.6, 20), (2.4, 20)], mat, 20).turn("x", 90).move(2, 0, 12)
    return g + L + pin


def seat(solid, f, u, k=1.0):
    """Set a flat-built part onto a strap at angle u: its x follows the strap down, its z stands off it."""
    F = lambda *a: np.array([float(q) for q in f(np.float64(a[0]), np.float64(a[1]), np.float64(a[2]))])
    p = F(u, 0, 1)
    T = F(u + 1, 0, 1) - F(u - 1, 0, 1)
    B = F(u, 1, 1) - F(u, -1, 1)
    T /= np.linalg.norm(T)
    B -= T * (B @ T)
    B /= np.linalg.norm(B)
    N = np.cross(T, B)
    if N @ (F(u, 0, 3) - F(u, 0, 1)) < 0:
        N = -N
    return Solid(solid.t @ np.stack([T, B, N]) * k + p, solid.m)
