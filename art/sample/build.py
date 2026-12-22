"""The kit's own test: a helmet with goggles, through every step."""
import os, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "lib"))
from npart import *

t0 = time.time()
reset()


def helmet(P):
    d = ellipsoid(P, (0, 0, 0), (0.118, 0.13, 0.142))
    face = box(P, (0, -0.075, 0.13), (0.085, 0.085, 0.09), 0.04)
    d = scut(shell(d, 0.03), face, 0.012)
    d = np.maximum(d, -(P[:, 1] + 0.075) * 0.9)
    for x in (-0.05, 0, 0.05):
        d = scut(d, capsule(P, (x, 0.12, 0.05), (x, 0.13, -0.05), 0.009), 0.006)
    brim = np.abs(d) - 0.0015
    return np.minimum(d, np.maximum(brim, face - 0.012))


def goggles(P):
    r = np.hypot(P[:, 0], P[:, 2] + 0.02)
    lens = np.maximum(np.abs(r - 0.135) - 0.008, box(P, (0, -0.035, 0.1), (0.088, 0.045, 0.09), 0.03))
    nose = capsule(P, (0, -0.095, 0.1), (0, -0.065, 0.16), 0.022, 0.012)
    return scut(lens, nose, 0.01)


hi = sculpt("helmet", lambda P: np.minimum(helmet(P), goggles(P)), (-0.17, -0.17, -0.17), (0.17, 0.17, 0.17), 0.0022)
low = reduce(hi, 1400)
unwrap(low)
maps = bake(low, hi, 512, reach=0.006)
paint(low, (0.56, 0.018, 0.3), 0.5, maps=maps)
paint(hi, (0.56, 0.018, 0.3), 0.5)
hi.hide_render = True
preview(os.path.join(SCRATCH, "sample.png"), (0, 0, 0), [(0.35, 0.12, 0.6), (-0.6, 0.2, -0.3)], (480, 480))
save_maps(maps, "sample")
export("sample", {"all": arrays(low)}, {"note": "kit test"})
print(f"kit test: {time.time() - t0:.0f} s, dense mesh {len(hi.data.polygons)} quads")
