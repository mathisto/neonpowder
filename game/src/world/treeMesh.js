/**
 * The conifer, built in code: one unit tree per level of detail.
 *
 * A snow-laden spruce reads as a stack of drooping skirts, not a cone. Each
 * tier is a whorl of branches: from the trunk they reach out level, then sag
 * toward the tips, and the outer edge is a star of branch tips with shorter,
 * lower valleys between them. A lumpy pad of snow rides on top of every tier
 * (on the near levels of detail), so the silhouette carries the snow load
 * instead of a painted-on white.
 *
 * Units: the tree is one unit tall, y from just under the ground to the tip
 * at 1, x and z in the same units. The vertex shader scales each instance to
 * its height and width, turns it, leans it and puts its foot on the snow.
 *
 * Vertex `aux` = (part, occlusion, radial s, tier). Parts: 0 trunk,
 * 1 needles, 2 snow pad, 3 ribbon band (a marker on tree-run gates).
 */

/** Crown shape, shared with the CPU so brushing the branches matches the mesh. */
export const CROWN_BASE = 0.13;
export const CROWN_TOP = 0.93;
export const CROWN_R = 0.215;
export const TRUNK_R = 0.019;

/** Crown radius (units of height) at relative height t, before width scaling. */
export function crownRadius(t) {
    if (t < CROWN_BASE - 0.06 || t > 1) return 0;
    return CROWN_R * Math.pow(Math.max(0, 1 - Math.max(t, CROWN_BASE)), 0.9) + 0.02;
}

/** Near: about 2,000 triangles. Middle: about 450. Far: about 70. */
const LODS = [
    { tiers: 8, spokes: 10, rings: [0, 0.28, 0.58, 0.84, 1], pad: [0, 0.45, 0.8], trunk: 8, ribbon: true },
    { tiers: 6, spokes: 6, rings: [0, 0.55, 1], pad: [0, 0.6], trunk: 5, ribbon: true },
    { tiers: 4, spokes: 4, rings: [0, 1], pad: null, trunk: 0, ribbon: false },
];

/** Deterministic noise for the mesh itself; every tree shares it. */
function rnd(a, b) {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
}

/**
 * Build one level of detail.
 * @param {number} lod 0 near, 1 middle, 2 far
 * @returns {{ positions: number[], normals: number[], aux: number[], indices: number[], triangles: number }}
 */
export function buildTree(lod) {
    const spec = LODS[lod];
    const g = { pos: [], nrm: [], aux: [], idx: [] };

    if (spec.trunk) trunk(g, spec.trunk);

    for (let j = 0; j < spec.tiers; j++) {
        const { f, y, R, drop, twist } = tierShape(lod, j);
        const ao = 0.55 + 0.45 * f;
        skirt(g, spec, j, y, R, drop, twist, ao, false);
        if (spec.pad) skirt(g, spec, j, y, R, drop, twist, ao, true);
    }

    // The leader: a thin spire above the top tier.
    spire(g, lod === 2 ? 4 : 6);

    if (spec.ribbon) ribbon(g, spec.trunk);

    return {
        positions: g.pos, normals: g.nrm, aux: g.aux, indices: g.idx,
        triangles: g.idx.length / 3,
    };
}

/** Height, radius, sag and turn of tier j of a level of detail. */
function tierShape(lod, j) {
    const spec = LODS[lod];
    const f = j / (spec.tiers - 1);
    // Tiers crowd together toward the top, as whorls do on a real spruce.
    const y = CROWN_BASE + (CROWN_TOP - CROWN_BASE) * (1 - Math.pow(1 - f, 1.25));
    const R = crownRadius(y) * (lod === 2 ? 1.04 : 1);
    // Height of the skirt from where it leaves the trunk to its tips.
    const drop = 0.62 * R + 0.04;
    const twist = rnd(j, lod + 3) * Math.PI * 2;
    return { f, y, R, drop, twist };
}

