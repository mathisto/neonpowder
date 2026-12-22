"""
What riders swing. Each hangs from the right hand: the grip round the origin,
+y up the shaft, the flat side to +z. Lengths are the old ones, so the swings
in game/src/combat/ reach what they show.
"""
from npart import *

CHASSIS, PAD, METAL, ACCENT, STRAP, LADDER, SNOW, GLOW, ORANGE, MAGENTA = 4, 5, 6, 7, 8, 9, 10, 11, 12, 13


def groove(d, g, depth):
    """Cut where g is negative, but only `depth` deep."""
    return np.maximum(d, -np.maximum(g, -(d + depth)))


def shaft_line(y):
    """The pole has been in a few fights: it bends."""
    return 0.028 * np.clip((y - 0.45) / 0.65, 0, 1) ** 1.6 - 0.012 * np.exp(-((y - 0.42) / 0.14) ** 2)


def pole_grip(P):
    x, y, z = P.T
    r = np.interp(y, [-0.11, -0.095, -0.07, -0.035, 0.0, 0.035, 0.07, 0.10, 0.118, 0.13], [0.021, 0.0245, 0.0205, 0.0222, 0.0195, 0.0218, 0.0192, 0.024, 0.0265, 0.018])
    d = smax(np.hypot(x * 1.12, z * 0.94) - r, np.maximum(y - 0.13, -0.112 - y), 0.012)
    g = np.abs((y / 0.0085) % 1 - 0.5) * 0.0085
    return groove(d, np.maximum(g - 0.0016, np.maximum(0.004 - z, np.abs(y) - 0.085)), 0.0016)


def pole_shaft(P):
    x, y, z = P.T
    r = np.interp(y, [0.1, 0.5, 1.04, 1.1, 1.15], [0.0135, 0.013, 0.0105, 0.0075, 0.002])
    q = np.hypot(x - shaft_line(y), z) - r
    # Ferrules where the sections meet.
    for c in (0.135, 0.545, 1.035):
        q = smin(q, np.maximum(np.hypot(x - shaft_line(y), z) - np.interp(c, [0.1, 1.05], [0.0175, 0.0145]), np.abs(y - c) - 0.012), 0.003)
    return np.maximum(q * 0.95, np.maximum(0.11 - y, y - 1.15))


def pole_light(P):
    """A light tape wound up the shaft."""
    x, y, z = P.T
    u, v = x - shaft_line(y), z
    r = np.hypot(u, v)
    a = np.arctan2(v, u)
    pitch = 0.105
    k = ((y - 0.17) / pitch - a / (2 * np.pi)) % 1
    across = np.abs(np.where(k > 0.5, k - 1, k)) * pitch
    return smax(np.maximum(across - 0.0075, np.abs(r - 0.0138) - 0.0022), np.maximum(0.18 - y, y - 1.0), 0.004) * 0.8


def pole_basket(P):
    x, y, z = P.T
    u = x - shaft_line(1.0)
    r = np.hypot(u, z); a = np.arctan2(z, u)
    R = 0.066 * (1 - 0.10 * np.cos(a * 6) ** 6)
    yc = 0.992 + 0.25 * r
    d = smax(np.abs(y - yc) - 0.0028, r - R, 0.003)
    hole = np.abs(((a / (2 * np.pi) * 6 + 0.5) % 1) - 0.5) * (2 * np.pi / 6) * r - (r - 0.012) * 0.33
    hole = np.maximum(hole, np.maximum(0.023 - r, r - 0.05))
    d = scut(d, hole, 0.004)
    return smin(d, np.maximum(r - 0.0185, np.abs(y - 0.997) - 0.014), 0.005)


def pole_strap(P):
    """The wrist loop, hanging off the head of the grip."""
    x, y, z = P.T
    q = np.stack([y - 0.045 + 0.35 * (z - 0.05), z - 0.058], 1)
    e = (np.hypot(q[:, 0] / 0.074, q[:, 1] / 0.042) - 1) * 0.05
    return smax(np.abs(e) - 0.0022, np.abs(x - 0.10 * q[:, 1]) - 0.0125, 0.002)


# ---------------------------------------------------------------------- chain
LINKS = 11


def link_at(i):
    """A slack curve: middle, and which way the chain runs."""
    y = 0.155 + i * 0.0735
    return np.array([0.03 * np.sin(i * 0.62), y, 0.012 * np.sin(i * 0.9 + 1)])


