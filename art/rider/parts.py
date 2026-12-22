"""
The clothes and the hard parts, sculpted in the modeled pose. Each function
returns the dense mesh of one piece as arrays: v (points), f (quads or
triangles, padded with -1).
"""
from garment import *

H = np.array([0, 1.672, 0.000])       # middle of the helmet
HEAD_SIZE = 1.09
SIDES = ((-1, 6, 12), (1, 9, 15))      # sign, upper arm bone, thigh bone


def pack(o):
    fs = quads(o)
    f = np.full((len(fs), 4), -1, np.int32)
    for i, q in enumerate(fs):
        f[i, :len(q)] = q[:4]
    return {"v": points(o).astype(np.float32), "f": f}


def unpack(name, d):
    return mesh(name, d["v"], [[int(i) for i in q if i >= 0] for q in d["f"]])


def slice_off(o, planes):
    """Cut with planes (point, outward normal) and throw away the outside; clean open edges."""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data)
    for p, n in planes:
        g = list(b.verts) + list(b.edges) + list(b.faces)
        p, n = np.asarray(p, float), np.asarray(n, float)
        bmesh.ops.bisect_plane(b, geom=g, dist=1e-4, plane_co=p[[0, 2, 1]], plane_no=n[[0, 2, 1]], clear_outer=True)
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=0.0012)
    b.to_mesh(o.data); b.free()
    o.data.shade_smooth()
    return o


def smooth(o, n=2, k=0.5):
    return modify(o, "SMOOTH", iterations=n, factor=k)


def regrid(o, faces, voxel=0.011):
    """Even quads. The remesher gives up on some grids, so try a few sizes."""
    whole = copy(o, "whole")
    for k in (1, 1.07, .94, 1.13, .89, 1.21):
        c = copy(whole, "try")
        modify(c, "REMESH", mode="VOXEL", voxel_size=voxel * k)
        modify(c, "SMOOTH", iterations=2, factor=.5)
        n = len(c.data.polygons)
        even(c, faces)
        if len(c.data.polygons) != n:
            break
        bpy.data.objects.remove(c)
    else:
        raise RuntimeError("no even grid for " + o.name)
    o.data = c.data
    for x in (c, whole):
        bpy.data.objects.remove(x)
    return o


# -------------------------------------------------------------------- jacket
CUFF = 0.012           # past the wrist joint, m
HEM = 0.765


def cuffs():
    return [(J[u + 2] + K.AXIS[u + 1] * CUFF, K.AXIS[u + 1]) for _, u, _ in SIDES]


JACKET_OPEN = [((0, HEM, 0), (0, -1, 0)), ((0, 1.545, 0.02), (0, 1, 0.28))] + cuffs()


def f_jacket(P):
    d = loft(P, [(0.70, .206, .160, -.006), (0.80, .210, .164, -.006), (0.90, .206, .160, -.006), (1.02, .202, .154, -.004), (1.15, .212, .155, 0), (1.27, .230, .155, .002),
                 (1.36, .222, .144, -.004), (1.42, .162, .120, -.008), (1.465, .118, .108, -.004), (1.54, .112, .110, .004), (1.62, .112, .110, .010)], 2.35)
    for s, u, _ in SIDES:
        A, B, C = J[u], J[u + 1], J[u + 2]
        a = smin(capsule(P, A + [s * -.01, -.012, 0], B, .098, .092), capsule(P, B, C + K.AXIS[u + 1] * .06, .092, .066), .035)
        d = smin(d, a, .07)
    return d


def jacket():
    o = sculpt("jacket", f_jacket, (-.85, .68, -.32), (.85, 1.62, .55), .012)
    regrid(o, 12500)
    slice_off(o, JACKET_OPEN)
    b = sculpt("body", lambda P: np.minimum(body(P), np.maximum(f_pants(P) - .004 + .5 * np.maximum(P[:, 1] - .88, 0), P[:, 1] - 1.04)), (-.85, .0, -.4), (.85, 1.62, .55), .014)
    collider(b)
    P = points(o)
    pin = K.step(HEM + .040, HEM + .026, P[:, 1]) + K.step(1.50, 1.525, P[:, 1])
    for s, u, _ in SIDES:
        pin += K.step(-.062, -.048, (P - J[u + 2] - K.AXIS[u + 1] * CUFF) @ K.AXIS[u + 1])
    drape(o, pin, .105, 48, quality=5, bend=8, stretch=40, shear=20)
    smooth(o, 1)
    modify(o, "SUBSURF", levels=2)
    return pack(o)


# --------------------------------------------------------------------- pants
LEG_END = K.SHIN_LEN - 0.080
PANTS_OPEN = [((0, 0.99, 0), (0, 1, 0))] + [(J[t + 1] + K.AXIS[t + 1] * LEG_END, unit_) for (_, _, t), unit_ in zip(SIDES, [K.unit(K.AXIS[13] * [1, 1, .4]), K.unit(K.AXIS[16] * [1, 1, .4])])]