/** Relative length of column k of a tier's star edge. */
function spokeLength(tier, k) {
    return k % 2 === 0 ? 0.86 + 0.28 * rnd(tier * 31 + k, 7) : 0.62 + 0.1 * rnd(tier * 17 + k, 9);
}

/**
 * One tier: a star-edged skirt of 2 x spokes columns (tip, valley, tip, ...)
 * and the given rings out from the trunk. With `pad`, the snow lying on it:
 * a little higher, shorter, and lumpier at its edge.
 */
function skirt(g, spec, tier, y, R, drop, twist, ao, pad) {
    const cols = spec.spokes * 2;
    const rings = pad ? spec.pad : spec.rings;
    const base = g.pos.length / 3;
    const reach = pad ? 0.7 : 1;
    // Snow sits on the branches: lift it clear of the needles it covers.
    const lift = pad ? 0.010 + 0.06 * R : 0;
    for (let i = 0; i <= cols; i++) {
        const k = i % cols;
        const a = twist + (k / cols) * Math.PI * 2;
        const tip = k % 2 === 0;
        const spokeLen = spokeLength(tier, k);
        const padLump = pad ? 0.85 + 0.3 * rnd(tier * 13 + k, 5) : 1;
        const ca = Math.cos(a), sa = Math.sin(a);
        for (let r = 0; r < rings.length; r++) {
            const s = rings[r] * reach;
            // Near the trunk every column is the same length; the star opens out.
            const len = 1 + (spokeLen * padLump - 1) * Math.min(1, s * 1.6);
            const rad = R * s * len + (s === 0 ? 0.004 : 0);
            // Out level, a little rise, then the sag that loads the tips.
            const sag = drop * Math.pow(s, 2.1) * (tip ? 1 : 1.18);
            const yy = y + 0.05 * R * s * (1 - s) - sag + lift * (1 - 0.6 * s);
            g.pos.push(ca * rad, yy, sa * rad);
            // Provisional normal; replaced below from the surface.
            g.nrm.push(0, 1, 0);
            const occ = pad ? 0.8 + 0.2 * s : ao * (0.38 + 0.62 * Math.pow(s, 0.7));
            g.aux.push(pad ? 2 : 1, occ, s, tier);
        }
    }
    const nr = rings.length;
    for (let i = 0; i < cols; i++) {
        for (let r = 0; r < nr - 1; r++) {
            const a = base + i * nr + r, b = base + (i + 1) * nr + r;
            // Wound so the face normal points up and out.
            g.idx.push(a, a + 1, b + 1, a, b + 1, b);
        }
    }
    smoothNormals(g, base, (cols + 1) * nr, (cols + 1), nr, pad ? 0.25 : 0.55);
}

/**
 * Area-weighted vertex normals over a (cols+1) x rings patch, bent outward by
 * `bend` so foliage shades as a rounded mass rather than a faceted lampshade.
 */
function smoothNormals(g, base, count, cols1, nr, bend) {
    const acc = new Float32Array(count * 3);
    const P = g.pos;
    const at = (v) => (base + v) * 3;
    for (let i = 0; i < cols1 - 1; i++) {
        for (let r = 0; r < nr - 1; r++) {
            const quad = [i * nr + r, i * nr + r + 1, (i + 1) * nr + r + 1, (i + 1) * nr + r];
            const p0 = at(quad[0]), p1 = at(quad[1]), p2 = at(quad[2]), p3 = at(quad[3]);
            // Normal of the quad from its diagonals.
            const ux = P[p2] - P[p0], uy = P[p2 + 1] - P[p0 + 1], uz = P[p2 + 2] - P[p0 + 2];
            const vx = P[p3] - P[p1], vy = P[p3 + 1] - P[p1 + 1], vz = P[p3 + 2] - P[p1 + 2];
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
            for (const q of quad) {
                acc[q * 3] += nx; acc[q * 3 + 1] += ny; acc[q * 3 + 2] += nz;
            }
        }
    }
    // The seam column (last) duplicates the first: share their sums.
    for (let r = 0; r < nr; r++) {
        const a = r, b = (cols1 - 1) * nr + r;
        for (let c = 0; c < 3; c++) {
            const s = acc[a * 3 + c] + acc[b * 3 + c];
            acc[a * 3 + c] = s; acc[b * 3 + c] = s;
        }
    }
    for (let v = 0; v < count; v++) {
        const o = at(v);
        const px = P[o], pz = P[o + 2];
        const pl = Math.hypot(px, pz) || 1;
        let nx = acc[v * 3], ny = acc[v * 3 + 1], nz = acc[v * 3 + 2];
        const l = Math.hypot(nx, ny, nz) || 1;
        nx = nx / l + bend * px / pl;
        ny = ny / l + bend * 0.15;
        nz = nz / l + bend * pz / pl;
        const m = Math.hypot(nx, ny, nz) || 1;
        g.nrm[o] = nx / m; g.nrm[o + 1] = ny / m; g.nrm[o + 2] = nz / m;
    }
}

