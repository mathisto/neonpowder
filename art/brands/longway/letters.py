"""
Longabout's own capitals: one weight of line, full circles for the round letters, narrow E F L P R S,
the waist of B, E, F and H set high and the bar of A set low.

    setline("SIT ON THE LEFT", 200, w=15)   a kit Word: cap height 200, line 15% of it, baseline at y = 0

A glyph is drawn in a box 100 units high, y down, as strokes and polygons, for whatever line weight is asked.
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
from type import Word  # noqa: E402

rad = math.radians


def arc(cx, cy, r, a0, a1, n=None):
    """Points on a circle, degrees clockwise from east (y runs down)."""
    n = n or max(4, int(abs(a1 - a0) / 4))
    return [(cx + r * math.cos(rad(a0 + (a1 - a0) * i / n)), cy + r * math.sin(rad(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def area(p):
    return sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p))) / 2


def cw(p, s=1):
    return p if area(p) * s > 0 else p[::-1]


def stroke(pts, w):
    """The outline of a line of one weight, mitered corners, square ends."""
    p = [pts[0]] + [b for a, b in zip(pts, pts[1:]) if math.dist(a, b) > 1e-6]
    h, L, R = w / 2, [], []
    for i in range(len(p)):
        a, b, c = p[max(i - 1, 0)], p[i], p[min(i + 1, len(p) - 1)]
        u = (b[0] - a[0], b[1] - a[1]) if i else (c[0] - b[0], c[1] - b[1])
        v = (c[0] - b[0], c[1] - b[1]) if i < len(p) - 1 else u
        lu, lv = math.hypot(*u), math.hypot(*v)
        n1, n2 = (-u[1] / lu, u[0] / lu), (-v[1] / lv, v[0] / lv)
        m = (n1[0] + n2[0], n1[1] + n2[1])
        k = 2 * h / max(m[0] ** 2 + m[1] ** 2, 0.35)
        L.append((b[0] + m[0] * k, b[1] + m[1] * k))
        R.append((b[0] - m[0] * k, b[1] - m[1] * k))
    return cw(L + R[::-1])


def ring(cx, cy, r, w):
    return [cw(arc(cx, cy, r + w / 2, 0, 357, 119)), cw(arc(cx, cy, r - w / 2, 0, 357, 119), -1)]


def lam(W, w, y0=0.0, y1=100.0, flip=False):
    """Two legs meeting in a blunt point: A, V and the middles of M and W."""
    H = y1 - y0
    hs = w * math.hypot(1, (W / 2) / H)
    f = hs * 0.42
    yi = y1 - (W / 2 - hs) * H / (W / 2 - f)
    p = [(0, y1), (W / 2 - f, y0), (W / 2 + f, y0), (W, y1), (W - hs, y1), (W / 2, yi), (hs, y1)]
    if flip:
        p = [(x, y0 + y1 - y) for x, y in p]
    return cw(p), hs, f


def glyph(ch, w):
    """(polygons, width, left bearing class, right bearing class): I straight, O round, V open."""
    t, T, B, H = w / 2, w / 2, 100 - w / 2, 38.0
    S = lambda *p: stroke(list(p), w)
    stem = lambda x=t: S((x, 0), (x, 100))
    R = 50 - t
    if ch == " ":
        return [], 26, " ", " "
    if ch in "O0":
        if ch == "O":
            return ring(50, 50, R, w), 100, "O", "O"
        r = 33 - t
        o = stroke([*arc(33, T + r, r, 180, 360), *arc(33, B - r, r, 0, 180), (33 - r, T + r - 0.01)], w)
        return [o], 66, "O", "O"
    if ch == "Q":
        return [*ring(50, 50, R, w), S((56, 62), (94, 101))], 100, "O", "O"
    if ch == "C":
        return [stroke(arc(50, 50, R, -46, -314), w)], 50 + (R + t) * 0.72, "O", "V"
    if ch == "G":
        return [stroke(arc(50, 50, R, -44, -360, 80), w), S((52, 50 + t), (100, 50 + t))], 100, "O", "O"
    if ch == "D":
        return [stem(), stroke([(0, T), (36, T), *arc(36, 50, R, -90, 90), (0, B)], w)], 86, "I", "O"
    if ch == "A":
        W = 92
        p, hs, f = lam(W, w)
        y = 64.0
        e = lambda yy: (W / 2 - f) * (100 - yy) / 100
        return [p, cw([(e(y) + 1, y), (W - e(y) - 1, y), (W - e(y + w) - 1, y + w), (e(y + w) + 1, y + w)])], W, "A", "A"
    if ch == "V":
        return [lam(88, w, flip=True)[0]], 88, "V", "V"
    if ch == "W":
        p, hs, f = lam(74, w, flip=True)
        d = 74 - hs
        return [p, [(x + d, y) for x, y in p]], 74 + d, "V", "V"
    if ch == "M":
        W = 98
        p, hs, f = lam(W, w, 0, 82, flip=True)
        return [stem(), stem(W - t), p], W, "I", "I"
    if ch == "N":
        W, hs = 76, w * 1.22
        return [stem(), stem(W - t), cw([(0, 0), (hs, 0), (W, 100), (W - hs, 100)])], W, "I", "I"
    if ch in "BPR83":
        if ch == "B" or ch in "83":
            r1, r2 = (H + 4 - T) / 2, (B - H - 4) / 2
            x1, x2, m = 25, 28, H + 4
            if ch == "B":
                return [stem(), stroke([(0, T), (x1, T), *arc(x1, T + r1, r1, -90, 90), (0, m)], w),
                        stroke([(0, m), (x2, m), *arc(x2, m + r2, r2, -90, 90), (0, B)], w)], x2 + r2 + t, "I", "O"
            cx = r2 + t
            if ch == "8":
                return [*ring(cx, T + r1, r1, w), *ring(cx, m + r2, r2, w)], 2 * cx, "O", "O"
            return [stroke(arc(cx, T + r1, r1, -150, 90), w), stroke(arc(cx, m + r2, r2, -90, 145), w)], 2 * cx, "V", "O"
        m = 57.0
        r = (m - T) / 2
        x = 27
        out = [stem(), stroke([(0, T), (x, T), *arc(x, T + r, r, -90, 90), (0, m)], w)]
        if ch == "P":
            return out, x + r + t, "I", "P"
        W, hs = 64, w * 1.16
        return [*out, cw([(23, m), (23 + hs, m), (W, 100), (W - hs, 100)])], W, "I", "A"
    if ch in "EF":
        o = [stem(), S((0, T), (52, T)), S((0, H), (45, H))]
        return (o + [S((0, B), (54, B))], 54, "I", "V") if ch == "E" else (o, 52, "I", "P")
    if ch == "L":
        return [stem(), S((0, B), (52, B))], 52, "I", "L"
    if ch == "H":
        return [stem(), stem(76 - t), S((0, H), (76, H))], 76, "I", "I"
    if ch == "I":
        return [stem()], w, "I", "I"
    if ch == "J":
        r = 24 - t / 2
        x = 2 * r + t
        return [stroke([(x, 0), (x, B - r), *arc(x - r, B - r, r, 0, 150)], w)], x + t, "V", "I"
    if ch == "K":
        W, hs = 70, w * 1.3
        m = 58 / (W - 2 - hs / 2 - w)
        x = w + 11
        y = (W - 2 - hs / 2 - x) * m
        return [stem(), cw([(W - 2 - hs, 0), (W - 2, 0), (t, (W - 2 - t) * m), (t, (W - 2 - hs - t) * m)]),
                cw([(x - hs / 2, y), (x + hs / 2, y), (W, 100), (W - hs, 100)])], W, "I", "A"
    if ch in "S":
        m = 47.0
        r1, r2 = (m - T) / 2, (B - m) / 2
        cx = r2 + t
        return [stroke([*arc(cx, T + r1, r1, -28, -270), *arc(cx, m + r2, r2, -90, 152)][:], w)], 2 * cx, "O", "O"
    if ch == "T":
        return [S((0, T), (66, T)), stem(33)], 66, "T", "T"
    if ch == "U":
        r = 38 - t
        return [stroke([(t, 0), (t, B - r), *arc(38, B - r, r, 180, 0), (76 - t, 0)], w)], 76, "I", "I"
    if ch == "X":
        W, hs = 78, w * 1.27
        return [cw([(0, 0), (hs, 0), (W, 100), (W - hs, 100)]), cw([(W - hs, 0), (W, 0), (hs, 100), (0, 100)])], W, "A", "A"
    if ch == "Y":
        W = 80
        p, hs, f = lam(W, w, 0, 58, flip=True)
        return [p, S((W / 2, 46), (W / 2, 100))], W, "T", "T"
    if ch == "Z":
        W, hs = 66, w * 1.3
        return [S((2, T), (W, T)), S((0, B), (W, B)), cw([(W - hs, w * 0.9), (W, w * 0.5), (hs, 100 - w * 0.9), (0, 100 - w * 0.5)])], W, "V", "V"
    if ch == "1":
        return [stem(14 + t), cw([(0, 22), (14 + t, 0), (14 + t, w * 1.25), (4, 22 + w)])], 14 + w, "V", "I"
    if ch == "2":
        r = 28 - t / 2
        cx = r + t
        a = arc(cx, T + r, r, -165, 35)
        return [stroke([*a, (t * 1.5, B - t * 0.4)], w), S((0, B), (2 * cx, B))], 2 * cx, "V", "V"
    if ch == "4":
        return [S((48, 0), (48, 100)), S((3, 72), (66, 72)), cw([(48 - t, 0), (48 + t, 0), (w * 1.2, 72), (0, 72 + t), (0, 72 - t)])], 66, "A", "V"
    if ch == "5":
        r = (B - 38) / 2
        cx = r + t
        return [stroke([(cx + r * 0.9, T), (12 + t, T), (8 + t, 44), ], w), stroke(arc(cx, B - r, r, -140, 145), w)], 2 * cx, "V", "O"
    if ch in "69":
        r = (B - 38) / 2
        cx = r + t
        px, cy = (cx + r * 0.62, -4), B - r
        d, a = math.dist(px, (cx, cy)), math.atan2(px[1] - cy, px[0] - cx)
        a -= math.acos(r / d)
        tp = (cx + r * math.cos(a), cy + r * math.sin(a))
        o = [*ring(cx, B - r, r, w), stroke([px, tp], w)]
        if ch == "9":
            o = [[(2 * cx - x, 100 - y) for x, y in p] for p in o]
        return o, 2 * cx, "O", "O"
    if ch == "7":
        return [S((0, T), (60, T)), cw([(60 - w * 1.15, w * 0.6), (60, w * 0.4), (18 + w * 1.1, 100), (18, 100)])], 60, "T", "V"
    if ch == ".":
        return [cw(arc(w * 0.62, 100 - w * 0.62, w * 0.62, 0, 350, 35))], w * 1.24, ".", "."
    if ch == ",":
        return [cw([(w * 0.2, 100 - w), (w * 1.25, 100 - w), (w * 0.7, 100 + w * 0.9), (0, 100 + w * 0.9)])], w * 1.2, ".", "."
    if ch == "'":
        return [cw([(0, 0), (w * 1.05, 0), (w * 0.75, 32), (w * 0.3, 32)])], w, ".", "."
    if ch == ":":
        c = lambda y: cw(arc(w * 0.62, y, w * 0.62, 0, 350, 35))
        return [c(34), c(100 - w * 0.62)], w * 1.24, ".", "."
    if ch == "-":
        return [S((0, 52), (34, 52))], 34, ".", "."
    raise ValueError(f"no {ch!r} in the Longabout capitals")


SIDE = {"I": 12, "O": 6, "A": 2, "V": 4, "T": 3, "P": 4, "L": 3, ".": 8, " ": 0}
TIGHT = {"LT": -20, "AV": -14, "VA": -10, "AT": -14, "TA": -15, "PA": -16, "FA": -14, "LO": -5, "TO": -7, "OT": -6, "RT": -5,
         "LY": -20, "AY": -14, "YO": -8, "RY": -6, "AW": -13, "WA": -13, "KO": -6, "FO": -5, "PO": -2, "OA": -4, "AO": -4, "AU": -1, "AG": -4, "AC": -4,
         "TW": 2, "L'": -10, "OV": -6, "VO": -6, "OW": -5, "WO": -5, "Y.": -14, "T.": -14, "P.": -14, "F.": -12, "V.": -12, "DA": -4, "TS": -2, "'S": -4}


def setline(text, size, w=15.0, track=0.0):
    """A line of capitals as a kit Word. track in hundredths of the cap height."""
    x, segs, prev, last = 0.0, [], None, None
    for ch in text.upper():
        polys, W, a, b = glyph(ch, w)
        if prev is not None:
            x += SIDE[last] + SIDE[a] + track + TIGHT.get(prev + ch, 0)
        for p in polys:
            q = [((x + X) * size / 100, (Y - 100) * size / 100) for X, Y in p]
            segs.append(("M", [q[0]]))
            segs.extend(("L", [c]) for c in q[1:])
            segs.append(("Z", []))
        x += W
        prev, last = ch, b
    return Word(segs)