def f_pants(P):
    d = loft(P, [(0.80, .150, .125, -.012), (0.90, .172, .134, -.014), (1.0, .160, .122, -.01), (1.1, .15, .118, -.005)], 2.2)
    for s, _, t in SIDES:
        A, B, C = J[t], J[t + 1], J[t + 2]
        g = smin(capsule(P, A + [s * .012, -.03, -.008], B, .124, .106), capsule(P, B, C + K.AXIS[t + 1] * .05, .106, .102), .03)
        d = smin(d, g, .035)
    return d


def legs(P):
    """What the pants rest on: legs, and boot shafts at the end of them."""
    d = body(P)
    for s, _, t in SIDES:
        d = smin(d, capsule(P, J[t + 1] + K.AXIS[t + 1] * .16, J[t + 2], .066, .078), .02)
    return d


def pants():
    o = sculpt("pants", f_pants, (-.5, .0, -.35), (.5, 1.1, .45), .012)
    regrid(o, 9000)
    slice_off(o, PANTS_OPEN)
    b = sculpt("body", legs, (-.5, .0, -.4), (.5, 1.2, .5), .014)
    collider(b)
    P = points(o)
    pin = K.step(.955, .975, P[:, 1])
    grow = np.full(len(P), .60)
    for (p, n), (_, _, t) in zip(PANTS_OPEN[1:], SIDES):
        side = np.sign(P[:, 0]) == np.sign(p[0])
        far = (P - p) @ n
        pin += side * K.step(-.030, -.018, far)
        grow = np.where(side, np.maximum(grow, K.step(-.26, -.12, far)), grow)
    drape(o, pin, .22, 48, quality=5, bend=5, stretch=40, shear=20, grow_group=grow)
    smooth(o, 1)
    modify(o, "SUBSURF", levels=2)
    return pack(o)


# --------------------------------------------------------------------- boots
# Foot space: ankle over x = z = 0, sole on y = 0, toe along +z. Right foot.

def footprint(P, grow=0.0):
    """Distance from the sole's outline, seen from above."""
    x, z = P[:, 0] - .004, P[:, 2]
    a = np.array([[-.002, -.080], [.004, .102], [-.004, .131]]); r = np.array([.0445, .0585, .0565])
    q = np.stack([x, z], axis=1)
    def cap(i, j):
        d = a[j] - a[i]
        t = np.clip((q - a[i]) @ d / (d @ d), 0, 1)
        return np.linalg.norm(q - a[i] - t[:, None] * d, axis=1) - (r[i] + (r[j] - r[i]) * t)
    return smin(cap(0, 1), cap(1, 2), .02) - grow


def f_upper(P):
    y, z = P[:, 1], P[:, 2]
    toe = ellipsoid(P, (.003, .062, .112), (.0585, .050, .078))
    step_ = capsule(P, (.002, .078, .085), (0, .175, .002), .049, .056)
    shaft = capsule(P, (0, .06, -.050), (0, .20, -.022), .057, .062)
    top = capsule(P, (0, .20, -.022), (0, .33, .000), .062, .068)
    heel = ellipsoid(P, (0, .055, -.068), (.050, .055, .052))
    mid = capsule(P, (.001, .052, -.050), (.004, .056, .10), .050, .053)
    d = smin(smin(smin(smin(toe, step_, .035), smin(shaft, heel, .03), .03), mid, .03), top, .02)
    return smax(d, footprint(P, .002) - .9 * np.maximum(y - .12, 0), .02)


def f_boot(P):
    y, z = P[:, 1], P[:, 2]
    up = f_upper(P)
    # Toe cap and heel counter: a second skin with an edge.
    cap = np.maximum(up - .0040, np.maximum(-(z - .098) * .9 + (y - .05) * .3, y - .082))
    heel = np.maximum(up - .0040, np.maximum(z + .040 - .35 * (y - .06), y - .135))
    d = smin(smin(up, cap, .002), heel, .002)
    # Ankle cuff: padded rolls round the top, and a crease where it flexes.
    for h in (.196, .222):
        r = np.abs(y - h - .25 * z)
        d = scut(d, np.maximum(r - .003, -(up + .006)), .008)
    # Sole: a slab with a rocker at the toe, a groove round it and lugs.
    rock = .55 * np.maximum(z - .125, 0) ** 2 / .07 + .35 * np.maximum(-z - .09, 0) ** 2 / .05
    yy = y - rock
    out = footprint(P, .0025)
    sole = smax(out + .10 * np.abs(yy - .018), np.abs(yy - .0165) - .0175, .006)
    sole = scut(sole, np.maximum(np.abs(yy - .021) - .0016, -(out + .0035)), .002)
    lug = np.maximum(np.abs(np.mod(z + .4, .026) - .013) - .0042, np.maximum(yy - .010, -(out + .013)))
    sole = scut(sole, lug, .002)
    sole = scut(sole, np.maximum(np.abs(z + .028) - .022, yy - .008), .004)
    return smin(d, np.maximum(sole, -y), .003)


