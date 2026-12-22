"""Dennis, who stands like that all the time. Head, hands, shoes and stripes, drawn facing left."""
from cut import *  # noqa: F403


def ell(x, y, a, b, r=0, n=20, lump=0.0, seed=1):
    ph = seed * 1.7
    return move([(a * math.cos(t / n * 6.283) * (1 + lump * math.sin(3 * t / n * 6.283 + ph)), b * math.sin(t / n * 6.283) * (1 + lump * math.cos(2 * t / n * 6.283 + ph))) for t in range(n)], x, y, r)


def head(hat=K, band=W, skin=W, look=(-6, 6), lid=0.5, mouth="flat", hat_on=True, w=9, other=0.62):
    """Origin at the base of the neck. About 230 tall. Facing left, chin first."""
    skull = curve([(38, 10), (58, -46), (70, -110), (56, -176), (6, -204), (-48, -190), (-70, -140), (-66, -84), (-76, -36), (-66, 0), (-30, 16), (0, 12)], True, 6)
    nose = curve([(-58, -128), (-92, -104), (-128, -62), (-130, -30), (-104, -18), (-78, -34), (-56, -60)], True, 6)
    g = union([skull, nose], skin, w)
    g += ink([(-56, -116), (-60, -84)], w * 0.6, 3)
    # ear
    g += union([ell(38, -84, 17, 25, 12, lump=0.06)], skin, w * 0.9) + ink([(30, -92), (42, -88), (38, -72)], w * 0.6, 4)
    # eyes: tired, and not quite in agreement
    for i, (x, y, a, l) in enumerate(((-66, -138, 23, lid), (-22, -136, 28, lid * other + 0.12))):
        e = ell(x, y, a, a * 1.08, 0, 24)
        g += union([e], W, w * 0.85) + el(P(ell(x + look[0] * a / 26, y + a * 0.22 + look[1] * a / 40, 6.5, 8)), K)
        top = y - a * 1.08 + a * 2.16 * l
        half = a * math.sqrt(max(0.05, 1 - ((top - y) / (a * 1.08)) ** 2))
        lidp = [p for p in ell(x, y, a, a * 1.08, 0, 40) if p[1] < top - 1]
        lidp.sort(key=lambda p: p[0])
        g += el(P([(x - half, top), *lidp, (x + half, top)]), skin) + ink([(x - half - 3, top), (x, top + 2), (x + half + 3, top + 1)], w * 0.95, 5 + i, taper=0.7, amp=0.6)
        g += ink([(x - a * 0.6, y + a * 1.42), (x, y + a * 1.62), (x + a * 0.6, y + a * 1.38)], w * 0.5, 8 + i, amp=0.8)
    m = {"flat": [(-84, -8), (-50, -14), (-12, -8), (4, -16)], "sad": [(-82, 2), (-52, -14), (-14, -8), (2, 6)], "smug": [(-84, -12), (-50, -2), (-10, -12), (10, -30)], "oh": None}[mouth]
    g += ink(m, w * 0.95, 11) if m else union([ell(-52, -6, 13, 9)], K, 2)
    for i, (x, y) in enumerate(((-40, 4), (-26, 6), (-10, 2), (6, -2), (18, -14), (-52, 2), (22, -34), (10, -20))):
        g += el(P(ell(x, y, 2.2, 2.2, n=5)), K)
    if hat_on:
        g += cap(hat, band, w)
    return g


def cap(hat=K, band=W, w=9):
    crown = curve([(-72, -166), (-66, -214), (-34, -252), (12, -270), (50, -262), (84, -274), (98, -254), (80, -222), (80, -168), (0, -178)], True, 6)
    fold = curve([(-84, -164), (-80, -190), (-30, -202), (40, -200), (84, -186), (90, -156), (40, -166), (-30, -168)], True, 6)
    g = union([crown], hat, w) + union([fold], band, w)
    for i in range(7):
        x = -62 + i * 22
        g += ink([(x, -190 - 4 * math.sin(i / 6 * 3.1)), (x + 2, -174)], w * 0.55, 20 + i, amp=0.6)
    return g


