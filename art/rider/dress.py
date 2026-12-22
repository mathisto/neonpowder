"""
Material borders, seams and stitches: where each color starts, and the relief
too fine for the sculpt, drawn into the normal map in meters. Distances are in
the modeled pose, so a line stays where it is on every level of detail.
"""
from tools import *
import parts as T

SHELL, YOKE, LINING, LEATHER, SKIN, TRIM, GEAR, PANTS, LENS, STRAP, SOLE, TAPE, LID, METAL, HAIR, PACK = range(16)
FAR = 9.0


def arm(P):
    """How far down a sleeve: signed distance past the armhole."""
    x = np.abs(P[:, 0])
    return (x - .205) * .94 + (1.36 - P[:, 1]) * .18


def yoke(P):
    """Below zero inside the yoke: over the shoulders, dipping to a point in front and behind."""
    return (1.262 + .42 * np.minimum(np.abs(P[:, 0]), .30) - .05 * np.minimum(np.abs(P[:, 0]), .30) ** 2 - P[:, 1]) * .92


def on_sleeve(P):
    return (arm(P) > 0) & (P[:, 1] > 1.0)


def cuff(P):
    """Meters up the sleeve from the end of the cuff; far everywhere else."""
    d = np.full(len(P), FAR)
    for s, u, _ in T.SIDES:
        k = P[:, 0] * s > .3
        d = np.where(k, -(P - J[u + 2] - K.AXIS[u + 1] * T.CUFF) @ K.AXIS[u + 1], d)
    return d


# Three stripes down the back, pointing the way the hill goes: (top at the middle, height).
STRIPES = ((1.150, .034), (1.092, .026), (1.044, .019))
WIDE, SLOPE = .122, .60


def chevrons(P):
    x = np.abs(P[:, 0])
    y = P[:, 1] - SLOPE * x
    on = np.zeros(len(P), bool)
    for top, h in STRIPES:
        on |= (y < top) & (y > top - h)
    return on & (x < WIDE) & (P[:, 2] < -.03)


def by_chevrons(P):
    y = P[:, 1] - SLOPE * np.abs(P[:, 0])
    return (np.abs(P[:, 0]) < WIDE + .03) & (P[:, 2] < -.02) & (y < STRIPES[0][0] + .025) & (y > STRIPES[-1][0] - STRIPES[-1][1] - .025)


CHEVRON_LINES = [lambda P: P[:, 0], lambda P: np.abs(P[:, 0]) - WIDE] + [
    lambda P, y=y: P[:, 1] - SLOPE * np.abs(P[:, 0]) - y for top, h in STRIPES for y in (top, top - h)]
# Reflective piping along the yoke's edge.
PIPE = [lambda P: yoke(P) - .0005, lambda P: yoke(P) - .0105]


def pipe(P):
    f = yoke(P)
    return (f > .0005) & (f < .0105)


CUTS = {
    "jacket": [
        (YOKE, yoke), (TAPE, PIPE, pipe),
        (YOKE, lambda P: P[:, 1] - (T.HEM + .036)), (YOKE, lambda P: cuff(P) - .050),
        (TRIM, CHEVRON_LINES, chevrons, by_chevrons),
    ],
    "pants": [
        (TAPE, [lambda P: shin(P) - .1985, lambda P: shin(P) - .2115], lambda P: np.abs(shin(P) - .205) < .0065),
        (LEATHER, lambda P: np.maximum(.238 - shin(P), np.sign(P[:, 0]) * (P[:, 0] - shin_x(P)))),
    ],
    "hood": [(YOKE, lambda P: hood_panel(P)), (YOKE, lambda P: hood_mouth(P) - .011), (TRIM, lambda P: hood_mouth(P))],
    "gaiter": [], "glove": [(TRIM, lambda P: np.maximum(np.abs(P[:, 1] / T.HAND_SIZE - .004) - .0150, .0405 - np.hypot(P[:, 0], P[:, 2]) / T.HAND_SIZE))],
    "boot": [
        (SOLE, lambda P: P[:, 1] - .0335 - .55 * np.maximum(P[:, 2] - .125, 0) ** 2 / .07 - .35 * np.maximum(-P[:, 2] - .09, 0) ** 2 / .05),
        (TRIM, lambda P: np.maximum(np.maximum(P[:, 2] + .092, P[:, 1] - .130), .095 - P[:, 1])),
    ],
    "helmet": [
        (LEATHER, lambda P: vent(P)),
        (TAPE, lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - .012, P[:, 2] + .09), P[:, 1] - T.H[1] - .02)),
    ],
    "bits": [(TAPE, [lambda P: np.where(P[:, 2] < .09, strap_mid(P) - .0075, 1), lambda P: np.where(P[:, 2] < .09, strap_mid(P) + .0075, 1)],
              lambda P: (np.abs(strap_mid(P)) < .0075) & (P[:, 2] < .07))],
}


def strap_mid(P):
    import bits as B
    y0, y1 = B.LENS_Y + .002, T.H[1] + .004
    a = np.arctan2(P[:, 0] - T.H[0], P[:, 2] - T.H[2]) % (2 * np.pi)
    k = np.sin(np.clip((a - 1.06) / (2 * np.pi - 2.12), 0, 1) * np.pi)
    return P[:, 1] - (y0 + (y1 - y0) * k ** .7)


