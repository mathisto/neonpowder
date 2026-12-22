"""Draws everything Wrongfoot owns. python art/brands/wrongfoot/build.py [piece ...]"""
import math
import os
import random
import sys

from cut import *  # noqa: F403
from dennis import *  # noqa: F403

HERE = os.path.dirname(os.path.abspath(__file__))
ART = {}


def art(f):
    ART[f.__name__.replace("_", "-")] = f
    return f


@art
def wordmark():
    a, w = cutword("WRONGF@@T", 0, 0, 248, 16, 12, W, K, 42, jolt=0.7)
    return svg(1872, 312, at(a, (1872 - w) / 2, 32))


def patch(k=1.0):
    edge = [(20, 40), (96, 10), (210, 16), (296, 46), (302, 150), (290, 262), (220, 300), (104, 304), (22, 276), (8, 160)]
    b = el(P(edge), K, W, 14, "miter")
    for x, y, r in ((36, 54, -2), (162, 42, 2)):
        b += at("".join(el(P([(a * 0.67, c * 0.84) for a, c in p]), O) for p in foot()), x, y, r)
    return b


@art
def badge():
    return svg(312, 312, patch())


@art
def lockup():
    a, w = cutword("WRONG", 0, 0, 124, 14, 8, W, K, 34, jolt=0.7)
    c, v = cutword("FOOT", 0, 0, 124, 14, 21, W, K, 34, jolt=0.7, squeeze=1.4)
    return svg(936, 312, at(patch(), 4, 0, 0, 1) + at(c, 338, 164) + at(a, 338, 24))


@art
def pattern():
    R = random.Random(4)
    g = f'<rect width="624" height="312" fill="{K}"/>'
    n, dx = 6, 104
    for j in range(-1, 3):
        for i in range(-1, n + 1):
            q = random.Random((i % n) * 10 + j % 2)
            up = i % 2 == 0
            x, y = i * dx + 52 + (dx / 2 if j % 2 else 0), j * 168 + (54 if up else 90)
            c = O if (i % n, j % 2) in ((1, 0), (4, 1)) else W
            f = "".join(el(P([(a - 88, b - 130) for a, b in p]), c) for p in foot())
            g += at(f, x, y, (0 if up else 180) + q.uniform(-9, 9), 0.66)
    return svg(624, 312, g)


def plank(pts, w=30, col=W, ln=10):
    """A board seen from the side."""
    n = len(pts)
    return union([tube(pts, [w * 0.7] + [w] * (n - 2) + [w * 0.7])], col, ln)


@art
def billboard_b():
    g = f'<rect width="2048" height="1024" fill="{O}"/>'
    g += el(P([(-20, 926), (300, 904), (760, 922), (1180, 896), (1560, 918), (2068, 892), (2068, 1050), (-20, 1050)]), W, K, 14, "miter")
    # the rail, and what happened to it
    rail = [(-60, 590), (500, 590), (820, 596), (1010, 640), (1220, 742), (1400, 772), (1580, 716), (1760, 606), (1900, 590), (2110, 590)]
    for x in (1890,):
        g += el(P([(x - 22, 600), (x + 22, 596), (x + 26, 936), (x - 26, 940)]), W, K, 24, "miter") + el(P([(x - 22, 600), (x + 22, 596), (x + 26, 936), (x - 26, 940)]), W)
    # far arm and far leg hang behind it
    g += limb([(1090, 640), (1050, 740), (1064, 812)], [62, 50, 42], K, 12) + at(hand(), 1066, 806, -8, 0.95)
    g += limb([(1500, 690), (1640, 720), (1652, 838)], [120, 100, 76], W, 12) + at(boot(11), 1650, 846, 8, 0.95)
    g += union([tube(rail, [40])], W, 13)
    for x, y, r in ((1140, 700, 30), (1660, 670, -36), (1690, 654, -30)):
        g += at(ink([(-8, -16), (0, 0), (-6, 16)], 8, int(x)), x, y, r)
    body, ws = [(1090, 566), (1230, 598), (1400, 652), (1500, 660)], [120, 190, 214, 176]
    g += limb([(1500, 660), (1530, 670)], [172, 160], W, 12)
    g += jersey(body, ws, 6, 12)
    # near leg, near arm
    g += union([tube([(1470, 650), (1540, 676)], [208, 186]), tube([(1490, 680), (1430, 776), (1452, 846)], [138, 108, 80])], W, 12) + ink([(1440, 722), (1470, 752), (1510, 754)], 9, 5) + ink([(1612, 640), (1590, 676), (1600, 716)], 9, 6)
    g += at(boot(11), 1452, 852, 6)
    g += plank([(1210, 868), (1290, 926), (1500, 936), (1720, 946), (1808, 910)], 28, K, 12)
    g += limb([(1150, 600), (1190, 730), (1168, 816)], [76, 58, 46], K, 12) + at(hand(), 1167, 808, 6)
    g += at(head(W, K, w=10), 1000, 586, -12, 1.12)
    g += grit(0, 0, 2048, 1024, 260, K, 3, 5)
    a, w = cutword("SORRY ABOUT", 0, 0, 212, 34, 3, K)
    d, u = cutword("YOUR", 0, 0, 212, 34, 6, K)
    f, u = cutword("RAIL.", 0, 0, 212, 34, 16, K)
    g += at(a, 70, 34) + at(d, 70, 286) + at(f, 1290, 256, 5)
    m, w = cutword("WRONGF@@T", 0, 0, 132, 15, 12, W, K, 42, jolt=0.8)
    g += at(m, 64, 706)
    return svg(2048, 1024, g)