/** A tapered trunk from under the snow to the top tier. */
function trunk(g, sides) {
    const ys = [-0.07, 0.25, 0.6, 0.92];
    const base = g.pos.length / 3;
    for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        for (const y of ys) {
            const r = TRUNK_R * (1 - 0.92 * Math.max(0, y)) + 0.002;
            g.pos.push(ca * r, y, sa * r);
            g.nrm.push(ca, 0.08, sa);
            g.aux.push(0, 0.45 + 0.4 * Math.min(1, Math.max(0, y) * 4), 0, -1);
        }
    }
    const n = ys.length;
    for (let i = 0; i < sides; i++) {
        for (let r = 0; r < n - 1; r++) {
            const a = base + i * n + r, b = base + (i + 1) * n + r;
            g.idx.push(a, b, b + 1, a, b + 1, a + 1);
        }
    }
}

/** The leader shoot: a slim cone over the top tier. */
function spire(g, sides) {
    const base = g.pos.length / 3;
    const y0 = CROWN_TOP - 0.04, y1 = 1.0, r0 = 0.03;
    for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        g.pos.push(ca * r0, y0, sa * r0);
        g.nrm.push(ca * 0.9, 0.45, sa * 0.9);
        g.aux.push(1, 0.9, 0.6, 99);
        g.pos.push(0, y1, 0);
        g.nrm.push(ca * 0.6, 0.8, sa * 0.6);
        g.aux.push(1, 1, 0.2, 99);
    }
    for (let i = 0; i < sides; i++) {
        const a = base + i * 2, b = base + (i + 1) * 2;
        g.idx.push(a, a + 1, b + 1, a, b + 1, b);
    }
}

/**
 * A band of tape round the trunk at chest height, just proud of the bark. The
 * shader shows it only on trees that carry a ribbon color (tree-run gates);
 * everywhere else it collapses inside the trunk.
 */
function ribbon(g, sides) {
    const base = g.pos.length / 3;
    const ys = [0.11, 0.135];
    for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        for (const y of ys) {
            const r = TRUNK_R * (1 - 0.92 * y) * 1.12 + 0.003;
            g.pos.push(ca * r, y, sa * r);
            g.nrm.push(ca, 0, sa);
            g.aux.push(3, 1, 0, -1);
        }
    }
    for (let i = 0; i < sides; i++) {
        const a = base + i * 2, b = base + (i + 1) * 2;
        g.idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
}

// ------------------------------------------------------------ decorations
/**
 * Decorations are drawn in metres for a tree this tall, and scaled with
 * the tree, so a small pine gets small bulbs.
 */
export const DECOR_REF_H = 9;

/**
 * The point on tier j's needle skirt at column `col` (fractional, between
 * the mesh's own columns) and ring `s`, exactly where the mesh has it.
 */
