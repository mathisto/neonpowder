"""
From sculpt to light mesh: each piece gets even quads, open edges turned in,
its flaps and pockets, UVs in a square of its own, two lighter levels, and
maps baked from the dense version. Everything here is still in the space the
piece was modeled in. Results are cached per piece.
"""
import inspect
from tools import *
import parts as T
import bits as B

HARD = ("boot", "glove", "helmet")
DENSE = dict(
    boot=(T.boot, T.f_boot, T.f_upper, T.footprint), glove=(T.glove, T.f_glove, T.finger), helmet=(T.helmet, T.f_helmet),
    jacket=(T.jacket, T.f_jacket, T.cuffs), pants=(T.pants, T.f_pants, T.legs), hood=(T.hood, T.f_hood), gaiter=(T.gaiter, T.f_gaiter, T.f_head),
)


def src(*fs):
    return "".join(inspect.getsource(f) for f in fs)


def dense(n):
    key = src(*DENSE[n]) + repr((T.CUFF, T.HEM, T.LEG_END, T.GAITER_OPEN, T.H, T.HEAD_SIZE, T.HAND_SIZE)) + ("" if n in HARD else src(drape, T.regrid))

    def go():
        reset()
        return DENSE[n][0]()
    return cached(n, key, go)


def capped(d, name):
    """The dense cloth with its openings closed, for the remesher."""
    import bmesh
    o = T.unpack(name, d)
    b = bmesh.new(); b.from_mesh(o.data)
    bmesh.ops.holes_fill(b, edges=[e for e in b.edges if e.is_boundary], sides=0)
    b.to_mesh(o.data); b.free()
    return o


def cloth_light(d, name, faces, openings, voxel=.010, rim=.005, depth=.035, narrow=.004):
    o = capped(d, name)
    T.regrid(o, faces, voxel)
    planes = [(np.asarray(p, float) - np.asarray(n, float) / np.linalg.norm(n) * .0035, n) for p, n in openings]
    T.slice_off(o, planes)
    n0 = len(o.data.polygons)
    if rim:
        turn_in(o, planes, rim, depth, narrow)
    return o, n0


def soft_normals(o, n=30):
    c = copy(o, "soft")
    modify(c, "SMOOTH", iterations=n, factor=.8)
    k = centers(c)[1]
    bpy.data.objects.remove(c)
    return k


def add(o, sets):
    """Join patch arrays to an object. Returns faces per set, in order."""
    if not sets:
        return []
    v, f, tag = merge(*sets)
    p = mesh("patches", v, f)
    n = len(o.data.polygons)
    join([p, o], o.name)
    return tag


# ------------------------------------------------------------------- labels

def arm_side(P):
    """0 body, 1 left sleeve, 2 right sleeve; and the angle round the sleeve, wrapping underneath."""
    w = K.w_jacket(P)
    l, r = w[:, 6] + w[:, 7], w[:, 9] + w[:, 10]
    lab = np.where(l > .5, 1, np.where(r > .5, 2, 0))
    ang = np.zeros(len(P))
    for s, u, _ in T.SIDES:
        k = lab == (1 if s < 0 else 2)
        d1, u1 = K.seg(P, J[u], J[u + 1]); d2, u2 = K.seg(P, J[u + 1], J[u + 2])
        for near, b, uu in ((d1 <= d2, u, u1), (d1 > d2, u + 1, u2)):
            ax = K.AXIS[b]
            up = K.unit(np.array([0, 1, -.35]) - ax * (np.array([0, 1, -.35]) @ ax))
            q = P - J[b] - uu[:, None] * ax
            a = np.arctan2(q @ np.cross(ax, up), q @ up)
            ang = np.where(k & near, a, ang)
    return lab, ang


def leg_side(P):
    lab = np.where(P[:, 0] < 0, 1, 2)
    ang = np.zeros(len(P))
    for s, _, t in T.SIDES:
        k = lab == (1 if s < 0 else 2)
        for b, m in ((t, (P - J[t + 1]) @ K.unit(K.AXIS[t] + K.AXIS[t + 1]) <= 0), (t + 1, (P - J[t + 1]) @ K.unit(K.AXIS[t] + K.AXIS[t + 1]) > 0)):
            ax = K.AXIS[b]
            q = P - J[b] - ((P - J[b]) @ ax)[:, None] * ax
            out = K.unit(np.array([s, 0, 0]) - ax * (s * ax[0]))
            a = np.arctan2(q @ np.cross(ax, out), q @ out)
            low = (P - J[t]) @ K.AXIS[t] > .06
            ang = np.where(k & m & low, a, ang)
    return lab, ang


def unwrap_by(o, labels, ang=None, margin=.006):
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); b.faces.ensure_lookup_table()
    for e in b.edges:
        if len(e.link_faces) != 2:
            e.seam = True; continue
        i, j = e.link_faces[0].index, e.link_faces[1].index
        e.seam = bool(labels[i] != labels[j] or (ang is not None and abs(ang[i] - ang[j]) > np.pi))
    b.to_mesh(o.data); b.free()
    pack_uv(o, margin)


