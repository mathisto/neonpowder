"""
The Drifthound: `blender -b --factory-startup -t 3 -P art/beast/build.py`

Sculpts the body and the head (shape.py, head.py), makes three levels of
detail, bakes the near one's normals and occlusion, paints it and says how the
coat grows (paint.py), adds teeth, claws, eyes and ice (hard.py), and draws the
coat's locks (fur.py). Writes beast.npm, beast.webp and beast-fur.webp. The
coat itself is laid by the game, in features/hunt/coat.js.

The two sculpts take a minute each and are kept in .scratch/beast until their
source changes. Stages by name after `--`: sculpt, fur, look (a preview only).
"""
import hashlib
import inspect
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "lib"), HERE]
from npart import *  # noqa: E402,F403
import fur  # noqa: E402
import hard  # noqa: E402
import head as H  # noqa: E402
import paint as paintwork  # noqa: E402
import shape  # noqa: E402
import tools  # noqa: E402

OUT = os.path.join(SCRATCH, "beast")
os.makedirs(OUT, exist_ok=True)
#: Triangles of the body and of the head, near, past 25 m, past 70 m.
LEVELS = [(6500, 6300), (2500, 2100), (1000, 900)]
MAP = 1024
T0 = time.time()


def say(*a):
    print(f"[{time.time() - T0:5.0f} s]", *a, flush=True)


def kept(name, source, make):
    """A mesh made by `make`, or read back if `source` has not changed since."""
    key = hashlib.sha1("".join(source).encode()).hexdigest()[:12]
    path = os.path.join(OUT, f"{name}-{key}.npz")
    if os.path.exists(path):
        d = np.load(path)
        return mesh(name, d["v"], d["f"])
    for old in os.listdir(OUT):
        if old.startswith(name + "-"):
            os.remove(os.path.join(OUT, old))
    o = make()
    f = np.empty(len(o.data.loops), np.int32)
    o.data.loops.foreach_get("vertex_index", f)
    k = len(o.data.polygons[0].vertices)
    np.savez(path, v=tools.verts(o), f=f.reshape(-1, k))
    return o


def edges(o):
    e = np.empty(len(o.data.edges) * 2, np.int32)
    o.data.edges.foreach_get("vertices", e)
    return e.reshape(-1, 2)


def normals(o):
    n = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get("normal", n)
    return n.reshape(-1, 3)[:, [0, 2, 1]].astype(float)


def u8(a):
    return np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)


def i8(n):
    return np.round(np.clip(n, -1, 1) * 127).astype(np.int8)


def lead(index, p, n):
    """Each triangle starting at the corner whose normal agrees with it best, for the model test."""
    t = index.reshape(-1, 3)
    d = np.einsum("ij,ikj->ik", np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]), n[t])
    first = np.argmax(d * np.sign(d.sum(1, keepdims=True)), 1)
    return np.take_along_axis(t, (first[:, None] + np.arange(3)) % 3, 1).ravel().astype(np.uint32)


def color8(c):
    """Square roots, so that dark hide keeps its steps."""
    return u8(np.sqrt(np.clip(c, 0, 1)))


src = inspect.getsource(shape)
hsrc = inspect.getsource(H)
reset()
if not args() or "fur" in args():
    save_image(np.dstack([fur.atlas(), np.ones((1024, 1024))]), "beast-fur", 60)
    say("fur drawn")
    if args() == ["fur"]:
        sys.exit()

body = kept("body", [src], lambda: tools.biggest(tools.sculpt("body", shape.body, (-0.75, -0.02, -2.2), (0.75, 2.3, 1.75), 0.0075)))
say("body", len(body.data.polygons), "quads")
if "body" in args():
    sys.exit()
off = shape.HEAD
hd = kept("head", [src, hsrc], lambda: tools.biggest(tools.sculpt("head", lambda P: H.head(P - off), off + (-0.36, -0.64, -0.36), off + (0.36, 0.42, 0.90), 0.0034)))
say("head", len(hd.data.polygons), "quads")
if "sculpt" in args():
    sys.exit()


def finish(low, is_head):
    """The per-vertex streams of a skin mesh."""
    P, N, E = tools.verts(low), normals(low), edges(low)
    if is_head:
        Q = P - off
        W = paintwork.head_weights(Q)
        # Where the neck takes over.
        k = (1 - shape.step(-0.34, -0.10, Q[:, 2]))[:, None]
        neck = np.zeros_like(W); neck[:, paintwork.B["neck"]] = 1
        W = W * (1 - 0.5 * k) + neck * 0.5 * k
        W = paintwork.smooth_weights(W, E, 1)
        c, st, surf = paintwork.head_look(Q, N)
        F, l, lift, dark, mat = paintwork.head_coat(Q, N)
    else:
        W = paintwork.smooth_weights(paintwork.body_weights(P), E, 2)
        c, st, surf = paintwork.body_look(P, N)
        F, l, lift, dark, mat = paintwork.body_coat(P, N)
        # Nothing grows on the end that goes into the skull.
        l = l * (1 - shape.step(1.36, 1.46, P[:, 2]))
    return {
        "color": np.column_stack([color8(c), u8(st)]), "surf": u8(surf[:, :2]), "skin": paintwork.pack_weights(W),
        "flow": np.column_stack([u8(F * 0.5 + 0.5), u8(dark)]), "coat": np.column_stack([u8(l / 0.5), u8(lift), u8(mat)]),
    }


