"""Draw everything Whom prints. python art/brands/murk/build.py [piece ...]"""
import math
import os
import sys
import zlib

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(1, os.path.join(HERE, "..", "kit"))
from optics import (Grid, Mirror, bands, capsule, contour, d_of, inflate, path, poly, reflect, smax, smin, spline)
import importlib.util

_s = importlib.util.spec_from_file_location("lettering", os.path.join(HERE, "..", "kit", "type.py"))
lettering = importlib.util.module_from_spec(_s)
_s.loader.exec_module(lettering)

BLACK, CLOTH, PIT = "#050507", "#0b0b0f", "#1b1d24"
STEEL, SILVER, WHITE = "#737b88", "#c3c9d2", "#f6f8fa"
OIL = ["#2b1460", "#5a2fb4", "#3f63c8", "#1f9f9c", "#5fdc98", "#c9f5bd"]

#  what a letter sees: snow below, a black tree line with the oil just over it, bright sky, dark zenith
CHROME = [(-9, STEEL), (-.95, SILVER), (-.72, WHITE), (-.46, SILVER), (-.24, STEEL), (-.125, BLACK),
          (-.045, OIL[1]), (-.01, OIL[3]), (.02, OIL[4]), (.05, WHITE), (.46, SILVER), (.70, STEEL), (.80, SILVER), (.93, WHITE)]


def svg(w, h, body, defs=""):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">' + (f"<defs>{defs}</defs>" if defs else "") + body + "</svg>\n"


def save(name, w, h, body, defs=""):
    s = svg(w, h, body, defs)
    with open(os.path.join(HERE, name + ".svg"), "w", encoding="utf-8", newline="\n") as f:
        f.write(s)
    print(f"{name:12} {len(s) / 1e3:6.0f} kB")


# ---------- the goggle: one outline, used for the O, the mark and every lens ----------
LENS = [(0, -100), (110, -98), (196, -78), (236, -24), (232, 40), (196, 88), (132, 104), (70, 92), (30, 58), (0, 48)]


def lens(cx, cy, k=1.0, ky=None):
    ky = ky or k
    r = LENS + [(-x, y) for x, y in LENS[-2:0:-1]]
    return [(cx + x * k, cy + y * ky) for x, y in spline(r, 10)]


# ---------- the name: capsule strokes that flow together like solder, cut flat top and bottom ----------
def letter(g, ch, x, y, w, h, r):
    """One letter in the box x, y, w, h with strokes 2r thick, as a distance field."""
    web = h * .22
    if ch == "O":
        d = poly(g, lens(x + w / 2, y + h * .497, w / 474, h / 204))
        return np.abs(d + r * .92) - r * .92
    if ch == "H":
        s = [((x + r, y - h), (x + r, y + 2 * h)), ((x + w - r, y - h), (x + w - r, y + 2 * h)), ((x + r, y + h / 2), (x + w - r, y + h / 2))]
    else:
        up = lambda v: y + v * h if ch == "W" else y + h - v * h
        q = [(r * .95, -.06), (w * .285, 1.0), (w * .5, .10), (w * .715, 1.0), (w - r * .95, -.06)]
        q = [(x + a, up(b)) for a, b in q]
        s = [(q[j], q[j + 1]) for j in range(4)]
    d = None
    for a, b in s:
        c = capsule(g, a, b, r * (.94 if ch in "WM" else 1))
        d = c if d is None else smin(d, c, web)
    return smax(d, np.abs(g.Y - y - h / 2) - h / 2, h * .10)


def letters(g, x, y, h):
    """WHOM from x, its caps from y to y + h. Returns the distance field and the width."""
    f, at = np.full(g.X.shape, 1e6), x
    for ch, wide in zip("WHOM", (1.702, 1.26, 2.24, 1.702)):
        f, at = np.minimum(f, letter(g, ch, at, y, wide * h, h, h * .158)), at + (wide + .20) * h
    return f, at - .20 * h - x


