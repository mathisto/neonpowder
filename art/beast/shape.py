"""
The Drifthound's anatomy, as distance fields in root space (the game's frame:
x left is +, y up from the snow, z ahead; meters), standing.

A winter predator that is starving: all shoulder, hump and jaw in front, ribs
and hips showing behind. The joints are the rig's (JOINTS goes into the model
file and features/hunt/houndBody.js poses from it), so the mouth and the paws
are where the kill expects them.
"""
import numpy as np
from npart import sphere, ellipsoid, capsule, box, smin, smax, scut, union

MID = 1.34
HEAD = np.array([0, 1.56, 1.44])
JAW = HEAD + [0, -0.09, 0.16]
#: The mouth is sculpted this far open, so that lips and cheeks have room.
GAPE = 0.62

JOINTS = {
    "neck": [0, 1.54, 0.92], "head": HEAD.tolist(), "jaw": JAW.tolist(),
    "blade": [0.20, 1.93, 0.36], "shoulder": [0.40, 1.29, 0.62], "elbow": [0.445, 0.765, 0.47], "wrist": [0.36, 0.13, 0.72],
    "hip": [0.30, 1.26, -0.72], "knee": [0.345, 0.80, -0.47], "hock": [0.29, 0.45, -0.98], "ball": [0.30, 0.09, -0.72],
    "tail": [0, 1.42, -1.02], "toe": [0.36, 0.055, 0.845],
}
J = {k: np.array(v, float) for k, v in JOINTS.items()}


# ------------------------------------------------------------------- noise

def _hash(i, j, k, s):
    n = (i * 73856093) ^ (j * 19349663) ^ (k * 83492791) ^ (s * 2654435)
    n = (n ^ (n >> 13)) * 1274126177
    return ((n ^ (n >> 16)) & 0xFFFFFF) / 0xFFFFFF


def noise(P, f, seed=0):
    """Smooth value noise, 0..1. `f` is cells per meter, a number or one per axis."""
    q = P * np.asarray(f, float) + 1000.0
    i = np.floor(q).astype(np.int64)
    u = q - i
    u = u * u * (3 - 2 * u)
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = np.abs(1 - a - u[:, 0]) * np.abs(1 - b - u[:, 1]) * np.abs(1 - c - u[:, 2])
                out = out + w * _hash(i[:, 0] + a, i[:, 1] + b, i[:, 2] + c, seed)
    return out


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(x, c, w):
    return np.exp(-(((x - c) / w) ** 2))


def path(P, pts, rs, k=0.0):
    """Capsules end to end."""
    d = capsule(P, pts[0], pts[1], rs[0], rs[1])
    for i in range(1, len(pts) - 1):
        e = capsule(P, pts[i], pts[i + 1], rs[i], rs[i + 1])
        d = smin(d, e, k) if k else np.minimum(d, e)
    return d


