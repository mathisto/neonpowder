"""
The park's trim sheet: long strips of steel, sheet, cloth and snow that repeat
along u, painted here texel by texel, and a page of prints.

    python art/park/trims.py [look]        # then art/park/build.py puts them in the maps

A strip is `h` high (m), 4 m long, and comes out as a height (m), a color and
how bare it is. Bare parts show their own color and shine like metal; the rest
takes the color of the piece (`tint` in game/src/render/parkware/parkware.js).
Rows are listed there too: `ROWS` here is written to the model file's meta.
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, ".scratch", "park")
S = 2048
LONG = 4.0          # m of a strip over the whole width
PX = S / LONG       # texels a meter, along
GUTTER = 4
FONT = os.path.join(ROOT, "game", "public", "fonts")
NAME = "sedgwick-ave-display/sedgwick-ave-display-latin-400.woff2"
rng = np.random.default_rng(5)

STEEL = np.array([0.40, 0.41, 0.44])
PRIMER = np.array([0.30, 0.29, 0.30])
RUST = np.array([0.20, 0.085, 0.035])
SNOW = np.array([0.80, 0.845, 0.915])
INK = np.array([0.016, 0.014, 0.022])


def field(h, lx, ly, seed, hp=None):
    """Smooth noise that repeats along x: features lx by ly (m), mean 0, deviation 1."""
    n, m = h.shape
    g = np.random.default_rng(seed).standard_normal((n, m))
    fx = np.fft.fftfreq(m) * PX
    fy = np.fft.fftfreq(n) * h.dy
    X, Y = np.meshgrid(fx, fy)
    k = np.exp(-0.5 * ((X * lx * 2.2) ** 2 + (Y * ly * 2.2) ** 2))
    if hp:
        k *= 1 - np.exp(-0.5 * ((X * hp * 2.2) ** 2 + (Y * hp * 2.2) ** 2))
    a = np.real(np.fft.ifft2(np.fft.fft2(g) * k))
    return (a - a.mean()) / a.std()


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, k):
    k = np.asarray(k)[..., None]
    return a * (1 - k) + np.asarray(b) * k


class Strip:
    """The grid of one strip: x along (m), y across (m), and what is on it."""

    def __init__(self, name, px, h):
        self.name, self.shape, self.h = name, (px, S), h
        self.dy = px / h
        self.x, self.y = np.meshgrid((np.arange(S) + 0.5) / PX, (np.arange(px) + 0.5) / self.dy)
        self.H = np.zeros(self.shape)
        self.C = np.ones((*self.shape, 3)) * 0.92
        self.bare = np.zeros(self.shape)
        self.dark = np.ones(self.shape)

    def near(self, every, at=0.0):
        """Distance along to the nearest of the marks `every` m apart."""
        d = (self.x - at + every / 2) % every - every / 2
        return d

    def dots(self, every, y, r, at=0.0):
        """Distance to a row of round things, less their radius."""
        return np.hypot(self.near(every, at), self.y - y) - r

    def screws(self, every, y, r, at=0.0, bare=1.0):
        d = self.dots(every, y, r, at)
        k = step(0.001, -0.001, d)
        self.H += k * 0.0022
        self.H -= step(0.0014, 0, np.abs(d)) * 0.0008
        cross = np.minimum(np.abs(self.near(every, at)), np.abs(self.y - y)) < 0.0012
        self.H -= k * cross * 0.0012 * (np.hypot(self.near(every, at), self.y - y) < r * 0.6)
        self.C = mix(self.C, STEEL * 1.1, k * bare)
        self.bare = np.maximum(self.bare, k * bare)
        self.dark *= 1 - 0.45 * step(0.004, 0.0, np.abs(d))

    def maps(self):
        gy, gx = np.gradient(self.H)
        gx = (np.roll(self.H, -1, 1) - np.roll(self.H, 1, 1)) / 2 * PX
        gy = gy * self.dy
        n = np.dstack([-gx, -gy, np.ones(self.shape)])
        n /= np.linalg.norm(n, axis=2)[..., None]
        return n, np.clip(self.C * self.dark[..., None], 0.004, 1), np.clip(self.bare, 0, 1)


STRIPS = []


def strip(name, px, h):
    def go(f):
        STRIPS.append((name, px, h, f))
        return f
    return go


# ---------------------------------------------------------------- the strips

@strip("rail", 128, 0.317)
def rail(s):
    """Round the bar from below, up one side, over the top (y = h / 2) and down the other."""
    top = np.abs(s.y - s.h / 2)
    long = field(s, 0.55, 0.0022, 1)
    fine = field(s, 0.12, 0.0012, 2)
    blot = field(s, 0.05, 0.008, 3)
    slow = field(s, 0.6, 0.03, 4)
    # Boards slide on the top: bare along the middle, in streaks toward the corners.
    k = 0.015 + 0.006 * slow + 0.006 * long + 0.002 * fine
    bare = step(0.003, -0.003, top - k)
    # Edges catch on the way on and off: nicks down the sides.
    nick = step(1.75, 2.1, field(s, 0.05, 0.003, 5) + 0.6 * step(0.09, 0.04, top) - 0.35)
    bare = np.maximum(bare, nick)
    chip = step(2.1, 2.3, blot + 0.3)
    bare = np.maximum(bare, chip)
    prime = np.clip(step(0.007, -0.001, top - k) - bare, 0, 1)
    metal = STEEL[None, None] * (1 + 0.10 * long + 0.10 * fine)[..., None]
    wax = step(0.6, 1.8, field(s, 0.35, 0.007, 6))
    metal = mix(metal, STEEL * 0.55, wax * 0.45)
    metal = mix(metal, RUST, step(1.3, 2.2, field(s, 0.03, 0.006, 7)) * 0.45 * step(0.02, 0.035, top))
    s.C *= (0.94 + 0.05 * field(s, 0.4, 0.04, 8))[..., None]
    s.C = mix(s.C, PRIMER * 2.0, prime * 0.7)
    s.C = mix(s.C, metal, bare)
    s.bare = bare
    s.H = -0.0004 * bare + 0.00012 * fine * bare + 0.00006 * long
    # Two lengths of bar to a strip: a dressed weld where they meet.
    for at in (0.0, 2.0):
        d = s.near(LONG, at)
        w = 0.0055 + 0.0008 * np.sin(s.y * 700)
        bead = np.clip(1 - (d / w) ** 2, 0, 1) * (1 - 0.75 * step(0.035, 0.02, top))
        s.H += bead * (0.0020 + 0.0004 * np.sin(s.y * 1500 + d * 300))
        hot = np.exp(-(d / 0.022) ** 2)
        s.C = mix(s.C, np.array([0.20, 0.15, 0.17]), hot * 0.55)
        s.C = mix(s.C, STEEL * 0.8, np.clip(bead * 2, 0, 1))
        s.bare = np.maximum(s.bare, np.clip(bead * 2, 0, 1))
        s.dark *= 1 - 0.35 * step(0.003, 0.0, np.abs(np.abs(d) - w))


@strip("sheet", 160, 0.46)
def sheet(s):
    """A box's top: a sheet of slick plastic, screwed down along both edges, printed and scratched."""
    c = np.abs(s.y - s.h / 2)
    v = (s.near(0.5) + c * 0.9 + 0.25) % 0.5
    arrow = step(0.004, -0.004, np.abs(v - 0.25) - 0.045) * step(0.150, 0.146, c)
    s.C = mix(s.C, s.C * 0.42, arrow)
    line = step(0.003, -0.003, np.abs(c - 0.178) - 0.007)
    s.C = mix(s.C, np.array([1.0, 1.0, 1.0]), line * 0.9)
    scratch = field(s, 0.9, 0.0025, 11)
    s.C = mix(s.C, np.array([0.86, 0.88, 0.92]), step(1.5, 2.6, scratch) * 0.5)
    s.C = mix(s.C, s.C * 0.55, step(1.7, 2.8, field(s, 0.7, 0.003, 12)) * 0.6)
    haze = step(0.2, 1.8, field(s, 0.5, 0.05, 13)) * step(0.19, 0.08, c)
    s.C = mix(s.C, np.array([0.80, 0.84, 0.90]), haze * 0.20)
    s.H = -0.0005 * step(1.4, 2.6, scratch) + 0.0003 * field(s, 0.35, 0.09, 14)
    for at in (0.0, 2.0):
        d = np.abs(s.near(LONG, at))
        s.H -= 0.003 * step(0.004, 0.0015, d)
        s.dark *= 1 - 0.75 * step(0.004, 0.001, d)
    for y in (0.018, s.h - 0.018):
        s.screws(0.25, y, 0.0075, 0.125)


