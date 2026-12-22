"""
What the Drifthound's surface is at each point: which bones carry it, what
color the hide is, how wet, how bare, and how the coat grows on it.
"""
import numpy as np
from npart import sphere
from shape import HEAD, J, PARTS, noise, step, bump, torso, tail
import head as H

BONES = ["chest", "rump", "neck", "head", "jaw", "tongue", "snarl", "earL", "earR", "tail0", "tail1", "tail2", "tail3"] + [
    f"{b}{s}" for b in ("blade", "upperF", "foreF", "wristF", "toesF", "thighH", "shankH", "cannonH", "toesH") for s in "LR"] + ["drool"]
B = {n: i for i, n in enumerate(BONES)}
TAIL = [J["tail"] + o for o in ([0, 0, 0.02], [0, 0.0, -0.18], [0, -0.13, -0.50], [0, -0.32, -0.78], [0, -0.44, -1.0])]


def _soft(d, tau):
    m = min(v.min() for v in d.values()) if False else np.minimum.reduce(list(d.values()))
    return {k: np.exp(-(v - m) / (tau[k] if isinstance(tau, dict) else tau)) for k, v in d.items()}


def body_weights(P):
    n = len(P)
    W = np.zeros((n, len(BONES)))
    L = P.copy()
    L[:, 0] = np.abs(L[:, 0])
    x, y, z = P.T
    d = {k: f(L) for k, f in PARTS.items()}
    d["torso"] = torso(P)
    d["tail"] = tail(P)
    tau = {"torso": 0.034, "tail": 0.03, "blade": 0.045, "upperF": 0.030, "foreF": 0.024, "wristF": 0.018,
           "thighH": 0.036, "shankH": 0.022, "cannonH": 0.018, "toesH": 0.018}
    w = _soft(d, tau)
    right = x < 0
    for k in PARTS:
        for s, side in (("L", ~right), ("R", right)):
            W[:, B[k + s]] += w[k] * side
    # The forepaw's toes bend by themselves.
    t = step(0.815, 0.885, z)
    for s in "LR":
        m = W[:, B["wristF" + s]].copy()
        W[:, B["wristF" + s]] = m * (1 - t)
        W[:, B["toesF" + s]] = m * t
    # The trunk, by length.
    q = w["torso"]
    r = 1 - step(-0.52, 0.14, z)
    zz = z + 0.10 * (y - 1.5)
    k = step(0.66, 1.10, zz)
    h = step(1.28, 1.50, zz)
    W[:, B["rump"]] += q * r
    W[:, B["chest"]] += q * (1 - r) * (1 - k)
    W[:, B["neck"]] += q * (1 - r) * k * (1 - h)
    W[:, B["head"]] += q * h
    q = w["tail"]
    for i in range(4):
        a, b = -TAIL[i][2], -TAIL[i + 1][2]
        lo = step(a - 0.07, a + 0.07, -z) if i else 1
        hi = step(b - 0.07, b + 0.07, -z) if i < 3 else 0
        W[:, B[f"tail{i}"]] += q * lo * (1 - hi)
    return W / W.sum(1, keepdims=True)


