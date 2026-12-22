"""Spare Mug: every drawing, from one palette. python art/brands/thirdthermos/build.py"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "kit"))
import type as kit  # noqa: E402
from type import word  # noqa: E402


class Pen(kit.DecomposingRecordingPen):
    """Round dots have no on-curve point: give them one, or the kit trips over the period."""

    def qCurveTo(self, *p):
        if p[-1] is None:
            m = tuple((p[0][k] + p[-2][k]) / 2 for k in (0, 1))
            super().moveTo(m)
            p = (*p[:-1], m)
        super().qCurveTo(*p)


kit.DecomposingRecordingPen = Pen

ORANGE, BROWN, CREAM, CHEDDAR = "#c74d1b", "#35180c", "#fdedcd", "#f7ac2e"
TOAST, CRUST, SOUP, CRUMB, ICE = "#dd8f3d", "#8b4418", "#9e2d14", "#f8d796", "#d9ebec"
COCOA = "#6b3318"


def save(name, w, h, body, defs=""):
    d = f"<defs>{defs}</defs>" if defs else ""
    with open(os.path.join(HERE, name + ".svg"), "w", encoding="utf-8", newline="\n") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{d}{body}</svg>\n')


# ---------------------------------------------------------------- small tools
def rect(x, y, w, h, fill, r=0):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}"/>'


def circ(x, y, r, fill, more=""):
    return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{fill}" {more}/>'


def path(d, fill="none", stroke=None, sw=0, more=""):
    s = f' stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round"' if stroke else ""
    return f'<path d="{d}" fill="{fill}"{s} {more}/>'


def g(body, x=0, y=0, k=1, rot=0, more=""):
    return f'<g transform="translate({x} {y}) rotate({rot}) scale({k})" {more}>{body}</g>'


def poly(pts):
    return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + "Z"


def spline(P, n=24):
    """A smooth line through the points."""
    Q = [P[0], *P, P[-1]]
    out = []
    for i in range(1, len(Q) - 2):
        a, b, c, d = Q[i - 1:i + 3]
        for j in range(n):
            t = j / n
            out.append(tuple(0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t
                                    + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3) for k in (0, 1)))
    return [*out, P[-1]]


def ribbon(line, width):
    """A stroke whose width changes along it; width takes 0..1."""
    L, R, n = [], [], len(line)
    for i, (x, y) in enumerate(line):
        a, b = line[max(0, i - 1)], line[min(n - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        m = math.hypot(dx, dy) or 1
        w = width(i / (n - 1)) / 2
        L.append((x - dy / m * w, y + dx / m * w))
        R.append((x + dy / m * w, y - dx / m * w))
    return poly(L + R[::-1])


def text(s, font, wt, x, y, w, h, fill, line=None, lw=0, drop=(0, 0), track=0.0, anchor="mid"):
    """Words in a box, with a keyline and a block shadow when asked."""
    W = word(s, font, wt, 200, track)
    k = min(w / (W.x1 - W.x0), h / (W.y1 - W.y0))
    X = {"mid": x + w / 2 - k * (W.x0 + W.x1) / 2, "left": x - k * W.x0, "right": x + w - k * W.x1}[anchor]
    Y = y + h / 2 - k * (W.y0 + W.y1) / 2
    out = ""
    if line:
        st = f'fill="{line}" stroke="{line}" stroke-width="{lw / k:.1f}" stroke-linejoin="round"'
        n = max(1, int(max(map(abs, drop)) / 5))
        out += "".join(W.at(X + drop[0] * i / n, Y + drop[1] * i / n, k, st) for i in range(n, -1, -1))
    return out + W.at(X, Y, k, f'fill="{fill}"')


# ---------------------------------------------------------------- the mug
BODY = "M-50 0C-49 34 -46 66 -43 88Q-41 102 -24 105Q0 109 24 105Q41 102 43 88C46 66 49 34 50 0Z"
HANDLE = "M{0}46 20C{0}66 10 {0}90 18 {0}88 42C{0}86 66 {0}66 78 {0}44 76"


def mug(body=CREAM, line=BROWN, rim=BROWN, drink=COCOA, band=None, lw=9, hw=17, shade=None, ry=13):
    """Two handles, for two cold hands. 100 wide at the rim, 107 tall, origin at the rim's center."""
    o = "".join(path(HANDLE.format(s), "none", line, hw + 2 * lw) for s in ("-", ""))
    o += path(BODY, line, line, 2 * lw) + f'<ellipse rx="50" ry="{ry}" fill="{line}" stroke="{line}" stroke-width="{2 * lw}"/>'
    o += "".join(path(HANDLE.format(s), "none", body, hw) for s in ("-", ""))
    o += path(BODY, body)
    if shade:
        o += path("M50 0C49 34 46 66 43 88Q41 102 24 105Q12 107 4 107C22 96 28 50 28 0Z", shade)
    if band:
        o += path("M-48.6 27Q0 42 48.6 27L47 45Q0 60 -47 45Z", band)
    o += f'<ellipse rx="50" ry="{ry}" fill="{rim}"/><ellipse cy="1.5" rx="{41 if ry < 15 else 43}" ry="{ry - 5}" fill="{drink}"/>'
    return o