def links(P, which):
    d = np.full(len(P), 1.0)
    for i in which:
        c = link_at(i)
        t = link_at(i + 0.5) - link_at(i - 0.5); t /= np.linalg.norm(t)
        side = np.array([1, 0, 0]) if i % 2 else np.array([0, 0, 1])
        side = side - t * (side @ t); side /= np.linalg.norm(side)
        n = np.cross(t, side)
        q = P - c
        a, s, h = q @ t, q @ side, q @ n
        a = np.abs(a) - np.minimum(np.abs(a), 0.0265)
        ring = np.hypot(np.hypot(a, s) - 0.0215, h) - 0.0088
        d = np.minimum(d, ring)
    return d


def chain_grip(P):
    x, y, z = P.T
    r = 0.0235 + 0.0012 * np.sin((y + 0.25 * np.arctan2(z, x) / (2 * np.pi) * 0.09) / 0.0225 * 2 * np.pi) + 0.004 * np.exp(-((np.abs(y - 0.005) - 0.095) / 0.012) ** 2)
    d = smax(np.hypot(x, z) - r, np.abs(y - 0.005) - 0.107, 0.008)
    # An eye on top for the first link.
    e = np.hypot(np.hypot(x, y - 0.121) - 0.0165, z) - 0.0075
    return smin(d, e, 0.008)


def padlock(P):
    c = link_at(10) + np.array([0.004, 0.066, 0])
    q = P - c
    d = box(q, (0, 0.012, 0), (0.038, 0.032, 0.0165), 0.009)
    d = scut(d, np.minimum(np.abs(np.abs(q[:, 1] - 0.012) - 0.02) - 0.0012, 1) + 0 * d, 0.001) if False else d
    key = np.minimum(np.hypot(q[:, 0], q[:, 1] - 0.018) - 0.0062, box(q, (0, 0.005, 0), (0.0026, 0.012, 1)))
    d = scut(d, np.maximum(key, 0.0125 - np.abs(q[:, 2])), 0.001)
    band = np.maximum(np.abs(q[:, 1] - 0.036) - 0.0018, 0.0145 - np.abs(q[:, 2]))
    return scut(d, band, 0.001)


def shackle(P):
    c = link_at(10) + np.array([0.004, 0.066, 0])
    q = P - c
    y = np.minimum(q[:, 1] + 0.034, 0) * 1.0
    u = np.hypot(q[:, 0], y) - 0.0225
    return np.maximum(np.hypot(u, q[:, 2]) - 0.0072, q[:, 1] + 0.012)


# --------------------------------------------------------------------- shovel

def shovel_handle(P):
    """A D grip, its two arms running down into the socket."""
    x, y, z = P.T
    bar = capsule(P, (-0.044, -0.082, 0), (0.044, -0.082, 0), 0.0165)
    fins = np.abs((x / 0.012) % 1 - 0.5) * 0.012
    bar = groove(bar, np.maximum(fins - 0.0022, np.abs(x) - 0.036), 0.002)
    d = bar
    for s in (-1, 1):
        d = smin(d, capsule(P, (s * 0.056, -0.078, 0), (s * 0.044, -0.025, 0), 0.0125), 0.008)
        d = smin(d, capsule(P, (s * 0.044, -0.025, 0), (s * 0.010, 0.028, 0), 0.0125, 0.0155), 0.010)
    return smin(d, capsule(P, (0, 0.02, 0), (0, 0.075, 0), 0.0215, 0.0205), 0.01)


def shovel_shaft(P):
    x, y, z = P.T
    oval = np.hypot(x, z * 1.18) - np.where(y < 0.36, 0.0158, 0.0132)
    d = np.maximum(oval, np.maximum(0.05 - y, y - 0.66))
    collar = np.maximum(np.hypot(x, z * 1.1) - 0.0205, np.abs(y - 0.355) - 0.017)
    pin = np.maximum(np.hypot(x, y - 0.385) - 0.0052, np.abs(z) - 0.0152)
    return np.minimum(smin(d, collar, 0.003), pin)


def blade_frame(P):
    """Blade coordinates: across, along from its shoulder, height over its curved sheet."""
    x, y, z = P.T
    v = y - 0.615
    w = 0.129 - 0.066 * np.exp(-np.maximum(v, 0) / 0.026) - 0.010 * np.clip(v / 0.335, 0, 1) ** 3
    e = np.clip(np.abs(x) / 0.125, 0, 1.2)
    sheet = 0.004 + 0.034 * e ** 2.6 + 0.020 * (v / 0.33) ** 2 - 0.010 * np.sin(np.clip(v / 0.33, 0, 1) * np.pi)
    return x, v, z - sheet, w