def boot():
    return pack(sculpt("boot", f_boot, (-.08, -.004, -.14), (.08, .30, .21), .0022))


# --------------------------------------------------------------------- glove
# Hand space, right hand: +y out of the sleeve, +x the palm's side, +z the thumb's.
FINGERS = [(.036, .083, .0168, .074), (.0125, .090, .0172, .082), (-.0115, .087, .0168, .076), (-.034, .078, .0155, .062)]


def finger(z, y0, length, curl=(.42, .62, .55), splay=0.0):
    p = np.array([.004, y0, z]); a = .10; pts = [p]
    for k, c in zip((.42, .33, .25), curl):
        a += c
        p = p + length * 1.12 * k * np.array([np.sin(a), np.cos(a), splay])
        pts.append(p)
    return pts


HAND_SIZE = 1.12


def f_glove(P):
    P = P / HAND_SIZE
    y = P[:, 1]
    palm = box(P, (.001, .052, .001), (.0235, .050, .049), .022)
    palm = smin(palm, ellipsoid(P, (.016, .040, .030), (.021, .034, .024)), .016)
    d = smin(palm, ellipsoid(P, (.012, .046, -.028), (.020, .040, .022)), .014)
    for z, y0, r, L in FINGERS:
        p = finger(z, y0, L, splay=z * 1.2)
        f = smin(capsule(P, p[0], p[1], r, r * .98), capsule(P, p[1], p[2], r * .98, r * .94), .004)
        f = smin(f, capsule(P, p[2], p[3], r * .95, r * .88), .004)
        # Padded back of each finger, knuckle to knuckle.
        m = (p[0] + p[1]) / 2 + [-.006, 0, 0]
        f = smin(f, ellipsoid(P, m, (r * .95, L * .20, r * .86)), .004)
        d = smin(d, f, .006)
    t = [np.array([.012, .020, .040]), np.array([.028, .052, .066]), np.array([.036, .088, .070])]
    th = smin(capsule(P, t[0], t[1], .0215, .0195), capsule(P, t[1], t[2], .0195, .0165), .004)
    d = smin(d, th, .012)
    # Knuckle guard on the back of the hand.
    d = smin(d, box(P, (-.024, .078, .001), (.006, .013, .044), .006), .003)
    # Wrist, and a wide cuff strap.
    d = smin(d, capsule(P, (0, -.07, 0), (0, .012, 0), .0375, .0365), .018)
    rim = np.hypot(P[:, 0], P[:, 2])
    d = smin(d, np.maximum(rim - .0435, np.abs(y - .004) - .0145), .004)
    return d * HAND_SIZE


def glove():
    return pack(sculpt("glove", f_glove, (-.07, -.055, -.085), (.13, .22, .115), .0022))


# ---------------------------------------------------------------------- head

def f_head(P):
    """The head inside: what the gaiter and beanies rest on."""
    d = ellipsoid(P, H + [0, .005, -.008], (.092, .115, .112))
    d = smin(d, ellipsoid(P, H + [0, -.075, .040], (.062, .058, .062)), .04)
    d = smin(d, capsule(P, H + [0, -.030, .100], H + [0, -.062, .118], .013, .017), .02)
    return smin(d, capsule(P, (0, 1.40, -.012), (0, 1.58, -.006), .062, .064), .03)


def f_helmet(P):
    P = H + (P - H) / HEAD_SIZE
    q = P - H
    x, y, z = q.T
    e = ellipsoid(P, H + [0, .000, -.004], (.130, .140, .157))
    # Flatten the crown a little and fill out the back.
    e = smin(e, ellipsoid(P, H + [0, -.010, -.045], (.121, .118, .122)), .03)
    d = shell(e, .026)
    # Lower edge: brow in front, over the ears, low at the nape.
    edge = np.interp(z, [-.17, -.10, -.03, .035, .075, .10, .17], [-.082, -.092, -.098, -.082, -.020, .034, .040])
    d = smax(d, edge - y, .010)
    # Brim: the shell carried a little forward over the goggles.
    brim = np.maximum(np.abs(ellipsoid(P, H + [0, -.004, .016], (.134, .142, .163))) - .0045, np.maximum(np.abs(y - .043) - .012, .05 - z))
    d = smin(d, brim, .010)
    # Two-piece shell: a step all round, and channels front to back that end in vents.
    step_y = .020 + .22 * np.maximum(-z, 0) - .05 * np.abs(x)
    d = d + .0032 * K.step(.0035, -.0035, y - step_y + .0)
    groove = np.maximum(np.abs(y - step_y) - .0016, -(e + .005))
    d = scut(d, groove, .003)
    for cx, w in ((-.034, .0085), (.034, .0085)):
        for zz, hz in ((.074, .024), (.010, .026), (-.060, .026)):
            v = box(P, H + [cx * (1 - .25 * abs(zz) / .15), .10, zz], (w, .09, hz), .008)
            d = scut(d, v, .006)
    for s in (-1, 1):
        d = scut(d, box(P, H + [s * .10, .066, -.012], (.06, .0065, .030), .006), .005)
    d = np.minimum(d, e + .012)
    # Ear pads fill the lower sides.
    for s in (-1, 1):
        d = smin(d, ellipsoid(P, H + [s * .108, -.066, -.012], (.019, .058, .062)), .012)
    face = np.maximum(ellipsoid(P, H + [0, -.02, .02], (.103, .115, .16)), -(z + .02))
    return HEAD_SIZE * scut(d, face, .006)


