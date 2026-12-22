"""
The parts with clean edges, built as light meshes from the start: goggles,
their strap, flaps, pockets, straps, cords, laces and the bandana's tails.
Each returns (points, faces) in the modeled pose, or in hand or foot space.
"""
from tools import *
import parts as T

H, S = T.H, T.HEAD_SIZE
LENS_R, LENS_Z, LENS_Y = .137, H[2] + .040, H[1] - .012 * S


def lens_point(s, y, lift=0.0):
    """On the goggle's surface, s meters round from the middle and y up."""
    s, y = np.asarray(s, float), np.asarray(y, float)
    r = LENS_R - y * y / (2 * .20) + lift
    a = s / LENS_R
    return np.stack([np.sin(a) * r, LENS_Y + y, LENS_Z + np.cos(a) * r - .10 * np.maximum(np.abs(a) - .9, 0) ** 2], axis=-1)


def outline(n, grow=0.0):
    """The lens's edge in (s, y): wide and square-shouldered, with room for the nose."""
    t = np.arange(n) / n * 2 * np.pi + np.pi / n
    c, q = np.cos(t), np.sin(t)
    s = np.sign(c) * np.abs(c) ** (2 / 2.9) * (.146 + grow)
    y = np.sign(q) * np.abs(q) ** (2 / 2.9) * (np.where(q > 0, .0455, .052) * S + grow)
    y *= 1 - .10 * np.clip((np.abs(s) - .07) / .08, 0, 1)
    y += np.where(q < 0, .026 * np.exp(-(s / .026) ** 2), 0) - .004 * (s / .146) ** 2
    return np.stack([s, y], axis=1)


def lens(n=44, rings=5):
    o = outline(n, -.0035)
    mid = np.array([0, .004])
    v = [lens_point(*mid, .0025)]
    f = []
    for k in range(1, rings + 1):
        r = np.sin(k / rings * np.pi / 2) if rings > 2 else k / rings
        p = mid + (o - mid) * r
        v += list(lens_point(p[:, 0], p[:, 1], .0025))
    for i in range(n):
        j = (i + 1) % n
        f.append([0, 1 + j, 1 + i])
        for k in range(rings - 1):
            a = 1 + k * n
            f.append([a + i, a + j, a + n + j, a + n + i])
    return np.array(v), f


FRAME = [(-.0045, .0010), (-.0030, .0050), (.0030, .0058), (.0090, .0040), (.0110, -.004), (.0085, -.020), (.0030, -.040)]


def frame(n=44, profile=FRAME):
    v, f = [], []
    for g, d in profile:
        p = outline(n, g)
        v += list(lens_point(p[:, 0], p[:, 1], d))
    for k in range(len(profile) - 1):
        for i in range(n):
            j = (i + 1) % n
            f.append([k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i])
    return np.array(v), f


def around(field, y, a, start=.24):
    """Distance from the head's axis to a surface at height y, direction a (0 ahead), walking in from outside."""
    y, a = np.broadcast_arrays(np.asarray(y, float), np.asarray(a, float))
    d = np.stack([np.sin(a), np.zeros_like(a), np.cos(a)], axis=-1).reshape(-1, 3)
    c = np.stack([np.full(y.shape, H[0]), y, np.full(y.shape, H[2])], axis=-1).reshape(-1, 3)
    r = np.full(len(d), start)
    for _ in range(60):
        r -= np.clip(field(c + d * r[:, None]) * .8, -.01, .02)
    return r.reshape(y.shape)


def strap(field, n=34, high=.044, y0=None, y1=None):
    """The goggle strap, round the back of whatever is on the head."""
    y0 = LENS_Y + .002 if y0 is None else y0
    y1 = H[1] + .004 if y1 is None else y1
    a0 = 1.06
    a = np.linspace(a0, 2 * np.pi - a0, n)
    k = np.sin((a - a0) / (2 * np.pi - 2 * a0) * np.pi)
    y = y0 + (y1 - y0) * k ** .7
    rows = np.array([-.5, -.17, .17, .5]) * high
    Y = y[:, None] + rows * (1 - .12 * (1 - k[:, None]))
    R = around(field, Y, a[:, None])
    R = np.maximum(R, blur(R, 2))
    # The ends run onto the goggle's frame.
    e = lens_point(np.array([.136]), np.array([0.0]))[0]
    re = np.hypot(e[0] - H[0], e[2] - H[2]) + .002
    w = K.step(.42, 0, np.minimum(a - a0, 2 * np.pi - a0 - a))[:, None]
    R = R * (1 - w) + np.maximum(re, R * .985) * w
    lift = np.array([.0025, .0048, .0048, .0025])
    pts = lambda r, yy: np.stack([H[0] + np.sin(a)[:, None] * r, yy, H[2] + np.cos(a)[:, None] * r], axis=-1)
    top = pts(R + lift, Y)
    inn = pts(R[:, [0, 3]] - .004, Y[:, [0, 3]])
    g = np.concatenate([inn[:, :1], top, inn[:, 1:]], axis=1)
    m = g.shape[1]
    f = [[i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1] for i in range(n - 1) for j in range(m - 1)]
    return g.reshape(-1, 3), f


