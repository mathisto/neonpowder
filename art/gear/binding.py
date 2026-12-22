"""
One binding, for the right foot, in the boot's own frame: x out from the body,
y up, z to the toe, the boot's sole on y = 0 with the ankle joint over the
origin. `boot` is the boot it is built round, the rider's own (art/rider/parts.py):
0.32 m long, 0.125 m wide, its middle 0.035 m ahead of the ankle.
"""
import os, sys
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rider"))
from npart import *
import parts as R

# Material slots, shared with game/src/shaders/gear.fragment.wgsl.
CHASSIS, PAD, METAL, ACCENT, STRAP, LADDER, SNOW = 4, 5, 6, 7, 8, 9, 10
DECK_Y = -0.026       # top of the board, under the baseplate
OUT = 1               # the side the straps are hinged on


def boot(P):
    # The upper with its laces under the straps, and the sole's edge down to the footbed.
    sole = smax(R.footprint(P, 0.0025), np.abs(P[:, 1] - 0.018) - 0.018, 0.006)
    return smin(R.f_upper(P) - 0.003, sole, 0.012)


def grad(f, P, e=1e-3):
    g = np.stack([f(P + np.eye(3)[i] * e) - f(P - np.eye(3)[i] * e) for i in range(3)], 1)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def wob(P, k, seed=0.0):
    """Smooth lumps, about -1..1."""
    x, y, z = (P * k).T
    return (np.sin(x + 1.7 * np.sin(y * 0.9 + seed)) * np.sin(y * 1.1 + 1.3 * np.sin(z + seed * 2)) + np.sin(z * 1.2 + 1.5 * np.sin(x * 0.8 - seed))) / 2


# ----------------------------------------------------------------- hard parts

def _profile(z, pts):
    return np.interp(z, [p[0] for p in pts], [p[1] for p in pts])


def chassis(P):
    x, y, z = P.T
    ax = np.abs(x)
    # Side rails: a low truss with a lug where each strap bolts on.
    top = _profile(z, [(-0.15, 0.012), (-0.11, 0.028), (-0.065, 0.046), (-0.02, 0.05), (0.02, 0.026), (0.065, 0.02), (0.1, 0.036), (0.125, 0.03), (0.15, -0.012)])
    rail = smax(np.maximum(ax - 0.0785, 0.0705 - ax), smax(y - top, DECK_Y - y, 0.004), 0.004)
    rail = smax(rail, np.maximum(z - 0.142, -0.118 - z), 0.012)
    for c, h in (((0, 0.004, 0.045), (1, 0.008, 0.026)), ((0, 0.012, -0.052), (1, 0.011, 0.02))):
        rail = scut(rail, box(P, c, h, 0.0075), 0.004)
    # The tray they stand on, open round the disc.
    tray = box(P, (0, -0.0205, 0.0), (0.075, 0.0055, 0.138), 0.004)
    tray = scut(tray, np.maximum(np.hypot(x, z - 0.02) - 0.05, -1), 0.003)
    # The heel end closes in a round cup.
    r = np.hypot(x, (z + 0.066) * 1.0)
    cup = smax(np.abs(r - 0.0745) - 0.004, np.maximum(z + 0.066, np.maximum(DECK_Y - y, y - 0.022 - 0.25 * (-(z + 0.066)))), 0.004)
    return smin(smin(rail, tray, 0.006), cup, 0.006)


def pads(P):
    x, y, z = P.T
    heel = box(P, (0, -0.0085, -0.082), (0.064, 0.0075, 0.05), 0.012)
    heel = smax(heel, np.hypot(x, z + 0.066) - 0.069, 0.01)
    toe = box(P, (0, -0.0085, 0.105), (0.066, 0.0075, 0.034), 0.01)
    # The ramp under the toes, sticking out over the edge.
    q = P - np.array([0, -0.011, 0.147])
    c, s = np.cos(0.33), np.sin(0.33)
    Q = np.stack([q[:, 0], c * q[:, 1] - s * q[:, 2], s * q[:, 1] + c * q[:, 2]], 1)
    ramp = box(Q, (0, 0, 0), (0.058, 0.009, 0.02), 0.007)
    d = np.minimum(heel, smin(toe, ramp, 0.012))
    # Grip bars.
    g = np.abs(((z + 0.004) / 0.011) % 1 - 0.5) * 0.011
    return np.maximum(d, -np.maximum(g - 0.0024, -(d + 0.0018)))