def head_weights(Q):
    """Q in head space."""
    n = len(Q)
    W = np.zeros((n, len(BONES)))
    ds, dj, dt = H.skull(Q), H.jaw(Q), H.tongue(Q)
    v = Q[:, 1:] - H.HINGE[1:]
    r = np.hypot(v[:, 0], v[:, 1])
    a = np.arctan2(-v[:, 0], v[:, 1])
    f = np.clip((a + 0.10) / (H.GAPE + 0.15), 0, 1)
    f = np.where(a < -1.75, 0.0, np.where(a > 1.9, 0.35 * (1 - step(1.9, 2.9, a)) + 0.0, np.where(a > H.GAPE + 0.05, 1 - 0.65 * step(H.GAPE + 0.05, 1.9, a), f)))
    f = f * f * (3 - 2 * f)
    near = np.minimum(np.abs(ds), np.abs(dj))
    p = 1 / (1 + np.exp(np.clip((dj - ds) / 0.005, -40, 40)))
    # Where neither bone's own surface is: cheek, throat, the hide under the hinge.
    m = step(0.004, 0.016, near)
    m = np.maximum(m, 1 - step(0.05, 0.13, r))
    j = p * (1 - m) + f * m
    ton = (dt < 0.004) & (dt < dj + 0.002)
    zj = H.to_jaw(Q)[:, 2]
    s = np.where(ton, step(0.10, 0.40, zj), 0)
    W[:, B["tongue"]] = s
    j = np.where(ton, 1.0, j)
    W[:, B["jaw"]] = j * (1 - s)
    rest = 1 - j
    x, y, z = Q.T
    for sd, name, long in ((1, "earL", 0.2), (-1, "earR", 0.155)):
        base = np.array([sd * 0.170, 0.150, 0.055])
        ax = np.array([sd * 0.50, 0.30, -0.81]); ax /= np.linalg.norm(ax)
        u = (Q - base) @ ax
        e = step(0.015, 0.07, u) * (H._ear(Q, sd, long, 0.5 if sd > 0 else 0.78) < 0.012)
        W[:, B[name]] = rest * e
    sn = step(0.36, 0.5, z) * (1 - step(0.70, 0.76, z)) * step(0.05, 0.085, np.abs(x)) * (1 - step(0.06, 0.105, y)) * step(-0.075, -0.03, y) * (H.bare(Q) > 0)
    W[:, B["snarl"]] = rest * sn * 0.9
    W[:, B["head"]] = np.maximum(0, rest - W[:, B["earL"]] - W[:, B["earR"]] - W[:, B["snarl"]])
    return W / np.maximum(W.sum(1, keepdims=True), 1e-9)


def smooth_weights(W, edges, times=2):
    """Average each vertex with its neighbors."""
    a, b = edges[:, 0], edges[:, 1]
    n = np.bincount(np.r_[a, b], minlength=len(W))[:, None]
    for _ in range(times):
        S = np.zeros_like(W)
        np.add.at(S, a, W[b]); np.add.at(S, b, W[a])
        W = 0.5 * W + 0.5 * S / np.maximum(n, 1)
    return W


def pack_weights(W, k=3):
    i = np.argsort(-W, axis=1)[:, :k]
    w = np.take_along_axis(W, i, 1)
    w /= w.sum(1, keepdims=True)
    q = np.round(w * 255).astype(int)
    q[:, 0] += 255 - q.sum(1)
    i = np.where(q > 0, i, i[:, :1])
    return np.concatenate([i, q], 1).astype(np.uint8)


# -------------------------------------------------------------------- color

SOOT, HIDE, PALE = np.array([0.020, 0.018, 0.024]), np.array([0.052, 0.044, 0.052]), np.array([0.135, 0.105, 0.105])
GUM, GUMDARK, TONGUE, THROAT = np.array([0.33, 0.050, 0.055]), np.array([0.075, 0.016, 0.028]), np.array([0.36, 0.085, 0.095]), np.array([0.045, 0.004, 0.006])
RAW, BONE, BONEDARK = np.array([0.30, 0.014, 0.016]), np.array([0.62, 0.53, 0.40]), np.array([0.30, 0.215, 0.13])


def mix(a, b, t):
    t = np.asarray(t)[..., None] if np.ndim(t) else t
    return a + (b - a) * t


def body_look(P, N):
    """{rgb, stain, surf (wet, bone, code, t)} for the trunk and legs."""
    x, y, z = P.T
    n, n2 = noise(P, 9, 61), noise(P, 26, 62)
    c = mix(HIDE, SOOT, np.clip(step(1.35, 1.8, y) + 0.5 * (n - 0.5), 0, 1))
    # The bare belly and the insides of the legs are paler, and thin.
    inner = step(0.2, 0.7, -N[:, 1]) * step(0.8, 0.9, y)
    c = mix(c, PALE, np.clip(inner * 0.8 + 0.25 * (n2 - 0.4), 0, 1))
    low = 1 - step(0.10, 0.5, y)
    c = mix(c, SOOT * 0.9, low * 0.75)
    pad = (y < 0.05) & (N[:, 1] < -0.3)
    c[pad] = [0.022, 0.016, 0.018]
    fore = z > 0.2
    st = np.where(fore, np.clip(1.15 - y * 0.75, 0.12, 0.95), np.clip(0.55 - 0.45 * y, 0.05, 0.5))
    st = np.maximum(st, step(0.55, 1.2, z) * (1 - step(1.25, 1.75, y)) * 0.9)
    surf = np.zeros((len(P), 4))
    return c, st, surf


