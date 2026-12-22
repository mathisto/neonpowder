"""
Uncle Slick's: every drawing, from the tools in draw.py.

    python art/brands/slicks/build.py
"""
import os

from draw import *  # noqa: F403

HERE = os.path.dirname(os.path.abspath(__file__))


def save(name, w, h, body):
    with open(os.path.join(HERE, name + ".svg"), "w", encoding="utf-8", newline="\n") as f:
        f.write(svg(w, h, body))
    reset()


# ---------------------------------------------------------------- the lettering

SPUR = {"U": (0, 3), "N": (0, -1), "L": (0, 1), "E": (0,), "I": (0, 1), "K": (0,), "C": (0,), "P": (0,), "H": (0, -1), "R": (0,), "T": (0, 1), "F": (0,), "G": (0,)}


def drop_glyph(x, top, w, h):
    """The apostrophe is a drop of wax."""
    c = x + w / 2
    r = w / 2
    by = top + h - r
    return Word([("M", [(c + r * 0.25, top)]), ("C", [(c + r * 0.3, top + h * 0.3), (c + r, by - r * 0.75), (c + r, by)]),
                 ("C", [(c + r, by + r * 0.56), (c + r * 0.56, by + r), (c, by + r)]), ("C", [(c - r * 0.56, by + r), (c - r, by + r * 0.56), (c - r, by)]),
                 ("C", [(c - r, by - r * 0.75), (c - r * 0.05, top + h * 0.34), (c + r * 0.25, top)]), ("Z", [])])


def letters(text, gap=14, space=260, font="ultra", spur=True):
    """Set a line letter by letter, each stem pointed at the middle."""
    x, out = 0, []
    for ch in text:
        if ch == " ":
            x += space
            continue
        if ch == "'":
            w = drop_glyph(x + 6, -760, 185, 400)
            out.append(w)
            x = w.x1 + gap
            continue
        w = word(ch, font, 400, 1000)
        y0, y1 = w.y0, w.y1
        if spur and ch in SPUR:
            w = spurs(w, SPUR[ch], m=0.47)
        dx = x - w.x0
        w = Word([(c, [(p[0] + dx, p[1]) for p in q]) for c, q in w.segs])
        out.append(w)
        x = w.x1 + gap
    return join(*out)


def grow(w, x, wd, top, bot, gam=0.25, step=22):
    """The tale grows in the telling: a word that gets taller, and wider, as it goes."""
    def f(px, py):
        t = (px - w.x0) / (w.x1 - w.x0)
        v = (py - w.y0) / (w.y1 - w.y0)
        u = t * (1 - gam) + t * t * gam
        a, b = top[0] + (top[1] - top[0]) * u, bot[0] + (bot[1] - bot[0]) * u
        return x + u * wd, a + (b - a) * v
    return bend(w, f, step)


def splitline(x, wd, top, bot, at=0.53):
    """The gold's two halves meet on a line that grows with the word."""
    a, b = top[0] + (bot[0] - top[0]) * at, top[1] + (bot[1] - top[1]) * at
    return f"M{x - 20} {a:.1f}L{x + wd + 20} {b:.1f}V{bot[1] + 40}H{x - 20}Z"


def grown(text, x, wd, top, bot, **k):
    kw = dict(gap=k.pop("gap", 14), space=k.pop("space", 260))
    gam = k.pop("gam", 0.25)
    w = grow(letters(text, **kw), x, wd, top, bot, gam)
    return sign(w, split=splitline(x, wd, top, bot), **k)


