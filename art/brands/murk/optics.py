"""Whom's optics: scalar fields, their contours, poured metal and a convex mirror. Needs numpy only."""
import math

import numpy as np


# ---------- fields on a grid, and the outlines of {f > t} ----------
class Grid:
    def __init__(self, x0, y0, x1, y1, step):
        self.x = np.arange(x0, x1 + step, step, float)
        self.y = np.arange(y0, y1 + step, step, float)
        self.X, self.Y = np.meshgrid(self.x, self.y)
        self.step = step


def _simplify(p, tol):
    """Douglas-Peucker on a closed loop."""
    p = np.asarray(p)
    if len(p) < 5:
        return p
    keep = np.zeros(len(p), bool)
    far = int(np.argmax(((p - p[0]) ** 2).sum(1)))
    keep[[0, far, len(p) - 1]] = True
    todo = [(0, far), (far, len(p) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        d, q = p[b] - p[a], p[a + 1:b] - p[a]
        n = math.hypot(*d)
        e = np.abs(d[0] * q[:, 1] - d[1] * q[:, 0]) / n if n > 1e-9 else np.hypot(q[:, 0], q[:, 1])
        i = int(np.argmax(e))
        if e[i] > tol:
            keep[a + 1 + i] = True
            todo += [(a, a + 1 + i), (a + 1 + i, b)]
    return p[keep]


def contour(g, f, t=0.0, tol=0.22, crumb=16):
    """Closed loops around {f > t} by marching squares; the grid's edge closes them."""
    F = np.pad(f - t, 1, constant_values=-1e-3 - np.abs(f - t).max())
    F = np.where(F == 0, 1e-9, F)
    s = g.step
    xs = np.concatenate([[g.x[0] - 1e-3], g.x, [g.x[-1] + 1e-3]])
    ys = np.concatenate([[g.y[0] - 1e-3], g.y, [g.y[-1] + 1e-3]])
    B = F > 0
    code = B[:-1, :-1] * 1 + B[:-1, 1:] * 2 + B[1:, 1:] * 4 + B[1:, :-1] * 8
    J, I = np.nonzero((code > 0) & (code < 15))
    # edges by name: (kind, row, column), kind 0 runs along x and 1 along y
    turn = {1: "LT", 2: "TR", 3: "LR", 4: "RB", 6: "TB", 7: "LB", 8: "BL", 9: "BT", 11: "BR", 12: "RL", 13: "RT", 14: "TL"}
    nxt = {}
    for j, i in zip(J.tolist(), I.tolist()):
        c = code[j, i]
        E = {"T": (0, j, i), "B": (0, j + 1, i), "L": (1, j, i), "R": (1, j, i + 1)}
        if c in (5, 10):
            mid = F[j, i] + F[j, i + 1] + F[j + 1, i] + F[j + 1, i + 1] > 0
            pairs = (("LB", "RT") if mid else ("LT", "RB")) if c == 5 else (("TL", "BR") if mid else ("TR", "BL"))
        else:
            pairs = (turn[c],)
        for a, b in pairs:
            nxt[E[a]] = E[b]

    def at(e):
        k, j, i = e
        if k == 0:
            a, b = F[j, i], F[j, i + 1]
            return xs[i] + (xs[i + 1] - xs[i]) * a / (a - b), ys[j]
        a, b = F[j, i], F[j + 1, i]
        return xs[i], ys[j] + (ys[j + 1] - ys[j]) * a / (a - b)

    loops = []
    while nxt:
        e0, e = nxt.popitem()
        pts = [at(e0)]
        while e != e0:
            pts.append(at(e))
            e = nxt.pop(e)
        pts.append(pts[0])
        p = _simplify(pts, tol)
        x, y = p[:, 0], p[:, 1]
        if len(p) > 3 and abs((x[:-1] * y[1:] - x[1:] * y[:-1]).sum()) > crumb * s * s:
            loops.append(p[:-1])
    return loops


def d_of(loops):
    """Loops as short relative path data, one decimal."""
    out = []
    for p in loops:
        q = np.round(np.asarray(p) * 10).astype(int)
        s = [f"M{q[0][0] / 10:g} {q[0][1] / 10:g}l"]
        for a in np.diff(q, axis=0):
            if a[0] or a[1]:
                s.append(f"{a[0] / 10:g} {a[1] / 10:g} ")
        out.append("".join(s).strip() + "z")
    return "".join(out)


def path(loops, fill, extra=""):
    d = loops if isinstance(loops, str) else d_of(loops)
    return f'<path d="{d}" fill="{fill}" fill-rule="evenodd" {extra}/>' if d else ""


# ---------- signed distances (inside is negative) ----------
def capsule(g, a, b, r, r2=None):
    r2 = r if r2 is None else r2
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = np.clip(((g.X - a[0]) * dx + (g.Y - a[1]) * dy) / max(dx * dx + dy * dy, 1e-9), 0, 1)
    return np.hypot(g.X - a[0] - t * dx, g.Y - a[1] - t * dy) - (r + (r2 - r) * t)


def poly(g, pts):
    """Signed distance to a closed polygon."""
    pts = np.asarray(pts, float)
    d = np.full(g.X.shape, 1e18)
    s = np.zeros(g.X.shape, bool)
    for (ax, ay), (bx, by) in zip(pts, np.roll(pts, -1, 0)):
        ex, ey, wx, wy = bx - ax, by - ay, g.X - ax, g.Y - ay
        t = np.clip((wx * ex + wy * ey) / max(ex * ex + ey * ey, 1e-12), 0, 1)
        d = np.minimum(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
        if ay != by:
            s ^= ((ay > g.Y) != (by > g.Y)) & (g.X < ex * (g.Y - ay) / ey + ax)
    d = np.sqrt(d)
    return np.where(s, -d, d)


def smin(a, b, k):
    h = np.clip(k - np.abs(a - b), 0, None) / k
    return np.minimum(a, b) - h * h * h * k / 6


def smax(a, b, k):
    return -smin(-a, -b, k)


def spline(pts, n=14):
    """A smooth closed curve through points (centripetal enough for our spacing)."""
    P = np.asarray(pts, float)
    A, B, C, D = np.roll(P, 1, 0), P, np.roll(P, -1, 0), np.roll(P, -2, 0)
    t = np.linspace(0, 1, n, endpoint=False)[:, None, None]
    q = .5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t ** 2 + (3 * B - A - 3 * C + D) * t ** 3)
    return q.transpose(1, 0, 2).reshape(-1, 2)


# ---------- metal ----------
def inflate(g, sdf, its=220):
    """A membrane blown up inside {sdf < 0}: solve lap u = -1, height is its root."""
    m = sdf < 0
    u = np.where(m, np.clip(-sdf, 0, None) * g.step, 0.0)
    J, I = np.indices(u.shape)
    red = ((I + J) % 2 == 0) & m
    blk = ((I + J) % 2 == 1) & m
    h2, w = g.step ** 2, 1.86
    for _ in range(its):
        for c in (red, blk):
            n = np.zeros_like(u)
            n[1:-1, 1:-1] = (u[:-2, 1:-1] + u[2:, 1:-1] + u[1:-1, :-2] + u[1:-1, 2:] + h2) / 4
            u[c] += w * (n[c] - u[c])
    return np.sqrt(np.clip(2 * u, 0, None))


def reflect(g, z, k=1.0, turn=0.0):
    """Where a mirror of height z sends your eye: the ray's rise in the world (-1 the ground, 1 the zenith)."""
    zy, zx = np.gradient(z * k, g.step)
    n = np.sqrt(zx * zx + zy * zy + 1)
    nx, ny, nz = -zx / n, -zy / n, 1 / n
    rx, ry = 2 * nz * nx, -2 * nz * ny
    # past 45 degrees the ray goes on around behind: keep it climbing
    a = np.arctan2(np.hypot(nx, ny), nz) * 2 / math.pi
    r = np.hypot(rx, ry) + 1e-9
    rx, ry = rx / r * a, ry / r * a
    return ry * math.cos(turn) + rx * math.sin(turn)


def bands(g, s, ramp, tol=0.22, clip=""):
    """Stacked contours: ramp is [(from, color), ...] rising; the first color is the ground coat."""
    return "".join(path(contour(g, s, t, tol), c, clip) for t, c in ramp)


class Mirror:
    """A convex lens seen from in front. A world direction (azimuth, elevation; 0, 0 is behind the
    viewer's own head) lands where the lens's normal halves it with the line of sight."""

    def __init__(self, cx, cy, rx, ry, tilt=0.0):
        self.c, self.r, self.tilt = (cx, cy), (rx, ry), tilt

    def __call__(self, az, el):
        a, e = math.radians(az), math.radians(max(-89.9, min(89.9, el)))
        x, y, z = math.cos(e) * math.sin(a), math.sin(e), math.cos(e) * math.cos(a)
        t = math.radians(self.tilt)
        y, z = y * math.cos(t) - z * math.sin(t), y * math.sin(t) + z * math.cos(t)
        n = math.sqrt(x * x + y * y + (z + 1) ** 2) or 1e-9
        return self.c[0] - self.r[0] * -x / n, self.c[1] - self.r[1] * y / n

    def ground(self, X, Z, h=1.7):
        """A point on the snow, X to the side and Z toward the back, the eye h above it."""
        return self(math.degrees(math.atan2(X, Z)), math.degrees(math.atan2(-h, math.hypot(X, Z))))
