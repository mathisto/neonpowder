"""Kachunk: every SVG, drawn from the parts up. python art/brands/clacker/build.py [piece ...]"""
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "kit"), HERE]
from iso import draw, inset, iso  # noqa: E402
import letters as L  # noqa: E402
import parts as P  # noqa: E402
import rider as R  # noqa: E402
from type import word  # noqa: E402

YEL, INK, STEEL, PALE, WHITE = "#ffc400", "#141517", "#9aa3a8", "#dfe4e4", "#f7f8f5"
# Materials: light, mid, dark.
M_STEEL = ("#ffffff", "#c3cacd", "#838c91")
M_YEL = ("#ffd84a", "#ffc400", "#c08a00")
M_INK = ("#4c5054", "#2b2d30", "#17181a")
M_WHITE = ("#ffffff", "#eceeec", "#b4bbbd")


def save(name, w, h, body):
    s = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{body}</svg>'
    with open(os.path.join(HERE, name + ".svg"), "w", encoding="utf-8", newline="\n") as f:
        f.write(s)
    print(f"{name:12} {len(s) / 1e3:6.0f} kB")


def rect(x, y, w, h, fill, more=""):
    return f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{fill}" {more}/>'


def pol(pts, fill, more=""):
    return f'<path d="M{" ".join(f"{x:.1f} {y:.1f}" for x, y in pts)}Z" fill="{fill}" {more}/>'


def line(pts, col=INK, w=2.5, more=""):
    return f'<path d="M{" ".join(f"{x:.1f} {y:.1f}" for x, y in pts)}" fill="none" stroke="{col}" stroke-width="{w}" {more}/>'


def txt(s, x, y, size, fill=INK, font="barlow", weight=700, track=0.0, anchor=0.0, style="normal"):
    w = word(s, font, weight, size, track, style)
    return w.at(x - anchor * (w.x1 + w.x0 if anchor else 0), y, 1, f'fill="{fill}"')


def head(s, x, y, size, fill=INK, track=0.005, anchor=0.0):
    return txt(s, x, y, size, fill, "big-shoulders-stencil-display", 900, track, anchor)


def balloon(n, x, y, to, r=23, fill=WHITE, ink=INK):
    """A part number in a circle, its leader ending in a dot on the part."""
    d = math.hypot(to[0] - x, to[1] - y)
    a = (x + (to[0] - x) * r / d, y + (to[1] - y) * r / d)
    w = word(str(n), "barlow", 800, r * 1.25)
    return (line([a, to], ink, 3) + f'<circle cx="{to[0]:.1f}" cy="{to[1]:.1f}" r="5.5" fill="{ink}"/><circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{fill}" stroke="{ink}" stroke-width="3.5"/>'
            + w.at(x - (w.x0 + w.x1) / 2, y - (w.y0 + w.y1) / 2, 1, f'fill="{ink}"'))


def headfit(s, x, y, w, fill=INK, font="big-shoulders-stencil-display", weight=900):
    """A line set to an exact width. y is its top; returns the art and its bottom."""
    q = word(s, font, weight, 100, 0.005)
    k = w / (q.x1 - q.x0)
    return q.at(x - q.x0 * k, y - q.y0 * k, k, f'fill="{fill}"'), y + (q.y1 - q.y0) * k


# ---- the name -------------------------------------------------------------------------------------------------------
def wordmark():
    W = L.spell()[1]
    w = min(1872 - 60, (312 - 60) * W / L.H)
    h = w * L.H / W
    save("wordmark", 1872, 312, L.name((1872 - w) / 2, (312 - h) / 2, w, INK, YEL, 34))


def plate(x, y, w, h, c, fill, more=""):
    return pol([(x + c, y), (x + w - c, y), (x + w, y + c), (x + w, y + h - c), (x + w - c, y + h), (x + c, y + h), (x, y + h - c), (x, y + c)], fill, more)


def kay(x, y, h, fill, shut=True):
    p, w = L.k(shut)
    return f'<path d="{L.path(p, x, y, h / L.H)}" fill="{fill}"/>', w * h / L.H


def badge():
    k, w = kay(0, 0, 196, YEL)
    save("badge", 312, 312, plate(6, 6, 300, 300, 44, YEL) + plate(17, 17, 278, 278, 38, INK) + f'<g transform="translate({156 - w / 2:.1f} 58)">{k}</g>')