function skirtPoint(lod, j, col, s) {
    const spec = LODS[lod];
    const { y, R, drop, twist } = tierShape(lod, j);
    const cols = spec.spokes * 2;
    const rings = spec.rings;
    let r = 0;
    while (r < rings.length - 2 && rings[r + 1] < s) r++;
    const ts = Math.min(1, Math.max(0, (s - rings[r]) / (rings[r + 1] - rings[r])));
    const vert = (ci, sr) => {
        const k = ((ci % cols) + cols) % cols;
        const a = twist + (k / cols) * Math.PI * 2;
        const len = 1 + (spokeLength(j, k) - 1) * Math.min(1, sr * 1.6);
        const rad = R * sr * len + (sr === 0 ? 0.004 : 0);
        const sag = drop * Math.pow(sr, 2.1) * (k % 2 === 0 ? 1 : 1.18);
        return [Math.cos(a) * rad, y + 0.05 * R * sr * (1 - sr) - sag, Math.sin(a) * rad];
    };
    const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    const c0 = Math.floor(col);
    const a = mix(vert(c0, rings[r]), vert(c0, rings[r + 1]), ts);
    const b = mix(vert(c0 + 1, rings[r]), vert(c0 + 1, rings[r + 1]), ts);
    return mix(a, b, col - c0);
}