def helmet():
    return pack(sculpt("helmet", f_helmet, H - [.17, .15, .20], H + [.17, .17, .21], .0025))


# ----------------------------------------------------------- hood and gaiter

def f_hood(P):
    """The hood, down: a roll round the neck and a heavy fold hanging behind."""
    x, y, z = P.T
    a = np.arctan2(x, -z - .0)          # 0 behind the neck
    back = np.cos(a) * .5 + .5
    ring = np.hypot(x * .96, z + .012) - (.104 + .020 * back)
    lift = y - (1.468 + .038 * back - .02 * (1 - back))
    roll = np.hypot(ring, lift * .80) - (.020 + .026 * back ** 1.4)
    bag = ellipsoid(P, (0, 1.385, -.172), (.142, .118, .050))
    bag = smin(bag, ellipsoid(P, (0, 1.325, -.176), (.080, .092, .040)), .05)
    # It hangs from the neck in folds, one under the other, and stands up along the side seams.
    r = np.hypot(x * .9, y - 1.545)
    bag = bag - (.0085 * np.sin(r * 92 + 1.2 * np.sin(x * 14)) * K.step(.10, .15, r) + .005 * np.exp(-((np.abs(x) - .052) / .010) ** 2)) * K.step(-.12, -.16, z)
    d = smin(roll, bag, .055)
    mouth = ellipsoid(P, (0, 1.545, -.150), (.092, .078, .026))
    d = scut(d, mouth, .022)
    return smax(d, -(z - .085) * -1, .02)


def hood():
    o = sculpt("hood", f_hood, (-.22, 1.15, -.30), (.22, 1.60, .13), .009)
    regrid(o, 3600, .008)
    b = sculpt("under", lambda P: np.minimum(np.minimum(f_jacket(P) + .004, capsule(P, (0, 1.38, -.0), (0, 1.62, -.0), .088)), ellipsoid(P, H, (.128, .138, .150))), (-.3, 1.0, -.25), (.3, 1.85, .25), .014)
    collider(b)
    P = points(o)
    ring = np.hypot(P[:, 0], P[:, 2] + .005)
    pin = K.step(.108, .098, ring) * K.step(1.40, 1.44, P[:, 1]) * .9 + K.step(-.03, .03, P[:, 2])
    drape(o, np.clip(pin, 0, 1), .10, 40, quality=5, bend=10, stretch=35, shear=18, pressure=.3, gap=.003)
    smooth(o, 1)
    modify(o, "SUBSURF", levels=2)
    return pack(o)


def f_gaiter(P):
    d = f_head(P) - .010
    d = smin(d, capsule(P, H + [0, -.030, .098], H + [0, -.075, .102], .022, .030), .025)
    d = smin(d, capsule(P, (0, 1.42, -.006), (0, 1.55, 0), .083, .076), .05)
    return d


GAITER_OPEN = [(H + [0, -.012, .09], K.unit([0, 1, -.20])), ((0, 1.455, 0), (0, -1, 0))]


def gaiter():
    o = sculpt("gaiter", f_gaiter, (-.16, 1.38, -.18), (.16, 1.84, .20), .007)
    regrid(o, 3000, .006)
    slice_off(o, GAITER_OPEN)
    b = sculpt("headform", f_head, (-.16, 1.38, -.18), (.16, 1.84, .20), .009)
    collider(b, .002)
    P = points(o)
    (p, n), (q, m) = GAITER_OPEN
    pin = K.step(-.014, -.006, (P - p) @ n) + K.step(-.016, -.008, (P - q) @ m)
    drape(o, pin, .15, 40, quality=5, bend=2, stretch=30, shear=14, gap=.002)
    smooth(o, 1)
    modify(o, "SUBSURF", levels=2)
    return pack(o)
