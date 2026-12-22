"""Longabout's poster shop: mountains in flat facets with the sun on one side, deco clouds, firs, water, and small
aircraft modeled in three dimensions and shaded in a few flat inks."""
import math
import random


def pts(p):
    return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in p) + "Z"


def poly(p, fill, extra=""):
    return f'<path d="{pts(p)}" fill="{fill}" {extra}/>'


def rect(x, y, w, h, fill, r=0, extra=""):
    return f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{fill}"' + (f' rx="{r:.1f}"' if r else "") + f" {extra}/>"


def disc(x, y, r, fill, extra=""):
    return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{fill}" {extra}/>'


def g(body, t="", extra=""):
    return f'<g transform="{t}" {extra}>{body}</g>'


def mix(a, b, t):
    A, B = (tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in (a, b))
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(A, B))


def bands(w, h, colors, y0=0.0, x0=0.0):
    """A sky or a sea in flat bands: [(color, height share)]."""
    s, y, o = sum(k for _, k in colors), y0, ""
    for c, k in colors:
        o += rect(x0, y, w, h * k / s + 1, c)
        y += h * k / s
    return o


# Mountains

def jag(a, b, n, amp, r):
    """From a to b in uneven steps: long clean runs, then a ledge."""
    L = math.dist(a, b) or 1
    u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
    out = []
    for i in range(1, n):
        t = (i + r.uniform(-0.4, 0.4)) / n
        d = (1 if i % 2 else -1) * amp * r.choice((0.25, 0.5, 1.0, 1.3))
        out.append((a[0] + u[0] * L * t - u[1] * d, a[1] + u[1] * L * t + u[0] * d))
    return out


def massif(ridge, base, lit, shade, seed, rough=0.018, step=62, drift=0.12, sun=-1, lit2=None, shade2=None, ribs=0.6, wide=0.085, plain=1.0):
    """
    ridge: [left foot, summit, saddle, summit, ..., right foot]. The sun is on the left (-1) or right (1). lit2 and
    shade2 are the second inks: shadow behind the ribs of the bright face, bounced light on the dark one.
    """
    r = random.Random(seed)
    sil, mark = [ridge[0]], [0]
    for a, b in zip(ridge, ridge[1:]):
        L = math.dist(a, b)
        sil += jag(a, b, max(2, int(L / step)), L * rough, r) + [b]
        mark.append(len(sil) - 1)
    o = poly(sil + [(ridge[-1][0], base), (ridge[0][0], base)], lit)
    for k in range(1, len(ridge) - 1, 2):
        s = ridge[k]
        H = base - s[1]
        away = sil[mark[k]:mark[k + 1] + 1] if sun < 0 else sil[mark[k - 1]:mark[k] + 1][::-1]
        near = sil[mark[k - 1]:mark[k] + 1][::-1] if sun < 0 else sil[mark[k]:mark[k + 1] + 1]
        # The spine comes down from the summit in long runs away from the sun and short steps back toward it.
        spine, x, y, n = [s], s[0], s[1], 0
        while y < base:
            t = (y - s[1]) / H
            run, back = H * r.uniform(0.07, 0.13) * (1 + t) * plain, H * r.uniform(0.03, 0.055) * (1 + t) * plain
            x, y = x - sun * H * wide * r.uniform(0.75, 1.2) * (0.55 + t), y + run
            spine.append((x, y))
            x, y = x + sun * H * wide * r.uniform(0.55, 1.25) * (0.5 + t) * (1 - drift), y + back
            spine.append((x, y))
        e = away[-1]  # the valley under a saddle leans away from the sun, over the next peak's bright side
        vale = [(e[0], base)] if k in (1, len(ridge) - 2) and e in (ridge[0], ridge[-1]) else jag(e, (e[0] - sun * (base - e[1]) * 0.22, base), max(2, int((base - e[1]) / step / 1.7)), (base - e[1]) * 0.022, r) + [(e[0] - sun * (base - e[1]) * 0.22, base)]
        o2 = ""
        if lit2:
            for i in range(2, len(spine) - 1, 2):  # each step back is the head of a rib in the light
                v, w = spine[i], spine[i + 1]
                if r.random() < ribs + 0.25:
                    l = H * r.uniform(0.12, 0.24)
                    o2 += poly([v, (v[0] + sun * l * 0.34, v[1] + l * 0.55), (v[0] + sun * l * 0.42, v[1] + l), (v[0] + sun * l * 0.12, v[1] + l * 0.62), ((v[0] + w[0]) / 2, (v[1] + w[1]) / 2)], lit2)
            for i in range(1, len(near) - 1):
                if r.random() < ribs * 0.8:
                    v, w = near[i], near[i + 1]
                    l = H * r.uniform(0.1, 0.24)
                    o2 += poly([v, (v[0] - sun * l * 0.1, v[1] + l * 0.5), (v[0] + sun * l * 0.12, v[1] + l), (v[0] + sun * l * 0.1, v[1] + l * 0.55), ((v[0] * 0.45 + w[0] * 0.55), (v[1] * 0.45 + w[1] * 0.55))], lit2)
        o += o2 + poly(away + vale + [(spine[-1][0], base)] + [q for q in spine[::-1] if q[1] < base][:-1], shade)
        if shade2:
            for i in range(1, len(spine) - 1, 2):
                v, w = spine[i], spine[i + 1]
                if r.random() < ribs + 0.2:
                    l = H * r.uniform(0.12, 0.26)
                    o += poly([v, (v[0] - sun * l * 0.3, v[1] + l * 0.5), (v[0] - sun * l * 0.4, v[1] + l), (v[0] - sun * l * 0.08, v[1] + l * 0.55), w], shade2)
            for i in range(1, len(away) - 1):
                if r.random() < ribs * 0.8:
                    v, w = away[i], away[i + 1]
                    l = H * r.uniform(0.1, 0.22)
                    o += poly([v, (v[0] + sun * l * 0.12, v[1] + l * 0.55), (v[0] - sun * l * 0.06, v[1] + l), (v[0] - sun * l * 0.02, v[1] + l * 0.6), ((v[0] + w[0]) / 2, (v[1] + w[1]) / 2)], shade2)
    return o


