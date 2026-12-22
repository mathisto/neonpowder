"""Sunday Racket: every piece of art, drawn from shapes.   python art/brands/sundayriot/build.py"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "kit")]
from letters import arc, cut, d, poly, ring, text  # noqa: E402

TURQ, TOM, MUST, COB, INK, CREAM = "#12b7b2", "#f4452a", "#ffba1f", "#1c3fd7", "#15110f", "#fff3dc"


def save(name, w, h, body, defs=""):
    s = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}"><defs>{defs}</defs>{body}</svg>'
    open(os.path.join(HERE, name + ".svg"), "w", encoding="utf8").write(s)


def P(dd, fill="none", stroke=None, w=0, cap="round", join="round", more=""):
    s = f' stroke="{stroke}" stroke-width="{w:g}" stroke-linecap="{cap}" stroke-linejoin="{join}"' if stroke else ""
    return f'<path d="{dd}" fill="{fill}"{s} {more}/>'


def G_(body, x=0, y=0, k=1, rot=0, more=""):
    return f'<g transform="translate({x:g} {y:g}) rotate({rot:g}) scale({k:g})" {more}>{body}</g>'


def lay(s, x, y, h, gap=7, fn=None):
    """A line of the alphabet at cap height h: (body path, counter path, width)."""
    gs, w = text(s, gap)
    k = h / 100
    f = fn or (lambda a, b: (x + a * k, y + b * k))
    B = C = ""
    for _, gx, _, b, c in gs:
        if fn:
            b, c = cut(b), cut(c)
        B += d(b, lambda a, q: f(a + gx, q))
        C += d(c, lambda a, q: f(a + gx, q))
    return B, C, w * k


def loud(B, C, face=CREAM, hole=INK, out=10, drop=(10, 10), ink=INK):
    """Letters with a hard outline and a block shadow, swept so there's no gap."""
    n = 5
    s = "".join(P(B, ink, ink, 2 * out, join="miter", more=f'transform="translate({drop[0] * i / n:g} {drop[1] * i / n:g})"') for i in range(n + 1))
    return s + P(B, face) + (P(C, hole) if C else "")


def crescendo(w, x0=26, x1=1832, top0=150, top1=252, mid=150):
    g = top1 / top0

    def fn(a, b):
        t = g ** (a / w)
        return x0 + (x1 - x0) * (t - 1) / (g - 1), mid + (b / 100 - 0.5) * top0 * t
    return fn


# ---- shapes, each a path around its own middle ----
def squig(n, a, w):
    """A wave of n humps, w wide each and a high, drawn from half circles."""
    x, out = -n * w / 2, [("M", [(-n * w / 2, 0)])]
    for i in range(n):
        out += [("C", [(x, (-a if i % 2 == 0 else a) * 1.33), (x + w, (-a if i % 2 == 0 else a) * 1.33), (x + w, 0)])]
        x += w
    return d(out)


def zig(n, a, w):
    return d([("M" if i == 0 else "L", [(-n * w / 2 + i * w, a if i % 2 == 0 else -a)]) for i in range(n + 1)])


def dome(r):
    return d([("M", [(-r, 0)])] + arc(0, 0, r, r, 180, 360) + [("Z", [])])


def disc(r):
    return d(ring(0, 0, r))


def tri(r):
    return d(poly(*[(r * math.cos(math.radians(a)), r * math.sin(math.radians(a))) for a in (-90, 30, 150)]))


def rect(w, h):
    return d(poly((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)))


def quarter(r):
    return d([("M", [(0, 0)]), ("L", [(r, 0)])] + arc(0, 0, r, r, 0, 90) + [("Z", [])])


def tile(items, W, H, vert=True):
    """Each item (x, y, reach, body) again wherever its reach crosses an edge."""
    out = ""
    for x, y, r, b in items:
        for i in (-1, 0, 1):
            for j in (-1, 0, 1) if vert else (0,):
                if -r < x + i * W < W + r and -r < y + j * H < H + r:
                    out += f'<g transform="translate({x + i * W:g} {y + j * H:g})">{b}</g>'
    return out