RAW8 = ("color", "surf", "skin", "flow", "coat")
parts, blank = {}, None
for level, (tb, th) in enumerate(LEVELS):
    lows = [reduce(body, tb, f"body{level}"), reduce(hd, th, f"head{level}")]
    say("reduced", [len(o.data.polygons) for o in lows])
    if level == 0:
        for o, half in zip(lows, (1, 0)):
            unwrap(o, 82, 0.005)
            uv = o.data.uv_layers.active.uv
            a = np.empty(len(o.data.loops) * 2, np.float32)
            uv.foreach_get("vector", a)
            a = a.reshape(-1, 2) * [0.5, 1] + [0.5 * half, 0]
            uv.foreach_set("vector", a.astype(np.float32).ravel())
        maps = {}
        for o, hi, reach in ((lows[0], body, 0.012), (lows[1], hd, 0.007)):
            o2 = lows[1] if o is lows[0] else lows[0]
            o2.hide_render = True
            got = bake(o, hi, 2 * MAP, reach=reach, samples=20)
            o2.hide_render = False
            for k, img in got.items():
                p = pixels(img)
                half = slice(MAP, None) if o is lows[0] else slice(0, MAP)
                m = maps.setdefault(k, np.zeros_like(p))
                m[:, half] = p[:, half]
            say("baked", o.name)
        # 2048 square baked, halved in height: islands are packed square into half the width.
        n = maps["normal"][..., :3].reshape(MAP, 2, 2 * MAP, 3).mean(1)
        a = maps["ao"][..., 0].reshape(MAP, 2, 2 * MAP).mean(1)
        empty = n.sum(-1) < 0.02
        n[empty] = [0.5, 0.5, 1]
        a[empty] = 1
        # A clean spot for everything that is not baked.
        used = ~empty
        S = 12
        cum = np.pad(used.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        full = cum[S:, S:] - cum[:-S, S:] - cum[S:, :-S] + cum[:-S, :-S]
        y, x = np.unravel_index(np.argmin(full), full.shape)
        n[y:y + S, x:x + S] = [0.5, 0.5, 1]
        a[y:y + S, x:x + S] = 1
        blank = [float(v) for v in ((x + S / 2) / (2 * MAP), (y + S / 2) / MAP)]
        save_image(np.dstack([n[..., 0], n[..., 1], a, np.ones_like(a)]), "beast", 56)
    streams = []
    for o, is_head in zip(lows, (False, True)):
        s = arrays(o, finish(o, is_head))
        for k in RAW8:
            s[k] = np.round(s[k]).astype(np.uint8)
        s["index"] = lead(s["index"], s["position"], s["normal"])
        s["normal"] = i8(s["normal"])
        if level:
            del s["uv"]
        streams.append(s)
    h = hard.build(level)
    f = h["f"]
    fn = np.cross(h["p"][f[:, 1]] - h["p"][f[:, 0]], h["p"][f[:, 2]] - h["p"][f[:, 0]])
    ref = np.sum(fn * h["n"][f].sum(1), 1)
    # Match the winding the skin has after export (its faces' sense in the game's frame).
    s0 = streams[0]
    t = s0["index"].reshape(-1, 3)
    g = np.cross(s0["position"][t[:, 1]] - s0["position"][t[:, 0]], s0["position"][t[:, 2]] - s0["position"][t[:, 0]])
    sense = np.sign(np.sum(g * s0["normal"][t[:, 0]], 1)).sum() > 0
    flip = (ref > 0) != sense
    f[flip] = f[flip][:, ::-1]
    # Teeth, claws, eyes and ice: one bone each, nothing baked, no hair.
    parts[f"h{level}"] = {
        "position": h["p"].astype(np.float32), "normal": i8(h["n"]), "index": lead(f, h["p"], h["n"]),
        "color": np.column_stack([color8(h["c"][:, :3]), u8(h["c"][:, 3])]), "surf": u8(h["s"]), "bone": h["b"].astype(np.uint8),
    }
    out = {}
    for key in streams[0]:
        if key != "index":
            out[key] = np.concatenate([s[key] for s in streams])
    out["index"] = np.concatenate([s["index"] + b for s, b in zip(streams, (0, len(streams[0]["position"])))])
    parts[f"l{level}"] = out
    for o in lows:
        o.hide_render = True
export("beast", parts, {"bones": paintwork.BONES, "gape": H.GAPE, "blank": blank})
say("done")
