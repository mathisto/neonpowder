"""
Everything Longabout prints. python art/brands/longway/build.py

    letters.py   the house capitals
    land.py      mountains, clouds, firs, water, the plane and the helicopter
"""
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from land import *  # noqa: E402,F403
from letters import glyph, setline, stroke  # noqa: E402

NIGHT, NAVY, DUSK, HAZE = "#0a1833", "#10264a", "#2e4a7a", "#54709f"
EMBER, CORAL, PEACH, AMBER, CREAM = "#c9423c", "#ff6f52", "#ff9c74", "#ffcf9c", "#fbeed3"
DEEP, SEA, MINT, FOAM = "#155b63", "#2b8f86", "#62bfa5", "#b5e0ca"
RED, PALE = ["#8f2c38", "#c9423c", "#ff6f52", "#ff8c6c"], ["#8c86a6", "#c4b8b6", "#eedcc2", "#fff6e2"]
GLASS, IRON = ["#0a1833", "#1b3a66"], ["#0a1833", "#16305a", "#2e4a7a"]


PLANE = plane(RED, PALE, GLASS, PALE, "#fbeed355")


def save(name, w, h, body, defs=""):
    d = f"<defs>{defs}</defs>" if defs else ""
    with open(os.path.join(HERE, name + ".svg"), "w", encoding="utf8", newline="\n") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{d}{body}</svg>\n')


def clip(i, inner):
    return f'<clipPath id="{i}">{inner}</clipPath>'


def text(s, x, y, size, fill, w=15.0, track=0.0, align="l"):
    """A line of house capitals with its baseline at y."""
    W = setline(s, size, w, track)
    x -= {"l": W.x0, "c": (W.x0 + W.x1) / 2, "r": W.x1}[align]
    return W.at(x, y, 1, f'fill="{fill}"')


def wide(s, size, w=15.0, track=0.0):
    W = setline(s, size, w, track)
    return W.x1 - W.x0


# The name. L runs out along the ground, T comes back overhead, and everybody else travels between them.

def letters(s, x, y, h, wt, gap):
    """Polygons for a run of letters h high, top at y, and the x where they end."""
    out, k, prev = [], h / 100, None
    for ch in s:
        P, W, a, b = glyph(ch, wt / k)
        if prev:
            x += gap * {"OO": 0.55, "AO": 0.3, "GA": 0.3}.get(prev + ch, {"A": 0.55, "O": 0.78, "G": 0.78}.get(ch, 0.78 if prev in "OG" else 1))
        out += [[(x + p * k, y + q * k) for p, q in c] for c in P]
        x += W * k
        prev = ch
    return out, x


def path(polys, fill, extra=""):
    return f'<path d="{"".join(pts(p) for p in polys)}" fill="{fill}" {extra}/>'