def ring_cloth(S, W=624, H=312, ground=TURQ):
    """Every shape is a noise, and it rings through the cloth until it meets the next one.
    S: (x, y, rot, path, line width or 0, sharp, core color, [(band width, color) outward], texture)."""
    n = max(len(s[7]) for s in S)
    out = f'<rect width="{W}" height="{H}" fill="{ground}"/>'
    for k in range(n, -1, -1):
        items = []
        for x, y, r, p, t, sharp, core, bands, tex in S:
            if k > len(bands):
                continue
            w = t + 2 * sum(q[0] for q in bands[:k])
            col = bands[k - 1][1] if k else core
            cap, join = ("square", "miter") if sharp else ("round", "round")
            if sharp and t and not k:
                cap = "butt"
            items.append((x, y, 230, f'<g transform="rotate({r})">{P(p, "none" if t else col, col if w else None, w, cap, join)}{tex if not k else ""}</g>'))
        out += tile(items, W, H)
    return out


def bars(n, w, h, gap):
    """n upright bars as one path, rising left to right."""
    t = n * w + (n - 1) * gap
    return "".join(d(poly((-t / 2 + i * (w + gap), h / 2), (-t / 2 + i * (w + gap), h / 2 - h * (0.5 + 0.5 * i / (n - 1))), (-t / 2 + i * (w + gap) + w, h / 2 - h * (0.5 + 0.5 * i / (n - 1))), (-t / 2 + i * (w + gap) + w, h / 2))) for i in range(n))


def hatch(n, w, h, gap, col):
    t = n * h + (n - 1) * gap
    return "".join(P(d(poly((-w / 2, y), (w / 2, y), (w / 2, y + h), (-w / 2, y + h))), col) for y in (-t / 2 + i * (h + gap) for i in range(n)))


def split(R, amp, n=6):
    """The mark's ring: Sunday on the left (a plain round), the racket on the right (a crash)."""
    p = [("M", [(0, R)])] + arc(0, 0, R, R, 90, 270)
    for i in range(1, 2 * n):
        t = math.radians(-90 + 90 * i / n)
        r = R + amp if i % 2 else R - amp * 0.35
        p.append(("L", [(r * math.cos(t), r * math.sin(t))]))
    return d(p + [("Z", [])])


def mark(r=150, face=None):
    """Drawn around its middle, about r in reach."""
    k = r / 150
    c = face or [MUST, INK, CREAM, TOM]
    b = P(split(116, 28), INK, INK, 16, join="miter") + P(split(116, 28), c[0]) + P(split(86, 20), c[1]) + P(split(72, 17), c[2]) + P(split(43, 12), c[3])
    return f'<g transform="scale({k:g})"><g transform="translate(-6 0)">{b}</g></g>'


def cloth():
    """The print. One repeat is a bar of noise: gong, zip, whistle, shout, clap, bell and a rising snare."""
    T, O, U, K, Q, I = TURQ, TOM, MUST, COB, CREAM, INK
    return ring_cloth([
        (104, 128, -20, dome(88), 0, 0, O, [(12, T), (14, Q), (11, T), (9, O), (11, T), (6, Q), (12, T)], ""),
        (334, 74, 8, zig(5, 30, 38), 30, 1, U, [(11, I), (11, T), (11, U), (11, T), (7, U), (11, T)], ""),
        (532, 78, 0, disc(44), 0, 0, Q, [(12, K), (11, T), (12, K), (11, T), (8, K), (11, T), (5, K), (10, T)], hatch(4, 62, 9, 9, K)),
        (262, 238, -10, squig(4, 31, 46), 30, 0, Q, [(11, K), (11, T), (11, Q), (11, T), (7, Q), (11, T)], ""),
        (458, 226, 20, tri(56), 0, 1, O, [(11, T), (12, U), (11, T), (8, O), (11, T)], ""),
        (34, 262, 0, disc(22), 0, 0, U, [(10, I), (10, T), (10, U), (10, T), (6, U), (10, T)], ""),
        (578, 228, 16, bars(3, 18, 92, 12), 0, 1, I, [(6, Q), (9, Q), (11, T), (8, I), (10, T)], ""),
    ])


def bolt(k=1, x=0, y=0, rot=0, id="cloth"):
    """The cloth as a fill for drawings: url(#cloth)."""
    return f'<pattern id="{id}" patternUnits="userSpaceOnUse" width="624" height="312" patternTransform="translate({x} {y}) rotate({rot}) scale({k})">{cloth()}</pattern>'


_n = [0]


