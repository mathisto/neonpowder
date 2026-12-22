"""Wrongfoot's drawing tools: scissors, a dying marker and a library copier, as plain functions that return SVG."""
import math
import os
import random
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
from type import bend, word  # noqa: E402

K, W, O = "#121110", "#f8f6ef", "#ff5a0a"


def P(pts, close=True):
    return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + ("Z" if close else "")


def el(d, fill="none", ink=None, w=0, join="round", extra=""):
    s = f' stroke="{ink}" stroke-width="{w}" stroke-linejoin="{join}" stroke-linecap="round"' if ink else ""
    return f'<path d="{d}" fill="{fill}"{s} {extra}/>'


def at(body, x=0, y=0, r=0, k=1, flip=False):
    sx = f"{-k if flip else k:.4f} {k:.4f}"
    return f'<g transform="translate({x:.1f} {y:.1f}) rotate({r:.2f}) scale({sx})">{body}</g>'


def move(pts, x=0, y=0, r=0, k=1, kx=None):
    c, s, kx = math.cos(math.radians(r)), math.sin(math.radians(r)), k if kx is None else kx
    return [(x + (px * kx) * c - (py * k) * s, y + (px * kx) * s + (py * k) * c) for px, py in pts]


def curve(pts, closed=False, n=9):
    """A smooth line through every point (Catmull-Rom)."""
    q = [pts[-1], *pts, pts[0], pts[1]] if closed else [pts[0], *pts, pts[-1]]
    out = []
    for i in range(1, len(q) - 2):
        a, b, c, d = q[i - 1 : i + 3]
        for j in range(n):
            t = j / n
            out.append(tuple(0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t ** 3) for m in (0, 1)))
    if not closed:
        out.append(pts[-1])
    return out


def wob(pts, amp, seed=1, wave=70.0):
    """A hand that isn't quite steady: a slow sideways drift along the line."""
    R = random.Random(seed)
    ph = [(R.uniform(0, 6.28), R.uniform(0, 6.28), R.uniform(0.7, 1.5)) for _ in range(3)]
    out, s = [], 0.0
    for i, (x, y) in enumerate(pts):
        if i:
            s += math.dist(pts[i], pts[i - 1])
        dx = sum(math.sin(s / wave * 6.28 * f * (k + 1) / 2 + a) / (k + 1) for k, (a, _, f) in enumerate(ph))
        dy = sum(math.sin(s / wave * 6.28 * f * (k + 1) / 2 + b) / (k + 1) for k, (_, b, f) in enumerate(ph))
        out.append((x + amp * dx * 0.6, y + amp * dy * 0.6))
    return out


def normals(p):
    out = []
    for i in range(len(p)):
        a, b = p[max(0, i - 1)], p[min(len(p) - 1, i + 1)]
        l = math.dist(a, b) or 1
        out.append((-(b[1] - a[1]) / l, (b[0] - a[0]) / l))
    return out


def tube(pts, ws, n=9, cap=True):
    """A limb: a curve with a width at each point, round at both ends."""
    c = curve(pts, n=n)
    wc = [ws[0]] * len(c) if len(ws) == 1 else None
    if wc is None:
        wc = []
        for i in range(len(c)):
            t = i / (len(c) - 1) * (len(ws) - 1)
            j = min(int(t), len(ws) - 2)
            u = t - j
            u = u * u * (3 - 2 * u)
            wc.append(ws[j] * (1 - u) + ws[j + 1] * u)
    N = normals(c)
    L = [(x + nx * w / 2, y + ny * w / 2) for (x, y), (nx, ny), w in zip(c, N, wc)]
    Rr = [(x - nx * w / 2, y - ny * w / 2) for (x, y), (nx, ny), w in zip(c, N, wc)]
    if not cap:
        return L + Rr[::-1]

    def arc(p, nrm, w, sgn):
        a0 = math.atan2(nrm[1], nrm[0])
        return [(p[0] + math.cos(a0 - sgn * math.pi * t / 7) * w / 2, p[1] + math.sin(a0 - sgn * math.pi * t / 7) * w / 2) for t in range(1, 7)]

    end = arc(c[-1], N[-1], wc[-1], 1)
    start = arc(c[0], (-N[0][0], -N[0][1]), wc[0], 1)
    return L + end + Rr[::-1] + start


