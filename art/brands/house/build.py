"""
The house brand's marks, for its row of the sheet (art/brands/atlas.mjs).

    python art/brands/house/build.py

Nothing new is designed here: the lettering is the game's own display font,
Sedgwick Ave Display (OFL), with the magenta and cyan split of the title screen
(`.wordmark` in game/index.html); the mountain is game/public/favicon.svg; the
ground is the violet of the park's own print (`VIO` in art/park/trims.py).
"""
import json
import os
import sys

from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "kit"))
import type as kit  # noqa: E402

FONT = os.path.join(HERE, "..", "..", "..", "game", "public", "fonts", "sedgwick-ave-display", "sedgwick-ave-display-latin-400.woff2")
kit._open[("sedgwick", 400, "normal")] = TTFont(FONT)
C = json.load(open(os.path.join(HERE, "house.json"), encoding="utf8"))["colors"]


def save(name, w, h, body):
    with open(os.path.join(HERE, name + ".svg"), "w", encoding="utf8", newline="\n") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{body}</svg>\n')


def neon(text, x, y, w, h):
    """A word fitted in a box, split: magenta to the left, cyan to the right, frost over both."""
    t = kit.word(text, "sedgwick", 400, size=300, track=0.02)
    k = min((w - 24) / (t.x1 - t.x0), h / (t.y1 - t.y0))
    d = 0.028 * 300 * k
    return "".join(t.fit(x + 12 + o * d, y, w - 24, h, f'fill="{C[c]}"') for o, c in ((-1, "accent"), (1, "cyan"), (0, "ink")))


def peak(x, y, k, snow=True):
    """The favicon's mountain and the track under it; 32 units wide at k = 1."""
    return (f'<g transform="translate({x} {y}) scale({k})"><path d="M3 24 14 6l5 8 2.5-3.5L29 24Z" fill="{C["accent"]}"/>'
            f'<path d="M10.6 11.6 14 6l3.5 5.6-2 1.9-1.7-1.7-1.7 1.9Z" fill="{C["ink"]}"/>'
            + (f'<path d="M4 27.5c5.5 0 6.5-4 11-4s5 4 13 2.5" fill="none" stroke="{C["cyan"]}" stroke-width="3" stroke-linecap="round"/>' if snow else "") + "</g>")


save("wordmark", 1872, 312, neon("Neon Powder", 40, 14, 1792, 284))
save("lockup", 936, 312, peak(14, 10, 9.2) + neon("Neon", 330, 14, 590, 138) + neon("Powder", 330, 160, 590, 138))
save("badge", 312, 312, f'<rect x="6" y="6" width="300" height="300" rx="66" fill="{C["night"]}"/>' + peak(12, 6, 9))
# Two staggered rows; what leaves on the right comes in on the left.
p = f'<rect width="624" height="312" fill="{C["cloth"]}"/>'
for row in (0, 1):
    y = row * 156
    for i in range(-1, 5):
        p += peak(i * 156 + row * 78 + 14, y + 4, 4)
    for i in range(-1, 5):
        p += f'<circle cx="{i * 156 + row * 78 + 156}" cy="{y + 40}" r="9" fill="{C["ink" if i % 2 else "cyan"]}"/>'
save("pattern", 624, 312, p)
print("house done")
