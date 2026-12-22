"""
The Racket alphabet: solid blocks with small punched counters, cut like shapes from laminate.
Caps are 100 units high, top at y = 0. A glyph is (width, body contours, counter contours).
"""
import math


def arc(cx, cy, rx, ry, a0, a1):
    """Cubics along an ellipse, degrees, y down, starting from the current point."""
    n = max(1, math.ceil(abs(a1 - a0) / 45))
    out, st = [], math.radians((a1 - a0) / n)
    k = 4 / 3 * math.tan(st / 4)
    for i in range(n):
        a, b = math.radians(a0) + i * st, math.radians(a0) + (i + 1) * st
        ca, sa, cb, sb = math.cos(a), math.sin(a), math.cos(b), math.sin(b)
        out.append(("C", [(cx + rx * (ca - k * sa), cy + ry * (sa + k * ca)), (cx + rx * (cb + k * sb), cy + ry * (sb - k * cb)), (cx + rx * cb, cy + ry * sb)]))
    return out


def poly(*p):
    return [("M", [p[0]])] + [("L", [q]) for q in p[1:]] + [("Z", [])]


def ring(cx, cy, r, ry=None):
    return [("M", [(cx + r, cy)])] + arc(cx, cy, r, ry or r, 0, 360) + [("Z", [])]


def L(*p):
    return [("L", [q]) for q in p]


def M(p):
    return [("M", [p])]


Z = [("Z", [])]


def half(x, cy, r):
    """A half disc, flat side left."""
    return M((x, cy - r)) + arc(x, cy, r, r, -90, 90) + Z


def _C():
    a, ro, ri = 40, 50, 17
    p = lambda r, d: (50 + r * math.cos(math.radians(d)), 50 + r * math.sin(math.radians(d)))
    return M(p(ro, -a)) + arc(50, 50, ro, ro, -a, -360 + a) + L((50 + 17, 50 + 17 * 0.8)) + arc(50, 50, ri + 4, ri, 40, 320) + Z


def _S(w=74, b=27):
    r, i = (100 + b) / 4, (100 - 3 * b) / 4
    x0, x1 = r, w - r
    return (M((w - 3, 0)) + L((x0, 0)) + arc(x0, r, r, r, -90, -270) + L((x1, 2 * r)) + arc(x1, 100 - r, i, i, -90, 90)
            + L((3, 100 - b), (3, 100), (x1, 100)) + arc(x1, 100 - r, r, r, 90, -90) + L((x0, 100 - 2 * r)) + arc(x0, r, i, i, 90, 270) + L((w - 3, b)) + Z)


