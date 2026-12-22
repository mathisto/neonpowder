import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "kit")]
from puff import *
from type import word, bend

INK, LILAC, BUTTER = "#3b2a5c", "#b9a6ea", "#ffdf83"
R = {
    "butter": ["#8f74c8", "#cf9fb0", "#efbf62", "#fdd65e", "#ffe577", "#fff2ab", "#fffef2"],
    "lilac": ["#57429a", "#7b66bd", "#9c88d6", "#b8a6e9", "#cfc1f4", "#e5dcfc", "#fbf8ff"],
    "sky": ["#5877bd", "#7ea3da", "#a2c6ec", "#bfdcf6", "#d7ebfc", "#ebf6ff", "#ffffff"],
    "blush": ["#a9558d", "#d97b9d", "#f0a0b0", "#f9bec4", "#ffd7d6", "#ffecea", "#ffffff"],
    "white": ["#8579bf", "#aca2da", "#cdc6ee", "#e2ddf7", "#f1eefc", "#faf9ff", "#ffffff"],
}


def svg(name, w, h, body):
    with open(os.path.join(HERE, name + ".svg"), "w", newline="\n") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{body}</svg>\n')
    print(f"{name:12}{os.path.getsize(os.path.join(HERE, name + '.svg')) / 1000:7.0f} kB")


# ---------------------------------------------------------------- the letters
# Each one is a fat sleeve of down laid along a line, 250 high, y down from the cap line; seams cross the sleeve.
def seam(x, y, deg, half=62, sag=7):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return smooth([(x - c * half, y - s * half), (x - s * sag, y + c * sag), (x + c * half, y + s * half)], False, 6)


LET = {   # width, strokes, seams
    "B": (250, [([(47, 47), (47, 203)], 47), (smooth([(60, 35), (150, 35), (194, 56), (190, 98), (150, 124), (60, 124)], False), 35), (smooth([(60, 126), (160, 126), (212, 152), (208, 198), (160, 214), (60, 214)], False), 36)],
          [seam(47, 82, 0, 50), seam(47, 168, 0, 50), seam(132, 34, 88, 36, 4), seam(112, 125, 90, 34, 4), seam(182, 134, 104, 36, 4), seam(146, 214, 90, 36, 4)]),
    "I": (100, [([(50, 48), (50, 202)], 50)], [seam(50, 94, 0), seam(50, 160, 0)]),
    "G": (268, [(smooth([(206, 64), (176, 46), (132, 42), (72, 64), (43, 125), (72, 186), (134, 208), (192, 200), (226, 176), (228, 158)], False), 41), ([(170, 154), (232, 154)], 31)],
          [seam(150, 43, 92, 46), seam(62, 76, 34, 48), seam(56, 166, -26, 48), seam(138, 208, 88, 46), seam(222, 176, 6, 46)]),
    "L": (214, [([(49, 49), (49, 200)], 49), ([(52, 205), (168, 205)], 45)], [seam(49, 88, 0), seam(49, 150, 0), seam(112, 205, 90, 48)]),
    "U": (254, [(smooth([(47, 47), (47, 130), (68, 184), (127, 204), (186, 184), (207, 130), (207, 47)], False), 46)],
          [seam(47, 92, 0, 50), seam(54, 156, -16, 52), seam(127, 204, 90, 50), seam(200, 156, 16, 52), seam(207, 92, 0, 50)]),
    "M": (322, [([(46, 204), (46, 46)], 46), ([(56, 42), (161, 158)], 42), ([(161, 158), (266, 42)], 42), ([(276, 46), (276, 204)], 46)],
          [seam(46, 164, 0, 50), seam(46, 108, 0, 48), seam(110, 104, -40, 46), seam(212, 104, 40, 46), seam(276, 108, 0, 48), seam(276, 164, 0, 50)]),
    "P": (244, [([(49, 49), (49, 201)], 49), (smooth([(60, 42), (140, 42), (196, 66), (196, 122), (140, 148), (60, 148)], False), 41)],
          [seam(49, 92, 0), seam(49, 172, 0), seam(126, 41, 90, 42, 4), seam(202, 94, 0, 44, 4), seam(118, 149, 90, 42, 4)]),
}


def letters(text, x, y, k=1.0, kern=0, space=70, tilt=None, sink=None, cols=None, **o):
    """The name from (x, y), cap line at y. Later letters lie on earlier ones, like people on a sofa."""
    out, polys = [], []
    for i, ch in enumerate(text):
        if ch == " ":
            x += space * k
            continue
        w, st, se = LET[ch]
        t, dy = (tilt or {}).get(i, 0), (sink or {}).get(i, 0) * k
        mv = lambda l: turn([(px_ * k, py * k) for px_, py in l], t, w * k / 2, 250 * k, x, y + dy)
        p = puff(None, R[(cols or {}).get(i, "butter")], [mv(s) for s in se], [(mv(l), rr * k) for l, rr in st],
                 **{**dict(px=1.2 / k ** .6, lam=34 * k, pinch=7 * k, pw=9 * k, gl=20 * k, gather=.26, fat=1.2, round_=5 * k, bounce="#c9b4ff", seed=i + 3), **o})
        out.append(p)
        polys.append(p.polys)
        x += (w + kern) * k
    return out, polys, x