def lockup():
    W = 852
    b = plate(6, 26, 924, 260, 44, YEL) + pol([(17, 208), (17, 75), (55, 37), (881, 37), (919, 75), (919, 208)], INK)
    b += L.name(42, 62, W, YEL)
    k = word("TOOL & DIE  BINDINGS & BOOTS", "big-shoulders-stencil-display", 900, 100, 0.03)
    save("lockup", 936, 312, b + k.fit(80, 218, 776, 46, f'fill="{INK}"'))


def saw(x0, x1, y, pitch, high, body, fill, flip=False):
    """A ladder strap seen from the side: each tooth climbs, then drops."""
    s, x = [(x0, y + body)], x0
    while x < x1 - 0.01:
        s += [(x, y), (x + pitch, y - high)]
        x += pitch
    s += [(x1, y + body)]
    if flip:
        s = [(a, 2 * y - b) for a, b in s]
    return pol(s, fill)


def pattern():
    """The tool crib's shadow board: every part's place painted on the wall."""
    b, m = rect(0, 0, 624, 312, YEL), ((INK,) * 3,)
    turn = lambda s, a: s.turn("z", a)
    M = lambda s: type(s)(s.t, s.m * 0)
    for s, x, y, k in ((P.base(), 128, 118, 0.62), (P.mount(), 306, 74, 0.86), (P.highback().move(60, 0, -160), 486, 92, 0.72), (P.screw(), 392, 70, 2.3), (P.buckle(), 330, 236, 1.7), (P.nut(), 592, 60, 2.6),
                       (P.ladder(P.arch(0, 0, 60, 74, 0.2), 14).move(0, -30, -30), 216, 226, 1.0), (P.lean(), 40, 262, 1.7), (turn(P.footbed(), 90), 520, 252, 0.62), (P.screw(), 118, 236, 2.3)):
        for dx in (-624, 0, 624):
            if -150 < x + dx < 774:
                b += draw(M(s), (x + dx, y), k, m, YEL, 2.8, 4, jump=3 if k < 1 else 1.5, rimink=INK)
    save("pattern", 624, 312, b)


def billboard_a():
    k, cx, cy = 1.7, 1352, 742
    at = lambda x, y, z: (cx + iso(x, y, z, k)[0], cy + iso(x, y, z, k)[1])
    o, axes, tags = [], [], []

    def put(s, x=0, y=0, z=0, mats=(M_STEEL,)):
        o.append(draw(s.move(x, y, z), (cx, cy), k, mats, INK, 2.6, 5.5))

    axis = lambda *q: axes.append(line([at(*a) for a in q], INK, 3, 'stroke-dasharray="22 7 5 7" stroke-linejoin="round"'))
    f, g = P.arch(-34, 44, 60, 74, 0.5), P.arch(82, 17, 63, 50, 0.0)
    ank = P.strap(f, 34, 13) + P.seat(P.buckle(2, 3), f, 46, 0.95)
    toe = P.strap(g, 24, 12) + P.seat(P.buckle(2, 3), g, 44, 0.8)
    bolt, boltm = P.screw().turn("x", -90), P.screw().turn("x", 90)
    BLK = (M_INK, M_WHITE, M_STEEL, M_WHITE)
    hb, ex = -165, -78  # how far back the highback goes; where its ears are
    axis((14, 0, 0), (14, 0, 330))
    axis((-34, 20, 44), (-34, 230, 44)); axis((82, 20, 17), (82, 225, 17))
    axis((-34, -20, 44), (-34, -178, 44), (-34, -178, -20), (30, -300, -20))
    axis((82, -20, 17), (82, -178, 17), (190, -178, 17))
    axis((-70, 0, 170), (-330, 0, 170))
    axis((hb + ex, -20, 72), (hb + ex, -150, 72)); axis((hb + ex, 20, 72), (hb + ex, 165, 72))
    axis((ex, 56, 72), (hb + ex, 56, 72))
    put(P.lean(), -318, 0, 170, (M_INK,))
    put(boltm, hb + ex, -120, 72)
    put(P.highback(), hb, 0, 0)
    put(P.nut(), hb + ex, -44, 72)
    put(P.nut(), hb + ex, 24, 72)
    put(bolt, hb + ex, 140, 72)
    put(ank, 96, -270, -22, BLK)
    put(boltm, -34, -140, 44)
    put(boltm, 82, -140, 17)
    put(P.base())
    put(P.nut(), -34, -40, 44); put(P.nut(), 82, -40, 17)
    put(P.nut(), -34, 14, 44); put(P.nut(), 82, 14, 17)
    put(P.mount(), 14, 0, 168, (M_INK,))
    for sx, sy in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        put(P.screw(), 14 + sx * 20, sy * 20, 238)
    put(P.footbed(), 14, 0, 322, (M_INK, M_YEL))
    put(toe, 205, -75, 40, BLK)
    put(P.ladder(f), 0, 120, 0, (M_WHITE,))
    put(P.ladder(g, 9), 0, 110, 0, (M_WHITE,))
    put(bolt, -34, 215, 44); put(bolt, 82, 205, 17)
    b = rect(0, 0, 2048, 1024, YEL) + "".join(axes) + "".join(o)
    y = 84
    for s in ("27 PIECES.", "WE ANSWER", "FOR EVERY"):
        t, y = headfit(s, 76, y, 640)
        b, y = b + t, y + 26
    b += headfit("ONE.", 76, y, 268)[0]
    for n, x, y, to in ((5, 1118, 120, (1044, 156)), (6, 818, 118, (868, 160)), (7, 742, 588, (790, 534)), (8, 1002, 480, (962, 440)), (4, 1672, 150, (1596, 236)), (3, 1262, 398, (1306, 356)), (2, 1520, 380, (1462, 420)), (1, 1500, 926, (1476, 866)),
                        (13, 1570, 470, (1506, 516)), (14, 1420, 560, (1366, 598)), (10, 1010, 690, (1070, 716)), (12, 1146, 846, (1222, 862)), (9, 1880, 350, (1880, 400)), (15, 1700, 440, (1772, 476)), (11, 1880, 616, (1910, 690))):
        b += balloon(n, x, y, to, 25)
    b += txt("Item 28, rider, is not included.", 78, 818, 34, INK, "barlow", 700)
    save("billboard-a", 2048, 1024, b + L.name(76, 868, 560, INK))


