"""
Gear: the player's board with its bindings, the other riders' boards, skis and
poles, and the weapons. See docs/models/gear.md.

    blender -b --factory-startup -t 3 -P art/gear/build.py [-- planks | weapons [low] | blockout [boot] [low] [opened] | draft]

Slow steps are kept in .scratch/gear-cache and each run stops after about 90 s,
saying so: run it until it prints "built".
"""
import hashlib, os, sys, time
sys.path.insert(0, os.path.dirname(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "lib"))
from npart import *
import binding as B
import planks as K
import weapons as W

t0 = time.time()
reset()
SHOW = args()


def vcount(o):
    return len(o.data.vertices)


def coords(o):
    v = np.empty(vcount(o) * 3, np.float32); o.data.vertices.foreach_get("co", v)
    return v.reshape(-1, 3)[:, [0, 2, 1]].astype(float)


# -------------------------------------------------------------------- planks
deck = K.full_plank(K.BOARD, 57)
parts = {"deck": deck.streams()}
for n, f in (("board", K.crowd_board), ("ski", K.crowd_ski), ("pole", K.crowd_pole)):
    for far in (False, True):
        b = f(far)
        parts[n + ("Far" if far else "")] = b.streams()
        print(f"  {n}{' far' if far else ''}: {K.tris(b)}")
print(f"  deck: {K.tris(deck)}")


def as_object(name, s, slot=None):
    """Streams as an object, for a look or to cast shade; `slot` picks one material."""
    f = s["index"].reshape(-1, 3)
    if slot is not None:
        f = f[s["slot"][f[:, 0]] == slot]
    o = mesh(name, s["position"], f)
    return o


LOOK = {0: ((0.03, 0.02, 0.08), 0.25, 0), 1: ((0.6, 0.02, 0.35), 0.35, 0), 2: ((0.9, 0.1, 0.6), 0.4, 0), 3: ((0.7, 0.72, 0.75), 0.25, 1),
        4: ((0.02, 0.015, 0.04), 0.5, 0), 5: ((0.05, 0.04, 0.09), 0.8, 0), 6: ((0.5, 0.5, 0.55), 0.3, 1), 7: ((0.6, 0.02, 0.35), 0.35, 0),
        8: ((0.035, 0.03, 0.06), 0.6, 0), 9: ((0.02, 0.5, 0.6), 0.4, 0), 10: ((0.85, 0.88, 0.95), 0.8, 0)}
if "planks" in SHOW:
    def put(n, dx, dz=0.0, turn=None):
        for k, l in LOOK.items():
            s = parts[n]
            if (s["slot"] == k).any():
                s = dict(s); s["position"] = (s["position"] if turn is None else s["position"] @ np.array(turn).T) + [dx, 0, dz]
                paint(as_object(n + str(k), s, k), *l)
    put("deck", -0.35); put("board", 0); put("boardFar", 0.35)
    put("ski", 0.62); put("ski", 0.78); put("skiFar", 0.93)
    flat = [[1, 0, 0], [0, 0, 1], [0, 1, 0]]
    put("pole", 1.1, 0.5, flat); put("poleFar", 1.2, 0.5, flat)
    preview(os.path.join(SCRATCH, "planks.png"), (0.3, 0.05, 0.1), [(0.9, 1.5, 1.6), (-0.6, 0.5, 1.7)], (900, 700), lens=50, samples=12, ground=-0.03)
    preview(os.path.join(SCRATCH, "planks2.png"), (0.1, 0.1, 0.25), [(0.5, 0.45, 0.6), (-0.6, 0.4, 0.0)], (900, 700), lens=50, samples=12)
    preview(os.path.join(SCRATCH, "planks3.png"), (0.9, 0.05, 0.4), [(0.5, 0.45, 0.6), (0.0, 0.5, -0.5)], (900, 700), lens=50, samples=12)
    print(f"{time.time() - t0:.0f} s"); sys.exit()

# ------------------------------------------------------------------- binding
lows, highs = [], []


CACHE = os.path.join(SCRATCH, "gear-cache")
os.makedirs(CACHE, exist_ok=True)