def hand(kind="dangle", skin=W, w=9):
    """Origin at the wrist, fingers toward +y."""
    if kind == "dangle":
        parts = [curve([(-20, -6), (20, -8), (32, 34), (26, 58), (-24, 60), (-30, 30)], True, 5), tube([(-20, 50), (-26, 84), (-22, 108)], [18, 19, 15]), tube([(-3, 54), (-4, 94), (2, 124)], [18, 19, 15]), tube([(15, 52), (18, 88), (24, 112)], [18, 18, 14]), tube([(-24, 18), (-44, 44), (-42, 68)], [20, 18, 15])]
        g = union(parts, skin, w)
        return g + ink([(-12, 60), (-13, 82)], w * 0.55, 3) + ink([(7, 60), (7, 84)], w * 0.55, 4)
    if kind == "point":
        parts = [curve([(-24, -6), (22, -8), (36, 26), (34, 62), (8, 74), (-26, 66), (-34, 30)], True, 5), tube([(-14, 50), (-20, 104), (-14, 150)], [27, 24, 19]), tube([(30, 20), (52, 44), (44, 70)], [22, 20, 17])]
        g = union(parts, skin, w)
        for i, y in enumerate((36, 50)):
            g += ink([(2 + i * 12, 72), (4 + i * 12, 40), (0 + i * 12, 30)], w * 0.55, 6 + i)
        return g + ink([(-20, 138), (-8, 140)], w * 0.45, 9)
    parts = [curve([(-24, -8), (22, -8), (38, 24), (34, 62), (0, 74), (-32, 62), (-36, 26)], True, 5)]
    g = union(parts, skin, w)
    for i in range(3):
        g += ink([(-16 + i * 17, 70), (-16 + i * 17, 44)], w * 0.6, 12 + i)
    return g


def boot(w=9, col=K, sole=W):
    """Side on, toe to the left; origin at the ankle, sole at y = 74."""
    up = curve([(-34, -26), (32, -30), (40, 20), (48, 50), (40, 62), (-104, 62), (-118, 40), (-98, 12), (-58, 2), (-38, -10)], True, 6)
    s = curve([(-122, 48), (-60, 54), (48, 48), (56, 70), (40, 80), (-108, 82), (-128, 68)], True, 6)
    g = union([up], col, w) + union([s], sole, w)
    for i in range(3):
        g += ink([(-62 + i * 16, 4 - i * 6), (-44 + i * 16, 16 - i * 4)], w * 0.8, 30 + i, W if col == K else K, amp=0.5)
    return g + ink([(-100, 42), (-86, 24), (-76, 20)], w * 0.6, 34, W if col == K else K)


_n = [0]


def stripes(body, bands, color=W, base=K, w=9):
    """A striped jersey: `bands` are ribbons laid across and cut to the body."""
    _n[0] += 1
    i = f"s{_n[0]}"
    return el(P(body), base, K, w * 2) + f'<clipPath id="{i}"><path d="{P(body)}"/></clipPath><g clip-path="url(#{i})">' + el(P(body), base) + "".join(el(P(b), color) for b in bands) + "</g>"


def ribs(pts, ws, count, size=0.5, base_seed=1, bow=0.12):
    """Bands across a tube, `size` of each step wide, bowed like cloth on a body."""
    c = curve(pts, n=12)
    N = normals(c)
    L = [0.0]
    for a, b in zip(c, c[1:]):
        L.append(L[-1] + math.dist(a, b))
    R = random.Random(base_seed)

    def pt(s):
        s = min(max(s, 0), L[-1] - 1e-3)
        j = next(k for k in range(len(L) - 1) if L[k + 1] >= s)
        u = (s - L[j]) / (L[j + 1] - L[j] or 1)
        return tuple(c[j][m] * (1 - u) + c[j + 1][m] * u for m in (0, 1)), N[j]

    out, step, W0 = [], L[-1] / count, max(ws) * 0.72
    for k in range(count):
        a, b = (k + 0.25) * step, (k + 0.25 + size) * step
        pts2 = []
        for s, order in ((a, range(-4, 5)), (b, range(4, -5, -1))):
            (x, y), (nx, ny) = pt(s)
            tx, ty = ny, -nx
            for q in order:
                v, bw = q / 4 * W0, bow * W0 * (1 - (q / 4) ** 2) + R.uniform(-2, 2)
                pts2.append((x + nx * v + tx * bw, y + ny * v + ty * bw))
        out.append(pts2)
    return out


def jersey(pts, ws, count=6, w=9, **kw):
    return stripes(tube(pts, ws), ribs(pts, ws, count, **kw), w=w)


def limb(pts, ws, fill=W, w=9):
    return union([tube(pts, ws)], fill, w)
