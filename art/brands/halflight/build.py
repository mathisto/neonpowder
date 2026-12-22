"""Draws Halflight. One idea everywhere: the light comes down from the top, and has got exactly halfway.

    python art/brands/halflight/build.py

Every board, the poster and the ridge share one world: x across, y down, the ridge near y = 1180. A deck is a
304-wide window on it, so Forty, Twelve and One stood edge to edge make one skyline, at three times of morning.
"""
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "kit"))
from type import word  # noqa: E402

SLATE, NIGHT, BLUE, PEACH = "#2c3b50", "#18222f", "#d3e3ee", "#ffb48a"
STEEL, ROSE, CREAM = "#7f9db5", "#e98f7c", "#fbe9d3"

# ---------------------------------------------------------------- color


def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _lab(h):
    r, g, b = (_lin(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5))
    l, m, s = (max(v, 0) ** (1 / 3) for v in (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b,
                                              0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b,
                                              0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b))
    return (0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)


def _hex(L, a, b):
    l, m, s = (v ** 3 for v in (L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.2914855480 * b))
    o = []
    for v in (4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
              -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s):
        v = min(1, max(0, v))
        o.append(round(255 * (12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055)))
    return "#%02x%02x%02x" % tuple(o)


def mix(a, b, t):
    """Mixed by eye, not by wire: OKLab keeps peach into blue from going to mud."""
    A, B = _lab(a), _lab(b)
    return _hex(*(A[i] + (B[i] - A[i]) * t for i in range(3)))


# ---------------------------------------------------------------- a drawing


class Art:
    def __init__(self, w, h):
        self.w, self.h, self.defs, self.out, self.n = w, h, [], [], 0

    def id(self):
        self.n += 1
        return f"a{self.n}"

    def add(self, *s):
        self.out.extend(s)
        return self

    def grad(self, stops, x1, y1, x2, y2, fine=5):
        """Linear gradient in this drawing's units; stops are (at, color[, opacity])."""
        k, o = self.id(), []
        for i, s in enumerate(stops):
            o.append(self._stop(s[0], s[1], s[2] if len(s) > 2 else 1))
            if i + 1 < len(stops) and stops[i + 1][0] > s[0]:
                e = stops[i + 1]
                for j in range(1, fine):
                    t = j / fine
                    so, eo = s[2] if len(s) > 2 else 1, e[2] if len(e) > 2 else 1
                    o.append(self._stop(s[0] + (e[0] - s[0]) * t, mix(s[1], e[1], t), so + (eo - so) * t))
        self.defs.append(f'<linearGradient id="{k}" gradientUnits="userSpaceOnUse" x1="{x1:g}" y1="{y1:g}" x2="{x2:g}" y2="{y2:g}">{"".join(o)}</linearGradient>')
        return f"url(#{k})"

    def glow(self, stops, cx, cy, r, sy=1.0):
        k = self.id()
        o = "".join(self._stop(s[0], s[1], s[2] if len(s) > 2 else 1) for s in stops)
        self.defs.append(f'<radialGradient id="{k}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="{r:g}" gradientTransform="translate({cx:g} {cy:g}) scale(1 {sy:g})">{o}</radialGradient>')
        return f"url(#{k})"

    @staticmethod
    def _stop(at, c, o=1):
        return f'<stop offset="{at:.4f}" stop-color="{c}"' + (f' stop-opacity="{o:.3f}"' if o < 1 else "") + "/>"

    def clip(self, d, *body):
        k = self.id()
        self.defs.append(f'<clipPath id="{k}"><path d="{d}"/></clipPath>')
        return f'<g clip-path="url(#{k})">{"".join(body)}</g>'

    def rim(self, d, fill, light, dx=0.0, dy=5.0):
        """A dark shape with the dawn caught along one edge."""
        return self.clip(d, path(d, light), f'<path transform="translate({dx:g} {dy:g})" d="{d}" fill="{fill}"/>')

    def save(self, name):
        s = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}"><defs>{"".join(self.defs)}</defs>{"".join(self.out)}</svg>')
        with open(os.path.join(HERE, name + ".svg"), "w", encoding="utf-8", newline="\n") as f:
            f.write(s)
        return s


def path(d, fill, more=""):
    return f'<path d="{d}" fill="{fill}"{" " + more if more else ""}/>'


def rect(x, y, w, h, fill, more=""):
    return f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" fill="{fill}"{" " + more if more else ""}/>'


def poly(pts, close=True):
    return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + ("Z" if close else "")


