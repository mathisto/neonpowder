"""Drawing tools for Yowl: smooth outlines, tapered ink, and soft-shaded solid forms, all as SVG paths."""
import math
from itertools import count

LIME, DEEP, INK, PALE, PLUM, TONGUE, MAW = "#c8f531", "#86bd14", "#170a26", "#f6ffd9", "#35195a", "#ff6f4e", "#2a1046"
_n = count()


def path(pts, closed=True):
    """A curve through points. (x, y) is smooth, (x, y, 0) is a corner."""
    n = len(pts)
    def side(i, j, k):
        """Handle leaving pts[i] toward pts[j], with pts[k] on the other side."""
        a, b = pts[i], pts[j]
        L = math.dist(a[:2], b[:2])
        if len(a) > 2 or k is None:
            v = (b[0] - a[0], b[1] - a[1])
        else:
            v = (b[0] - pts[k][0], b[1] - pts[k][1])
        m = math.hypot(*v) or 1
        return a[0] + v[0] / m * L * .36, a[1] + v[1] / m * L * .36
    out = [f"M{pts[0][0]:.1f} {pts[0][1]:.1f}"]
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        p = i - 1 if (closed or i > 0) else None
        q = (j + 1) % n if (closed or j < n - 1) else None
        if closed: p %= n
        c1, c2 = side(i, j, p), side(j, i, q)
        out.append(f"C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {pts[j][0]:.1f} {pts[j][1]:.1f}")
    return "".join(out) + ("Z" if closed else "")


def sample(pts, closed=False, n=14):
    """The same curve as a list of points."""
    import re
    d = path(pts, closed)
    v = [float(x) for x in re.findall(r"-?[\d.]+", d)]
    at, out = (v[0], v[1]), [(v[0], v[1])]
    for i in range(2, len(v) - 5, 6):
        b, c, e = v[i:i + 2], v[i + 2:i + 4], v[i + 4:i + 6]
        for k in range(1, n + 1):
            t = k / n; u = 1 - t
            out.append(tuple(u**3 * at[j] + 3*u*u*t * b[j] + 3*u*t*t * c[j] + t**3 * e[j] for j in (0, 1)))
        at = tuple(e)
    return out


def limb(pts, widths):
    """A tube along a curve with a width at each point: arms, legs, tails, ink strokes."""
    s = sample(pts, n=10); m = len(s) - 1; L, R = [], []
    for i, (x, y) in enumerate(s):
        a, b = s[max(0, i - 1)], s[min(m, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]; k = math.hypot(dx, dy) or 1
        t = i / m * (len(widths) - 1); j = min(int(t), len(widths) - 2); f = t - j; f = f * f * (3 - 2 * f)
        w = (widths[j] * (1 - f) + widths[j + 1] * f) / 2
        L.append((x - dy / k * w, y + dx / k * w)); R.append((x + dy / k * w, y - dx / k * w))
    p = L + R[::-1]
    return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in p) + "Z"


def ink(pts, w=12, fill=INK, ends=(0, 1, 0)):
    return f'<path d="{limb(pts, [w * e for e in ends])}" fill="{fill}"/>'


def f(d, fill=INK, stroke=None, w=0, extra=""):
    s = f' stroke="{stroke}" stroke-width="{w}" stroke-linejoin="round" stroke-linecap="round"' if stroke else ""
    return f'<path d="{d}" fill="{fill}"{s} {extra}/>'


def clip(d, body, t=""):
    i = f"c{next(_n)}"
    return f'<clipPath id="{i}"><path d="{d}"/></clipPath><g clip-path="url(#{i})"{t}>{body}</g>'


def form(d, base=LIME, shade=DEEP, dx=-16, dy=-20, line=12, extra=""):
    """A solid: ink line (heavier on the shaded side), shade, light, then `extra` clipped to it."""
    return (f(d, INK, INK, line, f'transform="translate({-dx * .22:.1f} {-dy * .22:.1f})"') + f(d, shade, INK, line)
            + clip(d, f'<path d="{d}" fill="{base}" transform="translate({dx} {dy})"/>' + extra))


def g(body, x=0, y=0, k=1, r=0, flip=False):
    return f'<g transform="translate({x} {y}) rotate({r}) scale({-k if flip else k} {k})">{body}</g>'


def sticker(outlines, w, color=PALE, edge=None, ew=0):
    s = "".join(f(d, edge, edge, w + ew) for d in outlines) if edge else ""
    return s + "".join(f(d, color, color, w) for d in outlines)


def ell(x, y, a, b=None, fill=INK, r=0, more=""):
    return f'<ellipse cx="{x}" cy="{y}" rx="{a}" ry="{b or a}" fill="{fill}" transform="rotate({r} {x} {y})" {more}/>'


def ellp(x, y, a, b, r=0):
    c, s = math.cos(math.radians(r)), math.sin(math.radians(r))
    return path([(x + a * math.cos(t) * c - b * math.sin(t) * s, y + a * math.cos(t) * s + b * math.sin(t) * c) for t in [i * math.pi / 4 for i in range(8)]])


def svg(w, h, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{body}</svg>\n'