def hills(w, y, amp, n, base, fill, seed, x0=0.0):
    """A smooth, low line of snow or land across the picture."""
    r = random.Random(seed)
    p = [(x0 + w * i / n, y + amp * (1 if i % 2 else -1) * r.uniform(0.4, 1)) for i in range(n + 1)]
    d = f"M{p[0][0]:.1f} {p[0][1]:.1f}"
    for a, b in zip(p, p[1:]):
        m = (a[0] + b[0]) / 2
        d += f"C{m:.1f} {a[1]:.1f} {m:.1f} {b[1]:.1f} {b[0]:.1f} {b[1]:.1f}"
    return f'<path d="{d}L{x0 + w:.1f} {base}L{x0:.1f} {base}Z" fill="{fill}"/>'


def cloud(x, y, w, h, fill, rows=((0.0, 0.62), (0.18, 0.82), (0.0, 1.0), (0.3, 0.55))):
    """A deco cloud: round-ended bars, stacked and slipped."""
    k = h / len(rows)
    return "".join(rect(x + w * a, y + i * k, w * b, k + 0.6, fill, k / 2) for i, (a, b) in enumerate(rows))


def ripples(cx, y, w, h, fill, seed, n=9, spread=0.55):
    """Light on water: bars that narrow and thin as they come away from the thing they reflect."""
    r, o, yy = random.Random(seed), "", y
    for i in range(n):
        t = i / n
        k = h / n * (0.42 + 0.35 * t)
        ww = w * (1 - 0.55 * t) * r.uniform(0.72, 1.08)
        o += rect(cx - ww / 2 + w * spread * r.uniform(-0.18, 0.18), yy, ww, k, fill, k / 2)
        yy += h / n
    return o


def fir(x, y, h, lit, dark, tiers=5, k=0.34):
    """A tall poster fir: one side in the light."""
    L, R = [], []
    for i in range(tiers):
        a, b = i / tiers, (i + 1) / tiers
        w = h * k * 0.5 * (0.28 + 0.72 * b)
        L += [(x - w, y - h * (1 - b)), (x - w * 0.5, y - h * (1 - b) - h * 0.012)]
        R += [(x + w, y - h * (1 - b)), (x + w * 0.5, y - h * (1 - b) - h * 0.012)]
    top = (x, y - h)
    return poly([top] + L[:-1] + [(x, y)], lit) + poly([top] + R[:-1] + [(x, y)], dark)


