"""Obergrat's art. One triangle (1 across, 2 up), one circle, one alphabet: see letters.py. Run: python build.py"""
import os
import sys
from math import cos, sin, radians

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "kit")]
from type import word                                                       # noqa: E402
from letters import disc, poly, sector, shift, text                         # noqa: E402

V, C, K = "#DB3316", "#F4EAD5", "#141210"                                    # vermilion, cream, black
V2, C2 = "#B32409", "#D9CBB0"                                                # the same two in shadow


def save(name, w, h, *parts):
    with open(os.path.join(HERE, name + ".svg"), "w", encoding="utf-8") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">\n' + "\n".join(parts) + "\n</svg>\n")


P = lambda d, fill, more="": f'<path d="{d}" fill="{fill}"{" " + more if more else ""}/>'
box = lambda x, y, w, h, fill: f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" fill="{fill}"/>'
G = lambda t, *p: f'<g transform="{t}">' + "".join(p) + "</g>"
dot = lambda x, y, q, fill: f'<circle cx="{x:g}" cy="{y:g}" r="{q:g}" fill="{fill}"/>'


def name(x, y, k, fill, s="obergrat"):
    """The name with its x-height line at y; the x-height is 200 k."""
    return P(shift(text(s)[0], x, y, k), fill)


def mark(x, y, u, light=C, dark=K):
    """The ridge: one triangle, u by 2u, used three times. The third is cut off by the edge of the survey."""
    return (P(poly((x, y + 2 * u), (x + u, y), (x + u, y + 2 * u)), light) + P(poly((x + u, y + 2 * u), (x + 2 * u, y), (x + 2 * u, y + 2 * u)), light)
            + P(poly((x + u, y), (x + 2 * u, y + 2 * u), (x + u, y + 2 * u)), dark))


def say(s, x, y, size, fill, weight=0, track=-0.03, right=False):
    """Loud lines in Archivo Black; small ones in Libre Franklin at a weight."""
    w = word(s, "libre-franklin", weight, size=size, track=track) if weight else word(s, "archivo-black", 400, size=size, track=track)
    return w.at(x - (w.x1 if right else w.x0), y, 1, f'fill="{fill}"')


def ski(x, y, w, h, fill, tip=1.5):
    """A ski from above, tip up: a waist, a long pointed shovel and a square tail with its corners off."""
    a, t = w / 2, w * tip
    return P(f"M{x + a:g} {y:g}C{x + w * .86:g} {y + t * .28:g} {x + w:g} {y + t * .62:g} {x + w:g} {y + t:g}"
             f"C{x + w * .93:g} {y + h * .4:g} {x + w * .9:g} {y + h * .6:g} {x + w * .96:g} {y + h - w * .22:g}L{x + w * .8:g} {y + h:g}L{x + w * .2:g} {y + h:g}L{x + w * .04:g} {y + h - w * .22:g}"
             f"C{x + w * .1:g} {y + h * .6:g} {x + w * .07:g} {y + h * .4:g} {x:g} {y + t:g}C{x:g} {y + t * .62:g} {x + w * .14:g} {y + t * .28:g} {x + a:g} {y:g}Z", fill)


# ---- the name and the mark -------------------------------------------------------------------------------------------
W = text("obergrat")[1]
k = 0.93
total = 256 + 70 + W * k
x0 = (1872 - total) / 2
save("wordmark", 1872, 312, mark(x0, 28, 128), name(x0 + 326, 66, k, C))

k = 0.5
save("lockup", 936, 312, mark(142, 26, 130), name(470, 40, k, C, "ober"), name(470, 170, k, C, "grat"))

save("badge", 312, 312, dot(156, 156, 156, C), mark(56, 44, 100, V, K))


# ---- the cloth -------------------------------------------------------------------------------------------------------
def cloth():
    u, out = 78, [box(0, 0, 624, 312, V)]
    up = lambda c, r, f: P(poly((c * u, (r + 1) * 156), ((c + 1) * u, r * 156), ((c + 1) * u, (r + 1) * 156)), f)
    dn = lambda c, r, f: P(poly((c * u, r * 156), ((c + 1) * u, (r + 1) * 156), (c * u, (r + 1) * 156)), f)
    for r, off in ((0, 0), (1, 2)):
        for i in (0, 4):
            c = (i + off) % 8
            out += [up(c, r, C), up((c + 1) % 8, r, C), dn((c + 1) % 8, r, K)]
            if (i, r) == (4, 0):
                out.append(dot((c + 2.99) % 8 * u, 78, 39, C))
            else:
                out.append(up((c + 2) % 8, r, K))
    return out


save("pattern", 624, 312, *cloth())


# ---- billboard A: the critique ---------------------------------------------------------------------------------------
def skier(x, y, k, body=K, coat=C):
    """Side on, going right, folded over the front of the boot. Flat pieces and three circles."""
    bar = lambda a, b, w0, w1, f: P(_bar(a, b, w0, w1), f)
    return G(f"translate({x} {y}) scale({k})",
             P("M-210 -26L190 -26C232 -26 258 -42 280 -72L302 -56C276 -18 244 0 196 0L-210 0Z", body),
             P(poly((-44, -22), (66, -22), (66, -52), (40, -104), (104, -196), (92, -236), (-60, -300), (-104, -236), (26, -176), (-20, -92)), body),
             P(poly((-124, -270), (-30, -212), (116, -322), (116, -418), (40, -440), (-44, -388)), coat),
             bar((84, -372), (136, -280), 56, 42, coat), dot(136, -280, 21, coat), bar((136, -280), (228, -322), 42, 32, coat),
             bar((246, -354), (-176, -186), 10, 10, body), dot(234, -324, 24, body),
             dot(152, -462, 52, body), P(poly((150, -482), (212, -482), (206, -448), (160, -448)), coat))


