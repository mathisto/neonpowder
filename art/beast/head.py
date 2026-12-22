"""
The Drifthound's head, in its own space: the origin is where it turns on the
neck, z runs down the muzzle, and the jaw hangs open by shape.GAPE about its
hinge. `skull` and `jaw` are kept apart so the build can tell which bone moves
what.

The face is thin black hide drawn over bone, worn and torn through to it along
the nose, over one eye and on one cheek. The lips are drawn back for good, with
the gums and the roots of the teeth bare.
"""
import numpy as np
from npart import sphere, ellipsoid, capsule, box, smin, smax, scut
from shape import noise, step, bump, path, rotx, tilted, GAPE

HINGE = np.array([0, -0.09, 0.16])
_R = rotx(GAPE)


def to_jaw(P):
    """Head space to the jaw's own space, the jaw shut."""
    return (P - HINGE) @ _R


def from_jaw(Q):
    return np.asarray(Q) @ _R.T + HINGE


def mirrored(P):
    L = P.copy()
    L[:, 0] = np.abs(L[:, 0])
    return L


def _loft(P, zs, ws, tops, bots, p=2.5):
    """A body along z with its half width, top and bottom given at stations."""
    z = P[:, 2]
    w, t, b = np.interp(z, zs, ws), np.interp(z, zs, tops), np.interp(z, zs, bots)
    c, h = (t + b) / 2, (t - b) / 2
    q = (np.abs(P[:, 0] / w) ** p + np.abs((P[:, 1] - c) / h) ** p) ** (1 / p)
    d = (q - 1) * np.minimum(w, h)
    return np.maximum(d, np.maximum(zs[0] - z, z - zs[-1]))


# ------------------------------------------------------- what is torn open

def wounds(P):
    """Distance to the edge of each bare patch, negative inside; ragged."""
    n = (noise(P, 55, 11) - 0.5) * 0.024 + (noise(P, 150, 12) - 0.5) * 0.008
    x, y, z = P.T
    nose = box(P, (0.004, 0.11, 0.535), (0.030, 0.08, 0.120), 0.03) + n
    brow = tilted(P, (-0.128, 0.190, 0.365), (0.066, 0.05, 0.046), 0.2, -0.2) + n
    cheek = tilted(P, (0.205, 0.030, 0.240), (0.06, 0.030, 0.075), 0.0, 0.2) + n
    return {"nose": nose, "brow": brow, "cheek": cheek}


def bare(P):
    return np.minimum.reduce(list(wounds(P).values()))


def slashes(P):
    """Three old claw marks down the left of the face, over the eye."""
    return np.minimum.reduce([
        path(P, [(0.035, 0.215, 0.27 + o), (0.095, 0.185, 0.37 + o), (0.125, 0.03, 0.45 + o), (0.12, -0.02, 0.47 + o)], [0.004, 0.0085, 0.008, 0.003])
        for o in (0.0, 0.043, 0.082)])


MUZZLE_Z = [0.22, 0.32, 0.40, 0.50, 0.58, 0.655, 0.72, 0.775, 0.80]
MUZZLE_W = [0.165, 0.142, 0.122, 0.106, 0.100, 0.107, 0.094, 0.066, 0.045]


def muzzle_w(z):
    return np.interp(z, MUZZLE_Z, MUZZLE_W)


def lip_y(z, side=1):
    """The upper lip's edge: dragged up over the canine and at the corner."""
    return -0.040 + 0.020 * bump(z, 0.665, 0.05) + 0.014 * bump(z, 0.42, 0.06) + 0.007 * np.sin(z * 57 + side * 1.3)