def band(cx, cy, rx, ry, tilt, a0, a1, w0, w1, fill, extra="", n=70):
    """A ribbon round an ellipse, its weight running from w0 to w1. Degrees clockwise from east."""
    c, s = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
    out, inn = [], []
    for i in range(n + 1):
        t = i / n
        a = math.radians(a0 + (a1 - a0) * t)
        w = (w0 + (w1 - w0) * t) / 2
        x, y = rx * math.cos(a), ry * math.sin(a)
        nx, ny = math.cos(a) / rx, math.sin(a) / ry
        m = math.hypot(nx, ny)
        for q, sg in ((out, 1), (inn, -1)):
            X, Y = x + sg * w * nx / m, y + sg * w * ny / m
            q.append((cx + X * c - Y * s, cy + X * s + Y * c))
    return poly(out + inn[::-1], fill, extra)


def on(cx, cy, rx, ry, tilt, a):
    """Place and heading (degrees) of a traveler on that ellipse, going the way the angle grows."""
    c, s, a = math.cos(math.radians(tilt)), math.sin(math.radians(tilt)), math.radians(a)
    x, y, dx, dy = rx * math.cos(a), ry * math.sin(a), -rx * math.sin(a), ry * math.cos(a)
    return cx + x * c - y * s, cy + x * s + y * c, math.degrees(math.atan2(dx * s + dy * c, dx * c - dy * s))


# Solid things. Faces are (points, ink set); an ink set runs from shadow to light.

def loft(secs, inks, n=16, paint=None):
    """Rings along x: (x, y, z, half width, half height, squareness)."""
    R = []
    for x, y, z, a, b, *q in secs:
        e = 2 / (q[0] if q else 2)
        ring = []
        for i in range(n):
            t = 2 * math.pi * (i + 0.5) / n
            c, s = math.cos(t), math.sin(t)
            ring.append((x, y + a * math.copysign(abs(c) ** e, c), z + b * math.copysign(abs(s) ** e, s)))
        R.append(ring)
    F = []
    for i, (A, B) in enumerate(zip(R, R[1:])):
        for j in range(n):
            k = (j + 1) % n
            ink = (paint(i, j) if paint else None) or inks
            F.append(([A[j], B[j], B[k], A[k]], ink))
    F.append((R[0], inks))
    F.append((R[-1][::-1], inks))
    return F


def wing(spars, th, inks, tip=None):
    """(y, leading x, trailing x, z) from tip to tip, as thin strips with a top and a bottom."""
    F = []
    for i, (a, b) in enumerate(zip(spars, spars[1:])):
        ink = tip if tip and i in (0, len(spars) - 2) else inks
        ya, la, ta, za = a
        yb, lb, tb, zb = b
        up = [(la, ya, za + th), (lb, yb, zb + th), (tb, yb, zb + th * 0.3), (ta, ya, za + th * 0.3)]
        F.append((up, ink))
        F.append(([(x, y, z - th) for x, y, z in up][::-1], ink))
    return F


def fin(outline, th, inks):
    """An upright plate in the x, z plane."""
    A = [(x, th, z) for x, z in outline]
    return [(A, inks), ([(x, -th, z) for x, z in outline][::-1], inks)]


def disk3(c, r, ink, axis="x", n=28):
    P = []
    for i in range(n):
        t = 2 * math.pi * i / n
        a, b = r * math.cos(t), r * math.sin(t)
        P.append((c[0], c[1] + a, c[2] + b) if axis == "x" else (c[0] + a, c[1] + b, c[2]))
    return [(P, ink)]


def turn(v, yaw, pitch, roll):
    x, y, z = v
    a = math.radians(roll)
    y, z = y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a)
    a = math.radians(pitch)
    x, z = x * math.cos(a) - z * math.sin(a), x * math.sin(a) + z * math.cos(a)
    a = math.radians(yaw)
    return x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a), z


