"""Draws every Yowl piece. python art/brands/yowl/build.py"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path[:0] = [HERE]
import importlib.util
_s = importlib.util.spec_from_file_location("kit_type", os.path.join(HERE, "..", "kit", "type.py"))
kit = importlib.util.module_from_spec(_s); _s.loader.exec_module(kit)
from draw import *
import hollis, letters
from hollis import teeth, tooth, eye, form

FAT, SMALL = ("bowlby-one", 400), ("barlow", 700)


def save(name, w, h, body):
    s = svg(w, h, body)
    open(os.path.join(HERE, name + ".svg"), "w", newline="\n").write(s)
    print(f"{name:12} {len(s) // 1000} kB")


def small(text, x, y, size, fill=INK):
    return kit.word(text, *SMALL, size=size, track=.01).at(x, y, 1, f'fill="{fill}"')


def shout(lines, x0, x1, cy0, cy1, h0, h1, ease=1.25, fill=LIME, shade=DEEP, line=26, gap=.06, arc=0):
    """Lines of type thrown from a mouth: a cone that starts h0 tall at x0 and is h1 tall at x1."""
    n, d = len(lines), []
    for i, (t, share0, share1) in enumerate(lines):
        w = kit.word(t, *FAT, size=100, track=.01)
        def fn(x, y, w=w, share0=share0, share1=share1):
            u = (x - w.x0) / (w.x1 - w.x0); v = share0 + (share1 - share0) * (y - w.y0) / (w.y1 - w.y0)
            e = (u + (ease - 1) * u * u) / ease
            return x0 + (x1 - x0) * e + arc * math.sin(math.pi * v) * u, cy0 + (cy1 - cy0) * e + (v - .5) * (h0 + (h1 - h0) * e)
        d.append(kit.bend(w, fn, 4).d)
    s = "".join(f(q, INK, INK, line * 2, 'transform="translate(8 12)"') for q in d)
    return s + "".join(f(q, shade, INK, line) + f(q, fill, extra='transform="translate(-5 -7)"') for q in d)


def plain(text, x0, x1, y, h, fill=INK, tilt=0, swell=0):
    """Dark type on lime: one line, no outline, filled to a box, with a little rubber in it."""
    w = kit.word(text, *FAT, size=100, track=.025)
    def fn(x, y_):
        u = (x - w.x0) / (w.x1 - w.x0); v = (y_ - w.y0) / (w.y1 - w.y0)
        return x0 + (x1 - x0) * u, y + tilt * u + (v - .5) * h * (1 + swell * (4 * (u - .5) ** 2 - .5))
    return f(kit.bend(w, fn, 4).d, fill)


def name_ink(x, y, w, ow=520, tall=1, ground=LIME):
    """The one-color name for lime and snow: the mouth is a hole and the fangs are ink."""
    s, W, _ = letters.yowl(ow=ow, ground=ground)
    return f'<g transform="translate({x} {y}) scale({w / W:.4f} {w / W * tall:.4f})">{s}</g>'


def rays(cx, cy, r, n, fill, a0=0, wide=.5):
    s = ""
    for i in range(n):
        a, b = a0 + i * 2 * math.pi / n, a0 + (i + wide) * 2 * math.pi / n
        s += f"M{cx} {cy}L{cx + r * math.cos(a):.0f} {cy + r * math.sin(a):.0f}L{cx + r * math.cos(b):.0f} {cy + r * math.sin(b):.0f}Z"
    return f(s, fill)


def wordmark():
    s, w, _ = letters.yowl(ow=690)
    k = min(1872 / (w + 60), 312 / 322)
    save("wordmark", 1872, 312, g(s, (1872 - w * k) / 2 + 4, 156 - 137 * k, k))


def lockup():
    h, o = hollis.head_yowl()
    def letter(d, x, y, kx, ky, r=0):
        return f'<g transform="translate({x} {y}) rotate({r}) scale({kx} {ky})">{f(d, INK, INK, 34)}{form(d, LIME, DEEP, -10, -12, 0)}</g>'
    s = letter(path(letters.Y), 16, 42, .72, .84) + letter(path(letters.W), 528, 42, .6, .84) + letter(path(letters.L), 772, 42, .55, .84)
    save("lockup", 936, 312, s + g(sticker(o, 60, INK) + h, 392, 164, .308))


def badge():
    h, o = hollis.head_yowl()
    save("badge", 312, 312, g(sticker(o, 62, PALE, INK, 26) + h, 138, 167, .279))


def little_mouth(x, y, k, r, kind):
    M = [[(-60, -14), (-20, -34), (20, -30), (62, -18), (66, 14), (30, 50), (-20, 54), (-62, 20)],
         [(-74, -8), (-30, -28), (30, -20), (76, -26), (80, 8), (34, 22), (-30, 24), (-78, 16)],
         [(-40, -40), (0, -58), (42, -42), (52, 10), (30, 60), (-24, 62), (-50, 14)]][kind]
    T = [[(-36, -26, 26, 40), (38, -24, 26, 36), (-30, 44, 26, -38), (32, 42, 28, -44)],
         [(-48, -20, 24, 30), (0, -22, 22, 22), (48, -20, 24, 30), (-24, 22, 22, -24), (26, 20, 22, -26)],
         [(-22, -46, 26, 42), (24, -46, 26, 38), (0, 58, 30, -38)]][kind]
    d = path(M)
    tongue = f(path([(-30, 80), (-26, 30), (0, 18), (28, 28), (34, 80)]), TONGUE) if kind != 1 else ""
    return g(f(d, MAW, INK, 12) + clip(d, tongue + teeth([t + (0,) for t in T], 5)) + f(d, "none", INK, 9), x, y, k, r)


def pattern():
    spots = [(80, 54, .82, -10, 0), (232, 50, .84, 9, 1), (388, 56, .74, -8, 2), (546, 50, .84, 7, 1),
             (6, 158, .84, -8, 1), (156, 154, .74, 12, 2), (312, 160, .84, -6, 1), (468, 158, .84, 9, 0),
             (80, 262, .84, 10, 1), (234, 262, .84, -10, 0), (390, 266, .84, 8, 1), (546, 264, .74, -9, 2)]
    s = f"<rect width=\"624\" height=\"312\" fill=\"{LIME}\"/>"
    for x, y, k, r, t in spots:
        for ox in (-624, 0, 624):
            if -110 < x + ox < 734:
                for oy in (-312, 0, 312):
                    if -80 < y + oy < 392: s += little_mouth(x + ox, y + oy, k, r, t)
    save("pattern", 624, 312, s)


def billboard_a():
    h, o = hollis.side_yowl(hollis.can())
    b = f'<rect width="2048" height="1024" fill="{INK}"/>' + rays(640, 440, 2200, 26, "#26103f", .06)
    b += f(path([(-40, 900, 0), (180, 850), (420, 905), (700, 860), (1000, 890), (1300, 868), (2100, 850, 0), (2100, 1100, 0), (-40, 1100, 0)]), PALE)
    b += f(path([(-40, 960, 0), (300, 930), (640, 960), (1100, 1000), (1400, 1030, 0), (-40, 1100, 0)]), "#d3e6a8")
    b += shout([("TELL THE", 0, .27), ("WHOLE", .33, .6), ("VALLEY.", .66, 1)], 930, 1972, 392, 440, 270, 800)
    save("billboard-a", 2048, 1024, b + name_ink(1470, 890, 500, ground=PALE) + g(sticker(o, 44) + h, 588, 420, .8))


def billboard_b():
    h, o = hollis.head_held()
    b = f'<rect width="2048" height="1024" fill="{LIME}"/>' + rays(1400, 560, 2300, 22, "#b4e41f", .1)
    burst = [(1430 + (590 if i % 2 else 460) * math.cos(i * math.pi / 15) * 1.12, 540 + (590 if i % 2 else 460) * math.sin(i * math.pi / 15), 0) for i in range(30)]
    b += f(path(burst), "#2d1350")
    a = plain("HOLD", 84, 748, 250, 300, tilt=-14, swell=.12) + plain("IT IN.", 84, 748, 566, 270, tilt=-14, swell=.12)
    a += plain("WE DARE YOU.", 88, 744, 764, 84, tilt=-14)
    a += name_ink(88, 868, 300) + small("Hollis lasted", 430, 896, 42) + small("four seconds.", 430, 944, 42)
    save("billboard-b", 2048, 1024, b + a + g(sticker(o, 44) + h, 1418, 560, 1.06))


def union(ds, fill, line):
    """Overlapping shapes inked as one."""
    return "".join(f(d, INK, INK, line) for d in ds) + "".join(f(d, fill) for d in ds)


def rider(x, y, k, r=0):
    """Somebody small in a Hollis hat, having the best run of their life down a tongue."""
    b = union([ellp(*c, c[2], 0) if len(c) == 3 else c for c in [(112, 66, 20), (146, 50, 28), (182, 30, 26), (206, 0, 17), (190, 62, 20), (218, 36, 13), (222, -32, 9), (152, 84, 16)]], "#ffe6da", 12)
    b += f(path([(-138, 44, 0), (-112, 62), (0, 72), (100, 62), (126, 42, 0), (136, 58), (104, 86), (0, 94), (-116, 86), (-148, 58)]), LIME, INK, 10)
    b += union([limb([(-4, 0), (-66, 0), (-58, 62)], [44, 42, 32]), limb([(4, 2), (56, 10), (52, 62)], [44, 42, 32])], PLUM, 10)
    b += union([limb([(-4, 14), (2, -36), (22, -78)], [56, 66, 54])] + [limb([(16, -70), (-44, -66), (-92, -26)], [34, 30, 24]), limb([(26, -72), (76, -82), (108, -130)], [34, 30, 24])], PALE, 10)
    b += f(limb([(-26, -14), (4, -6), (34, -18)], [15, 15, 15]), LIME) + union([ellp(-98, -18, 15, 14), ellp(112, -138, 14, 15)], INK, 4)
    b += union([limb([(22, -136), (10, -166), (2, -188)], [26, 20, 6]), limb([(48, -134), (72, -160), (98, -142)], [26, 20, 6]), ellp(36, -116, 31, 30)], LIME, 10)
    b += f(limb([(8, -112), (36, -104), (64, -114)], [20, 24, 20]), INK) + f(limb([(18, -113), (32, -109)], [7, 5]), PALE)
    return g(b, x, y, k, r)


def poster():
    W, H = 1024, 1536
    b = f'<rect width="{W}" height="{H}" fill="#2d1350"/>' + rays(512, 700, 1400, 30, "#3d1c68", .05)
    ear_l = form(path([(150, 420, 0), (90, 250), (60, 130), (96, 40, 0), (50, 30, 0), (72, -20, 0), (130, 10, 0), (180, -30, 0), (176, 40, 0), (270, 110), (380, 240, 0)]), LIME, DEEP, -14, -14, 18,
                 f(path([(190, 330), (130, 210), (128, 110), (200, 120), (290, 230)]), PLUM) + f(path([(20, 80), (90, 66), (140, 84), (190, 60), (260, -60), (0, -60)]), INK))
    ear_r = form(path([(640, 240, 0), (720, 110), (840, 50), (950, 90), (1000, 200), (984, 290, 0), (1010, 340, 0), (960, 330, 0), (924, 370, 0), (912, 312, 0), (880, 460, 0)]), LIME, DEEP, -14, -14, 18,
                 f(path([(730, 260), (770, 150), (850, 116), (884, 156), (836, 200), (840, 330)]), PLUM) + f(path([(1060, 240), (990, 250), (940, 276), (880, 280), (880, 420), (1060, 420)]), INK))
    face = path([(-40, 1600, 0), (-60, 1100), (-30, 760), (60, 480), (190, 300), (370, 222), (470, 210, 0), (490, 130), (590, 60, 0), (584, 124, 0), (660, 126, 0), (610, 176), (604, 212, 0), (780, 260), (920, 400), (1010, 620), (1070, 900), (1080, 1600, 0)])
    b += ear_l + ear_r + form(face, LIME, DEEP, -22, -16, 20)
    m = path([(86, 640), (250, 566), (430, 580), (520, 596), (640, 556), (800, 548), (936, 620), (984, 800), (962, 1000), (846, 1160), (620, 1230), (400, 1228), (186, 1154), (72, 1000), (46, 820)])
    t = ell(512, 800, 400, 260, "#1f0b36") + ell(512, 770, 280, 170, "#150726") + ell(512, 748, 170, 96, "#0b0315")
    # the back of the throat has weather in it
    t += "".join(ell(x, y, r, fill=PALE) for x, y, r in [(410, 730, 4), (452, 700, 6), (590, 712, 5), (628, 752, 4), (560, 676, 3), (396, 780, 3), (650, 790, 5), (480, 668, 3)])
    tongue = path([(60, 1340, 0), (150, 1120), (300, 960), (398, 840), (450, 772), (512, 790), (580, 768), (634, 836), (730, 950), (880, 1110), (980, 1340, 0)])
    groom = "".join(f(limb([(512 + a * 40, 800), (512 + a * 150, 960), (512 + a * 330, 1340)], [2, 5, 12]), "#ea5636") for a in (-1.15, -.75, -.38, 0, .38, .75, 1.15))
    track = limb([(516, 796), (538, 826), (486, 856), (560, 892), (640, 930), (610, 1010)], [3, 6, 9, 14, 20, 26])
    t += form(tongue, TONGUE, "#d4482f", -14, -14, 16, groom + f(track, "#ffd9c9"))
    t += rider(492, 1000, .98, -13)
    t += f(path([(478, 560), (482, 640), (462, 700), (512, 742), (560, 698), (542, 636), (548, 550)]), TONGUE, INK, 14)
    top = teeth([(196, 590, 168, 230, 24), (356, 572, 90, 90, 4), (676, 556, 92, 90, -4), (836, 566, 172, 250, -26)], 15)
    low = teeth([(178, 1146, 160, -260, -24), (320, 1220, 110, -110, 0), (730, 1214, 114, -120, 0), (862, 1138, 170, -300, 26)], 15)
    b += f(m, MAW, INK, 46) + clip(m, t + top + low) + f(m, "none", INK, 30)
    b += f(path([(430, 494), (512, 474), (610, 482), (584, 540), (518, 566), (452, 546)]), INK) + ell(486, 500, 24, 10, PALE, -8)
    b += eye(694, 372, 128, 660, 424, 32, path([(500, 180), (880, 180), (880, 380), (700, 378), (540, 424)]), 18) + eye(354, 382, 166, 400, 440, 38, None, 18)
    b += ink([(186, 262), (290, 172), (460, 254), (570, 318)], 104, INK, (.3, 1, 1, .5)) + ink([(548, 318), (660, 236), (806, 226)], 92, INK, (.5, 1, .2))
    b += "".join(ink(p, 44, DEEP, (1, .8, 0)) for p in [[(-10, 520), (50, 530), (100, 580)], [(1030, 520), (970, 520), (920, 560)]])
    b += hollis.tab(84, 236, 1.5, 12)
    b += plain("OPEN WIDE.", 62, 962, 1346, 132, swell=.16) + name_ink(64, 1444, 330) + small("Lime and spruce tip.", 436, 1470, 36) + small("Canned at a pressure we picked.", 436, 1512, 36)
    save("poster", W, H, b)


def deck():
    W, H = 304, 1560
    b = f'<rect width="{W}" height="{H}" fill="{LIME}"/>'
    m = path([(18, 470), (60, 410), (120, 418), (156, 430), (210, 402), (262, 398), (290, 470), (296, 780), (288, 1090), (240, 1170), (152, 1186), (60, 1166), (16, 1080), (8, 780)])
    t = path([(152, 580), (226, 600), (252, 760), (262, 1240), (40, 1240), (52, 760), (78, 600)])
    tongue = form(t, TONGUE, "#d4482f", -10, -8, 12, ink([(150, 690), (156, 860), (150, 1060)], 30, "#b93a26", (0, 1, 0)))
    top = teeth([(66, 420, 84, 150, 8), (128, 424, 46, 50), (180, 416, 46, 50), (240, 406, 88, 142, -8)], 11)
    low = teeth([(64, 1160, 90, -170, -10), (126, 1184, 50, -58), (182, 1184, 50, -58), (240, 1156, 92, -190, 10)], 11)
    b += f(m, MAW, INK, 34) + clip(m, ell(152, 560, 90, 110, "#0d0418") + tongue + top + low) + f(m, "none", INK, 22)
    b += "".join(ink(p, 34, DEEP, (1, .8, 0)) for p in [[(-6, 330), (24, 340), (44, 366)], [(310, 322), (282, 326), (264, 352)], [(-6, 1190), (24, 1206), (40, 1236)], [(310, 1190), (284, 1206), (268, 1236)]])
    b += f(path([(112, 356), (152, 344), (200, 350), (186, 384), (156, 398), (126, 386)]), INK) + ell(140, 360, 11, 5, PALE, -10)
    b += eye(220, 268, 62, 204, 292, 17, path([(120, 160), (310, 160), (310, 272), (220, 270), (140, 294)]), 12) + eye(92, 270, 80, 114, 296, 20, None, 12)
    b += ink([(-10, 200), (62, 152), (140, 204), (174, 236)], 62, INK, (.4, 1, 1, .5)) + ink([(162, 234), (214, 196), (316, 168)], 54, INK, (.5, 1, .4))
    b += f(path([(60, -20, 0), (96, 60), (110, 120, 0), (140, 70), (152, 128, 0), (190, 60), (196, 116, 0), (230, 50), (246, -20, 0)]), INK)
    b += name_ink(20, 1290, 268, 330, 2.7) + f(path([(-20, 1500, 0), (50, 1486), (152, 1494), (250, 1484), (324, 1500, 0), (324, 1600, 0), (-20, 1600, 0)]), INK)
    save("deck", W, H, b)


if __name__ == "__main__":
    wordmark(); lockup(); badge(); pattern(); billboard_a(); billboard_b(); poster(); deck()