def smooth(pts, close=True):
    """A soft curve through the points (Catmull-Rom)."""
    n, o = len(pts), [f"M{pts[0][0]:.1f} {pts[0][1]:.1f}"]
    g = (lambda i: pts[i % n]) if close else (lambda i: pts[min(max(i, 0), n - 1)])
    for i in range(n if close else n - 1):
        a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        o.append(f"C{b[0] + (c[0] - a[0]) / 6:.1f} {b[1] + (c[1] - a[1]) / 6:.1f} {c[0] - (d[0] - b[0]) / 6:.1f} {c[1] - (d[1] - b[1]) / 6:.1f} {c[0]:.1f} {c[1]:.1f}")
    return "".join(o) + ("Z" if close else "")


def place(x, y, k, *body, turn=0):
    return f'<g transform="translate({x:g} {y:g})' + (f" rotate({turn:g})" if turn else "") + f' scale({k:g})">{"".join(body)}</g>'


# ---------------------------------------------------------------- the letters
# Drawn from a post, a hill and a line. Low letters are exactly half as tall as tall ones, and the light stops there.

ASC, X, S, R, DESC = 240, 120, 58, 120, 62


def _h():
    c = 60                                              # the doorway: half a disc, as wide as it wants to be
    cx = S + c
    y = -math.sqrt(R * R - c * c)
    return f"M0 0V{-ASC}H{S}V{y:.2f}A{R} {R} 0 0 1 {cx + R} 0H{cx + c}A{c} {c} 0 0 0 {S} 0Z", cx + R


W_A, EYE = 212, 26


def _eye(w):
    """The hole in a and g: round to the left, square against the post."""
    t, b, x = -X + 35, -33, w - S
    return f"M{x} {t}V{b}H{S + EYE}A{EYE} {(b - t) / 2} 0 0 1 {S + EYE} {t}Z"


def _a():
    w = W_A
    return f"M60 0A60 60 0 0 1 60 {-X}H{w}V0Z" + _eye(w), w


def _g():
    w = W_A
    return f"M60 0A60 60 0 0 1 60 {-X}H{w}V6A56 56 0 0 1 {w - 56} {DESC}H26V20H{w - S - 14}A14 14 0 0 0 {w - S} 6V0Z" + _eye(w), w


def _l():
    return f"M0 0V{-ASC}H{S}V0Z", S


BAR = 42


def _f():
    b, o = 32, 78
    return (f"M{b} 0V{-X + BAR}H0V{-X}H{b}V{-ASC + o}A{o} {o} 0 0 1 {b + o} {-ASC}H{b + 116}V{-ASC + 50}H{b + S + 18}A18 18 0 0 0 {b + S} {-ASC + 68}V{-X}H{b + 110}V{-X + BAR}H{b + S}V0Z", b + 116)


def _i():
    r = 42
    return f"M{r - S / 2} 0V{-X}H{r + S / 2}V0ZM0 {-X - 34}A{r} {r} 0 0 1 {2 * r} {-X - 34}Z", 2 * r


def _t():
    b, o, w = 32, 74, 146
    return (f"M{b} {-o}V{-X + BAR}H0V{-X}H{b}V-206H{b + S}V{-X}H{w}V{-X + BAR}H{b + S}V-58A12 12 0 0 0 {b + S + 12} -46H{w}V0H{b + o}A{o} {o} 0 0 1 {b} {-o}Z", w)


LETTER = {"h": _h, "a": _a, "l": _l, "f": _f, "i": _i, "g": _g, "t": _t}
#       space after each letter of the name, by eye
GAPS = [24, 38, 22, 26, 24, 26, 38, 18, 0]


def name(fill, part=(0, 9)):
    """The word, or a stretch of it, baseline at 0."""
    o, x = [], 0
    for ch, gap in list(zip("halflight", GAPS))[slice(*part)]:
        d, w = LETTER[ch]()
        o.append((x, d))
        x += w + gap
    x -= gap
    return "".join(f'<path transform="translate({x0:g} 0)" d="{d}" fill="{fill}" fill-rule="evenodd"/>' for x0, d in o), x


def lit(art, top=PEACH, low=BLUE):
    return art.grad([(0, top), (0.5, top), (0.5, low), (1, low)], 0, -ASC, 0, 0, fine=1)


def mark(fill):
    d, w = _h()
    return path(d, fill), w


# ---------------------------------------------------------------- the ridge


def ridge(keys, seed, rough=0.17, step=5.0):
    """Hand-set summits and saddles, broken into rock between them."""
    rnd, pts = random.Random(seed), []

    def cut(a, b, k):
        L = b[0] - a[0]
        if L < step:
            return [a]
        t = 0.5 + rnd.uniform(-0.14, 0.14)
        m = (a[0] + L * t, a[1] + (b[1] - a[1]) * t + rnd.uniform(-1, 1) * L * k)
        return cut(a, m, k) + cut(m, b, k)

    for a, b in zip(keys, keys[1:]):
        pts += cut(a, b, rough)
    return pts + [keys[-1]]