def solid(F, x, y, k, yaw=0, pitch=0, roll=0, cam=12, light=(-0.5, 0.45, 0.75), dist=14.0, rim=None):
    """
    Draw the faces at x, y. The camera looks along +y (away from us), raised by cam degrees; yaw 0 points the nose
    right and 90 points it away. The light is in the same frame: left, toward us is -y, up is z.
    """
    L = math.sqrt(sum(c * c for c in light))
    light = [c / L for c in light]
    out = []
    ce = math.radians(cam)
    for P, ink in F:
        W = [turn(p, yaw, pitch, roll) for p in P]
        a, b, c = W[0], W[1], W[2]
        if len(W) > 3 and math.dist(a, b) < 1e-6:
            b, c = W[2], W[3]
        u, v = [b[i] - a[i] for i in range(3)], [c[i] - a[i] for i in range(3)]
        nn = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        m = math.sqrt(sum(q * q for q in nn)) or 1
        # Into the camera's frame: X right, Y up, D away.
        C = [(X, Z * math.cos(ce) + Y * math.sin(ce), Y * math.cos(ce) - Z * math.sin(ce)) for X, Y, Z in W]
        q = [(X * dist / (dist + D), -Yy * dist / (dist + D)) for X, Yy, D in C]
        depth = sum(p[2] for p in C) / len(C)
        out.append((depth, q, ink, sum(n / m * l for n, l in zip(nn, light))))
    o = ""
    if rim:
        o += "".join(poly([(x + a * k, y + b * k) for a, b in q], rim[0], f'stroke="{rim[0]}" stroke-width="{rim[1]}" stroke-linejoin="round"') for _, q, ink, s in out if ink != "none" and not (isinstance(ink, str) and len(ink) > 7))
    for _, q, ink, s in sorted(out, key=lambda e: -e[0]):
        if isinstance(ink, str):
            o += poly([(x + a * k, y + b * k) for a, b in q], ink)
            continue
        ar = sum(q[i - 1][0] * q[i][1] - q[i][0] * q[i - 1][1] for i in range(len(q)))
        if ar >= 0:  # y runs down, so faces that look at us turn the other way
            continue
        c = ink[min(len(ink) - 1, max(0, int((s * 0.5 + 0.5) * len(ink))))]
        o += poly([(x + a * k, y + b * k) for a, b in q], c, f'stroke="{c}" stroke-width="0.7" stroke-linejoin="round"')
    return o


def plane(body, belly, glass, trim, prop):
    """The Longabout Four: a small twin with a window for every seat. About 4.4 long, 6.2 across."""
    n = 16
    def paint(i, j):
        t = (j + 0.5) * 360 / n
        if 2 <= i <= 8 and i != 3 and (0 < t < 23 or 158 < t < 180):
            return glass
        if i in (1,) and 40 < t < 140:
            return glass
        return belly if t > 180 else None
    S = [(2.05, 0, -.02, .05, .05), (1.72, 0, .02, .24, .25), (1.3, 0, .1, .34, .4), (.95, 0, .1, .37, .42), (.62, 0, .1, .38, .43), (.55, 0, .1, .38, .43),
         (.12, 0, .1, .38, .43), (.05, 0, .1, .38, .43), (-.4, 0, .1, .37, .42), (-.9, 0, .13, .32, .36), (-1.6, 0, .2, .19, .22), (-2.25, 0, .26, .05, .07)]
    F = loft([(a, b, c, d, e, 2.2) for a, b, c, d, e in S], body, n, paint)
    half = [(3.1, .32, .05, .3), (2.95, .5, -.1, .28), (2.5, .66, -.22, .24), (1.7, .8, -.34, .16), (.9, .9, -.42, .08), (.3, .98, -.5, .0)]
    F += wing(half, .05, body, None) + wing([(-y, a, b, z) for y, a, b, z in half[::-1]], .05, body, None)
    tail = [(1.15, -1.95, -2.2, .34), (1.0, -1.82, -2.28, .34), (.5, -1.72, -2.3, .33), (.06, -1.6, -2.3, .32)]
    F += wing(tail, .03, body) + wing([(-y, a, b, z) for y, a, b, z in tail[::-1]], .03, body)
    F += fin([(-1.45, .36), (-1.85, .95), (-2.05, 1.12), (-2.28, 1.08), (-2.36, .3)], .04, trim)
    for s in (1, -1):
        F += loft([(1.42, 1.25 * s, .1, .06, .06), (1.38, 1.25 * s, .1, .19, .19), (1.0, 1.25 * s, .1, .22, .22), (.3, 1.25 * s, .1, .17, .16), (-.4, 1.25 * s, .1, .03, .04)], trim, 12)
        F += disk3((1.46, 1.25 * s, .1), .62, prop)
    return F