def skull(P):
    x, y, z = P.T
    L = mirrored(P)
    d = ellipsoid(P, (0, 0.075, 0.02), (0.158, 0.145, 0.22))
    d = smin(d, capsule(P, (0, 0.205, -0.14), (0, 0.185, 0.26), 0.026, 0.03), 0.05)
    d = smin(d, ellipsoid(P, (0, 0.118, 0.27), (0.165, 0.080, 0.17)), 0.05)
    d = smin(d, ellipsoid(L, (0.128, 0.075, 0.07), (0.080, 0.115, 0.17)), 0.05)
    # Muzzle.
    m = _loft(P, MUZZLE_Z, MUZZLE_W, [0.185, 0.168, 0.148, 0.127, 0.112, 0.103, 0.093, 0.075, 0.058], [-0.066, -0.066, -0.066, -0.066, -0.066, -0.066, -0.060, -0.046, -0.030])
    side = np.sign(x)
    lip = lip_y(z, side)
    m = m + 0.013 * (1 - step(-0.012, 0.0, y - lip))
    # The roots of the teeth push the gum out.
    m = m - 0.005 * (1 - step(-0.012, 0.0, y - lip)) * np.abs(np.sin((z - 0.04) * np.pi / 0.052))
    d = smin(d, m, 0.045)
    # Snarl: folds of hide packed up behind the nose and beside it.
    s = (z + y * 0.55) / 0.031
    fold = 1 - np.abs((s - np.floor(s)) - 0.5) * 2
    d = d - 0.0085 * fold ** 1.4 * step(0.45, 0.50, z) * (1 - step(0.68, 0.73, z)) * step(-0.02, 0.01, y) * (1 - step(0.075, 0.105, y)) * step(0.045, 0.075, np.abs(x))
    # Cheekbones, flaring; the brow, a shelf over the eyes.
    d = smin(d, path(L, [(0.105, 0.020, 0.44), (0.180, 0.024, 0.31), (0.216, 0.036, 0.17), (0.165, 0.030, -0.02)], [0.024, 0.036, 0.040, 0.050], 0.02), 0.045)
    d = smin(d, path(L, [(0.030, 0.132, 0.462), (0.108, 0.170, 0.408), (0.186, 0.168, 0.300), (0.200, 0.085, 0.215)], [0.028, 0.040, 0.040, 0.028], 0.02), 0.042)
    # Temples sunk behind the brow.
    d = scut(d, tilted(L, (0.235, 0.120, 0.13), (0.045, 0.05, 0.10), 0.1), 0.05)
    # Eyes: deep, close to the front, with a lower lid like a welt.
    d = scut(d, tilted(L, (0.128, 0.098, 0.412), (0.058, 0.034, 0.062), 0.0, 0.34), 0.012)
    d = smin(d, sphere(L, (0.108, 0.094, 0.362), 0.040), 0.006)
    d = smin(d, path(L, [(0.066, 0.060, 0.446), (0.112, 0.058, 0.424), (0.168, 0.084, 0.352)], [0.010, 0.014, 0.012]), 0.012)
    # Nose, split at the front, nostrils flared to the sides.
    d = smin(d, ellipsoid(P, (0, 0.054, 0.785), (0.054, 0.036, 0.042)), 0.012)
    d = smin(d, ellipsoid(L, (0.036, 0.040, 0.778), (0.024, 0.026, 0.034)), 0.010)
    d = scut(d, path(L, [(0.022, 0.044, 0.835), (0.034, 0.042, 0.795), (0.058, 0.052, 0.768)], [0.013, 0.013, 0.008]), 0.006)
    d = scut(d, capsule(P, (0, 0.03, 0.832), (0, -0.04, 0.80), 0.004), 0.006)
    # Lip: a torn roll along the edge.
    zz = np.linspace(0.27, 0.775, 13)
    for sd in (1, -1):
        r = 0.0105 + 0.004 * np.sin(zz * 61 + sd)
        r[-1] *= 0.7
        d = smin(d, path(P, [(sd * (muzzle_w(q) - 0.002), lip_y(q, sd) + 0.004, q) for q in zz], r), 0.010)
    # Notches torn out of it.
    for c, r in (((0.112, -0.030, 0.545), 0.022), ((-0.120, -0.028, 0.385), 0.026), ((-0.104, -0.026, 0.62), 0.015)):
        d = scut(d, sphere(P, c, r) + 0.5 * np.maximum(0, r * 0.4 - np.abs(P[:, 1] - c[1])), 0.006)
    # The roof of the mouth, ridged.
    roof = capsule(P, (0, -0.082, 0.18), (0, -0.074, 0.705), 0.078, 0.046)
    d = scut(d, roof - 0.004 * np.abs(np.sin(z * np.pi / 0.026)), 0.012)
    # Scars, then the bare bone.
    g = slashes(P)
    d = scut(d, g, 0.007)
    d = d - 0.004 * bump(g, 0.011, 0.006)
    w = bare(P)
    inside = step(0.002, -0.006, w)
    d = d + 0.009 * inside - 0.006 * bump(w, 0.007, 0.006)
    d = d + 0.0025 * inside * (noise(P, (90, 90, 20), 21) > 0.62) + 0.004 * inside * bump(x, 0.004, 0.0022) * step(0.4, 0.44, z)
    # Ears, laid back, thin, notched.
    for sd, long, notch in ((1, 0.20, 0.45), (-1, 0.155, 0.78)):
        d = np.minimum(d, 1e3) if False else smin(d, _ear(P, sd, long, notch), 0.012)
    # Sockets of the horns: hide split and pushed up round the ice.
    h = sphere(L, (0.105, 0.165, 0.14), 0.082)
    d = smin(d, h, 0.05)
    a = np.arctan2(L[:, 0] - 0.105, L[:, 2] - 0.14)
    d = d + 0.009 * bump(np.abs((a * 3.5 / np.pi) % 1 - 0.5), 0, 0.07) * (1 - step(0.02, 0.055, np.abs(h)))
    return d