def box(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def name_line(x, y, H, b=44, wt=43, gap=20, sky=20):
    """LONGABOUT on one line, H high. Returns (road polygons, letter polygons, right end)."""
    h = H - b - sky
    ong, x1 = letters("ONG", x + b + gap * 0.9, y, h, wt, gap)
    abou, x2 = letters("ABOU", x1 + gap * 0.9, y + H - h, h, wt, gap)
    slant = lambda yy: x1 + gap * 0.9 + (y + H - yy) * 0.36  # the A's own slope, carried up into the wing over it
    xt = x2 + gap
    L = [(x, y), (x + b, y), (x + b, y + H - b), (x1 - 4, y + H - b), (x1 - 4 - b * 0.36, y + H), (x, y + H)]
    T = [(slant(y), y), (xt + b * 2.1, y), (xt + b * 2.1, y + b), (xt + b, y + b), (xt + b, y + H), (xt, y + H), (xt, y + b), (slant(y + b), y + b)]
    return [L, T], ong + abou, xt + b * 2.1


def name_stack(x, y, W, H, b, gap, sky, split=0.545):
    """LONG over ABOUT, one road for the L and the T both. LONG stands taller, so the two lines come out even."""
    m = y + (H - b) * split + b / 2
    h1, h2 = m - b / 2 - sky - y, y + H - m - b / 2 - sky
    wt = b * 0.8
    def fit(s, h, x0, x1):
        g0 = gap
        for _ in range(60):
            g0 += (x1 - letters(s, x0, 0, h, wt, g0)[1]) / len(s)
        return g0
    ong, abou = b + gap + letters("ONG", 0, 0, h1, wt, gap)[1], letters("ABOU", 0, 0, h2, wt, gap)[1] + gap + b * 1.6
    if not W:  # as wide as the longer line wants
        W = max(ong, abou)
    xt = x + W - b * 1.6
    a, _ = letters("ONG", x + b + gap, y, h1, wt, fit("ONG", h1, x + b + gap, x + W))
    c, _ = letters("ABOU", x, y + H - h2, h2, wt, fit("ABOU", h2, x, xt - gap))
    road = [(x, y), (x + b, y), (x + b, m - b / 2), (x + W, m - b / 2), (x + W, m + b / 2), (xt + b, m + b / 2), (xt + b, y + H), (xt, y + H), (xt, m + b / 2), (x, m + b / 2)]
    return [road], a + c


def name(kind, *a, road=CORAL, ink=CREAM, back=None, edge=16, **k):
    r = name_line(*a, **k) if kind == "line" else name_stack(*a, **k)
    o = path(r[0] + r[1], back, f'stroke="{back}" stroke-width="{edge * 2}" stroke-linejoin="round" fill-rule="nonzero"') if back else ""
    return o + path(r[0], road) + path(r[1], ink)


# The mark: the mountain, and the long way about it.

def mark(cx, cy, r, plate=NAVY, sun=CORAL, low=AMBER, lit=CREAM, dark=NAVY, sea=SEA, road=CREAM, rim=True):
    """Fits a circle of radius r."""
    k, i = r / 100, f"m{int(cx)}{int(cy)}{int(r)}"
    P = lambda *q: [(cx + x * k, cy + y * k) for x, y in q]
    o = disc(cx, cy, r, plate) if rim else ""
    R = 91 * k
    d = clip(i, disc(cx, cy, R, "#000"))
    s = rect(cx - R, cy - R, 2 * R, 2 * R, sun) + rect(cx - R, cy - 6 * k, 2 * R, 200 * k, mix(sun, low, 0.6)) + rect(cx - R, cy + 18 * k, 2 * R, 200 * k, low)
    E = (cx, cy + 25 * k, 76 * k, 21 * k, -13)
    s += band(*E, 172, 372, 8 * k, 8 * k, dark, f'stroke="{sun}" stroke-width="0"')
    s += poly(P((-70, 60), (-28, -22), (-14, -36), (0, -72), (72, 60)), lit)
    s += poly(P((0, -72), (16, -44), (30, -28), (72, 60), (6, 60), (22, 26), (4, 8), (14, -16), (-4, -32)), dark)
    s += rect(cx - R, cy + 55 * k, 2 * R, 60 * k, sea)
    o += f'<g clip-path="url(#{i})">{s}</g>'
    o += band(*E, 14, 196, 27 * k, 27 * k, plate) + band(*E, 12, 196, 14 * k, 14 * k, road)
    x, y, a = on(*E, 12)
    dart = [(-24, -4), (-24, 4), (-4, 5), (-14, 26), (-5, 26), (11, 5), (23, 3), (28, 0), (23, -3), (11, -5), (-5, -26), (-14, -26), (-4, -5)]
    t = f"translate({x:.1f} {y:.1f}) rotate(-38) scale({k * 0.92:.3f})"
    o += g(poly(dart, plate, f'stroke="{plate}" stroke-width="13" stroke-linejoin="round"') + poly(dart, road), t)
    return o, d


# People and machines

def rider_head(x, y, k, skin, coat, hat, hat2, kind="beanie", nose=9):
    """Head and shoulders in profile, looking left."""
    o = f'<path transform="translate({x} {y}) scale({k})" d="M-34 120C-34 70 -22 48 4 46C34 46 46 74 46 120Z" fill="{coat}"/>'
    f = f"M-20 -6C-20 -30 -6 -38 8 -38C28 -38 34 -22 34 -4C34 18 26 30 14 34L14 52L-8 52L-8 36C-16 36 -20 30 -19 22L-19 12L{-20 - nose} 8L-20 -2Z"
    o += f'<path transform="translate({x} {y}) scale({k})" d="{f}" fill="{skin}"/>'
    if kind == "beanie":
        h = f'<path d="M-24 -12C-26 -44 -8 -54 8 -54C30 -54 40 -36 38 -10L-24 -18Z" fill="{hat}"/><path d="M-27 -22L39 -14L38 0L-28 -9Z" fill="{hat2}"/><circle cx="10" cy="-58" r="11" fill="{hat2}"/>'
    elif kind == "helmet":
        h = f'<path d="M-24 -14C-24 -46 -6 -54 10 -54C36 -54 44 -30 40 6L22 12L14 -8Z" fill="{hat}"/><path d="M-29 -16L6 -14L6 4L-26 4C-31 0 -31 -10 -29 -16Z" fill="{hat2}"/>'
    else:
        h = f'<path d="M-44 -20L44 -20L44 -12L-44 -12Z" fill="{hat}"/><path d="M-22 -20C-22 -52 -12 -58 8 -52C26 -58 34 -48 34 -20Z" fill="{hat}"/><path d="M-22 -30L34 -30L34 -20L-22 -20Z" fill="{hat2}"/>'
    return o + g(h, f"translate({x} {y}) scale({k})")


def cabin(x, y, k, tilt, num="11"):
    """The cable car, hung at x, y, everybody on one side of it."""
    sk = ["#8a4f36", "#d99a72", "#b9764c", "#5e3524", "#e8ad84"]
    w, i = "", "cab"
    # the far wall in lamp light, the empty side
    w += rect(-250, 180, 500, 176, "#ffe3b8") + rect(-250, 300, 500, 60, PEACH) + rect(40, 262, 190, 12, CORAL, 6) + rect(40, 292, 190, 60, CORAL, 14)
    w += rect(-92, 180, 12, 176, CORAL) + rect(56, 180, 12, 176, CORAL)
    w += rider_head(2, 262, 1.0, sk[0], SEA, CREAM, CORAL, "beanie") + rider_head(-76, 250, 1.06, sk[1], NAVY, DUSK, CREAM, "brim")
    w += rider_head(-128, 296, 1.05, sk[2], CORAL, SEA, FOAM, "beanie") + rider_head(-196, 264, 1.1, sk[3], CREAM, EMBER, NAVY, "helmet")
    o = stroke([(0, 0), (0, 60), (34, 100), (34, 150)], 20)
    o = poly(o, NIGHT)
    o += rect(-120, -14, 240, 22, NIGHT, 11) + "".join(disc(q, -4, 21, NIGHT) + disc(q, -4, 9, AMBER) for q in (-96, -38, 38, 96))
    o += f'<path d="M-236 170C-236 146 -220 138 -190 138L190 138C220 138 236 146 236 170Z" fill="{NIGHT}"/>'
    shell = "M-262 196C-262 172 -250 160 -226 160L226 160C250 160 262 172 262 196L262 392C262 452 226 486 170 486L-170 486C-226 486 -262 452 -262 392Z"
    o += f'<path d="{shell}" fill="{CORAL}"/>'
    o += f'<path d="M150 160L226 160C250 160 262 172 262 196L262 392C262 452 226 486 170 486L120 486C176 470 196 440 196 392L196 196C196 176 180 162 150 160Z" fill="{EMBER}"/>'
    o += f'<g clip-path="url(#{i})">{w}</g>'
    o += rect(-262, 380, 524, 14, CREAM) + rect(196, 380, 66, 14, AMBER)
    o += text("LONGABOUT", -20, 446, 36, CREAM, 18, 6, "c")
    d = clip(i, rect(-238, 184, 476, 168, "#000", 20))
    return g(o, f"translate({x} {y}) rotate({tilt}) scale({k})"), d


def far_rider(x, y, k, coat, pants, board, up=True):
    """A small person standing on the snow with a board under one arm, waving or not."""
    o = poly([(9, -52), (20, -56), (26, -2), (15, 0)], board)
    o += poly([(-9, 0), (-10, -30), (10, -30), (9, 0), (2, 0), (0, -18), (-2, 0)], pants)
    o += poly([(-12, -28), (-11, -56), (-5, -61), (6, -61), (12, -55), (13, -28)], coat)
    o += poly([(-11, -55), (-7, -60), (-20, -80), (-25, -77)] if up else [(-11, -57), (-6, -52), (-18, -34), (-22, -37)], coat)
    o += disc(0, -69, 8.5, board) + rect(-9, -71, 11, 6, NIGHT, 2)
    return g(o, f"translate({x} {y}) scale({k})")


# The pieces

def wordmark():
    H, k = 282, dict(b=46, wt=46, gap=31, sky=21)
    e = name_line(0, 0, H, **k)[2]
    o = name("line", (1872 - e) / 2, (312 - H) / 2, H, back=NAVY, edge=13, **k)
    save("wordmark", 1872, 312, o)


def lockup():
    m, d = mark(178, 156, 150)
    save("lockup", 936, 312, m + name("stack", 364, 20, 0, 272, 32, 23, 13, back=NAVY, edge=13), d)


def badge():
    m, d = mark(156, 156, 153)
    save("badge", 312, 312, m, d)


def pattern():
    o = rect(0, 0, 624, 312, NAVY)
    def peak(x, y, k, lit, dark):
        P = lambda *q: [(x + a * k, y + b * k) for a, b in q]
        return poly(P((-62, 60), (-24, -14), (-12, -26), (0, -60), (62, 60)), lit) + poly(P((0, -60), (14, -34), (26, -20), (62, 60), (6, 60), (20, 28), (4, 12), (12, -12), (-3, -28)), dark)
    def road(y, amp, ph, front):
        # one long ribbon: behind a mountain, in front of the next
        p = [(q, y + amp * math.sin(2 * math.pi * (q / 312 + ph))) for q in range(-12, 637, 6)]
        return poly(stroke(p, 26), NAVY) + poly(stroke(p, 13), front)
    for row, (y, ph) in enumerate(((78, 0), (234, 0.5))):
        far, near = [], []
        for i in range(-1, 5):
            x = i * 156 + (78 if row else 0)
            (far if i % 2 else near).append((x, y))
        o += "".join(disc(x + 0, y - 14, 58, CORAL) + peak(x, y, 0.92, CREAM, DUSK) for x, y in far)
        o += road(y + 18, 22, 0.25 + (0.25 if row else 0), MINT)
        o += "".join(peak(x, y, 0.92, CORAL, SEA) for x, y in near)
    save("pattern", 624, 312, o)


def billboard_a():
    W, H = 2048, 1024
    o = rect(0, 0, W, H, NAVY)
    for r, c in ((1120, "#1c3560"), (950, "#4a4674"), (800, "#a04a60"), (660, CORAL), (520, PEACH), (385, AMBER), (255, CREAM)):
        o += disc(0, 640, r, c)
    o += cloud(560, 236, 280, 50, CORAL) + cloud(-70, 150, 300, 56, PEACH)
    o += massif([(450, 900), (820, 540), (930, 620), (1060, 570), (1500, 920)], 920, "#a04a60", "#4a4674", 21, step=90, plain=2.4, wide=0.2)
    o += massif([(1000, 940), (1450, 770), (1640, 830), (1820, 760), (2260, 940)], 940, "#4a4674", "#1c3560", 23, step=90, plain=2.6, wide=0.24)
    o += massif([(-60, 960), (365, 120), (530, 430), (625, 370), (940, 960)], 960, CREAM, DUSK, 8, lit2=PEACH, shade2=HAZE, step=70)
    o += hills(W, 862, 24, 7, H, DEEP, 4)
    r = random.Random(4)
    for i in range(38):
        x = W * (i + r.uniform(0, 1)) / 38
        o += fir(x, 1030, r.uniform(110, 215) * (0.7 if 420 < x < 1000 else 1), SEA if x < 900 else "#1a6a6c", NIGHT)
    o += hills(W, 985, 18, 6, H, NIGHT, 6)
    o += poly(stroke([(-20, 40), (800, 160), (W + 20, 120)], 9), NIGHT)
    c, d = cabin(800, 160, 1.04, -12)
    o += c
    y = 362
    for s in ("SIT", "ON THE", "LEFT"):
        o += text(s, 1196, y, 162, CREAM, 17.5, -1)
        y += 204
    o += name("line", 1500, 910, 76, b=12.6, wt=12.4, gap=8, sky=5.6)
    save("billboard-a", W, H, o, d)


def billboard_b():
    W, H = 2048, 1024
    o = bands(W, 890, [(DEEP, 440), ("#237a77", 70), ("#3b9a8b", 62), (MINT, 58), ("#93d2b6", 52), (FOAM, 46), ("#dfe9cd", 160)])
    o += disc(1235, 690, 128, "#fff8e6")
    o += massif([(-160, 900), (170, 566), (330, 680), (520, 600), (980, 900)], 900, FOAM, "#3b9a8b", 5, sun=1, step=70, lit2=MINT, shade2="#2b8580", wide=0.13)
    o += massif([(1310, 900), (1560, 690), (1640, 740), (1860, 596), (2300, 900)], 900, "#e4eed2", "#3b9a8b", 19, sun=-1, step=60, lit2="#93d2b6", shade2="#5bb09d", wide=0.13)
    o += cloud(1380, 772, 480, 68, CREAM) + cloud(-80, 742, 420, 64, FOAM)
    o += hills(W, 846, 20, 5, H, FOAM, 7) + hills(W, 900, 18, 4, H, "#d3e8d0", 8)
    # The top of something, and nowhere to go but down.
    top = [(-20, 900), (180, 846), (420, 752), (640, 706), (800, 700), (900, 712)]
    edge = [(960, 748), (1010, 806), (1100, 850), (1180, 930), (1290, 975), (1340, 1040)]
    o += poly(top + edge + [(-20, 1040)], CREAM)
    o += poly([(900, 712)] + edge + [(1120, 1040), (1070, 960), (1000, 930), (985, 868), (930, 820), (925, 770)], MINT)
    o += poly([(925, 770), (985, 868), (1000, 930), (1070, 960), (1010, 965), (940, 890), (915, 830)], FOAM)
    for x, y in ((640, 806), (700, 846)):  # where the skids stood
        o += rect(x, y, 190, 11, MINT, 5, f'transform="rotate(-3 {x} {y})"')
    for x in (520, 606):  # shadows an hour long
        o += poly([(x + 14, 768), (x - 8, 768), (x - 330, 846), (x - 300, 852)], "#93d2b6")
    o += far_rider(520, 772, 1.75, CORAL, NAVY, NAVY) + far_rider(612, 768, 1.62, SEA, NIGHT, EMBER, False)
    H_ = heli(RED, PALE, GLASS, IRON, FOAM)
    o += solid(H_, 1752, 462, 76, 24, -9, -6, 8) + solid(rotor("#fbeed366", CREAM), 1752, 462, 76, 24, -9, -6, 8)
    o += text("WE COME BACK", 110, 214, 118, CREAM, 17.5, -1) + text("FOR YOU AT FOUR", 110, 374, 118, CREAM, 17.5, -1)
    o += text("FOUR O'CLOCK BY THE PILOT'S WATCH. BRING A SANDWICH.", 110, 966, 22.5, NAVY, 14.5, 4)
    o += name("line", 1500, 900, 76, b=12.6, wt=12.4, gap=8, sky=5.6, back=NAVY, edge=9)
    save("billboard-b", W, H, o)


def lodge(x, y, k):
    """The bottom station: a long low hall with round ends, its lamps lit, and a mast for the windsock."""
    o = rect(x - 130 * k, y - 34 * k, 260 * k, 60 * k, NIGHT, 26 * k) + rect(x - 60 * k, y - 60 * k, 120 * k, 50 * k, NIGHT, 20 * k)
    o += "".join(rect(x + a * k, y - 24 * k, 15 * k, 15 * k, AMBER, 3 * k) for a in range(-112, 112, 23))
    o += "".join(rect(x + a * k, y - 49 * k, 15 * k, 11 * k, AMBER, 3 * k) for a in (-44, -21, 2, 25))
    return o + rect(x + 74 * k, y - 104 * k, 4 * k, 80 * k, NIGHT) + poly([(x + 78 * k, y - 104 * k), (x + 122 * k, y - 95 * k), (x + 122 * k, y - 89 * k), (x + 78 * k, y - 84 * k)], CORAL)


def poster():
    W, H, m = 1024, 1536, 40
    iw, ih = W - 2 * m, H - 2 * m
    d = clip("fr", rect(m, m, iw, ih, "#000"))
    o = rect(m, m, iw, ih, NIGHT)
    for r, c in ((880, NAVY), (740, "#17405f"), (610, DEEP), (490, SEA), (380, MINT), (280, FOAM), (190, CREAM)):
        o += disc(300, 800, r, c)
    o += massif([(-120, 1080), (130, 800), (260, 880), (330, 850), (560, 1080)], 1080, PEACH, "#a04a60", 31, step=80, plain=1.8)
    o += massif([(560, 1080), (800, 830), (890, 900), (1000, 820), (1200, 1080)], 1080, "#a04a60", "#4a4674", 33, step=80, plain=1.8)
    way = lambda t: (512, 470 + 400 * t, 175 + 262 * t, 38 + 88 * t, -9, 4 + 24 * t)
    A = (205, 822)
    o += helix(way, *A, False, CREAM, (NAVY, 12))
    o += massif([(196, 1090), (500, 300), (612, 600), (652, 580), (850, 1090)], 1090, CREAM, DUSK, 12, lit2=PEACH, shade2=HAZE, step=70)
    o += helix(way, *A, True, CREAM, (NAVY, 12))
    # The fjord
    o += rect(m, 1066, iw, 300, DEEP) + rect(m, 1066, iw, 10, NIGHT)
    o += ripples(420, 1088, 420, 190, CREAM, 3, 10) + ripples(640, 1096, 250, 170, DUSK, 5, 8) + ripples(180, 1092, 170, 120, PEACH, 8, 6)
    o += lodge(790, 1064, 0.72)
    r = random.Random(9)
    for i in range(9):
        o += fir(870 + i * 17, 1076, r.uniform(44, 92), SEA, NIGHT)
    for x, h in ((70, 420), (140, 300), (205, 210), (985, 460), (915, 300), (850, 200)):
        o += fir(x, 1340, h, SEA, NIGHT, 7, 0.36)
    o += hills(W, 1268, 14, 5, H, NIGHT, 3)
    x, y, a = on(*way(1)[:5], A[1])
    o += solid(PLANE, x - 40, y + 30, 92, 212, -3, -24, 26, light=(-0.6, -0.3, 0.75), rim=(NAVY, 13))
    k = dict(b=26, wt=25.5, gap=16, sky=12)
    e = name_line(0, 0, 154, **k)[2]
    o += name("line", 512 - e / 2, 92, 154, **k)
    o += text("TWICE AROUND,", 512, 1372, 74, CREAM, 14, 5, "c") + text("THEN WE LAND", 512, 1470, 74, CORAL, 14, 5, "c")
    save("poster", W, H, rect(0, 0, W, H, CREAM) + f'<g clip-path="url(#fr)">{o}</g>', d)


def deck():
    W, H = 304, 1560
    o = rect(0, 0, W, H, NAVY)
    for r, c in ((330, "#4a4674"), (255, "#a04a60"), (190, CORAL)):
        o += disc(152, 235, r, c)
    o += massif([(-60, 520), (150, 96), (380, 520)], 520, CREAM, DUSK, 14, lit2=PEACH, shade2=HAZE, step=60)
    for y, c, s in ((470, PEACH, 1), (560, CORAL, 2), (660, "#a04a60", 3), (770, SEA, 4), (890, DEEP, 5), (1020, "#17405f", 6), (1150, NAVY, 7)):
        o += hills(W + 60, y, 30, 2, H, c, s, -30)
    b = 20
    x0, y0 = 26, 1262
    p, r = [], random.Random(2)
    for i in range(141):
        t = i / 140
        y = 210 + (y0 + 4 - 210) * t
        a = 100 * min(1, 3.4 * t + 0.1) * math.sin(2 * math.pi * (2.25 * t + 0.02))
        x = 152 + a
        k = max(0, (t - 0.86) / 0.14)
        k = k * k * (3 - 2 * k)
        p.append((x * (1 - k) + (x0 + b / 2) * k, y))
    fat = lambda t: 5 + 27 * min(1, t * 2.6) if t < 0.8 else 32 - (32 - b) * (t - 0.8) / 0.2
    o += ribbon([(x, y, fat(i / 140) + 5 + 13 * min(1, i / 50)) for i, (x, y) in enumerate(p)], NAVY) + ribbon([(x, y, fat(i / 140)) for i, (x, y) in enumerate(p)], CREAM)
    o += name("stack", x0, y0, 252, 172, b, 10, 8)
    save("deck", W, H, o)


def ticket():
    W, H = 936, 312
    d = f'<mask id="tk">{rect(0, 0, W, H, "#fff", 26)}{disc(690, 0, 17, "#000")}{disc(690, H, 17, "#000")}{disc(52, 52, 17, "#000")}</mask>' + clip("ta", rect(0, 0, 300, H, "#000"))
    o = rect(0, 0, W, H, CREAM)
    a = rect(0, 0, 300, H, NAVY)
    for r, c in ((280, "#4a4674"), (215, "#a04a60"), (155, CORAL), (95, AMBER)):
        a += disc(60, 190, r, c)
    a += massif([(-40, 300), (120, 66), (186, 170), (220, 150), (330, 300)], 300, CREAM, DUSK, 6, lit2=PEACH, step=40)
    a += hills(300, 262, 10, 3, H, DEEP, 3) + "".join(fir(q, 320, h, SEA, NIGHT) for q, h in ((20, 90), (52, 66), (196, 60), (226, 84), (262, 70), (288, 96)))
    a += poly(stroke([(-5, 70), (305, 96)], 4), NIGHT)
    c, dc = cabin(216, 88, 0.2, -12)
    o += f'<g clip-path="url(#ta)">{a}{c}</g>' + rect(300, 0, 8, H, CORAL)
    o += name("line", 336, 26, 52, b=8.6, wt=8.4, gap=5, sky=4, road=EMBER, ink=NAVY)
    o += text("DAY TICKET", 335, 144, 43, NAVY, 17, 1)
    o += text("LOOK LEFT AT TOWER 11.", 336, 180, 17, EMBER, 14, 6)
    for lab, x, w in (("MOUNTAIN", 336, 206), ("DAY", 554, 106)):
        o += rect(x, 206, w, 78, "#f2dfbd", 8) + text(lab, x + 12, 226, 11, DUSK, 15, 10)
    o += rect(690, 0, 246, H, NAVY) + "".join(disc(690, y, 3.4, CREAM) for y in range(30, 296, 14))
    m, dm = mark(813, 84, 62)
    o += m + text("RIDER", 722, 184, 11, FOAM, 15, 10) + rect(720, 192, 186, 40, DUSK, 8) + text("NO.", 722, 262, 11, FOAM, 15, 10) + rect(756, 246, 150, 40, DUSK, 8)
    save("ticket", W, H, f'<g mask="url(#tk)">{o}</g>', d + dc + dm)


def pass_card():
    W, H = 936, 590
    arch = "M56 470L56 208C56 135 106 88 173 88C240 88 290 135 290 208L290 470Z"
    d = clip("pc", rect(0, 0, W, H, "#000", 40)) + clip("ar", f'<path d="{arch}"/>')
    o = rect(0, 0, W, H, NAVY)
    for r, c in ((560, "#17405f"), (450, DEEP), (350, SEA), (260, MINT), (175, FOAM), (100, CREAM)):
        o += disc(560, 400, r, c)
    way = lambda t: (694, 204 + 128 * t, 92 + 112 * t, 22 + 26 * t, -9, 3 + 11 * t)
    A = (205, 772)
    o += massif([(300, 480), (430, 330), (500, 380), (560, 350), (700, 480)], 480, PEACH, "#a04a60", 4, step=60, plain=1.8)
    o += helix(way, *A, False, CREAM, (NAVY, 6))
    o += massif([(544, 480), (690, 128), (748, 262), (774, 250), (860, 480)], 480, CREAM, DUSK, 12, lit2=PEACH, shade2=HAZE, step=52)
    o += helix(way, *A, True, CREAM, (NAVY, 6))
    x, y, a = on(*way(1)[:5], A[1])
    o += solid(PLANE, x - 10, y + 6, 28, 212, -3, -24, 26, light=(-0.6, -0.3, 0.75), rim=(NAVY, 7))
    o += "".join(fir(q, 482, h, SEA, NIGHT) for q, h in ((340, 60), (366, 90), (398, 54)))
    o += rect(0, 470, W, 120, CREAM) + rect(0, 470, W, 9, CORAL)
    o += f'<path d="{arch}" fill="{CREAM}" stroke="{CREAM}" stroke-width="20"/><path d="{arch}" fill="{AMBER}"/>'
    o += f'<g clip-path="url(#ar)">' + rect(56, 88, 240, 390, PEACH) + disc(173, 260, 104, AMBER) + rider_head(180, 270, 1.75, DUSK, NAVY, NAVY, DUSK, "beanie") + "</g>"
    o += name("line", 340, 40, 62, b=10.4, wt=10, gap=6, sky=5)
    o += text("NAME", 340, 508, 12, DUSK, 15, 10) + text("PASS", 626, 508, 12, DUSK, 15, 10) + text("SEASON", 806, 508, 12, DUSK, 15, 10) + rect(608, 496, 3, 76, "#ecd6b0") + rect(788, 496, 3, 76, "#ecd6b0")
    o += text("PHOTO TAKEN FROM THE LEFT", 173, 572, 11.5, DUSK, 14, 5, "c")
    save("pass", W, H, f'<g clip-path="url(#pc)">{o}</g>', d)


ALL = [wordmark, lockup, badge, pattern, billboard_a, billboard_b, poster, deck, ticket, pass_card]

if __name__ == "__main__":
    for f in ALL:
        if not sys.argv[1:] or f.__name__ in sys.argv[1:]:
            f()