def pt(o, a, r):
    return o[0] + r * math.cos(math.radians(a)), o[1] + r * math.sin(math.radians(a))


def hatch(cid, d, col, step, w, lean=1, box_=(-200, 2300, 100, 1200)):
    x0, x1, y0, y1 = box_
    n = y1 - y0
    return f'<clipPath id="{cid}"><path d="{d}"/></clipPath><g clip-path="url(#{cid})"><path d="' + "".join(f"M{q} {y1 if lean > 0 else y0}L{q + n} {y0 if lean > 0 else y1}" for q in range(x0 - n, x1, step)) + f'" stroke="{col}" stroke-width="{w}" fill="none"/></g>'


D = lambda p: "M" + " ".join(f"{a:.1f} {c:.1f}" for a, c in p) + "Z"


def rounded(pts, r):
    """A polygon with each corner turned on a radius (a number, or one per corner)."""
    out, n = "", len(pts)
    for i, p in enumerate(pts):
        a, c = pts[i - 1], pts[(i + 1) % n]
        q = r[i] if hasattr(r, "__len__") else r
        la, lc = math.dist(p, a), math.dist(p, c)
        q = min(q, la * 0.48, lc * 0.48)
        s, e = [(p[0] + (z[0] - p[0]) * q / l, p[1] + (z[1] - p[1]) * q / l) for z, l in ((a, la), (c, lc))]
        out += f"{'M' if not i else 'L'}{s[0]:.1f} {s[1]:.1f}Q{p[0]:.1f} {p[1]:.1f} {e[0]:.1f} {e[1]:.1f}"
    return out + "Z"


