"""
Kachunk's own letters, cut from plate. Every letter is two or three pieces with a gap between them, because the
company draws everything it sells that way. The K is a ladder strap with a pawl: the first K in the name stands open,
the last one has closed.
"""
H, S, G, C = 220.0, 66.0, 13.0, 20.0  # height, stroke, gap, corner cut


def k(shut=True, w=212, stem=80, deep=34):
    """Stem and pawl. The notch and the pawl's point share one slope, so when it shuts the gap is even."""
    m, slope, arm = H / 2, 0.52, 92
    n = deep / slope
    x = stem - deep + G * 1.25 + (0 if shut else 30)
    st = [(0, C), (C, 0), (stem, 0), (stem, m - n), (stem - deep, m), (stem, m + n), (stem, H), (C, H), (0, H - C)]
    r = x + m * slope
    return [st, [(x, m), (r, 0), (r + arm, 0), (x + arm + 6, m), (r + arm, H), (r, H)]], r + arm


def a(w=226):
    """Two halves, split down the middle above and below the bar."""
    m, t, foot = w / 2, 44, 78
    e = lambda y: t * (1 - y / H)  # outer edge
    f = lambda y: foot + (m - foot) * 1.0 * max(0, 1 - y / H) * 0.62 + e(y) * 0.38
    g = m - G / 2
    left = [(t, 0), (g, 0), (g, 48), (g - 24, 122), (g, 122), (g, 166), (foot + 6, 166), (foot - 4, H), (0, H)]
    return [left, [(w - x, y) for x, y in left][::-1]], w


def c(w=192):
    b = S * 0.98
    return [[(C, 0), (w - C, 0), (w, C), (w, 76), (w - 60, 76), (w - 60, b), (S + 4, b), (S + 4, H - b), (w - 60, H - b), (w - 60, H - 76), (w, H - 76), (w, H - C), (w - C, H), (C, H), (0, H - C), (0, C)]], w


def h(w=200):
    y0, y1 = 78, 142
    left = [(0, 0), (S, 0), (S, y0), (w - S - G, y0), (w - S - G, y1), (S, y1), (S, H), (0, H)]
    right = [(w - S, 0), (w, 0), (w, H), (w - S, H)]
    return [left, right], w


def u(w=204):
    b = S * 1.0
    return [[(0, 0), (S, 0), (S, H - b), (w - S, H - b), (w - S, 0), (w, 0), (w, H - C), (w - C, H), (C, H), (0, H - C)]], w


def n(w=232):
    s, g, th = 62, G * 0.95, 112
    x0, x1 = s + g, w - s - g
    return [[(0, 0), (s, 0), (s, H), (0, H)], [(x0, 0), (x1, H - th), (x1, H), (x0, th)], [(w - s, 0), (w, 0), (w, H), (w - s, H)]], w


def spell(gap=22):
    """[(pieces, x), ...] and the whole width."""
    out, x = [], 0.0
    for fn in (lambda: k(False), a, c, h, u, n, lambda: k(True)):
        p, w = fn()
        out.append(([[(x + q[0], q[1]) for q in s] for s in p], x, w))
        x += w + gap
    return out, x - gap


def path(pieces, x=0.0, y=0.0, s=1.0):
    return "".join("M" + " ".join(f"{x + p[0] * s:.1f} {y + p[1] * s:.1f}" for p in q) + "Z" for q in pieces)


def name(x, y, w, fill, rim=None, rw=0, parts=None):
    """The name at width w, its top left at x, y. `parts` picks letters, fitted to w on their own."""
    L, W = spell()
    use = L if parts is None else [L[i] for i in parts]
    x0 = use[0][1]
    s = w / (use[-1][1] + use[-1][2] - x0)
    d = "".join(path(p, x - x0 * s, y, s) for p, _, _ in use)
    under = f'<path d="{d}" fill="{rim}" stroke="{rim}" stroke-width="{rw}" stroke-linejoin="round"/>' if rim else ""
    return under + f'<path d="{d}" fill="{fill}"/>'