G = {
    "S": (74, _S(), []),
    "U": (82, M((0, 0)) + L((31, 0), (31, 58)) + arc(41, 58, 10, 10, 180, 0) + L((51, 0), (82, 0), (82, 59)) + arc(41, 59, 41, 41, 0, 180) + Z, []),
    "N": (84, poly((0, 0), (31, 0), (53, 42), (53, 0), (84, 0), (84, 100), (53, 100), (31, 58), (31, 100), (0, 100)), []),
    "D": (80, M((0, 0)) + L((30, 0)) + arc(30, 50, 50, 50, -90, 90) + L((0, 100)) + Z, half(31, 50, 19)),
    "A": (98, poly((0, 100), (49, -7), (98, 100)), ring(49, 66, 14.5)),
    "Y": (88, poly((0, 0), (33, 0), (44, 29), (55, 0), (88, 0), (60, 60), (60, 100), (28, 100), (28, 60)), []),
    "R": (84, M((0, 0)) + L((46, 0)) + arc(46, 33, 33, 33, -90, 60) + L((84, 100), (49, 100), (32, 69), (32, 100), (0, 100)) + Z, half(32, 33, 11.5)),
    "C": (86, _C(), []),
    "K": (90, poly((0, 0), (32, 0), (32, 34), (52, 0), (88, 0), (58, 48), (90, 100), (53, 100), (32, 65), (32, 100), (0, 100)), []),
    "E": (72, poly((0, 0), (62, 0), (62, 27), (31, 27), (31, 37), (62, 37), (62, 63), (31, 63), (31, 73), (72, 73), (72, 100), (0, 100)), []),
    "T": (82, poly((0, 0), (82, 0), (82, 31), (57, 31), (57, 100), (25, 100), (25, 31), (0, 31)), []),
    "O": (100, ring(50, 50, 50), ring(50, 50, 17)),
    "J": (68, M((36, 0)) + L((68, 0), (68, 66)) + arc(34, 66, 34, 34, 0, 180) + L((0, 56), (31, 56), (31, 63)) + arc(33.5, 63, 2.5, 5, 180, 0) + Z, []),
    "H": (84, poly((0, 0), (31, 0), (31, 35), (53, 35), (53, 0), (84, 0), (84, 100), (53, 100), (53, 64), (31, 64), (31, 100), (0, 100)), []),
    "W": (122, poly((0, 0), (32, 0), (41, 46), (52, 10), (70, 10), (81, 46), (90, 0), (122, 0), (102, 100), (73, 100), (61, 63), (49, 100), (20, 100)), []),
    "M": (112, poly((0, 0), (33, 0), (56, 40), (79, 0), (112, 0), (112, 100), (81, 100), (81, 52), (64, 82), (48, 82), (31, 52), (31, 100), (0, 100)), []),
    "P": (80, M((0, 0)) + L((46, 0)) + arc(46, 34, 34, 34, -90, 90) + L((32, 68), (32, 100), (0, 100)) + Z, half(32, 34, 11.5)),
    "I": (32, poly((0, 0), (32, 0), (32, 100), (0, 100)), []),
    "L": (66, poly((0, 0), (32, 0), (32, 71), (66, 71), (66, 100), (0, 100)), []),
    "!": (34, poly((0, 0), (34, 0), (28, 62), (6, 62)), []),
    " ": (34, [], []),
}
G["!"] = (34, G["!"][1] + ring(17, 84, 16), [])
KERN = {"DA": -20, "AY": -34, "RA": -12, "AC": -20, "TT": 2, "AT": -36, "KE": -2, "CK": -1, "TJ": -6, "JA": -14, "AK": -10, "PA": -26, "MA": -12, "HA": -12, "EA": -12, "AR": -12, "AN": -12, "WE": -3, "YO": -9, "DO": -3, "OW": -8}


def text(s, gap=7):
    """[(char, x, body, counters)], and the total width; caps 100 high."""
    x, out = 0, []
    for i, c in enumerate(s):
        w, b, k = G[c]
        if i:
            x += KERN.get(s[i - 1] + c, 0)
        out.append((c, x, w, b, k))
        x += w + gap
    return out, x - gap


def cut(segs, step=8.0):
    """Lines and curves cut to short lines, so that a bend stays smooth."""
    out, at, start = [], None, None
    for c, p in segs:
        if c == "M":
            at = start = p[0]
            out.append(("M", [at]))
            continue
        z = c == "Z"
        b = [at, start] if z else [at, *p]
        if z or c == "L":
            n = max(1, int(math.dist(*b) / step))
            pts = [(b[0][0] + (b[1][0] - b[0][0]) * i / n, b[0][1] + (b[1][1] - b[0][1]) * i / n) for i in range(1, n + 1)]
        else:
            n = 7
            pts = []
            for i in range(1, n + 1):
                t, u = i / n, 1 - i / n
                pts.append(tuple(u ** 3 * b[0][j] + 3 * u * u * t * b[1][j] + 3 * u * t * t * b[2][j] + t ** 3 * b[3][j] for j in (0, 1)))
        out += [("L", [q]) for q in pts]
        at = b[-1]
        if z:
            out.append(("Z", []))
    return out


def d(segs, fn=lambda x, y: (x, y)):
    return "".join(c + " ".join("%.1f %.1f" % fn(*q) for q in p) for c, p in segs)