def pile(out, polys, base=8, drop=(0, 8), col=INK):
    """A dark cushion behind, so the word holds on any ground, then the letters."""
    o = [f'<path fill="{col}" d="{path(cushion([q for p in polys for q in p], base, drop, 1), .2)}"/>']
    for a, b in zip(out, [None] + out):
        if b:
            i = uid("k")
            o.append(f'<clipPath id="{i}"><path d="{b.edge}" clip-rule="evenodd"/></clipPath>' + shadow(a.polys, "#4a3488", 0, 2, 7, .6, 5, clip=i))
        o.append(a.svg)
    return "".join(o)


def wordmark():
    o, p, x = letters("BIG LUMP", 0, 0, 1.0, kern=1, space=72, tilt={0: -3, 1: 5, 2: 3, 4: -3, 5: 2, 6: -1, 7: 7}, sink={1: 2, 6: 3})
    xs = [q[0] for l in p for c in l for q in c]
    ys = [q[1] for l in p for c in l for q in c]
    print("wordmark box", min(xs), max(xs), min(ys), max(ys))
    svg("wordmark", 1872, 312, f'<g transform="translate({936 - (min(xs) + max(xs)) / 2:.1f} {152 - (min(ys) + max(ys)) / 2:.1f})">{pile(o, p)}</g>')


# ---------------------------------------------------------------- the Lump: a person in a very big jacket, asleep
SKIN = {"a": ["#6b3b4e", "#9a5d4c", "#c08160", "#d29a74", "#e3b48e", "#f1cfae", "#fbe9d4"], "b": ["#4a2a3c", "#653a3a", "#83513f", "#99634b", "#b27d60", "#cf9f82", "#ecccb4"],
        "c": ["#8d5570", "#c98579", "#eab091", "#f5c6a6", "#fbd8bd", "#fee9d6", "#fff8ef"]}


# What a shadow does to each cloth: purple over yellow goes to mud, so butter gets a warm one.
SH = {"butter": "#c4607c", "sky": "#5877bd", "a": "#8a3f5c", "b": "#3a1f38", "c": "#b0607c", "blush": "#a9558d"}


class Fig:
    """Shapes drawn in a figure's own space, turned and placed before they are blown up, so the light stays put."""

    def __init__(self, x, y, k=1.0, rot=0, px=None, tol=.3, bands=13):
        self.x, self.y, self.k, self.rot, self.px, self.o, self.polys = x, y, k, rot, px or min(1.4, max(.5, 1.0 / k ** .5)), [], []
        self.tol, self.bands, self.last = tol, bands, None

    def m(self, pts):
        return turn(pts, self.rot, 0, 0, self.x, self.y, self.k)

    def puff(self, shape, col, seams=(), strokes=None, sh=None, own=True, **o):
        k = self.k
        d = dict(px=self.px, lam=30 * k, pinch=5 * k, pw=8 * k, gl=16 * k, gather=.26, fat=1.15, bounce="#c9b4ff", tol=self.tol, bands=self.bands)
        d.update({a: b * k if a in ("lam", "pinch", "pw", "gl") else b for a, b in o.items()})
        p = puff(shape and [self.m(s) for s in shape], R.get(col) or SKIN[col], [self.m(s) for s in seams], strokes and [(self.m(l), r * k) for l, r in strokes], **d)
        if sh and self.polys:
            i = uid("k")
            self.o.append(f'<clipPath id="{i}">' + "".join(f'<path d="{path(q)}"/>' for q in self.polys) + "</clipPath>" + shadow(p.polys, SH.get(self.last, "#5b3f9c"), 0, sh * .5 * k, sh * k, .5, 6, px=min(.6, .5 / k), clip=i))
        self.o.append(p.svg)
        if own:
            self.polys.append(p.polys)
            self.last = col
        return p

    def flat(self, pts, fill, attrs=""):
        self.o.append(f'<path d="{path([self.m(pts)], .15)}" fill="{fill}" {attrs}/>')

    def line(self, pts, col, w, attrs=""):
        self.o.append(f'<path d="M{" ".join(f"{x:.1f} {y:.1f}" for x, y in self.m(pts))}" fill="none" stroke="{col}" stroke-width="{w * self.k:.1f}" stroke-linecap="round" stroke-linejoin="round" {attrs}/>')

    def cushion(self, g=8, drop=(0, 6), col=INK):
        return f'<path fill="{col}" d="{path(cushion([q for p in self.polys for q in p], g, drop, 1), .2)}"/>'

    @property
    def svg(self):
        return "".join(self.o)


