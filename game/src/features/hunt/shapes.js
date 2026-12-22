/**
 * Geometry for the Drifthound and for what it leaves: lofted bodies, fur laid
 * over them in tapered tufts, and torn ends with meat and bone in them. Build
 * time only; the arrays are the ones `world/lifts.js` uses (`geo`, `tube`).
 *
 * Vertex color a is the surface mask of `flesh.fragment.wgsl`.
 */

import { geo, tube } from "../../world/lifts.js";

export { geo, tube };

export const ICE = 1, EYE = 2, MEAT = 3, BONE = 4;
export const RAW = [0.3, 0.01, 0.012];
export const IVORY = [0.72, 0.64, 0.48];

/** A deterministic random stream. */
export function rng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

/** Area-weighted smooth normals for the triangles from `i0` on. */
export function smooth(g, i0 = 0) {
    const { pos, nrm, idx } = g;
    const seen = new Set();
    for (let i = i0; i < idx.length; i++) seen.add(idx[i]);
    for (const v of seen) nrm[v * 3] = nrm[v * 3 + 1] = nrm[v * 3 + 2] = 0;
    for (let i = i0; i < idx.length; i += 3) {
        const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
        const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (const k of [a, b, c]) { nrm[k] += nx; nrm[k + 1] += ny; nrm[k + 2] += nz; }
    }
    for (const v of seen) {
        const l = Math.hypot(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]) || 1;
        nrm[v * 3] /= l; nrm[v * 3 + 1] /= l; nrm[v * 3 + 2] /= l;
    }
}

/**
 * A closed body through a list of rings `[x, y, z, rx, ry]`, mostly along z,
 * with normals pointing out. `col(t, nx, ny)` gives the color where the ring
 * faces (nx, ny) at t of the way along; a five-entry color sets the mask too.
 */
export function loft(g, rings, seg, col, mask = 0) {
    const i0 = g.idx.length, base = g.pos.length / 3, n = rings.length;
    const paint = typeof col === "function" ? col : () => col;
    for (let r = 0; r < n; r++) {
        const R = rings[r], A = rings[Math.max(0, r - 1)], B = rings[Math.min(n - 1, r + 1)];
        let dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2];
        const l = Math.hypot(dx, dy, dz) || 1;
        dx /= l; dy /= l; dz /= l;
        // Section axes: u near +x, v near +y (or +z for an upright limb).
        let ux = 1 - dx * dx, uy = -dx * dy, uz = -dx * dz;
        const ul = Math.hypot(ux, uy, uz) || 1;
        ux /= ul; uy /= ul; uz /= ul;
        const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
        for (let s = 0; s < seg; s++) {
            const a = (s / seg) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
            const px = ux * cs * R[3] + vx * sn * R[4], py = uy * cs * R[3] + vy * sn * R[4], pz = uz * cs * R[3] + vz * sn * R[4];
            g.pos.push(R[0] + px, R[1] + py, R[2] + pz);
            g.nrm.push(0, 0, 0);
            const c = paint(r / (n - 1), cs, sn);
            g.col.push(c[0], c[1], c[2], c.length > 3 ? c[3] : mask);
        }
    }
    for (let r = 0; r < n - 1; r++) {
        for (let s = 0; s < seg; s++) {
            const s2 = (s + 1) % seg;
            const a = base + r * seg + s, b = base + r * seg + s2, c = a + seg, d = b + seg;
            g.idx.push(a, b, d, a, d, c);
        }
    }
    for (const [r, e] of [[0, 1], [n - 1, 0]]) {
        const R = rings[r], c = paint(r / (n - 1), 0, 0);
        const m = g.pos.length / 3;
        g.pos.push(R[0], R[1], R[2]);
        g.nrm.push(0, 0, 0);
        g.col.push(c[0], c[1], c[2], c.length > 3 ? c[3] : mask);
        for (let s = 0; s < seg; s++) {
            const a = base + r * seg + s, b = base + r * seg + ((s + 1) % seg);
            if (e) g.idx.push(m, b, a); else g.idx.push(m, a, b);
        }
    }
    smooth(g, i0);
    // The shader turns normals to the viewer, but fur is laid along them.
    let out = 0;
    for (let r = 0; r < n; r++) {
        for (let s = 0; s < seg; s++) {
            const v = (base + r * seg + s) * 3;
            out += g.nrm[v] * (g.pos[v] - rings[r][0]) + g.nrm[v + 1] * (g.pos[v + 1] - rings[r][1]) + g.nrm[v + 2] * (g.pos[v + 2] - rings[r][2]);
        }
    }
    if (out < 0) for (let v = base * 3; v < g.nrm.length; v++) g.nrm[v] = -g.nrm[v];
    return i0;
}

