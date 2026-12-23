/**
 * The Drifthound's coat: flat locks of hair laid over its skin at load time.
 *
 * Each vertex of the model says which way hair lies there, how long it is, how
 * far it stands off, how dark and how matted (art/beast/paint.py). This lays
 * `count` strips over the skin by those, long ones overlapping on the mane and
 * the forelegs and short ones on the ribs, shins and brow, each textured with
 * one of the locks drawn in beast-fur.webp (art/beast/fur.py). The strips take
 * the skin's own normals, so the coat is lit as one mass and not as shards.
 */

import { rng } from "./shapes.js";

/** `surf` z for a lock of hair; the other codes are in beast.fragment.wgsl. */
export const HAIR = 0.25;
/** Bones in one number: `a + 64 b + 4096 c`. */
export const packBones = (a, b, c) => a + 64 * b + 4096 * c;

const PALE = [0.40, 0.365, 0.325], MID = [0.135, 0.120, 0.122], DARK = [0.062, 0.058, 0.070];
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** The first tile and how many, by kind of lock. */
const LONG = [0, 5], WISP = [5, 3], MAT = [8, 3], ICED = [11, 2], SHORT = [13, 3];

/**
 * @param {Record<string, any>} p one level of the model
 * @param {number} count locks to lay
 * @param {{ wide?: number, seg?: number, seed?: number }} [o] `wide` widens every lock (fewer cover as much), `seg` is the most joints in one
 * @returns {{ position: number[], normal: number[], uv: number[], color: number[], surf: number[], tangent: number[], skin: number[], index: number[] }}
 */
