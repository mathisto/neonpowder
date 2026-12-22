"""Sign painter's tools for Uncle Slick's: splines, blocked letters, the pig, the tins."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
from type import Word, bend, word  # noqa: E402

BOTTLE, DEEP, MOSS = "#0f3d2e", "#06211a", "#1d5a43"
GOLD, SHINE, BRASS = "#f0b330", "#ffdf85", "#c98319"
OX, BLOOD = "#7c1c1f", "#4d0e14"
BONE, SNOWSHADE = "#fbefd0", "#e6d3a3"

_n = 0


def uid():
    global _n
    _n += 1
    return f"u{_n}"


def reset():
    global _n
    _n = 0


def svg(w, h, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{body}</svg>'


def g(body, x=0, y=0, k=1, rot=0, more=""):
    return f'<g transform="translate({x:.2f} {y:.2f}) rotate({rot:.2f}) scale({k:.4f}){more}">{body}</g>'


def curve(pts, closed=True, tight=0.5):
    """A smooth path through points; a third value of 1 makes that point a corner."""
    n = len(pts)
    P = [(p[0], p[1]) for p in pts]
    corner = [len(p) > 2 and p[2] for p in pts]

    def tan(i):
        if corner[i] or (not closed and i in (0, n - 1)):
            return (0, 0)
        a, b = P[(i - 1) % n], P[(i + 1) % n]
        return ((b[0] - a[0]), (b[1] - a[1]))

    d = f"M{P[0][0]:.1f} {P[0][1]:.1f}"
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        a, b, ta, tb = P[i], P[j], tan(i), tan(j)
        L = math.dist(a, b)
        # Handles scaled to the span, so uneven points don't overshoot.
        ha = tight * 0.68 * L / (math.hypot(*ta) or 1)
        hb = tight * 0.68 * L / (math.hypot(*tb) or 1)
        d += f"C{a[0] + ta[0] * ha:.1f} {a[1] + ta[1] * ha:.1f} {b[0] - tb[0] * hb:.1f} {b[1] - tb[1] * hb:.1f} {b[0]:.1f} {b[1]:.1f}"
    return d + ("Z" if closed else "")


def path(d, fill="none", stroke=None, w=0, more=""):
    s = f' stroke="{stroke}" stroke-width="{w}" stroke-linejoin="round" stroke-linecap="round"' if stroke else ""
    return f'<path d="{d}" fill="{fill}"{s} {more}/>'


def taper(pts, w0, w1, fill, bulge=0.0, n=40):
    """A brush stroke through points: a ribbon whose width runs w0 to w1, fatter midway by `bulge`."""
    P = sample(pts, n)
    L, R = [], []
    for i, p in enumerate(P):
        a, b = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]
        t = i / (len(P) - 1)
        h = (w0 + (w1 - w0) * t + bulge * math.sin(math.pi * t)) / 2
        dx, dy = b[0] - a[0], b[1] - a[1]
        q = math.hypot(dx, dy) or 1
        L.append((p[0] - dy / q * h, p[1] + dx / q * h))
        R.append((p[0] + dy / q * h, p[1] - dx / q * h))
    pts = L + R[::-1]
    return path("M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + "Z", fill)


def sample(pts, n):
    """Points along a Catmull-Rom curve."""
    P = [pts[0], *pts, pts[-1]]
    out, m = [], len(pts) - 1
    for k in range(n + 1):
        u = k / n * m
        i = min(int(u), m - 1)
        t = u - i
        a, b, c, d = P[i], P[i + 1], P[i + 2], P[i + 3]
        out.append(tuple(0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3) for j in (0, 1)))
    return out


def spiral(cx, cy, r0, r1, a0, turns, n=30):
    return [(cx + (r0 + (r1 - r0) * i / n) * math.cos(a0 + turns * math.tau * i / n), cy + (r0 + (r1 - r0) * i / n) * math.sin(a0 + turns * math.tau * i / n)) for i in range(n + 1)]


# ---------------------------------------------------------------- letters

def set_box(w, x, y, wd, h):
    """Stretch a word to fill a box exactly."""
    kx, ky = wd / (w.x1 - w.x0), h / (w.y1 - w.y0)
    f = lambda p: (x + (p[0] - w.x0) * kx, y + (p[1] - w.y0) * ky)
    return Word([(c, [f(q) for q in p]) for c, p in w.segs])


def fit_w(w, x, y, wd):
    """Set a word to a width, its top at y."""
    k = wd / (w.x1 - w.x0)
    return set_box(w, x, y, wd, (w.y1 - w.y0) * k)


def join(*ws):
    return Word([s for w in ws for s in w.segs])


def sweep(w, dx, dy):
    """The side of a letter pushed back by (dx, dy): every edge swept into a quad, one path."""
    d, at, st = [], None, None

    def quad(a, b):
        q = [a, b, (b[0] + dx, b[1] + dy), (a[0] + dx, a[1] + dy)]
        s = sum(q[i][0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * q[i][1] for i in range(4))
        if abs(s) > 0.05:
            d.append("M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in (q if s > 0 else q[::-1])) + "Z")

    for c, p in w.segs:
        if c == "M":
            at = st = p[0]
        elif c == "Z":
            quad(at, st)
            at = st
        else:
            quad(at, p[-1])
            at = p[-1]
    return "".join(d)


def short(w):
    return "".join(c + " ".join(f"{x:.1f} {y:.1f}" for x, y in p) for c, p in w.segs)


def sign(w, face=(SHINE, GOLD, BRASS), side=OX, line=DEEP, drop=(12, 12), edge=9, glint=4, split=0.52, glintc=BONE, step=30):
    """Painted letters: outline, block shade, split-gold face, one lit edge."""
    f = bend(w, lambda x, y: (x, y), step)
    dx, dy = drop
    i, c, gr = uid(), uid(), uid()
    top, bot = w.y0, w.y1
    sw = sweep(f, dx, dy)
    o = f'<defs><path id="{i}" d="{short(w)}"/><path id="{i}w" d="{sw}"/><clipPath id="{c}"><use href="#{i}"/></clipPath></defs>'
    if edge:
        o += f'<use href="#{i}w" fill="{line}" stroke="{line}" stroke-width="{edge * 2}" stroke-linejoin="round"/>' + f'<use href="#{i}" fill="{line}" stroke="{line}" stroke-width="{edge * 2}" stroke-linejoin="round"/>'
        o += f'<use href="#{i}" transform="translate({dx} {dy})" fill="{line}" stroke="{line}" stroke-width="{edge * 2}" stroke-linejoin="round"/>'
    if dx or dy:
        o += f'<use href="#{i}w" fill="{side}"/>' + f'<use href="#{i}" transform="translate({dx} {dy})" fill="{side}"/>'
        if edge:
            o += f'<use href="#{i}" fill="{line}" stroke="{line}" stroke-width="{edge * 0.9:.1f}" stroke-linejoin="round"/>'
    if isinstance(face, str):
        o += f'<use href="#{i}" fill="{face}"/>'
    else:
        o += f'<g clip-path="url(#{c})"><rect x="{w.x0}" y="{top}" width="{w.x1 - w.x0}" height="{bot - top}" fill="{glintc}"/>'
        o += f'<g transform="translate({glint} {glint})"><use href="#{i}" fill="{face[1]}"/></g>'
        # The lower half goes a shade deeper: the sign painter's split.
        ci = uid()
        o += f'<clipPath id="{ci}"><path d="{split if isinstance(split, str) else rect(w.x0 - 9, top + (bot - top) * split, w.x1 - w.x0 + 18, bot - top)}"/></clipPath>'
        o += f'<g clip-path="url(#{ci})"><use href="#{i}" transform="translate({glint} {glint})" fill="{face[2]}"/></g></g>'
    return o


def rect(x, y, w, h):
    return f"M{x:.1f} {y:.1f}h{w:.1f}v{h:.1f}h{-w:.1f}Z"


def ellipse(cx, cy, rx, ry=None):
    ry = ry or rx
    return f"M{cx - rx:.1f} {cy:.1f}a{rx:.1f} {ry:.1f} 0 1 0 {2 * rx:.1f} 0a{rx:.1f} {ry:.1f} 0 1 0 {-2 * rx:.1f} 0Z"


def spurs(w, spans, m=0.5, s=0.075, h=0.13):
    """Tuscan points at mid-stem. spans: (x fraction range, side) picked by scanning the outline at mid height."""
    H = w.y1 - w.y0
    y = w.y0 + H * m
    f = bend(w, lambda a, b: (a, b), 4)
    xs, at, st = [], None, None
    for c, p in f.segs:
        q = p[-1] if p else st
        if c == "M":
            st = q
        elif (at[1] - y) * (q[1] - y) < 0:
            xs.append(at[0] + (q[0] - at[0]) * (y - at[1]) / (q[1] - at[1]))
        at = q
    xs = sorted(xs)
    area, at = 0, None
    first = []
    for c, p in f.segs:
        if c == "Z":
            break
        first.append(p[-1])
    area = sum(first[i][0] * first[(i + 1) % len(first)][1] - first[(i + 1) % len(first)][0] * first[i][1] for i in range(len(first)))
    out = list(w.segs)
    for n in spans:
        x, k = xs[n], (-1 if n % 2 == 0 else 1)
        a, b, t = (x - k * H * 0.05, y - H * h), (x - k * H * 0.05, y + H * h), (x + k * H * s, y)
        c1, c2 = (x, y - H * h * 0.35), (x, y + H * h * 0.35)
        seg = [("M", [a]), ("C", [(x, y - H * h * 0.7), c1, t]), ("C", [c2, (x, y + H * h * 0.7), b]), ("Z", [])]
        ar = (t[0] - a[0]) * (b[1] - a[1]) - (b[0] - a[0]) * (t[1] - a[1])
        if ar * area < 0:
            seg = [("M", [b]), ("C", [(x, y + H * h * 0.7), c2, t]), ("C", [c1, (x, y - H * h * 0.7), a]), ("Z", [])]
        out += seg
    return Word(out)


def scan(w, m=0.5):
    y = w.y0 + (w.y1 - w.y0) * m
    xs, at, st = [], None, None
    for c, p in bend(w, lambda a, b: (a, b), 4).segs:
        q = p[-1] if p else st
        if c == "M":
            st = q
        elif (at[1] - y) * (q[1] - y) < 0:
            xs.append(round(at[0] + (q[0] - at[0]) * (y - at[1]) / (q[1] - at[1])))
        at = q
    return sorted(xs)


# ---------------------------------------------------------------- the pig

PIG = [(-318, -10), (-296, -112), (-215, -178), (-90, -200), (50, -192), (150, -186), (225, -206), (292, -176), (330, -122), (372, -104),
       (430, -122, 1), (456, -70), (446, -14, 1), (392, -2), (352, 22), (300, 74), (246, 108), (262, 170), (300, 236), (322, 286, 1), (222, 288, 1),
       (196, 226), (150, 158), (60, 172), (-50, 166), (-118, 142), (-112, 196), (-78, 246), (-62, 286, 1), (-160, 288, 1), (-186, 226), (-246, 150), (-300, 78)]


def pig(line=DEEP, body=GOLD, shade=BRASS, light=SHINE, belt=BONE, beltshade=SNOWSHADE, lid=OX, lidtop="#9c2c2a", rim=GOLD, w=15, fancy=True, number=None):
    """Prudence, on her lid, going right. Origin mid-belly; about 960 wide, 700 tall."""
    c = uid()
    o = ""
    # tail, streaming
    tail = [(-290, -70), (-340, -104), (-392, -92), (-398, -48), (-358, -44), (-352, -92), (-404, -134), (-478, -128)]
    o += taper(tail, 26, 10, body, 0, 60).replace("/>", f' stroke="{line}" stroke-width="{w * 2}" stroke-linejoin="round" paint-order="stroke"/>')
    # lid
    o += path(ellipse(20, 318, 440, 62) , line, line, w * 2)
    o += path(f"M-420 292a440 62 0 0 0 880 0v26a440 62 0 0 1 -880 0Z", lid, line, w)
    o += path(ellipse(20, 292, 440, 58), lidtop, line, w)
    o += path(ellipse(20, 290, 404, 44), "none", rim, 9)
    # far legs
    far = [(120, 90), (196, 150), (236, 210), (268, 268, 1), (178, 270, 1), (140, 210), (70, 140)]
    farh = [(-230, 90), (-60, 120), (-34, 200), (0, 268, 1), (-88, 270, 1), (-120, 210), (-200, 150)]
    o += path(curve(far), shade, line, w) + path(curve(farh), shade, line, w)
    d = curve(PIG)
    o += path(d, body, line, w * 2)
    o += f'<clipPath id="{c}"><path d="{d}"/></clipPath><g clip-path="url(#{c})">'
    o += path(d, body)
    # belly in shade, back in light
    o += path(curve([(-340, 40), (-240, 92), (-90, 118), (80, 112), (190, 66), (262, 30), (330, 6), (470, -20), (480, 330), (-360, 330)]), shade)
    # the belt
    o += path(curve([(96, -230), (62, -60), (74, 90), (128, 230), (320, 330), (330, 240), (236, 100), (204, -20), (214, -140), (250, -230)]), belt)
    o += path(curve([(60, 104), (190, 70), (262, 30), (300, 60), (340, 330), (100, 330)]), beltshade)
    o += taper([(-300, -40), (-262, -124), (-180, -166), (-60, -180), (70, -176)], 6, 10, light, 16)
    o += "</g>"
    # trotters
    for x in (222, -160):
        o += path(f"M{x} 288L{x + 14} 246Q{x + 50} 262 {x + 84} 242L{x + 102} 286Z", line)
    # ham scroll: carved like a carousel animal
    if fancy:
        o += taper(spiral(-190, -6, 8, 78, 0.2, 1.42)[:-1], 9, 15, line, 6)
        o += taper([(-222, 66), (-160, 96), (-80, 86), (-14, 40)], 15, 3, line, 10)
        o += taper([(-120, 92), (-70, 60), (-50, 14)], 12, 3, line, 8)
    if number:
        n = word(number, "ultra", 400, 100)
        o += g(set_box(n, 0, 0, 100, 84).at(0, 0, 1, f'fill="{OX}"'), 92, -34, 1, -4)
    # head: ears blown back, snout, a face that expects no trouble
    o += path(curve([(268, -168), (210, -238), (110, -280), (40, -270, 1), (92, -214), (150, -160), (214, -120)]), shade, line, w)
    o += path(curve([(246, -150), (188, -190), (96, -206), (22, -178, 1), (90, -146), (160, -112), (226, -98)]), body, line, w)
    o += taper([(218, -132), (160, -156), (84, -172)], 5, 4, line, 8)
    sn = [(428, -128), (462, -112), (476, -66), (464, -20), (436, -6), (418, -30), (412, -72), (416, -112)]
    o += path(curve(sn), light, line, w)
    o += path(ellipse(446, -84, 7, 13), line) + path(ellipse(444, -42, 7, 13), line)
    o += taper([(278, -104), (300, -86), (326, -90)], 5, 5, line, 10)           # closed eye
    o += taper([(262, -132), (290, -142), (314, -136)], 4, 4, line, 6)
    o += taper([(408, 4), (366, 4), (326, -12), (312, -34)], 6, 5, line, 10)      # smile
    return o