def settle(s, ok, rounds=7):
    """The slope at a rim is guesswork: carry the last good value outward instead."""
    s, ok = np.where(ok, s, 0), ok.astype(float)
    for _ in range(rounds):
        p, q = np.pad(s * ok, 1), np.pad(ok, 1)
        near = lambda a: sum(a[1 + j:a.shape[0] - 1 + j, 1 + i:a.shape[1] - 1 + i] for j in (-1, 0, 1) for i in (-1, 0, 1))
        n = near(q)
        s = np.where(ok > 0, s, near(p) / np.maximum(n, 1))
        ok = np.maximum(ok, n > 0)
    for _ in range(3):      # and take the stair-steps out
        q = np.pad(s, 1, mode="edge")
        s = (q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:] + 2 * s) / 6
    return s


def poured(g, sdf, ramp=CHROME, turn=.5, k=1.25, rim=None, lift=0.0):
    z = inflate(g, sdf)
    s = settle(reflect(g, z, k, turn), sdf < -2.3 * g.step) + lift
    edge = contour(g, -sdf)
    ident = f"c{zlib.crc32(d_of(edge).encode())}"
    out = path(contour(g, rim - sdf), BLACK) if rim else ""
    out += path(edge, ramp[0][1])
    return out + f'<g clip-path="url(#{ident})">' + bands(g, s, ramp[1:]) + "</g>", f'<clipPath id="{ident}"><path d="{d_of(edge)}" clip-rule="evenodd"/></clipPath>'


_name = {}


def name_body():
    """The name on its own 1872 x 312 field."""
    if not _name:
        g, h = Grid(0, 0, 1872, 312, 2), 236
        _, w = letters(Grid(0, 0, 10, 10, 5), 0, 0, h)
        f, w = letters(g, (1872 - w) / 2, (312 - h) / 2, h)
        _name["is"] = poured(g, f, rim=16)
    return _name["is"]


def sign(x, y, w):
    """The name set small somewhere: x, y is the letters' own top left, w their width."""
    body, d = name_body()
    k = w / 1771
    return f'<g transform="translate({x - 50.5 * k:.1f} {y - 38 * k:.1f}) scale({k:.4f})">{body}</g>', d


def wordmark():
    save("wordmark", 1872, 312, *name_body())


def pts(p):
    return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in p) + "z"


# ---------- what the lens sees: a groomed run, a ridge, an evening sky with oil on it, and you ----------
def scene(M, person="stand", groove=1.15):
    """The world as Mirror M shows it, painted back to front."""
    out = []
    # a line of level elevation comes back round to the lens's edge, so each coat closes on itself
    ring = lambda el: pts([M(az, el) for az in np.linspace(-179.5, 179.5, 180)])
    out.append(f'<path d="{ring(-2)}" fill="{WHITE}"/><path d="{ring(2)}" fill="{WHITE}"/>')
    for el, col in [(12, OIL[5]), (17, OIL[4]), (24, OIL[3]), (32, OIL[2]), (41, OIL[1]), (52, OIL[0]), (66, BLACK)]:
        out.append(f'<path d="{ring(el)}" fill="{col}"/>')
    # mountains: lit faces and shaded ones off each summit
    peaks = [(-150, 17, 30), (-112, 27, 34), (-74, 19, 26), (-46, 29, 28), (-17, 17, 20), (14, 23, 22), (42, 33, 30), (76, 20, 26), (108, 28, 34), (150, 18, 30)]
    for az, h, w in peaks:
        L = lambda a, e: M(az + a, max(-1, e))
        edge = lambda pa, pb, n=8: [L(pa[0] + (pb[0] - pa[0]) * i / n, pa[1] + (pb[1] - pa[1]) * i / n) for i in range(n + 1)]
        out.append(f'<path d="{pts(edge((-w, -1), (0, h)) + edge((0, h), (w, -1)) + edge((w, -1), (-w, -1)))}" fill="{BLACK}"/>')
        out.append(f'<path d="{pts(edge((0, h), (-w * .62, h * .36)) + edge((-w * .62, h * .36), (-w * .34, h * .44), 3) + edge((-w * .34, h * .44), (-w * .26, h * .2), 3) + edge((-w * .26, h * .2), (-w * .04, h * .46), 3))}" fill="{SILVER}"/>')
    # the piste: grooves run past the viewer's boots and away behind them
    def strip(x0, x1):
        th = np.radians(np.concatenate([np.linspace(.4, 20, 12), np.linspace(24, 156, 34), np.linspace(160, 179.4, 8)]))
        side = lambda x: [M.ground(x, abs(x) / math.tan(t)) for t in th]
        out.append(f'<path d="{pts(side(x0) + side(x1)[::-1])}" fill="{BLACK}"/>')
    out.append(f'<path d="{ring(-1)}" fill="{WHITE}"/>')
    n = 14
    for i in range(-n, n):
        strip((i + .25) * groove, (i + .75) * groove)
    if person:
        out.append(viewer(M, person))
    return "".join(out)