def _ear(P, side, long, notch):
    base = np.array([side * 0.170, 0.150, 0.055])
    axis = np.array([side * 0.50, 0.30, -0.81])
    axis /= np.linalg.norm(axis)
    out = np.cross(axis, [0, 1, 0]) * side
    out /= np.linalg.norm(out)
    face = np.cross(axis, out)
    q = P - base
    u, v, w = q @ axis, q @ out, q @ face
    t = np.clip(u / long, 0, 1)
    half = 0.052 * np.sqrt(np.maximum(1 - t ** 1.6, 0.0)) * (0.75 + 0.6 * t) + 0.004
    cup = w - 2.4 * v * v
    d = np.maximum(np.maximum(np.abs(v) - half, np.abs(cup) - (0.013 - 0.006 * t)), np.maximum(-u - 0.02, u - long))
    d = scut(d, sphere(P, base + axis * long * notch + out * 0.05, 0.028), 0.006)
    return scut(d, sphere(P, base + axis * long * (notch - 0.33) - out * 0.055, 0.020), 0.006)


JAW_Z = [-0.06, 0.02, 0.12, 0.22, 0.34, 0.46, 0.53, 0.575]
JAW_W = [0.085, 0.118, 0.122, 0.104, 0.086, 0.082, 0.068, 0.040]


def jaw_w(z):
    return np.interp(z, JAW_Z, JAW_W)


def low_lip_y(z, side=1):
    return -0.024 - 0.010 * bump(z, 0.42, 0.06) + 0.006 * np.sin(z * 71 + side * 2.1)


def jaw(P):
    """The lower jaw, from head space."""
    Q = to_jaw(P)
    x, y, z = Q.T
    L = mirrored(Q)
    d = _loft(Q, JAW_Z, JAW_W, [0.02, 0.008, 0.002, 0.0, 0.0, 0.004, 0.004, -0.004], [-0.130, -0.138, -0.122, -0.106, -0.096, -0.094, -0.084, -0.06], 2.3)
    side = np.sign(x)
    up = step(-0.010, 0.0, y - low_lip_y(z, side))
    d = d + 0.012 * up - 0.005 * up * np.abs(np.sin((z + 0.01) * np.pi / 0.050))
    d = smin(d, sphere(L, (0.098, -0.105, -0.01), 0.040), 0.03)
    d = smin(d, ellipsoid(Q, (0, -0.062, 0.525), (0.056, 0.050, 0.050)), 0.02)
    # Under the chin: two cords and loose hide between.
    d = smin(d, capsule(L, (0.045, -0.105, 0.02), (0.030, -0.075, 0.42), 0.022, 0.014), 0.02)
    d = scut(d, capsule(Q, (0, 0.042, 0.02), (0, 0.022, 0.50), 0.072, 0.034), 0.014)
    zz = np.linspace(0.12, 0.555, 11)
    for sd in (1, -1):
        r = 0.0095 + 0.0035 * np.sin(zz * 53 + sd * 2)
        d = smin(d, path(Q, [(sd * jaw_w(q), low_lip_y(q, sd) - 0.004, q) for q in zz], r), 0.010)
    d = scut(d, sphere(Q, (0.088, -0.030, 0.30), 0.020), 0.006)
    d = scut(d, sphere(Q, (-0.085, -0.028, 0.43), 0.017), 0.006)
    return d