def heli(body, belly, glass, dark, blur):
    """The Longabout Two: a glass bubble, a thin tail, skids."""
    n = 18
    def paint(i, j):
        t = (j + 0.5) * 360 / n
        if i <= 3 and not 215 < t < 325:
            return glass
        return belly if 180 < t else None
    F = loft([(1.35, 0, -.12, .08, .08), (1.22, 0, -.08, .32, .32), (.95, 0, 0, .52, .54), (.55, 0, .06, .62, .66), (.1, 0, .06, .62, .66), (-.4, 0, .1, .52, .56),
              (-.85, 0, .2, .3, .34), (-1.05, 0, .26, .16, .17), (-2.2, 0, .36, .1, .1), (-3.1, 0, .46, .06, .06)], body, n, paint)
    F += loft([(.35, 0, .78, .1, .08), (.2, 0, .8, .26, .14), (-.5, 0, .74, .26, .16), (-.8, 0, .6, .1, .08)], dark, 10)
    F += loft([(.12, 0, .95, .06, .22), (-.02, 0, .95, .06, .22)], dark, 8)
    F += fin([(-2.75, .5), (-3.05, 1.05), (-3.35, 1.05), (-3.2, .46), (-3.3, .05), (-3.05, .08)], .03, body)
    F += disk3((-3.15, -.12, .5), .42, blur, "y") if False else []
    for s in (1, -1):
        F += loft([(1.25, .72 * s, -.98, .035, .03), (1.1, .72 * s, -1.05, .05, .045), (-1.1, .72 * s, -1.05, .05, .045)], dark, 6)
        for x in (.6, -.5):
            a, b = (x, .4 * s, -.5), (x, .72 * s, -1.03)
            F.append(([(a[0] - .05, *a[1:]), (a[0] + .05, *a[1:]), (b[0] + .05, *b[1:]), (b[0] - .05, *b[1:])], dark[1]))
    return F


def rotor(blur, blade, r=3.0, at=(.05, 0, 1.2), a=24):
    """Kept apart so it can go on last: the disc in thin ink and two blades."""
    F = disk3(at, r, blur, "z", 48)
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    w = .07
    F.append(([(at[0] + r * c * q - s * w * e, at[1] + r * s * q + c * w * e, at[2] + .01) for q, e in ((1, 1), (1, -1), (-1, -1), (-1, 1))], blade))
    return F


def ribbon(run, fill):
    """A line whose weight changes as it goes: [(x, y, weight)]."""
    L, R = [], []
    for i, (x, y, w) in enumerate(run):
        a, b = run[max(0, i - 1)], run[min(len(run) - 1, i + 1)]
        m = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
        nx, ny = -(b[1] - a[1]) / m * w / 2, (b[0] - a[0]) / m * w / 2
        L.append((x + nx, y + ny))
        R.append((x - nx, y - ny))
    return poly(L + R[::-1], fill)


def helix(p, a0, a1, front, fill, edge=None, n=260):
    """
    A trail wound round something. p(t) gives (cx, cy, rx, ry, tilt, weight) for t from 0 to 1. Draws only the turns
    in front of it, or only those behind.
    """
    run, o = [], ""
    def flush():
        nonlocal run, o
        if len(run) > 2:
            if edge:
                o += ribbon([(x, y, w + edge[1]) for x, y, w in run], edge[0])
            o += ribbon(run, fill)
        run = []
    for i in range(n + 1):
        t = i / n
        a = a0 + (a1 - a0) * t
        cx, cy, rx, ry, tilt, w = p(t)
        x, y, _ = on(cx, cy, rx, ry, tilt, a)
        if (math.sin(math.radians(a)) >= -0.05 if front else math.sin(math.radians(a)) <= 0.05):
            run.append((x, y, w))
        else:
            flush()
    flush()
    return o