def ink(pts, w=12, seed=1, color=K, taper=0.45, amp=2.0):
    """One marker stroke: fat in the middle, thinner where the pen landed and left, never even."""
    c = wob(curve(pts) if len(pts) > 2 else [(pts[0][0] + (pts[1][0] - pts[0][0]) * t / 8, pts[0][1] + (pts[1][1] - pts[0][1]) * t / 8) for t in range(9)], amp, seed)
    R = random.Random(seed * 7 + 1)
    a, b, m = R.uniform(0, 6), R.uniform(0, 6), len(c) - 1
    ws = []
    for i in range(len(c)):
        t = i / m
        e = taper + (1 - taper) * min(1, 5 * t, 5 * (1 - t))
        ws.append(w * e * (1 + 0.16 * math.sin(t * 9 + a) + 0.08 * math.sin(t * 23 + b)))
    N = normals(c)
    L = [(x + nx * k / 2, y + ny * k / 2) for (x, y), (nx, ny), k in zip(c, N, ws)]
    r = [(x - nx * k / 2, y - ny * k / 2) for (x, y), (nx, ny), k in zip(c, N, ws)]
    return el(P(L + r[::-1]), color, color, max(1.5, w * 0.18))


def union(parts, fill=W, w=12, color=K):
    """Shapes that touch become one shape with one ink line round it."""
    d = "".join(P(p) for p in parts)
    return el(d, color, color, w * 2) + "".join(el(P(p), fill) for p in parts)


def snip(pts, amp=3, seed=1):
    """Scissor corners, each a little off."""
    R = random.Random(seed)
    return [(x + R.uniform(-amp, amp), y + R.uniform(-amp, amp)) for x, y in pts]


def grit(x, y, w, h, n, color, seed=1, big=5):
    """Copier dirt."""
    R, d = random.Random(seed), ""
    for _ in range(n):
        a, b, s = x + R.random() * w, y + R.random() * h, big * R.random() ** 3 + 1
        d += P([(a + R.uniform(-s, s), b + R.uniform(-s, s)) for _ in range(R.choice((3, 4)))])
    return el(d, color)


def dots(name, pitch, r, color=K, angle=22, ground=None):
    g = f'<rect width="{pitch}" height="{pitch}" fill="{ground}"/>' if ground else ""
    h = pitch / 2
    c = "".join(f'<circle cx="{a}" cy="{b}" r="{r}" fill="{color}"/>' for a, b in ((h / 2, h / 2), (h * 1.5, h * 1.5)))
    return f'<pattern id="{name}" width="{pitch}" height="{pitch}" patternUnits="userSpaceOnUse" patternTransform="rotate({angle})">{g}{c}</pattern>'