def viewer(M, pose, dist=1.5, slim=.74, tall=1.32):
    """You, drawn flat a few steps off and then bent by the glass with everything else."""
    g = Grid(-1.3, -.1, 1.3, 2.6, .02)      # meters; y is height above the snow
    cap = lambda a, b, r, r2=None: capsule(g, a, b, r, r2)
    d = cap((0, 1.02), (0, 1.36), .23, .25)
    for q in (cap((-.12, .95), (-.23, .5), .15, .12), cap((-.23, .5), (-.25, .1), .12, .11), cap((.12, .95), (.23, .5), .15, .12), cap((.23, .5), (.25, .1), .12, .11),
              cap((-.22, 1.42), (-.40, 1.10), .10), cap((-.40, 1.10), (-.47, .80), .09)):
        d = smin(d, q, .10)
    arm = [((.26, 1.42), (.55, 1.62)), ((.55, 1.62), (.50, 2.02))] if pose == "wave" else [((.22, 1.42), (.40, 1.10)), ((.40, 1.10), (.47, .80))]
    for a, b in arm:
        d = smin(d, cap(a, b, .10), .08)
    if pose == "wave":
        d = smin(d, cap((.50, 2.02), (.52, 2.18), .12), .06)
    d = np.minimum(d, cap((0, 1.83), (0, 1.88), .19))
    parts = [d]
    put = lambda p: [M(math.degrees(math.atan2(x * slim, dist)), math.degrees(math.atan2((y - 1.7) * tall, dist))) for x, y in p]
    out = "".join(f'<path d="{"".join(pts(put(l)) for l in contour(g, .085 - q, 0, .004))}" fill="{WHITE}"/>' for q in parts)
    out += "".join(f'<path d="{"".join(pts(put(l)) for l in contour(g, -q, 0, .004))}" fill="{BLACK}"/>' for q in parts)
    return out


def goggle(cx, cy, k, ky=None, step=2.0, frame=34, person="stand", rim=14, tilt=0, zoom=1.3, **kw):
    """The goggle seen square on: strap, poured frame, lens with the world in it. k is lens units to px."""
    ky = ky or k
    P = lens(cx, cy, k, ky)
    x0, x1, y0, y1 = cx - 240 * k - frame * 2, cx + 240 * k + frame * 2, cy - 110 * ky - frame * 2, cy + 115 * ky + frame * 2
    g = Grid(x0, y0, x1, y1, step)
    L = poly(g, P)
    m, d = poured(g, np.abs(L) - frame * .5, rim=rim, turn=.35, k=1.3)
    ident = f"L{int(cx + cy + 100 * k)}"
    M = Mirror(cx, cy - 22 * ky, 262 * k * zoom, 124 * ky * zoom, tilt)
    body = f'<g clip-path="url(#{ident})">{scene(M, person, **kw)}</g>'
    return body + m, d + f'<clipPath id="{ident}"><path d="{pts(P)}"/></clipPath>'


def head(g, cx, cy, R, period=44, squash=1.0):
    """Nobody: a ball of level stripes. Positive where white."""
    u, w = (g.X - cx) / R, (g.Y - cy) / R
    z = np.sqrt(np.clip(1 - u * u - w * w, 0, 1))
    return (1 - np.hypot(u, w)) * R, np.cos(w * R * (1.5 - .75 * z) / period * 2 * math.pi)


