"""
Real inflation, as flat vector shapes.

An outline and its seams go onto a grid. A soap-film equation (screened Poisson, held down at the outline and along
the seams) blows the cloth up, puckers gather it at the stitches, a soft light from the upper left shades it, and the
shade is cut into contour bands, each one a plain filled path. No filters, no meshes, no rasters in the file.
"""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

_n = [0]


def uid(p="u"):
    _n[0] += 1
    return f"{p}{_n[0]}"


# ---------------------------------------------------------------- geometry

def smooth(pts, closed=True, n=10):
    """Catmull-Rom through the points."""
    p, out, N = [tuple(map(float, q)) for q in pts], [], len(pts)
    for i in range(N if closed else N - 1):
        g = (lambda k: p[k % N]) if closed else (lambda k: p[min(max(k, 0), N - 1)])
        a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        for k in range(n):
            t = k / n
            out.append(tuple(.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3) for j in (0, 1)))
    if not closed:
        out.append(p[-1])
    return out


def ellipse(cx, cy, rx, ry, rot=0, n=48, p=2.0):
    """p > 2 squares it off."""
    c, s, o = math.cos(math.radians(rot)), math.sin(math.radians(rot)), []
    for i in range(n):
        a = 2 * math.pi * i / n
        x, y = math.cos(a), math.sin(a)
        x, y = rx * math.copysign(abs(x) ** (2 / p), x), ry * math.copysign(abs(y) ** (2 / p), y)
        o.append((cx + x * c - y * s, cy + x * s + y * c))
    return o


