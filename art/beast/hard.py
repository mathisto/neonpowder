"""Teeth, claws, eyes and ice: built directly, each piece riding one bone."""
import numpy as np
from shape import HEAD, J, claws, noise
import head as H
import shape as S
from paint import B

ICE, EYE = 1.0, 0.5
CLAW = 0.75


class Kit:
    def __init__(self):
        self.p, self.n, self.c, self.s, self.b, self.f = [], [], [], [], [], []

    def add(self, p, n, c, surf, stain, bone, faces):
        base = sum(len(q) for q in self.p)
        k = len(p)
        self.p.append(np.asarray(p, float)); self.n.append(np.asarray(n, float))
        self.c.append(np.column_stack([np.broadcast_to(c, (k, 3)), np.broadcast_to(stain, k)]))
        self.s.append(np.broadcast_to(surf, (k, 4)).copy())
        self.b.append(np.full(k, B[bone]))
        self.f.append(np.asarray(faces) + base)

    def arrays(self):
        return {k: np.concatenate(v) for k, v in dict(p=self.p, n=self.n, c=self.c, s=self.s, b=self.b, f=self.f).items()}


def _frame(d):
    d = d / np.linalg.norm(d)
    u = np.cross(d, [0, 0, 1.0]) if abs(d[2]) < 0.8 else np.cross(d, [1.0, 0, 0])
    u /= np.linalg.norm(u)
    return d, u, np.cross(d, u)


def curved(k, a, m, b, r, sides, rings, colors, surf, stain, bone, oval=1.0):
    """A horn from a to b through m, round, coming to a point. colors(t) -> (n, 3)."""
    a, m, b = (np.asarray(v, float) for v in (a, m, b))
    c = 2 * m - (a + b) / 2
    t = np.linspace(0, 1, rings) ** 0.85
    pts = ((1 - t) ** 2)[:, None] * a + (2 * t * (1 - t))[:, None] * c + (t ** 2)[:, None] * b
    tan = np.gradient(pts, axis=0)
    P, N, F = [], [], []
    _, u0, _ = _frame(tan[0])
    for i in range(rings - 1):
        d = tan[i] / np.linalg.norm(tan[i])
        u = u0 - d * (u0 @ d); u /= np.linalg.norm(u)
        v = np.cross(d, u)
        q = r * (1 - t[i] ** 1.35) ** 0.8
        an = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        o = np.cos(an)[:, None] * u * oval + np.sin(an)[:, None] * v
        P.append(pts[i] + o * q)
        N.append(o + d * 0.18)
    P.append(b[None]); N.append((tan[-1] / np.linalg.norm(tan[-1]))[None])
    P, N = np.concatenate(P), np.concatenate(N)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    for i in range(rings - 2):
        for j in range(sides):
            p, q = i * sides + j, i * sides + (j + 1) % sides
            F += [[p, q, q + sides], [p, q + sides, p + sides]]
    last = (rings - 2) * sides
    for j in range(sides):
        F.append([last + j, last + (j + 1) % sides, len(P) - 1])
    tt = np.append(np.repeat(t[:-1], sides), 1.0)
    s = np.zeros((len(P), 4)); s[:] = surf; s[:, 3] = tt
    k.add(P, N, colors(tt), s, stain, bone, F)


