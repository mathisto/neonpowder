"""
The people of Neon Powder: the player's rider now, the crowd from the same
pieces.

    sh art/rider/run.sh build.py            everything (minutes the first time, then seconds)
    sh art/rider/run.sh build.py -- look    pictures too
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from light import *
from dress import *
import others

# Movement groups the game drives (character/drape.js): a node per group, tails and cords have chains.
HEM, HOOD_, LEG_L, LEG_R, CORD, TAIL_L, TAIL_R = 0, 1, 2, 3, 4, 5, 9


def w_boot(P):
    """Bind space, either side: the sole is the foot's, the shaft leans with the shin."""
    w = np.zeros((len(P), K.N))
    k = K.step(.13, .225, P[:, 1])
    r = P[:, 0] > 0
    for b, on in ((K.FOOT_L, ~r), (K.FOOT_R, r)):
        w[:, b] = on * (1 - k); w[:, b - 1] = on * k
    return w


def none(P):
    return np.zeros((len(P), 2))


def sway_jacket(P):
    y = P[:, 1]
    a = K.step(1.02, .77, y) * (np.abs(P[:, 0]) < .34)
    return np.stack([np.full(len(P), HEM), a], axis=1)


def sway_pants(P):
    d = shin(P)
    a = K.step(-.05, .22, d) * .8
    return np.stack([np.where(P[:, 0] < 0, LEG_L, LEG_R), a], axis=1)


def sway_hood(P):
    return np.stack([np.full(len(P), HOOD_), K.step(1.46, 1.28, P[:, 1]) * K.step(-.09, -.17, P[:, 2])], axis=1)


def w_hoodup(P):
    """The hood turns with the head and stays on the shoulders."""
    w = np.zeros((len(P), K.N))
    k = K.step(1.47, 1.60, P[:, 1])
    w[:, K.HEAD] = k; w[:, K.CHEST] = 1 - k
    return w


WEIGHT = dict(jacket=(K.w_jacket, sway_jacket), pants=(K.w_pants, sway_pants), hood=(K.w_bone(K.CHEST), sway_hood), gaiter=(K.w_neck, none),
              helmet=(K.w_bone(K.HEAD), none), bits=(K.w_bone(K.HEAD), none))
WEIGHT.update(puffer=WEIGHT["jacket"], vest=WEIGHT["jacket"], hoodup=(w_hoodup, none), pack=(K.w_bone(K.CHEST), none),
              **{n: WEIGHT["bits"] for n in ("bits_soft", "beanie", "skull", "hair")})


def details(n, g):
    """The baked maps with seams and stitches pressed in. Returns (size, size, 3): normal xy, shade."""
    size = g["normal"].shape[0]
    N = g["normal"].astype(np.float32) / 255 * 2 - 1
    ao = g["ao"].astype(np.float32) / 255
    f = RELIEF.get(n)
    if f:
        P, uv, idx = g["position0"], g["uv0"], g["index0"]
        img, ok = raster(uv, idx, size, np.concatenate([P, np.ones((len(P), 1))], axis=1).astype(np.float32))
        h = np.zeros((size, size), np.float32)
        h[ok] = f(img[ok][:, :3].astype(float))
        t = idx.reshape(-1, 3)
        a3 = np.linalg.norm(np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]), axis=1).sum()
        e1, e2 = uv[t[:, 1]] - uv[t[:, 0]], uv[t[:, 2]] - uv[t[:, 0]]
        a2 = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum()
        px = np.sqrt(a3 / a2) / size
        gy, gx = np.gradient(h, px)
        for ax, q in ((1, gx), (0, gy)):
            bad = ~(ok & np.roll(ok, 1, ax) & np.roll(ok, -1, ax))
            q[bad] = 0
        N[..., 0] -= gx; N[..., 1] -= gy
        # Stitch lines gather dirt and shadow.
        ao = ao * np.clip(1 + h * 260, .55, 1.06)
        print(f"  {n}: {px * 1000:.2f} mm a texel")
    N /= np.linalg.norm(N, axis=-1, keepdims=True)
    return np.dstack([N[..., 0] * .5 + .5, N[..., 1] * .5 + .5, np.clip(ao, 0, 1)])