def dense(name, field, lo, hi, voxel):
    """sculpt(), kept on disk while the file it is written in stays the same. Stops after 90 s: run it again."""
    src = sys.modules[field.__module__].__file__ if field.__module__ != "__main__" else B.__file__
    key = hashlib.md5(open(src, "rb").read() + repr((name, lo, hi, voxel)).encode()).hexdigest()[:12]
    f = os.path.join(CACHE, f"{name}-{key}.npz")
    if os.path.exists(f):
        d = np.load(f)
        o = mesh(name, d["v"], d["f"])
        return o
    if time.time() - t0 > 90:
        print("sculpts are kept; run again to go on"); sys.exit()
    o = sculpt(name, field, lo, hi, voxel)
    q = np.empty(len(o.data.polygons) * 4, np.int32); o.data.polygons.foreach_get("vertices", q)
    np.savez(f, v=coords(o).astype(np.float32), f=q.reshape(-1, 4))
    return o


def part(name, field, lo, hi, voxel, tris, slot):
    h = dense(name, field, lo, hi, voxel)
    l = reduce(h, tris)
    tag(l, slot)
    lows.append(l); highs.append(h)
    return l, h


def tag(o, slot, strap=0):
    for n, v in (("slot", slot), ("strap", strap), ("pid", len(lows)), ("model", 0)):
        a = o.data.attributes.get(n) or o.data.attributes.new(n, "FLOAT", "POINT")
        a.data.foreach_set("value", np.full(vcount(o), v, np.float32))


part("chassis", B.chassis, (-0.09, -0.03, -0.15), (0.09, 0.06, 0.155), 0.0011, 820, B.CHASSIS)
part("pads", B.pads, (-0.075, -0.03, -0.15), (0.075, 0.01, 0.175), 0.0012, 340, B.PAD)
part("disc", B.disc, (-0.055, -0.025, -0.035), (0.055, -0.005, 0.075), 0.0009, 110, B.CHASSIS)
part("screws", B.screws, (-0.03, -0.016, -0.01), (0.03, -0.006, 0.05), 0.0006, 100, B.METAL)
part("bolts", B.bolts, (-0.09, 0.005, -0.10), (0.09, 0.045, 0.125), 0.0009, 190, B.METAL)
part("hoop", B.hoop, (-0.095, 0.0, -0.16), (0.095, 0.095, -0.04), 0.001, 200, B.METAL)
part("highback", B.highback, (-0.11, 0.01, -0.16), (0.11, 0.30, 0.02), 0.0012, 800, B.ACCENT)
part("cushion", B.cushion, (-0.10, 0.03, -0.17), (0.10, 0.27, 0.02), 0.0012, 240, B.PAD)
part("snow", B.snow, (-0.11, -0.03, -0.16), (0.11, 0.10, 0.19), 0.0016, 320, B.SNOW)

ankle = B.Strap(B.ANKLE_AT, (0.105, 0.066))
toe = B.Strap(B.TOE_AT, (0.075, 0.04))
soft = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))


def strap_set(st, key, wide, thick, s_pad, s_buckle, n, ids):
    """The padded half with its buckle, hinged outside, and the ladder that comes to meet it."""
    def width(s):
        return 0.026 + (wide - 0.026) * soft(0.02, 0.065, s) * (1 - 0.45 * soft(s_pad - 0.05, s_pad, s))

    def pad(s, w):
        return 0.004 + (thick - 0.004) * soft(0.025, 0.06, s) * (1 - 0.5 * soft(s_pad - 0.03, s_pad, s))

    def quilt(s, w):
        # A stitched border, a raised frame, and slanted channels in the field.
        hw = width(s) / 2
        b = hw - np.abs(w)
        line = -0.0016 * np.exp(-((b - 0.006) / 0.0011) ** 2)
        u = (s + np.abs(w) * 0.7) / 0.017
        ch = -0.0022 * np.exp(-((u % 1 - 0.5) / 0.09) ** 2) * soft(0.009, 0.012, b) * soft(0.05, 0.065, s) * (1 - soft(s_pad - 0.05, s_pad - 0.035, s))
        rib = 0.0005 * np.sin(w * 2 * np.pi / 0.0021) * (1 - soft(0.02, 0.05, s))
        return line + ch + rib

    lo = B.band(st, key, 0.0, s_pad, width, pad, n, 5)
    hi = B.band(st, key + "_hi", 0.0, s_pad, width, pad, 420, 61, quilt)
    tag(lo, B.STRAP, ids[0])
    ladder_w = lambda s: 0 * s + 0.017
    teeth = lambda s, w: 0.0016 * (np.abs((s / 0.0036) % 1 - 0.5) * 2 - 0.4) * (np.abs(w) < 0.0062)
    l2 = B.band(st, key + "_ladder", s_pad - 0.05, st.len, ladder_w, lambda s, w: 0 * s + 0.0034, 14, 3)
    h2 = B.band(st, key + "_ladder_hi", s_pad - 0.05, st.len, ladder_w, lambda s, w: 0 * s + 0.0034, 500, 21, teeth)
    # Under the pad it would show through: slide it in below the buckle.
    tag(l2, B.LADDER, ids[1])
    h3 = dense(key + "_ratchet", B.ratchet, (-0.03, -0.002, -0.02), (0.034, 0.028, 0.02), 0.0006)
    l3 = reduce(h3, 210)
    for o in (h3, l3):
        B.on_strap(st, o, s_buckle)
    tag(l3, B.METAL, ids[0])
    for l, h in ((lo, hi), (l2, h2), (l3, h3)):
        l.data.attributes["pid"].data.foreach_set("value", np.full(vcount(l), len(lows), np.float32))
        lows.append(l); highs.append(h)