def tongue(P):
    Q = to_jaw(P)
    pts = np.array([(0, -0.020, 0.06), (0, 0.004, 0.20), (0.006, 0.016, 0.33), (0.020, 0.008, 0.45), (0.040, -0.004, 0.545)])
    q = Q.copy()
    c = np.stack([np.interp(q[:, 2], pts[:, 2], pts[:, k]) for k in (0, 1)], 1)
    q[:, 0] -= c[:, 0]
    q[:, 1] -= c[:, 1]
    w = np.interp(q[:, 2], [0.02, 0.10, 0.35, 0.50, 0.575], [0.05, 0.056, 0.050, 0.042, 0.012])
    h = 0.018
    e = np.sqrt((q[:, 0] / w) ** 2 + ((q[:, 1] - 0.10 * np.abs(q[:, 0])) / h) ** 2)
    d = (e - 1) * h * 0.8
    d = np.maximum(d, np.maximum(0.03 - q[:, 2], q[:, 2] - 0.575))
    d = d + 0.005 * bump(q[:, 0], 0, 0.006) * (q[:, 1] > 0)
    return d - 0.0015 * noise(Q, 130, 31)


def cheek(P):
    """Hide and sinew stretched from the corner of one lip to the other, torn into strands."""
    L = mirrored(P)
    # The fan between the two gum lines, from the hinge out.
    v = L[:, 1:] - HINGE[1:]
    r = np.hypot(v[:, 0], v[:, 1])
    a = np.arctan2(-v[:, 0], v[:, 1])
    f = np.clip(a / GAPE, -0.5, 1.3)
    k = np.clip((a + 0.25) / (GAPE + 0.25), 0, 1)
    x0 = (1 - k) * (muzzle_w(L[:, 2]) - 0.012) + k * 0.108
    sag = 0.022 * np.sin(np.clip(f, 0, 1) * np.pi) * step(0.05, 0.16, r)
    sheet = np.abs(L[:, 0] - x0 + sag) - 0.0065
    # Free edge drawn in, ragged.
    n = noise(P, (60, 60, 60), 41)
    edge = r - (0.205 - 0.085 * np.sin(np.clip(f, 0, 1) * np.pi) + 0.018 * (n - 0.5))
    d = np.maximum(np.maximum(sheet, edge), np.maximum(-(a + 0.40) * r, (a - GAPE - 0.12) * r))
    for r0, wd, sd in ((0.098, 0.010, 1), (0.072, 0.007, 0), (0.118, 0.006, 0)):
        slit = np.maximum(np.abs(r - r0 - 0.010 * np.sin(f * 5 + sd)) - wd * np.sin(np.clip(f, 0.0, 1) * np.pi), 0.03 - r)
        d = scut(d, np.where((P[:, 0] > 0) | (sd == 1), slit, 1.0), 0.004)
    return d


def flesh(P):
    """What fills the back of the mouth and hangs under it."""
    L = mirrored(P)
    d = ellipsoid(P, (0, -0.085, 0.055), (0.112, 0.115, 0.125))
    # The chewing muscle, over the hinge.
    d = smin(d, path(L, [(0.205, 0.02, 0.17), (0.165, -0.09, 0.075), (0.120, -0.20, 0.065)], [0.034, 0.060, 0.034], 0.02), 0.03)
    d = smin(d, capsule(P, (0, -0.17, 0.10), (0, -0.14, -0.16), 0.062, 0.12), 0.05)
    # Down the throat.
    return scut(d, capsule(P, (0, -0.095, 0.24), (0, -0.115, 0.03), 0.055, 0.030), 0.02)


