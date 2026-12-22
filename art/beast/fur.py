"""
The coat's picture: locks of hair, modeled strand by strand and drawn flat.

Eight tiles across and two down. Red is how much hair is there, green how light
it is (each strand its own shade, dark where others lie over it), blue which
way its surface leans across the lock. The root is at the bottom of a tile.
Top row, then bottom: 0-4 long locks, 5-7 thin wisps, 8-10 matted, 11-12 with
ice in them, 13-15 short hair.
"""
import numpy as np

W, H, SS = 128, 512, 2


def lock(rng, kind):
    w, h = W * SS, H * SS
    A, G, Bn = np.zeros((h, w)), np.zeros((h, w)), np.full((h, w), 0.5)
    v = (np.arange(h) + 0.5) / h
    n, spread, conv, wave, thick, short = {
        "long": (120, 0.40, 0.72, 0.030, 3.2, 0.50), "wisp": (46, 0.38, 0.45, 0.045, 2.7, 0.35),
        "mat": (130, 0.34, 0.60, 0.055, 4.0, 0.55), "ice": (120, 0.36, 0.78, 0.030, 3.8, 0.62),
        "short": (150, 0.44, 0.12, 0.020, 3.0, 0.30)}[kind]
    # Locks end in a few points, not one.
    k = {"long": 3, "wisp": 4, "mat": 3, "ice": 2, "short": 9}[kind]
    ends = np.linspace(-1, 1, k) * spread * (0.62 if kind != "short" else 0.95) + rng.normal(0, 0.03, k)
    reach = rng.uniform(0.70, 0.985, k)
    reach[rng.integers(k)] = 0.985
    twist = rng.uniform(0, 6.28, k)
    for i in range(n):
        g = rng.integers(k)
        depth = i / n
        x0 = np.clip(rng.normal(0, 0.55), -1, 1) * spread if kind != "short" else rng.uniform(-1, 1) * spread
        l = reach[g] * (1 - (rng.random() ** 2.2) * short)
        u = v / l
        c = np.clip(u, 0, 1)
        pull = conv * c ** 1.4
        x = x0 * (1 - pull) + ends[g] * pull
        # The point itself: the strands of one end close up.
        x = x + wave * np.sin(u * rng.uniform(3, 6) + twist[g]) * c + rng.normal(0, 0.010) * c * 3
        if kind == "mat":
            x = x + 0.028 * np.sin(u * 17 + twist[g] + depth * 5) * c
        t = thick * SS * 0.5 * rng.uniform(0.7, 1.2) * np.sqrt(np.clip(1 - u, 0, 1)) * (0.75 + 0.25 * np.clip(1 - depth, 0, 1))
        rows = np.nonzero(u < 1)[0]
        cx = (0.5 + x[rows]) * w
        r = int(np.ceil(thick * SS)) + 2
        off = np.arange(-r, r + 1)
        px = np.floor(cx).astype(int)[:, None] + off
        q = (px + 0.5 - cx[:, None]) / np.maximum(t[rows], 0.35)[:, None]
        cov = np.clip((1.15 - np.abs(q)) * np.maximum(t[rows], 0.35)[:, None], 0, 1) * np.clip(t[rows] / 0.5, 0, 1)[:, None]
        ok = (px >= 1) & (px < w - 1)
        ry = np.broadcast_to(rows[:, None], px.shape)[ok]
        rx = px[ok]
        a = cov[ok]
        tone = rng.uniform(0.62, 1.0) * (0.42 + 0.58 * depth)
        cyl = 0.72 + 0.28 * np.sqrt(np.clip(1 - np.clip(q[ok], -1, 1) ** 2, 0, 1))
        shade = tone * cyl
        # Whatever is over a strand shades it.
        G[ry, rx] = G[ry, rx] * (1 - a) * (1 - 0.0 * a) + shade * a
        lean = 0.5 + 0.5 * np.clip(0.55 * np.clip(q[ok], -1, 1) + 0.9 * (rx / w - 0.5), -1, 1)
        Bn[ry, rx] = Bn[ry, rx] * (1 - a) + lean * a
        A[ry, rx] = np.maximum(A[ry, rx], a)
    if kind == "ice":
        # Beads frozen on, thicker to the tip.
        yy, xx = np.mgrid[0:h, 0:w]
        for _ in range(26):
            g = rng.integers(k)
            u = 1 - rng.random() ** 1.6 * 0.75
            c = u
            x = (0.5 + ends[g] * conv * c ** 1.4 + rng.normal(0, 0.05 * (1.2 - u))) * w
            y = u * reach[g] * h
            rx_, ry_ = rng.uniform(6, 15) * SS * 0.8, rng.uniform(14, 40) * SS * 0.8
            q = ((xx - x) / rx_) ** 2 + ((yy - y) / ry_) ** 2
            m = q < 1
            hgt = np.sqrt(1 - q[m])
            A[m] = 1
            G[m] = 0.75 + 0.25 * hgt
            Bn[m] = 0.5 + 0.5 * ((xx[m] - x) / rx_)
    # Under empty pixels, the nearest color, so mips do not fringe.
    down = lambda a: a.reshape(H, SS, W, SS).mean((1, 3))
    wt = A + 1e-6
    a, g, b = down(A), down(G * wt) / down(wt), down(Bn * wt) / down(wt)
    fill = a > 0.05
    row = np.where(fill.any(1), (g * fill).sum(1) / np.maximum(fill.sum(1), 1), 0.6)
    g = np.where(fill, g, row[:, None])
    return np.dstack([a, g, np.where(fill, b, 0.5)])


def atlas():
    rng = np.random.default_rng(21)
    kinds = ["long"] * 5 + ["wisp"] * 3 + ["mat"] * 3 + ["ice"] * 2 + ["short"] * 3
    rows = [np.hstack([lock(rng, k) for k in kinds[r * 8:r * 8 + 8]]) for r in (0, 1)]
    return np.vstack(rows)