def name(s, fn, out=10, drop=10, face=CREAM, a_face=MUST, hole=TOM, gap=9, back=True):
    """Lettering through fn(x, y in cap units), the A's in their own color."""
    b_, f_ = "", ""
    gs, _ = text(s, gap)
    B = "".join(d(cut(b), lambda a, q: fn(a + gx, q)) for _, gx, _, b, _ in gs)
    if back:
        _n[0] += 1
        n = max(1, round(drop))
        b_ = f'<g fill="{INK}" stroke="{INK}" stroke-width="{2 * out}" stroke-linejoin="miter"><path id="w{_n[0]}" d="{B}"/>' + "".join(f'<use href="#w{_n[0]}" x="{drop * i / n:g}" y="{drop * i / n:g}"/>' for i in range(1, n + 1)) + "</g>"
    for c, gx, _, b, k in gs:
        f = lambda a, q: fn(a + gx, q)
        f_ += P(d(cut(b), f), a_face if c == "A" else face) + (P(d(cut(k), f), INK if c == "A" else hole) if k else "")
    return b_ + f_


def line(s, x, y, h, w=None, **kw):
    """A straight line of lettering, top left at (x, y), cap height h (or squeezed to width w)."""
    k = h / 100
    t = text(s, kw.get("gap", 9))[1]
    if w:
        k = w / t
    return name(s, lambda a, b: (x + a * k, y + b * k), **kw)


def width(s, h, gap=9):
    return text(s, gap)[1] * h / 100


def small(s, x, y, size, col, font="familjen-grotesk", wt=700, end=False):
    import type as kit
    w = kit.word(s, font, wt, size)
    return w.at(x - (w.x1 if end else 0), y, 1, f'fill="{col}"')


def wordmark(**kw):
    w = text("SUNDAY RACKET", 9)[1]
    return name("SUNDAY RACKET", crescendo(w), **kw)


def lockup():
    """The mark, and the name in two lines that get louder."""
    s = G_(mark(146), 156, 156)
    a, b = text("SUNDAY", 9)[1], text("RACKET", 9)[1]
    X0, X1 = 334, 908
    f1 = lambda p, q: (X0 + p * (X1 - X0) / a, 24 + (92 - 10 * p / a) * q / 100)
    f2 = lambda p, q: (X0 + p * (X1 - X0) / b, 154 - 12 * p / b + (114 + 24 * p / b) * q / 100)
    return s + name("SUNDAY", f1, 9, 8) + name("RACKET", f2, 9, 8)


def echo(p, bands, start=0, join="round"):
    """The same outline again and again, further out: how we draw a noise. bands: (width, color) outward."""
    out, w = [], start
    for b, c in bands:
        w += 2 * b
        out.append(P(p, c, c, w, "round", join))
    return "".join(reversed(out))


# ---- pictures ----
JACKET = ("M-66 -96 L66 -96 L84 -34 C118 -40 132 -62 142 -92 L196 -262 L302 -230 L262 -40 C250 20 226 62 196 92 "
          "C188 150 190 220 196 300 L190 352 L-190 352 L-196 300 C-190 220 -188 150 -196 92 C-226 62 -250 20 -262 -40 L-302 -230 L-196 -262 L-142 -92 C-132 -62 -118 -40 -84 -34 Z")


def jacket():
    """A ski jacket pegged up by its cuffs, arms in the air. Neck at 0, 0; about 600 by 620."""
    o = 9
    s = P(JACKET, "url(#cloth)", INK, 2 * o)
    # cuffs, hem, collar
    for m in (1, -1):
        s += f'<g transform="scale({m} 1)">' + P("M196 -262 L302 -230 L292 -180 L181 -214 Z", TOM, INK, o) + P("M196 92 C176 70 158 34 150 -8", "none", INK, o) + '</g>'
    s += P("M-196 300 L196 300 L190 352 L-190 352 Z", COB, INK, o)
    s += "".join(P(f"M{x} 304 V348", "none", INK, 6) for x in range(-168, 170, 28) if abs(x) > 20)
    s += P("M-66 -96 L66 -96 L84 -34 L0 34 L-84 -34 Z", TOM, INK, o) + P("M-50 -96 L50 -96 L34 -58 L-34 -58 Z", INK, INK, o)
    # storm flap and zip
    s += P("M-20 14 L20 14 L20 352 L-20 352 Z", CREAM, INK, o)
    s += "".join(P(f"M{-7 if i % 2 else 7} {52 + i * 20} h{14 if i % 2 else -14}", "none", INK, 7, "butt") for i in range(14))
    s += P("M0 34 V74", "none", INK, 10) + P(disc(13), MUST, INK, 7, more='transform="translate(0 86)"')
    for m in (1, -1):  # pockets
        s += P(f"M{m * 66} 262 L{m * 140} 208", "none", INK, 26) + P(f"M{m * 66} 262 L{m * 140} 208", "none", MUST, 12)
    return s + G_(mark(44), 104, 84)