def pack_uv(o, margin=.006, unwrap_=True):
    active(o)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    if unwrap_:
        bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=margin)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=margin, rotate=True, scale=True)
    bpy.ops.object.mode_set(mode="OBJECT")


# -------------------------------------------------------------------- pieces
# Each returns light object, dense object, slot per light face, tile size.

def slots_of(o, fill):
    return np.full(len(o.data.polygons), fill, np.int32)


def patched(name, d, faces, openings, patches, base_slot, lining, labeler, size):
    o, n0 = cloth_light(d, name, faces, openings)
    c, _ = centers(o)
    lab, ang = labeler(c)
    lab = lab * 10
    soft = soft_normals(o)
    if name == "jacket":
        lab = np.where(lab == 0, np.where(c[:, 2] > -.006, 1, 2), lab)
    slot = np.full(len(c), base_slot)
    slot[n0:] = lining(c[n0:])
    lab[n0:] = 5
    t = tree(d)
    lightp = [B.laid(t, s, False) for s, _ in patches.values()]
    densep = [B.laid(t, s, True) for s, _ in patches.values()]
    tag = add(o, lightp)
    # Joining puts the patches first or last; tell by count.
    n = len(o.data.polygons); m = len(tag)
    ps = np.array([k for _, k in patches.values()])
    cc, _ = centers(o)
    first = m and np.allclose(cc[m:m + 3], c[:3], atol=1e-4)
    if m:
        order = (lambda a, b: np.concatenate([a, b])) if first else (lambda a, b: np.concatenate([b, a]))
        lab, ang, slot = order(100 + tag, lab), order(np.zeros(m), ang), order(ps[tag], slot)
    unwrap_by(o, lab, ang)
    hi = T.unpack(name + "_hi", d)
    add(hi, densep)
    hi.data.shade_smooth()
    return o, hi, slot, size


def p_jacket():
    return patched("jacket", dense("jacket"), 3050, T.JACKET_OPEN, B.jacket_patches(), 0, lambda c: np.where(c[:, 1] > 1.40, 5, 1), arm_side, 1024)


def p_pants():
    return patched("pants", dense("pants"), 2050, T.PANTS_OPEN[1:] + [((0, .975, 0), (0, 1, 0))], B.pants_patches(), 7, lambda c: np.full(len(c), 3), leg_side, 1024)


def p_hood():
    d = dense("hood")
    o = T.unpack("hood", d)
    T.regrid(o, 1250, .008)
    n = soft_normals(o, 40)
    unwrap_by(o, np.where(n @ K.unit([0, .1, -1]) > 0, 1, 2))
    return o, T.unpack("hood_hi", d), slots_of(o, 0), 512


def p_gaiter():
    d = dense("gaiter")
    o, n0 = cloth_light(d, "gaiter", 560, T.GAITER_OPEN, .006, 0)
    c, _ = centers(o)
    unwrap_by(o, np.zeros(len(c)), np.arctan2(c[:, 0], c[:, 2] + .01))
    return o, T.unpack("gaiter_hi", d), slots_of(o, 5), 512


def hard(name, tris, size, drop=None, angle=55):
    d = dense(name)
    hi = T.unpack(name + "_hi", d)
    if drop:
        trim(hi, lambda c: ~drop(c))
    o = reduce(hi, tris, name)
    unwrap(o, angle, .006)
    pack_uv(o, .006, False)
    return o, hi, slots_of(o, 3), size


def p_boot():
    return hard("boot", 1350, 512, lambda c: c[:, 1] > .292)


def p_glove():
    return hard("glove", 1450, 512, lambda c: c[:, 1] < -.052)


def p_helmet():
    inside = lambda c: ellipsoid(c, T.H + [0, -.004, .004], np.array([.104, .114, .130]) * T.HEAD_SIZE) < 0
    o, hi, s, size = hard("helmet", 2000, 512, inside)
    s[:] = 12
    return o, hi, s, size


def p_bits(f=T.f_helmet):
    """Goggles, strap and clips, the strap laid on `f`: no dense version, only shade."""
    sets, sl = [], []
    def put(m, slot):
        sets.append(m[:2]); sl.append(slot)
    put(B.frame(), 3)
    put(B.strap(f), 9)
    for c in B.clips(f):
        put(c, 13)
    v, fc, tag = merge(*sets)
    fc, face = fans(fc)
    tag = tag[face]
    o = mesh("bits", v, fc)
    unwrap(o, 50, .01)
    return o, None, np.array(sl)[tag], 256


