"""
The skeleton, the pose the rider is modeled in, skin weights and the way back
to the bind pose.

The game's bind pose has the arms hanging against the body and the legs side
by side, which leaves no room for a wide jacket or baggy pants. So everything
is modeled in a riding pose (arms out, feet apart, knees and elbows a little
bent), weighted there, and taken back to the bind pose through the same
transform the vertex shader runs forward: at the modeled pose the game shows
exactly what was modeled.

The transform is linear blend skinning with an orthonormal blend and a center
of rotation per vertex (the joint it bends around), so elbows and knees keep
their volume. `skin()` here and `skinBlend` in shaders/lib/charSkin.wgsl are
the same code.
"""
import numpy as np

ROOT, SPINE, CHEST, NECK, HEAD, HOOD = range(6)
UPPER_L, FORE_L, HAND_L, UPPER_R, FORE_R, HAND_R = range(6, 12)
THIGH_L, SHIN_L, FOOT_L, THIGH_R, SHIN_R, FOOT_R = range(12, 18)
N = 18

# game/src/character/figure.js BIND: joint, direction, front reference.
BIND = np.array([
    0, 0.95, 0, 0, 1, 0, 0, 0, 1,
    0, 1.06, 0, 0, 1, 0, 0, 0, 1,
    0, 1.26, 0, 0, 1, 0, 0, 0, 1,
    0, 1.46, 0, 0, 1, 0, 0, 0, 1,
    0, 1.55, 0, 0, 1, 0, 0, 0, 1,
    0, 1.55, 0, 0, 1, 0, 0, 0, 1,
    -0.185, 1.400, 0.000, -0.16, -0.987, 0, 0, 0, 1,
    -0.230, 1.123, 0.000, -0.05, -0.997, 0.06, 0, 0, 1,
    -0.243, 0.866, 0.016, -0.02, -0.992, 0.12, 0, 0, 1,
    0.185, 1.400, 0.000, 0.16, -0.987, 0, 0, 0, 1,
    0.230, 1.123, 0.000, 0.05, -0.997, 0.06, 0, 0, 1,
    0.243, 0.866, 0.016, 0.02, -0.992, 0.12, 0, 0, 1,
    -0.100, 0.900, 0, 0, -1, 0, 0, 0, 1,
    -0.100, 0.460, 0, 0, -1, 0, 0, 0, 1,
    -0.100, 0.090, 0, 0, 0, 1, 0, 1, 0,
    0.100, 0.900, 0, 0, -1, 0, 0, 0, 1,
    0.100, 0.460, 0, 0, -1, 0, 0, 0, 1,
    0.100, 0.090, 0, 0, 0, 1, 0, 1, 0,
], float).reshape(18, 9)
UPPER_LEN, FORE_LEN, THIGH_LEN, SHIN_LEN = 0.28, 0.26, 0.44, 0.37


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def frame(p, d, ref):
    """setFrameFromDir: +Y along d, Z near ref. 4x4, columns X Y Z origin."""
    y = unit(d)
    x = np.cross(y, ref)
    if np.linalg.norm(x) < 1e-5:
        x = np.cross(y, [1, 0, 0])
    x = unit(x)
    z = np.cross(x, y)
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = x, y, z, p
    return m


def bind():
    return np.array([frame(b[:3], b[3:6], b[6:]) for b in BIND])


INV = np.linalg.inv(bind())
F, U = np.array([0, 0, 1.0]), np.array([0, 1.0, 0])