FAR = ridge([(-1300, 1090), (-1080, 1030), (-900, 1130), (-760, 1040), (-620, 1108), (-470, 1012), (-330, 1100), (-180, 1050), (-60, 1106), (60, 1078), (170, 1108), (300, 1062), (392, 988),
             (470, 1052), (560, 1010), (650, 1092), (760, 1128), (860, 1080), (990, 1004), (1130, 1090), (1290, 1030), (1500, 1110), (1800, 1060)], 4, 0.15)
MID = ridge([(-1300, 1150), (-1060, 1160), (-900, 1090), (-700, 1150), (-540, 1096), (-400, 1168), (-240, 1120), (-110, 1176), (20, 1118), (150, 992), (236, 1096), (310, 1146), (430, 1112),
             (520, 1166), (640, 1140), (742, 1196), (800, 1190), (900, 1106), (1010, 1150), (1160, 1080), (1330, 1168), (1560, 1110), (1800, 1160)], 11, 0.17)
NEAR = ridge([(-1300, 1210), (-900, 1230), (-640, 1176), (-420, 1226), (-180, 1196), (40, 1230), (210, 1204), (360, 1236), (560, 1190), (700, 1232), (880, 1210), (1100, 1236), (1400, 1190), (1800, 1240)], 23, 0.12)
# summits that get a face: x of the summit, how far down the rib runs, which way it leans
FACES = {"FAR": [(-760, 150, 20), (-470, 170, -26), (392, 170, 22), (560, 150, -18), (990, 170, 26), (1290, 150, 20)],
         "MID": [(-540, 120, 18), (150, 220, 30), (900, 150, -24), (1160, 160, 24)]}


def faces(line, spots, seed):
    """The side of each summit that looks at the light: from the summit, down a crooked rib, back up the skyline."""
    o = []
    for n, (sx, deep, lean) in enumerate(spots):
        rnd = random.Random(seed * 100 + n)
        i = min((p for p in range(len(line)) if abs(line[p][0] - sx) < 26), key=lambda p: line[p][1])
        x, y = line[i]
        j = i
        low = line[i][1]
        while j + 1 < len(line) and line[j][0] - x < deep * 0.95 and line[j][1] <= low + 30:
            low = max(low, line[j][1])
            j += 1
        rib, ry, rx = [], y, x
        while ry < y + deep:
            d = rnd.uniform(0.05, 0.12) * deep
            ry += d
            rx += lean * d / deep + rnd.uniform(-0.5, 0.62) * d
            rib.append((rx, ry))
        far, qx, qy = [], line[j][0], line[j][1]
        while qy < y + deep:
            d = rnd.uniform(0.06, 0.14) * deep
            qy += d
            qx += rnd.uniform(-0.15, 0.75) * d
            far.append((qx, qy))
        o.append(poly(line[i:j] + far + rib[::-1]))
    return o


def sheet(line, floor):
    return poly([(line[0][0], floor)] + line + [(line[-1][0], floor)])


def moon(art, x, y, r, sky):
    """An old moon, the only kind you see before sunrise: thin, its lit side toward the light below."""
    a = 0.60
    d = f"M0 {-r}A{r} {r} 0 0 0 0 {r}A{r * a:.2f} {r} 0 0 1 0 {-r}Z"
    return f'<g transform="translate({x} {y}) rotate(-52)"><circle r="{r}" fill="{mix(sky, STEEL, .3)}"/>{path(d, CREAM)}</g>'


SKY = {
    "forty": [(0, "#141d2a"), (.3, "#1f2f44"), (.56, "#334d69"), (.74, "#5e7891"), (.86, "#9a98a3"), (.94, "#d8a08c"), (1, "#f6a67f")],
    "twelve": [(0, "#54748f"), (.3, "#86a7bf"), (.55, "#c0d3da"), (.72, "#ecdccb"), (.88, "#ffc6a0"), (1, "#f39b80")],
    "one": [(0, "#9fc0d5"), (.32, "#cfdfe4"), (.56, "#fae8d0"), (.8, "#ffd0a2"), (1, "#ff9f6e")],
}
#            far range, mid, near, face tint, snow top, snow foot, wind line
LAND = {
    "forty": ("#7d7f90", "#3d526b", "#263a50", "#a9adb9", "#5b758f", "#2b3e54", "#7d95aa"),
    "twelve": ("#c79f9d", "#7089a2", "#48627c", "#f6c3a6", "#b4cad8", "#6d8ca6", "#dbe6ea"),
    "one": ("#eba88f", "#a78f9f", "#5b7892", "#ffdcba", "#cfdee6", "#86a6bd", "#f1efe8"),
}