def pillow(cx, cy, w, h, ear=10, rot=0):
    """Four soft corners, sides drawn in."""
    p = []
    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        c = [(cx + a * (w / 2 - w * .10), cy + b * h * .44), (cx + a * (w / 2 + ear * .55), cy + b * (h / 2 + ear * .5)), (cx + a * w * .47, cy + b * (h / 2 - h * .16))]
        m = [(cx + a * w * .455, cy)] if a * b > 0 else [(cx, cy + b * h * .41)]
        p += (c if a * b > 0 else c[::-1])[::1] + m
    # order: tl, top, tr, right, br, bottom, bl, left
    q = []
    for a, b, first in ((-1, -1, "s"), (1, -1, "t"), (1, 1, "s"), (-1, 1, "t")):
        s = (cx + a * w * .465, cy + b * h * .30)
        t = (cx + a * w * .36, cy + b * h * .455)
        e = (cx + a * (w / 2 + ear * .4), cy + b * (h / 2 + ear * .4))
        q += [s, e, t] if first == "s" else [t, e, s]
    return turn(smooth(q, True, 8), rot, cx, cy)


def face(f, x, y, k=1, skin="a", hat="lilac", tilt=0, mouth=True, eye=7.5, awake=False):
    """Head with a beanie, eyes shut. x, y is the middle of the face."""
    T = lambda pts: turn([(px_ * k, py * k) for px_, py in pts], tilt, 0, 0, x, y)
    f.puff([T(ellipse(0, 0, 50, 44, p=2.3))], skin, lam=40, fat=.55, sheen=.15, bounce="#f0a0b0")
    for s in (-1, 1):
        f.flat(T(ellipse(s * 29, 17, 12, 8)), "#f0808f", 'fill-opacity=".5"')
        if awake:
            f.flat(T(ellipse(s * 21, -1, 12, 12)), "#ffffff")
            f.flat(T(ellipse(s * 21 - 5, 2, 6, 6.5)), INK)
        else:
            f.line(T(arc(s * 22, 0, 12.5, 9, 12, 168, 10)), INK, eye * k)
    f.puff([T(ellipse(0, 12, 8.5, 7))], skin, lam=20, fat=.8, sheen=.3, bounce=None, bands=7, own=False)
    if mouth:
        f.flat(T(ellipse(1, 29, 5.5, 4.2)), "#6b2f4c")
    dome = smooth([(-55, -12), (-52, -44), (-28, -68), (0, -74), (28, -68), (52, -44), (55, -12), (0, -20)], True, 8)
    f.puff([T(dome)], hat, [T(smooth([(-20, -14), (-20, -44), (-8, -72)], False)), T(smooth([(20, -14), (20, -44), (8, -72)], False))], lam=30, pinch=2, gather=.12)
    f.puff(None, hat, [T([(a, -34), (a * .96, -4)]) for a in (-36, -13, 11, 34)], strokes=[(T(smooth([(-46, -17), (0, -25), (46, -17)], False)), 12.5 * k)], lam=16, pinch=2, pw=5, gather=0, sh=6)


def body(f, rows, col="butter", cells=None, sh=9, **o):
    """Baffles from the hem up: rows of (cx, cy, rx, ry, lean), each lying over the one below."""
    for i, (cx, cy, rx, ry, lean) in enumerate(rows):
        n = (cells or {}).get(i, 3)
        se = [[(cx + rx * (2 * (j + 1) / (n + 1) - 1) * 1.0 + ry * .12 * math.sin(j + i), cy - ry * 1.05), (cx + rx * (2 * (j + 1) / (n + 1) - 1), cy + ry * 1.05)] for j in range(n)] if n else []
        se = [turn(smooth([a, ((a[0] + b[0]) / 2 + (a[0] - cx) * .06, (a[1] + b[1]) / 2), b], False, 6), lean, cx, cy) for a, b in se]
        f.puff([ellipse(cx, cy, rx, ry, lean, 56, 3.0)], col, se, sh=sh, **o)


STAND = [(92, -34), (124, 4), (130, 52)]


def standing(x, y, k, skin="a", hat="lilac", col="butter", pil="white", arms=None, legs=None, under=None, tilt=-5, awake=False, pillow_=(0, -98, 226, 142, 20, -4), mid=None, **kw):
    """The Lump. arms and legs are (left, right) lines from shoulder to cuff and hip to boot; under(f) is drawn between legs and boots, mid(f) over the belly."""
    f = Fig(x, y, k, **kw)
    if pillow_:
        f.puff([pillow(*pillow_)], pil, lam=60, fat=1.0)
    legs = legs or [[(s_ * 36, 92), (s_ * 38, 116)] for s_ in (-1, 1)]
    for s_, leg in zip((-1, 1), legs):
        n = len(leg) > 2
        f.puff(None, "lilac", [seam(*leg[1], 0, 36, 4)] if n else [], strokes=[(smooth(leg, False) if n else leg, 24)], lam=24)
    if under:
        under(f)
    for s_, leg in zip((-1, 1), legs):
        n = len(leg) > 2
        (ax, ay), (bx, by) = leg[-2:]
        l = math.hypot(bx - ax, by - ay)
        ux, uy = (bx - ax) / l, (by - ay) / l
        g = s_ if not n else s_ * .8
        f.puff(None, "ink", strokes=[([(bx + ux * 14 - uy * 3, by + uy * 14), (bx + ux * 15 + g * 11, by + uy * 15 + 1)], 17)], lam=20, bounce=None, sheen=.3)
    body(f, [(0, 78, 104, 33, 0), (0, 38, 124, 36, 0)], col)
    if mid:
        mid(f)
    for s_, l in zip((-1, 1), arms or [[(-p, q) for p, q in STAND], STAND]):
        q = smooth(l, False)
        se = []
        for t in (.36, .7):
            i = int(t * (len(q) - 1))
            d = math.degrees(math.atan2(q[i + 1][1] - q[i - 1][1], q[i + 1][0] - q[i - 1][0]))
            se.append(seam(*q[i], d - 90 if d > 0 else d + 90, 44, 4))
        f.puff(None, col, se, strokes=[(q, 36)], sh=8)
    body(f, [(0, -6, 108, 35, 0)], col)
    face(f, 0, -92, 1.08, skin, hat, tilt, awake=awake)
    f.last = col
    body(f, [(0, -44, 92, 27, 0)], col, {0: 3})
    return f