def pose(upper=(0.80, -0.58, 0.10), fore=(0.62, -0.46, 0.63), thigh=(0.21, -0.94, 0.27), shin=(0.14, -0.95, -0.27),
         head_yaw=0.0, chest_pitch=0.0, left=None):
    """World frames of a symmetric pose; directions are the right side's. `left` overrides that side."""
    W = bind()
    def pitch(a):
        c, s = np.cos(a), np.sin(a)
        return np.array([[1, 0, 0], [0, c, -s], [0, s, c]]).T
    P = pitch(-chest_pitch)
    up, fw, rt = P @ U, P @ F, np.array([1.0, 0, 0])
    chest = BIND[CHEST, :3]
    W[CHEST] = frame(chest, up, fw)
    W[NECK] = frame(chest + up * 0.2, up, fw)
    hf = np.array([np.sin(head_yaw), 0, np.cos(head_yaw)])
    W[HEAD] = W[HOOD] = frame(chest + up * 0.29, U, hf)
    for s, (ub, fb, hb, tb, sb, ft) in ((-1, (6, 7, 8, 12, 13, 14)), (1, (9, 10, 11, 15, 16, 17))):
        o = dict(upper=upper, fore=fore, thigh=thigh, shin=shin)
        if s < 0 and left:
            o.update(left)
        g = {k: unit(np.array(v) * [s, 1, 1]) for k, v in o.items()}
        sh = chest + rt * 0.185 * s + up * 0.14
        el = sh + g["upper"] * UPPER_LEN
        ha = el + g["fore"] * FORE_LEN
        W[ub], W[fb], W[hb] = frame(sh, g["upper"], fw), frame(el, g["fore"], fw), frame(ha, g["fore"], fw)
        hip = BIND[tb, :3]
        kn = hip + g["thigh"] * THIGH_LEN
        an = kn + g["shin"] * SHIN_LEN
        W[tb], W[sb], W[ft] = frame(hip, g["thigh"], F), frame(kn, g["shin"], F), frame(an, F, U)
    return W


MODEL = pose()
JOINT = MODEL[:, :3, 3]            # joints in the modeled pose
AXIS = MODEL[:, :3, 1]             # bone directions there
# The joint shared by two bones, bind pose.
PIVOTS = [(ROOT, SPINE, SPINE), (SPINE, CHEST, CHEST), (CHEST, NECK, NECK), (NECK, HEAD, HEAD), (CHEST, HEAD, NECK), (CHEST, HOOD, NECK), (NECK, HOOD, HEAD),
          (ROOT, CHEST, SPINE), (HEAD, HOOD, HEAD)]
for a in (6, 9):
    PIVOTS += [(CHEST, a, a), (SPINE, a, a), (NECK, a, a), (a, a + 1, a + 1), (a + 1, a + 2, a + 2)]
for t in (12, 15):
    PIVOTS += [(ROOT, t, t), (SPINE, t, t), (t, t + 1, t + 1), (t + 1, t + 2, t + 2)]


def centers(w):
    """Center of rotation per vertex, bind pose: the joints it bends at, by how much each matters."""
    c = np.zeros((len(w), 3)); k = np.zeros(len(w))
    for a, b, j in PIVOTS:
        q = w[:, a] * w[:, b]
        c += q[:, None] * BIND[j, :3]; k += q
    # Two thighs meet at the crotch: turn about the middle of the hips.
    q = w[:, THIGH_L] * w[:, THIGH_R]
    c += q[:, None] * np.array([0, 0.9, 0]); k += q
    lone = k < 1e-6
    c[~lone] /= k[~lone][:, None]
    c[lone] = BIND[np.argmax(w[lone], axis=1), :3]
    return c


def blend(world, w, c):
    """Rotation and moved center per vertex for skin matrices world * inverse bind."""
    M = world @ INV
    B = np.einsum("nb,bij->nij", w, M[:, :3, :3])
    for _ in range(3):
        x, y, z = B[:, :, 0], B[:, :, 1], B[:, :, 2]
        co = np.stack([np.cross(y, z), np.cross(z, x), np.cross(x, y)], axis=2)
        det = np.einsum("ni,ni->n", x, co[:, :, 0])
        B = 0.5 * (B + co / np.maximum(det, 1e-4)[:, None, None])
    ch = np.concatenate([c, np.ones((len(c), 1))], axis=1)
    m = np.einsum("nb,bij,nj->ni", w, M[:, :3, :], ch)
    return B, m