/** An ellipsoid. */
export function blob(g, cx, cy, cz, rx, ry, rz, c, a = 0, seg = 8) {
    const rings = [], n = Math.max(4, seg >> 1);
    for (let i = 0; i <= n; i++) {
        const v = (i / n) * Math.PI, s = Math.max(0.02, Math.sin(v));
        rings.push([cx, cy, cz - Math.cos(v) * rz, rx * s, ry * s]);
    }
    loft(g, rings, seg, c, a);
}

/** A spike: a tooth, a claw, a shard. */
export function spike(g, ax, ay, az, bx, by, bz, r, c, a = 0, sides = 5) {
    tube(g, ax, ay, az, bx, by, bz, r, 0.002, sides, c, a, false);
}

/**
 * Fur: `n` tapered tufts rooted on the triangles from `i0` to `i1`, each a flat
 * blade in two joints that leaves the skin at a slant and droops. Dark at the
 * root and lighter at the tip, which is what gives a coat its depth.
 * @param {(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: () => number) => any} lay
 *   per tuft: null for bare skin, or { len, w, dx, dy, dz, root, tip, a }
 */
export function coat(g, i0, i1, n, r, lay) {
    const { pos, nrm, idx } = g;
    const cum = [];
    let area = 0;
    for (let i = i0; i < i1; i += 3) {
        const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
        const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        cum.push(area);
    }
    for (let k = 0; k < n; k++) {
        const t = r() * area;
        let lo = 0, hi = cum.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < t) lo = m + 1; else hi = m; }
        const i = i0 + lo * 3;
        let u = r(), v = r();
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const w0 = 1 - u - v, A = idx[i] * 3, B = idx[i + 1] * 3, C = idx[i + 2] * 3;
        const at = (arr, o) => arr[A + o] * w0 + arr[B + o] * u + arr[C + o] * v;
        const x = at(pos, 0), y = at(pos, 1), z = at(pos, 2);
        const nx = at(nrm, 0), ny = at(nrm, 1), nz = at(nrm, 2);
        const f = lay(x, y, z, nx, ny, nz, r);
        if (!f) continue;
        let dx = nx * (f.lift ?? 0.45) + f.dx, dy = ny * (f.lift ?? 0.45) + f.dy, dz = nz * (f.lift ?? 0.45) + f.dz;
        let l = Math.hypot(dx, dy, dz) || 1;
        dx /= l; dy /= l; dz /= l;
        // Across the blade: along the skin.
        let sx = ny * dz - nz * dy, sy = nz * dx - nx * dz, sz = nx * dy - ny * dx;
        l = Math.hypot(sx, sy, sz) || 1;
        sx = (sx / l) * f.w; sy = (sy / l) * f.w; sz = (sz / l) * f.w;
        const h = f.len * 0.55;
        const mx = x - nx * 0.02 + dx * h, my = y - ny * 0.02 + dy * h, mz = z - nz * 0.02 + dz * h;
        const tx = mx + (dx + f.dx * 0.5) * h, ty = my + (dy + f.dy * 0.5 - 0.25) * h, tz = mz + (dz + f.dz * 0.5) * h;
        const b0 = pos.length / 3;
        pos.push(x - nx * 0.02 - sx, y - ny * 0.02 - sy, z - nz * 0.02 - sz, x - nx * 0.02 + sx, y - ny * 0.02 + sy, z - nz * 0.02 + sz,
            mx - sx * 0.7, my - sy * 0.7, mz - sz * 0.7, mx + sx * 0.7, my + sy * 0.7, mz + sz * 0.7, tx, ty, tz);
        for (let q = 0; q < 5; q++) {
            nrm.push(nx, ny, nz);
            const e = q < 2 ? 0 : q < 4 ? 0.6 : 1;
            for (let c = 0; c < 3; c++) g.col.push(f.root[c] + (f.tip[c] - f.root[c]) * e);
            g.col.push(f.a ?? 0);
        }
        idx.push(b0, b0 + 1, b0 + 3, b0, b0 + 3, b0 + 2, b0 + 2, b0 + 3, b0 + 4);
    }
}

