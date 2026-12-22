"""
The Obergrat alphabet: circles and bars on a 200-unit x-height, every end cut at the slope of the mark (2 up, 1 across).

    text("obergrat")  ->  (path data, width)     x-height line at y = 0, baseline at y = 200
"""
from math import cos, sin, radians

X, S, R = 200, 57, 100          # x-height, stroke, bowl
r = R - S
UP, DOWN = 56, 62               # extenders, kept short so the bowls can be big


def poly(*p):
    return "M" + "L".join(f"{x:.2f} {y:.2f}" for x, y in p) + "Z"


def disc(cx, cy, q, ccw=False):
    s = 0 if ccw else 1
    return f"M{cx - q:.2f} {cy:.2f}A{q} {q} 0 1 {s} {cx + q:.2f} {cy:.2f}A{q} {q} 0 1 {s} {cx - q:.2f} {cy:.2f}Z"


def ring(cx, cy, a=R, b=r):
    return disc(cx, cy, a) + disc(cx, cy, b, True)


def sector(cx, cy, a, b, t0, t1):
    """A piece of ring from angle t0 to t1, degrees, clockwise on screen from 3 o'clock."""
    P = lambda q, t: f"{cx + q * cos(radians(t)):.2f} {cy + q * sin(radians(t)):.2f}"
    big = 1 if abs(t1 - t0) > 180 else 0
    return f"M{P(a, t0)}A{a} {a} 0 {big} 1 {P(a, t1)}L{P(b, t1)}A{b} {b} 0 {big} 0 {P(b, t0)}Z"


def _o(): return ring(100, 100), 200
def _b(): return ring(100, 100) + poly((0, -UP), (S, -UP + S / 2), (S, X), (0, X)), 200
def _a(): return ring(100, 100) + poly((200 - S, 0), (200, 0), (200, X), (200 - S, X)), 200
def _e():
    # The mouth opens under the bar; its lower lip is cut at the slope.
    h, q = 21, (R * R - 21 * 21) ** 0.5
    c = lambda a, t: (100 + a * cos(radians(t)), 100 + a * sin(radians(t)))
    o, i = c(R, 47), c(r, 76)
    qi = (r * r - h * h) ** 0.5
    return (f"M{100 + q:.2f} {100 + h}L{100 - qi:.2f} {100 + h}A{r} {r} 0 0 0 {i[0]:.2f} {i[1]:.2f}L{o[0]:.2f} {o[1]:.2f}"
            f"A{R} {R} 0 1 1 {100 + q:.2f} {100 + h}Z"
            f"M{100 - qi:.2f} {100 - h}L{100 + qi:.2f} {100 - h}A{r} {r} 0 0 0 {100 - qi:.2f} {100 - h}Z"), 200
def _r():
    return poly((0, 0), (S, 0), (S, X), (0, X)) + sector(108, 108, 108, 48, 180, 270) + poly((106, 0), (138, 0), (108, 60), (106, 60)), 134
def _g():
    y = X + DOWN
    return ring(100, 100) + poly((200 - S, 0), (200, 0), (200, y - 46), (200 - S, y - 46)) + sector(200 - 46, y - 46, 46, 0.01, 0, 90) \
        + poly((40, y - 46), (156, y - 46), (156, y), (17, y)), 200
def _t():
    q = 100
    return (poly((0, -UP), (S, -UP + S / 2), (S, 101), (0, 101)) + poly((S - 1, 0), (134, 0), (109, 50), (S - 1, 50))
            + sector(q, X - q, q, q - S, 90, 180) + poly((q - 1, X - S), (138, X - S), (138 - S / 2, X), (q - 1, X))), 132


GLYPH = {"o": _o, "b": _b, "e": _e, "r": _r, "g": _g, "a": _a, "t": _t}
KERN = {"ra": -10, "rg": -10, "ob": 2, "er": 2}


def shift(d, dx, dy, k=1.0):
    """Move and scale path data made of M L A Z with absolute coordinates."""
    import re
    out = []
    for c, a in re.findall(r"([MLAZ])([^MLAZ]*)", d):
        n = [float(v) for v in a.split()]
        if c == "A":
            n = [n[0] * k, n[1] * k, n[2], n[3], n[4], n[5] * k + dx, n[6] * k + dy]
            out.append(f"A{n[0]:.2f} {n[1]:.2f} 0 {int(n[3])} {int(n[4])} {n[5]:.2f} {n[6]:.2f}")
        else:
            out.append(c + " ".join(f"{v * k + (dx if i % 2 == 0 else dy):.2f}" for i, v in enumerate(n)))
    return "".join(out)


def text(s, gap=20):
    x, d = 0, ""
    for i, ch in enumerate(s):
        g, w = GLYPH[ch]()
        d += shift(g, x, 0)
        x += w + gap + KERN.get(s[i:i + 2], 0)
    return d, x - gap
