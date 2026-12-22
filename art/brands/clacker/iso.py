"""
A drafting table: solids in millimeters, seen in true isometric, traced to flat vector shapes.

Shapes are signed distance fields in (u, v), given thickness and bent through a map(u, v, w) -> (x, y, z), w in -1..1.
x runs down-right, y down-left, z up. Each part gets its own depth buffer, so overlaps are right; then its three
tones and its ink line are traced as smooth outlines.
"""
import hashlib
import math
import os

import numpy as np
from PIL import Image, ImageFilter

C30, S30 = math.cos(math.pi / 6), 0.5
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "..", "..", "..", ".scratch", "brands", "clacker-cache")
CODE = hashlib.sha1(open(os.path.abspath(__file__), "rb").read()).hexdigest()
RES = 2.5  # trace pixels per drawing unit


# ---- distance fields: negative inside -------------------------------------------------------------------------------
def box(u, v, cu, cv, w, h, r=0.0):
    qx, qy = np.abs(u - cu) - w / 2 + r, np.abs(v - cv) - h / 2 + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def disc(u, v, cu, cv, r):
    return np.hypot(u - cu, v - cv) - r


def poly(u, v, pts, r=0.0):
    """A polygon with its corners rounded by r (drawn r smaller, then grown)."""
    pts = np.asarray(pts, float)
    if r:
        pts = inset(pts, r)
    d, s = np.full(np.shape(u), 1e18), np.ones(np.shape(u))
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[i - 1]
        ex, ey = b - a
        wx, wy = u - a[0], v - a[1]
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.minimum(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
        c1, c2, c3 = v >= a[1], v < b[1], ex * wy > ey * wx
        s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
    return s * np.sqrt(d) - r


def inset(pts, r):
    n, out = len(pts), []
    area = sum(pts[i - 1][0] * pts[i][1] - pts[i][0] * pts[i - 1][1] for i in range(n))
    sg = 1 if area > 0 else -1
    for i in range(n):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
        e1, e2 = (b - a) / np.linalg.norm(b - a), (c - b) / np.linalg.norm(c - b)
        n1, n2 = np.array([-e1[1], e1[0]]) * sg, np.array([-e2[1], e2[0]]) * sg
        m = n1 + n2
        k = max(0.35, 1 + float(n1 @ n2))
        out.append(b + m * r / k)
    return np.array(out)


def cut(a, *b):
    for x in b:
        a = np.maximum(a, -x)
    return a


def join(*a):
    return np.minimum.reduce(a)


# ---- solids ---------------------------------------------------------------------------------------------------------
class Solid:
    def __init__(self, tris=None, mat=None):
        self.t = tris if tris is not None else np.zeros((0, 3, 3))
        self.m = mat if mat is not None else np.zeros(0, int)

    def __add__(self, o):
        return Solid(np.concatenate([self.t, o.t]), np.concatenate([self.m, o.m]))

    def move(self, x=0, y=0, z=0):
        return Solid(self.t + np.array([x, y, z]), self.m)

    def scale(self, k):
        return Solid(self.t * np.array(k), self.m)

    def turn(self, axis, deg, about=(0, 0, 0)):
        c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        R = {"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis]
        a = np.array(about)
        return Solid((self.t - a) @ np.array(R).T + a, self.m)


def panel(sdf, ur, vr, nu, nv, fn, mat=0):
    """Cut the field's zero line through a grid, then raise two skins and the wall between them."""
    us, vs = np.linspace(*ur, nu + 1), np.linspace(*vr, nv + 1)
    U, V = np.meshgrid(us, vs, indexing="ij")
    F = sdf(U, V)
    F = np.where(np.abs(F) < 1e-6, 1e-6, F)
    T, W = [], []
    full = (F[:-1, :-1] < 0) & (F[1:, :-1] < 0) & (F[1:, 1:] < 0) & (F[:-1, 1:] < 0)
    none = (F[:-1, :-1] > 0) & (F[1:, :-1] > 0) & (F[1:, 1:] > 0) & (F[:-1, 1:] > 0)
    for i, j in np.argwhere(full):
        a, b, c, d = (us[i], vs[j]), (us[i + 1], vs[j]), (us[i + 1], vs[j + 1]), (us[i], vs[j + 1])
        T += [(a, b, c), (a, c, d)]
    for i, j in np.argwhere(full):
        for di, dj, p, q in ((-1, 0, (0, 0), (0, 1)), (1, 0, (1, 0), (1, 1)), (0, -1, (0, 0), (1, 0)), (0, 1, (0, 1), (1, 1))):
            if not (0 <= i + di < nu and 0 <= j + dj < nv):
                W.append(((us[i + p[0]], vs[j + p[1]]), (us[i + q[0]], vs[j + q[1]])))
    for i, j in np.argwhere(~full & ~none):
        cs = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
        ring, xs = [], []
        for k in range(4):
            a, b = cs[k], cs[(k + 1) % 4]
            fa, fb = F[a], F[b]
            pa, pb = (us[a[0]], vs[a[1]]), (us[b[0]], vs[b[1]])
            if fa < 0:
                ring.append(pa)
            if (fa < 0) != (fb < 0):
                t = fa / (fa - fb)
                x = (pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t)
                ring.append(x)
                xs.append(x)
        for k in range(1, len(ring) - 1):
            T.append((ring[0], ring[k], ring[k + 1]))
        for k in range(0, len(xs) - 1, 2):
            W.append((xs[k], xs[k + 1]))
    T, W = np.array(T), np.array(W)
    P = lambda q, w: np.stack(np.broadcast_arrays(*fn(q[..., 0], q[..., 1], np.full(q.shape[:-1], float(w)))), -1)
    out = [P(T, 1), P(T, -1)]
    if len(W):
        a1, b1, a0, b0 = P(W[:, 0], 1), P(W[:, 1], 1), P(W[:, 0], -1), P(W[:, 1], -1)
        out += [np.stack([a1, b1, b0], 1), np.stack([a1, b0, a0], 1)]
    t = np.concatenate(out)
    return Solid(t, np.full(len(t), mat))


def loft(rings, mat=0, caps=True):
    """Skin over a list of rings, each an (n, 3) array."""
    R, T = np.array(rings, float), []
    n = R.shape[1]
    for a, b in zip(R[:-1], R[1:]):
        for i in range(n):
            j = (i + 1) % n
            T += [(a[i], a[j], b[j]), (a[i], b[j], b[i])]
    if caps:
        for r in (R[0], R[-1]):
            c = r.mean(0)
            T += [(c, r[i], r[(i + 1) % n]) for i in range(n)]
    return Solid(np.array(T), np.full(len(T), mat))


def lathe(prof, mat=0, n=40):
    """(radius, z) pairs turned about z."""
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    return loft([np.stack([r * np.cos(a), r * np.sin(a), np.full(n, z)], -1) for r, z in prof], mat)


def tube(pts, radii, mat=0, n=28, caps=True):
    """A round limb through points; a radius may be (across, along) for an oval."""
    P = np.array(pts, float)
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    rings, ref = [], None
    for i, p in enumerate(P):
        d = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        s = ref if ref is not None else np.cross(d, [0, 0, 1.0] if abs(d[2]) < 0.9 else [1.0, 0, 0])
        s = s - d * (s @ d)
        s /= np.linalg.norm(s)
        ref, t = s, np.cross(d, s)
        r = radii[i] if hasattr(radii[i], "__len__") else (radii[i],) * 2
        rings.append(p + np.outer(np.cos(a) * r[0], s) + np.outer(np.sin(a) * r[1], t))
    return loft(rings, mat, caps)


def block(x0, y0, z0, x1, y1, z1, mat=0):
    c = lambda i: np.array([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])[i]
    return loft([[(*c(i), z) for i in range(4)] for z in (z0, z1)], mat)


# ---- seeing ---------------------------------------------------------------------------------------------------------
def iso(x, y, z, k=1.0):
    return (x - y) * C30 * k, ((x + y) * S30 - z) * k


LIGHT = np.array([0.30, 0.62, 0.80]) / np.linalg.norm([0.30, 0.62, 0.80])
SX, SY, SZ = np.array([C30, -C30, 0]), np.array([S30, S30, -1.0]), np.array([1, 1, 1.0]) * 0.8165


def contours(G, lvl, x0, y0, step, eps, small):
    """Smooth closed outlines of G > lvl, as an SVG path."""
    G = np.pad(G.astype(np.float32), 1)
    H = G > lvl
    ny, nx = H.shape
    code = H[:-1, :-1] * 1 + H[:-1, 1:] * 2 + H[1:, 1:] * 4 + H[1:, :-1] * 8
    # Edge ids: horizontal (row, col) = 2 * (row * nx + col); vertical the same + 1.
    TOP, RIGHT, BOTTOM, LEFT = lambda r, c: 2 * (r * nx + c), lambda r, c: 2 * (r * nx + c + 1) + 1, lambda r, c: 2 * ((r + 1) * nx + c), lambda r, c: 2 * (r * nx + c) + 1
    turns = {1: [(LEFT, TOP)], 2: [(TOP, RIGHT)], 3: [(LEFT, RIGHT)], 4: [(RIGHT, BOTTOM)], 5: [(LEFT, TOP), (RIGHT, BOTTOM)], 6: [(TOP, BOTTOM)], 7: [(LEFT, BOTTOM)], 8: [(BOTTOM, LEFT)],
             9: [(BOTTOM, TOP)], 10: [(TOP, RIGHT), (BOTTOM, LEFT)], 11: [(BOTTOM, RIGHT)], 12: [(RIGHT, LEFT)], 13: [(RIGHT, TOP)], 14: [(TOP, LEFT)]}
    nxt = {}
    for c, prs in turns.items():
        r, q = np.nonzero(code == c)
        for a, b in prs:
            nxt.update(zip(a(r, q).tolist(), b(r, q).tolist()))
    g, out = G, []
    while nxt:
        s, e = nxt.popitem()
        ring = [s]
        while e != s:
            ring.append(e)
            e = nxt.pop(e, s)
        ids = np.array(ring)
        r, q = (ids // 2) // nx, (ids // 2) % nx
        ver = ids % 2 == 1
        r2, q2 = np.where(ver, r + 1, r), np.where(ver, q, q + 1)
        a, b = g[r, q], g[r2, q2]
        t = (lvl - a) / np.where(a == b, 1, b - a)
        p = np.stack([q + (q2 - q) * t, r + (r2 - r) * t], -1)
        ar = abs(np.sum(p[:, 0] * np.roll(p[:, 1], 1) - p[:, 1] * np.roll(p[:, 0], 1))) / 2 * step * step
        if ar < small or len(p) < 6:
            continue
        p = simplify(p * step, eps)
        p += np.array([x0 - step, y0 - step])
        out.append("M" + " ".join(f"{x:.1f} {y:.1f}" for x, y in p) + "Z")
    return "".join(out)


def simplify(p, eps):
    far = int(np.argmax(np.hypot(*(p - p[0]).T)))
    p = np.concatenate([p, p[:1]])
    keep = np.zeros(len(p), bool)
    keep[[0, far, len(p) - 1]] = True
    st = [(0, far), (far, len(p) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2:
            continue
        d, q = p[b] - p[a], p[a + 1 : b] - p[a]
        L = np.hypot(*d)
        h = np.abs(d[0] * q[:, 1] - d[1] * q[:, 0]) / L if L > 1e-9 else np.hypot(*q.T)
        i = int(np.argmax(h))
        if h[i] > eps:
            keep[a + 1 + i] = True
            st += [(a, a + 1 + i), (a + 1 + i, b)]
    return p[:-1][keep[:-1]]


def grow(M, r):
    """Grow a mask by a disc of r pixels."""
    if r < 0.5:
        return M
    R, out = int(r), M.copy()
    for dy in range(-R, R + 1):
        w = int(math.sqrt(max(r * r - dy * dy, 0)))
        S = np.zeros_like(M)
        a, b = max(0, dy), min(M.shape[0], M.shape[0] + dy)
        S[a:b] = M[a - dy : b - dy]
        c = np.cumsum(np.pad(S, ((0, 0), (w + 1, w))).astype(np.int32), 1)
        out |= (c[:, 2 * w + 1 :] - c[:, : -(2 * w + 1)]) > 0
    return out


def blur(M, s):
    return np.asarray(Image.fromarray((M * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(s)))


def draw(solid, *a, **kw):
    """Cached: the same solid drawn the same way is read back from .scratch."""
    key = hashlib.sha1(solid.t.tobytes() + solid.m.tobytes() + repr((a, sorted(kw.items()), CODE)).encode()).hexdigest()[:20]
    f = os.path.join(CACHE, key)
    if not os.path.exists(f):
        os.makedirs(CACHE, exist_ok=True)
        with open(f, "w") as o:
            o.write(_draw(solid, *a, **kw))
    return open(f).read()


def corner_light(t, light, smooth=38):
    """Light at each triangle corner: normals averaged over neighbors that turn less than `smooth` degrees."""
    N = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    A = np.linalg.norm(N, axis=1)
    U = N / np.maximum(A, 1e-12)[:, None]
    _, g = np.unique(np.round(t.reshape(-1, 3), 2), axis=0, return_inverse=True)
    g = g.ravel()
    order = np.argsort(g, kind="stable")
    cuts = np.flatnonzero(np.diff(g[order])) + 1
    out, cc = np.zeros((len(g), 3)), math.cos(math.radians(smooth))
    for grp in np.split(order, cuts):
        f = grp // 3
        near = U[f] @ U[f].T
        out[grp] = ((np.abs(near) > cc) * np.sign(near)) @ N[f]
    L = np.linalg.norm(out, axis=1)
    out = np.where(L[:, None] > 1e-9, out / np.maximum(L, 1e-12)[:, None], np.repeat(U, 3, 0))
    flip = np.where(np.repeat(U @ SZ, 3) < 0, -1, 1)
    return ((out * flip[:, None]) @ light).reshape(-1, 3)


def _draw(solid, at=(0, 0), k=1.0, mats=(("#fff", "#ccc", "#888"),), ink="#111", line=2.2, edge=4.0, crease=28, jump=2.5, tones=(0.74, 0.42), light=LIGHT, res=RES, eps=0.16, rimink=None):
    """The part as an SVG group. `at` is where the world's zero lands; mats are (light, mid, dark)."""
    t = solid.t
    X, Y, D = t @ SX * k + at[0], t @ SY * k + at[1], t @ SZ * k
    pad = edge + 3
    x0, y0 = X.min() - pad, Y.min() - pad
    W, H = int((X.max() - x0 + pad) * res) + 2, int((Y.max() - y0 + pad) * res) + 2
    PX, PY = (X - x0) * res - 0.5, (Y - y0) * res - 0.5
    N = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    L = np.linalg.norm(N, axis=1)
    N = N / np.maximum(L, 1e-12)[:, None]
    N *= np.where(N @ SZ < 0, -1, 1)[:, None]
    lit = corner_light(t, light)
    Z, I, LAM = np.full((H, W), -1e9), np.full((H, W), -1, np.int32), np.zeros((H, W))
    ax, ay, bx, by, cx, cy = PX[:, 0], PY[:, 0], PX[:, 1], PY[:, 1], PX[:, 2], PY[:, 2]
    A = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    lo = np.maximum(np.ceil(np.stack([PX.min(1), PY.min(1)], 1)).astype(int), 0)
    hi = np.floor(np.stack([PX.max(1), PY.max(1)], 1)).astype(int)
    for i in np.nonzero((np.abs(A) > 1e-3) & (L > 1e-9) & (hi[:, 0] >= lo[:, 0]) & (hi[:, 1] >= lo[:, 1]))[0]:
        xs, ys = np.arange(lo[i, 0], hi[i, 0] + 1), np.arange(lo[i, 1], hi[i, 1] + 1)[:, None]
        w1 = ((xs - ax[i]) * (cy[i] - ay[i]) - (cx[i] - ax[i]) * (ys - ay[i])) / A[i]
        w2 = ((bx[i] - ax[i]) * (ys - ay[i]) - (xs - ax[i]) * (by[i] - ay[i])) / A[i]
        z = D[i, 0] + w1 * (D[i, 1] - D[i, 0]) + w2 * (D[i, 2] - D[i, 0])
        s = (slice(lo[i, 1], hi[i, 1] + 1), slice(lo[i, 0], hi[i, 0] + 1))
        ok = (w1 >= -1e-6) & (w2 >= -1e-6) & (w1 + w2 <= 1 + 1e-6) & (z > Z[s])
        Z[s][ok] = z[ok]
        I[s][ok] = i
        LAM[s][ok] = (lit[i, 0] + w1 * (lit[i, 1] - lit[i, 0]) + w2 * (lit[i, 2] - lit[i, 0]))[ok]
    M = I >= 0
    n = np.where(M[..., None], N[I], 0)
    lam = LAM
    mat = np.where(M, solid.m[I], -1)
    # Ink: where depth jumps past what the surface's own slope explains, or the surface turns sharply.
    nz = np.maximum(n @ SZ, 0.12)
    gx, gy = -(n @ (SX / np.linalg.norm(SX))) / nz / res, -(n @ (SY / np.linalg.norm(SY))) / nz / res
    E = np.zeros_like(M)
    cc = math.cos(math.radians(crease))
    for ax_, gr in ((1, gx), (0, gy)):
        a = (slice(None), slice(None, -1)) if ax_ else (slice(None, -1), slice(None))
        b = (slice(None), slice(1, None)) if ax_ else (slice(1, None), slice(None))
        dz = Z[b] - Z[a]
        both = M[a] & M[b]
        e = both & ((np.minimum(np.abs(dz - gr[a]), np.abs(dz - gr[b])) > jump * k) | (np.sum(n[a] * n[b], -1) < cc) | (mat[a] != mat[b]))
        E[a] |= e
    rim = np.zeros_like(M)
    for sh, axs in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
        rim |= M & ~np.roll(M, sh, axs)
    g, step = [], 1 / res
    whole = lambda m, s=0.9: blur(m, s)
    small = 1.2
    for mi, (hi_, mid_, lo_) in enumerate(mats):
        mm = mat == mi
        if not mm.any():
            continue
        # Each fill runs a little under the ink, so no seam shows.
        body = grow(mm, 1.2 * res * line / 2.2) & M
        g.append(f'<path fill-rule="evenodd" fill="{mid_}" d="{contours(whole(body), 127, x0, y0, step, eps, small)}"/>')
        for c, r in ((hi_, mm & (lam > tones[0])), (lo_, mm & (lam <= tones[1]))):
            if c != mid_ and r.any():
                d = contours(whole(r, 3.2), 127, x0, y0, step, eps, 6)
                if d:
                    g.append(f'<path fill-rule="evenodd" fill="{c}" d="{d}"/>')
    inkm = grow(E, line * res / 2)
    if rimink:  # the outline in its own color, over the inner lines
        g.append(f'<path fill-rule="evenodd" fill="{ink}" d="{contours(whole(inkm & M, 1.1), 127, x0, y0, step, eps, small)}"/>')
        ink, inkm = rimink, grow(rim, edge * res / 2)
    else:
        inkm |= grow(rim, edge * res / 2)
    g.append(f'<path fill-rule="evenodd" fill="{ink}" d="{contours(whole(inkm, 1.1), 127, x0, y0, step, eps, small)}"/>')
    return "<g>" + "".join(g) + "</g>"
