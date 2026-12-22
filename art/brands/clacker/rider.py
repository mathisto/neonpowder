"""The rider, as a parts drawing: a shop mannequin in millimeters, riding toward +x, chest toward +y."""
import math

import numpy as np

from iso import Solid, box, cut, disc, join, lathe, loft, panel, poly, tube
import parts as P


def rings(rows, n=40, sq=2.4):
    """Rows of (z, cx, cy, rx, ry): a stack of rounded ovals."""
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    c, s = np.sign(c) * np.abs(c) ** (2 / sq), np.sign(s) * np.abs(s) ** (2 / sq)
    return [np.stack([cx + rx * c, cy + ry * s, np.full(n, z)], -1) for z, cx, cy, rx, ry in rows]


def smooth(rows, n=18):
    r = np.array(rows, float)
    t = np.linspace(0, len(r) - 1, n)
    i = np.clip(t.astype(int), 0, len(r) - 2)
    f = (t - i)[:, None]
    p0, p1, p2, p3 = r[np.maximum(i - 1, 0)], r[i], r[i + 1], r[np.minimum(i + 2, len(r) - 1)]
    return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3)


def boot(skin=0, sole=1, metal=2):
    """Toe toward +x. Shuts with two ladder straps, as it would."""
    out = [(-118, -34), (-100, -46), (-20, -44), (60, -54), (120, -52), (162, -30), (168, 0), (160, 30), (120, 54), (60, 56), (-20, 46), (-100, 46), (-118, 34)]
    tread = lambda u, v: cut(poly(u, v, out, 16), *[box(u, v, x, 0, 9, 200) for x in (-70, -44, 44, 72, 100, 128)])
    s = panel(tread, (-124, 172), (-60, 60), 160, 60, lambda u, v, w: (u, v, 5 + 5 * w), sole)
    s += panel(lambda u, v: poly(u, v, out, 16), (-124, 172), (-60, 60), 110, 60, lambda u, v, w: (u, v, 19 + 9 * w), sole)
    up = [(27, 24, 0, 136, 49), (55, 24, 0, 134, 50), (82, 10, 0, 118, 48), (106, -14, 0, 92, 46), (135, -32, 0, 73, 46), (190, -36, 0, 66, 48), (250, -34, 0, 69, 52), (300, -30, 0, 74, 56)]
    R = smooth(up, 34)
    s += loft(rings(R), skin)
    s += loft(rings([(300, -30, 0, 78, 60), (312, -29, 0, 79, 61), (312, -29, 0, 64, 46), (296, -29, 0, 62, 44)]), sole)
    at = lambda z: np.array([np.interp(z, R[:, 0], R[:, i]) for i in range(5)])
    for z0, z1 in ((206, 238), (150, 178)):
        b = [at(z) + np.array([0, 0, 0, 6, 6]) for z in (z0, z1)]
        s += loft(rings([at(z0), *b, at(z1)]), sole)
        q = at((z0 + z1) / 2)
        s += P.buckle(metal, metal).scale((1.25, 1.1, 1.1)).turn("x", -90).move(q[1] + 26, q[4] + 4, (z0 + z1) / 2)
    return s


def binding(steel=0, black=1, bright=2):
    f, g = P.arch(-34, 44, 60, 74, 0.5), P.arch(82, 17, 63, 50, 0.0)
    s = P.base(steel) + P.mount(black).move(14) + P.footbed(black, bright).move(14, 0, 3) + P.highback(steel) + P.lean(black).move(-118, 0, 170)
    s += P.strap(f, 34, 13, black, bright) + P.seat(P.buckle(steel, bright), f, 46, 0.95) + P.ladder(f, mat=bright)
    return s + P.strap(g, 24, 12, black, bright) + P.seat(P.buckle(steel, bright), g, 44, 0.8) + P.ladder(g, 9, mat=bright)


