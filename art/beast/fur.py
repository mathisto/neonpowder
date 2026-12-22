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
        "long": (150, 0.42, 0.86, 0.022, 2.7, 0.55), "wisp": (56, 0.40, 0.70, 0.040, 2.4, 0.40),
        "mat": (150, 0.40, 0.90, 0.045, 3.3, 0.45), "ice": (130, 0.36, 0.86, 0.030, 3.4, 0.55),
        "short": (190, 0.45, 0.80, 0.012, 2.4, 0.45)}[kind]
    # A lock is several tufts side by side, each with its own root, point, length and shade.
    k = {"long": 6, "wisp": 5, "mat": 4, "ice": 3, "short": 10}[kind]
    roots = np.linspace(-1, 1, k) * spread * (1 - 1 / k)
    ends = roots * (0.80 if kind != "short" else 1.0) + rng.normal(0, 0.035 if kind != "short" else 0.022, k)
    tint = rng.uniform(0.72, 1.0, k)
    over = rng.permutation(k)
    reach = rng.uniform(0.55, 0.985, k)
    reach[rng.integers(k)] = 0.985
    twist = rng.uniform(0, 6.28, k)
    for i in range(n):
        # Tufts lie over one another whole.
        g = over[min(k - 1, i * k // n)] if i > n * 0.35 else rng.integers(k)
        depth = i / n
        side = np.clip(rng.normal(0, 0.55), -1, 1)
        x0 = roots[g] + side * spread * 1.35 / k
        l = reach[g] * (1 - (rng.random() ** 2.2) * short)
        u = v / l
        c = np.clip(u, 0, 1)
        pull = conv * c ** 1.15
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
        tone = tint[g] * rng.uniform(0.60, 1.0) * (0.50 + 0.50 * depth)
        cyl = 0.72 + 0.28 * np.sqrt(np.clip(1 - np.clip(q[ok], -1, 1) ** 2, 0, 1))
        shade = tone * cyl
        # Whatever is over a strand shades it.
        G[ry, rx] = G[ry, rx] * (1 - a) * (1 - 0.0 * a) + shade * a
        lean = 0.5 + 0.5 * np.clip(0.55 * np.clip(q[ok], -1, 1) + 0.45 * side, -1, 1)
        Bn[ry, rx] = Bn[ry, rx] * (1 - a) + lean * a
        A[ry, rx] = np.maximum(A[ry, rx], a)
    if kind == "ice":
        # Beads frozen on, thicker to the tip.
        yy, xx = np.mgrid[0:h, 0:w]
        for _ in range(26):
            g = rng.integers(k)
            u = 1 - rng.random() ** 1.6 * 0.75
            c = u
            x = (0.5 + roots[g] + (ends[g] - roots[g]) * c + rng.normal(0, 0.02 * (1.2 - u))) * w
            y = u * reach[g] * h
            rx_, ry_ = rng.uniform(3, 8) * SS, rng.uniform(12, 34) * SS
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