def head_look(Q, N):
    x, y, z = Q.T
    J_ = H.to_jaw(Q)
    ds, dj, dt = H.skull(Q), H.jaw(Q), H.tongue(Q)
    onjaw = dj < ds
    side = np.sign(x)
    n, n2, n3 = noise(Q, 30, 71), noise(Q, 85, 72), noise(Q, (40, 160, 160), 73)
    c = mix(SOOT, HIDE, np.clip(0.55 + 1.3 * (n - 0.5), 0, 1))
    c = mix(c, np.array([0.085, 0.060, 0.066]), 0.55 * step(0.35, 0.6, z) * step(0.4, 0.7, n2))
    wet = np.zeros(len(Q))
    # Gums and the roof of the mouth above, the trough below.
    up = (~onjaw) & (z > 0.19) & (y < H.lip_y(z, side) - 0.003) & (np.abs(x) < 0.16)
    lo = onjaw & (J_[:, 2] > 0.06) & (J_[:, 1] > H.low_lip_y(J_[:, 2], side) + 0.002) & (np.abs(x) < H.jaw_w(J_[:, 2]) - 0.001)
    mouth = up | lo
    # Between the bones: the cheek's strands and the throat.
    v = Q[:, 1:] - H.HINGE[1:]
    r, a = np.hypot(v[:, 0], v[:, 1]), np.arctan2(-v[:, 0], v[:, 1])
    web = (np.minimum(ds, dj) > 0.006) & (a > -0.45) & (a < H.GAPE + 0.2) & (r < 0.24) & (np.abs(x) < 0.15) & (dt > 0.003)
    gum = mix(GUM, GUMDARK, np.clip(1.6 * (n - 0.42), 0, 1))
    c = np.where((mouth | web)[:, None], gum, c)
    wet[mouth | web] = 1
    deep = np.clip(step(0.30, 0.16, z) if False else 1 - step(0.10, 0.30, r), 0, 1)
    c = np.where((mouth | web)[:, None], mix(c, THROAT, deep * 0.95), c)
    ton = dt < 0.004
    c[ton] = mix(TONGUE, GUMDARK, np.clip(1.2 * (n2 - 0.45) + 0.35 * (1 - step(0.1, 0.3, J_[:, 2])), 0, 1))[ton]
    wet[ton] = 1
    # Torn to the bone, red at the edge.
    w = H.bare(Q)
    raw = bump(w, 0.003, 0.0075) * (~mouth)
    bone = step(0.001, -0.006, w) * (~onjaw) * (~mouth)
    c = mix(c, mix(BONE, BONEDARK, np.clip(1.5 * (n3 - 0.45), 0, 1)), bone)
    c = mix(c, RAW, np.clip(raw * 1.1, 0, 1))
    wet = np.maximum(wet, raw)
    g = H.slashes(Q)
    c = mix(c, np.array([0.20, 0.10, 0.10]), 0.8 * bump(g, 0.004, 0.008) * (~mouth))
    nose = sphere(Q, (0, 0.05, 0.80), 0.055) < 0
    c[nose & ~mouth] = [0.012, 0.010, 0.013]
    wet[nose] = np.maximum(wet[nose], 0.55)
    st = np.clip(0.35 + (z - 0.05) * 1.5, 0.3, 0.95)
    st = np.where(y > 0.14, st * 0.6, st)
    st = np.where(onjaw, 0.95, st)
    surf = np.stack([wet, bone * (1 - np.clip(raw, 0, 1)), np.zeros_like(wet), np.zeros_like(wet)], 1)
    return c, st, surf


