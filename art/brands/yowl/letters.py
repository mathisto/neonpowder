"""The Yowl letters. Y is the ears, O the mouth, W the fangs, L the jaw."""
from draw import *
from hollis import tooth, teeth

Y = [(-8, 26, 0), (92, -6, 0), (140, 64), (168, 104, 0), (206, 26), (272, -12), (344, 14), (376, 104, 0), (312, 78), (274, 98), (230, 172), (224, 268, 0), (112, 262, 0), (114, 178), (58, 104)]
W = [(0, 6, 0), (106, -6, 0), (124, 132, 0), (166, 18, 0), (246, 14, 0), (282, 132, 0), (312, -10, 0), (416, 4, 0), (378, 150), (296, 284, 0), (246, 206), (206, 122, 0), (172, 206), (118, 284, 0), (40, 150)]
L = [(4, -4, 0), (110, -10, 0), (106, 90), (112, 166, 0), (196, 158), (270, 118, 0), (262, 190), (268, 262, 0), (120, 266), (-4, 262, 0), (8, 130)]


def mouth_o(w, ground=None):
    """An O that is a mouth, `w` wide and 262 tall."""
    o = path([(0, 150), (26, 40), (w * .26, -4), (w * .5, 8), (w * .76, -12), (w - 24, 34), (w, 128), (w - 34, 226), (w * .74, 270), (w * .48, 262), (w * .24, 272), (30, 238)])
    t = 46
    i = path([(t, 148), (t + 20, 74), (w * .28, 42), (w * .5, 54), (w * .74, 36), (w - t - 20, 72), (w - t, 130), (w - t - 24, 192), (w * .72, 226), (w * .48, 218), (w * .26, 228), (t + 22, 200)])
    n = max(2, round((w - 160) / 110)); up = []; lo = []
    for k in range(n):
        x = 100 + (w - 200) * k / (n - 1); big = k in (0, n - 1)
        up.append((x, 48, 74 if big else 52, 92 if big else 48, 0))
    for k in range(n - 1):
        x = 100 + (w - 200) * (k + .5) / (n - 1); big = k in (0, n - 2)
        lo.append((x, 224, 78 if big else 50, -96 if big else -46, 0))
    if ground:
        return o, f(i, ground) + clip(i, "".join(f(tooth(*a), INK) for a in up + lo)) + f(i, "none", INK, 6)
    inner = f(path([(w * .2, 250), (w * .3, 170), (w * .42, 150), (w * .5, 162), (w * .6, 146), (w * .72, 170), (w * .82, 250)]), TONGUE, INK, 9)
    return o, f(i, MAW, INK, 14) + clip(i, inner + teeth(up, 9) + teeth(lo, 9)) + f(i, "none", INK, 12)


def yowl(ow=620, line=34, gap=22, ground=None):
    """The whole word at 0..width, about -12..284. Returns (drawing, width, [outlines])."""
    o, inner = mouth_o(ow, ground)
    x, parts, outs = 0, [], []
    for d, w, extra in [(path(Y), 340, ""), (o, ow, inner), (path(W), 416, ""), (path(L), 270, "")]:
        parts.append((x, d, extra)); x += w + gap
    if ground:
        return "".join(f'<g transform="translate({a} 0)">{f(d, INK)}{e}</g>' for a, d, e in parts), x - gap, parts
    s = "".join(f'<g transform="translate({a} 0)">{f(d, INK, INK, line)}</g>' for a, d, _ in parts)
    s += "".join(f'<g transform="translate({a} 0)">{form(d, LIME, DEEP, -10, -12, 0)}{e}</g>' for a, d, e in parts)
    return s, x - gap, parts
