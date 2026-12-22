"""What the Drifthound's build needs beyond the kit."""
import numpy as np
import bpy
from npart import mesh


def sculpt(name, field, lo, hi, voxel, block=8):
    """
    npart.sculpt for something big and thin: looks at the field on a coarse
    grid first and fills in only the blocks the surface can pass through.
    """
    import openvdb
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    n = np.ceil((hi - lo) / voxel / block).astype(int)
    size = block * voxel
    I = np.stack(np.meshgrid(*[np.arange(k) for k in n], indexing="ij"), -1).reshape(-1, 3)
    near = []
    for s in range(0, len(I), 150_000):
        c = lo + (I[s:s + 150_000] + 0.5) * size
        near.append(np.abs(field(c)) < size * 1.15)
    I = I[np.concatenate(near)]
    band = voxel * 4
    g = openvdb.FloatGrid(band)
    a = np.stack(np.meshgrid(*[np.arange(block)] * 3, indexing="ij"), -1).reshape(-1, 3)
    per = 400_000 // len(a)
    for s in range(0, len(I), per):
        b = I[s:s + per]
        P = lo + (b[:, None, :] * block + a[None]) * voxel
        v = np.clip(field(P.reshape(-1, 3)), -band, band).astype(np.float32).reshape(len(b), block, block, block)
        for k, ijk in enumerate(b * block):
            g.copyFromArray(v[k], ijk=tuple(int(q) for q in ijk))
    # Blocks never visited are far from the surface; mark the inside ones.
    g.signedFloodFill()
    pts, quads = g.convertToQuads(0.0)
    return mesh(name, pts * voxel + lo, quads[:, ::-1])


def verts(o):
    """Points of a mesh in the game's frame."""
    v = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get("co", v)
    return v.reshape(-1, 3)[:, [0, 2, 1]].astype(float)


def biggest(o):
    """Only the largest connected piece: drops bubbles inside a sculpt."""
    import bmesh
    b = bmesh.new()
    b.from_mesh(o.data)
    b.verts.ensure_lookup_table()
    left, best = set(range(len(b.verts))), []
    seen = np.zeros(len(b.verts), bool)
    for i in range(len(b.verts)):
        if seen[i]:
            continue
        stack, got = [b.verts[i]], []
        seen[i] = True
        while stack:
            v = stack.pop()
            got.append(v)
            for e in v.link_edges:
                w = e.other_vert(v)
                if not seen[w.index]:
                    seen[w.index] = True
                    stack.append(w)
        if len(got) > len(best):
            best = got
    keep = set(v.index for v in best)
    bmesh.ops.delete(b, geom=[v for v in b.verts if v.index not in keep], context="VERTS")
    b.to_mesh(o.data)
    b.free()
    o.data.shade_smooth()
    return o