def billboard_b():
    """Section through a buckle at the moment it makes the noise: pawl seated, lever down, spring holding."""
    b = rect(0, 0, 2048, 1024, INK)
    p, hi, y, x0 = 230, 118, 872, -106
    tip = (x0 + 6 * p, y)  # foot of the steep face the pawl bears on
    piv = (1700, 560)
    # Far cheek of the frame, behind everything.
    ck = rounded([(1290, 1100), (1330, 700), (1500, 430), (1760, 360), (1960, 470), (2010, 1100)], 70)
    b += f'<path d="{ck}" fill="#33373a" stroke="{STEEL}" stroke-width="7"/>'
    # Lever, down: its hub on the same pin, its tail swept over the top for a thumb.
    lev = [(1560, 640), (1560, 440), (1440, 318), (1200, 268), (930, 276), (742, 214), (752, 118), (930, 172), (1200, 158), (1560, 122), (1800, 216), (1880, 420), (1868, 640), (1700, 730)]
    ld = rounded(lev, [130, 80, 90, 120, 90, 46, 40, 90, 120, 160, 130, 140, 150, 130])
    b += f'<path d="{ld}" fill="{YEL}" stroke="{INK}" stroke-width="16"/>' + hatch("c", ld, INK, 62, 8) + f'<path d="{ld}" fill="none" stroke="{YEL}" stroke-width="46" clip-path="url(#c)"/>'
    # Ladder.
    t = [(x0, 1100)]
    for i in range(10):
        t += [(x0 + i * p, y), (x0 + (i + 1) * p, y - hi)]
    t += [(x0 + 10 * p, 1100)]
    b += f'<path d="{D(t)}" fill="{YEL}"/>' + hatch("a", D(inset(np.array(t, float), 24)), INK, 62, 8)
    # Pawl: nose on the tooth, round its pin.
    paw = [(tip[0] + 5, y - 4), (tip[0] + 5, y - 128), (1500, 640), (1590, 500), (1700, 440), (1822, 520), (1812, 640), (1700, 690), (1560, 756)]
    pd = rounded(paw, [10, 26, 60, 60, 60, 60, 60, 50, 40])
    b += f'<path d="{pd}" fill="#c9d0d2" stroke="{INK}" stroke-width="16"/>' + hatch("b", pd, "#7d868b", 40, 6, -1)
    b += f'<path d="{pd}" fill="none" stroke="#f7f8f5" stroke-width="12" clip-path="url(#b)"/>'
    # Spring: three turns about the pin, one leg on the pawl, one on the lever.
    for r in (98, 74):
        b += f'<circle cx="{piv[0]}" cy="{piv[1]}" r="{r}" fill="none" stroke="{INK}" stroke-width="20"/><circle cx="{piv[0]}" cy="{piv[1]}" r="{r}" fill="none" stroke="{WHITE}" stroke-width="11"/>'
    b += f'<circle cx="{piv[0]}" cy="{piv[1]}" r="54" fill="{INK}"/><circle cx="{piv[0]}" cy="{piv[1]}" r="44" fill="{STEEL}"/>' + line([(piv[0] - 27, piv[1]), (piv[0] + 27, piv[1])], INK, 9) + line([(piv[0], piv[1] - 27), (piv[0], piv[1] + 27)], INK, 9)
    # The noise.
    o = (tip[0] - 6, y - hi - 10)
    for a, r in ((189, 140), (209, 190), (231, 205), (254, 185), (277, 130)):
        b += pol([pt(o, a - 5.5, r), pt(o, a - 2, 64), pt(o, a + 2, 64), pt(o, a + 5.5, r)], WHITE)
    b += L.name(76, 70, 470, WHITE, parts=[0, 1])
    b += L.name(76, 70 + 470 / 456 * 220 + 28, 1096, YEL, parts=[2, 3, 4, 5, 6])
    b += headfit("THAT'S THE SOUND OF STAYING ON.", 76, 582, 966, WHITE)[0]
    save("billboard-b", 2048, 1024, b)