def arc(cx, cy, rx, ry, a0, a1, n=16):
    return [(cx + rx * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + ry * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def turn(pts, deg, cx=0, cy=0, dx=0, dy=0, k=1.0):
    c, s = math.cos(math.radians(deg)) * k, math.sin(math.radians(deg)) * k
    return [(cx + dx + (x - cx) * c - (y - cy) * s, cy + dy + (x - cx) * s + (y - cy) * c) for x, y in pts]


def contours(w):
    """The polygons of a kit Word."""
    from type import bend
    out = []
    for c, p in bend(w, lambda x, y: (x, y), 5).segs:
        if c == "M":
            out.append([p[0]])
        elif c == "L":
            out[-1].append(p[0])
    return [o for o in out if len(o) > 2]


def rdp(p, e):
    """Fewer points, within e."""
    if len(p) < 4:
        return p
    P, keep, st = np.asarray(p), np.zeros(len(p), bool), [(0, len(p) // 2), (len(p) // 2, len(p) - 1)]
    keep[[0, len(p) // 2, -1]] = True
    while st:
        a, b = st.pop()
        if b - a < 2:
            continue
        d, q = P[b] - P[a], P[a + 1:b] - P[a]
        L = math.hypot(*d)
        h = np.abs(d[0] * q[:, 1] - d[1] * q[:, 0]) / L if L > 1e-9 else np.hypot(q[:, 0], q[:, 1])
        i = int(h.argmax())
        if h[i] > e:
            keep[a + 1 + i] = True
            st += [(a, a + 1 + i), (a + 1 + i, b)]
    return P[keep].tolist()


def path(polys, e=0.3):
    """Closed polygons as one short path; whole units once e says nobody will notice."""
    o, k = [], 1 if e >= .7 else 10
    n = lambda v: f"{v / k:g}"
    for p in polys:
        q = rdp(list(p) + [p[0]], e)[:-1]
        if len(q) < 3:
            continue
        x, y = round(q[0][0] * k), round(q[0][1] * k)
        o.append(f"M{n(x)} {n(y)}l")
        r = []
        for a, b in q[1:]:
            u, v = round(a * k), round(b * k)
            if (u, v) != (x, y):
                r.append(n(u - x) + ("" if v < y else " ") + n(v - y))
            x, y = u, v
        o.append(" ".join(r).replace(" -", "-") + "z")
    return "".join(o)


# ---------------------------------------------------------------- grids

def march(a, lev):
    """Contours of a at lev, high side on one hand, as closed polygons in grid units."""
    a = np.pad(np.asarray(a, float), 1, constant_values=min(a.min(), lev) - 1e-3) - lev
    H, W = a.shape
    b = a > 0
    if not b.any():
        return []
    k = b[:-1, :-1] * 1 + b[:-1, 1:] * 2 + b[1:, 1:] * 4 + b[1:, :-1] * 8
    ii, jj = np.nonzero((k > 0) & (k < 15))
    # edges: 0 top, 1 right, 2 bottom, 3 left
    T = {1: [(3, 0)], 2: [(0, 1)], 3: [(3, 1)], 4: [(1, 2)], 5: [(3, 0), (1, 2)], 6: [(0, 2)], 7: [(3, 2)], 8: [(2, 3)], 9: [(2, 0)], 10: [(0, 1), (2, 3)], 11: [(2, 1)], 12: [(1, 3)], 13: [(1, 0)], 14: [(0, 3)]}
    eid = lambda i, j, s: (2 * (i * W + j), 2 * (i * W + j + 1) + 1, 2 * ((i + 1) * W + j), 2 * (i * W + j) + 1)[s]
    nx = {}
    for i, j, c in zip(ii.tolist(), jj.tolist(), k[ii, jj].tolist()):
        for s, t in T[c]:
            nx[eid(i, j, s)] = eid(i, j, t)

    def pt(e):
        i, j = divmod(e >> 1, W)
        u = a[i, j]
        if e & 1:
            return j - 1.0, i - 1 + u / (u - a[i + 1, j])
        return j - 1 + u / (u - a[i, j + 1]), i - 1.0
    out = []
    while nx:
        s, t = nx.popitem()
        p = [pt(s)]
        while t != s:
            p.append(pt(t))
            t = nx.pop(t)
        if len(p) > 5:
            out.append(p)
    return out


def dist(X, Y, line, along=False):
    """Distance to a polyline (and how far along it the nearest place is)."""
    best, s, L = np.full(X.shape, 1e18), np.zeros(X.shape), 0.0
    for (x0, y0), (x1, y1) in zip(line, line[1:]):
        dx, dy = x1 - x0, y1 - y0
        l2 = dx * dx + dy * dy
        if l2 < 1e-12:
            continue
        t = np.clip(((X - x0) * dx + (Y - y0) * dy) / l2, 0, 1)
        d = (X - x0 - t * dx) ** 2 + (Y - y0 - t * dy) ** 2
        m = d < best
        best = np.where(m, d, best)
        if along:
            s = np.where(m, L + t * math.sqrt(l2), s)
        L += math.sqrt(l2)
    d = np.sqrt(best)
    return (d, s) if along else d


def solve(free, lam, hold=None, it=130):
    """del^2 h - h / lam^2 = -1 on the free cells, coarse to fine."""
    H, W = free.shape
    if min(H, W) > 24:
        h2, w2 = (H + 1) // 2, (W + 1) // 2
        P = np.pad(free, ((0, h2 * 2 - H), (0, w2 * 2 - W)))
        c = solve(P.reshape(h2, 2, w2, 2).mean((1, 3)) > .5, lam / 2, None, it)
        h = np.repeat(np.repeat(c, 2, 0), 2, 1)[:H, :W] * 4 * free
    else:
        h = free * 1.0
    h = np.pad(h, 1)
    I, J = np.indices(free.shape)
    red = [((I + J) % 2 == q) & free for q in (0, 1)]
    w, k = 1.7, 1 / (4 + 1 / lam ** 2)
    for _ in range(it):
        for r in red:
            g = (h[:-2, 1:-1] + h[2:, 1:-1] + h[1:-1, :-2] + h[1:-1, 2:] + 1) * k
            c = h[1:-1, 1:-1]
            c += np.where(r, w * (g - c), 0)
    return np.maximum(h[1:-1, 1:-1], 0)


def blur(a, r):
    """Gaussian, in numpy."""
    if r < .3:
        return a
    n = int(math.ceil(r * 3))
    k = np.exp(-np.arange(-n, n + 1) ** 2 / (2 * r * r))
    k /= k.sum()
    for ax in (0, 1):
        p = np.pad(a, [(n, n) if ax == q else (0, 0) for q in (0, 1)], mode="edge")
        a = sum(k[i] * (p[i:i + a.shape[0]] if ax == 0 else p[:, i:i + a.shape[1]]) for i in range(2 * n + 1))
    return a


def mix(a, b, t):
    A, B = [int(a[i:i + 2], 16) for i in (1, 3, 5)], [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(p + (q - p) * t):02x}" for p, q in zip(A, B))


def ramp(cols, t):
    t = min(max(t, 0), 1) * (len(cols) - 1)
    i = min(int(t), len(cols) - 2)
    return mix(cols[i], cols[i + 1], t - i)


# ---------------------------------------------------------------- the puff

def puff(shape, col, seams=(), strokes=None, px=1.0, lam=60, pinch=5, pw=7, fat=1.0, gather=.35, gl=15, deep=.8, bands=15, tol=.3,
         sheen=.5, sheen_col="#ffffff", bounce=None, light=(-.45, -.75, .55), lo=0.0, hi=1.0, seed=1, thread=None, round_=0):
    """
    shape    polygons (holes by even-odd), or strokes=[(points, radius)] for a fat line
    seams    polylines the cloth is stitched down along
    lam      how far a slope runs in before the top goes flat; pinch, how far the outline is pulled in at a seam
    Returns an object with .svg (the shaded cloth) and .edge (its outline path) and .polys.
    """
    pts = [p for s in shape for p in s] if strokes is None else [(x + a * r, y + b * r) for l, r in strokes for x, y in l for a, b in ((1, 1), (-1, -1))]
    m = 4 / px + 2
    x0, y0 = min(p[0] for p in pts) - m, min(p[1] for p in pts) - m
    W, H = int((max(p[0] for p in pts) + m - x0) * px) + 1, int((max(p[1] for p in pts) + m - y0) * px) + 1
    J, I = np.meshgrid(np.arange(W), np.arange(H))
    X, Y = x0 + J / px, y0 + I / px
    if strokes is None:
        inside = np.zeros((H, W), bool)
        for s in shape:
            for (ax, ay), (bx, by) in zip(s, list(s[1:]) + [s[0]]):
                if ay != by:
                    inside ^= ((ay > Y) != (by > Y)) & (X < (bx - ax) * (Y - ay) / (by - ay) + ax)
        d = np.full((H, W), 1e9)
        for s in shape:
            d = np.minimum(d, dist(X, Y, list(s) + [s[0]]))
        sd = np.where(inside, -d, d)
    else:
        sd = np.full((H, W), 1e9)
        for l, r in strokes:
            q = dist(X, Y, l) - r
            if round_:
                h = np.clip(.5 + .5 * (sd - q) / round_, 0, 1)
                sd = np.where(sd > 1e8, q, sd * (1 - h) + q * h - round_ * h * (1 - h))
            else:
                sd = np.minimum(sd, q)
    rng = np.random.default_rng(seed)
    near, wob = np.full((H, W), 1e9), np.zeros((H, W))
    for s in seams:
        ds, al = dist(X, Y, s, True)
        ph = rng.uniform(0, 6.28, 3)
        w = np.cos(al * 2 * math.pi / gl + ph[0] + 1.3 * np.sin(al * 2 * math.pi / (gl * 3.7) + ph[1])) * (.7 + .3 * np.sin(al * 2 * math.pi / (gl * 2.3) + ph[2]))
        wob = np.where(ds < near, w, wob)
        near = np.minimum(near, ds)
    sd = sd + pinch * np.exp(-(near / pw) ** 2)
    inside = sd < 0
    # The same shape twice: as one bag, and stitched. Deep says how hard the thread pulls.
    # (sqrt of the film gives the steep edge a blown-up thing has)
    f = np.sqrt(solve(inside & (near > .75 / px), lam * px)) / px if seams else None
    g = np.sqrt(solve(inside, lam * px)) / px
    z = g if f is None else deep * f + (1 - deep) * g
    if seams and gather:
        z = z * (1 + gather * wob * np.exp(-near / (gl * .85)) * (1 - np.exp(-near / 3)))
    z = blur(z, .8) * 1.42 * fat
    gy, gx = np.gradient(z * px)
    n = np.sqrt(gx ** 2 + gy ** 2 + 1)
    L = np.array(light) / np.linalg.norm(light)
    lam_ = (-gx * L[0] - gy * L[1] + L[2]) / n
    top = np.percentile(z[inside], 97) + 1e-9
    ao = np.clip(z / top, 0, 1)
    v = .5 + .5 * lam_
    v = v ** 1.25 * (.74 + .26 * ao ** .6)
    h = L + np.array([0, 0, 1])
    h /= np.linalg.norm(h)
    sp = np.clip((-gx * h[0] - gy * h[1] + h[2]) / n, 0, 1) ** 26
    B = np.array([.5, .75, .28]) / np.linalg.norm([.5, .75, .28])
    bo = np.clip((-gx * B[0] - gy * B[1] + B[2]) / n, 0, 1) ** 5

    def spill(a):
        """Carry the edge values a little way out, so bands run clean under the clip."""
        a, k = np.where(inside, a, 0), inside.astype(float)
        for _ in range(4):
            s, c = np.zeros_like(a), np.zeros_like(a)
            for sh, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
                s += np.roll(a * (k > 0), sh, ax)
                c += np.roll((k > 0) * 1.0, sh, ax)
            new = (k == 0) & (c > 0)
            a, k = np.where(new, s / np.maximum(c, 1), a), np.where(new, 1, k)
        return a
    v, sp, bo = (blur(spill(q), .9) for q in (v, sp, bo))
    a, b = np.percentile(v[inside], 1.5), np.percentile(v[inside], 99.3)
    v = lo + (hi - lo) * (v - a) / (b - a)
    put = lambda ps: [[(x0 + x / px, y0 + y / px) for x, y in p] for p in ps]
    ob = lambda: None
    r = type("Puff", (), {})()
    r.polys = put(march(-sd, 0))
    r.edge = path(r.polys, min(tol * .7, .5))
    c = uid("c")
    o = [f'<clipPath id="{c}"><path d="{r.edge}" clip-rule="evenodd"/></clipPath><path d="{r.edge}" fill="{ramp(col, lo)}" fill-rule="evenodd"/><g clip-path="url(#{c})" fill-rule="evenodd">']
    for i in range(1, bands):
        t = lo + (hi - lo) * i / bands
        q = path(put(march(v, t)), tol)
        if q:
            o.append(f'<path fill="{ramp(col, lo + (hi - lo) * (i + .5) / bands)}" d="{q}"/>')
    if bounce:
        for t in (.3, .5, .7):
            q = path(put(march(bo, t)), tol)
            if q:
                o.append(f'<path fill="{bounce}" fill-opacity=".22" d="{q}"/>')
    if sheen:
        for t in (.42, .6, .76, .9):
            q = path(put(march(sp, t)), tol)
            if q:
                o.append(f'<path fill="{sheen_col}" fill-opacity="{sheen * .42:.2f}" d="{q}"/>')
    if thread:
        for s in seams:
            o.append(f'<path d="M{" ".join(f"{x:.1f} {y:.1f}" for x, y in s)}" fill="none" stroke="{thread}" stroke-width="{2.2 / max(px, .6):.1f}" stroke-dasharray="{gl * .45:.1f} {gl * .35:.1f}" stroke-linecap="round" stroke-opacity=".75"/>')
    r.svg = "".join(o) + "</g>"
    r.box = (x0, y0, x0 + W / px, y0 + H / px)
    return r


def shadow(polys, col="#3b2a5c", dx=10, dy=18, soft=14, a=.4, steps=7, px=.5, grow=0, clip=None):
    """A soft shadow: the outline blurred on a grid and laid down as a stack of thin flat shapes."""
    pts = [p for s in polys for p in s]
    m = soft * 3 + abs(grow) + 4
    x0, y0 = min(p[0] for p in pts) - m, min(p[1] for p in pts) - m
    W, H = int((max(p[0] for p in pts) + m - x0) * px) + 1, int((max(p[1] for p in pts) + m - y0) * px) + 1
    im = Image.new("L", (W, H))
    D = ImageDraw.Draw(im)
    for s in polys:
        D.polygon([((x - x0) * px, (y - y0) * px) for x, y in s], fill=255)
    if grow:
        im = im.filter(ImageFilter.MaxFilter(2 * max(1, round(grow * px)) + 1))
    g = blur(np.array(im) / 255.0, soft * px)
    o, each = [], 1 - (1 - a) ** (1 / steps)
    for i in range(steps):
        q = path([[(x0 + dx + x / px, y0 + dy + y / px) for x, y in p] for p in march(g, (i + .6) / (steps + .4))], .7)
        if q:
            o.append(f'<path d="{q}"/>')
    return f'<g fill="{col}" fill-opacity="{each:.3f}"{f" clip-path={chr(34)}url(#{clip}){chr(34)}" if clip else ""}>{"".join(o)}</g>'


def cushion(polys, g=8, drop=(0, 6), px=.7, tol=.4):
    """One smooth outline g outside all of these, dragged along drop."""
    pts = [p for s in polys for p in s]
    m = g + max(map(abs, drop)) + 5
    x0, y0 = min(p[0] for p in pts) - m, min(p[1] for p in pts) - m
    W, H = int((max(p[0] for p in pts) + m - x0) * px) + 1, int((max(p[1] for p in pts) + m - y0) * px) + 1
    J, I = np.meshgrid(np.arange(W), np.arange(H))
    X, Y, sd = x0 + J / px, y0 + I / px, np.full((H, W), 1e9)
    for s in polys:
        q = rdp(list(s) + [s[0]], .8)
        im = Image.new("1", (W, H))
        ImageDraw.Draw(im).polygon([((x - x0) * px, (y - y0) * px) for x, y in q], fill=1)
        bx = [int(max(0, (f(p[k] for p in q) - o - c) * px + e)) for k, o in ((0, x0), (1, y0)) for f, c, e in ((min, m, 0), (max, -m, 1))]
        w = (slice(bx[2], bx[3] + 1), slice(bx[0], bx[1] + 1))
        d = dist(X[w], Y[w], q)
        sd[w] = np.minimum(sd[w], np.where(np.array(im)[w], -d, d))
    n = 4
    out = sd
    for i in range(1, n + 1):
        sh = (round(drop[1] * px * i / n), round(drop[0] * px * i / n))
        out = np.minimum(out, np.roll(sd, sh, (0, 1)))
    r = [[(x0 + x / px, y0 + y / px) for x, y in p] for p in march(g - blur(out, 1), 0)]
    # A pinhole in a counter is dirt: close it.
    return [p for p in r if abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1]))) / 2 > 4 * g * g]