def _bar(a, b, w0, w1):
    dx, dy = b[0] - a[0], b[1] - a[1]
    n = (dx * dx + dy * dy) ** 0.5
    nx, ny = -dy / n / 2, dx / n / 2
    return poly((a[0] + nx * w0, a[1] + ny * w0), (b[0] + nx * w1, b[1] + ny * w1), (b[0] - nx * w1, b[1] - ny * w1), (a[0] - nx * w0, a[1] - ny * w0))


FLOOR = 836                              # the turn: a quarter circle, and the one that was skied
late = f"M1010 0L1100 0L1100 596A240 240 0 0 0 1340 {FLOOR}L2048 {FLOOR}L2048 926L1340 926A330 330 0 0 1 1010 596Z"
error = f"M1100 336A500 500 0 0 0 1600 {FLOOR}L1340 {FLOOR}A240 240 0 0 1 1100 596Z"
save("billboard-a", 2048, 1024, box(0, 0, 2048, 1024, V), P(error, K), P(late, C),
     G("translate(1210 726) rotate(45)", say("0.04 s", -76, 21, 56, C)),
     skier(1684, FLOOR, 1.18),
     say("Your left", 92, 262, 182, C), say("turn was", 92, 450, 182, C), say("late.", 92, 638, 182, C),
     name(96, 836, 0.42, C))


# ---- billboard B: the snowboard --------------------------------------------------------------------------------------
def board(x, y, w, h, fill):
    q = w / 2
    return P(f"M{x} {y + q}A{q} {q} 0 0 1 {x + w} {y + q}C{x + w - 12} {y + h * .4} {x + w - 12} {y + h * .6} {x + w} {y + h - q}A{q} {q} 0 0 1 {x} {y + h - q}C{x + 12} {y + h * .6} {x + 12} {y + h * .4} {x} {y + q}Z", fill)


out = [box(0, 0, 2048, 1024, C)]
for i in range(6):
    for j in (0, 1):
        out.append(ski(96 + i * 236 + j * 76, 56, 58, 628, K))
save("billboard-b", 2048, 1024, *out, G("rotate(5 1760 684)", board(1626, 100, 196, 584, V), mark(1660, 176, 64)),
     box(0, 684, 2048, 14, K), say("There is also a snowboard.", 90, 836, 134, K),
     say("We inspected it for two winters and found nothing.", 96, 962, 36, K, 700, 0), name(1952 - W * 0.31, 900, 0.31, V))


# ---- the poster ------------------------------------------------------------------------------------------------------
def poster():
    o, size, y = [box(0, 0, 1024, 1536, V)], 197, 1424
    lib = lambda s: word(s, "archivo-black", 400, size=size, track=-0.03)
    a, b = lib("para"), lib("el")
    o += [mark(0, 512, 512)]
    o.append(a.at(501 - a.x1, y, 1, f'fill="{K}"'))
    o += [ski(524 + i * 68, 84, 54, y - 84, C, 2.4) for i in (0, 1)]
    o.append(b.at(658 - b.x0, y, 1, f'fill="{C}"'))
    o += [name(48, 92, 0.29, C), say("The gap is 14 mm.", 48, 226, 30, C, 700, 0), say("We checked it this morning.", 48, 264, 30, C, 700, 0)]
    return o


save("poster", 1024, 1536, *poster())

# ---- the boards ------------------------------------------------------------------------------------------------------
save("deck", 304, 1560, box(0, 0, 304, 1560, V), ski(38, 110, 100, 1100, C, 2), ski(166, 110, 100, 1100, C, 2),
     box(0, 1130, 304, 430, K), mark(52, 1180, 100, C, V))


def datum():
    """A leveling staff, the striped rod a surveyor reads through a telescope. It reads 2911.4, the height of the ridge."""
    h = 78
    o = [box(0, 0, 304, 1560, C)]
    big = lambda ch, r, f: word(ch, "archivo-black", 400, size=170).fit(106, r * h + 14, 92, 2 * h - 28, f'fill="{f}"')
    o += [box(0, r * h, 304, 2 * h, f) for r, f in ((2, K), (6, V), (14, V), (18, K))]
    for r in (4, 5, 8, 9, 10, 11, 12, 13):
        o.append(box(0 if r % 2 else 152, r * h, 152, h, K if r in (4, 5, 12, 13) else V))
    return o + [dot(152, 17 * h, 34, K), big("2", 0, K), big("9", 2, C), big("1", 6, C), big("1", 14, C), big("4", 18, C)]


save("deck-2", 304, 1560, *datum())

o = ['<clipPath id="l"><rect width="152" height="1560"/></clipPath><clipPath id="r"><rect x="152" width="152" height="1560"/></clipPath>']
rings = (1700, 1250, 900, 640, 440, 290, 180, 96)
for side, seq in (("l", (V, K, C, V, K, C, V, K)), ("r", (C, V, K, C, V, K, C, V))):
    o.append(f'<g clip-path="url(#{side})">' + "".join(dot(152, 1360, q, f) for q, f in zip(rings, seq)) + "</g>")
save("deck-3", 304, 1560, *o)

save("base", 304, 1560, box(0, 0, 304, 1560, V), mark(72, 64, 80), G("rotate(-90 0 0)", name(-1500, 52, 0.79, C)))