def disc(P):
    x, y, z = P.T
    r = np.hypot(x, z - 0.02)
    d = smax(r - 0.049, np.abs(y + 0.0165) - 0.0045, 0.003)
    a = np.arctan2(x, z - 0.02)
    teeth = np.abs(((a / np.pi * 24) % 1) - 0.5) * 0.013
    d = smax(d, np.where(r > 0.038, 0.0018 - teeth, -1) * 0.7 * (y > -0.02), 0.001)
    return d


def screws(P):
    d = np.full(len(P), 1.0)
    for sx in (-1, 1):
        for sz in (-1, 1):
            c = P - np.array([sx * 0.02, -0.0112, 0.02 + sz * 0.02])
            r = np.hypot(c[:, 0], c[:, 2])
            h = smax(r - 0.0075, np.abs(c[:, 1]) - 0.0024, 0.002)
            slot = np.minimum(np.maximum(np.abs(c[:, 0]) - 0.001, np.abs(c[:, 2]) - 0.0045), np.maximum(np.abs(c[:, 2]) - 0.001, np.abs(c[:, 0]) - 0.0045))
            d = np.minimum(d, np.maximum(h, -np.maximum(slot, 0.0004 - c[:, 1])))
    return d


# Where the straps bolt on: (y, z) on the rails.
ANKLE_AT, TOE_AT = (0.030, -0.024), (0.020, 0.108)


def bolts(P):
    x, y, z = P.T
    d = np.full(len(P), 1.0)
    for (by, bz), r0 in ((ANKLE_AT, 0.0105), (TOE_AT, 0.0085), ((0.022, -0.09), 0.007)):
        r = np.hypot(y - by, z - bz)
        b = smax(r - r0, np.abs(np.abs(x) - 0.0815) - 0.0045, 0.003)
        b = scut(b, np.maximum(r - r0 * 0.42, 0.0835 - np.abs(x)), 0.001)
        d = np.minimum(d, b)
    return d


def hoop(P):
    """The heel hoop: a flat bar from rail to rail round the back of the heel."""
    x, y, z = P.T
    zc = -0.05
    back = np.clip(-(z - zc) / 0.095, 0, 1.2)
    rad = np.hypot(x / 0.082, np.minimum(z - zc, 0) / 0.094)
    ring = (rad - 1) * 0.084
    yc = 0.022 + 0.05 * back ** 1.3
    q = np.stack([np.abs(ring) - 0.0036, np.abs(y - yc) - 0.0095], 1)
    d = np.linalg.norm(np.maximum(q + 0.003, 0), axis=1) + np.minimum((q + 0.003).max(1), 0) - 0.003
    return smax(d, z + 0.052, 0.004)


LEAN = np.radians(7)


def _back(P):
    """The highback's own frame: leaned forward about the hoop. Returns arc, height, radius."""
    q = P - np.array([0, 0.05, -0.127])
    c, s = np.cos(LEAN), np.sin(LEAN)
    y = q[:, 1] * c + q[:, 2] * s
    z = -q[:, 1] * s + q[:, 2] * c
    R = 0.078 + 0.03 * np.clip(y, -0.02, 0.24)
    zz = z - 0.074
    r = np.hypot(P[:, 0], zz)
    a = np.arctan2(P[:, 0], -zz) * 0.08
    return a, y, r - R