def peg(x, y, c, r=0):
    return G_(P("M-13 -34 L13 -34 L10 40 L2 40 L0 6 L-2 40 L-10 40 Z", c, INK, 7) + P("M-13 -6 H13", "none", INK, 7), x, y, 1, r)


def neighbor():
    """Mr. Aldercott at his window, Sunday, 7:40 in the morning. The only beige thing we own. 400 by 560, middle at 0."""
    BE, BE2, SK, SK2 = "#d9c7a3", "#b9a47c", "#f0b48c", "#d98f66"
    o = 9
    s = P(rect(400, 560), INK) + P(rect(364, 524), COB)
    s += '<clipPath id="pane"><path d="M-178 -270 H178 V262 H-178 Z"/></clipPath><g clip-path="url(#pane)">'
    # shoulders and pajamas
    s += P("M-182 262 C-176 170 -120 128 -52 118 L52 118 C120 128 176 170 182 262 Z", BE, INK, o)
    s += "".join(P(f"M{x} {y} V258", "none", BE2, 10, "butt") for x, y in ((-140, 176), (-104, 150), (-66, 136), (66, 136), (104, 150), (140, 176)))
    s += P("M-46 116 L0 186 L46 116 Z", SK, INK, o) + P("M-46 112 L-70 168 L0 190 L70 168 L46 112", "none", INK, o)
    # head
    s += P("M-46 40 V120 C-20 144 20 144 46 120 V40 Z", SK2, INK, o)
    s += P("M-92 -70 C-92 -150 92 -150 92 -70 V20 C92 96 40 108 0 108 C-40 108 -92 96 -92 20 Z", SK, INK, o)
    # nightcap, falling to one side
    s += P("M-98 -84 C-80 -190 40 -236 128 -176 C170 -146 172 -96 160 -52 C140 -96 118 -112 98 -84 Z", BE, INK, o)
    s += P("M-30 -176 C-20 -150 -20 -120 -28 -88 M36 -200 C46 -160 46 -120 38 -88 M100 -186 C104 -150 100 -120 88 -96", "none", BE2, 10)
    s += P("M-106 -98 H106 V-66 H-106 Z", CREAM, INK, o) + P(disc(24), CREAM, INK, o, more='transform="translate(160 -38)"')
    # eyes shut tight, brows, mustache, teeth
    for m in (1, -1):
        s += f'<g transform="scale({m} 1)">' + P("M18 -14 L62 -46", "none", INK, 17) + P("M26 6 L58 -4 M26 6 L58 18", "none", INK, 9) + '</g>'
    s += P("M-15 6 C-34 44 34 44 15 6", SK2, INK, 8)
    s += P("M-44 66 H44 V86 H-44 Z", CREAM, INK, 8) + P("M-22 66 V86 M0 66 V86 M22 66 V86", "none", INK, 6)
    s += P("M0 40 C-20 34 -52 42 -62 66 C-36 72 -14 66 0 54 C14 66 36 72 62 66 C52 42 20 34 0 40 Z", INK)
    # arms up, a finger in each ear
    for m in (1, -1):
        s += f'<g transform="scale({m} 1)">' + P("M168 262 L186 120 L136 34", "none", INK, 86, "butt") + P("M168 262 L186 120 L142 46", "none", BE, 68, "butt")
        s += P("M150 200 L160 130 L134 84 M186 214 L200 122 L166 58", "none", BE2, 9, "butt")
        s += P("M96 12 L128 16", "none", INK, 40) + P("M96 12 L128 16", "none", SK, 24)
        s += P("M112 -8 C130 -26 164 -14 166 12 C168 40 142 54 122 46 C108 40 104 8 112 -8 Z", SK, INK, o) + P("M124 26 H150 M122 10 H152", "none", INK, 7) + '</g>'
    s += "</g>"
    # sill and frame
    s += P(rect(382, 542), "none", CREAM, 24, join="miter") + P(rect(408, 568), "none", INK, 9, join="miter") + P(rect(354, 514), "none", INK, 9, join="miter")
    return s + P("M-228 268 H228 V312 H-228 Z", CREAM, INK, o)