def rotx(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def tilted(P, c, r, pitch=0.0, roll=0.0):
    """An ellipsoid pitched about x, then rolled about z."""
    c = np.asarray(c)
    q = (P - c) @ rotx(pitch)
    cz, sz = np.cos(roll), np.sin(roll)
    q = q @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return ellipsoid(q, (0, 0, 0), r)


# -------------------------------------------------------------------- torso

def torso(P):
    X = P * [1, 1, 1]
    X[:, 0] = np.abs(X[:, 0])
    x, y, z = X.T
    d = ellipsoid(P, (0, 1.33, 0.36), (0.375, 0.49, 0.74))
    d = smin(d, ellipsoid(P, (0, 1.76, 0.50), (0.25, 0.37, 0.56)), 0.16)
    d = smin(d, capsule(P, (0, 0.93, 0.80), (0, 1.0, 0.02), 0.10, 0.08), 0.12)
    d = smin(d, ellipsoid(X, (0.17, 1.16, 0.90), (0.18, 0.27, 0.19)), 0.09)
    # The waist, drawn up; the hips stand out of it.
    d = smin(d, ellipsoid(P, (0, 1.475, -0.30), (0.20, 0.255, 0.62)), 0.14)
    d = smin(d, ellipsoid(P, (0, 1.40, -0.80), (0.225, 0.27, 0.30)), 0.10)
    d = smin(d, capsule(X, (0.12, 1.66, -0.52), (0.215, 1.56, -0.60), 0.045, 0.05), 0.05)
    d = smin(d, capsule(X, (0.215, 1.56, -0.60), (0.24, 1.36, -0.80), 0.035, 0.05), 0.07)
    d = smin(d, capsule(X, (0.05, 1.47, -1.05), (0.13, 1.30, -1.05), 0.06, 0.06), 0.06)
    # Neck and scruff: as thick as the skull is long.
    neck = path(P, [(0, 1.62, 0.70), (0, 1.63, 1.05), (0, 1.60, 1.40)], [0.34, 0.285, 0.185], 0.05)
    d = smin(d, neck, 0.14)
    d = smin(d, capsule(P, (0, 1.24, 0.96), (0, 1.40, 1.44), 0.20, 0.12), 0.12)
    d = smin(d, capsule(X, (0.10, 1.80, 0.86), (0.10, 1.70, 1.42), 0.13, 0.085), 0.08)
    d = smin(d, capsule(X, (0.20, 1.24, 0.92), (0.13, 1.52, 1.44), 0.085, 0.06), 0.06)
    # Backbone.
    for i in range(16):
        q = 0.28 - i * 0.087
        h = np.interp(q, [-1.05, -0.8, -0.45, -0.1, 0.15, 0.3], [1.585, 1.672, 1.735, 1.76, 1.86, 1.99])
        d = smin(d, ellipsoid(P, (0, h, q), (0.026, 0.036, 0.03)), 0.028)
    # Ribs, slanting back as they go down, and the hollows between.
    side = step(0.10, 0.2, x) * step(-0.52, -0.3, z) * (1 - step(0.16, 0.42, z)) * step(0.90, 1.05, y) * (1 - step(1.60, 1.76, y))
    s = (z - 0.30 * (y - 1.35) + 0.35 * (y - 1.35) ** 2) / 0.098
    ridge = np.abs((s - np.floor(s)) - 0.5) * 2
    d = d + side * (0.017 * (ridge ** 1.5) - 0.006)
    # The hollow of the flank behind the last rib.
    d = d + 0.03 * bump(z, -0.44, 0.10) * bump(y, 1.40, 0.13) * step(0.08, 0.16, x)
    return d


def tail(P):
    T = J["tail"]
    return path(P, [T + [0, 0.0, 0.1], T + [0, 0.0, -0.18], T + [0, -0.13, -0.50], T + [0, -0.32, -0.78], T + [0, -0.44, -1.0]],
                [0.085, 0.058, 0.044, 0.032, 0.012], 0.02)


# --------------------------------------------------------------------- legs
# Left side (x > 0); the sculpt is mirrored.

def blade(P):
    d = tilted(P, (0.275, 1.60, 0.48), (0.10, 0.38, 0.24), pitch=0.30, roll=-0.26)
    # The spine of the shoulder blade, and its top edge under the hide.
    d = smin(d, capsule(P, (0.235, 1.93, 0.30), (0.435, 1.35, 0.62), 0.036, 0.05), 0.06)
    d = smin(d, capsule(P, (0.16, 1.97, 0.46), (0.19, 1.90, 0.24), 0.05, 0.055), 0.07)
    return smin(d, sphere(P, (0.415, 1.31, 0.66), 0.098), 0.07)


def upper_arm(P):
    S, E = J["shoulder"], J["elbow"]
    d = capsule(P, S + [0, 0.02, 0], E, 0.135, 0.095)
    d = smin(d, capsule(P, (0.385, 1.34, 0.38), E + [0, 0.10, -0.03], 0.145, 0.085), 0.06)
    d = smin(d, capsule(P, (0.48, 1.24, 0.64), (0.495, 0.92, 0.57), 0.075, 0.06), 0.045)
    return smin(d, sphere(P, E + [0.0, 0.025, -0.055], 0.052), 0.035)


def forearm(P):
    E, W = J["elbow"], J["wrist"]
    at = lambda t, o=(0, 0, 0): E + (W - E) * t + o
    d = capsule(P, E, at(0.97), 0.095, 0.066)
    d = smin(d, capsule(P, at(0.0, (0.042, 0, 0.034)), at(0.58, (0.022, 0, 0.026)), 0.082, 0.045), 0.03)
    d = smin(d, capsule(P, at(0.03, (-0.036, 0, -0.03)), at(0.55, (-0.012, 0, -0.03)), 0.080, 0.044), 0.03)
    # Tendons, standing off the bone down to the wrist.
    for ox, oz, r in ((0.038, 0.044, 0.015), (-0.004, 0.058, 0.015), (-0.046, 0.032, 0.013), (0.0, -0.064, 0.018)):
        d = smin(d, capsule(P, at(0.36, (ox * 1.1, 0, oz * 1.1)), at(1.0, (ox * 1.1, 0, oz * 0.95)), r, r * 0.9), 0.014)
    d = smin(d, ellipsoid(P, at(0.98), (0.086, 0.066, 0.074)), 0.03)
    return smin(d, sphere(P, at(0.93, (0.0, 0.0, -0.075)), 0.034), 0.025)


def thigh(P):
    H, K = J["hip"], J["knee"]
    d = tilted(P, (0.262, 1.14, -0.70), (0.108, 0.36, 0.235), pitch=-0.22, roll=0.09)
    d = smin(d, capsule(P, (0.235, 1.30, -0.99), (0.31, 0.79, -0.66), 0.095, 0.045), 0.06)
    d = smin(d, capsule(P, H + [0.02, 0.04, 0.0], K, 0.105, 0.072), 0.06)
    d = smin(d, sphere(P, H + [0.035, 0.03, -0.05], 0.072), 0.05)
    return smin(d, ellipsoid(P, K + [0, 0.0, 0.028], (0.056, 0.066, 0.05)), 0.035)


def shank(P):
    K, A = J["knee"], J["hock"]
    d = capsule(P, K, A, 0.062, 0.038)
    d = smin(d, ellipsoid(P, (0.335, 0.715, -0.635), (0.058, 0.115, 0.082)), 0.04)
    # The heel tendon, clear of the bone.
    d = smin(d, capsule(P, (0.328, 0.70, -0.71), (0.29, 0.50, -1.022), 0.024, 0.017), 0.02)
    return smin(d, ellipsoid(P, A + [0, 0.008, -0.022], (0.046, 0.058, 0.05)), 0.025)


def cannon(P):
    A, B = J["hock"], J["ball"]
    d = capsule(P, A, B, 0.043, 0.050)
    for ox in (-0.022, 0.006, 0.03):
        d = smin(d, capsule(P, A + [ox, 0, 0.028], B + [ox * 1.6, 0.035, 0.0], 0.0125), 0.014)
    return d


def _paw(P, at, w, long, toes):
    """A broad paw on four spread toes. `at` is over the middle of the pads, on the snow."""
    q = P - np.asarray(at)
    d = ellipsoid(q, (0, 0.074, 0.03), (w * 0.86, 0.056, long * 0.62))
    d = smin(d, ellipsoid(q, (0, 0.12, -0.02), (w * 0.60, 0.05, long * 0.5)), 0.04)
    for i in range(4):
        s = i - 1.5
        fan = s * 0.18
        root = np.array([s * w * 0.42, 0.090, long * 0.42 - abs(s) * 0.018])
        out = np.array([np.sin(fan), 0, np.cos(fan)])
        k1, k2 = root + out * toes * 0.52 + [0, 0.014, 0], root + out * toes - [0, 0.040, 0]
        t = path(q, [root, k1, k2], [0.042, 0.041, 0.034], 0.012)
        t = smin(t, sphere(q, k1 + [0, 0.013, 0], 0.029), 0.014)
        t = smin(t, ellipsoid(q, k2 + [0, -0.010, -0.012], (0.033, 0.026, 0.044)), 0.01)
        d = smin(d, t, 0.018)
    # Pads.
    d = smin(d, ellipsoid(q, (0, 0.036, -0.005), (w * 0.60, 0.032, long * 0.36)), 0.012)
    return smax(d, -(q[:, 1] - 0.004), 0.008)


FORE = dict(at=(0.36, 0.0, 0.775), w=0.178, long=0.168, toes=0.130)
HINDP = dict(at=(0.30, 0.0, -0.665), w=0.132, long=0.142, toes=0.108)


def forepaw(P):
    d = _paw(P, **FORE)
    # The dew claw's stub, on the inside of the wrist.
    return smin(d, capsule(P, (0.300, 0.135, 0.72), (0.272, 0.105, 0.765), 0.028, 0.020), 0.02)


def hindpaw(P):
    return _paw(P, **HINDP)


def claws():
    """[(root, middle, tip, radius, bone)] for the left side."""
    out = []
    for P, bone, L, r in ((FORE, "toesF", 0.165, 0.0235), (HINDP, "toesH", 0.110, 0.0185)):
        at = np.array(P["at"])
        for i in range(4):
            s = i - 1.5
            fan = s * 0.18
            o = np.array([np.sin(fan), 0, np.cos(fan)])
            root = at + [s * P["w"] * 0.42, 0.090, P["long"] * 0.42 - abs(s) * 0.018] + o * (P["toes"] - 0.012) + [0, -0.026, 0]
            k = L * (1 - 0.08 * abs(s))
            out.append((root, root + o * k * 0.52 + [0, 0.026, 0], root + o * k * 0.98 - [0, 0.058, 0], r, bone))
    out.append((np.array([0.274, 0.112, 0.755]), np.array([0.262, 0.108, 0.800]), np.array([0.262, 0.070, 0.838]), 0.016, "wristF"))
    return out


PARTS = {"blade": blade, "upperF": upper_arm, "foreF": forearm, "wristF": forepaw, "thighH": thigh, "shankH": shank, "cannonH": cannon, "toesH": hindpaw}
BLEND = {"blade": 0.075, "upperF": 0.05, "foreF": 0.03, "wristF": 0.028, "thighH": 0.06, "shankH": 0.03, "cannonH": 0.022, "toesH": 0.024}


def body(P):
    """Everything but the head."""
    L = P.copy()
    L[:, 0] = np.abs(L[:, 0])
    d = smin(torso(P), tail(P), 0.04)
    for k, f in PARTS.items():
        d = smin(d, f(L), BLEND[k])
    # Hide: slack folds where a limb meets the body, pores nowhere to be seen under the coat.
    n = noise(P, (9, 5, 9), 3) - 0.5
    fine = noise(P, (60, 16, 60), 5) - 0.5
    return d + 0.008 * n + 0.0035 * fine