def unpose(p, w, world=None):
    """Modeled pose to bind pose. Returns bind positions, centers and the rotations (bind to modeled)."""
    c = centers(w)
    R, m = blend(MODEL if world is None else world, w, c)
    return np.einsum("nji,nj->ni", R, p - m) + c, c, R


def skin(p, w, c, world):
    R, m = blend(world, w, c)
    return np.einsum("nij,nj->ni", R, p - c) + m, R


# ------------------------------------------------------------------ weights

def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def seg(P, a, b):
    """Distance from a segment, and meters along it (unclamped)."""
    d = unit(b - a)
    u = (P - a) @ d
    t = np.clip(u, 0, np.linalg.norm(b - a))
    return np.linalg.norm(P - a - t[:, None] * d, axis=1), u


def top4(w):
    """Keep the four strongest, summing to one."""
    w = np.maximum(w, 0)
    if w.shape[1] > 4:
        cut = np.sort(w, axis=1)[:, -4][:, None]
        w = np.where(w >= cut, w, 0)
    return w / w.sum(axis=1, keepdims=True)


def spine(P, w, scale):
    """Pelvis to chest up the back."""
    y = P[:, 1]
    a, b = step(0.93, 1.09, y), step(1.12, 1.32, y)
    w[:, ROOT] += scale * (1 - a)
    w[:, SPINE] += scale * a * (1 - b)
    w[:, CHEST] += scale * a * b


def w_jacket(P):
    w = np.zeros((len(P), N))
    left = np.ones(len(P))
    for s, u in ((-1, UPPER_L), (1, UPPER_R)):
        sh, el, ha = JOINT[u], JOINT[u + 1], JOINT[u + 2]
        x = P[:, 0] * s
        d1, a1 = seg(P, sh, el)
        d2, a2 = seg(P, el, ha)
        d = np.minimum(d1, d2)
        arm = step(-0.075, 0.075, (x - 0.205) * 0.94 + (1.36 - P[:, 1]) * 0.18) * (1 - step(0.115, 0.19, d))
        far = step(0.27, 0.30, x)
        arm = np.maximum(arm, far)
        # Elbow: blend across the plane that halves the bend.
        n = unit(AXIS[u] + AXIS[u + 1])
        k = step(-0.075, 0.075, (P - el) @ n)
        w[:, u] += arm * (1 - k)
        w[:, u + 1] += arm * k
        left -= arm
    left = np.maximum(left, 0)
    # The skirt: rides up with the thighs, more in front.
    y, z = P[:, 1], P[:, 2]
    low = step(0.98, 0.76, y) * left
    f = low * (0.42 + 0.32 * step(-0.10, 0.12, z))
    r = step(-0.09, 0.09, P[:, 0])
    w[:, THIGH_L] += f * (1 - r); w[:, THIGH_R] += f * r
    spine(P, w, left - f)
    return top4(w)


def w_pants(P):
    w = np.zeros((len(P), N))
    r = step(-0.035, 0.035, P[:, 0])
    left = np.ones(len(P))
    for s, t, side in ((-1, THIGH_L, 1 - r), (1, THIGH_R, r)):
        hip, kn, an = JOINT[t], JOINT[t + 1], JOINT[t + 2]
        along = (P - hip) @ AXIS[t]
        leg = side * step(-0.05, 0.15, along)
        n = unit(AXIS[t] + AXIS[t + 1])
        k = step(-0.085, 0.085, (P - kn) @ n)
        w[:, t] += leg * (1 - k)
        w[:, t + 1] += leg * k
        left -= leg
    spine(P, w, np.maximum(left, 0))
    return top4(w)


def w_bone(b):
    def f(P):
        w = np.zeros((len(P), N)); w[:, b] = 1
        return w
    return f


def w_neck(P):
    """Gaiter and anything between the collar and the helmet."""
    w = np.zeros((len(P), N))
    y = P[:, 1]
    a, b = step(1.43, 1.50, y), step(1.50, 1.585, y)
    w[:, CHEST] = 1 - a; w[:, NECK] = a * (1 - b); w[:, HEAD] = a * b
    return top4(w)