R["ink"] = ["#1d1233", "#2b1d49", "#3b2a5c", "#4c3a75", "#6a579b", "#9a88cc", "#d8ccf5"]


def badge():
    c = [ellipse(156, 156, 146, 146, p=2.7, n=90)]
    bg = puff(c, R["lilac"], px=1, lam=26, fat=.75, bands=12, sheen=.3)
    f = standing(156, 246, 1.24)
    svg("badge", 312, 312, f'<path fill="{INK}" d="{path([ellipse(156, 156, 154, 154, p=2.7, n=120)], .1)}"/>{bg.svg}<clipPath id="patch"><path d="{path([ellipse(156, 156, 146, 146, p=2.7, n=90)], .1)}"/></clipPath>{shadow([q for p in f.polys for q in p], INK, 0, 7, 9, .5, clip="patch")}<g clip-path="url(#patch)">{f.svg}</g>')


# ---------------------------------------------------------------- words in puffed type, and flat type
def puffed(text, x, y, size, col="white", font="bagel-fat-one", track=.0, base=7, drop=(0, 8), basecol=INK, tilt=(), **o):
    """A line of blown-up letters, left end x, baseline y. Returns svg and its right end."""
    out, polys, px_, k = [], [], x, size / 200
    for i, ch in enumerate(text):
        w = word(ch, font, 400, size=size)
        wide = word(ch + "n", font, 400, size=size).x0 if ch == " " else 0
        if ch == " ":
            px_ += size * .24
            continue
        t = tilt[i % len(tilt)] if tilt else 0
        c = [turn(p, t, (w.x0 + w.x1) / 2, 0, px_ - w.x0, y) for p in contours(w)]
        p = puff(c, R[col], **{**dict(px=max(.5, min(1.2, 1.0 / k ** .5)), lam=26 * k, fat=1.15, bands=11, tol=.35, bounce="#c9b4ff", sheen=.4), **o})
        out.append(p)
        polys += [q for q in p.polys]
        px_ += w.x1 - w.x0 + size * (.035 + track)
    b = f'<path fill="{basecol}" d="{path(cushion(polys, base, drop, .8), .3)}"/>' if base else ""
    return b + "".join(p.svg for p in out), px_, polys


def flat(text, x, y, size, col=INK, font="familjen-grotesk", weight=700, anchor=0, track=0.0):
    w = word(text, font, weight, size=size, track=track)
    return w.at(x - anchor * (w.x1 + w.x0), y, 1, f'fill="{col}"')


def name(x, y, k, **o):
    """The name at any size, top left at x, y (the wordmark is k = 1)."""
    out, p, _ = letters("BIG LUMP", x, y, k, kern=1, space=72, tilt={0: -3, 1: 5, 2: 3, 4: -3, 5: 2, 6: -1, 7: 7}, sink={1: 2, 6: 3}, **o)
    return pile(out, p, 8 * k, (0, 8 * k))


def lockup():
    f = standing(149, 168, .84)
    o, p, _ = letters("BIG", 316, 19, .545, kern=62, tilt={0: -3, 1: 4, 2: 3})
    o2, p2, _ = letters("LUMP", 316, 161, .545, kern=6, tilt={0: -3, 1: 2, 2: -1, 3: 6})
    svg("lockup", 936, 312, f.cushion(7, (0, 7)) + f.svg + pile(o + o2, p + p2, 7, (0, 6)))


def pattern():
    """Down pillows, four rows, stitched in brick order."""
    cols = [["butter", "butter", "lilac", "butter"], ["butter", "sky", "butter", "butter"], ["lilac", "butter", "butter", "butter"], ["butter", "butter", "butter", "sky"]]
    o = [f'<rect width="624" height="312" fill="#57429a"/>']
    for r_, row in enumerate(cols):
        for c, col in enumerate(row):
            cx, cy = 78 + 156 * c + (78 if r_ % 2 else 0), 39 + 78 * r_
            p = puff([ellipse(cx, cy, 80, 41.5, 0, 72, 6)], R[col], px=.9, lam=30, fat=1.25, bands=13, tol=.35, bounce="#c9b4ff", seed=r_ * 4 + c,
                     seams=[[(cx - 80, cy - 44), (cx - 80, cy + 44)], [(cx + 80, cy - 44), (cx + 80, cy + 44)], [(cx - 80, cy - 41), (cx + 80, cy - 41)], [(cx - 80, cy + 41), (cx + 80, cy + 41)]], gl=25, gather=.2, pinch=0)
            i = uid("p")
            o.append(f'<g id="{i}">{p.svg}</g>')
            for d in (-624, 624):
                if cx + 84 + d > 0 and cx - 84 + d < 624:
                    o.append(f'<use href="#{i}" x="{d}"/>')
    svg("pattern", 624, 312, "".join(o))