def scene(art, when, x0=0.0, x1=304.0, y0=0.0, y1=1560.0, ground=True, sky=None, light=(772, 1186, 1.0)):
    # sky: a plain one of its own; light: where the rings start
    far, mid, near, tint, s0, s1, wind = LAND[when]
    o = [rect(x0, y0, x1 - x0, 1240 - y0, art.grad(sky or SKY[when], 0, y0, 0, 1130))]
    if sky:
        o.append(rings(art, *light) if light else "")
    elif when == "forty":
        o.append(moon(art, 152, 236, 74, "#1d2c40"))
    elif when == "twelve":
        o.append(clouds(art))
    else:
        o.append(rings(art, *light))
    mist = {"forty": "#8390a4", "twelve": "#e5c3bb", "one": "#ffd6b4"}[when]
    for k, line, c, deep in (("FAR", FAR, far, 1240), ("MID", MID, mid, 1260), ("NEAR", NEAR, near, 1300)):
        d = sheet(line, 1330)
        o.append(path(d, art.grad([(0, c), (1, mix(c, mist if k != "NEAR" else s0, .5))], 0, 1000 if k != "NEAR" else 1180, 0, deep)))
        if k in FACES:
            o.append(art.clip(d, *(path(f, art.grad([(0, tint, .75), (1, tint, 0)], 0, 985, 0, 1200)) for f in faces(line, FACES[k], 7))))
    if ground:
        o.append(snow(art, when, x0, x1, y1))
    return "".join(o)


def pill(x0, x1, y, h):
    r = h / 2
    return f"M{x0 + r} {y}H{x1 - r}A{r} {r} 0 0 1 {x1 - r} {y + h}H{x0 + r}A{r} {r} 0 0 1 {x0 + r} {y}Z"


def clouds(art):
    """Cloud in long flat shelves, slid in from either side, lit from under."""
    o = []
    for y, h, rows in ((126, 46, ((200, 452), (200, 548), (200, 500))), (318, 46, ((470, 760), (392, 760)))):
        fill = art.grad([(0, "#c9d8e0"), (.3, "#eee6dc"), (.65, "#ffcfae"), (1, "#f2907a")], 0, y, 0, y + h * len(rows))
        o.append(path("".join(pill(a, b, y + i * h - (.5 if i else 0), h + .5) for i, (a, b) in enumerate(rows)), fill, 'fill-rule="nonzero"'))
    return "".join(o)


RINGS = ((1080, "#c6dbe4"), (850, "#e6e8de"), (640, "#fde3c4"), (450, "#ffcfa0"), (280, "#ffb780"))


def rings(art, x, y, k=1.0):
    """The light behind the notch, a minute off: hard steps. The sun itself is never drawn."""
    o = [f'<circle cx="{x}" cy="{y}" r="{r * k:g}" fill="{c}"/>' for r, c in RINGS]
    o.append(f'<ellipse cx="{x}" cy="{y}" rx="{270 * k:g}" ry="{150 * k:g}" fill="{art.glow([(0, "#fff3de"), (.3, "#ffe9c9", .9), (1, "#ffc592", 0)], x, y, 270 * k, .55)}"/>')
    return "".join(o)


def turns(art, spine, n, wide, groove, plume, first=1):
    """Powder turns down a hill in shade: a thin groove, and at each turn the snow it threw, catching the light.

    spine(t) is the line down the hill, t from 0 (far) to 1 (near); wide(t) the size of a turn there."""
    dark, thrown, N = [], [], 36
    for i in range(n):
        way = first if i % 2 == 0 else -first
        a, b, c = [], [], []
        for j in range(N + 1):
            u = j / N
            t = (i + u) / n
            x, y = spine(t)
            w = wide(t)
            bow = math.sin(math.pi * u)
            late = math.sin(math.pi * u ** 1.35)         # most of it leaves late in the turn
            px = x + way * w * bow
            g = w * (.055 + .05 * bow)
            a.append((px - way * g, y - g * .3 * way))
            b.append((px + way * g, y + g * .3 * way))
            c.append((px + way * (g + w * .62 * max(0, late) ** 1.25), y + w * .20 * late))
        dark.append(poly(a + b[::-1]))
        thrown.append(poly(b + c[::-1]))
    return path("".join(thrown), plume) + path("".join(dark), groove, 'fill-rule="nonzero"')