def piece(n, lod, g=None, crowd=False):
    """One piece at one level, in the bind pose, colored and weighted. UVs still fill its own square."""
    g = g or light(n)
    a = {k: g[f"{k}{lod}"] for k in ("position", "normal", "uv", "index", "tri")}
    a["position"] = a["position"].astype(float)
    if n == "helmet":
        a["tri"] = np.full(len(a["tri"]), LID)
    for slot, f, *within in CROWD_HELMET if crowd and n == "helmet" else CUTS.get(n, []):
        # The crowd does without the thin lines, and from afar with all but the big shapes.
        if crowd and within or lod == 2 and not (f is yoke or n in ("vest", "beanie", "hoodup", "hood", "helmet")):
            continue
        a = lines(a, f, within[0], slot, *within[1:]) if within else cut(a, f, slot)
    if n == "pants":
        # The jacket hides the waist.
        t = a["index"].reshape(-1, 3)
        k = a["position"][t][:, :, 1].min(axis=1) < .885
        a["index"], a["tri"] = t[k].ravel(), a["tri"][k]
    a = split_slots(a)
    P, N = a["position"], a["normal"]
    if n == "pants":
        # Where the jacket hangs over them they draw in, so they never show through it.
        P = P - N * (.034 * K.step(.70, .80, P[:, 1]) + .030 * K.step(.80, .90, P[:, 1]))[:, None]
    if n == "bits" and crowd:
        # A helmet of few triangles is not where the strap was laid: lift it clear.
        P = P + N * .0045 * (np.abs(a["slot"] - STRAP) < .5)[:, None]
    if n == "gaiter" and crowd:
        # Coarser cloth over it: keep the hem inside the collar.
        P = P - N * (.016 * K.step(1.52, 1.47, P[:, 1]))[:, None]
    if n in ("boot", "skiboot"):
        out = []
        for s, _, t in T.SIDES:
            p = P * [s, 1, 1] + [K.BIND[t + 2, 0], 0, 0]
            w = w_boot(p)
            out.append(finish(a, p, N * [s, 1, 1], w, K.centers(w), none(p), s))
        return join_arrays(*out)
    if n == "glove":
        out = []
        for s, u, _ in T.SIDES:
            m = K.bind()[u + 2]
            p = (P * [s, 1, 1]) @ m[:3, :3].T + m[:3, 3]
            w = K.w_bone(u + 2)(p)
            # Bones keep one handedness, so the frames mirror through x alone.
            out.append(finish(a, p, (N * [s, 1, 1]) @ m[:3, :3].T, w, K.centers(w), none(p), s))
        return join_arrays(*out)
    fw, fs = WEIGHT[n]
    w = K.top4(fw(P))
    p, c, R = K.unpose(P, w)
    return finish(a, p, np.einsum("nji,nj->ni", R, N), w, c, fs(P), 1, (P, N))


def sound(n, p, idx):
    """Unit normals; a vertex whose faces cancel out takes them from the plain sum of its faces, or points up."""
    n = np.nan_to_num(np.asarray(n, float))
    bad = np.linalg.norm(n, axis=1) < .3
    if bad.any():
        t = idx.reshape(-1, 3)
        q = np.zeros_like(n)
        f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
        for k in range(3):
            np.add.at(q, t[:, k], f)
        n[bad] = q[bad] / np.maximum(np.linalg.norm(q[bad], axis=1), 1e-12)[:, None]
        n[np.linalg.norm(n, axis=1) < .3] = [0, 1, 0]
        print(f"  {bad.sum()} normals mended")
    return n / np.linalg.norm(n, axis=1)[:, None]