# --------------------------------------------------------------------- coat

def _unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)


def body_coat(P, N):
    """flow (n, 3), and length m, lift, dark 0..1, matted 0..1."""
    x, y, z = P.T
    ax, s = np.abs(x), np.sign(x)
    L = P.copy(); L[:, 0] = ax
    d = {k: f(L) for k, f in PARTS.items()}
    d["torso"], d["tail"] = torso(P), tail(P)
    w = _soft(d, 0.03)
    tot = sum(w.values())
    w = {k: v / tot for k, v in w.items()}
    n, n2 = noise(P, 5, 81), noise(P, 14, 82)

    # The trunk: a mane from the skull over the hump, short on ribs and belly.
    mane = step(0.02, 0.42, z + 0.30 * (y - 1.45))
    top = step(0.25, 0.85, N[:, 1])
    under = step(0.15, 0.75, -N[:, 1])
    tl = 0.075 + 0.24 * mane + 0.09 * mane * top
    tl = tl + 0.10 * top * (1 - mane)
    tl = np.where(z < 0.45, tl * (1 - 0.35 * under * (1 - mane)), tl)
    keel = under * step(-0.15, 0.15, z) * (1 - step(0.75, 0.95, z))
    tl = tl + 0.07 * keel * (ax < 0.13)
    tl = tl * (1 - 0.6 * bump(z, -0.38, 0.16) * (1 - top))
    lift = 0.16 + 0.30 * mane + 0.42 * mane * top * step(0.0, 0.25, 0.3 - ax)
    front = step(0.80, 1.0, z) * (1 - step(1.35, 1.6, y))
    f = np.stack([s * (0.18 + 0.35 * top * mane), -0.55 - 0.5 * under - 0.6 * front + 0.25 * top, -1.0 + 0.75 * front], 1)
    rump = 1 - step(-1.0, -0.7, z)
    f[:, 1] -= 0.9 * rump * (1 - top)
    dark = np.clip(0.42 + 0.9 * step(1.35, 1.95, y) + 0.25 * top - 0.75 * under - 0.25 * front, 0, 1)

    out = {"torso": (f, tl, lift, dark)}
    down = lambda dx, dz: np.stack([s * dx, -np.ones_like(x), dz * np.ones_like(x)], 1)
    back = step(0.1, 0.8, -N[:, 2])
    out["blade"] = (down(0.15, -0.75), 0.27 + 0 * x, 0.34 + 0 * x, np.clip(0.55 + 0.6 * step(1.45, 1.9, y), 0, 1))
    out["upperF"] = (down(0.05, -0.55), 0.18 + 0.13 * back, 0.28 + 0.15 * back, 0.50 - 0.25 * back)
    fy = step(0.18, 0.75, y)
    out["foreF"] = (down(0.0, -0.32), 0.050 + 0.055 * fy + 0.13 * back * step(0.25, 0.6, y), 0.16 + 0.25 * back, 0.72 - 0.45 * back)
    out["wristF"] = (np.stack([0 * x, -0.45 + 0 * x, 0.6 + 0 * x], 1), 0.050 * step(0.03, 0.07, y) + 0.02, 0.15 + 0 * x, 0.75 + 0 * x)
    out["thighH"] = (down(0.05, -0.55), 0.105 + 0.10 * back, 0.2 + 0.15 * back, 0.55 - 0.35 * back + 0.3 * step(1.2, 1.5, y))
    out["shankH"] = (down(0.0, -0.6), 0.052 + 0.05 * back, 0.15 + 0.15 * back, 0.65 - 0.3 * back)
    out["cannonH"] = (down(0.0, 0.3), 0.038 + 0 * x, 0.12 + 0 * x, 0.75 + 0 * x)
    out["toesH"] = (np.stack([0 * x, -0.45 + 0 * x, 0.6 + 0 * x], 1), 0.042 * step(0.03, 0.07, y) + 0.016, 0.12 + 0 * x, 0.75 + 0 * x)
    out["tail"] = (np.stack([s * 0.12, -0.55 * step(-1.1, -1.3, z) if False else -0.35 + 0 * x, -1.0 + 0 * x], 1), 0.30 + 0 * x, 0.30 + 0 * x, np.clip(0.75 + 0.5 * N[:, 1], 0.1, 1))
    F, len_, lift, dark = 0, 0, 0, 0
    for k, (a, b, c, e) in out.items():
        q = w[k]
        F = F + _unit(a) * q[:, None]; len_ = len_ + b * q; lift = lift + c * q; dark = dark + e * q
    # Whorls, and bald where it has been scratched off.
    swirl = np.stack([noise(P, 3.5, 91) - 0.5, noise(P, 3.5, 92) - 0.5, noise(P, 3.5, 93) - 0.5], 1)
    F = F + swirl * 0.55
    F = _unit(F - N * np.sum(F * N, 1, keepdims=True))
    len_ = len_ * (0.80 + 0.45 * n)
    pad = (y < 0.045) | ((y < 0.07) & (N[:, 1] < 0))
    len_ = np.where(pad, 0, len_)
    dark = np.clip(dark + 0.35 * (n2 - 0.5), 0, 1)
    mat = np.clip(mane * 0.7 + 0.8 * (n - 0.45) + 0.4 * front, 0, 1)
    return F, len_, lift, dark, mat