# ---- the alphabet, cut from board with laundry scissors: (width, outer, holes), 260 tall -------------------------------
LET = {
    "A": (190, [(66, 2), (126, -4), (194, 256), (130, 264), (120, 214), (74, 216), (62, 262), (-2, 258)], [[(94, 92), (110, 164), (82, 166)]]),
    "B": (176, [(2, 2), (122, -2), (164, 34), (160, 98), (134, 124), (174, 160), (172, 222), (130, 262), (-2, 258)], [[(58, 52), (102, 48), (106, 96), (60, 102)], [(58, 154), (110, 150), (114, 204), (60, 210)]]),
    "C": (172, [(54, 0), (138, -4), (172, 44), (172, 94), (114, 96), (110, 62), (76, 60), (60, 92), (62, 176), (82, 204), (110, 200), (116, 164), (174, 168), (170, 222), (130, 264), (48, 258), (2, 200), (0, 56)], []),
    "D": (182, [(0, 2), (112, -4), (168, 46), (184, 130), (164, 214), (104, 264), (2, 258)], [[(60, 58), (96, 56), (120, 96), (118, 170), (92, 204), (62, 202)]]),
    "E": (158, [(0, 0), (152, -4), (156, 56), (60, 60), (62, 98), (128, 94), (132, 152), (62, 156), (60, 200), (158, 196), (154, 260), (2, 264)], []),
    "F": (154, [(0, 0), (156, -6), (150, 60), (62, 64), (62, 108), (130, 102), (126, 162), (64, 164), (68, 260), (2, 264)], []),
    "G": (186, [(58, 0), (140, -4), (182, 38), (178, 88), (120, 92), (110, 62), (78, 60), (60, 92), (62, 174), (82, 204), (118, 200), (122, 172), (94, 170), (90, 118), (186, 114), (184, 220), (138, 264), (48, 258), (2, 204), (0, 58)], []),
    "H": (180, [(2, 0), (62, 4), (64, 96), (118, 94), (116, 2), (178, -4), (182, 260), (120, 264), (120, 156), (62, 158), (64, 262), (-2, 256)], []),
    "I": (64, [(2, 2), (62, -4), (66, 260), (-2, 264)], []),
    "K": (184, [(0, 0), (60, 4), (60, 94), (112, -4), (180, 4), (120, 118), (188, 258), (118, 264), (76, 172), (62, 190), (64, 262), (-2, 258)], []),
    "L": (152, [(0, 0), (62, -4), (64, 196), (152, 190), (150, 258), (-2, 264)], []),
    "N": (182, [(0, 6), (62, -2), (120, 128), (116, 4), (178, -4), (184, 258), (124, 264), (62, 134), (66, 258), (2, 264)], []),
    "O": (188, [(56, 0), (134, -4), (184, 54), (188, 200), (138, 264), (52, 258), (0, 206), (2, 56)], [[(82, 66), (112, 64), (126, 94), (124, 172), (106, 198), (80, 194), (62, 170), (64, 92)]]),
    "P": (174, [(0, 2), (124, -4), (172, 42), (174, 120), (134, 166), (66, 170), (68, 260), (2, 264)], [[(62, 56), (102, 52), (112, 78), (104, 112), (62, 116)]]),
    "R": (188, [(0, 4), (124, -4), (172, 36), (174, 108), (140, 146), (194, 254), (122, 266), (84, 172), (62, 172), (66, 262), (2, 258)], [[(60, 54), (106, 50), (114, 76), (106, 112), (62, 116)]]),
    "S": (170, [(44, 0), (134, -4), (168, 40), (166, 84), (108, 86), (102, 58), (68, 60), (66, 88), (150, 120), (172, 160), (168, 222), (126, 264), (40, 260), (0, 214), (2, 170), (60, 168), (68, 202), (104, 200), (106, 172), (24, 142), (0, 100), (4, 40)], []),
    "T": (174, [(-2, 0), (176, 4), (172, 66), (118, 68), (124, 260), (58, 264), (58, 68), (-4, 62)], []),
    "U": (180, [(0, 2), (60, -4), (62, 178), (82, 202), (106, 198), (118, 172), (116, 2), (178, -2), (182, 206), (136, 264), (46, 260), (-2, 204)], []),
    "W": (248, [(-4, 4), (56, -4), (78, 150), (98, 58), (146, 54), (166, 148), (188, -2), (250, 6), (208, 262), (138, 264), (122, 158), (106, 264), (36, 258)], []),
    "Y": (184, [(-4, 4), (62, -4), (94, 84), (124, 0), (188, 4), (124, 156), (126, 260), (62, 264), (60, 160)], []),
    ".": (62, [(2, 200), (60, 196), (64, 258), (0, 264)], []),
    " ": (84, [], []),
}