def billboard_a():
    cx, cy, k = 1290, 400, 1.08
    s = P("M0 0 H2048 V1024 H0 Z", MUST)
    s += G_(echo(JACKET, [(30, TURQ), (30, MUST), (30, TOM), (30, MUST), (26, CREAM), (30, MUST), (18, COB)], 18), cx, cy, k)
    ly = cy - 250 * k
    s += P(f"M0 {ly - 44} Q{cx} {ly + 40} 2048 {ly - 44}", "none", INK, 12)
    s += G_(jacket(), cx, cy, k)
    s += peg(cx - 268, ly + 4, CREAM, -6) + peg(cx + 268, ly + 4, CREAM, 6)
    s += G_(neighbor(), 1822, 520, 0.98)
    y = 74
    for i, (t, h) in enumerate((("TURN", 160), ("THAT", 160), ("JACKET", 160), ("DOWN", 160))):
        s += line(t, 74, y, h, out=13, drop=14, a_face=CREAM, hole=TOM)
        y += 202
    s += P("M0 884 H2048 V1024 H0 Z", INK) + f'<g transform="translate(60 894) scale(.41)">{wordmark()}</g>'
    return s + small("Mr. Aldercott, next door, every Sunday since 1984", 1990, 966, 36, CREAM, end=True)


LEGS = (("M1500 920 L1420 660 L1330 436", -22, -1), ("M1640 920 L1806 672 L1716 398", -17, 1))


def foot(m):
    """Upside down: the leg comes up from below to 0, 0, the sole is on top, the ski on that."""
    o = 11
    ski = "M-310 -178 H214 C284 -178 322 -160 340 -112"
    s = P(ski, "none", INK, 62) + P(ski, "none", COB, 38) + P("M-250 -178 H-110 M170 -178 H240", "none", CREAM, 38, "butt") + P("M-190 -178 H-160", "none", MUST, 38, "butt")
    s += P("M-84 -152 H142 V-128 H-84 Z", INK, INK, 2 * o)
    s += P("M-88 10 L88 10 L92 -48 C130 -54 156 -84 150 -140 L-86 -140 Z", CREAM, INK, 2 * o)
    s += "".join(P(f"M-86 {y} H{x}", "none", INK, 24, "butt") + P(rect(48, 34), TOM, INK, 8, more=f'transform="translate({x - 44} {y})"') for y, x in ((-34, 88), (-94, 140)))
    s += P("M-112 -6 H112 V52 H-112 Z", MUST, INK, 2 * o)
    return f'<g transform="scale({m} 1)">{s}</g>'


def billboard_b():
    """Head first in the snow, legs in the air, still making a noise."""
    s = P("M0 0 H2048 V1024 H0 Z", TOM)
    both = LEGS[0][0] + LEGS[1][0]
    s += echo(both, [(32, CREAM), (32, TOM), (32, TURQ), (32, TOM), (28, MUST), (32, TOM), (24, CREAM), (32, TOM), (18, TURQ)], 102)
    for p, r, m in LEGS:
        x, y = map(float, p.split("L")[-1].split())
        s += P(p, "none", INK, 206, "butt") + P(p, "none", "url(#cloth)", 180, "butt")
        s += G_(foot(m), x, y, 1, r)
    snow = "M-20 900 C160 850 420 880 640 868 C860 856 1080 900 1290 866 C1340 816 1410 816 1456 846 C1510 794 1610 794 1656 846 C1710 806 1790 812 1832 866 C1900 850 1990 830 2068 850 V1050 H-20 Z"
    s += P(snow, CREAM, INK, 22)
    s += "".join(P(disc(r), CREAM, INK, 14, more=f'transform="translate({x} {y})"') for x, y, r in ((1300, 770, 26), (1246, 700, 14), (1580, 744, 20), (1922, 776, 28), (1978, 706, 15), (1572, 664, 12)))
    s += "".join(P(q, "none", TURQ, 12) for q in ("M1370 890 C1396 860 1426 860 1444 890", "M1556 892 C1584 858 1622 862 1636 896", "M1750 900 C1776 872 1806 876 1820 900"))
    y = 74
    for t, h, gp in (("WE HEARD", 146, 54), ("YOUR", 190, 58), ("PANTS", 232, 0)):
        s += line(t, 74, y, h, out=15, drop=16, a_face=MUST, hole=COB)
        y += h + gp
    return s + f'<g transform="translate(60 898) scale(.37)">{wordmark(out=13)}</g>'