def board(top=0, mark=1, long=1540):
    L = long / 2
    def sd(u, v):
        waist = 126 + 26 * (np.clip(np.abs(u) / (L - 170), 0, 1)) ** 2
        body = np.maximum(np.abs(v) - waist, np.abs(u) - (L - 170))
        tip = np.hypot((np.abs(u) - (L - 170)) / 170, v / 152) - 1
        return np.where(np.abs(u) > L - 170, tip * 150, body)
    rise = lambda u: 70 * np.clip((np.abs(u) - (L - 210)) / 210, 0, 1) ** 2
    s = panel(sd, (-L - 4, L + 4), (-156, 156), 260, 56, lambda u, v, w: (u, v, 5 + 5 * w + rise(u)), top)
    holes = lambda u, v: join(*[disc(u, v, sx * 260 + dx * 40 + ex * 20, ey * 20, 7) for sx in (-1, 1) for dx in (-1, 0, 1) for ex in (-1, 1) for ey in (-1, 1)])
    s += panel(holes, (-370, 370), (-40, 40), 420, 60, lambda u, v, w: (u, v, 10.6 + 0.6 * w), mark)
    # Ladder teeth down both ends.
    for sg in (-1, 1):
        pts = [(400, 118)]
        for i in range(5):
            pts += [(400 + i * 56, 0 - i * 8), (456 + i * 56, 74 - i * 8)]
        pts += [(680, -20), (690, 60), (640, 118)]
        s += panel(lambda u, v: poly(sg * u, v, pts), (400, 700) if sg > 0 else (-700, -400), (-60, 130), 240, 130, lambda u, v, w: (u, v, 11.5 + 1.2 * w + rise(u)), mark)
    return s


HIP, KNEE, ANK, SH = (100, -70, 850), (292, 150, 540), (262, -10, 250), (205, 40, 1335)


def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def shin(sx, mat=0, trim=1):
    k, a = (sx * KNEE[0], KNEE[1], KNEE[2]), (sx * ANK[0], ANK[1], ANK[2])
    pts = [lerp(k, a, t) for t in (0.10, 0.3, 0.6, 0.9, 1.05)]
    s = tube(pts, [70, 84, 88, 100, 104], mat)
    return s + tube([lerp(k, a, 0.99), lerp(k, a, 1.10)], [108, 109], trim)


def knee(sx, mat=0, pin=1):
    """A hinge: fork above, tongue below, one pin."""
    fork = [(-26, 78), (26, 78), (30, 0), (18, -28), (-18, -28), (-30, 0)]
    tong = [(-20, -96), (20, -96), (28, 0), (16, 26), (-16, 26), (-28, 0)]
    f = lambda y: (lambda u, v, w: (y + 8 * w, u, v))
    s = Solid()
    for y in (-26, 26):
        s += panel(lambda u, v: poly(u, v, fork, 10), (-36, 36), (-34, 84), 40, 60, f(y), mat)
    s += panel(lambda u, v: poly(u, v, [(-34, 78), (34, 78), (34, 100), (-34, 100)], 6), (-40, 40), (70, 106), 40, 30, lambda u, v, w: (38 * w, u, v), mat)
    t = panel(lambda u, v: poly(u, v, tong, 10), (-36, 36), (-100, 34), 40, 60, lambda u, v, w: (12 * w, u, v), pin)
    t += panel(lambda u, v: poly(u, v, [(-34, -118), (34, -118), (34, -94), (-34, -94)], 6), (-40, 40), (-122, -90), 40, 30, lambda u, v, w: (38 * w, u, v), pin)
    s += t.turn("x", 28)
    s += lathe([(16, -54), (26, -54), (26, -42), (13, -42), (13, 42), (26, 42), (26, 54), (16, 54)], pin, 26).turn("y", 90)
    return s.scale((1.45, 1.45, 1.25)).turn("z", -38).move(sx * KNEE[0], KNEE[1], KNEE[2])


def pants(mat=0, trim=1):
    s = loft(rings(smooth([(760, 0, -60, 150, 118), (830, 0, -72, 186, 132), (900, 0, -66, 180, 124), (985, 0, -48, 160, 108)], 14)), mat)
    s += loft(rings([(975, 0, -50, 168, 114), (1015, 0, -46, 166, 112), (1015, 0, -46, 140, 92), (990, 0, -46, 138, 90)]), trim)
    for sx in (-1, 1):
        h, k = (sx * HIP[0], HIP[1], HIP[2]), (sx * KNEE[0], KNEE[1], KNEE[2])
        s += tube([lerp(h, k, t) for t in (0, 0.25, 0.55, 0.86)], [112, 112, 98, 84], mat)
    return s


def arm(sx, elbow, wrist, mat=0, trim=1):
    a = (sx * SH[0], SH[1], SH[2])
    pts = smooth([a, lerp(a, elbow, 0.5), elbow, lerp(elbow, wrist, 0.5), wrist], 16)
    r = np.interp(np.linspace(0, 1, 16), [0, 0.12, 0.5, 1], [84, 92, 76, 62])
    return tube(pts, list(r), mat) + tube([lerp(elbow, wrist, 0.97), lerp(elbow, wrist, 1.09)], [67, 67], trim)


FRONT = ((465, 130, 1190), (640, 80, 1232))
BACK = ((-450, 40, 1215), (-452, 130, 1470))