@strip("coping", 40, 0.16)
def coping(s):
    """A pipe round the edge of things: bare where it is slid on (y = h / 2), painted under."""
    top = np.abs(s.y - s.h / 2)
    long, fine = field(s, 0.5, 0.003, 21), field(s, 0.1, 0.002, 22)
    s.bare = step(0.006, -0.006, top - 0.020 - 0.010 * long)
    m = STEEL * 1.05 * (1 + 0.12 * long + 0.10 * fine)[..., None]
    s.C = mix(s.C, m, s.bare)
    s.C = mix(s.C, STEEL * 0.6, step(1.2, 2.2, field(s, 0.2, 0.01, 23)) * 0.4)
    d = np.abs(s.near(1.0))
    s.H = np.clip(1 - (d / 0.005) ** 2, 0, 1) * 0.0018 + 0.0001 * fine
    s.C = mix(s.C, np.array([0.18, 0.15, 0.17]), np.exp(-(d / 0.02) ** 2) * 0.5)


@strip("galv", 64, 0.25)
def galv(s):
    """Zinc: spangled, streaked where water has run."""
    a = field(s, 0.012, 0.012, 31)
    b = field(s, 0.012, 0.012, 32)
    sp = np.floor((np.arctan2(a, b) / np.pi + 1) * 3.5) / 7
    s.C = np.array([0.33, 0.345, 0.375]) * (0.86 + 0.30 * sp + 0.05 * field(s, 0.3, 0.05, 33))[..., None]
    s.C = mix(s.C, np.array([0.42, 0.43, 0.45]), step(1.0, 2.4, field(s, 0.03, 0.05, 34)) * 0.35)
    s.C = mix(s.C, RUST * 1.3, step(2.1, 3.0, field(s, 0.03, 0.02, 35)) * 0.5)
    s.bare = np.full(s.shape, 0.75)
    s.H = 0.00012 * field(s, 0.03, 0.03, 36)