def crash(r=112, wild=False, rings=False):
    """The left cymbal is Sunday, the right one is the racket."""
    o = 10
    q = disc if not wild else (lambda a: star(a, a * 0.17))
    out = ""
    for a, c in reversed(((r + 32, TURQ), (r + 54, CREAM), (r + 78, TURQ), (r + 94, CREAM), (r + 118, TURQ))):
        out += P(q(a), c)
    if rings:
        return out
    return P(q(r), MUST, INK, 2 * o, join="miter") + P(q(r * 0.64), "none", INK, 9, join="miter") + P(disc(r * 0.27), TOM, INK, 2 * o)


def star(R, amp, n=12):
    return d(poly(*[((R + (amp if i % 2 else -amp * 0.5)) * math.cos(math.pi * i / n), (R + (amp if i % 2 else -amp * 0.5)) * math.sin(math.pi * i / n)) for i in range(2 * n)]))


def poster():
    """The one-man band, built like a set of furniture: Sunday down his right side, the racket down his left."""
    W, H, o = 1024, 1536, 10
    fl, cx, cy = 1096, 512, 676
    s = P(f"M0 0 H{W} V{H} H0 Z", TURQ)
    c = [CREAM, COB, MUST]
    for i in range(9, -1, -1):  # the wall rings from the drum
        R = 236 + i * 84
        s += P(split(R + 40, 34 + R * 0.1), c[i % 3], more=f'transform="translate({cx} {cy})"') + P(split(R, 34 + R * 0.1), TURQ, more=f'transform="translate({cx} {cy})"')
    # a laminate floor, our own scribble
    s += P(f"M0 {fl} H{W} V{H} H0 Z", CREAM) + P(f"M0 {fl} H{W}", "none", INK, 14)
    import random
    rnd = random.Random(7)
    for j in range(7):
        for i in range(12):
            x, y = i * 92 + (46 if j % 2 else 0) + rnd.uniform(-14, 14), fl + 48 + j * 64 + rnd.uniform(-10, 10)
            s += G_(P(squig(3, 8, 13), "none", INK, 8), x, y, 1, rnd.uniform(0, 180))
    # skis: two long planks on a slant, tips curling up at the near end, each with a flat shadow
    for x, y, c1, c2 in ((700, 1172, TOM, CREAM), (376, 1282, COB, MUST)):
        ski = f"M{x + 330} {y - 66} L{x - 190} {y + 38} C{x - 250} {y + 50} {x - 286} {y + 30} {x - 292} {y - 20}"
        s += f'<g transform="translate(12 26)">{P(ski, "none", INK, 60)}</g>' + P(ski, "none", INK, 66) + P(ski, "none", c1, 44)
        s += P(f"M{x + 250} {y - 50} L{x + 190} {y - 38} M{x - 110} {y + 22} L{x - 170} {y + 34}", "none", c2, 44, "butt")
    # legs: a stack of cushions, and a bolt
    lx, rx = 392, 640
    for i, q in enumerate((MUST, CREAM, MUST, CREAM, MUST)):
        s += f'<rect x="{lx - 64}" y="{936 + i * 56}" width="128" height="56" rx="27" fill="{q}" stroke="{INK}" stroke-width="20"/>'
    bolt_ = f"M{rx} 900 L{rx + 56} 960 L{rx - 56} 1020 L{rx + 50} 1072 L{rx + 10} 1120"
    s += P(bolt_, "none", INK, 92, "butt", "miter") + P(bolt_, "none", TOM, 66, "butt", "miter")
    for x, y in ((lx, 1234), (rx + 14, 1140)):
        s += P(f"M{x - 74} {y - 44} H{x + 74} V{y + 34} H{x - 104} C{x - 106} {y + 4} {x - 92} {y - 8} {x - 74} {y - 12} Z", CREAM, INK, 2 * o) + P(f"M{x - 70} {y - 14} H{x + 74}", "none", INK, 16, "butt") + P(rect(34, 26), MUST, INK, 8, more=f'transform="translate({x - 34} {y - 14})"')
    s += G_(crash(108, rings=True), 146, 270) + G_(crash(112, True, True), 878, 270)
    # arms: a wave on one side, a bolt on the other
    la = "M352 590 C250 640 190 590 214 520 C236 456 160 440 140 330"
    ra = "M664 598 L836 606 L776 486 L902 456 L880 330"
    s += P(la, "none", INK, 78) + P(la, "none", TOM, 54) + P(ra, "none", INK, 78, "butt", "miter") + P(ra, "none", TOM, 54, "butt", "miter")
    # hips and body
    s += P("M306 822 H718 V926 H306 Z", COB, INK, 2 * o, join="miter") + "".join(P(f"M{x} 830 V918", "none", CREAM, 18, "butt") for x in range(338, 720, 58))
    s += P("M344 536 L680 536 L718 822 L306 822 Z", CREAM, INK, 2 * o, join="miter")
    # the drum
    s += G_(P(disc(178), TOM, INK, 2 * o) + P(disc(150), CREAM, INK, 14) + G_(mark(140), 0, 0), cx, cy + 6)
    # neck, head, goggles, hat
    s += P("M462 440 H562 V536 H462 Z", INK) + "".join(P(f"M456 {y} H568", "none", MUST, 12, "butt") for y in (470, 500))
    s += P("M400 300 H624 V376 C624 480 400 480 400 376 Z", CREAM, INK, 2 * o)
    s += P("M448 410 C476 452 548 452 576 410 Z", TOM, INK, 12)
    s += P("M388 338 C388 280 440 280 512 280 L640 280 L656 326 L632 338 L654 372 L584 366 L560 388 L512 348 L488 380 C440 396 388 390 388 338 Z", INK, INK, 2 * o, join="miter")
    s += P("M400 336 C400 300 430 294 498 296 V340 L480 368 C440 380 400 376 400 336 Z", TURQ) + P("M526 296 L630 296 L636 320 L608 336 L626 356 L580 350 L560 366 L526 336 Z", MUST)
    s += P("M424 344 L456 312 M556 340 L584 312", "none", CREAM, 13, "butt")
    s += '<clipPath id="hat"><path d="M392 272 L512 74 L632 272 Z"/></clipPath>' + P("M392 272 L512 74 L632 272 Z", TOM, INK, 2 * o)
    s += f'<g clip-path="url(#hat)">' + "".join(G_(P(disc(14), CREAM), x, y) for x, y in ((512, 146), (482, 194), (542, 194), (450, 240), (512, 240), (574, 240))) + '</g>'
    s += P("M376 254 H648 V290 H376 Z", MUST, INK, 2 * o) + P(disc(32), CREAM, INK, 2 * o, more='transform="translate(512 72)"')
    # cymbals
    s += G_(crash(108), 146, 270) + G_(crash(112, True), 878, 270)
    t, w = "MAKE A RACKET", 922
    return s + line(t, 46, 1392, 108, w, out=14, drop=16, face=CREAM, a_face=MUST, hole=TOM)