def highback(P):
    a, y, r = _back(P)
    # Wide wings at the heel, a waist, and a square-shouldered top.
    hw = np.interp(y, [-0.03, 0.0, 0.05, 0.1, 0.16, 0.2, 0.24], [0.088, 0.094, 0.098, 0.086, 0.076, 0.074, 0.066])
    top = 0.218 - 0.022 * (np.abs(a) / 0.07) ** 2.2 + 0.004 * np.cos(a * 60)
    bot = -0.03 + 0.045 * np.clip(np.abs(a) / 0.095, 0, 1) ** 2
    o = smax(np.abs(a) - hw, smax(y - top, bot - y, 0.02), 0.026)
    # Windows: a tall one down the spine and two swept ones beside it.
    A = np.abs(a)
    win = box(np.stack([a, y, 0 * a], 1), (0, 0.142, 0), (0.0145 , 0.036, 1), 0.012)
    sweep = A - 0.044 - 0.14 * (y - 0.10)
    side = smax(np.abs(sweep) - 0.0125, np.maximum(y - 0.165, 0.052 - y), 0.013)
    low = smax(A - 0.02, np.maximum(y - 0.075, 0.03 - y), 0.015)
    w = np.minimum(np.minimum(win, side), low)
    o2 = smax(o, -w, 0.006)
    # Thin between, thick along every edge: that is what makes it look molded.
    rim = np.clip(1 + o2 / 0.013, 0, 1)
    th = 0.0024 + 0.003 * rim ** 2 * (3 - 2 * rim)
    # A spine ridge below the window.
    th = th + 0.003 * np.exp(-(a / 0.009) ** 2) * (y < 0.105) * (y > 0.0)
    return smax(np.where(r > 0, r - th, -r - 0.0028), o2, 0.0022)


def cushion(P):
    """Foam on the boot's side of the highback, and the dial behind it that sets its lean."""
    a, y, r = _back(P)
    o = smax(np.abs(a) - np.interp(y, [0.03, 0.1, 0.2], [0.05, 0.062, 0.054]), np.maximum(y - 0.196 + 0.02 * (a / 0.06) ** 2, 0.165 - y), 0.018)
    f = smax(np.abs(r + 0.0065) - 0.0045, o, 0.005)
    dial = smax(np.hypot(a, y - 0.012) - 0.0165, np.abs(r - 0.009) - 0.007, 0.004)
    dial = scut(dial, np.maximum(np.abs(a) - 0.0025, 0.013 - r), 0.002)
    return np.minimum(f, dial)


def snow(P):
    """Packed where it gets packed: along the rails, in front of the ramp, in the heel cup, on the hoop."""
    x, y, z = P.T
    n = wob(P, 95, 1.0) * 0.0045 + wob(P, 210, 2.0) * 0.0016
    ax = np.abs(x)
    d = np.full(len(P), 1.0)
    for s, z0, z1, r in ((1, -0.10, -0.02, 0.013), (1, 0.035, 0.10, 0.010), (-1, -0.05, 0.075, 0.012)):
        d = np.minimum(d, capsule(P, (s * 0.083, DECK_Y + 0.001, z0), (s * 0.082, DECK_Y, z1), r, r * 0.7))
    d = smin(d, capsule(P, (-0.035, DECK_Y, 0.166), (0.045, DECK_Y - 0.002, 0.168), 0.012, 0.008), 0.02)
    d = smin(d, capsule(P, (-0.05, DECK_Y + 0.001, -0.128), (0.045, DECK_Y + 0.002, -0.132), 0.014, 0.010), 0.02)
    heel = capsule(P, (-0.03, 0.0, -0.122), (0.025, 0.002, -0.124), 0.011)
    on_hoop = capsule(P, (0.012, 0.083, -0.149), (0.05, 0.075, -0.128), 0.0055, 0.004)
    lug = capsule(P, (0.076, 0.047, -0.055), (0.076, 0.05, -0.028), 0.0052)
    d = np.minimum(np.minimum(d, heel), np.minimum(on_hoop, lug))
    d = d - n
    return np.maximum(d, DECK_Y - 0.0004 - y)


