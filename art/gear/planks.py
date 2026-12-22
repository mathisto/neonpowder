"""
Boards, skis and poles: shapes that are formulas, so they are written out as
light meshes directly. The board's frame: x across (the toe side of a regular
rider is +x), y up from the base at the contact points, z to the nose.

uv is meters on the piece: u across from the middle line, v along from the
middle, except on the sides, where v runs 0 at the base to 1 at the top.
"""
from npart import *

TOP, BASE, SIDE, STEEL = 0, 1, 2, 3
CHASSIS, PAD, METAL, ACCENT, STRAP, LADDER, SNOW = 4, 5, 6, 7, 8, 9, 10


def soft(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


class Plank:
    """
    length, waist and widths in meters. contact is how far from the middle the
    edge meets the snow, ahead and behind; kick how high each end rises.
    """

    def __init__(self, length, waist, wide, contact, kick, thick, camber=0.0, blunt=2.0, power=2.4, wide_tail=None, kick_tail=None, contact_tail=None):
        self.L, self.waist, self.blunt, self.power, self.thick, self.camber = length, waist, blunt, power, thick, camber
        self.wide = (wide, wide if wide_tail is None else wide_tail)
        self.con = (contact, contact if contact_tail is None else contact_tail)
        self.kick = (kick, kick if kick_tail is None else kick_tail)

    def _end(self, z, pair):
        return np.where(z >= 0, pair[0], pair[1])

    def half(self, z):
        """Half the width: a sidecut that meets the round tip without a corner."""
        a, c = np.abs(z), self._end(z, self.con)
        w = self.waist + (self._end(z, self.wide) - self.waist) * soft(a / c) ** 1.12
        t = np.clip((a - c) / (self.L / 2 - c), 0, 1)
        return w / 2 * np.sqrt(np.clip(1 - t ** self.power, 0, 1)) ** (2 / self.blunt)

    def base(self, z):
        a, c = np.abs(z), self._end(z, self.con)
        t = np.clip((a - c + 0.035) / (self.L / 2 - c + 0.035), 0, 1)
        return self.camber * (1 - np.clip(a / c, 0, 1) ** 2) ** 1.5 + self._end(z, self.kick) * t ** 1.85

    def body(self, z):
        """Thickness: full under the feet, thin at the ends."""
        return self.thick * (1 - 0.42 * soft((np.abs(z) - 0.38 * self.L / 1.56) / (0.36 * self.L / 1.56)))

    def stations(self, n):
        # Packed where the outline and the profile turn.
        s = np.linspace(-1, 1, n)
        z = np.sign(s) * (0.62 * np.abs(s) + 0.38 * (1 - (1 - np.abs(s)) ** 2.6)) * self.L / 2
        z[0] += 1e-5; z[-1] -= 1e-5
        return z

    def few(self, mid, tip):
        """A handful: `mid` between the contact points, `tip` round each end, spread evenly along the curve."""
        q = np.sin(np.arange(1, tip + 1) / tip * np.pi / 2)
        H = self.L / 2 - 1e-5
        return np.r_[-self.con[1] - (H - self.con[1]) * q[::-1], np.linspace(-self.con[1], self.con[0], mid), self.con[0] + (H - self.con[0]) * q]


def grid(rows, F, base, close):
    n = len(rows[0])
    for i in range(len(rows) - 1):
        for j in range(n if close else n - 1):
            a, b = base + i * n + j, base + i * n + (j + 1) % n
            F.append((a, b, b + n)); F.append((a, b + n, a + n))


class Bag:
    """Streams built by hand: position, normal, uv, slot, faces."""

    def __init__(self):
        self.p, self.n, self.t, self.s, self.f = [], [], [], [], []

    def add(self, P, N, T, slot, F):
        b = sum(len(a) for a in self.p)
        P = np.asarray(P, float); F = np.asarray(F, int)
        N = np.asarray(N, float) / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        # Every face wound to agree with its normals.
        g = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        # The kit's convention (see npart._outward and export): left-handed game frame.
        flip = (g * N[F].sum(1)).sum(1) > 0
        F = F.copy(); F[flip] = F[flip][:, ::-1]
        keep = np.linalg.norm(g, axis=1) > 1e-10
        self.p.append(P); self.n.append(N); self.t.append(np.asarray(T, float)); self.s.append(np.full(len(P), slot, float)); self.f.append(F[keep] + b)

    def strip(self, rows, normals, uvs, slot, close=False):
        """A sheet from a list of equally long rows of points."""
        F = []
        grid(rows, F, 0, close)
        self.add(np.vstack(rows), np.vstack(normals), np.vstack(uvs), slot, F)

    def smooth(self, rows, slot, uvs=None, close=False, out=None):
        """The same with normals worked out; `out(P)` points away from the solid."""
        R = np.array(rows, float)
        du = np.roll(R, -1, 1) - np.roll(R, 1, 1) if close else np.gradient(R, axis=1)
        dv = np.gradient(R, axis=0)
        N = np.cross(du, dv).reshape(-1, 3)
        P = R.reshape(-1, 3)
        if out is not None:
            N *= np.sign((N * out(P)).sum(1, keepdims=True) + 1e-12)
        F = []
        grid(rows, F, 0, close)
        self.add(P, N, np.vstack(uvs) if uvs is not None else P[:, [0, 2]], slot, F)

    def tube(self, pts, radii, k, slot, caps=(True, True), squash=(1, 1), axis=None, flat=False):
        """Round bar through points: k sides."""
        pts = np.asarray(pts, float); rows = []; nrm = []
        T = np.gradient(pts, axis=0) if len(pts) > 2 else np.repeat([pts[1] - pts[0]], 2, 0)
        a = np.array(axis if axis is not None else ([1, 0, 0] if abs(T[0][0]) < 0.7 * np.linalg.norm(T[0]) else [0, 0, 1]), float)
        th = np.arange(k) / k * 2 * np.pi
        for p, t, r in zip(pts, T, np.broadcast_to(radii, len(pts))):
            t = t / np.linalg.norm(t); x = a - t * (a @ t); x /= np.linalg.norm(x); y = np.cross(t, x)
            o = np.outer(np.cos(th) * squash[0], x) + np.outer(np.sin(th) * squash[1], y)
            rows.append(p + o * r); nrm.append(np.outer(np.cos(th) / squash[0], x) + np.outer(np.sin(th) / squash[1], y))
        # Shoulders tilt the normals where the bar swells.
        uv = [np.stack([th / (2 * np.pi), np.full(k, i / (len(pts) - 1))], 1) for i in range(len(pts))]
        self.strip(rows, nrm, uv, slot, close=True)
        for e, i, s in ((caps[0], 0, -1), (caps[1], -1, 1)):
            if e:
                t = T[i] / np.linalg.norm(T[i]) * s
                self.add(rows[i], np.repeat([t], k, 0), np.zeros((k, 2)), slot, [(0, j, j + 1) for j in range(1, k - 1)])

    def box(self, c, h, slot, rot=None, taper=1.0, skip=()):
        """`skip`: faces left out, as (axis, sign)."""
        c, h = np.asarray(c, float), np.asarray(h, float)
        R = np.eye(3) if rot is None else np.asarray(rot, float)
        for ax in range(3):
            for s in (-1, 1):
                if (ax, s) in skip:
                    continue
                u, v = [(1, 2), (2, 0), (0, 1)][ax]
                q = np.zeros((4, 3)); q[:, ax] = s
                q[:, u] = [-1, 1, 1, -1]; q[:, v] = [-1, -1, 1, 1]
                q[:, [0, 2]] *= np.where(q[:, 1:2] > 0, taper, 1)
                n = np.zeros(3); n[ax] = s
                self.add((q * h) @ R + c, np.repeat([n @ R], 4, 0), q[:, [u, v]] * 0.5 + 0.5, slot, [(0, 1, 2), (0, 2, 3)])

    def streams(self, **extra):
        P = np.vstack(self.p)
        out = {"position": P, "normal": np.vstack(self.n), "uv": np.vstack(self.t), "slot": np.concatenate(self.s), "index": np.concatenate(self.f).ravel()}
        out.update({k: np.broadcast_to(np.asarray(v, float), (len(P), *np.shape(v))) for k, v in extra.items()})
        return out


def full_plank(k, n, across=6):
    """The player's board: base, steel edge, sidewall, rounded topsheet with a low crown."""
    b = Bag()
    z = k.stations(n)
    hw, y0, th = k.half(z), k.base(z), k.body(z)
    e = 1e-4
    sl = (k.base(z + e) - k.base(z - e)) / (2 * e)      # how the profile climbs
    ol = (k.half(np.clip(z + e, -k.L / 2, k.L / 2)) - k.half(np.clip(z - e, -k.L / 2, k.L / 2))) / (2 * e)
    ol = np.clip(ol, -40, 40)
    up = np.stack([0 * z, np.ones(n), -sl], 1); up /= np.linalg.norm(up, axis=1, keepdims=True)
    steel_w, steel_h, r = 0.0026, 0.0024, 0.0032

    def row(x, y):
        return np.stack([x, y, z], 1)

    def sheet(cols, slot, normal, uv):
        """cols: list of (x, y) arrays along z."""
        self_rows = [row(x, y) for x, y in cols]
        P = np.stack(self_rows, 1)      # (n, m, 3)
        F = []; m = len(cols)
        grid(P, F, 0, False)
        b.add(P.reshape(-1, 3), normal.reshape(-1, 3), uv(P).reshape(-1, 2), slot, F)

    flat = lambda P: P[..., [0, 2]]
    # Base.
    f = np.linspace(-1, 1, 5)
    inner = np.maximum(hw - steel_w, 0)
    sheet([(inner * q, y0) for q in f], BASE, np.repeat(-up[:, None], 5, 1), flat)
    for s in (-1, 1):
        side = np.stack([s * np.ones(n), 0 * z, -ol * np.ones(n)], 1); side /= np.linalg.norm(side, axis=1, keepdims=True)
        # Steel: a flat under the edge and its face, just proud of the sidewall.
        sheet([(s * inner, y0), (s * hw, y0)], STEEL, np.repeat(-up[:, None], 2, 1), flat)
        sheet([(s * hw, y0), (s * hw, y0 + steel_h)], STEEL, np.repeat(side[:, None], 2, 1), lambda P: np.stack([P[..., 2], (P[..., 1] - y0[:, None]) / th[:, None]], -1))
        in1, in2 = np.maximum(hw - 0.0008, 0), np.maximum(hw - 0.0026, 0)
        sheet([(s * hw, y0 + steel_h), (s * in1, y0 + steel_h), (s * in2, y0 + th - r)], SIDE, np.repeat((side + 0.16 * up)[:, None], 3, 1),
              lambda P: np.stack([P[..., 2], (P[..., 1] - y0[:, None]) / th[:, None]], -1))
        # The rolled lip of the topsheet.
        in3 = np.maximum(in2 - r, 0)
        a = np.array([0, 0.5, 1]) * np.pi / 2
        sheet([(s * (in3 + (in2 - in3) * np.cos(q)), y0 + th - r + r * np.sin(q)) for q in a], TOP,
              np.stack([side * np.cos(q) + up * np.sin(q) for q in a], 1), flat)
    in3 = np.maximum(hw - 0.0026 - r, 0)
    g = np.linspace(-1, 1, across + 1)
    crown = 0.0022 * np.clip(hw / 0.13, 0, 1)
    nx = 2 * crown[:, None] * g / np.maximum(in3[:, None], 0.02)
    N = up[:, None] + np.stack([nx, 0 * nx, 0 * nx], -1)
    sheet([(in3 * q, y0 + th + crown * (1 - q * q)) for q in g], TOP, N, flat)
    return b


def light_plank(b, k, n, cx=0.0, far=False, uvx=1.0):
    """The same board or ski for the crowd: a closed ring of six points, or three sides from far away."""
    z = k.few(*n); n = len(z)
    hw, y0, th = k.half(z), k.base(z), k.body(z)
    hw = np.maximum(hw, 0.0015)
    sl = np.gradient(y0, z)
    up = np.stack([0 * z, np.ones(n), -sl], 1); up /= np.linalg.norm(up, axis=1, keepdims=True)
    ol = np.clip(np.gradient(hw, z), -4, 4)
    row = lambda x, y: np.stack([cx + x, y, z], 1)
    top = np.maximum(hw - (0 if far else 0.007), 0.0007)

    def sheet(cols, slot, normals, uv):
        P = np.stack([row(x, y) for x, y in cols], 1); F = []
        grid(P, F, 0, False)
        b.add(P.reshape(-1, 3), np.stack(normals, 1).reshape(-1, 3), uv(P).reshape(-1, 2), slot, F)

    flat = lambda P: np.stack([(P[..., 0] - cx) * uvx, P[..., 2]], -1)
    sheet([(-top, y0 + th), (top, y0 + th)], TOP, [up, up], flat)
    if not far:
        sheet([(-hw, y0), (hw, y0)], BASE, [-up, -up], flat)
    for s in (-1, 1):
        side = np.stack([s * np.ones(n), 0 * z, -ol], 1); side /= np.linalg.norm(side, axis=1, keepdims=True)
        v = lambda P: np.stack([P[..., 2], (P[..., 1] - y0[:, None]) / th[:, None]], -1)
        if far:
            sheet([(s * hw, y0), (s * hw, y0 + th)], SIDE, [side, side], v)
        else:
            sheet([(s * hw, y0), (s * hw, y0 + th * 0.62)], SIDE, [side, side], v)
            sheet([(s * hw, y0 + th * 0.62), (s * top, y0 + th)], TOP, [side + up * 0.6, up + side * 0.5], flat)
    return b


BOARD = Plank(1.56, 0.254, 0.302, 0.575, 0.075, 0.0165, camber=0.004, blunt=2.15, power=2.3)
SKI = Plank(1.72, 0.090, 0.124, 0.66, 0.095, 0.0165, camber=0.004, blunt=2.1, power=2.2, wide_tail=0.114, kick_tail=0.055, contact_tail=0.71)


def crowd_binding(b, z0, mirror, yaw, y_deck):
    """A binding in 190 triangles: tray, highback, two straps with buckles, toe ramp."""
    q = Bag()
    q.box((0, -0.018, 0.0), (0.074, 0.008, 0.132), CHASSIS)
    for s in (-1, 1):
        q.box((s * 0.075, 0.008, -0.03), (0.0045, 0.028, 0.075), CHASSIS)
    # Highback.
    a = np.linspace(-1, 1, 6)
    rows = []
    for y, w, zz in ((0.0, 0.8, -0.128), (0.06, 1.0, -0.134), (0.15, 0.86, -0.125), (0.215, 0.76, -0.116), (0.245, 0.45, -0.111)):
        th = a * w * 1.22
        R = 0.083
        rows.append(np.stack([np.sin(th) * R, y + 0.02 - 0.012 * a * a, zz + R - np.cos(th) * R], 1))
    away = lambda P: np.stack([P[:, 0], 0 * P[:, 0], P[:, 2] + 0.045], 1)
    q.smooth(rows, ACCENT, out=away)
    inner = [r * [0.93, 1, 1] + [0, 0, 0.007] for r in rows]
    q.smooth(inner, PAD, out=lambda P: -away(P))
    # Straps: arcs over the boot.
    for (y, z), top, w, k in (((0.03, -0.024), (0.148, 0.047), 0.033, 7), ((0.016, 0.105), (0.106, 0.150), 0.024, 7)):
        t = np.linspace(0, np.pi, k)
        mid = np.stack([np.cos(t) * 0.081 * (1 - 0.12 * np.sin(t)), y + (top[0] - y) * np.sin(t) ** 0.75, z + (top[1] - z) * np.sin(t)], 1)
        d = np.array([0, top[1] - z, -(top[0] - y)]); d /= np.linalg.norm(d)
        wide = (w * (0.35 + 0.65 * np.sin(t) ** 0.6))[:, None] * -d
        o = np.stack([np.cos(t), np.sin(t) * 0.9, np.sin(t) * 0.45], 1) * 0.007
        q.smooth([mid - wide, mid + o - wide * 0.8, mid + o + wide * 0.8, mid + wide], STRAP, out=lambda P: P - [0, 0.03, z])
        i = k - 2
        q.box(mid[i] + o[i] * 1.6, (0.006, 0.02, 0.012), METAL)
    c, s = np.cos(yaw), np.sin(yaw)
    # The boot's middle is 0.035 ahead of the ankle; its toes point across the board, to +x.
    for P, N, T, S, F in zip(q.p, q.n, q.t, q.s, q.f):
        F = F - F.min() if len(F) else F
        def turn(V, move):
            x, y, zz = V[:, 0] * (-1 if mirror else 1), V[:, 1], V[:, 2] - (0.035 if move else 0)
            # Boot axes in the board's frame: z (toe) -> (cos, sin) in (x, z); x (right) -> (sin, -cos).
            return np.stack([zz * c + x * s, y, zz * s - x * c], 1) + ([0, y_deck, z0] if move else 0)
        b.add(turn(P, True), turn(N, False), T, S[0], F)


def tris(b):
    return sum(len(f) for f in b.f)


def crowd_board(far):
    b = Bag()
    light_plank(b, BOARD, (2, 3) if far else (5, 5), far=far)
    y = BOARD.camber + BOARD.thick + 0.026
    for z0, m in ((0.25, False), (-0.25, True)):
        yaw = 0.21 * (1 if z0 > 0 else -1)
        if far:
            b.box((-0.125, y + 0.09, z0 - 0.02), (0.012, 0.11, 0.06), ACCENT, skip=((1, -1), (1, 1)))
        else:
            crowd_binding(b, z0, m, yaw, y)
    return b


def crowd_ski(far):
    """One ski, drawn twice; the outside is +x."""
    b = Bag()
    light_plank(b, SKI, (2, 2) if far else (5, 4), far=far)
    y = SKI.camber + SKI.thick
    if far:
        b.box((0, y + 0.018, 0.0), (0.03, 0.018, 0.17), CHASSIS, skip=((1, -1), (2, -1), (2, 1)))
        return b
    # Toe piece: a wedge with two wings. Heel piece: a tall housing with its lever. The brake between.
    b.box((0, y + 0.008, 0.21), (0.030, 0.008, 0.055), CHASSIS)
    b.box((0, y + 0.032, 0.222), (0.024, 0.018, 0.03), ACCENT, taper=0.72)
    for s in (-1, 1):
        b.box((s * 0.026, y + 0.034, 0.19), (0.007, 0.009, 0.016), CHASSIS, rot=[[1, 0, -0.35 * s], [0, 1, 0], [0.35 * s, 0, 1]])
    b.box((0, y + 0.008, -0.17), (0.029, 0.008, 0.07), CHASSIS)
    b.box((0, y + 0.036, -0.165), (0.023, 0.024, 0.028), ACCENT, taper=0.8)
    b.box((0, y + 0.058, -0.2), (0.012, 0.005, 0.034), METAL, rot=[[1, 0, 0], [0, 0.88, 0.47], [0, -0.47, 0.88]])
    for s in (-1, 1):
        b.tube([(s * 0.047, y + 0.012, -0.06), (s * 0.05, y - 0.004, -0.13)], 0.004, 4, METAL)
    return b


GRIP_TOP, POLE = 0.075, 1.1


def crowd_pole(far):
    """Hand at the origin, shaft down -y, the palm side +z."""
    b = Bag()
    tip = -POLE + 0.05
    if far:
        b.tube([(0, 0.05, 0), (0, tip, 0)], [0.012, 0.009], 3, SIDE, caps=(False, False))
        b.tube([(0, GRIP_TOP, 0), (0, -0.06, 0)], [0.02, 0.017], 4, CHASSIS, caps=(True, False))
        b.box((0, tip + 0.09, 0), (0.042, 0.005, 0.042), ACCENT)
        return b
    # A grip with a head, a waist and finger swells.
    y = np.array([GRIP_TOP, 0.068, 0.05, 0.03, 0.0, -0.03, -0.058, -0.068])
    r = np.array([0.010, 0.0215, 0.0225, 0.0165, 0.0185, 0.0168, 0.0195, 0.012])
    b.tube(np.stack([0 * y, y, 0.004 * np.sin((y + 0.07) * 30)], 1), r, 7, CHASSIS, axis=(1, 0, 0), squash=(0.88, 1.08))
    b.tube([(0, -0.06, 0), (0, -0.30, 0)], [0.0088, 0.0086], 6, ACCENT, caps=(False, False), axis=(1, 0, 0))
    b.tube([(0, -0.30, 0), (0, tip + 0.075, 0)], [0.0086, 0.0062], 6, SIDE, caps=(False, False), axis=(1, 0, 0))
    b.tube([(0, tip + 0.075, 0), (0, tip + 0.02, 0), (0, tip, 0)], [0.0062, 0.0052, 0.0015], 5, METAL, caps=(False, True), axis=(1, 0, 0))
    # The basket: a shallow cup with a notched rim.
    k = 12
    th = np.arange(k) / k * 2 * np.pi
    R = np.where(np.arange(k) % 3 == 0, 0.034, 0.048)
    ring = lambda q, y: np.stack([np.cos(th) * R * q, np.full(k, y), np.sin(th) * R * q], 1)
    hub = np.stack([np.cos(th) * 0.009, np.full(k, tip + 0.105), np.sin(th) * 0.009], 1)
    b.smooth([hub, ring(1, tip + 0.086)], ACCENT, close=True, out=lambda P: np.tile([0, 1.0, 0], (len(P), 1)))
    b.smooth([hub, ring(1, tip + 0.083)], CHASSIS, close=True, out=lambda P: np.tile([0, -1.0, 0], (len(P), 1)))
    # The strap: a loop that hangs over the back of the hand.
    t = np.linspace(0, 1, 9)
    a = t * 2 * np.pi
    mid = np.stack([0.030 * np.sin(a), 0.058 - 0.062 * (1 - np.cos(a)) / 2, 0.012 + 0.052 * (1 - np.cos(a)) / 2], 1)
    for d in (1, -1):
        b.smooth([mid - [0.0, 0.009, 0.004], mid + [0.0, 0.009, 0.004]], STRAP, out=lambda P, d=d: d * (P - [0, 0.03, 0.035]))
    return b