def badge_body(g, cx, cy, R, period=None):
    disc, st = head(g, cx, cy, R, period or R * .33)
    k = R / 156
    body = path(contour(g, disc), WHITE) + path(contour(g, np.minimum(disc - 6 * k, st)), BLACK)
    P = lens(cx, cy, .615 * k, .80 * k)
    ring = np.abs(poly(g, P) + 15 * k) - 15 * k
    m, d = poured(g, ring, rim=9 * k)
    return body + f'<path d="{pts(lens(cx, cy, .6 * k, .78 * k))}" fill="{BLACK}"/>' + m, d


def badge():
    body, d = badge_body(Grid(0, 0, 312, 312, 1.2), 156, 156, 152)
    save("badge", 312, 312, body, d)


def typeset(text, font, weight, x, y, w=None, h=None, fill=WHITE, track=0.0, anchor="l"):
    """Words by their left (or right, or middle) end and baseline, sized by width or cap height."""
    t = lettering.word(text, font, weight, 100, track)
    H = lettering.word("H", font, weight, 100)
    k = w / (t.x1 - t.x0) if w else h / (H.y1 - H.y0)
    x -= {"l": t.x0 * k, "r": t.x1 * k, "m": (t.x0 + t.x1) / 2 * k}[anchor]
    return t.at(x, y, k, f'fill="{fill}"')


def dome(d, R, p=.62):
    """A round-topped height over a distance field: R at the bone, 0 at the skin."""
    return R * np.clip(1 - np.clip((d + R) / R, 0, 1) ** 2, 0, 1) ** p


def bust(g, cx, cy, k=1.0):
    """Somebody in a hat and a big jacket, as heights. cy is the bridge of the nose."""
    c = lambda a, b, r, r2=None: capsule(g, (cx + a[0] * k, cy + a[1] * k), (cx + b[0] * k, cy + b[1] * k), r * k, (r2 or r) * k)
    both = lambda a, b, r, r2=None: np.minimum(c(a, b, r, r2), c((-a[0], a[1]), (-b[0], b[1]), r, r2))
    hd = dome(smin(c((0, -70), (0, 60), 318, 292), c((0, 100), (0, 215), 262, 205), 90 * k), 318 * k)
    bob = dome(c((0, -430), (0, -430), 84), 84 * k)
    neck = dome(c((-70, 392), (70, 392), 165, 165), 165 * k, .5) * .9
    body = smin(both((130, 560), (330, 690), 215, 190), both((345, 700), (420, 1250), 185, 170), 120 * k)
    body = smin(body, c((0, 640), (0, 1200), 330), 120 * k)
    return np.maximum.reduce([hd, bob, neck, dome(body, 300 * k, .55) * .8])


def poster():
    W, H = 1024, 1536
    g = Grid(-6, -6, W + 6, H + 6, 3)
    z = bust(g, 512, 640)
    thin = np.clip((g.Y - 1040) / 250, 0, 1)
    f = np.cos((g.Y - .60 * z) / 62 * 2 * math.pi) - (-.02 + 1.12 * thin ** 1.5)
    body = f'<rect width="{W}" height="{H}" fill="{BLACK}"/>' + path(contour(g, f, 0, .3), WHITE)
    m, d = goggle(512, 640, 1.30, 1.55, frame=48, rim=20)
    body += m + typeset("You again.", "unbounded", 800, 512, 1392, w=860, anchor="m")
    n, d2 = sign(362, 1440, 300)
    save("poster", W, H, body + n, d + d2)


def billboard_a():
    W, H = 2048, 1024
    g = Grid(-6, -6, W + 6, H + 6, 4)
    P = lens(1024, 392, 3.45, 2.95)
    L = poly(g, P)
    dark = np.clip((g.Y - 560) / 200, 0, 1)
    f = np.cos((L - 78) / 88 * 2 * math.pi) - (-.02 + 1.12 * dark ** 1.3)
    body = f'<rect width="{W}" height="{H}" fill="{BLACK}"/>' + path(contour(g, f, 0, .3), WHITE)
    m, d = goggle(1024, 392, 3.45, 2.95, step=4, frame=92, rim=30, person="wave", groove=1.0)
    n, d2 = sign(1392, 880, 560)
    body += m + typeset("Don\u2019t wave.", "unbounded", 800, 96, 966, w=1130) + n
    save("billboard-a", W, H, body, d + d2)