# --------------------------------------------------------------------- straps

class Strap:
    """
    A band that lies on the boot. Its middle line is the cut of a plane through
    both bolts with the boot; every point is then pushed out to its height over
    the boot. `at(s, w, h)` places a point: s meters from the hinge, w across,
    h off the boot. `opened` moves points of the hinged half where it hangs
    when the boot is out.
    """

    def __init__(self, at, up, gap=0.003):
        self.gap = gap
        y0, z0 = at
        d = np.array([0, *up], float); d /= np.linalg.norm(d)
        o = np.array([0, y0, z0])
        th = np.linspace(0, np.pi, 400)
        c = o + d * 0.035
        D = np.outer(np.cos(th), [OUT, 0, 0]) + np.outer(np.sin(th), d)
        t = np.full(len(th), 0.02)
        for _ in range(80):
            t -= np.clip(boot(c + D * t[:, None]) - gap, -0.02, 0.02) * 0.7
        cap = np.array([OUT * 0.082, 0, 0]) + o
        pts = c + D * np.clip(t, 0, 0.13)[:, None]
        # Clear of the boot's side the band runs straight to its bolt.
        first = np.argmax(pts @ d - o @ d > 0.02)
        last = len(pts) - 1 - np.argmax((pts @ d - o @ d > 0.02)[::-1])
        pts = np.vstack([[cap], pts[first:last + 1], [[-cap[0], cap[1], cap[2]]]])
        seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
        self.len = seg[-1]
        self.s = np.linspace(0, self.len, 600)
        C = np.stack([np.interp(self.s, seg, pts[:, i]) for i in range(3)], 1)
        k = np.hanning(41); k /= k.sum()
        pad = lambda a: np.vstack([2 * a[0] - a[20:0:-1], a, 2 * a[-1] - a[-2:-22:-1]])
        self.C = np.stack([np.convolve(pad(C)[:, i], k, "valid") for i in range(3)], 1)
        self.T = np.gradient(self.C, self.s, axis=0); self.T /= np.linalg.norm(self.T, axis=1, keepdims=True)
        N = grad(boot, self.C)
        N = np.stack([np.convolve(pad(N)[:, i], k, "valid") for i in range(3)], 1)
        N -= self.T * (N * self.T).sum(1, keepdims=True)
        self.N = N / np.linalg.norm(N, axis=1, keepdims=True)
        self.B = np.cross(self.N, self.T)

    def _i(self, a, s):
        return np.stack([np.interp(s, self.s, a[:, i]) for i in range(3)], 1)

    def at(self, s, w, h):
        s, w, h = np.broadcast_arrays(np.asarray(s, float), w, h)
        C, B, N = self._i(self.C, s), self._i(self.B, s), self._i(self.N, s)
        Q = C + B * w[:, None]
        # Down onto the boot, but no further than its middle line stands from it.
        base = boot(C)
        for _ in range(4):
            Q = Q - N * np.clip(boot(Q) - base, -0.03, 0.03)[:, None] * 0.8
        return Q + N * h[:, None]

    def opened(self, P, side, reach):
        """P on the closed strap to where it hangs open. side +1: hinged at s = 0, else at the far end."""
        from mathutils import kdtree
        kd = kdtree.KDTree(len(self.C))
        for i, c in enumerate(self.C):
            kd.insert(c, i)
        kd.balance()
        j = np.array([kd.find(p)[1] for p in P])
        q = P - self.C[j]
        L = np.stack([(q * self.T[j]).sum(1), (q * self.B[j]).sum(1), (q * self.N[j]).sum(1)], 1)
        s = self.s[j] if side > 0 else self.len - self.s[j]
        # Leaning out more and more along its length, like a petal.
        g = np.linspace(0, 0.4, 400)
        ph = 0.12 + reach * (1 - np.exp(-g / 0.09))
        dirx = side * OUT
        T = np.stack([np.sin(ph) * dirx, np.cos(ph), np.full(len(g), -0.05)], 1); T /= np.linalg.norm(T, axis=1, keepdims=True)
        hinge = self.C[0] if side > 0 else self.C[-1]
        O = hinge + np.vstack([[0, 0, 0], np.cumsum(T[:-1], axis=0) * (g[1] - g[0])])
        N = np.stack([np.cos(ph) * dirx, -np.sin(ph), 0 * g], 1)
        N -= T * (N * T).sum(1, keepdims=True); N /= np.linalg.norm(N, axis=1, keepdims=True)
        T2 = T * side
        B = np.cross(N, T2)
        f = lambda A: np.stack([np.interp(s, g, A[:, i]) for i in range(3)], 1)
        return f(O) + f(T2) * L[:, :1] + f(B) * L[:, 1:2] + f(N) * L[:, 2:3], j