def poster():
    k, cx, cy = 0.405, 664, 1276
    o, axes, tags = [], [], []
    at = lambda x, y, z: (cx + iso(x, y, z, k)[0], cy + iso(x, y, z, k)[1])
    W, Y, B = (M_WHITE, M_STEEL), (M_YEL, M_INK, M_STEEL), (M_STEEL, M_INK, M_YEL)

    def put(s, z, m, x=0, y=0, ln=2.2, ed=4.6, res=2.5, jump=7):
        o.append(draw(s.move(x, y, z), (cx, cy), k, m, INK, ln, ed, jump=jump, res=res))

    axis = lambda a, c: axes.append(line([at(*a), at(*c)], INK, 2.4, 'stroke-dasharray="18 6 4 6"'))
    for s in (-1, 1):
        axis((s * 260, 0, 10), (s * 260, 0, 760))
    axis((20, 90, 2300), (20, 90, 3000))
    put(R.board(long=1500), 0, (M_WHITE, M_INK))
    for s in (-1, 1):
        a = 90 - s * 12
        bz, bt = R.binding().scale((1, -s, 1)).turn("z", a), R.boot().scale((1, -s, 1)).turn("z", a)
        for dx, dy in ((-20, -20), (20, -20), (-20, 20), (20, 20)):
            put(P.screw(r=11, shank=6, long=34, pitch=9), 95, (M_YEL,), s * 260 + dx, dy, 1.4, 3)
        put(bz, 165, B, s * 260, -10, 1.3, 3.6, 4, 5)
        put(bt, 490, Y, s * 260, -10, 1.8, 4.2, 3)
        put(R.shin(s), 625, W)
        put(R.knee(s), 785, (M_STEEL, M_INK))
    put(R.pants(), 915, W)
    put(R.jacket(), 995, W)
    put(R.mitt(-1), 1080, W, -12, 30)
    put(R.mitt(1), 1010, W, 62, -18)
    put(R.head(), 1100, W)
    put(R.goggles(), 1100, (M_STEEL, M_INK), 210, 0)
    put(R.hat(), 1180, W)
    b = rect(0, 0, 1024, 1536, PALE) + "".join(axes) + "".join(o)
    y = 56
    for s in ("WE MAKE", "8, 9", "& 10."):
        t, y = headfit(s, 52, y, 306)
        b, y = b + t, y + 18
    for n, x, y, to in ((1, 806, 70, (690, 104)), (2, 880, 196, (762, 246)), (3, 524, 92, (604, 206)), (4, 880, 326, (672, 366)), (5, 960, 456, (934, 530)), (6, 880, 640, (742, 650)), (7, 880, 812, (752, 830)), (11, 420, 1290, (470, 1222))):
        b += balloon(n, x, y, to, 23)
    for n, x, y, to in ((8, 910, 1040, (774, 1090)), (9, 926, 1150, (800, 1240)), (10, 926, 1262, (776, 1300))):
        b += balloon(n, x, y, to, 33, YEL)
    rows = ((1, "HAT", 1, "Any."), (2, "GOGGLES", 1, "Clean them."), (3, "HEAD", 1, "Yours."), (4, "JACKET", 1, "Zip it."), (5, "MITTENS", 2, "Buy three."), (6, "PANTS", 1, "Yes."), (7, "KNEES", 2, "Not stocked."),
            (8, "BOOTS", 2, "In stock."), (9, "BINDINGS", 2, "In stock."), (10, "SCREWS", 8, "In stock."), (11, "BOARD", 1, "Your call."))
    y = 640
    for n, item, q, note in rows:
        if 8 <= n <= 10:
            b += rect(52, y - 24, 306, 33, YEL)
        b += txt(str(n), 60, y, 23, INK, "barlow", 800) + txt(item, 96, y, 23, INK, "barlow", 800) + txt(str(q), 218, y, 23, INK, "barlow", 700) + txt(note, 242, y, 19, INK, "barlow", 600)
        b += rect(52, y + 9, 306, 2, INK)
        y += 36
    b += headfit("YOU BRING", 52, 1324, 350)[0] + headfit("THE KNEES.", 52, 1414, 350)[0]
    save("poster", 1024, 1536, b + L.name(690, 1450, 278, INK))


def deck():
    """Fig. 1 at the nose, open. Fig. 2 at the tail, shut. The ratchet runs between them, under the feet."""
    b = rect(0, 0, 304, 1560, YEL)

    def rack(dy, n=4, y0=500, y1=1010):
        q, s = [(304, y0 + dy)], (y1 - y0) / n
        for i in range(1, n + 1):
            x, y = 304 - 304 * i / n, y0 + dy + s * i
            q += [(x - 84, y), (x, y)]
        return q + [(0, 1560), (304, 1560)]
    b += pol(rack(0), STEEL) + pol(rack(62), INK)
    k1, w1 = kay(0, 0, 232, INK, False)
    k2, w2 = kay(0, 0, 252, YEL)
    b += f'<g transform="translate({152 - w1 / 2:.1f} 132)">{k1}</g><g transform="translate({152 - w2 / 2:.1f} {1560 - 132 - 252})">{k2}</g>'
    b += headfit("FIG. 1  KA", 26, 386, 252, INK)[0] + headfit("FIG. 2  CHUNK", 26, 1108, 252, YEL)[0]
    save("deck", 304, 1560, b)


ALL = {"wordmark": wordmark, "lockup": lockup, "badge": badge, "pattern": pattern, "billboard-a": billboard_a, "billboard-b": billboard_b, "poster": poster, "deck": deck}
if __name__ == "__main__":
    for n in sys.argv[1:] or ALL:
        ALL[n]()