def finish(a, p, n, w, c, sway, s, seen=None):
    """`seen` is (position, normal) in the modeled pose, where that is another one."""
    i = np.argsort(-w, axis=1)[:, :4]
    q = np.take_along_axis(w, i, axis=1)
    i = np.where(q > 0, i, i[:, :1])
    idx = a["index"].reshape(-1, 3)
    n = sound(n, p, a["index"])
    if s < 0:
        idx = idx[:, ::-1]
    # Thinning folds a few faces against their own normals. Those take the face's, on corners of their own.
    # Folds that only the bind pose has, in the armpits, stay smooth: nobody rides with their arms down.
    q3, n3 = seen or (p, n)
    fold = (np.einsum("nk,nik->ni", -np.cross(q3[idx[:, 1]] - q3[idx[:, 0]], q3[idx[:, 2]] - q3[idx[:, 0]]), n3[idx]) <= 0).any(axis=1)
    f = -np.cross(p[idx[:, 1]] - p[idx[:, 0]], p[idx[:, 2]] - p[idx[:, 0]])
    bad = np.flatnonzero(fold & (np.linalg.norm(f, axis=1) > 1e-12))
    take = np.concatenate([np.arange(len(p)), idx[bad].ravel()])
    k = len(p)
    p, w, c, sway, i, q, n = p[take], w[take], c[take], sway[take], i[take], q[take], n[take].copy()
    idx = idx.copy()
    idx[bad] = k + np.arange(len(bad) * 3).reshape(-1, 3)
    # Halfway to the face, so the light does not jump.
    u = np.repeat(f[bad] / np.linalg.norm(f[bad], axis=1)[:, None], 3, axis=0)
    m = n[k:] + u * 1.05
    n[k:] = np.where((m * u).sum(axis=1, keepdims=True) > .05, m, u)
    n = n / np.linalg.norm(n, axis=1)[:, None]
    a = {**a, "uv": a["uv"][take], "slot": a["slot"][take]}
    used, back = np.unique(idx, return_inverse=True)
    p, w, c, sway, i, q, n, idx = p[used], w[used], c[used], sway[used], i[used], q[used], n[used], back.reshape(-1, 3)
    a["uv"], a["slot"] = a["uv"][used], a["slot"][used]
    return {"position": p, "normal": n, "uv": a["uv"], "slot": a["slot"], "center": c, "boneIdx": i.astype(float), "boneWt": q,
            "sway": sway, "index": idx.ravel()}


FLAT = np.array([.984, .984])          # a texel with no relief and full light


def plain(v, f, slot, weights, sway=None):
    """A clean-edged part with no map of its own, given in the modeled pose."""
    v = np.asarray(v, float)
    o = mesh("plain", v, f)
    g = tri_arrays(o, np.full(len(o.data.polygons), slot))
    bpy.data.objects.remove(o)
    g["uv"] = np.tile(FLAT, (len(g["position"]), 1))
    g = split_slots(g)
    P = g["position"].astype(float)
    w = K.top4(weights(P))
    p, c, R = K.unpose(P, w)
    return finish(g, p, np.einsum("nji,nj->ni", R, g["normal"]), w, c, sway(P) if sway else none(P), 1)


def lens_part(n, rings):
    """The hero. Its normals come from the surface itself, so the reflection has no facets."""
    v, f = B.lens(n, rings)
    e = 1e-3
    s = np.arcsin(np.clip((v[:, 0]) / B.LENS_R, -1, 1)) * B.LENS_R
    y = v[:, 1] - B.LENS_Y
    a, b = B.lens_point(s + e, y) - B.lens_point(s - e, y), B.lens_point(s, y + e) - B.lens_point(s, y - e)
    nn = np.cross(a, b); nn /= np.linalg.norm(nn, axis=1)[:, None]
    nn *= np.sign(nn[:, 2:3])
    g = plain(v, f, LENS, K.w_bone(K.HEAD))
    # plain() may reorder; match normals back by position.
    M = K.MODEL[K.HEAD] @ K.INV[K.HEAD]
    back = g["position"] @ M[:3, :3].T + M[:3, 3]
    i = np.argmin(((back[:, None] - v[None]) ** 2).sum(-1), axis=1)
    g["normal"] = nn[i] @ M[:3, :3]
    # Round and up on the lens, for the tint and the frost at its edge.
    g["center"] = np.stack([s[i] / .146, y[i] / .05, np.zeros(len(i))], axis=1)
    return g