def snow(art, when, x0, x1, y1):
    *_, s0, s1, wind = LAND[when]
    top = [(x, 1276 + 16 * math.sin(x / 210 + .6) + 9 * math.sin(x / 83)) for x in range(-900, 1840, 60)]
    o = [path(smooth(top, False) + f"L1800 {y1}L-900 {y1}Z", art.grad([(0, s0), (1, s1)], 0, 1262, 0, y1))]
    for dy, a, b in ((74, 170, 1.1), (168, 240, 2.7)):   # wind lips
        up = [(x, 1276 + dy + 26 * math.sin(x / a + b) + 7 * math.sin(x / 61 + b)) for x in range(-900, 1840, 40)]
        dn = [(x, y + 26 + 20 * math.sin(x / (a * .8))) for x, y in up]
        o.append(path(smooth(up, False) + "L" + smooth(dn[::-1], False)[1:] + "Z", art.grad([(0, wind, .5), (1, wind, 0)], 0, 1276 + dy - 26, 0, 1276 + dy + 50)))
    if when == "one":
        y0 = 1278
        o.append(turns(art, lambda t: (764 - 10 * t, y0 + (y1 + 30 - y0) * t ** 1.5), 5, lambda t: 9 + 74 * t ** 1.3, "#5f82a0", "#fffaf1"))
    return "".join(o)


# ---------------------------------------------------------------- the boards


def deck(file, when, n, m, foot=1494):
    art = Art(304, 1560)
    art.add(f'<g transform="translate({-304 * n} 0)">{scene(art, when, 304 * n, 304 * n + 304)}</g>')
    if m:
        d, w = mark(lit(art, *m))
        k = 150 / w
        art.add(place(152 - 75, foot, k, d))
    art.save(file)


def base():
    """Underneath: the word as long as the board, and the light stopping halfway up it."""
    art = Art(304, 1560)
    k = 1290 / name("")[1]
    line = 128                                          # the halfway line, down the length of the board
    art.add(rect(0, 0, 304, 1560, SLATE), rect(0, 0, line + 1, 1560, PEACH))
    clear = 9                                           # the low letters stand just under it
    cut = .5 - clear / k / ASC
    d, w = name(art.grad([(0, SLATE), (cut, SLATE), (cut, PEACH), (1, PEACH)], 0, -ASC, 0, 0, fine=1))
    art.add(f'<g transform="translate({line + clear + X * k:.2f} {1560 - 135}) rotate(-90) scale({k:.4f})">{d}</g>')
    art.save("base")


# ---------------------------------------------------------------- marks


def badge(art, x=0.0, y=0.0, k=1.0):
    """The h as a place: a lift tower and a hill, standing in the half-light."""
    d, w = _h()
    s = 178 / w
    circ = "M156 4A152 152 0 1 1 155.99 4Z"
    base_y = 226
    half = base_y - X * s
    b = art.clip(circ, rect(0, 0, 312, 240, BLUE), rect(0, 0, 312, half, PEACH), rect(0, base_y - 1, 312, 90, SLATE), place(156 - 89, base_y, s, path(d, SLATE)))
    return place(x, y, k, b)


def marks():
    art = Art(1872, 312)
    d, w = name(lit(art))
    k = min(296 / (ASC + DESC), 1832 / w)
    art.add(place((1872 - w * k) / 2, 156 + k * (ASC - DESC) / 2, k, d)).save("wordmark")
    print("name", w, "scale", round(k, 3))

    # two lines for two halves: the top one stands on the disc's own horizon
    art = Art(936, 312)
    (d1, w1), (d2, w2) = name(PEACH, (0, 4)), name(BLUE, (4, 9))
    k, x = 0.53, 352
    y = 4 + ASC * k
    art.add(badge(art, 24, 4, .974), place(x, y, k, d1), place(x, y + 14 + ASC * k, k, d2)).save("lockup")
    print("lockup", w1 * k, w2 * k)

    art = Art(312, 312)
    art.add(badge(art)).save("badge")


def pattern():
    art = Art(624, 312)
    W = 624
    art.add(rect(0, 0, W, 312, art.grad([(0, "#22303f"), (.26, "#34485f"), (.44, "#6d879e"), (.54, "#c2b5b0"), (.63, PEACH), (.72, "#ffc9a4")], 0, 0, 0, 312)))

    def roll(y, a, seed, c):
        rnd = random.Random(seed)
        ph = [rnd.uniform(0, 6.28) for _ in range(5)]
        f = lambda x: y + sum(a / (i + 1) ** 1.15 * math.sin(2 * math.pi * (i + 1) * x / W + ph[i]) for i in range(5))
        art.add(path(poly([(-4, 320)] + [(x, f(x)) for x in range(-4, W + 5, 4)] + [(W + 4, 320)]), c))
    roll(212, 11, 3, mix(ROSE, STEEL, .5))
    roll(234, 13, 8, "#55708a")
    roll(264, 12, 5, SLATE)
    art.save("pattern")