def crystal(k, rng, pts, rs, bone, sides=6, pale=0.0, steps=0.35):
    """
    Ice: a rough prism through `pts`, stepped where it stopped and grew again,
    flat on every face, broken to a slant at the end. The light in it is by
    `surf` t: 0 where it leaves the hide, 1 at the tip.
    """
    pts = np.asarray(pts, float)
    rs = np.asarray(rs, float)
    an = np.sort(np.linspace(0, 2 * np.pi, sides, endpoint=False) + rng.uniform(-0.32, 0.32, sides))
    wob = rng.uniform(0.78, 1.18, sides)
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    along = np.r_[0, np.cumsum(seg)] / seg.sum()
    u0 = None
    rings, ts = [], []
    for i in range(len(pts)):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        d, u, v = _frame(d)
        if u0 is not None:
            u = u0 - d * (u0 @ d); u /= np.linalg.norm(u); v = np.cross(d, u)
        u0 = u
        o = (np.cos(an) * wob)[:, None] * u + (np.sin(an) * wob)[:, None] * v
        wob = wob * rng.uniform(0.96, 1.04, sides)
        rings.append(pts[i] + o * rs[i] + d * rs[i] * rng.uniform(-0.35, 0.35, sides)[:, None])
        ts.append(along[i])
        if 0 < i < len(pts) - 1 and rng.random() < steps:
            rings.append(pts[i] + d * rs[i] * 0.16 + o * rs[i] * rng.uniform(0.76, 0.88)); ts.append(along[i] + 0.01)
    tip = pts[-1] + (pts[-1] - pts[-2]) * 0.02 + u0 * rs[-1] * rng.uniform(-0.6, 0.6)
    # Corners are shared: the shader finds each face's own flat normal.
    P = np.concatenate([*rings, tip[None]])
    T = np.append(np.repeat(ts, sides), 1.0)
    F = []
    for i in range(len(rings) - 1):
        for j in range(sides):
            p, q = i * sides + j, i * sides + (j + 1) % sides
            F += [[p, q, q + sides], [p, q + sides, p + sides]]
    last = (len(rings) - 1) * sides
    F += [[last + j, last + (j + 1) % sides, len(P) - 1] for j in range(sides)]
    F = np.array(F)
    N = np.zeros_like(P)
    fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for c in range(3):
        np.add.at(N, F[:, c], fn)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    # Which way round is out.
    if np.sum((P[:sides] - P[:sides].mean(0)) * N[:sides]) < 0:
        N, F = -N, F[:, ::-1]
    s = np.zeros((len(P), 4)); s[:, 0] = pale; s[:, 2] = ICE; s[:, 3] = T
    k.add(P, N, (0.55, 0.86, 0.97), s, 0.5 * (1 - T), bone, F)


def spray_of(k, rng, at, dir, up, n, bone, size, r):
    """A cluster round a big shard: smaller ones leaning out of its foot."""
    d, u, v = _frame(np.asarray(dir, float))
    for i in range(n):
        a = i / n * 2 * np.pi + rng.uniform(-0.5, 0.5)
        o = np.cos(a) * u + np.sin(a) * v
        l = size * rng.uniform(0.35, 1.0)
        q = at + o * r * rng.uniform(0.6, 1.1)
        e = d + o * rng.uniform(0.35, 0.8)
        e /= np.linalg.norm(e)
        w = l * rng.uniform(0.13, 0.19)
        crystal(k, rng, [q - e * 0.03, q + e * l * 0.55, q + e * l], [w, w * 0.8, w * 0.12], bone, 5, 0.25)