def half_of_dennis(hat, band, **kw):
    """From the belt up, leaning left and sure about it. The belt is at 0, 0."""
    spine, ws = [(0, 30), (-20, -90), (-84, -190), (-150, -238)], [176, 212, 176, 104]
    g = jersey(spine, ws, 6, 12)
    g += at(head(hat, band, w=10, **kw), -196, -240, -8, 1.12)
    g += limb([(-96, -176), (-240, -118), (-420, -150)], [82, 62, 48], K, 12) + at(hand("point"), -412, -149, 93, 1.15)
    return g


@art
def billboard_a():
    g = f'<rect width="2048" height="1024" fill="{W}"/>'
    g += el(P([(-20, 806), (420, 824), (1010, 808), (1600, 828), (2068, 802), (2068, 1050), (-20, 1050)]), K)
    ground, g = g, ""
    g += at(half_of_dennis(K, W), 1024, 566)
    g += at(half_of_dennis(O, W, look=(-3, -8), lid=0.34, mouth="smug"), 1024, 566, 0, 1, True)
    # one pair of trousers between them
    leg = [(960, 590), (860, 690), (872, 812)]
    seat = [(926, 540), (1122, 540), (1150, 640), (1080, 690), (1024, 672), (968, 690), (898, 640)]
    g += union([seat, tube(leg, [150, 122, 92]), tube([(2048 - x, y) for x, y in leg], [150, 122, 92])], W, 12)
    g += el(P([(922, 532), (1126, 530), (1130, 566), (920, 568)]), K, K, 8, "miter") + el(P([(1000, 530), (1050, 530), (1050, 568), (1000, 568)]), O, K, 8, "miter")
    for f in (False, True):
        g += at(ink([(-190, 84), (-164, 116), (-124, 118)], 9, 4) + at(boot(11), -152, 226, 0, 1.05), 1024, 590, 0, 1, f)
    g += plank([(330, 812), (440, 886), (700, 906), (1024, 908), (1350, 906), (1610, 884), (1716, 806)], 44, O, 13)
    g = ground + at(g, 1024 - 1024 * 0.92, 24, 0, 0.92)
    a, w = cutword("FRONT", 0, 0, 206, 14, 3, K)
    b, w = cutword("FRONT", 0, 0, 206, 14, 14, K)
    g += at(a, 36, 516) + at(b, 2016 - w, 516)
    g += slip(["CORRECTION: earlier boards", "had a back. We are sorry."], 70, 110, 34, -3)
    m, w = cutword("WRONGF@@T", 0, 0, 108, 15, 12, W, None)
    g += at(m, 1024 - w / 2, 894)
    return svg(2048, 1024, g + grit(0, 0, 2048, 840, 260, K, 3, 5) + grit(0, 880, 2048, 144, 60, W, 8, 5))