def deck():
    """The team board: one crash at the nose, and it rings all the way to the tail."""
    s = P("M0 0 H304 V1560 H0 Z", TURQ)
    c = [CREAM, TOM, MUST, COB]
    y0 = 236
    for i in range(17, -1, -1):
        R = 150 + i * 74
        s += P(split(R + 38, 24 + R * 0.1, 7), c[i % 4], more=f'transform="translate(152 {y0}) rotate(90)"') + P(split(R, 24 + R * 0.1, 7), TURQ, more=f'transform="translate(152 {y0}) rotate(90)"')
    s += G_(mark(140), 152, y0, 1, 90)
    w = 430
    f = f'<g transform="translate(152 1320) rotate(-90)">' + line("SUNDAY", -w / 2, -112, 84, w * 0.8, out=12, drop=9) + line("RACKET", -w / 2, 6, 100, w, out=12, drop=9) + '</g>'
    return s + f


if __name__ == "__main__":
    save("wordmark", 1872, 312, wordmark())
    save("lockup", 936, 312, lockup())
    save("badge", 312, 312, G_(mark(), 156, 156))
    save("pattern", 624, 312, cloth())
    save("billboard-a", 2048, 1024, billboard_a(), bolt(0.62, 30, 40))
    save("billboard-b", 2048, 1024, billboard_b(), bolt(0.8, 90, 60))
    save("poster", 1024, 1536, poster())
    save("deck", 304, 1560, deck())