# ---------------------------------------------------------------- the ads


def line(art, text, size, x, y, top, low, font="jost", weight=600, track=0.0, right=False):
    """A headline set like the name: the light has come down as far as the low letters."""
    w = word(text, font, weight, size, track)
    half = word("o", font, weight, size).y0 * 1.012      # round letters stand a hair over the line
    fill = top if top == low else art.grad([(0, top), (.5, top), (.5, low), (1, low)], 0, 2 * half, 0, 0, fine=1)
    return w.at(x - (w.x1 if right else w.x0), y, 1, f'fill="{fill}"')


def signature(art, x, y, width, top, low, right=False):
    d, w = name(lit(art, top, low))
    k = width / w
    return place(x - (width if right else 0), y, k, d)


def billboard_a():
    """Broad day, or nearly. Somebody has already been."""
    art = Art(2048, 1024)
    k, x0 = .86, -900
    x1, y0 = x0 + 2048 / k, 1180 - 640 / k
    art.add(f'<g transform="scale({k}) translate({-x0} {-y0:.2f})">', scene(art, "one", x0, x1, y0, 1600, ground=False, sky=[(0, "#9fc0d5"), (1, "#a9c8da")], light=(1000, 1200, 1.42)),
            "</g>")
    crest = [(-80, 758), (260, 748), (640, 728), (1000, 694), (1330, 668), (1580, 660), (1800, 674), (2140, 716)]
    art.add(path(smooth(crest, False) + "L2140 1100L-80 1100Z", art.grad([(0, "#dfe6e6"), (.16, "#bfd2dd"), (.5, "#9ab7ca"), (1, "#7899b2")], 1580, 650, 1380, 1080)))
    art.add(path(smooth([(-80, 900), (330, 850), (700, 842), (960, 880), (1130, 950), (1240, 1060)], False) + "L-80 1100Z", art.grad([(0, "#b3c9d7"), (1, "#8aa9c0")], 300, 850, 380, 1050)))
    spine = lambda t: (1570 - 130 * t ** 1.4, 666 + 400 * t ** 1.45)
    art.add(turns(art, spine, 6, lambda t: 16 + 176 * t ** 1.2, "#4f7391", "#fffaf1"))
    art.add(line(art, "If you can read this,", 168, 96, 216, SLATE, SLATE), line(art, "you\u2019re late.", 168, 96, 400, SLATE, SLATE))
    art.add(signature(art, 96, 960, 430, SLATE, SLATE))
    art.save("billboard-a")


def capsule(x0, y0, r0, x1, y1, r1):
    """A limb: two rounds and the skin between them."""
    a = math.atan2(y1 - y0, x1 - x0)
    b = math.acos(max(-1, min(1, (r0 - r1) / (math.hypot(x1 - x0, y1 - y0) or 1))))
    p = lambda x, y, r, t: f"{x + r * math.cos(t):.1f} {y + r * math.sin(t):.1f}"
    return f"M{p(x0, y0, r0, a + b)}A{r0} {r0} 0 1 1 {p(x0, y0, r0, a - b)}L{p(x1, y1, r1, a - b)}A{r1} {r1} 0 0 1 {p(x1, y1, r1, a + b)}Z"