ATLAS = {"jacket": (0, 0, 1024), "pants": (1024, 0, 1024), "hood": (0, 1024, 512), "gaiter": (512, 1024, 512), "boot": (1024, 1024, 512), "glove": (1536, 1024, 512),
         "helmet": (0, 1536, 512), "bits": (512, 1536, 256)}


def rider(lod, light_pieces):
    gs = []
    for n, (x, y, s) in ATLAS.items():
        g = piece(n, lod, light_pieces[n])
        g["uv"] = (g["uv"] * s + [x, y]) / 2048
        gs.append(g)
    gs.append(lens_part(*((44, 5) if lod == 0 else (20, 2) if lod == 1 else (10, 1))))
    if lod == 0:
        gs += extras()
    return join_arrays(*gs)


# The bandana's knot, at the nape under the helmet.
KNOT = np.array(T.H) + [0, -.128, -.128]
TAILS = [(-1, .30, .046), (1, .25, .042)]


def tail_part(k):
    side, length, w = TAILS[k]
    v, f, t = B.tail(KNOT + [side * .008, 0, 0], side, length, w)
    # Four links under the root: vertex at t sits t * 4 links down.
    n0 = (TAIL_L, TAIL_R)[k]
    def sway(P):
        d = ((P[:, None] - v[None]) ** 2).sum(-1).argmin(axis=1)
        q = t[d] * 4
        return np.stack([n0 + np.maximum(q - 1, 0), np.minimum(q, 1)], axis=1)
    return plain(v, f, TRIM, K.w_bone(K.HEAD), sway)


def tail_points():
    """Root and links in the bind pose, for the game's chain."""
    out = []
    for side, length, w in TAILS:
        v, _, t = B.tail(KNOT + [side * .008, 0, 0], side, length, w)
        n = len(v) // 2
        c = (v[:n] + v[n:]) / 2
        p = np.stack([np.interp(np.linspace(0, 1, 5), t[:n], c[:, i]) for i in range(3)], axis=1)
        q, _, _ = K.unpose(p, K.w_bone(K.HEAD)(p))
        out.append(q.round(4).tolist())
    return out


def cords():
    """Two drawcords from the collar, each with a stopper and a knot."""
    t = tree(dense("jacket"))
    out = []
    for s in (-1, 1):
        ps = []
        for y in np.linspace(1.452, 1.452 - (.150 if s < 0 else .135), 7):
            p, n, _ = hit(t, [s * (.040 + .012 * (1.45 - y) / .15), y, .6], [0, 0, -1])
            ps.append(p + n * .0055)
        ps = np.array(ps)
        def sway(P):
            return np.stack([np.full(len(P), CORD), np.clip((ps[0, 1] - P[:, 1]) / .15, 0, 1) ** 1.5], axis=1)
        w = K.w_bone(K.CHEST)
        v, f = tube(ps, .0032, 5)
        out.append(plain(v, f, TRIM, w, sway))
        for i, r, h in ((2, .0075, .016), (6, .0062, .015)):
            v, f = tube(np.array([ps[i] + [0, h / 2, 0], ps[i] + [0, h * .2, 0], ps[i] - [0, h * .2, 0], ps[i] - [0, h / 2, 0]]), np.array([r * .7, r, r, r * .7]), 7)
            out.append(plain(v, f, METAL if i == 2 else TRIM, w, sway))
    v, f = tube(KNOT + np.array([[-.030, .004, .004], [-.016, 0, 0], [0, -.004, -.004], [.016, 0, 0], [.030, .004, .004]]), np.array([.006, .017, .021, .017, .006]), 8)
    out.append(plain(v, f, TRIM, K.w_bone(K.HEAD)))
    return out


