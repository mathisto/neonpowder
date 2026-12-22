"""Pairs of pictures from light.mjs side by side, and what is in each.

    python tools/lightsheet.py out.jpg DIR [DIR2 ...] [--only a,b] [--cols 2] [--w 960]

One DIR makes a contact sheet; more put the same view next to itself. Prints, per
view and folder: share of clipped pixels (every channel over 253), share of near
black (every channel under 16), and the median and 95th percentile of the snow:
pale, low-saturation pixels in the lower 60 percent of the frame.
"""
import argparse, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ORDER = "piste forest park lift pipe sunny cloth back straight shade crowd cat beast kill kicker cabin low storm results lamps kickernight crowdnight cabinnight dark aurora beastnight".split()
p = argparse.ArgumentParser()
p.add_argument("out"); p.add_argument("dirs", nargs="+")
p.add_argument("--only", default=""); p.add_argument("--cols", type=int, default=0); p.add_argument("--w", type=int, default=960)
a = p.parse_args()
names = a.only.split(",") if a.only else [n for n in ORDER if all(os.path.exists(f"{d}/{n}.png") for d in a.dirs)]
cells = [(n, d) for n in names for d in a.dirs]
cols = a.cols or (len(a.dirs) if len(a.dirs) > 1 else 2)
ims = []
print(f"{'view':11}{'from':14}{'clip%':>7}{'black%':>8}{'mean':>6}{'snow50':>8}{'snow95':>8}  snow median RGB")
for n, d in cells:
    im = Image.open(f"{d}/{n}.png").convert("RGB")
    x = np.asarray(im).astype(float)
    lo = x[int(x.shape[0] * 0.4):].reshape(-1, 3)
    mx, mn = lo.max(1), lo.min(1)
    snow = lo[(mx - mn) < 0.42 * mx + 6]
    snow = snow[snow.max(1) > 0.35 * np.percentile(mx, 90)]
    y = snow @ [0.2126, 0.7152, 0.0722]
    med = np.median(snow, 0).astype(int)
    print(f"{n:11}{os.path.basename(d.rstrip('/')):14}{100 * (x.min(2) > 253).mean():7.2f}{100 * (x.max(2) < 16).mean():8.2f}{x.mean():6.0f}{np.median(y):8.0f}{np.percentile(y, 95):8.0f}  {med}")
    im = im.resize((a.w, round(a.w * im.height / im.width)), Image.LANCZOS)
    dr = ImageDraw.Draw(im)
    s = f"{n}  {os.path.basename(d.rstrip('/'))}"
    try: f = ImageFont.truetype("arialbd.ttf", 16)
    except OSError: f = ImageFont.load_default()
    dr.rectangle((0, 0, 12 + dr.textlength(s, font=f), 24), fill=(20, 8, 34)); dr.text((6, 3), s, fill=(255, 255, 255), font=f)
    ims.append(im)
h = max(i.height for i in ims)
rows = -(-len(ims) // cols)
sheet = Image.new("RGB", (cols * a.w, rows * h))
for i, im in enumerate(ims): sheet.paste(im, (i % cols * a.w, i // cols * h))
sheet.save(a.out, quality=90)