def clips(field):
    """A block each side where the strap meets the frame."""
    out = []
    for s in (-1, 1):
        c = lens_point(np.array([.140 * s]), np.array([0.0]), .001)[0]
        a = s * .140 / LENS_R
        x, z = np.array([np.cos(a), 0, -np.sin(a)]), np.array([np.sin(a), 0, np.cos(a)])
        v, f = brick(.014, .017, .0065, .004)
        out.append((c + v[:, :1] * x + v[:, 1:2] * [0, 1, 0] + v[:, 2:] * z, f))
    return out


def brick(w, h, d, r):
    """Half sizes, with chamfered edges: 24 corners."""
    v, f = [], []
    b = bpy.data.meshes.new("t")
    import bmesh
    m = bmesh.new(); bmesh.ops.create_cube(m, size=2)
    for q in m.verts:
        q.co = Vector((q.co.x * w, q.co.y * h, q.co.z * d))
    bmesh.ops.bevel(m, geom=list(m.edges), offset=r, segments=1, affect="EDGES", profile=.5)
    m.verts.ensure_lookup_table()
    v = np.array([q.co for q in m.verts]); f = [[x.index for x in q.verts] for q in m.faces]
    m.free(); bpy.data.meshes.remove(b)
    return v, f


# ------------------------------------------------------- flaps and pockets

def stitched(w, h, t, edge=.004, inset=.0065, more=None):
    """Rounded edge, a line of stitches inside it."""
    roll = rounded(w, h, edge, t * .8)

    def g(A, B):
        e = np.minimum(w / 2 - np.abs(A), h / 2 - np.abs(B))
        along = np.where(w / 2 - np.abs(A) < h / 2 - np.abs(B), B, A)
        d = roll(A, B)
        d = d - .0009 * np.exp(-((e - inset) / .0016) ** 2)
        d = d + .0007 * np.exp(-((e - inset) / .0012) ** 2) * (np.mod(along, .0072) < .0046)
        return d + (more(A, B) if more else 0)
    return g


def studs(points, r=.0065, t=.0022):
    def g(A, B):
        d = 0
        for x, y in points:
            q = np.hypot(A - x, B - y)
            d = d + t * np.sqrt(np.maximum(1 - (q / r) ** 2, 0)) - .0008 * np.exp(-((q - r) / .0012) ** 2) - .0007 * np.exp(-(q / .002) ** 2)
        return d
    return g


def zipper(w, h):
    """Two tapes and a row of teeth down the long side (b)."""
    def g(A, B):
        d = -.0010 * np.exp(-((np.abs(A) - .0042) / .0012) ** 2)
        tooth = np.where(np.abs(A) < .0034, .0014 * (np.mod(B + np.where(A > 0, .0024, 0), .0048) < .0026), 0)
        return d + tooth
    return g


def laid(t, spec, dense):
    """Build a patch light or dense from the same description."""
    at, n, up, size, thick, grid, stiff, shape = spec
    if not dense:
        return patch(t, at, n, up, size, thick, grid, stiff)
    step = .0014 if max(size) < .3 else .0018
    g = (int(size[0] / step) + 1, int(size[1] / step) + 1)
    return patch(t, at, n, up, size, thick, g, stiff, shape)