# ---------------------------------------------------------------- the big pictures
def grad(i, stops, x2=0, y2=1):
    return f'<linearGradient id="{i}" x1="0" y1="0" x2="{x2}" y2="{y2}">' + "".join(f'<stop offset="{a}" stop-color="{c}"/>' for a, c in stops) + "</linearGradient>"


def tube(f, pts, r_, col="ink", **o):
    f.puff(None, col, strokes=[(pts, r_)], **{**dict(lam=r_ * 1.5, sheen=.5, bounce=None, bands=8, pinch=0, own=False), **o})


def tag(x, y, k=1, rot=0, lines=("goose down,", "one person.")):
    """The label a mattress has. Sewn to everything we make."""
    t = [("CONTENTS:", 17, 34), (lines[0], 25, 63), (lines[1], 25, 90), ("Please do not remove.", 14, 114), ("It is cold out.", 14, 132)]
    o = [flat(s_, 95, y_, z, INK, anchor=.5) for s_, z, y_ in t]
    return f'<g transform="translate({x} {y}) rotate({rot}) scale({k})">{shadow([[(4, 0), (186, 0), (186, 150), (4, 150)]], INK, 4, 8, 8, .35)}<path d="M0 0H190V152H0z" fill="#fffdf6"/><path d="M8 9H182M8 144H182" stroke="#b9a6ea" stroke-width="3" stroke-dasharray="9 6"/>{"".join(o)}</g>'


def board(f, pts, w, col="sky", **o):
    f.puff(None, col, strokes=[(pts, w)], **{**dict(lam=20, fat=.7, sheen=.6), **o})


def headline(lines, x, y, size, lead, col, basecol=INK, tilt=(-3, 2, -1, 3, 1, -2), **o):
    r = []
    for i, t in enumerate(lines):
        r.append(puffed(t, x, y + i * lead, size, col, base=size * .036, drop=(0, size * .045), basecol=basecol, tilt=tilt[i:] + tilt[:i], **{**dict(tol=.7, bands=10), **o})[0])
    return "".join(r)


def billboard_a():
    """The first chair of the day, and somebody on it who isn't up."""
    o = [f'<defs>{grad("sk", [(0, "#a48ee2"), (.45, "#c6b6f3"), (.75, "#dbe6fc"), (1, "#ffeedd")])}<radialGradient id="mo"><stop offset="0" stop-color="#fffbe6"/><stop offset=".5" stop-color="#fff1b8" stop-opacity=".6"/><stop offset="1" stop-color="#fff1b8" stop-opacity="0"/></radialGradient></defs><rect width="2048" height="1024" fill="url(#sk)"/>',
         '<circle cx="1010" cy="760" r="330" fill="url(#mo)"/>']
    for poly, c, lo in ((smooth([(-80, 1120), (-60, 850), (190, 770), (470, 850), (800, 800), (1080, 880), (1140, 1120)]), "sky", .35), (smooth([(820, 1120), (900, 910), (1200, 840), (1560, 880), (1900, 800), (2140, 870), (2150, 1120)]), "white", .3), (smooth([(-90, 1140), (-60, 950), (260, 890), (640, 950), (980, 930), (1240, 1000), (1260, 1140)]), "white", .4)):
        o.append(puff([poly], R[c], px=.3, lam=120, fat=.7, bands=12, tol=.8, sheen=.2, lo=lo).svg)
    F = Fig(1500, 470, 1, px=.6, tol=.7)
    F.line([(-1600, -330), (700, -446)], INK, 10)
    tube(F, smooth([(70, -404), (74, -300), (72, -160), (70, 60)], False), 15)
    tube(F, [(10, -410), (130, -417)], 20)
    tube(F, smooth([(-300, 200), (-306, -10), (-270, -56), (0, -62), (440, -56), (490, -10), (486, 200)], False), 15)
    tube(F, [(-300, 80), (486, 80)], 12)
    F.puff(None, "ink", strokes=[([(-290, 206), (480, 206)], 30)], lam=24, bounce=None, sheen=.4)
    o.append(F.svg)
    # the friend who got what was left of the chair
    g = standing(1846, 498, 1.12, "b", "blush", "sky", pillow_=None, arms=[[(-70, -30), (-96, 14), (-70, 50)], [(72, -30), (94, 10), (62, 48)]], legs=[[(-34, 96), (-36, 160), (-34, 236)], [(30, 96), (34, 160), (36, 240)]], tilt=7, awake=True, px=.8, tol=.7, bands=11)
    o.append(g.svg)

    def plank(f):
        board(f, [(-176, 236), (74, 190)], 17)
        for t in (.22, .78):
            f.flat(ellipse(-176 + 250 * t, 236 - 46 * t, 7, 13, -10), "#b9a6ea")

    def bar(f):
        tube(f, smooth([(-176, -34), (-184, 0), (-170, 17), (-120, 20), (0, 21), (150, 20), (240, 18), (268, 0), (264, -34)], False), 7.5, "ink", fat=1.2)
    m = standing(1452, 462, 1.98, "a", "lilac", legs=[[(-46, 100), (-52, 140), (-54, 190)], [(46, 100), (54, 140), (58, 176)]], arms=[[(-90, -34), (-128, -10), (-136, 36)], [(90, -34), (128, -10), (136, 36)]],
                 under=plank, mid=bar, tilt=10, pillow_=(-2, -98, 236, 146, 20, 5), px=.62, tol=.7, bands=12)
    o.append(m.svg)
    o += [headline(("five more", "minutes."), 92, 372, 228, 214, "white", "#4a3785"), name(100, 838, .42, tol=.7, bands=10), tag(1822, 838, 1.0, -4)]
    svg("billboard-a", 2048, 1024, "".join(o))