def extras():
    out = [tail_part(0), tail_part(1)] + cords()
    M = K.MODEL
    # Bootlaces, foot space to the modeled pose.
    for s, _, t in T.SIDES:
        for v, f in B.laces():
            p = v * [s, 1, 1] + [K.BIND[t + 2, 0], 0, 0]
            w = w_boot(p)
            q, _ = K.skin(p, w, K.centers(w), M)
            b = K.FOOT_L if s < 0 else K.FOOT_R
            out.append(plain(q, f if s > 0 else [x[::-1] for x in f], TRIM, K.w_bone(b)))
    return out


def page_of(L, atlas, size):
    """The maps of every piece on one page. A piece drawn smaller than it was baked is averaged down."""
    page = np.zeros((size, size, 3), np.float32)
    page[:] = (.5, .5, 1)
    for n, (x, y, s) in atlas.items():
        d = details(n, L[n])
        while d.shape[0] > s and d.shape[0] % 2 == 0 and d.shape[0] // 2 >= s:
            d = (d[::2, ::2] + d[1::2, ::2] + d[::2, 1::2] + d[1::2, 1::2]) / 4
        if d.shape[0] != s:
            i = np.minimum(((np.arange(s * 2) + .5) * d.shape[0] / (s * 2)).astype(int), d.shape[0] - 1)
            d = d[i][:, i]
            d = (d[::2, ::2] + d[1::2, ::2] + d[::2, 1::2] + d[1::2, 1::2]) / 4
        page[y:y + s, x:x + s] = d
    return page


def light_file(g):
    """What the game can work out from the weights stays out of the file (character/build.js, addCenters)."""
    return {k: v for k, v in g.items() if k != "center"}


def export_rider():
    L = {n: light(n) for n in ATLAS}
    export("rider", {"lod0": light_file(rider(0, L))}, {"height": 1.82, "tails": tail_points()})
    page = page_of(L, ATLAS, 2048)
    save_image(np.dstack([page, np.ones(page.shape[:2], np.float32)]), "rider", 78)


# A page of 1024 in steps of 128: x, y, size.
CROWD = {k: tuple(int(128 * i) for i in v) for k, v in {
    "jacket": (0, 0, 3), "pants": (3, 0, 3), "helmet": (6, 0, 2), "hood": (6, 2, 2), "boot": (6, 4, 2), "glove": (6, 6, 1), "gaiter": (7, 6, 1), "bits": (6, 7, 1),
    "puffer": (0, 3, 3), "vest": (3, 3, 3), "hoodup": (0, 6, 2), "hair": (2, 6, 1), "beanie": (3, 6, 1), "pack": (2, 7, 1), "bits_soft": (3, 7, .5), "skull": (3.5, 7, .5),
    "skiboot": (4, 6, 2),
}.items()}
CALLED = {"bits": "goggles", "bits_soft": "goggles_soft"}


def export_crowd():
    L = {n: light("coat" if n == "jacket" else n) for n in CROWD}
    parts_ = {}
    for n, (x, y, s) in CROWD.items():
        for lod in (0, 1):
            g = piece(n, lod + 1, L[n], True)
            g["uv"] = (g["uv"] * s + [x, y]) / 1024
            if n in CALLED:
                g = join_arrays(g, lens_part(*((16, 2) if lod == 0 else (8, 1))))
            parts_[CALLED.get(n, n) + str(lod)] = light_file(g)
    export("crowd", parts_)
    page = page_of(L, CROWD, 1024)
    save_image(np.dstack([page, np.ones(page.shape[:2], np.float32)]), "crowd", 84)


if __name__ == "__main__":
    a = args()
    if a and a[0] == "light":
        # Only the pieces: sculpts, light meshes, maps.
        for n in a[1:] or PIECES:
            g = light(n)
            print(n, [len(g[f"index{i}"]) // 3 for i in range(3)], g["normal"].shape, flush=True)
    else:
        reset()
        export_rider()
        export_crowd()