def sole(k, seed=1, w=10, col=O):
    f = foot(k)
    g = union(f, col, w)
    g += ink([(40 * k, 118 * k), (76 * k, 134 * k), (124 * k, 128 * k)], w * 0.8, seed) + ink([(66 * k, 176 * k), (84 * k, 200 * k), (82 * k, 226 * k)], w * 0.8, seed + 1)
    return g


@art
def poster():
    g = f'<rect width="1024" height="1536" fill="{O}"/>'
    a, w = cutword("LOST", 0, 0, 320, 18, 5, K)
    b, v = cutword("ONE RIGHT FOOT", 0, 0, 104, 18, 9, K)
    g += at(a, (1024 - w) / 2, 44) + at(b, (1024 - v) / 2, 392)
    # the only photograph
    box = [(58, 536), (520, 528), (968, 538), (962, 1096), (500, 1104), (64, 1094)]
    g += f'<clipPath id="ph"><path d="{P(box)}"/></clipPath>' + el(P([(x + 10, y + 13) for x, y in box]), K)
    q = el(P(box), W) + el(P([(0, 500), (1024, 500), (1024, 900), (0, 880)]), "url(#ht)")
    q += limb([(470, 1010), (400, 900), (420, 800), (520, 770), (640, 790), (690, 900), (640, 1010)], [120, 150, 150, 150, 150, 150, 120], K, 12)
    q += jersey([(530, 1090), (540, 900), (530, 760)], [300, 320, 190], 5, 12)
    q += at(head(K, W, w=10, look=(-7, 11), lid=0.42, mouth="sad"), 530, 826, -6, 1.02)
    q += union([tube([(430, 1010), (330, 960), (230, 960)], [170, 180, 170]), tube([(640, 1010), (720, 960), (800, 960)], [170, 180, 170]), tube([(440, 1030), (640, 1030)], [160, 160])], W, 12)
    q += ink([(452, 968), (520, 984), (596, 978)], 9, 7) + ink([(522, 984), (526, 1030), (520, 1090)], 9, 8)
    q += at(sole(1.72, 4, 13), 96, 610, -4) + at(sole(1.72, 9, 13), 640, 604, 4)
    g += f'<g clip-path="url(#ph)">{q}</g>' + el(P(box), "none", K, 9, "miter")
    g += at(patch(), 790, 1112, 7, 0.62)
    for i, t in enumerate(("Size 10. Flat. Answers to nothing.", "Last seen before the first lesson.", "Owner is getting by on two lefts.", "REWARD: the spare left.")):
        g += typed(t, 62, 1166 + i * 47, 40, K, "l", i)
    # tear-off tabs
    g += el(P([(0, 1330), (1024, 1326), (1024, 1536), (0, 1536)]), W)
    n, s = 8, 128
    for i in range(n):
        x = i * s
        if i in (2, 5):
            g += el(P([(x + 2, 1352), (x + 30, 1338), (x + 62, 1360), (x + 90, 1342), (x + s - 2, 1356), (x + s - 2, 1540), (x + 2, 1540)]), K)
            continue
        g += at(typed("Wrongfoot", 0, 0, 36, K, "l", i) + typed("ask for Dot", 0, 42, 30, K, "l", i + 3), x + 72, 1346, 90)
    for i in range(1, n):
        g += ink([(i * s, 1332), (i * s + 2, 1430), (i * s, 1546)], 6, i + 40, taper=1)
    g += ink([(-10, 1330), (500, 1328), (1034, 1328)], 7, 60, taper=1)
    return svg(1024, 1536, g + grit(0, 0, 1024, 1320, 300, K, 5, 5), dots("ht", 22, 4.4, K))