function norm3(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * A solid of revolution round axis `d` from `base`: `profile` is a list of
 * [distance along the axis, radius] pairs, in metres.
 */
function lathe(g, anchor, aux, base, d, profile, sides) {
    const up = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm3([d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]);
    const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const first = g.pos.length / 3;
    const n = profile.length;
    for (let i = 0; i < n; i++) {
        const [t, r] = profile[i];
        // The outline's normal in the (axis, radius) plane, from its neighbors.
        const p0 = profile[Math.max(0, i - 1)], p1 = profile[Math.min(n - 1, i + 1)];
        const dt = p1[0] - p0[0], dr = p1[1] - p0[1];
        const nl = Math.hypot(dt, dr) || 1;
        const na = -dr / nl, nr = dt / nl;
        for (let k = 0; k <= sides; k++) {
            const a = (k / sides) * Math.PI * 2;
            const ca = Math.cos(a), sa = Math.sin(a);
            const rx = u[0] * ca + v[0] * sa, ry = u[1] * ca + v[1] * sa, rz = u[2] * ca + v[2] * sa;
            g.pos.push(base[0] + d[0] * t + rx * r, base[1] + d[1] * t + ry * r, base[2] + d[2] * t + rz * r);
            const nn = norm3([d[0] * na + rx * nr, d[1] * na + ry * nr, d[2] * na + rz * nr]);
            g.nrm.push(nn[0], nn[1], nn[2]);
            g.anc.push(...anchor);
            g.aux.push(...aux);
        }
    }
    for (let i = 0; i < n - 1; i++) {
        for (let k = 0; k < sides; k++) {
            const a = first + i * (sides + 1) + k, b = a + sides + 1;
            g.idx.push(a, b, b + 1, a, b + 1, a + 1);
        }
    }
}

/** The tree-top star, in a plane facing +z; the shader turns it to the camera. */
function star(g, size) {
    const rim = [];
    for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i / 10) * Math.PI * 2;
        const r = (i % 2 === 0 ? 0.36 : 0.15) * size;
        rim.push([Math.cos(a) * r, 0.24 * size + Math.sin(a) * r, 0]);
    }
    const anchor = [0, 1, 0, 99];
    const aux = [6, 0, 0, 0];
    for (const side of [1, -1]) {
        const apex = [0, 0.24 * size, 0.08 * size * side];
        for (let i = 0; i < 10; i++) {
            const p = rim[i], q = rim[(i + 1) % 10];
            const e1 = [p[0] - apex[0], p[1] - apex[1], p[2] - apex[2]];
            const e2 = [q[0] - apex[0], q[1] - apex[1], q[2] - apex[2]];
            let n = norm3([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
            if (n[2] * side < 0) n = [-n[0], -n[1], -n[2]];
            const at = g.pos.length / 3;
            for (const w of [apex, p, q]) {
                g.pos.push(w[0], w[1], w[2]);
                g.nrm.push(n[0], n[1], n[2]);
                g.anc.push(...anchor);
                g.aux.push(...aux);
            }
            g.idx.push(at, at + 1, at + 2);
        }
    }
}

/** Strand order of the bulb colors: red, green, amber, blue, warm white. */
const STRAND = [1, 2, 4, 3, 0];

/**
 * Christmas decorations for one level of detail of the tree: string-light
 * bulbs studded round the edge of every tier, glass baubles hanging under the
 * branch tips, and a star on the leader. trees.js draws them as their own
 * thin-instanced mesh, for decorated trees only.
 *
 * Vertex `anchor` = (point on the unit tree, tier): the shader places it as
 * the tree's own vertices are placed, so the decorations ride the same
 * per-tree tier jitter, lean and sway. `position` and `normal` are an offset
 * in metres for a DECOR_REF_H tree, turned by the tree's yaw and scaled to its
 * height. `aux` = (part, color, ring s, phase): parts 4 bulb, 5 bauble, 6
 * star; bulb colors 0 warm white, 1 red, 2 green, 3 blue, 4 amber; bauble
 * colors 0 red, 1 gold, 2 silver.
 * @param {number} lod 0 near or 1 middle
 */
export function buildDecor(lod) {
    const spec = LODS[lod];
    const near = lod === 0;
    const g = { pos: [], nrm: [], anc: [], aux: [], idx: [] };
    const cols = spec.spokes * 2;
    // Bulbs: one strand wound down the tree, studded into every tier's edge.
    const big = near ? 1.35 : 2.2;
    let n = 0;
    for (let j = spec.tiers - 1; j >= 0; j--) {
        const { R } = tierShape(lod, j);
        const count = Math.round(near ? 5 + 95 * R : 3 + 40 * R);
        for (let i = 0; i < count; i++) {
            const col = ((i + 0.5 + 0.6 * (rnd(j * 53 + i, 11) - 0.5)) / count) * cols;
            const s = 0.8 + 0.17 * rnd(j * 41 + i, 12);
            const P = skirtPoint(lod, j, col, s);
            const o = norm3([P[0], 0, P[2]]);
            const d = norm3([o[0] * 0.8, 0.6, o[2] * 0.8]);
            const base = [o[0] * 0.01, 0, o[2] * 0.01];
            const prof = [[0, 0.016 * big], [0.04 * big, 0.03 * big], [0.085 * big, 0]];
            lathe(g, [P[0], P[1], P[2], j], [4, STRAND[n % 5], s, rnd(n, 13)], base, d, prof, 5);
            n++;
        }
    }
    // Baubles: glass balls, mostly red, hanging under the lower tiers' tips.
    const ball = near ? 0.075 : 0.105;
    let b = 0;
    for (let j = 0; j < spec.tiers; j++) {
        const { R } = tierShape(lod, j);
        if (R < 0.06) continue;
        const count = near ? (R > 0.15 ? 3 : 2) : (R > 0.1 ? 2 : 1);
        for (let i = 0; i < count; i++) {
            const tip = (Math.floor(((i + rnd(j * 7 + i, 14)) / count) * spec.spokes) % spec.spokes) * 2;
            const s = 0.82 + 0.08 * rnd(j * 5 + i, 15);
            const P = skirtPoint(lod, j, tip, s);
            const c = rnd(b, 16);
            const color = c < 0.65 ? 0 : c < 0.83 ? 1 : 2;
            const prof = [];
            for (let k = 0; k <= 6; k++) {
                const th = (k / 6) * Math.PI;
                prof.push([0.02 + ball * (1 - Math.cos(th)), ball * Math.sin(th)]);
            }
            lathe(g, [P[0], P[1], P[2], j], [5, color, s, rnd(b, 17)], [0, 0, 0], [0, -1, 0], prof, near ? 8 : 6);
            b++;
        }
    }
    star(g, near ? 1 : 1.25);
    return {
        positions: g.pos, normals: g.nrm, anchor: g.anc, aux: g.aux, indices: g.idx,
        triangles: g.idx.length / 3, bulbs: n, baubles: b,
    };
}