def band(strap, name, s0, s1, width, thick, ns, nw, relief=None, taper=0.0):
    """A closed ribbon between s0 and s1. width(s), thick(s, w) in meters; nw points across the outside."""
    s = np.linspace(s0, s1, ns)
    e = np.linspace(-1, 1, nw)
    ring_w = np.r_[e, e[::-1]]
    top = np.r_[np.ones(nw), np.zeros(nw)]
    n = len(ring_w)
    S = np.repeat(s, n); E = np.tile(ring_w, ns); U = np.tile(top, ns)
    hw = width(S) / 2
    # Rounded ends.
    k = np.clip(np.minimum(S - s0, s1 - S) / 0.012, 0, 1)
    hw = hw * (0.72 + 0.28 * np.sqrt(1 - (1 - k) ** 2))
    W = E * hw
    edge = np.sqrt(np.clip(1 - np.abs(E) ** 3.2, 0, 1))
    H = np.where(U > 0.5, thick(S, W) * (0.25 + 0.75 * edge), 0.0)
    if relief is not None:
        H = H + np.where(U > 0.5, relief(S, W) * edge, 0)
    P = strap.at(S, W, H)
    F = []
    for i in range(ns - 1):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            F.append([a, b, b + n, a + n])
    z = (ns - 1) * n
    for j in range(nw - 1):
        F.append([n - 1 - j, n - 2 - j, j + 1, j])
        F.append([z + j, z + j + 1, z + n - 2 - j, z + n - 1 - j])
    return mesh(name, P, F)


def on_strap(strap, o, s0):
    """Move a small part modeled at the origin (x along the strap, y off it, z across) onto the strap at s0."""
    m = o.data
    v = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3)[:, [0, 2, 1]]
    P = strap.at(s0 + v[:, 0], 0 * v[:, 0], v[:, 1]) + strap._i(strap.B, s0 + v[:, 0]) * v[:, 2:3]
    m.vertices.foreach_set("co", P[:, [0, 2, 1]].astype(np.float32).ravel())
    m.update()
    return o


def ratchet(P):
    """The buckle: a frame, a ribbed lever and the little spring catch."""
    x, y, z = P.T
    body = box(P, (0, 0.005, 0), (0.021, 0.005, 0.0155), 0.003)
    c, s = np.cos(0.24), np.sin(0.24)
    q = P - np.array([0.004, 0.0135, 0])
    Q = np.stack([c * q[:, 0] + s * q[:, 1], -s * q[:, 0] + c * q[:, 1], q[:, 2]], 1)
    lever = box(Q, (0.004, 0, 0), (0.024, 0.0042, 0.0125), 0.003)
    rib = np.abs(((Q[:, 0]) / 0.006) % 1 - 0.5) * 0.006
    lever = np.maximum(lever, -np.maximum(np.maximum(rib - 0.0013, np.maximum(0.002 - Q[:, 1], 0.003 - Q[:, 0])), -(lever + 0.0014)))
    pin = np.maximum(np.hypot(x + 0.013, y - 0.0125) - 0.0048, np.abs(z) - 0.0175)
    return smin(np.minimum(body, pin), lever, 0.002)