def billboard_b():
    """From above: the hill is quilted too."""
    o = ['<rect width="2048" height="1024" fill="#a9c6ee"/>']
    for j in range(-1, 5):
        for i in range(-1, 6):
            cx, cy = 60 + i * 420, 90 + j * 300
            c = ellipse(cx, cy, 214, 154, 0, 72, 5.5)
            e = [[(cx + a_ * 214, cy + b_ * 154), (cx + c_ * 214, cy + d_ * 154)] for a_, b_, c_, d_ in ((-1, -1, 1, -1), (-1, 1, 1, 1), (-1, -1, -1, 1), (1, -1, 1, 1))]
            o.append(puff([turn(c, -9, 1024, 512)], R["sky"], [turn(q, -9, 1024, 512) for q in e], px=.25, lam=90, fat=1.0, bands=10, tol=1.3, sheen=0, lo=.52, hi=1, bounce=None, gl=110, gather=.1, pinch=0, seed=i * 7 + j + 9).svg)
    tr = smooth([(330, -60), (150, 24), (84, 110), (180, 190), (330, 260), (420, 360)], False)
    T = Fig(0, 0, 1, px=.5)
    for d, c, w in ((6, "#ffffff", 44), (0, "#86a6de", 38), (5, "#b4cef2", 28)):
        T.line([(x + d, y + d) for x, y in tr], c, w)
    o.append(T.svg)
    arms = [[(-84, -36), (-140, -66), (-178, -112)], [(84, -36), (142, -58), (190, -96)]]
    legs = [[(-44, 92), (-60, 128), (-70, 150)], [(44, 92), (62, 124), (78, 144)]]
    m = standing(556, 512, 1.84, "c", "lilac", arms=arms, legs=legs, under=lambda f: (board(f, [(-176, 196), (186, 170)], 25, "lilac"), [f.flat(ellipse(x, 196 - (x + 176) * .072, 10, 18, -4), "#fff2ab") for x in (-158, 168)]),
                 tilt=7, pillow_=(0, -100, 236, 148, 20, 8), rot=-15, px=.62, tol=.7, bands=12)
    al = [q for p in m.polys for q in p]
    for g, c, d in ((50, "#ffffff", 12), (42, "#c3d8f6", 0), (36, "#a3c0ec", 3), (29, "#86a6de", 6), (20, "#6d8fd0", 9)):
        o.append(f'<path d="{path(cushion(al, g, (0, 0), .3), .8)}" fill="{c}" transform="translate({d} {d})"/>')
    for x, y, r_ in ((118, 700, 24), (66, 640, 13), (930, 196, 22), (986, 252, 13), (962, 520, 17), (170, 800, 15), (742, 118, 14), (1000, 640, 11)):
        o.append(shadow([ellipse(x, y, r_, r_)], "#4c6cb4", 5, 9, 6, .4) + puff([ellipse(x, y, r_ * 1.1, r_)], R["white"], px=1, lam=20, bands=8, sheen=.2).svg)
    o.append(m.svg)
    o += [headline(("fall", "somewhere", "soft."), 1056, 300, 172, 184, "lilac"), name(1062, 812, .47, tol=.7, bands=10)]
    svg("billboard-b", 2048, 1024, "".join(o))


def tiny(x, y, k, col, hat, flip=1, lean=12):
    """A skier the size of a crumb, in flat shapes."""
    q = lambda pts: path([turn([(a * flip * k, b * k) for a, b in pts], lean * flip, 0, 0, x, y)], .1)
    return (f'<path d="{q([(-24, 17), (26, 9), (30, 12), (26, 15), (-23, 22)])}" fill="{INK}"/><path d="{q([(-7, 16), (-2, -2), (9, -2), (7, 14)])}" fill="#57429a"/>'
            f'<path d="{q(ellipse(2, -8, 11, 12, 10))}" fill="{col}"/><path d="{q([(8, -10), (24, 0), (22, 4), (6, -3)])}" fill="{col}"/><path d="{q(ellipse(5, -22, 8, 8.5))}" fill="{hat}"/>')