def vent(P):
    q = T.H + (P - T.H) / T.HEAD_SIZE
    e = ellipsoid(q, T.H + [0, .000, -.004], (.130, .140, .157))
    return np.where(P[:, 1] > T.H[1] + .055, e + .0062, FAR)


def shin(P):
    """Meters down from the knee along either shin."""
    out = np.zeros(len(P))
    for s, _, t in T.SIDES:
        k = P[:, 0] * s > 0
        out = np.where(k, (P - J[t + 1]) @ K.AXIS[t + 1], out)
    return out


def shin_x(P):
    out = np.zeros(len(P))
    for s, _, t in T.SIDES:
        k = P[:, 0] * s > 0
        out = np.where(k, J[t + 1][0] + K.AXIS[t + 1][0] * shin(P), out)
    return out


# ------------------------------------------------------------------- relief

def groove(d, w=.0016, deep=.0013):
    return -deep * np.exp(-(d / w) ** 2)


def stitch(d, along, at=.0065, pitch=.0078):
    """A row of thread `at` meters off the seam."""
    e = d - at
    return .0008 * np.exp(-(e / .0013) ** 2) * (np.mod(along, pitch) < pitch * .62) - .0005 * np.exp(-(e / .0026) ** 2)


def seam(d, along, both=True):
    h = groove(d) + stitch(d, along)
    return h + stitch(-d, along) if both else h


def relief_jacket(P):
    x, y, z = P.T
    sl = on_sleeve(P)
    f = yoke(P)
    h = .0016 * np.sqrt(np.maximum(1 - ((f - .0055) / .0056) ** 2, 0)) + stitch(f - .0055, x + z, .0095) + stitch(.0055 - f, x + z, .0095)
    h = h + np.where((y > 1.16) & (np.abs(x) < .36), seam(arm(P), y + z), 0)
    h = h + np.where(~sl & (y < 1.19) & (y > T.HEM + .04), seam(z + .006, y), 0)
    c = cuff(P)
    h = h + seam(c - .052, np.arctan2(y, z) * .07)
    h = h + np.where(np.abs(x) < .32, seam(y - T.HEM - .036, x + z), 0) + np.where(np.abs(x) < .32, stitch(y - T.HEM, x + z, .009), 0)
    for s, u, _ in T.SIDES:
        n = K.unit(K.AXIS[u] + K.AXIS[u + 1])
        a = (P - J[u + 1]) @ n
        outer = (P - J[u + 1]) @ K.unit([s * .3, .55, -1])
        k = (x * s > .25) & (outer > -.01)
        for off in (-.052, .056):
            h = h + np.where(k, seam(a - off - .30 * np.maximum(outer, 0) * np.sign(off) * -1, outer), 0)
    return h


def relief_pants(P):
    x, y, z = P.T
    h = np.zeros(len(P))
    for s, _, t in T.SIDES:
        k = x * s > 0
        n = K.unit(K.AXIS[t] + K.AXIS[t + 1])
        a = (P - J[t + 1]) @ n
        front = z - J[t + 1][2]
        for off in (-.085, .080):
            h = h + np.where(k & (front > -.02), seam(a - off + .5 * np.maximum(front, 0) * np.sign(off) * .5, x), 0)
        d = shin(P)
        h = h + np.where(k, seam(d - .238, x + z), 0) + np.where(k, stitch(d - .205, x + z, .0105) + stitch(.205 - d, x + z, .0105), 0)
        # Outseam, straight down from the hip.
        mid = np.where(d > 0, J[t + 1][2] + K.AXIS[t + 1][2] * d, J[t + 1][2] - K.AXIS[t][2] * (-(P - J[t + 1]) @ K.AXIS[t]))
        h = h + np.where(k & (s * (x - shin_x(P)) > 0), seam(z - mid + .012, y), 0)
    return h


def hood_mouth(P):
    return ellipsoid(P, (0, 1.540, -.146), (.090, .080, .034))


def hood_panel(P):
    """The hood's middle panel, down the back of it."""
    return np.maximum(np.maximum(np.abs(P[:, 0]) - .052 + .10 * np.maximum(1.36 - P[:, 1], 0), P[:, 2] + .150), 1.255 - P[:, 1])


def relief_hood(P):
    along = P[:, 0] + P[:, 1]
    return seam(hood_panel(P), along) + stitch(hood_mouth(P) - .011, along, .006)


# One stripe over the top and a dark band round the edge: all of a helmet's detail that carries across a slope.
CROWD_HELMET = [
    (TRIM, lambda P: np.maximum(np.abs(P[:, 0]) - .021, T.H[1] + .030 - P[:, 1] - .6 * np.maximum(-P[:, 2], 0))),
    (LEATHER, lambda P: P[:, 1] - T.H[1] - np.interp(P[:, 2], [-.17, -.10, -.03, .035, .075, .10, .17], [-.058, -.066, -.070, -.050, .002, .058, .064])),
]

RELIEF = {"jacket": relief_jacket, "pants": relief_pants, "hood": relief_hood}