def jacket_patches():
    """Everything sewn onto the shell: (description, material slot)."""
    r = lambda a, v: np.array([v[0] * np.cos(a) - v[1] * np.sin(a), v[0] * np.sin(a) + v[1] * np.cos(a), 0])
    z, up = (0, 0, 1), (0, 1, 0)
    P = {}
    P["flap"] = ((0.004, 1.150, .1), z, up, (.066, .735), .0060, (4, 24), .75, stitched(.066, .735, .006, more=studs([(0, .30), (0, .13), (0, -.04), (0, -.21)]))), 0
    P["chest"] = ((.112, 1.275, .1), (.18, 0, 1), up, (.112, .118), .0085, (6, 6), .85, stitched(.112, .118, .0085)), 0
    P["chest_flap"] = ((.112, 1.325, .1), (.18, .10, 1), up, (.120, .044), .0150, (6, 4), .9, stitched(.120, .044, .010, more=studs([(-.04, -.010), (.04, -.010)]))), 1
    P["welt"] = ((-.108, 1.285, .1), (-.18, 0, 1), r(.42, (0, 1)), (.020, .150), .0045, (3, 7), .9, stitched(.020, .150, .0045, .003, .0035)), 1
    P["zip"] = ((-.108, 1.285, .1), (-.18, 0, 1), r(.42, (0, 1)), (.0105, .138), .0062, (2, 7), .9, zipper(.0105, .138)), 13
    for s, k in ((-1, "l"), (1, "r")):
        P["hip_" + k] = ((s * .118, .905, .1), (s * .35, 0, 1), r(s * -.10, (0, 1)), (.135, .120), .0075, (6, 5), .8, stitched(.135, .120, .0075)), 0
        P["hip_flap_" + k] = ((s * .120, .965, .1), (s * .35, .05, 1), r(s * -.10, (0, 1)), (.146, .050), .0140, (7, 4), .85, stitched(.146, .050, .010, more=studs([(-.050, -.012), (.050, -.012)]))), 0
    for s, u, _ in T.SIDES:
        A = K.AXIS[u + 1]; m = K.MODEL[u + 1]
        out = K.unit(-m[:3, 0] * s * .8 + np.array([0, .7, 0]))
        c = K.JOINT[u + 2] + A * (T.CUFF - .029)
        P[f"cuff_{s}"] = (c, out, np.cross(A, out) , (.030, .085), .0050, (4, 6), .5, stitched(.030, .085, .005, .003, .004)), 5
    B, A = K.JOINT[6], K.AXIS[6]
    P["badge"] = (B + A * .135, K.unit([-.45, .62, .62]), K.unit(-A), (.046, .052), .0028, (4, 4), .8, stitched(.046, .052, .0028, .002, .004)), 5
    return P


def pants_patches():
    P = {}
    for s, _, t in T.SIDES:
        a, b = K.JOINT[t], K.JOINT[t + 1]
        d = K.unit(b - a)
        n = K.unit(np.array([s, 0, -.12]))
        c = a + d * .285
        P[f"cargo_{s}"] = (c + [s * .1, 0, 0], n, -d, (.150, .165), .0170, (6, 6), .85, stitched(.150, .165, .017, .008, .013)), 7
        P[f"cargo_flap_{s}"] = (c - d * .070 + [s * .1, 0, 0], n, -d, (.162, .056), .0245, (7, 4), .9, stitched(.162, .056, .012, more=studs([(-.054, -.012), (.054, -.012)]))), 7
    return P


# -------------------------------------------------------------------- cords

def hang(a, b, sag, n=7, out=(0, 0, .0)):
    a, b = np.asarray(a, float), np.asarray(b, float)
    t = np.linspace(0, 1, n)[:, None]
    return a + (b - a) * t + np.array([0, -sag, 0]) * (4 * t * (1 - t)) + np.asarray(out) * np.sin(t * np.pi)


def tail(root, side, length=.30, w=.044, n=8):
    """One end of the bandana, from the knot down the back. Two sides, one sheet; the slot keeps it lit from both."""
    t = np.linspace(0, 1, n)
    x = side * (.012 + .040 * t)
    y = -length * t
    z = -.055 * np.sin(np.minimum(t * 2.4, 1.0) * np.pi / 2) - .018 * np.sin(t * 7)
    half = w / 2 * (.45 + .65 * np.minimum(t * 3, 1)) * np.where(t > .97, .12, 1) 
    c = np.asarray(root, float) + np.stack([x, y, z], axis=1)
    v = np.concatenate([c + np.stack([-half, 0 * t, .006 * np.sin(t * 9)], axis=1), c + np.stack([half, 0 * t, -.006 * np.sin(t * 9)], axis=1)])
    f = [[i, n + i, n + i + 1, i + 1] for i in range(n - 1)]
    return v, f, np.concatenate([t, t])


def laces(dense=True):
    """Foot space: five crossings over the instep and a bow's two loops."""
    out = []
    ys = np.linspace(0, 1, 6)
    front = lambda t: np.array([0, .098 + .085 * t, .112 - .072 * t])
    for i in range(5):
        for s in (-1, 1):
            a, b = front(ys[i]) + [s * -.021, 0, -.004], front(ys[i + 1]) + [s * .021, 0, -.004]
            out.append(tube(hang(a, b, -.0035, 4, (0, 0, .003)), .0034, 4))
    return out