def rider(g, cx, cy, k, lean=0.0):
    """Low on an edge and going right. Heights, the head's middle, and the board's outline."""
    t = math.radians(lean)
    at = lambda q: (cx + k * (q[0] * math.cos(t) - q[1] * math.sin(t)), cy + k * (q[0] * math.sin(t) + q[1] * math.cos(t)))
    c = lambda a, b, r, r2=None: capsule(g, at(a), at(b), r * k, (r2 or r) * k)
    z = [dome(smin(c((-158, -34), (-176, -168), 50, 58), c((-176, -168), (-40, -248), 60, 76), 30 * k), 62 * k, .8),
         dome(smin(c((150, -34), (182, -186), 50, 58), c((182, -186), (0, -252), 60, 76), 30 * k), 66 * k, .8),
         dome(smin(c((-30, -260), (45, -420), 84, 92), c((-10, -400), (100, -405), 60, 58), 40 * k), 100 * k),
         dome(smin(c((-15, -415), (-150, -400), 50, 42), c((-150, -400), (-262, -470), 40, 34), 24 * k), 50 * k),
         dome(smin(c((110, -405), (215, -330), 50, 42), c((215, -330), (330, -372), 40, 34), 24 * k), 54 * k),
         dome(c((100, -540), (108, -528), 82, 80), 82 * k)]
    # the board from the side: flat between the feet, then two easy curves up
    spine = [(x, -62 * max(0, (abs(x) - 215) / 137) ** 1.8) for x in (*range(-352, -210, 14), 0, *range(212, 353, 14))]
    brd = None
    for a, b in zip(spine, spine[1:]):
        q = c(a, b, 27)
        brd = q if brd is None else np.minimum(brd, q)
    return np.maximum.reduce(z), at((128, -532)), brd


def billboard_b():
    W, H = 2048, 1024
    g = Grid(-6, -6, W + 6, H + 6, 3)
    z, eye, brd = rider(g, 545, 880, 1.40, 9)
    dark = np.clip((g.X - 800 + .36 * (g.Y - 512)) / 330, 0, 1)
    f = np.cos((g.X + .36 * g.Y - .85 * z) / 50 * 2 * math.pi) - (-.02 + 1.12 * dark ** 1.3)
    body = f'<rect width="{W}" height="{H}" fill="{BLACK}"/>' + path(contour(g, f, 0, .3), WHITE)
    m, d = poured(g, brd, rim=12)
    body += m
    # the strap round the hat, then the goggle, turned three quarters to the way he's going
    hx, hy, R = eye[0] - 20, eye[1] + 8, 82 * 1.4
    band = "".join(f"{'ML'[i > 0]}{hx + R * 1.02 * math.cos(a):.1f} {hy - 6 + 26 * math.sin(a) + 12:.1f}" for i, a in enumerate(np.linspace(math.pi * 1.0, math.pi * .25, 14)))
    body += f'<g transform="rotate(9 {hx:.0f} {hy:.0f})"><path d="{band}" fill="none" stroke="{BLACK}" stroke-width="54"/><path d="{band}" fill="none" stroke="{SILVER}" stroke-width="30"/></g>'
    ex, ey, kx, ky = hx + 44, hy + 6, .37, .47
    g2 = Grid(ex - 130, ey - 90, ex + 130, ey + 95, 1.2)
    P = lens(ex, ey, kx, ky)
    m, d3 = poured(g2, np.abs(poly(g2, P) + 6) - 12, rim=10)
    body += f'<g transform="rotate(9 {ex:.0f} {ey:.0f})"><path d="{pts(P)}" fill="{BLACK}"/>{m}</g>'
    d += d3
    for i, t in enumerate(["Somebody", "just passed", "you."]):
        body += typeset(t, "unbounded", 800, 1212 - i * 60, 320 + i * 166, h=84)
    n, d2 = sign(1420, 868, 540)
    save("billboard-b", W, H, body + n, d + d2)