def tone(v):
    """Printed cloth keeps a tone for a color: 0 the dark ink, 0.5 the cloth's own dye, 1 white (parkware.fragment.wgsl, CLOTH)."""
    return np.repeat((np.clip(v, 0.004, 1) ** 2.2)[..., None], 3, axis=2)


@strip("banner", 192, 1.0)
def banner(s):
    """
    Cloth hung from a rail (y = h): a webbing hem with eyes, folds that run from
    them, a stripe, and the name over and over in two staggered rows. It reads
    the same from either end, so one strip does for both sides of a ramp.
    """
    d = s.h - s.y
    eye = s.near(0.5, 0.25)
    # Pull: folds fan out from every eye and die away down the cloth.
    a, r = np.arctan2(eye, d + 0.05), np.hypot(eye, d + 0.02)
    s.H += 0.012 * np.cos(a * 11 + 0.6 * np.sin(s.x * 9)) * np.exp(-(r / 0.26) ** 1.4) * step(0.03, 0.12, r) * np.cos(eye * 2 * np.pi) ** 2
    s.H += 0.007 * field(s, 0.20, 0.5, 41) + 0.0022 * field(s, 0.05, 0.22, 42)
    s.H += 0.00015 * np.sin(s.x * 2 * np.pi * 128) * np.sin(s.y * 2 * np.pi * 60)
    t = np.full(s.shape, 0.5)

    def ink(v, k):
        t[:] = t * (1 - k) + v * k
    # Picture rows run down, the strip's run up.
    w, n = int(PX), s.shape[0]
    for y0, h, v, off in ((0.50, 0.33, 1.0, 0), (0.10, 0.33, 0.0, w // 2)):
        word = lettering((w, n), "Neon Powder", (18, n * (1 - y0 - h), w - 36, n * h), NAME, fill=True)[::-1]
        ink(v, np.roll(np.tile(word, (1, S // w)), off, 1))
    k = step(0.004, -0.004, d - 0.075)
    ink(0.0, k)
    ink(1.0, step(0.004, -0.004, np.abs(d - 0.100) - 0.009))
    s.H += k * 0.0018
    for y0 in (0.012, 0.064):
        ink(0.8, ((np.abs(d - y0) < 0.0035) & ((s.x * 40) % 1 < 0.6)).astype(float))
    e = np.hypot(eye, d - 0.038)
    ring = step(0.003, 0.0, np.abs(e - 0.015) - 0.006)
    ink(0.7, ring)
    s.bare = ring
    s.H += ring * 0.002
    # Where two cloths are sewn together.
    q = np.abs(s.near(2.0))
    s.H += 0.0022 * step(0.018, 0.014, q)
    s.C = tone(t)


@strip("rake", 128, 1.0)
def rake(s):
    """Snow cut with a shovel and raked downward (y is up)."""
    wob = 0.010 * field(s, 0.15, 0.35, 51)
    t = (s.x + wob) / 0.04
    tine = np.abs((t % 1) - 0.5) * 2
    s.H = 0.0065 * tine ** 1.5 * (0.7 + 0.3 * step(-1, 1, field(s, 0.25, 0.3, 52)))
    s.H += 0.010 * field(s, 0.12, 0.10, 53) + 0.0035 * field(s, 0.012, 0.012, 54)
    crumb = step(1.5, 2.4, field(s, 0.022, 0.02, 55))
    s.H += crumb * 0.012
    s.C[:] = SNOW * (0.965 + 0.035 * np.tanh(field(s, 0.05, 0.08, 56)))[..., None]
    s.C *= (0.90 + 0.10 * step(0.0, 0.55, tine))[..., None]


@strip("cord", 128, 0.63)
def cord(s):
    """Groomed snow, fourteen ridges along the ride: the shape snow.fragment.wgsl gives them. The shader adds the grain."""
    t = (s.y / 0.045) % 1
    s.H = 0.0055 * (1 - (2 * t - 1) ** 2)
    s.C[:] = SNOW


@strip("neon", 24, 0.10)
def neon(s):
    """A light tube: even along its length, held by a clip every half meter and dark at its ends."""
    d = np.abs(s.near(0.5, 0.25))
    clip = step(0.012, 0.009, d)
    end = step(0.03, 0.012, np.abs(s.near(2.0)))
    s.C[:] = 1.0
    s.C = mix(s.C, np.array([0.05, 0.05, 0.06]), np.maximum(clip, end * 0.9))
    s.H = clip * 0.002


@strip("housing", 40, 0.12)
def housing(s):
    """Dark extrusion the tubes sit in, screwed every half meter."""
    s.C[:] = np.array([0.050, 0.048, 0.062])
    s.C *= (1 + 0.10 * field(s, 0.8, 0.004, 71))[..., None]
    s.H = 0.0015 * step(0.004, 0.0, np.abs(s.y - 0.03) - 0.004) + 0.0015 * step(0.004, 0.0, np.abs(s.y - 0.09) - 0.004)
    s.screws(0.5, 0.06, 0.008, 0.0)
    fr = step(0.7, 2.0, field(s, 0.10, 0.03, 72))
    s.C = mix(s.C, np.array([0.55, 0.60, 0.70]), fr * 0.35)


@strip("painted", 56, 0.25)
def painted(s):
    """Painted steel: masts, trusses and frames."""
    s.C *= (0.93 + 0.05 * field(s, 0.5, 0.05, 81))[..., None]
    c = step(2.0, 2.25, field(s, 0.03, 0.012, 82))
    rim = np.clip(step(1.85, 2.0, field(s, 0.03, 0.012, 82)) - c, 0, 1)
    s.C = mix(s.C, PRIMER * 1.5, rim * 0.6)
    s.C = mix(s.C, STEEL * 0.9, c)
    s.bare = c
    s.H = -0.0004 * c + 0.0001 * field(s, 0.02, 0.02, 83)
    s.C = mix(s.C, np.array([0.70, 0.75, 0.84]), step(1.6, 3.0, field(s, 0.25, 0.02, 84)) * 0.30)


@strip("tread", 64, 0.5)
def tread(s):
    """Checker plate with snow trodden into it."""
    p = 0.05
    a, b = (s.x + s.y) / p, (s.x - s.y) / p
    i = (np.floor(a) + np.floor(b)) % 2
    u, v = (a % 1) - 0.5, (b % 1) - 0.5
    lens = np.where(i > 0, np.hypot(u / 0.42, v / 0.12), np.hypot(u / 0.12, v / 0.42))
    k = step(1.05, 0.85, lens)
    s.H = 0.0022 * k
    s.C[:] = np.array([0.30, 0.31, 0.34])
    s.C = mix(s.C, STEEL * 1.1, k * 0.7)
    s.bare = 0.55 + 0.35 * k
    snow = step(0.2, 1.1, field(s, 0.10, 0.10, 91) - 0.9 * k)
    s.C = mix(s.C, SNOW * 0.85, snow * 0.85)
    s.bare *= 1 - snow


# ---------------------------------------------------------------- the prints

#: Where each print is on its page, in texels from its top left: x, y, w, h.
PRINTS = {
    "start": (0, 0, 1024, 150), "finish": (0, 150, 1024, 150), "name": (0, 300, 1024, 170),
    "checks": (0, 470, 512, 192), "arrows": (512, 470, 512, 192), "park": (0, 662, 512, 362), "size1": (512, 662, 180, 180), "size2": (693, 662, 180, 180), "size3": (512, 843, 180, 180), "size4": (693, 843, 180, 180),
    "chevron": (874, 662, 150, 64),
}


def lettering(size, words, box, font="barlow/barlow-latin-800.woff2", track=0.0, slant=0.0, fill=False):
    """Words set to fill `box` (x, y, w, h) of a picture `size`: a mask, 0 to 1."""
    k = 4
    im = Image.new("L", (size[0] * k, size[1] * k), 0)
    f = ImageFont.truetype(os.path.join(FONT, font), 400)
    parts, x = [], 0
    for ch in words:
        parts.append((ch, x)); x += f.getlength(ch) + track * 400
    t = Image.new("L", (int(x) + 400, 700), 0)
    d = ImageDraw.Draw(t)
    for ch, a in parts:
        d.text((200 + a, 100), ch, 255, f)
    if slant:
        t = t.transform(t.size, Image.AFFINE, (1, slant, -slant * 350, 0, 1, 0), Image.BICUBIC)
    t = t.crop(t.getbbox())
    bx, by, bw, bh = [v * k for v in box]
    s = min(bw / t.width, bh / t.height)
    t = t.resize((int(bw), int(bh)) if fill else (int(t.width * s), int(t.height * s)), Image.LANCZOS)
    im.paste(t, (int(bx + (bw - t.width) / 2), int(by + (bh - t.height) / 2)))
    return np.asarray(im.resize(size, Image.BOX), float) / 255


def cloth(w, h, seed, eyes=True, every=128):
    """The bare print stock: height and shade of stretched vinyl with a hem and eyes."""
    y, x = np.mgrid[0:h, 0:w].astype(float)
    g = np.random.default_rng(seed).standard_normal((h, w))
    im = np.fft.fft2(g)
    fx, fy = np.meshgrid(np.fft.fftfreq(w), np.fft.fftfreq(h))
    H = np.real(np.fft.ifft2(im * np.exp(-0.5 * ((fx * 90) ** 2 + (fy * 160) ** 2))))
    H = H / H.std() * 1.2
    edge = np.minimum(y, h - 1 - y)
    hem = step(13, 11, edge)
    H += hem * 0.7
    C = np.ones((h, w)) * (1 - 0.35 * hem)
    C[(np.abs(edge - 11) < 1) & ((x // 5) % 2 == 0)] = 1.25
    bare = np.zeros((h, w))
    if eyes:
        dx = (x + every / 2 - every / 4) % every - every / 2
        r = np.hypot(dx, edge - 6)
        a = np.arctan2(dx, edge + 14)
        H += 2.6 * np.cos(a * 9) * np.exp(-(r / 46) ** 1.5) * step(8, 26, r) * np.cos(dx / every * np.pi) ** 2
        bare = step(1.0, 0.0, np.abs(r - 3.6) - 1.2)
    return H, C, bare


def prints():
    P = 1024
    H, C, B = np.zeros((P, P)), np.ones((P, P, 3)) * 0.02, np.zeros((P, P))
    WHITE, PINK, CYAN = np.array([0.86, 0.88, 0.93]), np.array([0.80, 0.022, 0.36]), np.array([0.02, 0.62, 0.76])
    VIO = np.array([0.055, 0.020, 0.150])

    def put(name, art, seed, eyes=True):
        x, y, w, h = PRINTS[name]
        a, c, b = cloth(w, h, seed, eyes)
        q = np.clip(art * c[..., None], 0, 1)
        q = mix(q, np.array([0.55, 0.50, 0.36]), b)
        H[y:y + h, x:x + w], C[y:y + h, x:x + w], B[y:y + h, x:x + w] = a, q, b

    for name, word, col in (("start", "START", PINK), ("finish", "FINISH", CYAN)):
        x, y, w, h = PRINTS[name]
        art = np.ones((h, w, 3)) * INK * 1.4
        yy, xx = np.mgrid[0:h, 0:w]
        # Slashes run in from both ends to the word.
        for side in (0, 1):
            q = xx if side == 0 else w - 1 - xx
            s = ((q + (yy if side == 0 else h - yy) * 0.6) % 58 < 29) & (q < 200) & (yy > 24) & (yy < h - 24)
            art[s] = col * (1 - 0.8 * (q[s] / 200))[..., None]
        art = mix(art, WHITE, lettering((w, h), word, (240, 30, w - 480, h - 60), track=0.18, slant=0.18))
        put(name, art, len(word))
    x, y, w, h = PRINTS["name"]
    art = np.ones((h, w, 3)) * VIO
    m = lettering((w, h), "Neon Powder", (150, 14, w - 300, h - 34), NAME)
    glow = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9)), float) / 255
    art = mix(art, PINK * 0.55, glow * 0.8)
    art = mix(art, PINK * 1.15, m)
    put("name", art, 9)
    x, y, w, h = PRINTS["checks"]
    yy, xx = np.mgrid[0:h, 0:w]
    put("checks", np.where((((xx // 64) + (yy // 64)) % 2 == 0)[..., None], WHITE, INK), 10, eyes=False)
    x, y, w, h = PRINTS["arrows"]
    yy, xx = np.mgrid[0:h, 0:w]
    v = (xx + np.abs(yy - h / 2 + 0.5) * 0.9) % 128
    art = np.ones((h, w, 3)) * INK * 1.3
    art = mix(art, np.ones(3), step(1.5, -1.5, np.abs(v - 64) - 26) * (np.abs(yy - h / 2) < h / 2 - 20))
    put("arrows", art, 12)
    # A round-cornered board for the foot of things: the park's own sign.
    x, y, w, h = PRINTS["park"]
    art = np.ones((h, w, 3)) * VIO
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    q = np.maximum(np.abs(xx - w / 2) - w / 2 + 20, np.abs(yy - h / 2) - h / 2 + 20)
    art = mix(art, CYAN, step(1, -1, np.abs(q) - 4))
    m = lettering((w, h), "Neon", (60, 60, w - 120, 130), NAME)
    n = lettering((w, h), "POWDER PARK", (60, 230, w - 120, 60), track=0.08)
    art = mix(mix(art, PINK * 1.1, m), WHITE, n)
    a, c, b = cloth(w, h, 13, False)
    C[y:y + h, x:x + w] = art
    # On a kicker's cloth, in tones: how big it is, one to four, and one chevron that points to the right.
    for i in "1234":
        x, y, w, h = PRINTS["size" + i]
        fig = lettering((w, h), i, (30, 14, w - 60, h - 28), slant=0.12)
        out = np.asarray(Image.fromarray((fig * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(13)), float) / 255
        C[y:y + h, x:x + w] = tone(np.where(out > 0.5, 0.0, 0.5) * (1 - fig) + fig)
    x, y, w, h = PRINTS["chevron"]
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    q = (xx + np.abs(yy - h / 2 + 0.5) * 1.1) % w
    C[y:y + h, x:x + w] = tone(step(1.2, -1.2, np.abs(q - w / 2) - w * 0.24))
    gy, gx = np.gradient(H)
    n = np.dstack([-gx * 0.5, gy * 0.5, np.ones((P, P))])
    n /= np.linalg.norm(n, axis=2)[..., None]
    # Pictures run down the page; the maps run up.
    return n[::-1], C[::-1], B[::-1]


def build():
    """Normal x, y and bareness; color (linear): arrays of the whole sheet, bottom row first, and where the rows are."""
    M, C = np.zeros((S, S, 3), np.float32), np.zeros((S, S, 3), np.float32)
    M[:] = (0.5, 0.5, 1.0)
    at, rows = 0, {}
    for name, px, h, f in STRIPS:
        s = Strip(name, px, h)
        f(s)
        n, c, b = s.maps()
        m = np.dstack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, b])
        rows[name] = [(at + GUTTER) / S, (at + px - GUTTER) / S, h]
        # The outer texels repeat, so a smaller mip does not pick up the next row.
        i = np.clip(np.arange(px), GUTTER, px - GUTTER - 1)
        i = np.round((i - GUTTER) * (px - 1) / (px - 1 - 2 * GUTTER)).astype(int)
        M[at:at + px], C[at:at + px] = m[i], c[i]
        at += px
        print(f"  {name}: {px} px, bare {b.mean():.2f}")
    assert at <= S // 2, at
    n, c, b = prints()
    k = S // 2
    M[k:, k:] = np.dstack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, b])
    C[k:, k:] = c
    where = {a: [0.5 + x / S, 0.5 + (1024 - y - h) / S, 0.5 + (x + w) / S, 0.5 + (1024 - y) / S] for a, (x, y, w, h) in PRINTS.items()}
    return M, C, rows, where


if __name__ == "__main__":
    M, C, rows, where = build()
    os.makedirs(OUT, exist_ok=True)
    np.savez(os.path.join(OUT, "trims.npz"), M=M, C=C, meta=json.dumps({"rows": rows, "prints": where, "long": LONG}))
    if "look" in sys.argv:
        L = np.array([-0.55, 0.45, 0.7]); L /= np.linalg.norm(L)
        n = M[..., :2] * 2 - 1
        z = np.sqrt(np.clip(1 - (n ** 2).sum(2), 0, 1))
        lit = np.clip(n[..., 0] * L[0] + n[..., 1] * L[1] + z * L[2], 0, 1) * 1.1 + 0.2
        im = np.clip(C * lit[..., None], 0, 1) ** (1 / 2.2)
        Image.fromarray((im[::-1] * 255).astype(np.uint8)).save(os.path.join(OUT, "trims.png"))
    print("trims done")
