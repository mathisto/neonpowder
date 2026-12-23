"""Print the closed-pillow outline after rebuilding trees-stuff.webp.

Run from the repository root: python art/trees/profile.py
Paste the result into PILLOW_EDGE in treeInstance.wgsl. Only the loaded bough
has a continuous snow quilt; the other cards intentionally keep their gaps.
Pillow is already a dependency of the tree-art build; no extra package needed.
"""
from pathlib import Path
from PIL import Image

image = Image.open(Path(__file__).resolve().parents[2] / "game/public/models/trees-stuff.webp").convert("RGB")
width, height = image.size
cell_width, cell_height = width // 4, height // 2
for row in range(33):
    y = max(cell_height, min(height - 1, round(height - 1 - row / 32 * (cell_height - 1))))
    snow = [x for x in range(cell_width) if image.getpixel((x, y))[0] > 210 and image.getpixel((x, y))[1] > 200]
    if snow:
        print("vec2f(%.4f, %.4f)," % (min(snow) / cell_width * 2 - 1, max(snow) / cell_width * 2 - 1))
    else:
        print("vec2f(0.0),")
