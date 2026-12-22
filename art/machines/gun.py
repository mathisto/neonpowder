"""
The snow gun: a fan gun on its mast. Where the barrel turns, how far it
reaches and where the control box hangs are the game's (world/snowGuns.js).

    blender -b --factory-startup -t 3 -P art/machines/gun.py -- [draft|tris|full]

`stand` is on the snow, z toward the whale. `barrel` turns about its origin,
MOUTH_H up, and throws along +z. `fan` turns inside it, FAN back.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from hard import *  # noqa: F403

MODE = (args() or ["full"])[0]
reset()
M = Model("gun", 1024, frost=0.9, ground=0)
add = M.add
MAG, SILVER = np.array(SLOTS["magenta"][0]), (0.50, 0.52, 0.60)
DARK = (0.022, 0.022, 0.028)
MOUTH_H, FAN = 4.4, -0.52

# ------------------------------------------------------------------- barrel
B = "barrel"


def barrel_paint(c):
    P = c.P
    z, r = P[:, 2], np.hypot(P[:, 0], P[:, 1])
    out = (P[:, 0] * c.N[:, 0] + P[:, 1] * c.N[:, 1]) > 0
    c.col[~out] = np.array([0.10, 0.10, 0.12])
    v = z + 0.55 * np.abs(P[:, 0]) - 0.10
    c.col[:] = ink(c.col, np.where(out, 0.06 - v, 1), MAG)
    c.col[:] = ink(c.col, np.where(out, np.abs(v - 0.025) - 0.016, 1), SILVER)
    side = np.abs(c.N[:, 0]) > 0.5
    u = np.where(P[:, 0] > 0, z, -z)
    c.col[:] = ink(c.col, np.where(out & side, text(u - np.where(P[:, 0] > 0, 0.42, -0.42), P[:, 1] + 0.02, "NP-3", 0.17, 0.17), 1), (0.72, 0.74, 0.80))


def barrel_detail(P, N):
    z = P[:, 2]
    a = np.arctan2(P[:, 0], P[:, 1])
    h = groove(z + 0.22, 0.008, 0.010) + groove(z - 0.70, 0.008, 0.010)
    k = np.abs(np.mod(a / (2 * np.pi) * 16, 1) - 0.5) / 16 * 2 * np.pi * 0.5
    for q in (-0.26, -0.18, 0.66, 0.74):
        d = np.hypot(k, z - q)
        h = h + 0.006 * step(0.016, 0.010, d)
    return h


# The shroud: flared behind, waisted, a rolled lip at the mouth; its inside follows.
prof = [(0.430, 0.80), (0.415, 0.40), (0.445, -0.20), (0.470, -0.60), (0.500, -0.82), (0.530, -0.86), (0.545, -0.82), (0.525, -0.62), (0.500, -0.25), (0.475, 0.20), (0.465, 0.70), (0.478, 0.84), (0.468, 0.90), (0.440, 0.88), (0.430, 0.80)]
add(lathe("violet", prof, (0, 0, 0), "z", 28), atlas=True, group=B, paint=barrel_paint, detail=barrel_detail, far=2, dense=1.0, wear=0.8, frost=0.5)
# Nozzle rings at the mouth, their feeds, and the light round it.
for r, z in ((0.49, 0.93), (0.455, 0.985)):
    ring_ = [(r * np.cos(a), r * np.sin(a), z) for a in np.arange(28) / 28 * 2 * np.pi]
    add(sweep("alu", ring_, ring(0.024, 6), closed=True, up=(0, 0, 1)), group=B, far=1)
for i in range(18):
    a = i / 18 * 2 * np.pi
    q = np.array([np.cos(a), np.sin(a), 0])
    add(lathe("chrome", [(0.013, 0.0), (0.013, 0.028), (0.007, 0.040), (0, 0.041)], q * 0.455 + [0, 0, 0.995], tuple(-q * 0.35 + [0, 0, 1]), 5), group=B, far=0)
ring_ = [(0.505 * np.cos(a), 0.505 * np.sin(a), 0.865) for a in np.arange(32) / 32 * 2 * np.pi]
add(sweep("pink", ring_, rrect(0.012, 0.016, 0.005, 1), closed=True, up=(0, 0, 1)), group=B, far=2, keep=2.5)
for s in (-1, 1):
    add(tube("rubber", [(s * 0.30, -0.47, -0.10), (s * 0.36, -0.52, 0.30), (s * 0.33, -0.43, 0.70), (s * 0.31, -0.38, 0.92)], 0.026, 6, 0.1), group=B, far=0)
# The grill at the back: rings on spokes.
for r in (0.12, 0.22, 0.32, 0.42, 0.51):
    q = [(r * np.cos(a), r * np.sin(a), -0.885 - 0.05 * (1 - (r / 0.52) ** 2)) for a in np.arange(20) / 20 * 2 * np.pi]
    add(sweep("ink", q, ring(0.007, 4), closed=True, up=(0, 0, 1)), group=B, far=0)
for i in range(6):
    a = i / 6 * 2 * np.pi
    q = np.array([np.cos(a), np.sin(a), 0])
    add(tube("ink", [q * 0.05 + [0, 0, -0.945], q * 0.30 + [0, 0, -0.92], q * 0.53 + [0, 0, -0.865]], 0.010, 4), group=B, far=1)
add(lathe("magenta", [(0, -0.97), (0.055, -0.965), (0.065, -0.94), (0.065, -0.92)], (0, 0, 0), "z", 12), group=B, far=1)
add(lathe("plastic", [(0, -0.80), (0.47, -0.80)], (0, 0, 0), "z", 16), group=B, first=1, far=2, occludes=False)
add(lathe("plastic", [(0.44, 0.70), (0, 0.70)], (0, 0, 0), "z", 16), group=B, first=1, far=2, occludes=False)
# The motor on its vanes, behind which the fan turns.
add(lathe("violet", [(0, -0.42), (0.13, -0.42), (0.15, -0.36), (0.15, 0.30), (0.09, 0.50), (0, 0.55)], (0, 0, 0), "z", 14), group=B, far=0)
for i in range(7):
    a = (i + 0.5) / 7 * 2 * np.pi
    q, p = np.array([np.cos(a), np.sin(a), 0]), np.array([-np.sin(a), np.cos(a), 0])
    add(sweep("galv", [q * 0.13 + [0, 0, -0.02], q * 0.44 + [0, 0, -0.02]], rrect(0.006, 0.20, 0.003, 1), up=(0, 0, 1)), group=B, far=0)
# Compressor in its box on top, a handle, the beacon.
add(rbox("ink", (0, 0.565, 0.10), (0.15, 0.085, 0.30), 0.035, 2), group=B, far=1)
add(rbox("violet", (0, 0.655, 0.10), (0.13, 0.014, 0.27), 0.010, 1), group=B, far=0)
for k in range(5):
    add(rbox("steel", (0.152, 0.565, -0.06 + k * 0.08), (0.006, 0.05, 0.014), 0.003, 1), mirror=True, group=B, far=0)
add(lathe("ink", [(0.05, 0.66), (0.05, 0.69)], (0, 0, -0.08), "y", 10), group=B, far=0)
add(lathe("beacon", [(0.045, 0.685), (0.045, 0.745), (0.032, 0.775), (0, 0.785)], (0, 0, -0.08), "y", 10), group=B, far=2, keep=2)
# A work lamp under the lip, and the trunnions it tilts on.
add(rbox("ink", (0, -0.525, 0.72), (0.085, 0.045, 0.055), 0.02, 2), group=B, far=0)
add(rbox("lamp", (0, -0.525, 0.778), (0.070, 0.034, 0.008), 0.006, 1), group=B, far=1)
for s in (-1, 1):
    add(lathe("steel", [(0.085, 0.485), (0.085, 0.56), (0.05, 0.575), (0, 0.575)], (0, 0, 0), (s, 0, 0), 12), group=B, far=0)
# Rime where the mist freezes on.
add(caps([(0.0, 0.62, 0.16, 0.10, 0.030)], 0.478, 0.022, 60, 0.03), group=B, far=1)

add(lathe("alu", [(0, -0.09), (0.05, -0.085), (0.09, -0.04), (0.10, 0.05), (0, 0.05)], (0, 0, 0), "z", 12), group="fan")
for i in range(9):
    a = i / 9 * 2 * np.pi
    q, p = np.array([np.cos(a), np.sin(a), 0]), np.array([-np.sin(a), np.cos(a), 0])
    v = [q * 0.09 + p * 0.03 - [0, 0, 0.045], q * 0.09 - p * 0.03 + [0, 0, 0.045], q * 0.43 - p * 0.085 + [0, 0, 0.030], q * 0.43 + p * 0.085 - [0, 0, 0.030]]
    n = np.cross(v[1] - v[0], v[3] - v[0]); n = n / np.linalg.norm(n) * 0.004
    V = [x + n for x in v] + [x - n for x in v]
    o = mesh(f"blade{i}", V, [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]])
    active(o)
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode="OBJECT")
    import hard
    add(slot(hard._finish(o, 40), "magenta" if i % 3 == 0 else "alu"), group="fan")

# -------------------------------------------------------------------- stand
T = "stand"
tilt = np.radians(15)
# Yoke: a fork from the slewing ring up to the trunnions.
fork = [(0, 3.72, 0), (0.44, 3.80, 0), (0.60, 4.02, 0), (0.60, MOUTH_H, 0)]
add(sweep("violet", bend(fork, 0.12, 3), rrect(0.028, 0.085, 0.012, 1), up=(0, 0, 1)), mirror=True, group=T, far=2, keep=1.6)
add(lathe("violet", [(0, 0.545), (0.12, 0.545), (0.13, 0.56), (0.13, 0.63), (0.11, 0.645), (0, 0.645)], (0, MOUTH_H, 0), "x", 14), mirror=True, group=T, far=1)
add(lathe("magenta", [(0.07, 0.645), (0.07, 0.665), (0, 0.67)], (0, MOUTH_H, 0), "x", 10), mirror=True, group=T, far=0)
add(lathe("galv", [(0.17, 3.52), (0.20, 3.55), (0.20, 3.62), (0.17, 3.64), (0.17, 3.70), (0.13, 3.76), (0, 3.77)], (0, 0, 0), "y", 18), group=T, far=1)
# The ram that lifts the barrel.
add(tube("ink", [(0, 3.60, -0.16), (0, 3.80, -0.29)], 0.032, 8), group=T, far=0)
add(tube("chrome", [(0, 3.78, -0.28), (0, 3.90, -0.36)], 0.017, 7), group=T, far=0)


def mast_paint(c):
    y = c.P[:, 1]
    c.col[:] = ink(c.col, np.maximum(1.10 - y, y - 3.1), np.array(SLOTS["galv"][0]))
    for q in (1.10, 3.1):
        c.col[:] = ink(c.col, np.abs(y - q) - 0.02, SILVER)


add(lathe("violet", [(0.105, 0.20), (0.100, 1.2), (0.085, 3.52), (0, 3.53)], (0, 0, 0), "y", 14), atlas=True, group=T, paint=mast_paint, far=2, dense=0.8, keep=2, wear=0.5)
# Its foot: a plate on a sledge of tube, half buried, held by struts.
add(rbox("galv", (0, 0.20, 0), (0.24, 0.018, 0.24), 0.006, 1), group=T, far=1)
for s in (-1, 1):
    add(tube("violet", [(s * 0.36, 0.16, -0.62), (s * 0.36, 0.02, -0.46), (s * 0.36, 0.02, 0.46), (s * 0.36, 0.16, 0.62)], 0.040, 8, 0.08), group=T, far=1)
    add(rbox("violet", (0, 0.10, s * 0.26), (0.36, 0.035, 0.045), 0.010, 1), group=T, far=1)
    for q in (-1, 1):
        add(tube("violet", [(s * 0.34, 0.10, q * 0.27), (s * 0.075, 0.98, q * 0.055)], 0.022, 6), group=T, far=1)
    for q in (-1, 1):
        add(lathe("steel", [(0.022, 0.215), (0.022, 0.245), (0, 0.247)], (s * 0.18, 0, q * 0.18), "y", 6), group=T, far=0)
add(lathe("pad", [(0.115, 1.12), (0.175, 1.15), (0.175, 2.45), (0.115, 2.48)], (0, 0, 0), "y", 12), group=T, far=2, keep=1.5)
for y in (1.45, 2.15):
    add(lathe("ink", [(0.176, y - 0.03), (0.184, y), (0.176, y + 0.03)], (0, 0, 0), "y", 12), group=T, far=0)


# The control box, hung on the mast: a door, a screen, its lamps.
def box_paint(c):
    P = c.P
    f = c.N[:, 0] < -0.6
    c.col[:] = ink(c.col, np.where(f, rrect2(P[:, 2], P[:, 1], 0, 0.56, 0.085, 0.09, 0.01), 1), (0.72, 0.74, 0.80))
    bolt = np.maximum(np.abs(P[:, 2] - (P[:, 1] - 0.56) * 0.35 * np.sign(P[:, 1] - 0.56)) - 0.014, np.abs(P[:, 1] - 0.56) - 0.06)
    c.col[:] = ink(c.col, np.where(f, bolt, 1), MAG)


add(rbox("ink", (-0.32, 0.75, 0), (0.12, 0.28, 0.18), 0.022, 2), atlas=True, group=T, paint=box_paint, far=2, dense=1.2, keep=1,
    detail=lambda P, N: np.where(N[:, 0] < -0.6, groove(rrect2(P[:, 2], P[:, 1], 0, 0.75, 0.155, 0.255, 0.015), 0.008, 0.008), 0))
add(rbox("screen", (-0.441, 0.90, -0.03), (0.004, 0.055, 0.085), 0.003, 1), group=T, far=1)
add(rbox("cyan", (-0.441, 0.90, 0.10), (0.005, 0.012, 0.012), 0.003, 1), group=T, far=0)
add(rbox("beacon", (-0.441, 0.86, 0.10), (0.005, 0.012, 0.012), 0.003, 1), group=T, far=0)
add(rbox("steel", (-0.17, 0.90, 0), (0.05, 0.03, 0.05), 0.006, 1), group=T, far=0)
add(rbox("steel", (-0.17, 0.60, 0), (0.05, 0.03, 0.05), 0.006, 1), group=T, far=0)
add(caps([(-0.32, 0.0, 0.10, 0.15, 0.045)], 1.025, 0.018, 60, 0.03), group=T, far=1)
# Hoses and the cable, up the mast and off into the snow.
add(tube("rubber", [(-0.32, 0.48, 0.05), (-0.34, 0.12, 0.20), (-0.45, 0.03, 0.60), (-0.70, -0.02, 1.0)], 0.022, 6, 0.10), group=T, far=0)
add(tube("gear", [(0.10, 0.28, -0.08), (0.30, 0.10, -0.50), (0.62, 0.03, -0.85), (0.90, -0.05, -1.0)], 0.040, 7, 0.12), group=T, far=0)
add(tube("rubber", [(0.02, 0.9, -0.115), (0.02, 3.35, -0.105), (0.18, 3.75, -0.22), (0.28, 3.93, -0.10)], 0.024, 6, 0.12), group=T, far=1)
log("parts", len(M.parts), sum(sum(len(f.vertices) - 2 for f in p["o"].data.polygons) * (2 if p["mirror"] else 1) for p in M.parts), "tris")

if MODE == "tris":
    M.weigh()
    sys.exit()
if MODE == "draft":
    def gather(g, at, rot=None):
        out = [moved(p["o"], at, rot) for p in M.parts if p["group"] == g and p["first"] == 0]
        return out + [moved(moved(p["o"], flip=True), at, rot) for p in M.parts if p["mirror"] and p["group"] == g and p["first"] == 0]
    # Rows are where x, y and z go: z tips up.
    R = np.array([[1, 0, 0], [0, np.cos(tilt), -np.sin(tilt)], [0, np.sin(tilt), np.cos(tilt)]])
    objs = gather("stand", (0, 0, 0)) + gather("barrel", (0, MOUTH_H, 0), R) + gather("fan", tuple(np.array([0, MOUTH_H, 0]) + R[2] * FAN), R)
    draft(objs, os.path.join(SCRATCH, "gun-draft.png"), (0, 2.6, 0), [(4.2, 0.6, 4.8), (-4.0, 1.6, -4.6)], (800, 760), 50, 12, 0.0)
    sys.exit()

M.paint(ao_samples=20)
M.save({
    "stand0": ("stand", 0, 1), "stand1": ("stand", 1, 0.4), "stand2": ("stand", 2, 0.18),
    "barrel0": ("barrel", 0, 1), "barrel1": ("barrel", 1, 0.45), "barrel2": ("barrel", 2, 0.22), "fan": ("fan", 0, 1),
}, {"fan": FAN, "mouth": MOUTH_H})
log("done")