export function layCoat(p, count, { wide = 1, seg = 4, seed = 7 } = {}) {
    const out = { position: [], normal: [], uv: [], color: [], surf: [], tangent: [], skin: [], index: [] };
    const { position: P, normal: N, flow: F, coat: C, color: K, skin: S, index: I } = p, r = rng(seed);
    const len = (i) => C[i * 3] / 510;
    const cum = new Float64Array(I.length / 3);
    let sum = 0;
    for (let t = 0; t < cum.length; t++) {
        const [a, b, c] = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
        const l = (len(a) + len(b) + len(c)) / 3;
        if (l > 0.012) {
            const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
            const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
            const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
            // As many as it takes to cover the place: short hair takes more.
            sum += area / (l + 0.012) ** 1.35;
        }
        cum[t] = sum;
    }
    const w = [0, 0, 0], v = [0, 0, 0], bones = new Map();
    const at = (A, n, o) => A[v[0] * n + o] * w[0] + A[v[1] * n + o] * w[1] + A[v[2] * n + o] * w[2];
    for (let k = 0; k < count; k++) {
        const t = ((k + r()) / count) * sum;
        let lo = 0, hi = cum.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < t) lo = m + 1; else hi = m; }
        let a = r(), b = r();
        if (a + b > 1) { a = 1 - a; b = 1 - b; }
        w[0] = 1 - a - b; w[1] = a; w[2] = b;
        for (let i = 0; i < 3; i++) v[i] = I[lo * 3 + i];
        let L = at(C, 3, 0) / 510;
        if (L < 0.014) continue;
        const x = at(P, 3, 0), y = at(P, 3, 1), z = at(P, 3, 2);
        let nx = at(N, 3, 0), ny = at(N, 3, 1), nz = at(N, 3, 2);
        let q = Math.hypot(nx, ny, nz) || 1;
        nx /= q; ny /= q; nz /= q;
        const lift0 = at(C, 3, 1) / 255, mat = at(C, 3, 2) / 255, dark = at(F, 4, 3) / 255;

        // Neighbors hang together: what a tuft shares.
        const cell = 0.05 + L * 0.22, hash = tuft(x / cell, y / cell, z / cell);
        const g0 = hash() - 0.5, g1 = hash() - 0.5, g2 = hash() - 0.5, tone = hash();
        const long = clamp01((L - 0.09) / 0.12);
        // Short undercoat lies along the hide. Its old lifted, rolled cards
        // read as overlapping scales beside the long, freely hanging mane.
        // A continuous length mask keeps the boundary between them soft.
        const short = clamp01((0.18 - L) / 0.12);
        const kind = L < 0.075 ? SHORT : r() < 0.05 * long * (1 - dark) + 0.03 * long * mat ? ICED : r() < 0.15 ? WISP : r() < mat * 0.7 ? MAT : LONG;
        L *= (0.72 + 0.5 * r()) * (1 + 0.30 * g2) * (kind === WISP ? 1.2 : 1);
        // Keep the original footprint: narrowing the cards reveals bare hide
        // when the flank stretches in a lunge. Reduce their stand-off instead.
        const W = Math.min(0.085, 0.021 + L * 0.21) * (0.8 + 0.4 * r()) * wide * (kind === SHORT ? 1.25 : 1);
        const lift = (lift0 * (0.45 + 0.9 * r()) + (kind === WISP ? 0.12 : 0) + 0.05) * (1 - 0.35 * short);
        const fuzz = 1 - 0.65 * short;
        let dx = at(F, 4, 0) / 127.5 - 1 + (g0 * 0.42 + (r() - 0.5) * 0.22) * fuzz, dy = at(F, 4, 1) / 127.5 - 1 + (g1 * 0.32 + (r() - 0.5) * 0.18) * fuzz, dz = at(F, 4, 2) / 127.5 - 1 + (g2 * 0.25 + (r() - 0.5) * 0.18) * fuzz;
        q = dx * nx + dy * ny + dz * nz;
        dx -= nx * q; dy -= ny * q; dz -= nz * q;
        q = Math.hypot(dx, dy, dz) || 1;
        dx = dx / q + nx * lift; dy = dy / q + ny * lift; dz = dz / q + nz * lift;
        const fx = dx - nx * lift * 1.5, fy = dy - ny * lift * 1.5, fz = dz - nz * lift * 1.5;

        // The skin's bones, blended as they are there.
        bones.clear();
        for (let i = 0; i < 3; i++) {
            for (let j = 0; j < 3; j++) {
                const e = S[v[i] * 6 + 3 + j] * w[i];
                if (e > 0) bones.set(S[v[i] * 6 + j], (bones.get(S[v[i] * 6 + j]) || 0) + e);
            }
        }
        const top = [...bones].sort((m, n) => n[1] - m[1]).slice(0, 3), all = top.reduce((s, m) => s + m[1], 0);
        const skin = [packBones(top[0][0], (top[1] || top[0])[0], (top[2] || top[0])[0]), top[0][1] / all, (top[1]?.[1] || 0) / all];

        // Color: near black over the spine, dirty white below, each lock its own.
        const s = clamp01(1 - dark + (tone - 0.5) * 0.20 + (r() - 0.5) * 0.08), u = s * 2;
        const shade = 0.92 + 0.16 * r(), c = [0, 1, 2].map((i) => (u < 1 ? mix(DARK[i], MID[i], u) : mix(MID[i], PALE[i], u - 1)) * shade);
        const stain = at(K, 4, 3) / 255;

        const joints = Math.max(1, Math.min(seg, Math.round(L * 15 + 0.6))), h = L / joints, base = out.position.length / 3;
        const roll = (r() - 0.5) * (kind === SHORT ? 0.5 : 1.0) * fuzz, cr = Math.cos(roll), sr = Math.sin(roll);
        const tile = kind[0] + Math.floor(r() * kind[1]), flip = r() < 0.5, u0 = (tile % 8) / 8, v0 = tile < 8 ? 0 : 0.5;
        const seed1 = r();
        const buried = 0.006 - 0.002 * short;
        let px = x - nx * buried, py = y - ny * buried, pz = z - nz * buried;
        for (let j = 0; j <= joints; j++) {
            const e = j / joints;
            q = Math.hypot(dx, dy, dz) || 1;
            const tx = dx / q, ty = dy / q, tz = dz / q;
            // Across the lock, along the skin, turned a little about its own length.
            let sx = ny * tz - nz * ty, sy = nz * tx - nx * tz, sz = nx * ty - ny * tx;
            q = Math.hypot(sx, sy, sz) || 1;
            sx /= q; sy /= q; sz /= q;
            const ox = ty * sz - tz * sy, oy = tz * sx - tx * sz, oz = tx * sy - ty * sx;
            const ax = sx * cr + ox * sr, ay = sy * cr + oy * sr, az = sz * cr + oz * sr;
            const wd = W * 0.5 * (0.8 + 0.45 * e - 0.25 * e * e);
            // The tangent's length is how far the wind moves it.
            const give = 1e-3 + L * e * e * (1 - 0.3 * short);
            for (const m of [-1, 1]) {
                out.position.push(px + ax * wd * m, py + ay * wd * m, pz + az * wd * m);
                let bx = nx + ax * m * 0.16, by = ny + ay * m * 0.16, bz = nz + az * m * 0.16;
                q = Math.hypot(bx, by, bz);
                bx /= q; by /= q; bz /= q;
                out.normal.push(bx, by, bz);
                const uu = flip ? -m : m;
                out.uv.push(u0 + (0.5 + uu * 0.49) / 8, v0 + (0.004 + e * 0.992) * 0.5);
                out.color.push(c[0], c[1], c[2], stain);
                // 0.25..0.33 stays inside the hair range of all three passes.
                out.surf.push(kind === ICED ? 1 : 0, e, HAIR + short * 0.08, seed1);
                out.tangent.push(tx * give, ty * give, tz * give);
                out.skin.push(...skin);
            }
            px += tx * h; py += ty * h; pz += tz * h;
            // It leaves the skin at a slant, lies down along it and gives way to its weight.
            const bend = 0.75 / joints;
            dx = tx + (fx - tx) * bend; dy = ty + (fy - ty) * bend - L * 0.9 / joints; dz = tz + (fz - tz) * bend;
        }
        for (let j = 0; j < joints; j++) {
            const i = base + j * 2;
            // Its face to the skin's outside.
            out.index.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
        }
    }
    return out;
}

/** A short random stream that is the same for every lock of one tuft. */
function tuft(x, y, z) {
    const i = Math.floor(x + 100), j = Math.floor(y + 100), k = Math.floor(z + 100);
    return rng(((i * 73856093) ^ (j * 19349663) ^ (k * 83492791)) >>> 0);
}