def head_coat(Q, N):
    x, y, z = Q.T
    s, ax = np.sign(x), np.abs(x)
    J_ = H.to_jaw(Q)
    ds, dj, dt = H.skull(Q), H.jaw(Q), H.tongue(Q)
    onjaw = dj < ds
    n = noise(Q, 12, 95)
    len_ = 0.235 * (1 - step(-0.02, 0.17, z)) + 0.055 * (1 - step(0.22, 0.38, z))
    under = step(0.3, 0.8, -N[:, 1])
    f = np.stack([s * (0.45 - 0.2 * under), -0.30 + 0.25 * step(0.3, 0.9, N[:, 1]) - 0.8 * under, -1.0 + 0 * x], 1)
    lift = 0.26 + 0.22 * step(0.3, 0.8, N[:, 1])
    # Beard: under the jaw and along its back half.
    zj = J_[:, 2]
    jl = (0.17 * (1 - step(0.10, 0.44, zj)) + 0.055 * (1 - step(0.44, 0.50, zj))) * step(-0.030, -0.065, J_[:, 1])
    len_ = np.where(onjaw, jl, len_)
    lift = np.where(onjaw, 0.35, lift)
    dark = np.clip(0.85 - 0.75 * under - 0.45 * onjaw + 0.5 * (n - 0.5), 0, 1)
    # Bare: the mouth, the horns' sockets, the wounds, round the eyes.
    c, st, surf = head_look(Q, N)
    L = H.mirrored(Q)
    bald = (surf[:, 0] > 0.35) | (surf[:, 1] > 0.2) | (dt < 0.004) | (H.bare(Q) < 0.006)
    bald |= (sphere(L, (0.12, 0.09, 0.40), 0.055) < 0) | (sphere(L, (0.105, 0.19, 0.13), 0.078) < 0)
    v = Q[:, 1:] - H.HINGE[1:]
    a = np.arctan2(-v[:, 0], v[:, 1])
    bald |= (a > -0.4) & (a < H.GAPE + 0.05) & (ax < 0.155) & (np.hypot(v[:, 0], v[:, 1]) < 0.3) & (z > 0.10)
    len_ = np.where(bald, 0, len_ * (0.8 + 0.4 * n))
    F = _unit(f + 0.3 * np.stack([noise(Q, 9, 96) - 0.5, noise(Q, 9, 97) - 0.5, 0 * x], 1))
    F = _unit(F - N * np.sum(F * N, 1, keepdims=True))
    return F, len_, lift, dark, np.clip(0.35 + 0.6 * (n - 0.4), 0, 1)