def build(level=0):
    """Every hard piece, in root space, the mouth open as sculpted."""
    k = Kit()
    rng = np.random.default_rng(8)
    ivory, root, tipc = np.array([0.74, 0.65, 0.47]), np.array([0.23, 0.11, 0.055]), np.array([0.86, 0.80, 0.66])

    def tooth(t):
        a = np.clip(t / 0.35, 0, 1)[:, None]; b = np.clip((t - 0.5) / 0.5, 0, 1)[:, None]
        return root + (ivory - root) * a + (tipc - ivory) * b * 0.8
    sides, rings = ((7, 5), (5, 3), (3, 2))[level]
    for i, (a, b, bend, r, bone) in enumerate(H.teeth()):
        if level == 2 and r < 0.02 and i % 2:
            continue
        a, b, bend = np.array(a, float), np.array(b, float), np.array(bend, float)
        m = (a + b) / 2 + bend
        if bone == "jaw":
            a, m, b = (H.from_jaw(v) for v in (a, m, b))
        curved(k, a + HEAD, m + HEAD, b + HEAD, r, sides, rings, tooth, (0, 1, 0, 0), 0.7, bone, 0.8)
    horn = lambda t: np.array([0.014, 0.011, 0.013]) + (np.array([0.115, 0.085, 0.065]) - 0.012) * (np.clip((t - 0.45) / 0.55, 0, 1) ** 1.5)[:, None]
    for a, m, b, r, bone in claws():
        for s, f in (("L", 1), ("R", -1)):
            q = np.array([f, 1, 1])
            curved(k, a * q, m * q, b * q, r, (7, 5, 3)[level], (6, 4, 3)[level], horn, (0, 0, CLAW, 0), 0.8, bone + s, 0.78)
    # Eyes: a coal in each socket.
    for (c, r) in H.EYES:
        c = np.array(c) + HEAD
        nl, nm = ((12, 8), (8, 5), (5, 4))[level]
        th, ph = np.linspace(0, np.pi, nl), np.linspace(0, 2 * np.pi, nm * 2, endpoint=False)
        P = np.array([[np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)] for a in th for b in ph])
        w = nm * 2
        F = []
        for i in range(nl - 1):
            for j in range(w):
                p, q = i * w + j, i * w + (j + 1) % w
                if i:
                    F.append([p, p + w, q])
                if i < nl - 2:
                    F.append([q, p + w, q + w])
        s = np.zeros((len(P), 4)); s[:, 2] = EYE; s[:, 3] = np.clip(P[:, 2], 0, 1)
        k.add(P * r + c, P, (1, 0.1, 0.4), s, 0, "head", F)
    ice(k, rng, level)
    if level == 0:
        spit(k, rng)
    return k.arrays()


def spit(k, rng):
    """Strings of it off the lower lip, thick where it gathers to drop."""
    for x, z, l in ((0.066, 0.47, 0.24), (0.074, 0.42, 0.13), (-0.070, 0.45, 0.30), (-0.060, 0.50, 0.10), (0.012, 0.565, 0.17)):
        a = H.from_jaw(np.array([x, -0.034, z])) + HEAD
        t = np.linspace(0, 1, 7)
        r = 0.0052 * (1 - t) ** 2 + 0.0016 + 0.0042 * np.exp(-(((t - 0.90) / 0.07) ** 2))
        P, N, F = [], [], []
        for i, q in enumerate(t):
            for j in range(4):
                an = j * np.pi / 2
                o = np.array([np.cos(an), 0, np.sin(an)])
                P.append(a + [0.012 * np.sin(q * 5 + x * 90) * q, -l * q, 0.010 * np.sin(q * 4 + z * 50) * q] + o * (r[i] if q < 1 else 0.0006))
                N.append(o)
        for i in range(6):
            for j in range(4):
                p, q = i * 4 + j, i * 4 + (j + 1) % 4
                F += [[p, q, q + 4], [p, q + 4, p + 4]]
        k.add(P, N, (0.62, 0.60, 0.58), (1, 0, 0, 0), 0.8, "drool", F)


def on_skin(p):
    """The nearest place on the hide."""
    p = np.array(p, float)
    f = lambda q: float(np.asarray(S.body(np.asarray(q, float)[None])).ravel()[0])
    for _ in range(6):
        h = 0.004
        g = np.array([f(p + d) - f(p - d) for d in np.eye(3) * h]) / (2 * h)
        p = p - g / max(np.linalg.norm(g), 1e-6) * f(p)
    return p