/**
 * A torn end: a lump of raw meat facing `d`, strips hanging off its rim, a
 * broken bone standing out of it, and torn cloth around it.
 */
export function stump(g, r, x, y, z, d, R, { bone = 0.02, reach = 0.08, bones = 1, cloth = null, strips = 9 } = {}) {
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    const dx = d[0] / l, dy = d[1] / l, dz = d[2] / l;
    // Two axes across it.
    let ux = Math.abs(dy) < 0.9 ? -dz : 1, uy = 0, uz = Math.abs(dy) < 0.9 ? dx : 0;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uz /= ul;
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    const P = (a, b, c) => [x + ux * a + vx * b + dx * c, y + uy * a + vy * b + dy * c, z + uz * a + vz * b + dz * c];
    // The face of the wound: a lumpy dome.
    const i0 = g.idx.length, b0 = g.pos.length / 3, S = 12;
    for (let k = 0; k <= 3; k++) {
        for (let s = 0; s < S; s++) {
            const a = (s / S) * Math.PI * 2, q = [1, 0.95, 0.62, 0.25][k] * R * (0.86 + 0.28 * r());
            const h = [-0.45, 0.02, 0.18, 0.12][k] * R + (r() - 0.5) * R * 0.22;
            const p = P(Math.cos(a) * q, Math.sin(a) * q, h);
            g.pos.push(...p); g.nrm.push(0, 0, 0);
            g.col.push(...RAW, MEAT);
        }
    }
    for (let k = 0; k < 3; k++) for (let s = 0; s < S; s++) {
        const a = b0 + k * S + s, b = b0 + k * S + ((s + 1) % S);
        g.idx.push(a, b, b + S, a, b + S, a + S);
    }
    for (let s = 1; s < S - 1; s++) g.idx.push(b0 + 3 * S, b0 + 3 * S + s, b0 + 3 * S + s + 1);
    smooth(g, i0);
    for (let k = 0; k < strips; k++) {
        const a = r() * Math.PI * 2, q = R * (0.5 + 0.45 * r());
        const A = P(Math.cos(a) * q, Math.sin(a) * q, 0);
        const B = P(Math.cos(a) * q * (1.0 + 0.5 * r()), Math.sin(a) * q * (1.0 + 0.5 * r()), R * (0.5 + 1.1 * r()));
        spike(g, ...A, ...B, R * (0.1 + 0.13 * r()), RAW, MEAT, 5);
    }
    for (let k = 0; k < bones; k++) {
        const o = bones > 1 ? (k / (bones - 1) - 0.5) * R * 0.7 : 0;
        const A = P(o, 0, -R * 0.4), B = P(o * 1.15, R * 0.05, reach);
        tube(g, ...A, ...B, bone, bone * 0.88, 7, IVORY, BONE, true);
        // Splintered: three shards past the break.
        for (let j = 0; j < 3; j++) {
            const a = (j / 3) * Math.PI * 2 + r();
            const E = [B[0] + (ux * Math.cos(a) + vx * Math.sin(a)) * bone * 0.5, B[1] + (uy * Math.cos(a) + vy * Math.sin(a)) * bone * 0.5, B[2] + (uz * Math.cos(a) + vz * Math.sin(a)) * bone * 0.5];
            const s = bone * (0.8 + 1.8 * r());
            spike(g, ...E, E[0] + dx * s, E[1] + dy * s, E[2] + dz * s, bone * 0.5, IVORY, BONE, 4);
        }
    }
    if (!cloth) return;
    for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2 + r() * 0.5, q = R * 1.22;
        const A = P(Math.cos(a) * q, Math.sin(a) * q, -R * 0.35);
        const B = P(Math.cos(a) * q * (1.05 + 0.35 * r()), Math.sin(a) * q * (1.05 + 0.35 * r()), R * (0.15 + 0.7 * r()));
        spike(g, ...A, ...B, R * (0.2 + 0.16 * r()), cloth, 0.9, 4);
    }
}