strap_set(ankle, "ankle", 0.068, 0.0145, ankle.len * 0.74, ankle.len * 0.72, 20, (1, 2))
strap_set(toe, "toe", 0.05, 0.011, toe.len * 0.74, toe.len * 0.72, 16, (3, 4))

for l, h in zip(lows, highs):
    print(f"  {l.name}: {len(h.data.polygons)} -> {sum(len(p.vertices) - 2 for p in l.data.polygons)}")
print(f"sculpted: {time.time() - t0:.0f} s")

nb = len(lows)
if not SHOW or "draft" in SHOW or "weapons" in SHOW:
    for k, (w, list_) in enumerate(W.WEAPONS.items()):
        for n, field, lo, hi, voxel, count, slot in list_:
            l, h = part(f"{w}_{n}", field, lo, hi, voxel, count, slot)
            l.data.attributes["model"].data.foreach_set("value", np.full(vcount(l), k + 1, np.float32))
            print(f"  {l.name}: {len(h.data.polygons)} -> {len(l.data.polygons)}")
    if "weapons" in SHOW:
        for i, (l, h) in enumerate(zip(lows, highs)):
            o, hide = (l, h) if "low" in SHOW else (h, l)
            hide.hide_render = True
            if i < nb:
                o.hide_render = True; continue
            s = int(l.data.attributes["slot"].data[0].value)
            paint(o, *{**LOOK, 11: ((0.1, 0.9, 1.0), 0.4, 0), 12: ((0.75, 0.2, 0.02), 0.4, 0), 13: ((0.6, 0.02, 0.35), 0.4, 0)}[s])
            o.location.x = {"pole": -0.28, "chain": 0, "shovel": 0.3}[o.name.split("_")[0]]
        preview(os.path.join(SCRATCH, "weapons.png"), (0.02, 0.45, 0), [(0.25, 0.15, 2.3), (0.9, 0.9, 1.1)], (900, 900), lens=60, samples=12)
        print(f"{time.time() - t0:.0f} s"); sys.exit()
if "blockout" in SHOW:
    for l, h in zip(lows, highs):
        s = int(l.data.attributes["slot"].data[0].value)
        o, hide = (l, h) if "low" in SHOW else (h, l)
        paint(o, *LOOK[s]); hide.hide_render = True
    if "boot" in SHOW:
        b = sculpt("boot", B.boot, (-0.08, -0.01, -0.14), (0.08, 0.36, 0.21), 0.003); paint(b, (0.05, 0.05, 0.06), 0.7)
    if "opened" in SHOW:
        for l, h in zip(lows, highs):
            k = int(l.data.attributes["strap"].data[0].value)
            if not k: continue
            o = l if "low" in SHOW else h
            st = ankle if k < 3 else toe
            P, _ = st.opened(coords(o), 1 if k % 2 else -1, 1.25 if k % 2 else 0.5)
            o.data.vertices.foreach_set("co", P[:, [0, 2, 1]].astype(np.float32).ravel()); o.data.update()
    preview(os.path.join(SCRATCH, "binding.png"), (0, 0.09, 0.0), [(0.45, 0.32, 0.42), (0.3, 0.22, -0.6), (-0.6, 0.3, 0.15)], (620, 620), lens=60, samples=12, ground=B.DECK_Y)
    print(f"{time.time() - t0:.0f} s"); sys.exit()

# ----------------------------------------------------------- open, bake, write
def points(o, name, k=1):
    a = np.empty(vcount(o) * k, np.float32)
    o.data.attributes[name].data.foreach_get("value" if k == 1 else "vector", a)
    return a if k == 1 else a.reshape(-1, k)


def set_coords(o, P):
    o.data.vertices.foreach_set("co", np.asarray(P, np.float32)[:, [0, 2, 1]].ravel())
    o.data.update()