def chair(art):
    """The first chair, from the one behind it. Origin at the grip on the rope; the seat hangs 330 below."""
    iron, edge, coat, lite = "#1b2636", "#ffbd95", "#34506b", "#ffc9a6"
    o = []
    # hanger: one bent pipe, a loop to sit in
    loop = "M0 -14V70C0 92 0 96 -26 96H-128C-150 96 -160 108 -160 130V384"
    loop2 = "M0 70C0 92 0 96 26 96H128C150 96 160 108 160 130V384"
    for q in (loop, loop2):
        o.append(f'<path d="{q}" fill="none" stroke="{edge}" stroke-width="15" stroke-linejoin="round"/>')
    for q in (loop, loop2):
        o.append(f'<path transform="translate(2 3)" d="{q}" fill="none" stroke="{iron}" stroke-width="13" stroke-linejoin="round"/>')
    o.append(path("M-26 -26H26Q34 -26 34 -16V6Q34 14 26 14H-26Q-34 14 -34 6V-16Q-34 -26 -26 -26Z", iron))
    # legs hang in front of the seat, seen under it
    trouser = "#22324a"
    o.append(art.rim(capsule(-108, 380, 34, -118, 494, 25), trouser, lite, -4, 3))
    o.append(art.rim(capsule(-46, 380, 34, -36, 482, 25), trouser, lite, -4, 3))
    # the board on the front foot, its underside to us
    bk = "M-190 0C-190 -26 -168 -34 -140 -32C-60 -24 60 -24 140 -32C168 -34 190 -26 190 0C190 26 168 34 140 32C60 24 -60 24 -140 32C-168 34 -190 26 -190 0Z"
    b = art.clip(bk, rect(-200, -40, 400, 41, PEACH), rect(-200, 0, 400, 40, "#3d5878"), place(-132, 19, .165, name(art.grad([(0, SLATE), (.5, SLATE), (.5, PEACH), (1, PEACH)], 0, -ASC, 0, 0, fine=1))[0]))
    o.append(path("M-146 480H-92Q-86 480 -86 488V524H-152V488Q-152 480 -146 480Z", iron))
    o.append(path("M-64 468H-12Q-6 468 -6 476V508Q-6 520 0 526Q4 536 -8 536H-60Q-72 536 -72 524V476Q-72 468 -64 468Z", iron))
    o.append(place(-104, 540, 1, b, turn=9))
    # the rider: a coat, a hat, one arm up with something hot
    body = "M-150 372C-154 300 -148 246 -122 224C-108 212 -94 208 -76 208C-56 208 -42 212 -28 224C-4 246 4 300 2 372Z"
    o.append(art.rim(body, coat, lite, -5, 6))
    arm = capsule(-22, 250, 27, 26, 304, 21)
    fore = capsule(28, 304, 22, 41, 236, 19)
    o.append(art.rim(fore, coat, lite, -5, 1))
    o.append(art.rim(arm, "#2e475f", lite, -3, 5))
    o.append(path("M24 174H62L58 214Q57 220 50 220H36Q29 220 28 214Z", CREAM))
    o.append(path("M22 206Q22 196 34 196H52Q60 196 60 206V226Q60 238 48 238H36Q22 238 22 226Z", iron))
    for dx, h, c in ((0, 0, .75), (15, -8, .5)):
        o.append(f'<path d="M{36 + dx} {164 + h}C{26 + dx} {146 + h} {50 + dx} {134 + h} {40 + dx} {112 + h}C{34 + dx} {98 + h} {46 + dx} {88 + h} {44 + dx} {74 + h}" fill="none" stroke="#fff1df" stroke-opacity="{c}" stroke-width="6" stroke-linecap="round"/>')
    o.append(path("M-112 226Q-76 250 -40 226L-44 200H-108Z", "#24374c"))                       # collar
    head = "M-118 164C-118 128 -100 106 -74 106C-48 106 -32 128 -32 162C-32 194 -50 214 -75 214C-100 214 -118 196 -118 164Z"
    o.append(art.rim(head, "#263a50", lite, -5, 5))
    hat = "M-122 172C-126 124 -106 94 -75 94C-44 94 -24 124 -28 172Q-75 184 -122 172Z"
    o.append(art.rim(hat, "#dd8a70", "#ffe2c8", -5, 6))
    o.append(path("M-124 158Q-75 172 -26 158L-27 184Q-75 197 -123 184Z", "#b96a5c"))
    # the back of the chair, in front of the coat: three slats
    for y in (292, 330, 368):
        o.append(path(f"M-168 {y}H168Q174 {y} 174 {y + 6}V{y + 18}Q174 {y + 24} 168 {y + 24}H-168Q-174 {y + 24} -174 {y + 18}V{y + 6}Q-174 {y} -168 {y}Z", iron) + rect(-168, y, 336, 4, edge))
    return "".join(o)


def tower(art, x, y, k, c):
    return place(x, y, k, rect(-9, 0, 18, 420, c), path("M-92 -12H92V6L60 14H-60L-92 6Z", c), rect(-96, 6, 34, 12, c), rect(62, 6, 34, 12, c))


