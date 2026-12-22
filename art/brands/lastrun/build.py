"""
Last Run Mutual: every drawing, from numbers.

    python art/brands/lastrun/build.py

The mark is four people of two heights standing behind a hill. Everybody else
sees a paw. The lettering is cut from the same two parts: a round-topped bar and
an arch. People, beast and furniture are flat shapes in the house colors, the
way a printer with four inks would have run a pamphlet in 1974.
"""
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "kit"))
from type import word  # noqa: E402

MINT, PALE, NAVY, WHITE = "#A3DBC2", "#D9F0E5", "#14264A", "#FFFFFF"
DEEP, PINK, NIGHT = "#2E8C78", "#F2A29B", "#223A68"      # pine green, the pink copy, navy one step up
SHADE, THIGH = "#7FC4A8", "#1C3159"
TAN, BROWN = "#EDBE9B", "#8F5B40"


# ------------------------------------------------------------------ plumbing

def save(name, w, h, body):
    with open(os.path.join(HERE, name + ".svg"), "w", encoding="utf8", newline="\n") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{body}</svg>\n')


def P(d, fill=NAVY, more=""):
    return f'<path d="{d}" fill="{fill}" {more}/>'


def G(body, x=0, y=0, k=1.0, r=0.0, flip=False, more=""):
    s = f"{-k if flip else k:.4f} {k:.4f}"
    return f'<g transform="translate({x:.2f} {y:.2f}) rotate({r:.2f}) scale({s})" {more}>{body}</g>'


def R(x, y, w, h, fill=NAVY, r=0):
    return f'<rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{h:.2f}" rx="{r}" fill="{fill}"/>'


def E(cx, cy, rx, ry=None, fill=NAVY, rot=0):
    t = f' transform="rotate({rot} {cx} {cy})"' if rot else ""
    return f'<ellipse cx="{cx:.2f}" cy="{cy:.2f}" rx="{rx:.2f}" ry="{(ry or rx):.2f}" fill="{fill}"{t}/>'


def poly(pts):
    return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + "Z"


def curve(pts, closed=False, n=12):
    """A smooth line through the points (Catmull-Rom), as points."""
    m, out = len(pts), []
    at = (lambda i: pts[i % m]) if closed else (lambda i: pts[max(0, min(m - 1, i))])
    for i in range(m if closed else m - 1):
        a, b, c, d = at(i - 1), at(i), at(i + 1), at(i + 2)
        for j in range(n):
            t = j / n
            out.append(tuple(0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t
                                    + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3) for k in range(len(b))))
    if not closed:
        out.append(tuple(pts[-1]))
    return out


def blob(pts):
    return poly(curve(pts, True))