def ribbon(pts, n=60):
    """A brush swash as a word, so it can be painted like a letter. pts: x, y, width."""
    P = sample([(a, b) for a, b, _ in pts], n)
    W = sample([(c, 0) for _, _, c in pts], n)
    L, R = [], []
    for i, p in enumerate(P):
        a, b = P[max(0, i - 1)], P[min(n, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        q = math.hypot(dx, dy) or 1
        h = max(W[i][0], 0.5) / 2
        L.append((p[0] - dy / q * h, p[1] + dx / q * h))
        R.append((p[0] + dy / q * h, p[1] - dx / q * h))
    q = L + R[::-1]
    return Word([("M", [q[0]]), *[("L", [p]) for p in q[1:]], ("Z", [])])


def name(k=1.0, swash=True):
    """The whole name on its 1872 x 312 board."""
    o = ""
    if swash:
        o += sign(ribbon([(96, 222, 10), (66, 246, 18), (34, 226, 20), (50, 194, 22), (110, 196, 28), (230, 236, 40), (400, 246, 40), (560, 224, 32), (690, 226, 24)]), drop=(9, 9), edge=8, glint=3, split=0.99)
    o += grown("UNCLE", 26, 560, (26, 20), (142, 176), drop=(9, 9), edge=8, glint=4)
    o += grown("SLICK'S", 622, 1216, (24, 14), (228, 278), drop=(14, 14), edge=9, glint=5)
    return o


def stacked(w=560):
    """UNCLE over SLICK'S, about 560 x 290."""
    return (grown("UNCLE", 6, 300, (10, 4), (82, 92), drop=(8, 8), edge=8, glint=3, face=BONE, gam=0.1)
            + grown("SLICK'S", 6, 540, (108, 88), (262, 280), drop=(12, 12), edge=9, glint=4))


# ---------------------------------------------------------------- the badge

def lid(r=150, teeth=40):
    """The tin's lid from above: knurled edge, gold ring, oxblood field."""
    o = path(ellipse(0, 0, r), DEEP)
    pts = []
    for i in range(teeth * 2):
        a = math.tau * i / (teeth * 2)
        q = r * (0.965 if i % 2 else 0.915)
        pts.append((q * math.cos(a), q * math.sin(a)))
    o += path(curve(pts), GOLD) + path(ellipse(0, 0, r * 0.86), DEEP) + path(ellipse(0, 0, r * 0.825), OX)
    return o


def badge(r=150, pigk=0.262):
    c = uid()
    o = lid(r)
    R = r * 0.825
    # a hill inside the lid, and the pig coming off it
    o += f'<clipPath id="{c}"><path d="{ellipse(0, 0, R)}"/></clipPath><g clip-path="url(#{c})">'
    for i in range(14):
        a0, a1 = math.tau * (i - 0.25) / 14, math.tau * (i + 0.25) / 14
        o += path(f"M0 {r * 0.1:.1f}L{2 * r * math.cos(a0):.1f} {2 * r * math.sin(a0):.1f}L{2 * r * math.cos(a1):.1f} {2 * r * math.sin(a1):.1f}Z", "#93282a")
    o += path(f"M{-r} {r * 0.3:.1f}L{r} {r * 0.72:.1f}V{r}H{-r}Z", BONE, DEEP, r * 0.05)
    o += "</g>"
    o += g(pig(w=22, fancy=False), -r * 0.02, -r * 0.03, pigk * r / 150, 11)
    return o


# ---------------------------------------------------------------- scenery

def rays(cx, cy, R, n, fill, off=0.0, frac=0.5):
    d = ""
    for i in range(n):
        a0, a1 = math.tau * (i + off) / n, math.tau * (i + off + frac) / n
        d += f"M{cx} {cy}L{cx + R * math.cos(a0):.0f} {cy + R * math.sin(a0):.0f}L{cx + R * math.cos(a1):.0f} {cy + R * math.sin(a1):.0f}Z"
    return path(d, fill)


def comma(x, y, length, a, k, fill=BONE, line=DEEP, w=10):
    """The folk painter's comma stroke: a fat head and a tail that curls off."""
    L = length
    pts = [(0, 0), (-L * 0.3, -L * 0.1), (-L * 0.64, -L * 0.04), (-L, L * 0.2)]
    t = taper(pts, L * 0.36, 3, fill, L * 0.1) + path(ellipse(0, 0, L * 0.18), fill)
    u = taper(pts, L * 0.36 + w * 2, 3 + w * 2, line, L * 0.1) + path(ellipse(0, 0, L * 0.18 + w), line) + path(ellipse(-L, L * 0.2, w + 1.5), line)
    return g(u + t, x, y, k, a)


def spray(x, y, k, rot=0, fill=BONE):
    """Snow off the back of the lid, five commas fanned like a rooster's tail."""
    o = ""
    for a, L, dx, dy in ((74, 150, 40, -50), (48, 210, 10, -36), (22, 240, -14, -8), (-4, 200, -20, 26), (100, 90, 74, -48)):
        o += comma(dx, dy, L, a, 1, fill)
    return g(o, x, y, k, rot)


def line_of(text, x, y, wd, c, rot=0, font="alfa-slab-one", track=0.06):
    """A line of small print."""
    return g(fit_w(word(text, font, 400, 100, track), 0, 0, wd).at(0, 0, 1, f'fill="{c}"'), x, y, 1, rot)


def billboard_a():
    o = path(rect(0, 0, 2048, 1024), BOTTLE) + rays(1540, 520, 2300, 26, MOSS, 0.1)
    # the hill, and the one long track behind her
    o += path("M-40 590C500 640 1200 760 2090 960V1060H-40Z", BONE, DEEP, 16)
    o += path("M-40 640C500 700 980 780 1500 900L1420 926C900 826 400 720 -40 668Z", SNOWSHADE)
    o += spray(1128, 716, 0.95)
    o += g(pig(w=13, number="58"), 1548, 548, 1.0, 12)
    o += grown("WAXED ONCE.", 62, 960, (64, 54), (214, 236), drop=(14, 14), edge=11, glint=5, face=BONE, space=200)
    o += grown("STILL GOING.", 62, 960, (292, 276), (480, 500), drop=(16, 16), edge=11, glint=6, space=200)
    o += g(name(), 60, 772, 0.5)
    o += line_of("If she passes you, wave.", 70, 950, 600, BOTTLE)
    return o


# ---------------------------------------------------------------- the man nobody can describe

def limb(pts, w0, w1, fill, bulge=0):
    a, b = pts[0], pts[-1]
    return taper(pts, w0, w1, fill, bulge) + path(ellipse(*a, w0 / 2), fill) + path(ellipse(*b, w1 / 2), fill)


def bone(a, b, c, w0, w1, w2, fill):
    """An arm or a leg: two straight bones and a joint."""
    return limb([a, b], w0, w1, fill) + limb([b, c], w1, w2, fill)


def mitt(x, y, a, fill, k=1.0):
    return g(path(curve([(-26, -20), (6, -30), (44, -24), (58, 0), (40, 22), (4, 26), (-26, 20)]), fill) + limb([(0, -20), (24, -44)], 22, 18, fill), x, y, k, a)


def slick_riding(c=BOTTLE, apron=OX, plank=GOLD, line=DEEP, hat=None):
    """Side on, going right, low over the board. Origin between the bindings, feet at y = 0."""
    hat = hat or c
    o = ""
    # board, nose up at the right
    o += path(curve([(-344, -52), (-300, -16), (-250, -2), (-120, 6), (120, 6), (270, -6), (330, -34), (378, -74), (392, -56), (350, -4), (290, 26), (130, 40), (-130, 40), (-270, 28), (-330, 4), (-360, -38)]), plank, line, 14)
    # back arm, thrown behind for balance
    o += bone((-16, -338), (-138, -356), (-226, -452), 62, 46, 32, c) + mitt(-238, -466, -128, OX, 0.9)
    # legs, and boots with a cuff
    for hip, knee, foot in (((-56, -205), (-168, -146), (-138, -44)), ((-36, -205), (124, -196), (152, -44))):
        o += bone(hip, knee, foot, 104, 80, 58, c)
        fx = foot[0]
        o += path(curve([(fx - 38, -70, 1), (fx + 34, -70, 1), (fx + 36, -34), (fx + 74, -16), (fx + 78, 8, 1), (fx - 40, 8, 1)]), OX) + path(rect(fx - 40, -76, 78, 18), GOLD)
    # torso, folded forward
    o += limb([(-66, -210), (-30, -300), (66, -392)], 124, 118, c, 22)
    # apron streaming off the back
    o += path(curve([(96, -352, 1), (40, -250), (30, -176), (-60, -150), (-170, -190), (-262, -176), (-352, -214, 1), (-290, -236), (-332, -276, 1), (-220, -262), (-120, -250), (-60, -300), (10, -400, 1)]), apron)
    # front arm, pointing where he means to go
    o += bone((74, -376), (158, -286), (272, -318), 62, 46, 32, c) + mitt(286, -324, -12, OX, 0.9)
    # neck and head, chin down
    o += limb([(76, -400), (128, -446)], 64, 60, c) + path(ellipse(146, -470, 56, 60), c)
    # hat with a brim that hides the rest
    o += g(path(curve([(-128, 6), (-60, -14), (0, -18), (60, -12), (124, 14), (60, 20), (-60, 18)]), hat) + path(curve([(-66, -6, 1), (-60, -92), (-18, -108), (6, -96), (30, -106), (62, -88), (66, -4, 1)]), hat)
           + path("M-66 -32Q0 -46 66 -30L66 -8Q0 -22 -66 -10Z", apron), 152, -506, 1, 14)
    return o


def shadow_running(c):
    """His shadow, on foot, a long way back, holding its hat."""
    o = bone((-20, -196), (-120, -128), (-236, -176), 92, 66, 42, c) + limb([(-236, -176), (-256, -226)], 44, 34, c)
    o += bone((0, -196), (118, -150), (106, -20), 96, 70, 46, c) + limb([(106, -14), (166, -14)], 40, 34, c)
    o += limb([(-10, -200), (10, -290), (50, -390)], 112, 104, c, 18)
    o += path(curve([(70, -300, 1), (60, -160), (-10, -120), (-90, -150), (-190, -110, 1), (-150, -170), (-60, -220), (-20, -300, 1)]), c)
    o += bone((60, -370), (162, -320), (258, -388), 58, 42, 32, c) + mitt(270, -396, -30, c, 0.85)
    o += bone((20, -376), (-66, -450), (30, -548), 56, 42, 32, c)
    o += limb([(56, -400), (92, -450)], 60, 56, c) + path(ellipse(104, -474, 54, 58), c)
    o += g(path(curve([(-128, 6), (-60, -14), (0, -18), (60, -12), (124, 14), (60, 20), (-60, 18)]), c) + path(curve([(-66, -6, 1), (-60, -92), (-18, -108), (6, -96), (30, -106), (62, -88), (66, -4, 1)]), c), 100, -520, 1, -10)
    return o


def billboard_b():
    o = path(rect(0, 0, 2048, 1024), GOLD) + rays(1500, 1000, 2400, 30, "#f6c04a", 0.2)
    o += path("M-40 432C420 520 1200 700 2090 1010V1060H-40Z", BONE, DEEP, 16)
    o += path("M-40 500C420 590 1050 740 1500 912L1440 926C1000 768 420 624 -40 526Z", SNOWSHADE)
    o += g(slick_riding(), 1560, 866, 1.1, 17)
    o += spray(1214, 742, 0.62, 10)
    # laid on the snow: squashed and leaning away from the sun
    o += f'<g transform="translate(776 968) rotate(9) matrix(0.8 0 -0.1 0.6 0 0)">{shadow_running(BOTTLE)}</g>'
    o += grown("SLICK OUTRAN", 62, 1290, (50, 38), (188, 216), drop=(14, 14), edge=0, glint=0, face=BOTTLE, side="#c98319", space=200)
    # The word has left its shade behind as well.
    w = grow(letters("HIS SHADOW", space=200), 92, 1000, (248, 240), (372, 398), 0.25)
    o += g(w.at(0, 0, 1, 'fill="#dc9b22"'), -34, 28) + w.at(0, 0, 1, f'fill="{BOTTLE}"')
    o += g(name(), 50, 884, 0.31)
    o += line_of("It caught up at lunch.", 1020, 962, 440, BOTTLE, 0)
    return o


# ---------------------------------------------------------------- poster

def scroll(x, y, k, fx=1, fy=1, c=GOLD):
    """A signwriter's corner."""
    arm = [(26, 12), (90, 12), (150, 26)] + spiral(138, 74, 50, 9, -1.1, 1.25, 16)
    o = taper(arm, 5, 13, c, 9, 80) + taper([(b, a) for a, b in arm], 5, 13, c, 9, 80)
    for a in arm[-1:]:
        o += path(ellipse(a[0], a[1], 11), c) + path(ellipse(a[1], a[0], 11), c)
    o += path(curve([(30, 30, 1), (66, 46), (92, 92, 1), (46, 66)]), c)
    return f'<g transform="translate({x} {y}) scale({fx * k} {fy * k})">{o}</g>'


def arch(w, x, y, wd, h, rise):
    """Set a word in a box whose top and bottom both bow up by `rise`."""
    def f(px, py):
        t = (px - w.x0) / (w.x1 - w.x0)
        v = (py - w.y0) / (w.y1 - w.y0)
        b = 1 - (2 * t - 1) ** 2
        return x + t * wd, y + v * h - rise * b * (1 - 0.0 * v)
    return bend(w, f, 22)


def tent(x, y, k):
    o = ""
    for i in range(6):
        a, b = -120 + i * 40, -80 + i * 40
        o += path(f"M0 -170L{a} -60V0H{b}V-60Z", OX if i % 2 == 0 else BONE)
    o += path("M0 -170L-120 -60V0H120V-60Z", "none", DEEP, 12) + path("M0 -170V-230L56 -210L0 -190", GOLD, DEEP, 9)
    return g(o, x, y, k)


def poster():
    o = path(rect(0, 0, 1024, 1536), BOTTLE)
    o += path(rect(34, 34, 956, 1468), "none", GOLD, 10) + path(rect(56, 56, 912, 1424), "none", GOLD, 4)
    for x, y, a, b in ((64, 64, 1, 1), (960, 64, -1, 1), (64, 1472, 1, -1), (960, 1472, -1, -1)):
        o += scroll(x, y, 0.85 if b > 0 else 0.62, a, b)
    # the scene
    c = uid()
    win = "M110 940V600A402 260 0 0 1 914 600V940A402 90 0 0 1 110 940Z"
    o += path(win, DEEP, DEEP, 44) + path(win, DEEP, GOLD, 22) + f'<clipPath id="{c}"><path d="{win}"/></clipPath><g clip-path="url(#{c})">'
    o += path(rect(90, 320, 844, 760), "#0a2c23") + rays(268, 640, 1100, 30, "#0f3d2e", 0.1)
    for x, y, r in ((250, 460, 6), (350, 500, 4), (640, 490, 6), (720, 530, 4), (820, 540, 6), (440, 480, 4), (180, 560, 4)):
        o += path(f"M{x} {y - 3 * r}L{x + r * .7} {y - r * .7}L{x + 3 * r} {y}L{x + r * .7} {y + r * .7}L{x} {y + 3 * r}L{x - r * .7} {y + r * .7}L{x - 3 * r} {y}L{x - r * .7} {y - r * .7}Z", SHINE)
    o += g(path("M90 720L230 570L320 660L470 500L610 650L720 560L934 740V1120H90Z", MOSS, DEEP, 10)
           + path("M470 500L400 575L440 566L470 600L500 570L545 580ZM230 570L190 613L222 606L250 625L268 608ZM720 560L680 594L716 588L745 606L770 602Z", BONE), 60, 10)
    o += path("M60 720C200 650 380 664 540 710C700 750 830 740 960 700V1120H60Z", BONE, DEEP, 10)
    # her track, all the way from the fair
    o += path("M268 676C330 690 380 694 366 716C350 744 190 742 176 792C160 850 330 884 480 930L430 1010C230 950 70 870 126 780C160 728 320 726 330 710C336 698 290 694 256 688Z", SNOWSHADE)
    o += tent(252, 684, 0.5) + "</g>"
    o += spray(396, 962, 0.66)
    o += g(pig(w=14, number="58"), 676, 830, 0.68, 12)
    o += sign(arch(letters("LOST", gap=24), 130, 166, 764, 214, 78), drop=(16, 16), edge=12, glint=6)
    o += plate("ONE PIG", 512, 404, 420, 90)
    o += sign(set_box(letters("LAST SEEN", space=200), 322, 1096, 380, 54), drop=(6, 6), edge=6, glint=2, face=BONE)
    o += grown("AHEAD", 130, 756, (1190, 1174), (1306, 1324), gap=44, drop=(14, 14), edge=11, glint=6)
    o += g(name(), 232, 1356, 0.3)
    return o


def plate(text, cx, cy, w, h):
    """An oxblood ribbon with folded ends."""
    x = cx - w / 2
    o = path(f"M{x - 70} {cy - h * .3}H{x + 40}V{cy + h * .7}H{x - 70}L{x - 30} {cy + h * .2}Z M{x + w + 70} {cy - h * .3}H{x + w - 40}V{cy + h * .7}H{x + w + 70}L{x + w + 30} {cy + h * .2}Z", BLOOD, DEEP, 10)
    o += path(rect(x, cy - h / 2, w, h), OX, DEEP, 10) + path(rect(x + 10, cy - h / 2 + 10, w - 20, h - 20), "none", GOLD, 4)
    return o + sign(set_box(letters(text), x + 40, cy - h * .27, w - 84, h * .52), drop=(5, 5), edge=5, glint=2, face=BONE, side=BLOOD)


# ---------------------------------------------------------------- deck

def deck():
    """A thermometer, in the colors of the four tins: read the snow, pick the band."""
    o = path(rect(0, 0, 304, 1560), BOTTLE) + rays(152, 330, 700, 18, MOSS, 0.25)
    bands = [(340, 575, GOLD, "32"), (575, 800, OX, "25"), (800, 1025, MOSS, "15"), (1025, 1220, DEEP, "5")]
    for a, b, c, _ in bands:
        o += path(rect(-10, a, 324, b - a), c)
    for a, *_ in bands:
        o += path(rect(-10, a - 7, 324, 14), DEEP if a != 1025 else GOLD)
    o += path("M-10 1230C80 1190 220 1196 314 1236V1570H-10Z", BONE, DEEP, 14)
    x, r = 92, 40
    tube = f"M{x - r} 1330V420A{r} {r} 0 0 1 {x + r} 420V1330Z"
    o += path(tube, DEEP, DEEP, 34) + path(tube, BONE, GOLD, 14)
    o += path(f"M{x - 22} 1330V486A22 22 0 0 1 {x + 22} 486V1330Z", OX) + path(rect(x - 14, 500, 10, 700), "#b8403a")
    for a, b, c, t in bands:
        m = (a + b) / 2 + 2
        wd = 118 if len(t) == 2 else 74
        o += sign(set_box(word(t, "ultra", 400, 100), 218 - wd / 2, m - 56, wd, 112), drop=(8, 8), edge=8, glint=3, face=BONE if t in ("25", "5") else (SHINE, GOLD, BRASS) if t == "15" else BONE)
    o += g(badge(150), 152, 1384, 0.95)
    o += grown("UNCLE", 62, 170, (112, 108), (160, 166), drop=(6, 6), edge=7, glint=2, face=BONE, gam=0.1)
    o += grown("SLICK'S", 18, 258, (184, 168), (296, 306), drop=(9, 9), edge=8, glint=3, gam=0.15)
    return o


def rosette(r, a=GOLD, b=OX):
    o = path(ellipse(0, 0, r), DEEP) + path(ellipse(0, 0, r * 0.92), a) + path(ellipse(0, 0, r * 0.76), b)
    for i in range(8):
        o += g(path(curve([(0, -r * 0.1, 1), (r * 0.15, -r * 0.42), (0, -r * 0.68, 1), (-r * 0.15, -r * 0.42)]), BONE), 0, 0, 1, i * 45)
    return o + path(ellipse(0, 0, r * 0.13), a)


def pattern():
    """Shop floor on a Saturday: pigs, lids and what comes off the scraper."""
    o = path(rect(0, 0, 624, 312), BOTTLE)
    for x, y in ((156, 82), (468, 82), (0, 238), (312, 238), (624, 238)):
        o += g(pig(w=20, fancy=False), x - 4, y - 2, 0.2, 10)
    for x, y in ((0, 74), (312, 74), (624, 74), (156, 230), (468, 230)):
        o += g(rosette(31), x, y)
        o += g(shaving(), x + 2, y - 52, 0.42, -8) + g(shaving(), x - 2, y + 54, 0.42, 172)
    return o


def shaving(c=GOLD):
    """What comes off the scraper."""
    return taper([(-70, 40), (-20, 46), (30, 20), (38, -22), (8, -40), (-20, -22), (-14, 4), (10, 4)], 6, 12, c, 18)


# ----------------------------------------------------------------

if __name__ == "__main__":
    save("wordmark", 1872, 312, name())
    save("lockup", 936, 312, g(badge(150), 156, 156) + g(stacked(), 342, 8, 0.99))
    save("badge", 312, 312, g(badge(150), 156, 156))
    save("pattern", 624, 312, pattern())
    save("billboard-a", 2048, 1024, billboard_a())
    save("billboard-b", 2048, 1024, billboard_b())
    save("poster", 1024, 1536, poster())
    save("deck", 304, 1560, deck())