def billboard_b():
    """The first chair, an empty seat, and the whole sky to look at."""
    art = Art(2048, 1024)
    k, x0, y0 = 1.0, -390, 1180 - 842
    dusk = [(0, "#1c2939"), (.36, "#30475f"), (.62, "#5d7c97"), (.8, "#a9a8b0"), (.92, "#f0b498"), (1, "#ffb189")]
    art.add(f'<g transform="translate({-x0} {-y0})">', scene(art, "forty", x0, x0 + 2048, y0, 1500, ground=False, sky=dusk, light=None), "</g>")
    art.add(path(smooth([(-80, 960), (300, 938), (760, 950), (1200, 928), (1700, 946), (2140, 916)], False) + "L2140 1100L-80 1100Z", art.grad([(0, "#6d8aa4"), (1, "#3a5069")], 0, 930, 0, 1024)))
    # the rope runs away from us to the top of the ridge
    ax, ay, vx, vy = 1540, 104, 948, 800
    at = lambda t: (ax + (vx - ax) * t, ay + (vy - ay) * (t + .10 * math.sin(math.pi * t)))
    for t, tk in ((.93, .15), (.80, .27)):
        tx, ty = at(t)
        art.add(tower(art, tx, ty, tk, "#22334a"))
    up, dn = [], []
    for i in range(33):
        x, y = at(i / 32)
        w = 5.5 * (1 - i / 32) + 1.2
        up.append((x - w * .7, y - w * .7)), dn.append((x + w * .7, y + w * .7))
    art.add(path(poly([(1640, -24)] + up + dn[::-1] + [(1656, -20)]), "#1b2636"))
    art.add(place(ax, ay, 1.28, chair(art)))
    art.add(line(art, "Good morning.", 168, 96, 236, PEACH, BLUE), line(art, "Keep it down.", 168, 96, 420, PEACH, BLUE))
    art.add(signature(art, 96, 986, 430, PEACH, BLUE))
    art.save("billboard-b")


BOARD = ("M152 0C228 0 292 70 298 176C302 250 282 420 278 780C282 1140 302 1310 298 1384C292 1490 228 1560 152 1560"
         "C76 1560 12 1490 6 1384C2 1310 22 1140 26 780C22 420 2 250 6 176C12 70 76 0 152 0Z")


def poster():
    """A board stood in the snow, still showing what the sky did before you got up. The ridge runs straight through it."""
    art = Art(1024, 1536)
    k = .74
    ox, oy = 512 - 152 * k, 92
    x0, x1 = -ox / k, (1024 - ox) / k
    art.add(f'<g transform="translate({ox:.2f} {oy}) scale({k})">')
    art.add(scene(art, "one", x0, x1, -oy / k, 2000, ground=False, sky=[(0, "#94b8cf"), (1, "#a9c8da")], light=(152, 1150, 1.0)))
    art.add(path(smooth([(x, 1286 + 12 * math.sin(x / 190 + 1)) for x in range(-760, 1100, 60)], False) + "L1100 2000L-760 2000Z",
                 art.grad([(0, "#f2ebe2"), (.18, "#c6d8e2"), (1, "#84a5bd")], 0, 1280, 0, 1960)))
    art.add(turns(art, lambda t: (690 - 170 * t ** 1.3, 1292 + 262 * t ** 1.5), 7, lambda t: 9 + 92 * t ** 1.2, "#5f82a0", "#fffaf1"))
    stood = art.clip(BOARD, scene(art, "forty"))
    art.add(art.clip("M-80 -80H380V1462H-80Z", path(BOARD, "#fff3e2", 'transform="translate(-6.1 -2) scale(1.04 1.002)"'), stood))
    art.add("</g>")
    ty = oy + k * 1440
    # the drift it stands in, heaped where the tail went down
    drift = [(-60, ty + 62), (120, ty + 50), (270, ty + 26), (372, ty + 3), (446, ty - 8), (512, ty), (582, ty - 11), (660, ty + 4), (770, ty + 34), (910, ty + 64), (1084, ty + 78)]
    heap = smooth(drift, False) + "L1084 1540L-60 1540Z"
    art.add(path(heap, art.grad([(0, "#f7f1e8"), (.12, "#d9e4e9"), (.4, "#b3c9d7"), (1, "#7f9fb8")], 0, ty - 12, 0, 1536)))
    art.add(art.clip(heap, f'<ellipse cx="512" cy="{ty:.1f}" rx="150" ry="30" fill="{art.glow([(0, "#7d9cb5", .7), (.5, "#8dacc2", .4), (1, "#a9c1d1", 0)], 512, ty, 150, .2)}"/>'))
    w = word("Forty minutes ago", "jost", 600, 112)
    art.add(w.at(512 - (w.x0 + w.x1) / 2, 1376, 1, f'fill="{SLATE}"'))
    art.add(signature(art, 512 - 150, 1466, 300, SLATE, SLATE))
    art.save("poster")


if __name__ == "__main__":
    marks()
    pattern()
    deck("deck", "forty", 0, (PEACH, BLUE))
    deck("deck-2", "twelve", 1, ("#ffd3b3", "#23344a"))
    deck("deck-3", "one", 2, (SLATE, SLATE), 300)
    base()
    billboard_a()
    billboard_b()
    poster()