def tube(pts, caps=(True, True), n=10):
    """A limb: [(x, y, width), ...], round at the ends unless told otherwise."""
    c = curve([tuple(map(float, p)) for p in pts], n=n)
    L, Q = [], []
    for i, (x, y, w) in enumerate(c):
        a, b = c[max(0, i - 1)], c[min(len(c) - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        k = math.hypot(dx, dy) or 1
        nx, ny = -dy / k * w / 2, dx / k * w / 2
        L.append((x + nx, y + ny))
        Q.append((x - nx, y - ny))

    def cap(p, q):
        cx, cy, r = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, math.dist(p, q) / 2
        a = math.atan2(p[1] - cy, p[0] - cx)
        return [(cx + r * math.cos(a - math.pi * i / 9), cy + r * math.sin(a - math.pi * i / 9)) for i in range(1, 9)]
    return poly(L + (cap(L[-1], Q[-1]) if caps[1] else []) + Q[::-1] + (cap(Q[0], L[0]) if caps[0] else []))


def fur(pts, long=70, step=46, seed=1):
    """A closed smooth shape with locks of hair on its edge. Points are (x, y, how much): 0 is
    bare, 1 full, and a negative number lays the hair back against the way the points run.
    Run the points clockwise."""
    rnd = random.Random(seed)
    c = curve([tuple(map(float, p)) for p in pts], True, 20)
    d, s, nxt = [], 0.0, 0.0
    for i in range(len(c)):
        a, b = c[i], c[(i + 1) % len(c)]
        k = math.dist(a[:2], b[:2]) or 1
        if s >= nxt:
            d.append((a[0], a[1], a[2], (b[0] - a[0]) / k, (b[1] - a[1]) / k))
            nxt = s + step * rnd.uniform(0.7, 1.3) * (1 if abs(a[2]) > 0.08 else 0.25)
        s += k
    o = f"M{d[0][0]:.1f} {d[0][1]:.1f}"
    for i in range(len(d)):
        x, y, m, tx, ty = d[i]
        x2, y2 = d[(i + 1) % len(d)][:2]
        if abs(m) <= 0.08:
            o += f"L{x2:.1f} {y2:.1f}"
            continue
        h = long * abs(m) * rnd.uniform(0.6, 1.2)
        w = 1 if m > 0 else -1
        bx, by = (x2, y2) if w > 0 else (x, y)
        px, py = bx + (tx * w * .82 + ty * .5) * h, by + (ty * w * .82 - tx * .5) * h
        mx, my = (x + x2) / 2 + ty * h * .3, (y + y2) / 2 - tx * h * .3
        full, thin = (mx + tx * w * h * .25, my + ty * w * h * .25), (bx + (px - bx) * .5 - ty * h * .08, by + (py - by) * .5 + tx * h * .08)
        q1, q2 = (full, thin) if w > 0 else (thin, full)
        o += f"Q{q1[0]:.1f} {q1[1]:.1f} {px:.1f} {py:.1f}Q{q2[0]:.1f} {q2[1]:.1f} {x2:.1f} {y2:.1f}"
    return o + "Z"


def say(text, x, y, size, fill=NAVY, weight=700, track=-0.03, align="l", font="libre-franklin", lead=1.0):
    out = []
    for i, line in enumerate(text.split("\n")):
        w = word(line, font, weight, size=size, track=track)
        dx = {"l": -w.x0, "c": -(w.x0 + w.x1) / 2, "r": -w.x1}[align]
        out.append(w.at(x + dx, y + i * size * lead, 1, f'fill="{fill}"'))
    return "".join(out)


# ------------------------------------------------------------------ the mark

B, GAP = 58, 16.67                      # a bar, and the space between any two things
SIDE = 4 * B + 3 * GAP                  # 282: the mark is exactly as tall as it is wide


def bar(x, top, bottom, w=B):
    r = w / 2
    return f"M{x:.2f} {top + r:.2f}A{r} {r} 0 0 1 {x + w:.2f} {top + r:.2f}V{bottom:.2f}H{x:.2f}Z"


def mark(people=NAVY, hill=None, stretch=0, short=92):
    """282 square, from 0 0. `stretch` makes the people taller."""
    R1, R2 = SIDE / 2, SIDE / 2 - GAP
    d = ""
    for i, top in enumerate((short, 0, 0, short)):
        x, c = i * (B + GAP), SIDE / 2
        # Each bar ends on the circle round the hill.
        yl = SIDE - math.sqrt(max(0, R1 ** 2 - (x - c) ** 2))
        yr = SIDE - math.sqrt(max(0, R1 ** 2 - (x + B - c) ** 2))
        r, t = B / 2, top - stretch + B / 2
        d += f"M{x:.2f} {t:.2f}A{r} {r} 0 0 1 {x + B:.2f} {t:.2f}V{yr:.2f}A{R1} {R1} 0 0 {0} {x:.2f} {yl:.2f}Z"
    return P(d, people) + P(f"M{GAP} {SIDE}A{R2} {R2} 0 0 1 {SIDE - GAP} {SIDE}Z", hill or people)


# ------------------------------------------------------------------ the lettering

TEE = 38                                # how far a t does
X, S, W, ASC = 170, 47, 130, 82         # x-height, stem, arch, how far an l stands above it


def letter(ch, W=W):
    r, q, h = W / 2, W / 2 - S, X
    if ch == "l":
        return bar(0, -h - ASC, 0, S), S
    if ch == "n":
        return f"M0 0V{-h + r}A{r} {r} 0 0 1 {W} {-h + r}V0H{W - S}V{-h + r}A{q} {q} 0 0 0 {S} {-h + r}V0Z", W
    if ch == "u":
        return f"M0 {-h}V{-r}A{r} {r} 0 0 0 {W} {-r}V{-h}H{W - S}V{-r}A{q} {q} 0 0 1 {S} {-r}V{-h}Z", W
    if ch == "m":
        a, v = letter("n", W)[0], W - S
        b = f"M{v} 0V{-h + r}A{r} {r} 0 0 1 {v + W} {-h + r}V0H{v + W - S}V{-h + r}A{q} {q} 0 0 0 {v + S} {-h + r}V0Z"
        return a + b, v + W
    if ch == "a":
        return (f"M{W} 0H{r}A{r} {r} 0 0 1 0 {-r}V{-h + r}A{r} {r} 0 0 1 {W} {-h + r}Z"
                f"M{S} {-r}A{q} {q} 0 0 0 {W - S} {-r}V{-h + r}A{q} {q} 0 0 0 {S} {-h + r}Z"), W
    if ch == "r":
        e = 94
        return f"M0 0V{-h + r}A{r} {r} 0 0 1 {r} {-h}H{e}V{-h + S - 2}H{r}A{q + 2} {q} 0 0 0 {S} {-h + r}V0Z", e
    if ch == "t":
        o, e, c = 26, 104, 40
        return (f"M{o} {-h - TEE + S / 2}A{S / 2} {S / 2} 0 0 1 {o + S} {-h - TEE + S / 2}V{-h}H{e}V{-h + c}H{o + S}V{-r}A{q} {q} 0 0 0 {o + r} {-S + 2}H{e}V0H{o + r}A{r} {r} 0 0 1 {o} {-r}"
                f"V{-h + c}H0V{-h}H{o}Z"), e
    if ch == "s":
        k, w = 40, 122                  # its strokes are thinner, so its two mouths stay open
        ro = (h + k) / 4
        ri = ro - k
        m1, m2 = -h / 2 - k / 2, -h / 2 + k / 2
        return (f"M{w - 8} {-h}V{-h + k}H{ro}A{ri} {ri} 0 0 0 {ro} {m1}H{w - ro}A{ro} {ro} 0 0 1 {w - ro} 0H8V{-k}H{w - ro}A{ri} {ri} 0 0 0 {w - ro} {m2}H{ro}A{ro} {ro} 0 0 1 {ro} {-h}Z"), w
    raise ValueError(ch)


def name(text, fill=NAVY, gap=17, space=66, W=W):
    """The company's lettering: (paths, width), baseline at 0."""
    x, out = 0, ""
    for i, ch in enumerate(text):
        if ch == " ":
            x += space - gap
            continue
        d, w = letter(ch, W)
        nx = text[i + 1] if i + 1 < len(text) else ""
        out += f'<path transform="translate({x:.2f} 0)" d="{d}" fill="{fill}"/>'
        x += w + (gap - 7 if ch in "rt" and nx or nx == "t" else gap)
    return out, x - gap


def stack(ink=NAVY, lead=54):
    """The name on two lines, one stem running down from the n of "run" into the l of "mutual"."""
    b, w = name("mutual", ink, W=144)
    _, wa = name("last run", ink, space=0, W=126)
    a, _ = name("last run", ink, space=w - wa, W=126)
    j = R(w - S, -X - lead - 4, S, X, ink)
    return G(a, 0, -X - lead) + b + j, w, X + X + lead + ASC


def lockup(ink=NAVY, hill=None):
    """Mark and name, SIDE tall: (paths, width)."""
    t, w, h = stack(ink)
    k = SIDE / h
    return mark(ink, hill) + G(t, SIDE + 38, SIDE, k), SIDE + 38 + w * k


def tile(w, ground=NAVY, people=WHITE, hill=MINT):
    """The badge's cushion-square, `w` wide, with the mark inside."""
    n, c = 4.6, w / 2
    pts = []
    for i in range(160):
        a = 2 * math.pi * i / 160
        x, y = math.cos(a), math.sin(a)
        pts.append((c + c * math.copysign(abs(x) ** (2 / n), x), c + c * math.copysign(abs(y) ** (2 / n), y)))
    k = w * 0.62 / SIDE
    return P(poly(pts), ground) + G(mark(people, hill), w * 0.19, w * 0.185, k)


# ------------------------------------------------------------------ people

def head(skin=TAN, hair=NAVY, style="parted", turn=0, glasses=False, look=0):
    """A head from the front, chin at y = 125, crown near -112. turn: -1 to 1."""
    t = turn * 20
    o = P(blob([(-79, -30), (-74, 45), (-46, 103), (0, 124), (46, 103), (74, 45), (79, -30), (60, -92), (0, -112), (-60, -92)]), skin)
    o = E(-80 + t * .3, 14, 15, 24, skin) + E(80 + t * .3, 14, 15, 24, skin) + o
    if style == "parted":
        h = P(blob([(-88, 26), (-98, -46), (-74, -112), (-10, -142), (60, -130), (98, -72), (90, 26), (72, 30), (70, -30), (46, -62), (-6, -74), (-46, -88), (-66, -46), (-70, 30)]), hair)
    elif style == "flip":
        o = P(blob([(-104, 60), (-108, -40), (-76, -124), (0, -150), (76, -124), (108, -40), (104, 60), (132, 108), (84, 116), (0, 100), (-84, 116), (-132, 108)]), hair) + o
        h = P(blob([(-84, 6), (-94, -60), (-60, -122), (0, -140), (60, -122), (94, -60), (84, 6), (66, -34), (20, -78), (-20, -66), (-60, -36)]), hair)
    else:
        h = P(blob([(-88, 20), (-94, -30), (-84, -60), (-70, -34), (-72, 22)]), hair) + P(blob([(88, 20), (94, -30), (84, -60), (70, -34), (72, 22)]), hair)
    e = ""
    for sx in (-32, 32):
        e += E(sx + t + look, 8, 7.5, 9, NAVY) + P(tube([(sx - 15 + t, -22, 7), (sx + t, -25, 7), (sx + 15 + t, -22, 7)]), hair)
        if glasses:
            e += f'<rect x="{sx - 27 + t}" y="-14" width="54" height="44" rx="14" fill="none" stroke="{NAVY}" stroke-width="7"/>'
    if glasses:
        e += R(-6 + t, -2, 12, 7) + R(-76 + t * .4, -2, 20 + t * .6, 7) + R(58 + t, -2, 20 - t * .6, 7)
    line = "#C98F6C" if skin == TAN else "#6A3F2A"
    e += P(tube([(t * 1.3 + 2, 18, 7), (t * 1.6 + 6, 42, 8), (t * 1.2 - 4, 47, 7)]), line)
    e += P(tube([(-20 + t, 78, 7), (t, 81, 7), (21 + t, 77, 7)]), NAVY)
    return o + h + e


def suit(coat=NAVY, tie=PINK, hem=640, lapel=NIGHT, skin=TAN):
    """A jacket from the front, hung from a head at 0 0: shirt, tie, lapels, pocket."""
    o = P(f"M-52 158C-100 168 -146 182 -158 222C-164 300 -142 420 -140 500L-150 {hem}H150L140 500C142 420 164 300 158 222C146 182 100 168 52 158Z", coat)
    o += P(tube([(0, 70, 74), (0, 205, 88)]), skin)
    o += P("M-46 168L-50 200L0 400L50 200L46 168L0 214Z", WHITE)
    o += P("M-15 196L15 196L12 226L27 352L0 392L-27 352L-12 226Z", tie)
    o += P("M-50 154L-84 176L-92 250L-62 256L-8 404L0 400Z M50 154L84 176L92 250L62 256L8 404L0 400Z", lapel)
    o += P("M-50 154L-34 140L0 192L-26 226Z M50 154L34 140L0 192L26 226Z", WHITE)
    if hem > 500:
        o += R(-3, 402, 6, hem - 402, lapel) + E(16, 440, 8, 8, lapel) + E(16, 500, 8, 8, lapel)
    return o


def arm(pts, coat=NAVY, skin=TAN, w=88, hand=True):
    """Sleeve through the points, then a cuff and a hand at the last one."""
    n = len(pts)
    ws = [w - (w - 64) * i / (n - 1) for i in range(n)]
    (x0, y0), (x1, y1) = pts[-2], pts[-1]
    k = math.dist(pts[-1], pts[-2])
    ux, uy = (x1 - x0) / k, (y1 - y0) / k
    a = math.degrees(math.atan2(uy, ux))
    o = ""
    if hand:
        o += G(P(blob([(0, -22), (30, -27), (64, -22), (80, 0), (62, 21), (28, 26), (0, 22)]), skin) + P(tube([(22, -14, 20), (44, -34, 18), (60, -36, 15)]), skin), x1 + ux * 12, y1 + uy * 12, 1, a)
        o += P(tube([(x1 - ux * 6, y1 - uy * 6, 58), (x1 + ux * 16, y1 + uy * 16, 58)], (False, False)), WHITE)
    return o + P(tube([(x, y, v) for (x, y), v in zip(pts, ws)], (True, False)), coat)


def legs(coat=NAVY, top=600, foot=1250, spread=70, shoe="#0C1830"):
    o = ""
    for s in (-1, 1):
        o += G(P("M-46 0C-52 -44 -20 -56 14 -52C40 -50 88 -30 92 0Z", shoe), s * spread * 1.05 - (10 if s < 0 else 0), foot + 34, 1, 0, s < 0)
        o += P(tube([(s * 66, top, 138), (s * spread, (top + foot) / 2, 112), (s * spread * 1.05, foot, 142)], (False, False)), coat)
    return o


# ------------------------------------------------------------------ the other party

def shard(x, y, h, w, a, lit=WHITE, dim=SHADE):
    """An ice spine: a long kite, cut down the middle into two lights."""
    return G(P(f"M0 0L{-w / 2} {-h * .3}L{-w * .1} {-h}Z", lit) + P(f"M0 0L{w / 2} {-h * .34}L{-w * .1} {-h}Z", dim), x, y, 1, a)


def fir(h, fill=DEEP, trunk=NAVY):
    """A small tree, base at 0 0."""
    o = R(-h * .035, -h * .16, h * .07, h * .2, trunk)
    for i in range(4):
        y, w = -h * (.12 + i * .2), h * (.27 - i * .05)
        o += P(f"M{-w} {y}Q0 {y + h * .05} {w} {y}L0 {y - h * .34}Z", fill)
    return o


def paw(ink=NIGHT, claw=PALE):
    """A paw at rest from the side, toes to the left, ankle at 0 0."""
    o = "".join(P(f"M{x} {y}q-26 -4 -34 14q18 2 32 2Z", claw) for x, y in ((-96, 4), (-78, 12), (-52, 16)))
    return o + P(blob([(18, -34), (-40, -34), (-92, -14), (-104, 12), (-84, 26), (-20, 26), (22, 22)]), ink) + P(
        tube([(-72, 0, 5), (-62, 10, 6), (-62, 22, 5)]) + tube([(-40, -4, 5), (-30, 8, 6), (-30, 22, 5)]), NAVY)


def hound_head(ink=NAVY, eye=WHITE):
    """Facing left, nose at -320 -30, neck at 0 0."""
    o = shard(6, -110, 200, 54, 38) + shard(-40, -124, 230, 60, 16)
    o += P(fur([(-296, 16, 0), (-314, -8, 0), (-322, -34, 0), (-300, -54, 0), (-240, -62, 0), (-172, -80, 0), (-140, -112, .15), (-90, -146, .35), (-20, -150, .7),
                (60, -110, 1), (110, -20, 1), (110, 100, .8), (20, 190, -.6), (-70, 170, -1), (-112, 100, -.9), (-150, 62, -.4), (-210, 46, 0), (-276, 38, 0)], 78, 40, seed=7), ink)
    o += P("M-84 -120C-70 -170 -20 -216 34 -222C30 -180 10 -140 -10 -110Z", ink) + P("M-58 -128C-46 -160 -14 -188 14 -198C8 -170 -8 -144 -22 -124Z", NIGHT)
    o += P("M-178 -58C-168 -72 -142 -76 -124 -62L-128 -54C-134 -40 -164 -40 -178 -58Z", eye) + E(-160, -52, 8, 8, ink)
    o += P(tube([(-300, 14, 4), (-230, 10, 6), (-170, 20, 6), (-140, 8, 4)]), "#5C7196")
    return o


def hound_seated(ink=NAVY, near=NIGHT):
    """The Drifthound in an office chair, facing left. The seat is y = 0 and the floor 310."""
    o = ""
    for x, y, h, w, a in ((96, -560, 280, 72, 14), (176, -490, 270, 74, 34), (236, -390, 240, 70, 50), (272, -270, 210, 62, 66), (284, -150, 160, 52, 80)):
        o += shard(x, y, h, w, a)
    o += P(fur([(150, -40, 0), (250, -40, .6), (350, 40, .9), (410, 160, 1), (420, 262, 1), (360, 240, -.8), (290, 130, -.8), (190, 40, 0)], 60, 34, seed=4), ink)
    o += P(fur([(-50, 14, 0), (-108, -110, -.1), (-128, -250, -.7), (-124, -400, -1), (-90, -540, -.4), (10, -610, 0), (120, -570, .8), (212, -460, 1),
                (268, -320, 1), (290, -160, 1), (262, -10, .7), (110, 20, 0)], 80, 50, seed=2), ink)
    return o


def hound_near(near=NIGHT):
    """Its near leg and arm, over the desk side of it."""
    o = P(fur([(-296, 262, 0), (-250, 262, 0), (-206, 170, .1), (-190, 84, .5), (-90, 40, .3), (60, 44, 0), (150, -30, .3), (110, -120, .3), (-20, -128, 0), (-170, -112, 0),
               (-262, -66, 0), (-272, 10, 0), (-236, 100, 0), (-262, 190, 0)][::-1], 0, 40, seed=9), THIGH)
    o += P(fur([(-190, 60, 0), (-120, 40, .7), (0, 40, .8), (90, 20, .5), (60, -10, 0), (-150, 10, 0)][::-1], 56, 40, seed=12), THIGH)
    return o + G(paw(THIGH), -262, 282)


def hound_arm(near=NIGHT):
    o = P(tube([(20, -420, 170), (-50, -300, 140), (-120, -224, 104), (-230, -224, 74), (-320, -232, 66)]), near)
    o += P(fur([(40, -300, .6), (0, -230, .9), (-90, -166, 1), (-190, -186, .7), (-150, -230, 0), (-40, -330, 0)], 62, 36, seed=11), near)
    return o + G(paw(near), -322, -226)


# ------------------------------------------------------------------ the pieces

def draw_wordmark():
    a, w = name("last run mutual")
    k = 1800 / w
    save("wordmark", 1872, 312, G(a, 36, 156 + (X + ASC) * k / 2, k))


def draw_lockup():
    a, w = lockup()
    k = 876 / w
    save("lockup", 936, 312, G(a, 30, 156 - SIDE * k / 2, k))


def draw_badge():
    save("badge", 312, 312, G(tile(304), 4, 4))


def draw_pattern():
    c, o = 104, R(0, 0, 624, 312, MINT)
    for j in range(3):
        for i in range(6):
            up = (i + j) % 2 == 0
            m = G(mark(NAVY if up else WHITE), 3, 3, 98 / SIDE)
            o += G(m, i * c + (0 if up else c), j * c + (0 if up else c), 1, 0 if up else 180)
    save("pattern", 624, 312, o)


def foot(w, h, y, small, ink=NAVY, ground=WHITE):
    """The strip along the bottom of an ad: the lockup, and a sentence for people who stop."""
    a, lw = lockup(ink)
    k = (h - y) * 0.6 / SIDE
    return R(0, y, w, h - y, ground) + G(a, 70, y + (h - y) * .2, k) + say(small, w - 70, y + (h - y) * .44, 25, ink, 500, 0, "r", lead=1.4)


def form(w=150, h=200, copy=True):
    """A claim form, upright, 0 0 at its top left."""
    o = (R(9, 9, w, h, PINK, 3) if copy else "") + R(0, 0, w, h, WHITE, 3)
    o += R(w * .1, h * .08, w * .34, h * .07, NAVY)
    for i in range(5):
        o += R(w * .1, h * (.24 + i * .1), w * (.8 if i % 2 == 0 else .62), h * .03, SHADE)
    return o + P(tube([(w * .12, h * .8, 5), (w * .22, h * .9, 5)]) + tube([(w * .22, h * .8, 5), (w * .12, h * .9, 5)]), NAVY) + R(w * .3, h * .9, w * .6, 3, NAVY)


def draw_billboard_a():
    o = R(0, 0, 2048, 1024, MINT) + R(0, 800, 2048, 120, SHADE)
    o += say("We also\ninsure the\nDrifthound.", 80, 208, 156, lead=1.0, track=-0.045, weight=800)
    o += say("Trees, mostly.", 84, 640, 84, WHITE, 800)
    k = 0.7
    # Her side of the desk.
    m = suit(DEEP, NAVY, 640, "#3FA58F", BROWN) + arm([(-138, 232), (-196, 400), (-120, 520)], DEEP, BROWN, 86, False)
    m += G(head(BROWN, NAVY, "flip", .8, True, 3)) + arm([(138, 232), (190, 390), (330, 440)], DEEP, BROWN)
    o += G(m, 1120, 318, .5)
    # The chair and its occupant.
    c = P(tube([(300, -330, 44), (346, -160, 40), (320, 16, 40)]), PINK) + R(-70, -2, 410, 46, PINK, 23) + R(112, 40, 34, 190, NAVY)
    c += P("M-50 274Q129 180 308 274L308 292Q129 222 -50 292Z", NAVY) + E(-40, 292, 20) + E(298, 292, 20) + E(129, 292, 20)
    h = c + hound_seated() + G(fir(300), 250, -390, 1, 40) + G(hound_head(), -50, -560) + hound_near()
    o += G(h, 1690, 650, k)
    # The desk.
    o += P("M960 560H1452L1500 622H912Z", WHITE) + R(912, 622, 588, 20, PALE) + R(940, 642, 26, 230, NAVY) + R(1446, 642, 26, 230, NAVY) + R(966, 642, 480, 130, NAVY)
    o += G(mark(WHITE, MINT), 1160, 662, 90 / SIDE)
    o += f'<g transform="matrix(1 0 .3 .3 1262 562)">{form(190, 170)}</g>'
    o += G(P("M18 44Q24 18 40 10H88Q104 18 110 44L122 74H6Z", NAVY) + P("M-4 12Q64 -34 132 12L122 28H94L88 8H40L34 28H6Z", NAVY) + E(64, 44, 19, 14, MINT), 968, 512, .84)
    o += G(hound_arm(), 1690, 750, k)
    save("billboard-a", 2048, 1024, o + foot(2048, 1024, 900, "Loss or injury arising from the Drifthound, and\nto the Drifthound, is covered under one policy."))


def draw_billboard_b():
    o = R(0, 0, 2048, 1024, NAVY)
    o += P("M0 770C400 716 900 730 1200 700S1800 620 2048 650V1024H0Z", WHITE)
    o += say("You lie there.\nWe\u2019ll do\nthe form.", 80, 208, 156, MINT, 800, -0.045, lead=1.0)
    for i, (x, y, a) in enumerate(along([(-40, 838), (400, 816), (800, 838), (1040, 850)], 58, 0)):
        o += E(x, y + (9 if i % 2 else -9), 17, 6, SHADE)
    # The member, as found: nose and tail of the board bend toward the boots.
    r = P("M-344 58C-352 20 -320 0 -276 0H276C320 0 352 20 344 58C326 40 306 34 276 34H-276C-306 34 -326 40 -344 58Z", MINT)
    for x, lean in ((-104, 7), (112, -5)):
        r += G(P(tube([(0, 140, 108), (-26, 238, 122), (-34, 300, 130), (-16, 370, 132), (20, 480, 140), (44, 620, 146)], (False, False)), PINK)
               + P("M-58 26H60V166H-46Q-58 166 -58 150Z", WHITE) + R(-70, 24, 142, 18, NIGHT, 5) + R(-60, 76, 122, 15, NIGHT) + R(-60, 118, 122, 15, NIGHT), x, 0, 1, lean)
    o += G(r, 1690, 236, .96, -5)
    o += P(tube([(1462, 800, 94), (1458, 680, 88), (1436, 580, 78)], (False, False)), PINK)
    g = P(blob([(-38, 12), (-46, -40), (-50, -84), (-28, -118), (10, -114), (40, -60), (40, 12)]), WHITE)
    g += P(tube([(-14, -36, 34), (-52, -68, 34), (-70, -92, 30)]), WHITE) + P(tube([(8, -52, 5), (-24, -82, 5), (-42, -104, 5)]), SHADE) + R(-46, -4, 92, 26, NIGHT, 8)
    pen = P(tube([(-34, -132, 13), (-112, -62, 13)]), PINK) + P("M-105 -59L-119 -73L-131 -46Z", NAVY)
    member = G(pen + g, 1426, 568, 1.06, -12)
    snow = P("M1290 850C1330 740 1400 752 1440 730S1540 730 1580 714S1700 690 1790 688S1960 664 2048 672V850Z", WHITE)
    snow += P("M1384 764C1430 742 1500 748 1540 762S1700 726 1780 730S1930 716 2048 736V752C1880 748 1500 790 1384 764Z", PALE)
    # The company.
    o += E(1130, 838, 150, 12, SHADE)
    m = legs(DEEP, 600, 1240) + suit(DEEP, NAVY, 660, "#3FA58F") + arm([(-138, 232), (-186, 420), (-176, 600)], DEEP, TAN)
    m += R(-286, 690, 210, 156, MINT, 12) + R(-216, 664, 68, 40, MINT, 10) + R(-200, 682, 36, 14, NAVY) + R(-286, 742, 210, 8, NAVY)
    m += head(TAN, "#0C1830", "parted", .7, False, 3)
    m += G(R(-14, -14, 208, 268, NIGHT, 10) + form(180, 236, False) + R(60, -26, 60, 30, MINT, 6), 292, 330, 1, 6)
    m += arm([(138, 232), (166, 420), (236, 520)], DEEP, TAN)
    o += G(m, 1120, 290, .43) + member + snow
    save("billboard-b", 2048, 1024, o + foot(2048, 1024, 900, "Please keep one hand free for the signature.\nEither hand is acceptable."))


def along(pts, step, start=0.0):
    """Evenly spaced (x, y, heading in degrees) on a smooth line."""
    c, s, nxt, out = curve(pts, n=40), 0.0, start, []
    for a, b in zip(c, c[1:]):
        k = math.dist(a, b)
        if s >= nxt:
            out.append((a[0], a[1], math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))))
            nxt += step
        s += k
    return out