def jacket(mat=0, trim=1):
    body = smooth([(900, 0, -50, 186, 134), (960, 0, -46, 190, 136), (1090, 4, -14, 182, 128), (1220, 8, 26, 206, 132), (1330, 12, 48, 208, 120), (1400, 14, 58, 150, 102), (1440, 16, 64, 96, 84)], 26)
    s = loft(rings(body), mat)
    s += loft(rings([(1425, 16, 62, 104, 92), (1520, 22, 76, 98, 90), (1520, 22, 76, 78, 70), (1470, 20, 70, 76, 68)]), trim)
    s += loft(rings([(888, 0, -50, 193, 141), (930, 0, -48, 194, 142)]), trim)
    # The zip is a ladder strap.
    def front(u, v, w):
        rx, ry, cy = (np.interp(v, body[:, 0], body[:, i]) for i in (3, 4, 2))
        a = np.pi / 2 - u / 190
        c, q = np.cos(a), np.sin(a)
        return rx * np.sign(c) * np.abs(c) ** (2 / 2.4) + 6 + 5 * w * c, cy + (ry + 5 + 5 * w) * np.abs(q) ** (2 / 2.4), v
    s += panel(lambda u, v: box(u, v, 0, 1172, 44, 446, 4), (-30, 30), (920, 1400), 24, 140, front, trim)
    return s + arm(1, *FRONT, mat, trim) + arm(-1, *BACK, mat, trim)


def mitt(sx, mat=0, trim=1):
    e, w = FRONT if sx > 0 else BACK
    d = np.array(w, float) - np.array(e, float)
    d /= np.linalg.norm(d)
    p = np.array(w, float)
    pt = lambda t, up=0: tuple(p + d * t + np.array([0, 0, up]))
    s = tube([pt(0), pt(46)], [66, 62], trim)
    s += tube([pt(44), pt(80), pt(140), pt(190), pt(212)], [(46, 56), (52, 66), (50, 66), (36, 50), (12, 20)], mat)
    return s + tube([pt(70, 30), pt(104, 66), pt(140, 88), pt(156, 94)], [30, 27, 22, 8], mat)


HEAD = (30, 95, 1650)


def head(mat=0):
    x, y, z = HEAD
    r = smooth([(z - 190, x, y - 20, 62, 58), (z - 135, x, y - 14, 64, 60), (z - 118, x + 16, y, 76, 66), (z - 60, x + 8, y, 100, 80), (z, x, y, 108, 86), (z + 60, x - 4, y, 96, 80), (z + 100, x - 6, y, 56, 48), (z + 112, x - 6, y, 16, 14)], 30)
    nose = tube([(x + 100, y, z - 6), (x + 122, y, z - 38), (x + 96, y, z - 50)], [10, 20, 14], mat, 16)
    return loft(rings(r, 44, 2.1), mat) + nose


def goggles(frame=0, lens=1):
    x, y, z = HEAD
    def f(u, v, w, o=0):
        a = u * math.pi / 180
        return x + (112 + o + 9 * w) * np.cos(a) * 1.02, y + (92 + o + 9 * w) * np.sin(a), z + 4 + v
    s = panel(lambda u, v: cut(box(u, v, 0, 0, 150, 92, 30), poly(u, v, [(-14, -50), (14, -50), (0, -24)], 3)), (-80, 80), (-52, 52), 90, 60, f, frame)
    s += panel(lambda u, v: cut(box(u, v, 0, 0, 122, 66, 22), poly(u, v, [(-16, -50), (16, -50), (0, -12)], 3)), (-80, 80), (-52, 52), 90, 60, lambda u, v, w: f(u, v, w * 0.3, 12), lens)
    return s + panel(lambda u, v: box(u, v, 180, 0, 214, 40, 2), (70, 290), (-24, 24), 100, 20, lambda u, v, w: f(u, v, w * 0.4, -6), lens)


def hat(mat=0, trim=1):
    x, y, z = HEAD
    n = 60
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    def ring(rx, ry, zz, rib=0):
        k = 1 + rib * np.sign(np.sin(a * 15))
        return np.stack([x - 4 + rx * k * np.cos(a), y + ry * k * np.sin(a), np.full(n, zz)], -1)
    s = loft([ring(118, 98, z + 34), ring(121, 101, z + 40), ring(121, 101, z + 86), ring(114, 95, z + 92)], trim)
    s += loft([ring(113 * math.cos(q) ** 0.8, 94 * math.cos(q) ** 0.8, z + 90 + 104 * math.sin(q)) for q in np.linspace(0, 1.5, 16)], mat)
    pom = [(max(2, 40 * math.sin(t)), -40 * math.cos(t)) for t in np.linspace(0.05, math.pi - 0.05, 16)]
    return s + lathe(pom, trim, 30).move(x - 4, y, z + 224)