def shovel_blade(P):
    x, v, h, w = blade_frame(P)
    # Pressed ribs, and the socket's swelling where the shaft goes in.
    rib = sum(0.0058 * np.exp(-((x - c) / 0.0075) ** 2) for c in (-0.052, 0.052)) * np.clip((v - 0.075) / 0.03, 0, 1) * np.clip((0.285 - v) / 0.03, 0, 1)
    h = h - rib
    tip = 0.335 - 0.030 * np.clip(np.abs(x) / 0.12, 0, 1) ** 2.2
    o = smax(np.abs(x) - w, np.maximum(v - tip, -v), 0.022)
    th = 0.0032 + 0.0025 * np.clip(1 + o / 0.008, 0, 1)
    d = smax(np.abs(h) - th, o, 0.003)
    for s in (-1, 1):
        d = scut(d, np.maximum(np.maximum(np.abs(x - s * 0.052) - 0.012, np.abs(v - 0.045) - 0.0075), -1), 0.003)
    y = P[:, 1]
    sock = np.maximum(np.hypot(P[:, 0], (P[:, 2] - 0.0) * 1.05) - np.interp(y, [0.56, 0.6, 0.72, 0.80], [0.021, 0.0225, 0.02, 0.006]), np.maximum(0.565 - y, y - 0.80))
    return smin(d, sock, 0.018) * 0.9


def shovel_edge(P):
    """A light strip along the cutting edge."""
    x, v, h, w = blade_frame(P)
    tip = 0.335 - 0.030 * np.clip(np.abs(x) / 0.12, 0, 1) ** 2.2
    return smax(np.maximum(np.abs(v - tip + 0.001) - 0.0058, np.abs(h) - 0.0068), np.abs(x) - 0.104, 0.004)


def shovel_snow(P):
    x, v, h, w = blade_frame(P)
    n = 0.006 * np.sin(x * 70 + 2 * np.sin(v * 40)) * np.sin(v * 55 + 1) + 0.0022 * np.sin(x * 190) * np.sin(v * 170 + 2)
    # A wedge left against the socket, thickest in the corner.
    Q = np.stack([x, v, h], 1)
    lump = smin(ellipsoid(Q, (0.05, 0.085, 0.004), (0.055, 0.05, 0.026)), ellipsoid(Q, (-0.03, 0.10, 0.003), (0.05, 0.06, 0.022)), 0.02) - n * 0.7
    lump = np.minimum(lump, ellipsoid(Q, (0.045, 0.235, 0.002), (0.03, 0.022, 0.011)) - n * 0.4)
    return np.maximum(lump, 0.001 - h) * 0.8


WEAPONS = {
    "pole": [
        ("grip", pole_grip, (-0.035, -0.12, -0.035), (0.035, 0.14, 0.035), 0.0009, 260, CHASSIS),
        ("shaft", pole_shaft, (-0.035, 0.1, -0.025), (0.055, 1.16, 0.025), 0.0016, 300, METAL),
        ("light", pole_light, (-0.035, 0.16, -0.02), (0.045, 1.02, 0.02), 0.0013, 420, GLOW),
        ("basket", pole_basket, (-0.06, 0.97, -0.075), (0.10, 1.03, 0.075), 0.0011, 300, MAGENTA),
        ("strap", pole_strap, (-0.025, -0.05, 0.0), (0.025, 0.14, 0.12), 0.0011, 150, STRAP),
    ],
    "chain": [
        ("grip", chain_grip, (-0.035, -0.12, -0.035), (0.035, 0.155, 0.035), 0.001, 260, CHASSIS),
        ("links", lambda P: links(P, [i for i in range(LINKS) if i % 4 != 2]), (-0.075, 0.1, -0.06), (0.075, 0.95, 0.06), 0.0013, 1000, METAL),
        ("lit", lambda P: links(P, [i for i in range(LINKS) if i % 4 == 2]), (-0.075, 0.2, -0.06), (0.075, 0.95, 0.06), 0.0013, 360, GLOW),
        ("shackle", shackle, (-0.07, 0.88, -0.03), (0.07, 0.98, 0.03), 0.001, 120, METAL),
        ("lock", padlock, (-0.07, 0.9, -0.03), (0.07, 1.02, 0.03), 0.0009, 220, ORANGE),
    ],
    "shovel": [
        ("handle", shovel_handle, (-0.08, -0.11, -0.03), (0.08, 0.09, 0.03), 0.001, 400, CHASSIS),
        ("shaft", shovel_shaft, (-0.025, 0.045, -0.025), (0.025, 0.67, 0.025), 0.0011, 200, METAL),
        ("blade", shovel_blade, (-0.135, 0.55, -0.035), (0.135, 0.96, 0.075), 0.0015, 760, ORANGE),
        ("edge", shovel_edge, (-0.12, 0.9, -0.02), (0.12, 0.97, 0.07), 0.0011, 110, GLOW),
        ("snow", shovel_snow, (-0.10, 0.63, -0.03), (0.125, 0.90, 0.075), 0.0015, 240, SNOW),
    ],
}