def tag(ch, x, y):
    return E(x, y, 25, 25, WHITE) + say(ch, x, y + 11, 32, NAVY, 800, 0, "c")


def draw_poster():
    dark = "#3B917D"
    o = R(0, 0, 1024, 1536, MINT)
    ride = [(300 + 150 * math.sin((y + 60) / 118) * (0.75 + y / 1500), y) for y in range(-60, 640, 34)]
    o += P(tube([(x - 8, y + 5, 46) for x, y in ride]), SHADE) + P(tube([(x, y, 38) for x, y in ride]), WHITE)
    # The other party, leaving. It came up out of the snow, as it does.
    for path in ([(560, 545), (610, 420), (705, 285), (790, 120), (840, -120)],):
        for i, (x, y, a) in enumerate(along(path, 92, 0)):
            s = 1 if i % 2 else -1
            t = math.radians(a)
            o += G(G(mark(NAVY), -52, -52, 104 / SIDE), x - math.sin(t) * 58 * s, y + math.cos(t) * 58 * s, 1, a + 90)
    # Where the member was: a hollow, lit from the upper right.
    d = (tube([(0, -96, 52), (0, -30, 88), (0, 60, 84)]) + blob([(-46, -128), (-34, -168), (0, -184), (34, -168), (46, -128), (32, -92), (-32, -92)][::-1]) + tube([(-26, -34, 42), (-92, -70, 38), (-124, -146, 38)]) + tube([(26, -34, 42), (98, -34, 38), (152, -92, 38)])
         + tube([(-20, 60, 52), (-54, 130, 46), (-52, 200, 44)]) + tube([(20, 60, 52), (58, 126, 46), (64, 200, 44)]) + tube([(-150, 196, 40), (-120, 210, 46), (0, 214, 48), (130, 210, 46), (160, 196, 40)]))
    at = 'translate(350 780) rotate(22) scale(1.08)'
    o += f'<clipPath id="h"><path transform="{at}" d="{d}"/></clipPath><g transform="translate(-9 8)"><path transform="{at}" d="{d}" fill="{WHITE}"/></g><path transform="{at}" d="{d}" fill="{dark}"/>'
    o += f'<g clip-path="url(#h)"><g transform="translate(-13 12)"><path transform="{at}" d="{d}" fill="{SHADE}"/></g></g>'
    # A mitten.
    o += G(P(blob([(-24, 34), (-30, -8), (-16, -40), (14, -42), (30, -10), (24, 34)]), PINK) + P(tube([(-20, 6, 18), (-42, -14, 18)]), PINK) + R(-28, 26, 56, 18, WHITE, 6), 604, 800, .95, 58)
    # The company, and how it got here.
    for i, (x, y, a) in enumerate(along([(1070, 1010), (980, 962), (880, 940), (800, 930)], 42, 0)):
        o += G(P(blob([(-22, -9), (4, -12), (22, -6), (24, 5), (6, 11), (-22, 8)]), DEEP), x, y + (13 if i % 2 else -13), 1, a)
    o += P(tube([(742, 934, 58), (640, 962, 70), (560, 984, 78), (520, 995, 40)]) + tube([(520, 995, 34), (488, 1004, 40)]), SHADE)
    m = legs(NAVY, 600, 1240) + suit(NAVY, PINK, 660) + arm([(138, 232), (186, 420), (180, 600)], NAVY, TAN)
    m += R(80, 690, 200, 150, DEEP, 10) + R(150, 668, 60, 40, DEEP, 10) + R(166, 684, 28, 14, MINT)
    m += head(TAN, "#0C1830", "parted", -.8, False, -3)
    m += G(R(-14, -14, 168, 220, DEEP, 10) + form(140, 190, False) + R(44, -26, 52, 30, WHITE, 6), -200, 330, 1, -8) + arm([(-138, 232), (-226, 390), (-140, 480)], NAVY, TAN)
    o += G(m, 750, 640, .23)
    o += tag("A", 330, 190) + tag("B", 900, 330) + tag("C", 930, 868)
    o += say("We\u2019ll be\nalong shortly.", 64, 1210, 146, NAVY, 800, -0.045, lead=.96)
    a, lw = lockup()
    o += G(a, 66, 1410, 76 / SIDE)
    o += say("A  The member.   B  The other party.   C  Us.\nForm 9-D, page 2: sketch of the event. Not to scale.", 960, 1444, 23, NAVY, 600, 0, "r", lead=1.4)
    save("poster", 1024, 1536, o)


def draw_deck():
    k = 304 / SIDE
    o = R(0, 0, 304, 1560, MINT)
    o += G(mark(NAVY, WHITE, stretch=800), 0, 1290 - 304, k)
    for y in (470, 985):                # where the bindings go, and nobody will see it
        o += R(32, y - 34, 240, 68, WHITE, 6) + say("This area is covered.", 152, y + 8, 23, NAVY, 700, -.01, "c")
    t, w, h = stack()
    o += G(t, 152 - 105, 1450, 210 / w)
    save("deck", 304, 1560, o)


if __name__ == "__main__":
    for f in list(globals()):
        if f.startswith("draw_"):
            globals()[f]()