def head(P):
    d = smin(skull(P), flesh(P), 0.022)
    d = smin(d, jaw(P), 0.016)
    d = smin(d, cheek(P), 0.010)
    d = np.minimum(d, tongue(P))
    return d - 0.0022 * (noise(P, (120, 120, 60), 51) - 0.5) - 0.0035 * (noise(P, 38, 52) - 0.5)


# ---------------------------------------------------------------- teeth etc.

def teeth():
    """[(root, tip, bend, radius, bone, age)]: the bend is how far the middle bows out."""
    r = np.random.default_rng(5)
    out = []
    for sd in (1, -1):
        for i, x in enumerate((0.013, 0.036, 0.058)):
            z = 0.772 - 0.016 * i
            out.append(((sd * x, -0.040, z), (sd * (x * 1.12 + r.normal(0, 0.004)), -0.098 - 0.014 * i, z + 0.010), (0, 0, 0.007), 0.0125, "head"))
        k = 0.185 if sd > 0 else 0.150
        out.append(((sd * 0.086, -0.022, 0.672), (sd * 0.098, -0.030 - k, 0.640), (sd * 0.012, 0, 0.020), 0.0265, "head"))
        for i in range(8):
            z = 0.603 - i * 0.046
            l = [0.078, 0.112, 0.088, 0.120, 0.082, 0.096, 0.066, 0.048][i] * r.uniform(0.75, 1.2)
            if (i, sd) in ((2, -1), (5, 1)):
                l *= 0.45
            x = muzzle_w(z) - 0.016
            out.append(((sd * x, -0.038, z), (sd * (x + r.normal(0.004, 0.008)), -0.046 - l, z - 0.012 + r.normal(0, 0.012)), (sd * 0.005, 0, 0.004), 0.0155 + 0.05 * l, "head"))
        # A second row coming in behind the first.
        for i in range(4):
            z = 0.58 - i * 0.083 + r.normal(0, 0.008)
            x = muzzle_w(z) - 0.040
            out.append(((sd * x, -0.046, z), (sd * (x - 0.012), -0.080 - 0.02 * r.random(), z - 0.012), (0, 0, 0), 0.009, "head"))
        for i, x in enumerate((0.012, 0.032)):
            z = 0.556 - 0.012 * i
            out.append(((sd * x, -0.012, z), (sd * (x * 1.2 + r.normal(0, 0.003)), 0.040, z + 0.012), (0, 0, 0.004), 0.0105, "jaw"))
        k = 0.150 if sd < 0 else 0.132
        out.append(((sd * 0.058, -0.024, 0.515), (sd * 0.078, k, 0.530), (sd * 0.012, 0, 0.018), 0.0235, "jaw"))
        for i in range(8):
            z = 0.452 - i * 0.043
            l = [0.055, 0.070, 0.092, 0.074, 0.098, 0.070, 0.060, 0.042][i] * r.uniform(0.8, 1.2)
            if (i, sd) in ((3, 1), (1, -1)):
                l *= 0.4
            x = jaw_w(z) - 0.014
            out.append(((sd * x, -0.016, z), (sd * (x + r.normal(0.006, 0.007)), l, z - 0.004 + r.normal(0, 0.010)), (sd * 0.004, 0, 0.004), 0.0140 + 0.05 * l, "jaw"))
    return out


EYES = [((s * 0.111, 0.093, 0.368), 0.0375) for s in (1, -1)]
HORNS = [[(0.105, 0.19, 0.13), (0.165, 0.31, 0.03), (0.255, 0.41, -0.13), (0.330, 0.50, -0.31), (0.360, 0.64, -0.46), (0.345, 0.80, -0.55)], [0.070, 0.062, 0.051, 0.038, 0.023, 0.002]]