@art
def deck():
    """Long Dennis."""
    g = f'<rect width="304" height="1560" fill="{W}"/>'
    g += limb([(120, 1010), (100, 1110), (104, 1220)], [112, 98, 84], K, 10) + limb([(196, 1010), (212, 1110), (204, 1220)], [112, 98, 84], K, 10)
    for x in (22, 152):
        g += "".join(el(P([(x + a * 0.74, 1206 + (262 - c) * 1.0) for a, c in p]), O, K, 13) for p in foot()[::-1])
    spine, ws = [(200, 400), (212, 470), (158, 640), (122, 840), (158, 1040)], [120, 168, 190, 214, 200]
    g += jersey(spine, ws, 13, 10)
    g += limb([(150, 490), (92, 640), (78, 860), (74, 1040)], [72, 60, 50, 42], K, 10) + at(hand(), 74, 1032, -2, 0.86)
    g += at(head(O, W, w=10, mouth="sad"), 172, 412, -9, 1.12)
    return svg(304, 1560, g + grit(0, 0, 304, 1560, 120, K, 5, 5))


def toe(pts, face, seed):
    """A toe with an opinion."""
    x0, x1 = min(p[0] for p in pts), max(p[0] for p in pts)
    y0, y1 = min(p[1] for p in pts), max(p[1] for p in pts)
    cx, cy, u = (x0 + x1) / 2, y0 + (y1 - y0) * 0.5, (x1 - x0) / 60
    g = el(P(pts), O) + f'<clipPath id="t{seed}"><path d="{P(pts)}"/></clipPath>'
    for s in (-1, 1):
        e = ell(cx + s * 14 * u, cy - 8 * u, 13 * u, 14 * u)
        g += el(P(e), W, K, 5 * u ** 0.5)
        g += el(P(ell(cx + s * 14 * u + face[0] * u, cy - 6 * u + face[1] * u, 4.6 * u, 5.4 * u)), K)
        if face[2]:
            g += el(P([(cx + s * 14 * u - 16 * u, cy - 24 * u), (cx + s * 14 * u + 16 * u, cy - 24 * u), (cx + s * 14 * u + 14 * u, cy - 8 * u + face[2] * s * u), (cx + s * 14 * u - 14 * u, cy - 8 * u - face[2] * s * u)]), O, extra=f'clip-path="url(#t{seed})"') + ink([(cx + s * 14 * u - 15 * u, cy - 8 * u - face[2] * s * u), (cx + s * 14 * u + 15 * u, cy - 8 * u + face[2] * s * u)], 6 * u, seed + s + 2, taper=0.8, amp=0.4)
    m = {"flat": [(-13, 22), (0, 20), (13, 23)], "sad": [(-14, 28), (0, 19), (14, 28)], "grin": [(-15, 18), (0, 29), (15, 17)], "wonk": [(-14, 26), (0, 20), (14, 16)]}[face[3]]
    return g + ink([(cx + a * u, cy + b * u) for a, b in m], 6.5 * u, seed, taper=0.7, amp=0.4)


@art
def deck_2():
    """Team Photo."""
    toes = [
        [(26, 130), (44, 92), (84, 78), (124, 92), (138, 140), (130, 216), (92, 244), (46, 232), (24, 190)],
        [(144, 60), (164, 34), (192, 38), (208, 72), (204, 150), (184, 184), (158, 180), (142, 140)],
        [(216, 92), (234, 76), (256, 94), (264, 140), (252, 196), (232, 212), (212, 196), (208, 140)],
        [(248, 222), (270, 212), (288, 234), (290, 280), (272, 314), (248, 310), (238, 272)],
        [(256, 332), (276, 326), (292, 346), (290, 384), (272, 408), (252, 400), (244, 366)],
    ]
    sole = [(20, 306), (30, 264), (98, 264), (146, 204), (194, 206), (222, 236), (230, 310), (238, 400), (232, 520), (240, 640), (226, 716), (190, 756), (120, 758), (84, 722), (72, 650), (92, 560), (88, 480), (40, 390)]
    faces = [(-3, 4, 3, "flat"), (3, 2, 0, "sad"), (-3, 3, 0, "wonk"), (3, 3, 0, "grin"), (-2, 3, 0, "sad")]
    half = el(P(sole), O)
    for i, (t, f) in enumerate(zip(toes, faces)):
        half += toe(t, f, 7 + i * 3)
    half += ink([(64, 330), (130, 356), (206, 326)], 13, 3) + ink([(60, 372), (120, 392), (180, 380)], 9, 5) + ink([(126, 520), (150, 590), (140, 660)], 13, 6)
    other = half
    g = f'<rect width="304" height="1560" fill="{K}"/>' + half + at(other.replace('id="t', 'id="u').replace('#t', '#u'), 304, 1560, 180)
    return svg(304, 1560, g + grit(0, 0, 304, 1560, 130, W, 5, 5))