# Dense versions of the other riders' clothes (others.py), by piece.
RAW = {}
PIECES = dict(jacket=p_jacket, pants=p_pants, hood=p_hood, gaiter=p_gaiter, boot=p_boot, glove=p_glove, helmet=p_helmet, bits=p_bits)
#          triangles for the two lighter levels
LEVELS = dict(jacket=(1250, 270), pants=(800, 170), hood=(340, 60), gaiter=(170, 30), boot=(230, 45), glove=(210, 34), helmet=(380, 90), bits=(230, 50))
# What shades a piece, for those that are not worn with all the others.
NEAR = dict(boot=(), glove=(), pants=("jacket",), jacket=("hood", "gaiter", "helmet"))


def tri_arrays(o, slot):
    """arrays() with one slot per triangle."""
    m = o.data
    m.calc_loop_triangles()
    pi = np.empty(len(m.loop_triangles), np.int32); m.loop_triangles.foreach_get("polygon_index", pi)
    g = arrays(o)
    g["tri"] = slot[pi]
    return g


def lighter(o, slot, tris):
    """A decimated copy that keeps UVs; slots come along as material indices."""
    m = o.data
    for i in range(16):
        m.materials.append(bpy.data.materials.get(f"s{i}") or bpy.data.materials.new(f"s{i}"))
    k0 = len(m.materials) - 16
    m.polygons.foreach_set("material_index", (slot + k0).astype(np.int32))
    c = reduce(o, tris, o.name + f"_{tris}")
    k = np.empty(len(c.data.polygons), np.int32); c.data.polygons.foreach_get("material_index", k)
    g = tri_arrays(c, k - k0)
    bpy.data.objects.remove(c)      # or it shades the maps
    return g


def bake_piece(o, hi, size, others, reach):
    """Normals from the dense mesh, and shade that counts the pieces around it."""
    s = bpy.context.scene
    if s.world is None:
        s.world = bpy.data.worlds.new("bake")
    s.world.light_settings.distance = .16
    mat = bpy.data.materials.new("bake"); mat.use_nodes = True
    o.data.materials.clear(); o.data.materials.append(mat)
    o.data.polygons.foreach_set("material_index", np.zeros(len(o.data.polygons), np.int32))
    node = mat.node_tree.nodes.new("ShaderNodeTexImage"); mat.node_tree.nodes.active = node
    out = {}
    s.render.bake.use_clear = False
    for kind in ("normal", "ao"):
        img = bpy.data.images.new(kind, size, size); img.colorspace_settings.name = "Non-Color"
        a = np.empty((size * size, 4), np.float32); a[:] = (.5, .5, 1, 1) if kind == "normal" else (.42, .42, .42, 1)
        img.pixels.foreach_set(a.ravel())
        node.image = img
        s.cycles.samples = 1 if kind == "normal" else 32
        if kind == "ao":
            # Off the light mesh itself: seen from the sculpt it would shade everything it covers.
            if hi is not None:
                bpy.data.objects.remove(hi)
            active(o)
            bpy.ops.object.bake(type="AO", use_selected_to_active=False, margin=6)
        elif hi is not None:
            active(hi, o)
            bpy.ops.object.bake(type="NORMAL", use_selected_to_active=True, cage_extrusion=reach, max_ray_distance=reach * 2.2, margin=6)
        out[kind] = (pixels(img)[..., :3] * 255 + .5).astype(np.uint8)
    out["ao"] = out["ao"][..., 0]
    return out


def light(n, force=False):
    """Everything about a piece the assembly needs."""
    fn = PIECES[n]
    base = [fn, lighter, patched, cloth_light, hard, tri_arrays, bake_piece, turn_in, arm_side if n == "jacket" else leg_side, unwrap_by]
    if n in ("jacket", "pants"):
        base += [B.jacket_patches if n == "jacket" else B.pants_patches, patch, B.stitched, B.studs, B.zipper, B.laid]
    if n.startswith("bits"):
        base += [B.frame, B.strap, B.outline, B.lens_point, B.clips]
    key = src(*base) + repr((LEVELS[n], NEAR.get(n), B.FRAME, K.MODEL.round(5).tolist()))
    if n in RAW:
        key += inspect.getsource(inspect.getmodule(RAW[n]))
        key += str(np.asarray(RAW[n]()["v"], np.float64).sum())
    if n in DENSE:
        key += str(np.asarray(dense(n)["v"], np.float64).sum())

    # A sculpt that is not cached yet empties the scene, so all of them come first.
    near = {m: dense(m) for m in NEAR.get(n, ("jacket", "pants", "hood", "gaiter", "helmet")) if m != n}

    def go():
        reset()
        o, hi, slot, size = fn()
        out = {}
        for i, g in enumerate([tri_arrays(o, slot), lighter(o, slot, LEVELS[n][0]), lighter(o, slot, LEVELS[n][1])]):
            out.update({f"{k}{i}": v for k, v in g.items()})
        around_ = [T.unpack(m + "_near", d) for m, d in near.items()]
        maps = bake_piece(o, hi, size, around_, .004 if n in HARD else .007 if n in RAW else .014)
        return {**out, **maps}
    return cached("light-" + n, key, go)