def tree(x, y, k):
    f = Fig(x, y, k, px=1, tol=.5, bands=7)
    for i, (w, h) in enumerate(((22, 0), (17, -17), (11, -33))):
        f.puff([smooth([(-w, h), (0, h - 26), (w, h), (0, h + 7)])], "lilac", lam=12, pinch=0, sheen=0, bounce=None, lo=0, hi=.45)
    return f.svg


def poster():
    """Everyone skis on somebody who is still asleep."""
    import random
    rnd = random.Random(4)
    o = [f'<defs>{grad("nt", [(0, "#46378a"), (.3, "#8a73cc"), (.52, "#c9b6f1"), (.7, "#ffe0d6")])}<radialGradient id="gl"><stop offset="0" stop-color="#fff2ab" stop-opacity=".7"/><stop offset="1" stop-color="#fff2ab" stop-opacity="0"/></radialGradient></defs><rect width="1024" height="1536" fill="url(#nt)"/>']
    for _ in range(80):
        x, y, r_ = rnd.uniform(20, 1004), rnd.uniform(16, 620), rnd.choice((2, 2.6, 3.4, 5))
        if math.hypot(x - 918, y - 392) < 120 or (60 < x < 970 and 80 < y < 300):
            continue
        o.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r_}" fill="#fff6cf" fill-opacity="{rnd.uniform(.5, 1):.2f}"/>')
    # moon
    o.append('<circle cx="904" cy="392" r="150" fill="url(#gl)"/>')
    o.append(puff([turn(arc(918, 392, 66, 66, 58, 302, 40) + arc(944, 392, 48, 55, 292, 68, 30), -18, 918, 392)], R["butter"], px=1, lam=30, bands=11, tol=.5, fat=1.2).svg)
    # far hills
    for poly, lo in (([(-80, 1100), (-60, 860), (110, 760), (300, 850), (420, 1100)], .3), ([(620, 1100), (740, 850), (930, 740), (1100, 830), (1100, 1100)], .3)):
        o.append(puff([smooth(poly)], R["lilac"], px=.4, lam=60, fat=.8, bands=10, tol=.7, sheen=.2, lo=lo, hi=.85).svg)
    f = Fig(512, 560, 1, px=.75, tol=.6, bands=13)
    f.puff([pillow(-12, 0, 580, 340, 42, -4)], "white", lam=130, fat=1.0, px=.5)
    rows = [(0, 1010, 1010, 150, 0), (-30, 800, 800, 140, 1.5), (36, 622, 652, 118, -2), (-22, 470, 520, 100, 2), (20, 338, 404, 84, -2.5), (-6, 228, 300, 66, 2)]
    kw = dict(lam=62, gl=36, pw=15, pinch=11, gather=.24)
    body(f, rows, "butter", {0: 7, 1: 7, 2: 6, 3: 5, 4: 4, 5: 3}, 24, px=.42, tol=.9, **kw)
    face(f, 0, 30, 2.3, "a", "lilac", -5)
    f.last = "butter"
    body(f, [(0, 142, 228, 58, 0)], "butter", {0: 3}, 22, px=.6, **kw)
    o.append(f.svg)
    # the ski area
    trk = ([(596, 712), (690, 770), (612, 836), (760, 900), (690, 968), (840, 1040), (742, 1112)], [(404, 800), (330, 858), (420, 914), (300, 984), (372, 1050), (236, 1120), (322, 1196)], [(560, 960), (480, 1020), (590, 1078), (500, 1150), (600, 1210)])
    for t in trk:
        q = smooth(t, False)
        for d, c, w in ((2.5, "#fffbe0", 9), (0, "#a884c4", 6)):
            o.append(f'<path d="M{" ".join(f"{x + d:.0f} {y + d:.0f}" for x, y in q)}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-opacity=".85"/>')
    for x, y, k in ((60, 1190, 1.5), (104, 1206, 1.2), (24, 1212, 1.3), (884, 1010, 1.1), (916, 1024, 1.3), (950, 1040, 1.0), (180, 985, 1.0), (152, 996, 1.2), (690, 1196, 1.2), (722, 1206, 1.5)):
        o.append(tree(x, y, k))
    # the lift, up the right side to the collar
    P = [(985, 1290), (884, 1112), (806, 940), (742, 786)]
    top = [(x, y - 92 * (1 - i * .17)) for i, (x, y) in enumerate(P)]
    for i, ((x, y), (u, v)) in enumerate(zip(P, top)):
        w = 8 - i * 1.3
        o.append(f'<path d="M{x} {y}L{u} {v}M{u - 17 + i * 2} {v}H{u + 17 - i * 2}" stroke="{INK}" stroke-width="{w:.1f}" stroke-linecap="round" fill="none"/>')
    for (a, b), (c, d) in zip(top, top[1:]):
        o.append(f'<path d="M{a} {b}Q{(a + c) / 2 + 4:.0f} {(b + d) / 2 + 13:.0f} {c} {d}" stroke="{INK}" stroke-width="3" fill="none"/>')
        for t, cl in ((.3, "#f0a0b0"), (.7, "#bfdcf6")):
            x, y = a + (c - a) * t + 2, b + (d - b) * t + 8 * t * (1 - t) * 3
            o.append(f'<path d="M{x:.0f} {y:.0f}v15" stroke="{INK}" stroke-width="3"/><path d="M{x - 11:.0f} {y + 27:.0f}h22" stroke="{INK}" stroke-width="5" stroke-linecap="round"/><circle cx="{x:.0f}" cy="{y + 18:.0f}" r="8" fill="{cl}"/>')
    # lodge, one light on
    h = Fig(150, 1330, 1, px=1.2, tol=.3, bands=9)
    h.puff([[(30, -100), (46, -100), (46, -50), (30, -50)]], "ink", lam=10, sheen=.2)
    h.puff([ellipse(0, -26, 60, 38, p=5)], "lilac", lam=26, fat=.8)
    h.flat(ellipse(0, -20, 17, 17, p=5), INK)
    h.flat(ellipse(0, -20, 13, 13, p=5), "#fff2ab")
    h.line([(0, -32), (0, -8)], INK, 3)
    h.line([(-12, -20), (12, -20)], INK, 3)
    h.puff(None, "white", strokes=[(smooth([(-70, -44), (-30, -74), (0, -92), (30, -74), (70, -44)], False), 14)], lam=14, sh=5)
    o.append(h.svg)
    o += [tiny(752, 1112, 1.35, "#f0a0b0", "#ffffff", 1), tiny(330, 1196, 1.45, "#7ea3da", INK, -1), tiny(604, 1206, 1.4, "#ffffff", "#d97b9d", 1), tiny(604, 836, 1.0, "#57429a", "#f0a0b0", -1)]
    o.append(headline(("ski softly.",), 78, 236, 186, 0, "white", "#32246c", px=.9))
    n_, _, _ = letters("BIG LUMP", 62, 1384, .4, kern=1, space=72, tilt={0: -3, 1: 5, 2: 3, 4: -3, 5: 2, 6: -1, 7: 7}, sink={1: 2, 6: 3}, cols={i: "lilac" for i in range(8)}, tol=.5)
    o.append(pile(n_, [p.polys for p in n_], 6, (0, 6)))
    o.append(tag(826, 1376, .74, 5, ("goose down,", "one mountain.")))
    svg("poster", 1024, 1536, "".join(o))


