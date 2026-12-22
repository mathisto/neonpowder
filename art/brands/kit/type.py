"""
Words as SVG outlines, from the open fonts in kit/node_modules/@fontsource.

    from type import word, bend, fonts
    w = word("Halflight", "syne", 700, size=200, track=0.02)   # track in ems
    w.d, w.x0, w.y0, w.x1, w.y1                                # baseline at y = 0, y down
    w.at(x, y, scale)            '<path .../>' placed by its left end and baseline
    w.fit(x, y, w, h)            '<path .../>' fitted and centered in a box
    bend(w, lambda x, y: (x, y)) every point through a function, curves cut fine first

    python type.py                 list the fonts and weights
    python type.py "Word" syne 700 print a word's outline
"""
import os
import re
import sys

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "node_modules", "@fontsource")
_open = {}


def fonts():
    out = {}
    for f in sorted(os.listdir(ROOT)):
        w = {(int(m[1]), m[2]) for n in os.listdir(os.path.join(ROOT, f, "files")) if (m := re.search(r"-latin-(\d+)-(normal|italic)\.woff2$", n))}
        out[f] = sorted(w)
    return out


def _font(name, weight, style):
    k = (name, weight, style)
    if k not in _open:
        _open[k] = TTFont(os.path.join(ROOT, name, "files", f"{name}-latin-{weight}-{style}.woff2"))
    return _open[k]


class Word:
    """Contours as [[(x, y), ...cubic or line segments]], y down, baseline at 0."""

    def __init__(self, segs):
        self.segs = segs
        pts = [p for s in segs for p in s[1]]
        xs, ys = [p[0] for p in pts] or [0], [p[1] for p in pts] or [0]
        self.x0, self.x1, self.y0, self.y1 = min(xs), max(xs), min(ys), max(ys)

    @property
    def d(self):
        return "".join(c + " ".join(f"{x:.2f} {y:.2f}" for x, y in p) for c, p in self.segs)

    def at(self, x, y, k=1.0, attrs=""):
        return f'<path transform="translate({x:.2f} {y:.2f}) scale({k:.4f})" d="{self.d}" {attrs}/>'

    def fit(self, x, y, w, h, attrs=""):
        k = min(w / (self.x1 - self.x0), h / (self.y1 - self.y0))
        return self.at(x + w / 2 - k * (self.x0 + self.x1) / 2, y + h / 2 - k * (self.y0 + self.y1) / 2, k, attrs)


def word(text, font, weight=400, size=100, track=0.0, style="normal"):
    f = _font(font, weight, style)
    gs, cmap, k = f.getGlyphSet(), f.getBestCmap(), size / f["head"].unitsPerEm
    x, segs = 0.0, []
    for ch in text:
        g = cmap.get(ord(ch))
        if g is None:
            raise ValueError(f"{font} has no {ch!r}")
        pen = DecomposingRecordingPen(gs)
        gs[g].draw(pen)
        at = (0, 0)
        P = lambda p: (x + p[0] * k, -p[1] * k)
        for op, a in pen.value:
            if op in ("moveTo", "lineTo"):
                at = a[0]
                segs.append(("M" if op == "moveTo" else "L", [P(at)]))
            elif op == "curveTo":
                at = a[-1]
                segs.append(("C", [P(p) for p in a]))
            elif op == "qCurveTo":
                q = list(a)
                if q[-1] is None:
                    # A contour with no point on the curve: start halfway between two.
                    q = q[:-1]
                    at = ((q[-1][0] + q[0][0]) / 2, (q[-1][1] + q[0][1]) / 2)
                    segs.append(("M", [P(at)]))
                    q.append(at)
                for i in range(len(q) - 1):
                    c = q[i]
                    e = q[i + 1] if i == len(q) - 2 else ((q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2)
                    c1 = tuple(at[j] + 2 / 3 * (c[j] - at[j]) for j in (0, 1))
                    c2 = tuple(e[j] + 2 / 3 * (c[j] - e[j]) for j in (0, 1))
                    segs.append(("C", [P(c1), P(c2), P(e)]))
                    at = e
            elif op in ("closePath", "endPath"):
                segs.append(("Z", []))
        x += gs[g].width * k + track * size
    return Word(segs)


def bend(w, fn, step=6.0):
    """Run every point through fn(x, y); lines and curves are cut to `step` units first."""
    out, at, start = [], (0, 0), (0, 0)
    for c, p in w.segs:
        if c == "M":
            at = start = p[0]
            out.append(("M", [fn(*at)]))
            continue
        if c == "Z":
            p, c = [start], "L"
            close = True
        else:
            close = False
        b = [at, *p]
        n = max(1, int(sum(((b[i + 1][0] - b[i][0]) ** 2 + (b[i + 1][1] - b[i][1]) ** 2) ** 0.5 for i in range(len(b) - 1)) / step))
        for i in range(1, n + 1):
            t = i / n
            if len(b) == 2:
                q = tuple(b[0][j] + (b[1][j] - b[0][j]) * t for j in (0, 1))
            else:
                u = 1 - t
                q = tuple(u ** 3 * b[0][j] + 3 * u * u * t * b[1][j] + 3 * u * t * t * b[2][j] + t ** 3 * b[3][j] for j in (0, 1))
            out.append(("L", [fn(*q)]))
        at = b[-1]
        if close:
            out.append(("Z", []))
    return Word(out)


if __name__ == "__main__":
    if len(sys.argv) > 2:
        w = word(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 400)
        print(w.d, "\nbox", w.x0, w.y0, w.x1, w.y1)
    else:
        for f, w in fonts().items():
            print(f"{f:32}", " ".join(f"{a}{'i' if s == 'italic' else ''}" for a, s in w))
