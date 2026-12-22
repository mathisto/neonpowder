"""
Fabric: garments are cut a little too large, dropped on a body and left to
settle in Blender's cloth solver, which is where the folds come from. Results
are kept in .scratch/rider, since each takes a minute.
"""
import os, sys, time, hashlib
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "lib"))
from npart import *
import pose as K

CACHE = os.path.join(SCRATCH, "rider")
os.makedirs(CACHE, exist_ok=True)


def cached(name, key, make):
    """make() -> dict of arrays, kept until `key` changes."""
    f = os.path.join(CACHE, name + ".npz")
    h = hashlib.sha1(repr(key).encode()).hexdigest()
    if os.path.exists(f):
        z = np.load(f)
        if str(z["_key"]) == h:
            return {k: z[k] for k in z.files if k != "_key"}
    t = time.time()
    out = make()
    np.savez(f, _key=h, **out)
    print(f"[{name}] {time.time() - t:.0f} s")
    return out


def loft(P, rows, power=2.0):
    """A body of stacked ovals: rows of (y, half width, half depth, center z). power > 2 squares them off."""
    r = np.asarray(sorted(rows), float)
    y = P[:, 1]
    a, b, c = (np.interp(y, r[:, 0], r[:, i]) for i in (1, 2, 3))
    q = (np.abs(P[:, 0] / a) ** power + np.abs((P[:, 2] - c) / b) ** power) ** (1 / power)
    d = (q - 1) * np.minimum(a, b)
    return np.maximum(d, np.maximum(r[0, 0] - y, y - r[-1, 0]))


J = K.JOINT


def body(P, grow=0.0):
    """The person inside, modeled pose: what cloth rests on."""
    d = loft(P, [(0.84, .14, .10, -.01), (0.92, .155, .115, -.012), (1.02, .140, .102, -.005), (1.14, .148, .105, 0), (1.27, .168, .115, .004), (1.36, .165, .108, 0), (1.43, .10, .08, -.005), (1.47, .058, .06, -.005), (1.56, .056, .058, 0)])
    for s in (6, 9):
        d = smin(d, capsule(P, J[s] + [0, -.005, 0], J[s + 1], .062, .046), .05)
        d = smin(d, capsule(P, J[s + 1], J[s + 2], .046, .034), .02)
    for t in (12, 15):
        d = smin(d, capsule(P, J[t] + [0, .01, 0], J[t + 1], .092, .064), .05)
        d = smin(d, capsule(P, J[t + 1], J[t + 2], .062, .05), .03)
    return d - grow


def quads(o):
    m = o.data
    f = np.empty(len(m.loops), np.int32); m.loops.foreach_get("vertex_index", f)
    n = np.empty(len(m.polygons), np.int32); m.polygons.foreach_get("loop_total", n)
    return np.split(f, np.cumsum(n)[:-1])


def points(o):
    v = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get("co", v)
    return v.reshape(-1, 3)[:, [0, 2, 1]].astype(float)


def even(o, faces):
    """Even quads that follow the form."""
    active(o)
    bpy.ops.object.quadriflow_remesh(target_faces=int(faces), use_preserve_sharp=False, use_preserve_boundary=False, seed=3)
    o.data.shade_smooth()
    return o


def trim(o, keep):
    """Drop faces whose center fails keep(points)."""
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data)
    fs = list(b.faces)
    c = np.array([f.calc_center_median() for f in fs])[:, [0, 2, 1]]
    k = keep(c)
    bmesh.ops.delete(b, geom=[f for f, q in zip(fs, k) if not q], context="FACES")
    b.to_mesh(o.data); b.free()
    return o


def collider(o, thick=0.004, friction=8):
    active(o)
    m = o.modifiers.new("hit", "COLLISION")
    s = o.collision
    s.thickness_outer, s.thickness_inner = thick, 0.05
    s.cloth_friction, s.damping, s.use_culling = friction, 0.3, True


def drape(o, pins, grow, frames, mass=0.25, bend=0.6, stretch=18, pressure=0, quality=7, gravity=1.0, gap=0.004, self_hit=True, shear=8, pin_k=1.0, grow_group=None, slow=22):
    """
    Let `o` settle. `pins` is a weight per vertex (1 stays where it is) and
    `grow` how much larger the cloth is than the shape it starts from.
    """
    active(o)
    g = o.vertex_groups.new(name="pin")
    for i, w in enumerate(pins):
        if w > 0.001:
            g.add([i], float(min(w, 1)), "REPLACE")
    if grow_group is not None:
        h = o.vertex_groups.new(name="grow")
        for i, w in enumerate(grow_group):
            h.add([i], float(np.clip(w, 0, 1)), "REPLACE")
    m = o.modifiers.new("cloth", "CLOTH")
    s, c = m.settings, m.collision_settings
    s.quality, s.mass, s.air_damping = quality, mass, 2
    s.tension_stiffness = s.compression_stiffness = stretch
    s.shear_stiffness, s.bending_stiffness = shear, bend
    s.tension_damping = s.compression_damping = s.shear_damping = 8
    s.vertex_group_mass, s.pin_stiffness = "pin", pin_k
    s.effector_weights.gravity = gravity
    # The cloth grows over the first `slow` frames, so a few deep folds win over many small ones.
    which = "shrink_min"
    if grow_group is not None:
        s.vertex_group_shrink = "grow"
        s.shrink_min, which = 0, "shrink_max"
    setattr(s, which, 0)
    s.keyframe_insert(which, frame=2)
    setattr(s, which, -grow)
    s.keyframe_insert(which, frame=2 + slow)
    if pressure:
        s.use_pressure, s.uniform_pressure_force = True, pressure
    c.use_collision, c.distance_min, c.collision_quality = True, gap, 3
    c.use_self_collision, c.self_distance_min, c.self_friction = self_hit, gap, 5
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, frames
    t = time.time()
    for f in range(1, frames + 1):
        sc.frame_set(f)
        if f % 10 == 0:
            print(f"  frame {f} {time.time() - t:.0f} s", flush=True)
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg)
    v = np.empty(len(e.data.vertices) * 3, np.float32)
    e.data.vertices.foreach_get("co", v)
    o.modifiers.remove(m)
    o.data.vertices.foreach_set("co", v)
    o.data.update()
    return points(o)