def deck():
    """The team board: a bed, made up, with somebody in it. Head at the nose, feet out at the tail."""
    f = Fig(152, 0, 1, px=.9, tol=.5, bands=12)
    f.flat([(-160, -10), (160, -10), (160, 1570), (-160, 1570)], "#9c88d6")
    f.puff([ellipse(0, 1430, 200, 220, p=5)], "lilac", lam=70, fat=.8, px=.5, own=False)
    f.puff([pillow(0, 176, 336, 380, 6)], "white", lam=90, fat=1.0, px=.6)
    for s_ in (-1, 1):
        f.puff([turn(ellipse(s_ * 58, 1420, 39, 74, p=2.3), s_ * 9, s_ * 58, 1420)], "sky", [smooth([(s_ * 58 - 44, 1376), (s_ * 58, 1386), (s_ * 58 + 44, 1376)], False)], lam=36, pinch=3)
        f.puff([turn(ellipse(s_ * 62, 1470, 33, 26, p=2.3), s_ * 9, s_ * 58, 1420)], "blush", lam=26, sh=0)
    rows, y, i = [], 1300, 0
    while y > 350:
        rows.append((0, y, 184, 58, 1.6 * (-1) ** i))
        y -= 88
        i += 1
    kw = dict(lam=40, gl=24, pw=10, pinch=7, gather=.24)
    for i, r_ in enumerate(rows):
        body(f, [r_], "butter", {0: 2 if i % 2 else 3}, 14, seed=i, px=.7, **kw)
    face(f, 0, 214, 1.5, "a", "lilac", -7)
    f.last = "butter"
    body(f, [(0, 338, 186, 62, -2)], "sky", {0: 3}, 16, **kw)
    o = [f.svg]
    for t, yy, k_, kn in (("BIG", 1104, .285, 58), ("LUMP", 1186, .243, 2)):
        n_, _, xe = letters(t, 0, 0, k_, kern=kn, tilt={0: -3, 1: 3, 2: 2, 3: 5}, cols={i: "lilac" for i in range(4)}, tol=.3)
        w = xe - kn * k_
        o.append(f'<g transform="translate({152 - w / 2:.1f} {yy})">{pile(n_, [p.polys for p in n_], 6, (0, 6))}</g>')
    svg("deck", 304, 1560, "".join(o))


if __name__ == "__main__":
    want = sys.argv[1:]
    for f in (wordmark, badge, lockup, pattern, billboard_a, billboard_b, poster, deck):
        if not want or f.__name__.replace('_', '-') in want:
            f()