@art
def deck_3():
    """Eight Lefts."""
    g = f'<rect width="304" height="1560" fill="{O}"/>'
    R = random.Random(2)
    ends = [(100 + 128 * (i % 2), 1096 + (i // 2) * 104) for i in range(8)]
    lanes = [30, 64, 98, 132, 172, 206, 240, 274]
    order = [6, 4, 2, 0, 1, 3, 5, 7]
    boots = ""
    for n, e in enumerate(order):
        x, y = ends[e]
        L = lanes[n]
        s = 1
        pts = [(152 + (L - 152) * 0.7, 440), (L + 10, 580), (L - 16, 720), (L + 16, 860), (L - 6, 980), (x + 14, 1066 if e < 2 else 1040), (x + 14, y - 26)]
        g += el(P(tube(pts, [44, 34, 32, 30, 28, 26, 26])), K, O, 6)
        if n % 2 == 0 or n == 7:
            c = curve(pts[1:5], n=6)
            g += "".join(el(P(ell(a, q, 6.5, 6.5, n=7)), W) for a, q in c[1::3])
    for n, e in sorted(enumerate(order), key=lambda q: q[1]):
        x, y = ends[e]
        g += at(boot(10, W, W), x + 14, y, 0, 0.8)
    dome = curve([(60, 470), (30, 380), (28, 240), (74, 110), (160, 62), (240, 112), (280, 240), (272, 380), (244, 470), (152, 500)], True, 7)
    g += el(P(dome), K)
    for x, y, a, l in ((100, 290, 50, 0.46), (204, 284, 58, 0.3)):
        g += el(P(ell(x, y, a, a * 1.06, n=26)), W) + el(P(ell(x - 14, y + 20, 14, 16)), K)
        top = y - a * 1.06 + a * 2.12 * l
        g += el(P([(x - a - 6, y - a * 1.2), (x + a + 6, y - a * 1.2), (x + a + 6, top - 4), (x - a - 6, top + 4)]), K)
        g += ink([(x - a * 0.6, y + a * 1.3), (x, y + a * 1.46), (x + a * 0.6, y + a * 1.28)], 7, int(x), W)
    g += ink([(96, 424), (150, 400), (212, 420)], 14, 5, W)
    for x, y, r in ((180, 120, 15), (212, 156, 10), (150, 106, 8)):
        g += el(P(ell(x, y, r, r * 0.8, n=7)), O)
    return svg(304, 1560, g + grit(0, 0, 304, 1560, 120, K, 5, 5))


@art
def base():
    """Seen mostly from below, mostly too late."""
    g = f'<rect width="304" height="1560" fill="{O}"/>'
    for i, ch in enumerate("@@PS"):
        if ch == "@":
            pl, w, c = [[(x - 88, y - 130) for x, y in p] for p in foot()], 176, W
        else:
            w, outer, holes = LET[ch]
            pl, c = [[(x - w / 2, y - 130) for x, y in p] for p in [outer, *holes]], K
        y, r = (244, 604, 962, 1318)[i], (-4, 3, -3, 4)[i]
        d = "".join(P(move(p, 152 + (6 if i % 2 else -4), y, r, 1.27, 236 / w)) for p in pl)
        if ch == "@":
            g += el(d, K, K, 34, "miter", 'stroke-miterlimit="2.4"')
        g += el(d, c, extra='fill-rule="evenodd"')
    return svg(304, 1560, g + grit(0, 0, 304, 1560, 120, K, 5, 5))


if __name__ == "__main__":
    for n in sys.argv[1:] or ART:
        s = ART[n]()
        open(os.path.join(HERE, n + ".svg"), "w", encoding="utf-8", newline="\n").write(s)
        print(f"{n:12} {len(s) / 1000:.0f} kB")