def foot(k=1.0):
    """The sole of a left foot in scissor cuts, 160 wide, 260 tall: [sole, big toe, ... little toe]. Seen from below: big toe on the left."""
    sole = [(12, 96), (52, 80), (102, 84), (148, 108), (158, 142), (140, 178), (132, 230), (106, 262), (64, 262), (42, 236), (56, 190), (44, 158), (12, 132)]
    toes = [
        [(4, 22), (24, -2), (54, 4), (64, 36), (50, 68), (18, 76), (-2, 52)],
        [(74, 20), (92, 14), (106, 30), (100, 62), (82, 70), (70, 48)],
        [(112, 34), (128, 32), (138, 48), (130, 74), (114, 76), (106, 58)],
        [(142, 54), (156, 56), (162, 72), (152, 94), (138, 90), (134, 72)],
        [(162, 86), (174, 90), (176, 108), (164, 122), (154, 112), (154, 98)],
    ]
    return [[(x * k, y * k) for x, y in p] for p in [sole, *toes]]


def cutword(text, x, y, h, gap=14, seed=3, fill=K, rim=None, rimw=0, jolt=1.0, feet=None, squeeze=1.0, join="miter"):
    """Text in the cut alphabet, `h` tall from top `y`. '@' is a foot. Returns (svg, width). The rim goes under everything."""
    R, k, cx = random.Random(seed), h / 260, x
    top, under = "", ""
    for ch in text:
        if ch == "@":
            parts, w = foot(), 176
            r, dy = R.uniform(-5, 5) * jolt, R.uniform(-9, 9) * jolt
            pl = [move([(a - w / 2, b - 130) for a, b in p], cx + w * k / 2, y + h / 2 + dy * k, r, k) for p in parts]
            col = feet or O
        else:
            w, outer, holes = LET[ch]
            if not outer:
                cx += w * k * squeeze
                continue
            r, dy = R.uniform(-4, 4) * jolt, R.uniform(-8, 8) * jolt
            pl = [move([(a - w / 2, b - 130) for a, b in snip(p, 2.5, R.randint(0, 9999))], cx + w * k * squeeze / 2, y + h / 2 + dy * k, r, k, k * squeeze) for p in [outer, *holes]]
            col = fill
        d = "".join(P(p) for p in pl)
        if rim:
            under += el("".join(P(p) for p in (pl if ch == "@" else pl[:1])), rim, rim, rimw, join, 'stroke-miterlimit="2.4"')
            if ch == "@":
                hull = move([(a - 88, b - 130) for a, b in [(20, 10), (100, 20), (165, 90), (140, 170), (100, 240), (60, 240), (46, 170), (14, 100)]], cx + 88 * k, y + h / 2 + dy * k, r, k)
                under += el(P(hull), rim)
        top += el(d, col, extra='fill-rule="evenodd"')
        cx += w * k * (squeeze if ch != "@" else 1) + gap * k
    return under + top, cx - gap * k - x


def typed(text, x, y, size=40, color=K, anchor="l", seed=5, font="special-elite"):
    """A typewriter line that has been through the copier: a slight drift."""
    w = word(text, font, 400, size)
    w = bend(w, lambda a, b: (a + 0.5 * math.sin(b / 9 + a / 80), b + size * 0.02 * math.sin(a / 60 + seed)), size * 0.3)
    dx = {"l": 0, "m": -(w.x0 + w.x1) / 2, "r": -w.x1}[anchor]
    d = "".join(c + " ".join(f"{a:.1f} {b:.1f}" for a, b in p) for c, p in w.segs)
    return el(d, color, color, round(size * 0.018, 2), extra=f'transform="translate({x + dx:.1f} {y:.1f})"')


def slip(lines, x, y, size=34, r=-2, pad=26, color=W, inkc=K, seed=4, edge=K):
    """A typed correction, cut out and pasted on."""
    ws = max(word(t, "special-elite", 400, size).x1 for t in lines)
    w, h = ws + pad * 2, len(lines) * size * 1.25 + pad * 1.5
    box = snip([(0, 0), (w * 0.6, -4), (w, 0), (w + 4, h), (w * 0.3, h + 5), (-3, h)], 5, seed)
    body = el(P([(a + 7, b + 9) for a, b in box]), edge) + el(P(box), color, edge, 4, "miter")
    body += "".join(typed(t, pad, pad + size * (0.8 + 1.25 * i), size, inkc, seed=seed + i) for i, t in enumerate(lines))
    return at(body, x, y, r)


def svg(w, h, body, defs=""):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}"><defs>{defs}</defs>{body}</svg>'