def lockup():
    """The name with Nobody standing in for the O."""
    g = Grid(0, 0, 936, 312, 1.5)
    h, y = 186, 63
    f = np.full(g.X.shape, 1e6)
    for ch, x, w in (("W", 14, 232), ("H", 258, 156), ("M", 684, 232)):
        f = np.minimum(f, letter(g, ch, x, y, w, h, 27))
    m, d = poured(g, f, rim=9)
    hd, d2 = badge_body(Grid(400, 0, 710, 312, 1.2), 554, 156, 132)
    save("lockup", 936, 312, m + f'<circle cx="554" cy="156" r="138" fill="{BLACK}"/>' + hd, d + d2)


def oil(ident, x1, y1, x2, y2, stops=OIL[1:]):
    return f'<linearGradient id="{ident}" gradientUnits="userSpaceOnUse" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">' + "".join(
        f'<stop offset="{i / (len(stops) - 1):.2f}" stop-color="{c}"/>' for i, c in enumerate(stops)) + "</linearGradient>"


def pattern():
    """The cloth: level stripes with something moving about under them. Eight to a repeat, one of them oiled."""
    W, H, n = 624, 312, 8
    g = Grid(-6, -6, W + 6, H + 6, 1.5)
    u, v = g.X / W * 2 * math.pi, g.Y / H * 2 * math.pi
    z = 38 * np.sin(2 * u + v) + 24 * np.sin(u - v + .8) + 13 * np.sin(3 * u + 1.9) * np.cos(v)
    q = (g.Y + z) / H * n
    f = np.cos(q * 2 * math.pi) + .06
    body = f'<rect width="{W}" height="{H}" fill="{BLACK}"/>' + path(contour(g, f), WHITE)
    for k in range(-1, 3):
        body += path(contour(g, np.minimum(f, .5 - np.abs(q - 3 - k * n))), "url(#o)")
    save("pattern", W, H, body, oil("o", 0, 0, 312, 0, [OIL[1], OIL[2], OIL[3], OIL[4]]).replace('id="o"', 'id="o" spreadMethod="reflect"'))


def deck():
    W, H = 304, 1560
    g = Grid(-4, -4, W + 4, H + 4, 2)
    z = bust(g, 152, 250, .42)
    # below the chest the cloth is only wind
    v = np.clip((g.Y - 520) / 200, 0, 1) * np.clip((1180 - g.Y) / 200, 0, 1)
    z = z * np.clip((760 - g.Y) / 240, 0, 1) + v * (70 * np.sin(g.X / 304 * 2 * math.pi + g.Y / 150) + 34 * np.sin(g.X / 304 * 2 * math.pi - g.Y / 83))
    dark = np.clip((g.Y - 860) / 210, 0, 1)
    f = np.cos((g.Y - .7 * z) / 56 * 2 * math.pi) - (-.02 + 1.12 * dark ** 1.4)
    body = f'<rect width="{W}" height="{H}" fill="{BLACK}"/>' + path(contour(g, f), "url(#o)")
    m, d = goggle(152, 250, .50, .62, frame=21, rim=9, step=1.5, person="stand", groove=1.6)
    n = np.full(g.X.shape, 1e6)
    for i, ch in enumerate("WHOM"):
        w, y, h, r = ((236, 1094, 98, 20), (166, 1205, 98, 22), (244, 1316, 112, 17), (236, 1441, 98, 20))[i]
        n = np.minimum(n, letter(g, ch, 152 - w / 2, y, w, h, r))
    m2, d2 = poured(g, n, lift=.05)
    o = oil("o", 0, 560, 0, 1060, [WHITE, WHITE, WHITE, OIL[5], OIL[4], OIL[3], OIL[2], OIL[1], OIL[1]])
    save("deck", W, H, body + m + m2, d + d2 + o)


PIECES = [wordmark, lockup, badge, pattern, billboard_a, billboard_b, poster, deck]
if __name__ == "__main__":
    want = sys.argv[1:]
    for p in PIECES:
        if not want or p.__name__.replace("_", "-") in want:
            p()