def ice(k, rng, level):
    few = level > 0
    for s in (1, -1):
        for pts, rs in zip([H.HORNS[0]], [H.HORNS[1]]):
            p = np.array(pts, float); p[:, 0] *= s
            if s < 0:
                # The right one broke off once and grew on.
                p[-1] = p[-2] + (p[-1] - p[-2]) * 0.35
                p[3:, 1] -= 0.03
            q = [p[0] - (p[1] - p[0]) * 0.3, *p]
            r = np.r_[rs[0] * 1.05, rs]
            crystal(k, rng, np.array(q)[:: (1, 2, 3)[level]] + HEAD, r[:: (1, 2, 3)[level]], "head", (7, 5, 4)[level], steps=0)
            if few:
                continue
            for i, (l, o) in enumerate(((0.17, 0.3), (0.13, 0.55), (0.10, 0.8), (0.08, 1.0))):
                at = p[i + 1] - [0, 0, 0]
                e = np.array([s * (0.35 - 0.3 * (i % 2)), 0.9, 0.25 - 0.8 * o]) + rng.normal(0, 0.1, 3)
                e /= np.linalg.norm(e)
                w = l * 0.16
                crystal(k, rng, np.array([at - e * 0.02, at + e * l * 0.6, at + e * l]) + HEAD, [w * 1.1, w * 0.8, w * 0.1], "head", 5)
            spray_of(k, rng, p[0] + HEAD + [0, -0.012, 0], p[1] - p[0], None, 6, "head", 0.13, 0.066)
    # Along the back, tallest over the hump, leaning with the run.
    topz = [1.02, 0.80, 0.60, 0.40, 0.20, 0.0, -0.28, -0.55, -0.80]
    topy = [1.88, 2.00, 2.085, 2.085, 1.975, 1.79, 1.72, 1.69, 1.655]
    N = 15
    for i in range(N):
        z = 1.02 - i * 0.128 + rng.normal(0, 0.012)
        y = np.interp(-z, [-q for q in topz], topy)
        h = 0.17 + 0.37 * np.exp(-(((z - 0.46) / 0.36) ** 2)) + rng.uniform(-0.03, 0.05)
        if z < -0.05:
            h = 0.15 + 0.05 * rng.random()
        x = (1 if i % 2 else -1) * (0.035 + 0.03 * rng.random())
        lean = np.array([x * 2.8, 1.0, -0.62 + rng.normal(0, 0.08)])
        lean /= np.linalg.norm(lean)
        a = np.array([x, y - 0.05, z])
        bend = np.array([0, 0.05, -0.10]) * h
        bone = "chest" if z > -0.18 else "rump"
        if z > 0.9:
            bone = "neck"
        w = 0.030 + 0.075 * h
        pts = [a, a + lean * h * 0.35, a + lean * h * 0.7 + bend * 0.4, a + lean * h + bend]
        if level == 2:
            pts = [pts[0], pts[3]]
        crystal(k, rng, pts, np.interp(np.linspace(0, 1, len(pts)), [0, 0.4, 0.75, 1], [w, w * 0.92, w * 0.6, w * 0.08]), bone, (6, 5, 3)[level])
        if not few:
            spray_of(k, rng, a + [0, 0.035, 0], lean, None, 4 if h > 0.3 else 2, bone, h * 0.55, w)
    # A crust of it over the left shoulder, like plate.
    if level < 2:
        for i in range(13 if level == 0 else 6):
            u, v = rng.uniform(-1, 1), rng.uniform(-1, 1)
            c = np.array([0.335 + 0.05 * (1 - abs(v)) - 0.07 * v, 1.62 + 0.25 * v, 0.50 + 0.15 * u + 0.05 * v])
            e = np.array([0.75, 0.55, -0.55]) + rng.normal(0, 0.16, 3)
            e /= np.linalg.norm(e)
            c = on_skin(c)
            l = rng.uniform(0.12, 0.27) * (1 - 0.3 * abs(u))
            w = l * rng.uniform(0.17, 0.24)
            crystal(k, rng, [c - e * 0.035, c + e * l * 0.6, c + e * l], [w, w * 0.85, w * 0.12], "bladeL", 5, 0.2)