low = join(lows, "gear_low")
nv = vcount(low)
home, slot, strap, pid, model = coords(low), points(low, "slot"), points(low, "strap"), points(low, "pid").astype(int), points(low, "model").astype(int)
nrm = np.empty(nv * 3, np.float32); low.data.vertices.foreach_get("normal", nrm)
nrm = nrm.reshape(-1, 3)[:, [0, 2, 1]].astype(float)
openP, openN = home.copy(), nrm.copy()
for k in (1, 2, 3, 4):
    w = strap == k
    st, side, reach = (ankle if k < 3 else toe), (1 if k % 2 else -1), (1.15 if k == 1 else 0.9 if k == 3 else 0.42)
    a, _ = st.opened(home[w], side, reach)
    # The normals turn with the band: a short step along each, moved the same way.
    b, _ = st.opened(home[w] + nrm[w] * 1e-3, side, reach)
    d = b - a
    openP[w] = a; openN[w] = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)

SIZE = 512 if "draft" in SHOW else 2048
SOURCE = b"".join(open(m.__file__, "rb").read() for m in (B, W)) + open(__file__, "rb").read().split(b"whole = arrays(")[0]


def kept(kind, make):
    """A baked map, kept on disk while the scripts stay the same. One map a run: run it again for the next."""
    f = os.path.join(CACHE, f"map-{kind}-{SIZE}-{hashlib.md5(SOURCE).hexdigest()[:12]}.npy")
    if not os.path.exists(f):
        t = time.time()
        np.save(f, (pixels(make()[kind]) * 255 + 0.5).astype(np.uint8))
        print(f"{kind}: {time.time() - t:.0f} s")
        if SIZE > 512:
            print("maps are kept; run again to go on"); sys.exit()
    p = np.load(f).astype(np.float32) / 255
    img = bpy.data.images.new(kind + "_kept", SIZE, SIZE)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(p.ravel())
    return {kind: img}


# Every piece alone for the normals, so none picks up its neighbor.
unwrap(low, 60, 0.0025)
apart = np.stack([pid * 1.7, 0 * pid, 0 * pid], 1)
set_coords(low, home + apart)
for i, h in enumerate(highs):
    h.location = (i * 1.7, 0, 0)
maps = kept("normal", lambda: bake(low, highs, SIZE, kinds=("normal",), reach=0.004, margin=6))
# Together, on the board, for the shade they throw on each other.
set_coords(low, home + np.stack([model * 1.7, 0 * model, 0 * model], 1))
hm = np.array([model[np.argmax(pid == i)] for i in range(len(highs))])
for i, h in enumerate(highs):
    h.location = (hm[i] * 1.7, 0, 0)
floor = mesh("floor", [[-0.3, B.DECK_Y, -0.3], [0.3, B.DECK_Y, -0.3], [0.3, B.DECK_Y, 0.3], [-0.3, B.DECK_Y, 0.3]], [[0, 1, 2, 3]])
bpy.context.scene.world = bpy.data.worlds.new("shade")
bpy.context.scene.world.light_settings.distance = 0.06
maps.update(kept("ao", lambda: bake(low, highs, SIZE, kinds=("ao",), reach=0.004, samples=10, margin=6)))
set_coords(low, home)
bpy.data.objects.remove(floor)

whole = arrays(low, {"slot": slot[:, None], "strap": strap[:, None], "openPos": openP, "openNrm": openN, "model": model[:, None]})
for i, n in enumerate(("binding", "weapon1", "weapon2", "weapon3")):
    f = whole["index"].reshape(-1, 3)
    f = f[whole["model"][f[:, 0], 0] == i]
    keep, back = np.unique(f, return_inverse=True)
    p = {k: whole[k][keep] for k in ("position", "normal", "uv", "slot")}
    p["slot"] = p["slot"][:, 0]
    if i == 0:
        p.update(strap=whole["strap"][keep][:, 0], openPos=whole["openPos"][keep], openNrm=whole["openNrm"][keep])
    p["index"] = back.reshape(-1).astype(np.uint32)
    parts[n] = p
save_maps(maps, "gear", 76)
export("gear", parts, {"deckY": B.DECK_Y, "board": {"length": K.BOARD.L, "wide": K.BOARD.wide[0], "camber": K.BOARD.camber, "thick": K.BOARD.thick},
                       "ski": {"length": K.SKI.L, "wide": K.SKI.wide[0], "camber": K.SKI.camber, "thick": K.SKI.thick}})
print(f"built: {time.time() - t0:.0f} s")