def cubic(*P, n=26):
    """Points along joined cubic Beziers."""
    out = [P[0]]
    for i in range(0, len(P) - 1, 3):
        a, b, c, d = P[i:i + 4]
        out += [tuple((1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * b[k] + 3 * (1 - t) * t * t * c[k] + t ** 3 * d[k] for k in (0, 1)) for t in (j / n for j in range(1, n + 1))]
    return out


def steam(x, y, h, w, fat, fill, line=None, lw=0, flip=1):
    """The S of Spare as steam, from (x, y) up: thick in the belly, round at both ends."""
    L = [(x + flip * a * w, y - b * h) for a, b in cubic((-.12, 0), (.3, .02), (.52, .16), (.46, .32), (.38, .54), (-.42, .46), (-.46, .72), (-.5, .92), (-.1, 1.05), (.34, .94))]
    W = lambda t: fat * (.42 + .58 * math.sin(math.pi * (.06 + .84 * t)) ** 1.3)
    d = ribbon(L, W) + "".join(f"M{q[0] - r:.1f} {q[1]:.1f}a{r:.1f} {r:.1f} 0 1 0 {2 * r:.1f} 0a{r:.1f} {r:.1f} 0 1 0 {-2 * r:.1f} 0Z" for q, r in ((L[0], W(0) / 2), (L[-1], W(1) / 2)))
    return (path(d, line, line, 2 * lw) if line else "") + path(d, fill, fill, 1)


def star(x, y, r, fill, n=4, thin=.16, turn=0):
    """An atomic-age twinkle."""
    p = []
    for i in range(n * 2):
        a = math.pi * i / n + turn
        q = r if i % 2 == 0 else r * thin
        p.append((x + math.sin(a) * q, y - math.cos(a) * q))
    return path(poly(p), fill)


# ---------------------------------------------------------------- the name
def u_mug(line=BROWN, lw=10, body=CHEDDAR):
    """The mug cut open, so its walls make the letter u and the cocoa sits in it."""
    out = "M-54 -4L-54 0C-52 40 -50 66 -46 84Q-41 106 -20 106L20 106Q41 106 46 84C50 66 52 40 54 0L54 -4Z"
    o = "".join(path(HANDLE.format(s), "none", line, 19 + 2 * lw) for s in ("-", "")) + path(out, line, line, 2 * lw)
    o += "".join(path(HANDLE.format(s), "none", body, 19) for s in ("-", "")) + path(out, body)
    o += path("M-21 -5L21 -5C21 30 20 48 17 60Q13 74 0 74Q-13 74 -17 60C-20 48 -21 30 -21 -5Z", line)
    return o + path("M-19 30L19 30C19 46 18 52 16 59Q12 71 0 71Q-12 71 -16 59C-18 52 -19 46 -19 32Z", ORANGE)


def name_line(fill=CREAM, line=BROWN, lw=13, drop=(9, 11), body=CHEDDAR):
    """'Spare Mug' on one line, the mug standing in for the u. Baseline at 0; returns the art and its width."""
    S, M, G = word("Spare", "oleo-script", 700, 250, .012), word("M", "oleo-script", 700, 262), word("g", "oleo-script", 700, 250)
    xm = S.x1 + 62
    xu = xm + M.x1 + 104
    xg = xu + 100 - G.x0
    parts = [(S, 0), (M, xm), (G, xg)]
    out = ""
    for i in range(3, -1, -1):
        dx, dy = drop[0] * i / 3, drop[1] * i / 3
        out += "".join(w.at(x + dx, dy, 1, f'fill="{line}" stroke="{line}" stroke-width="{2 * lw}" stroke-linejoin="round"') for w, x in parts)
        out += g(u_mug(line, lw / 1.12, line), xu + dx, -118 + dy, 1.12)
    out += "".join(w.at(x, 0, 1, f'fill="{fill}"') for w, x in parts)
    return out + g(u_mug(line, lw / 1.12, body), xu, -118, 1.12), xg + G.x1


def wordmark():
    body, w = name_line()
    k = 1.05
    save("wordmark", 1872, 312, f'<g transform="translate({936 - k * 1.16 * w / 2 - 4:.1f} 214) scale({k * 1.16:.4f} {k})">{body}</g>')


BREAD = "M-104 -70C-128 -96 -112 -140 -66 -140L66 -140C112 -140 128 -96 104 -70L104 112Q104 134 82 134L-82 134Q-104 134 -104 112Z"


def badge_art():
    """A slice of toast with the mug on it."""
    o = path(BREAD, BROWN, BROWN, 32) + path(BREAD, TOAST, TOAST, 14) + g(path(BREAD, CREAM), 0, 1, .89)
    o += steam(0, 4, 104, 84, 34, ORANGE)
    return o + g(mug(ORANGE, BROWN, BROWN, CHEDDAR, lw=9, hw=17), 0, 14, .86)


def badge():
    save("badge", 312, 312, g(badge_art(), 156, 158, .98))


def lockup():
    o = g(badge_art(), 150, 158, .95)
    o += text("Spare", "oleo-script", 700, 306, 15, 500, 168, CREAM, BROWN, 24, (7, 9), .01)
    o += text("Mug", "oleo-script", 700, 486, 149, 440, 139, CHEDDAR, BROWN, 24, (7, 9), .01)
    save("lockup", 936, 312, o)


# ---------------------------------------------------------------- the cloth
def toast_half(fill=CREAM, crust=TOAST, line=BROWN):
    """Half a sandwich, cut corner to corner."""
    d = "M-46 34L-46 -30Q-46 -50 -31 -36L42 32Q54 44 36 44L-36 44Q-46 44 -46 34Z"
    return path(d, line, line, 14) + path(d, crust) + path("M-34 28L-34 -16L22 34L-28 34Q-34 34 -34 28Z", fill)


def pattern():
    """Mugs and toast on a diner check; one mug in the repeat is the spare."""
    o = rect(0, 0, 624, 312, ORANGE)
    for i in range(4):
        for j in range(2):
            if (i + j) % 2:
                o += rect(i * 156, j * 156, 156, 156, "#b5411a")
    for i in range(4):
        for j in range(2):
            x, y = i * 156 + 78, j * 156 + 78
            if (i + j) % 2 == 0:
                spare = (i, j) == (2, 0)
                o += g(mug(CHEDDAR if spare else CREAM, BROWN, BROWN, ORANGE if spare else COCOA, lw=9, hw=17), x, y - 38, .745)
            else:
                o += g(toast_half(CHEDDAR if j else CREAM), x, y, .98, 180 if (i // 2 + j) % 2 else 0)
    for x in (0, 156, 312, 468, 624):
        for y in (0, 156, 312):
            o += star(x, y, 22, CREAM, 4, .3)
    save("pattern", 624, 312, o)


# ---------------------------------------------------------------- people and trees
def rider(jacket=ORANGE, pants=BROWN, hat=CHEDDAR, board=SOUP, skin="#c98a5b", arms=1):
    """A snowboarder, crouched, facing right; about 90 tall, board at y = 0."""
    o = path("M-46 -7Q-40 0 -28 0L30 0Q42 0 48 -8", "none", board, 9)
    o += path("M-20 -6L-24 -26L-4 -40M20 -6L22 -26L2 -40", "none", pants, 15)
    o += path("M-2 -38L8 -66", "none", jacket, 24)
    o += path("M4 -62L-26 -58L-40 -70M10 -62L34 -52L48 -62" if arms else "M4 -62L-18 -80L-24 -98M10 -62L30 -78L38 -96", "none", jacket, 10)
    return o + circ(15, -84, 11, skin) + path("M3 -86Q5 -101 18 -99Q29 -96 27 -84Z", hat) + circ(11, -101, 5, CREAM)


def pine(x, y, h, fill=BROWN, snow=None):
    o = ""
    for i, (a, b, w) in enumerate(((.0, .46, .22), (.22, .72, .32), (.46, 1, .42))):
        o += path(f"M{x} {y - h * (1 - a):.1f}L{x + w * h:.1f} {y - h * (1 - b):.1f}L{x - w * h:.1f} {y - h * (1 - b):.1f}Z", fill)
        if snow:
            o += path(f"M{x} {y - h * (1 - a) - 2:.1f}L{x + w * h * .42:.1f} {y - h * (1 - a - (b - a) * .42):.1f}L{x} {y - h * (1 - a - (b - a) * .3):.1f}L{x - w * h * .42:.1f} {y - h * (1 - a - (b - a) * .42):.1f}Z", snow, snow, 2)
    return o


# ---------------------------------------------------------------- billboard A: crusts are load-bearing
def strand(a, b, sag, fat, thin, fill, da=(0, 1), db=(0, 1), p=6):
    """Cheese from a to b: wide where it leaves the bread (along da and db), thin in the air."""
    up, dn = [], []
    for i in range(81):
        t = i / 80
        x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + sag * 4 * t * (1 - t)
        e = abs(2 * t - 1) ** p
        w = (thin + (fat - thin) * e) / 2
        d = da if t < .5 else db
        n = (0, 1) if abs(b[0] - a[0]) > abs(b[1] - a[1]) else (1, 0)
        q = [n[k] + (d[k] - n[k]) * e for k in (0, 1)]
        up.append((x - q[0] * w, y - q[1] * w))
        dn.append((x + q[0] * w, y + q[1] * w))
    return path(poly(up + dn[::-1]), fill)


SLOPE = (96, 96), (0.5525, 0.8335)                          # the cut: apex and direction down it


def on_cut(s, o):
    """A point s down the cut and o out from the bread's face."""
    (ax, ay), (ux, uy) = SLOPE
    return ax + ux * s + uy * o, ay + uy * s - ux * o


def sandwich(n):
    """Half a sandwich stood on its crust like a mountain: the slope is the cut side."""
    band = lambda o0, o1, fill, s0=0: path(poly([on_cut(s0, o0), on_cut(1400, o0), on_cut(1400, o1), on_cut(s0, o1)]), fill)
    face = lambda i: poly([on_cut(i * 1.9, -i * .2), on_cut(1500, -i * .2), (96 + i, 1500), (96 + i, 96 + i * 2.2)])
    o = path(poly([on_cut(0, 158), on_cut(1400, 158), (96, 1300), (96, 96)]), BROWN, BROWN, 56)
    o += path(poly([on_cut(0, 150), on_cut(1400, 150), on_cut(1400, 0), on_cut(0, 0)]), CRUST, CRUST, 26)
    o += band(0, 56, CRUMB, 14) + band(106, 158, CRUMB, 14) + band(50, 112, CHEDDAR, -8)
    for i in range(24):
        q = (14 + i * 7 % 26) if i % 2 else (124 + i * 5 % 24)
        x, y = on_cut(60 + i * 46, q)
        o += f'<ellipse cx="{x:.0f}" cy="{y:.0f}" rx="{8 + i % 4 * 3}" ry="{5 + i % 3}" transform="rotate(56 {x:.0f} {y:.0f})" fill="{TOAST}"/>'
    o += path(face(0), CRUST, CRUST, 26) + path(face(34), TOAST, TOAST, 20)
    for i in range(3 if n == 0 else 4):
        x, y = on_cut(330 + i * 190, -52)
        o += path(f"M{x:.0f} {y:.0f}L170 {y + (x - 170) * .5:.0f}", "none", CRUST, 36)
    return o


def chair(x, y, k, who, c=TOAST):
    o = path("M0 0L0 40M-52 128L-52 40L52 40L52 128", "none", c, 8) + rect(-17, -13, 34, 20, c, 7)
    return g(o + who + path("M-58 128L58 128", "none", c, 14), x, y, k)


def sitter(x, jacket, hat, board=None):
    o = path(f"M{x} 122L{x} 98", "none", jacket, 32) + circ(x, 66, 15, "#c98a5b") + path(f"M{x - 17} 64Q{x - 16} 44 {x} 44Q{x + 16} 44 {x + 17} 64Z", hat) + circ(x, 42, 7, CREAM)
    o += path(f"M{x - 7} 134L{x - 5} 160M{x + 9} 134L{x + 11} 160", "none", CRUST, 13)
    if board:
        o += path(f"M{x - 34} 172L{x + 36} 164", "none", board, 11)
    return o


def billboard_a():
    o = rect(0, 0, 2048, 1024, BROWN)
    for x, y, r in ((420, 90, 40), (1700, 60, 26), (560, 330, 22), (1530, 330, 34), (1010, 40, 20), (330, 40, 16)):
        o += star(x, y, r, ORANGE, 4, .2)
    DROP = 70                                               # the right half stands lower, so the lift climbs
    right = lambda s: (lambda q: (2048 - q[0], q[1] + DROP))(on_cut(s, 81))
    o += sandwich(0) + f'<g transform="translate(2048 {DROP}) scale(-1 1)">{sandwich(1)}</g>'
    da, db = SLOPE[1], (-SLOPE[1][0], SLOPE[1][1])
    at = []
    for s0, s1, sag, fat, thin in ((520, 520, 66, 330, 26), (872, 830, 44, 250, 20), (1040, 1000, 24, 160, 26)):
        a, b = on_cut(s0, 81), right(s1)
        o += strand(a, b, sag, fat, thin, CHEDDAR, da, db)
        at.append(lambda x, a=a, b=b, sag=sag: a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]) + sag * 4 * (x - a[0]) / (b[0] - a[0]) * (1 - (x - a[0]) / (b[0] - a[0])))
    for x, k, h in ((1090, 34, 92), (985, 24, 52)):         # a drip or two
        y = at[1](x)
        o += path(f"M{x - 60} {y - 4:.0f}Q{x - k / 2} {y + 8:.0f} {x - k / 2} {y + h - k:.0f}A{k / 2} {k / 2} 0 0 0 {x + k / 2} {y + h - k:.0f}Q{x + k / 2} {y + 8:.0f} {x + 60} {y - 4:.0f}Z", CHEDDAR)
    o += chair(880, at[0](880) + 4, 1.3, sitter(-26, ORANGE, CREAM) + sitter(26, CREAM, ORANGE, ORANGE))
    o += chair(1190, at[0](1190) + 4, 1.3, sitter(0, SOUP, CHEDDAR, CREAM))
    o += text("Crusts are", "oleo-script", 700, 600, 44, 848, 218, CREAM, SOUP, 14, (6, 8))
    o += text("load-bearing.", "oleo-script", 700, 540, 246, 968, 208, CREAM, SOUP, 14, (6, 8))
    nm, w = name_line(drop=(4, 5))
    o += g(nm, 158, 956, .285)
    save("billboard-a", 2048, 1024, o)


# ---------------------------------------------------------------- billboard B: coldest person goes first
def icicles(x0, x1, y, long, n, fill=ICE, seed=1):
    d, w = f"M{x0} {y}", (x1 - x0) / n
    for i in range(n):
        h = long * (.45 + .55 * abs(math.sin(i * 2.4 + seed)))
        d += f"L{x0 + w * (i + .5):.0f} {y + h:.0f}L{x0 + w * (i + 1):.0f} {y + (6 if i < n - 1 else 0)}"
    return path(d + "Z", fill, fill, 6)


def drift(x0, x1, y, h, n, fill=CREAM):
    """Snow lying on something: a lumpy top and a lumpier bottom."""
    w = (x1 - x0) / n
    d = f"M{x0} {y}Q{(x0 + x1) / 2} {y - h * 2} {x1} {y}"
    for i in range(n):
        d += f"q{-w * .1:.0f} {h * (.5 + .5 * ((i * 7) % 3)):.0f} {-w / 2:.0f} {h * .34:.0f}t{-w / 2:.0f} {-h * .34:.0f}"
    return path(d + "Z", fill, fill, 14)


def patient(x, y, k, hat):
    """Somebody warmer, waiting."""
    c = "#a43a15"
    o = path("M-150 620L-150 250Q-140 130 0 124Q140 130 150 250L150 620Z", c) + circ(0, 20, 92, c)
    o += path("M-98 6Q-96 -104 0 -106Q96 -104 98 6Z", c) + (circ(0, -122, 32, c) if hat else path("M-96 -4L-170 14L-96 26Z", c))
    return g(o, x, y, k)


def frozen():
    """The coldest person: snow on everything that sticks out. Origin between the eyes."""
    o = path("M-330 800L-318 420Q-300 236 -120 210L120 210Q300 236 318 420L330 800Z", SOUP, BROWN, 22)
    o += circ(0, 40, 164, "#c3d6d4", f'stroke="{BROWN}" stroke-width="22"')
    o += path("M-172 118Q0 186 172 118L186 232Q0 306 -186 232Z", CHEDDAR, BROWN, 20)          # scarf
    o += icicles(-150, 150, 262, 84, 7)
    o += path("M-178 -34Q-184 -216 0 -220Q184 -216 178 -34Z", CHEDDAR, BROWN, 22) + circ(0, -240, 54, CREAM, f'stroke="{BROWN}" stroke-width="20"')
    o += path("M-192 -84Q0 -128 192 -84L192 -18Q0 -62 -192 -18Z", CREAM, BROWN, 20)
    o += path("M-160 -12Q0 -50 160 -12Q176 60 128 96Q70 116 36 78Q0 50 -36 78Q-70 116 -128 96Q-176 60 -160 -12Z", BROWN, CREAM, 20)
    for x in (-88, 88):                                     # it can see the mug
        o += g(mug(CHEDDAR, BROWN, SOUP, ORANGE, lw=0, hw=16), x, 14, .56)
    o += icicles(-184, 184, -34, 58, 11, seed=2)
    o += drift(-120, 120, -168, 34, 3)
    o += drift(-322, -150, 268, 40, 3) + drift(150, 322, 268, 40, 3)
    o += icicles(-344, -262, 400, 100, 3, seed=4) + icicles(262, 344, 400, 100, 3, seed=1)
    return o


def mitten(flip):
    o = path("M-40 -30L-92 -58", "none", BROWN, 76) + path("M-40 -30L-92 -58", "none", CREAM, 40)
    o += path("M4 -96C50 -100 84 -66 84 -14L84 62C84 104 50 116 12 112C-34 108 -56 80 -56 34L-56 -30C-56 -70 -36 -92 4 -96Z", CREAM, BROWN, 20)
    o += path("M-54 -36L-40 -30", "none", CREAM, 38) + path("M-6 -46L44 -34M-10 -2L44 4M-10 42L42 42", "none", ICE, 14)
    return f'<g transform="scale({flip} 1)">{o}</g>'


def billboard_b():
    o = rect(0, 0, 2048, 1024, ORANGE)
    o += patient(1815, 330, 1.05, True) + patient(2010, 430, .95, False) + patient(1150, 440, .92, True)
    X = 1475
    o += g(frozen(), X, 330, 1.02)
    o += path(f"M{X - 306} 700Q{X - 400} 800 {X - 330} 850M{X + 306} 700Q{X + 400} 800 {X + 330} 850", "none", BROWN, 144)
    o += path(f"M{X - 306} 700Q{X - 400} 800 {X - 330} 850M{X + 306} 700Q{X + 400} 800 {X + 330} 850", "none", SOUP, 104)
    o += g(mug(CHEDDAR, BROWN, BROWN, COCOA, lw=6.5, hw=17, shade="#e8952a"), X, 640, 3.15)
    o += steam(X, 646, 168, 150, 54, CREAM, BROWN, 10) + f'<ellipse cx="{X}" cy="662" rx="96" ry="9" fill="{COCOA}"/>'
    o += g(mitten(1), X + 262, 772, .86, -8) + g(mitten(-1), X - 262, 772, .86, 8)
    o += rect(0, 958, 2048, 66, BROWN) + rect(0, 946, 2048, 14, CREAM)
    o += text("Coldest", "oleo-script", 700, 84, 54, 900, 266, CREAM, BROWN, 26, (12, 15), anchor="left")
    o += text("person goes", "oleo-script", 700, 84, 330, 930, 232, CREAM, BROWN, 26, (12, 15), anchor="left")
    o += text("first.", "oleo-script", 700, 84, 560, 900, 226, CHEDDAR, BROWN, 26, (12, 15), anchor="left")
    nm, w = name_line(drop=(5, 6))
    o += g(nm, 92, 902, .36)
    o += text("THE LINE IS REARRANGED BY TEMPERATURE. PLEASE DO NOT TAKE OFF A GLOVE TO GET AHEAD.", "jost", 700, 92, 976, 1864, 30, CREAM, track=.06, anchor="left")
    save("billboard-b", 2048, 1024, o)


# ---------------------------------------------------------------- the poster: all runs end here
def hut(x, y, k):
    o = path("M-56 0L0 -92L56 0Z", CHEDDAR, BROWN, 14) + rect(-15, -36, 30, 36, BROWN, 4)
    o += path("M-66 6L0 -102L66 6", "none", CREAM, 15) + rect(-8, -28, 16, 16, CREAM)
    return g(o, x, y, k)


def poster():
    CX, CY, K = 512, 985, 4.6
    o = rect(0, 0, 1024, 1536, "#82300f")
    for r, c in ((1000, "#963812"), (790, "#ab4115"), (590, "#c04c1a"), (400, "#d65e22")):
        o += circ(CX, CY, r, c)
    for x, y, r in ((130, 130, 48), (880, 120, 34), (330, 200, 22), (930, 440, 40), (84, 420, 22), (800, 330, 18), (90, 720, 32), (250, 70, 16), (330, 700, 18)):
        o += star(x, y, r, CREAM, 4, .18)
    L = cubic((490, 1012), (480, 770), (868, 880), (858, 706), (848, 560), (196, 626), (196, 440), (196, 290), (640, 384), (664, 236), (676, 165), (600, 130), (520, 104), n=140)
    n = len(L)
    W = lambda t: (186 * (1 - t) ** .95 + 26) * min(1, .72 + t * 2.6)
    def side(t, q):
        u = min(n - 3, max(1, t * (n - 1)))
        i, f = int(u), u % 1
        (x, y), (a, b), (c, d) = (tuple(L[i + j][k] * (1 - f) + L[i + j + 1][k] * f for k in (0, 1)) for j in (0, -1, 1))
        m = math.hypot(c - a, d - b)
        return x - (d - b) / m * q * W(t) / 2, y + (c - a) / m * q * W(t) / 2
    o += g(mug(CREAM, BROWN, ORANGE, COCOA, lw=4.4, hw=16, shade=CRUMB, ry=20), CX, CY, K)
    # trees beyond the run stand behind it, those on the near side in front
    trees = [(t, q, h) for t, q, h in ((.2, 1.14, .95), (.255, 1.1, 1.2), (.3, 1.16, .85), (.35, 1.14, 1), (.41, 1.2, .8), (.36, -1.1, .85), (.42, -1.12, 1.1), (.47, -1.14, .85), (.55, 1.24, 1.15), (.6, 1.3, .9), (.65, 1.3, 1.1), (.72, -1.3, .9), (.77, -1.3, 1.2), (.81, -1.35, .9), (.88, 1.6, 1.1))]
    placed = sorted((side(t, q)[1], side(t, q)[0], h * (128 * (1 - t) + 30), t, q) for t, q, h in trees)
    behind = lambda y, t: y < L[int(t * (n - 1))][1] + 8
    tree = lambda x, y, h: pine(round(x), round(y) + 10, h, BROWN, CREAM)
    o += "".join(tree(x, y, h) for y, x, h, t, q in placed if behind(y, t))
    under = [(x + 4, y + (8 + 18 * (1 - i / n)) * min(1, max(0, i - 40) / 60)) for i, (x, y) in enumerate(L)]
    o += path(ribbon(under, W), CHEDDAR) + path(ribbon(L, W), CREAM)
    o += f'<ellipse cx="491" cy="1012" rx="77" ry="20" fill="{CREAM}"/>'
    for ph, am in ((0, .5), (1.9, .42), (3.7, .46)):        # tracks
        T = [side(i / 380 * .89 + .07, am * math.sin(i / 380 * 21 * (1 + i / 580) + ph)) for i in range(381)]
        o += path(ribbon(T, lambda t: 8 * (1 - t) + 2), "#efcf95")
    o += "".join(tree(x, y, h) for y, x, h, t, q in placed if not behind(y, t))
    for t, q, a, cols in ((.135, .0, 1, (ORANGE, BROWN, CHEDDAR, SOUP)), (.29, -.3, 0, (SOUP, BROWN, ORANGE, CHEDDAR)), (.46, .2, 1, (BROWN, SOUP, ORANGE, ORANGE)), (.6, -.2, 1, (ORANGE, BROWN, BROWN, SOUP)), (.75, .1, 0, (SOUP, BROWN, ORANGE, ORANGE))):
        x, y = side(t, q)
        i = int(t * n)
        dx = L[i - 1][0] - L[i + 1][0]
        k = 1.16 * (1 - t) + .16
        o += f'<g transform="translate({x:.0f} {y:.0f}) rotate({8 if dx > 0 else -8}) scale({k if dx > 0 else -k:.2f} {k:.2f})">{rider(*cols, arms=a)}</g>'
    o += hut(512, 116, .72)
    save("poster", 1024, 1536, o + poster_front())


def marshmallow(x, y, k, rot):
    o = rect(-30, -24, 60, 46, CREAM, 14)[:-2] + f' stroke="{BROWN}" stroke-width="10"/>' + rect(-30, -24, 60, 46, CRUMB, 14)
    return g(o + f'<ellipse cy="-14" rx="30" ry="13" fill="#ffffff"/>', x, y, k, rot)


def poster_front():
    """Somebody has already finished, and is on a marshmallow."""
    o = marshmallow(362, 1010, 1.2, -6) + g(sitter(0, SOUP, CHEDDAR) + path("M-12 104L-34 92M12 104L36 90", "none", SOUP, 11), 362, 862, .98, -4)
    o += marshmallow(652, 1012, .95, 8) + marshmallow(604, 1040, .72, -10)
    o += text("All runs", "oleo-script", 700, 314, 1100, 380, 142, ORANGE, BROWN, 12, (5, 6))
    o += text("end here.", "oleo-script", 700, 310, 1238, 390, 142, ORANGE, BROWN, 12, (5, 6))
    o += rect(0, 1452, 1024, 84, BROWN) + rect(0, 1440, 1024, 12, CHEDDAR)
    nm, w = name_line(line=BROWN, drop=(0, 0))
    return o + g(nm, 512 - w * .15, 1512, .3)


# ---------------------------------------------------------------- the team board: a sandwich, pulled apart
def deck():
    o = rect(0, 0, 304, 1560, BROWN)
    A, B = 424, 1196                                        # the two cut edges, at the left rail
    top, bot = lambda x: A + 74 - x * .22, lambda x: B - 74 - x * .22
    for x, f, thin in ((44, 190, 58), (262, 190, 64)):
        o += strand((x, top(x)), (x, bot(x)), 0, f, thin, CHEDDAR, (1, -.22), (1, -.22), 7)
    for y, d, h, k in ((top(152), 1, 250, 52), (bot(152), -1, 170, 60)):    # the middle one has let go
        e = y + d * h
        o += path(f"M52 {y + 22 - d * 12:.0f}C{146 - k / 2:.0f} {y + d * 50:.0f} {138 - k / 2:.0f} {y + d * 90:.0f} {152 - k / 2} {e:.0f}A{k / 2} {k / 2} 0 0 {1 if d < 0 else 0} {152 + k / 2} {e:.0f}C{166 + k / 2:.0f} {y + d * 90:.0f} {158 + k / 2:.0f} {y + d * 50:.0f} 252 {y - 22 - d * 12:.0f}Z", CHEDDAR)

    def slab(y0, d):
        """The cut edge, from the toasted face (y0 at the left rail) in to the cheese."""
        q = lambda a, b, c: path(f"M-10 {y0 + a * d + 2.2:.1f}L314 {y0 + a * d - 69:.1f}L314 {y0 + b * d - 69:.1f}L-10 {y0 + b * d + 2.2:.1f}Z", c)
        holes = "".join(f'<ellipse cx="{x}" cy="{y0 + d * (20 + i * 13 % 26) - x * .22:.0f}" rx="{8 + i % 3 * 3}" ry="6" fill="{TOAST}"/>' for i, x in enumerate(range(24, 304, 43)))
        return q(-2, 58, CRUMB) + holes + q(56, 100, CHEDDAR) + q(-16, 0, CRUST)
    o += path(f"M-10 -10L314 -10L314 {A - 69}L-10 {A + 2}Z", TOAST) + slab(A, 1)
    o += path(f"M-10 1570L314 1570L314 {B - 69}L-10 {B + 2}Z", TOAST) + slab(B, -1)
    o += g(steam(0, 6, 112, 90, 38, CRUST) + mug(CRUST, CRUST, CRUST, TOAST, lw=1, hw=19), 150, 214, 1.08)
    o += text("Spare", "oleo-script", 700, 28, 1228, 248, 126, CREAM, BROWN, 20, (5, 7))
    o += text("Mug", "oleo-script", 700, 62, 1336, 210, 112, CHEDDAR, BROWN, 20, (5, 7))
    save("deck", 304, 1560, o)


if __name__ == "__main__":
    for draw in (wordmark, badge, lockup, pattern, billboard_a, billboard_b, poster, deck):
        draw()
