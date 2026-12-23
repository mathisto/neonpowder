/**
 * Kickers and feed ramps. Where they are and what they weigh on is the park's
 * business (terrain/park.js); this lays a skin on them along exactly the
 * profile that is ridden.
 *
 * A kicker shaped in the terrain is drawn from a height map with a value every
 * half meter, so its lip came out round and up to a quarter of a meter low. The
 * skin is the part that needs an edge: the last meter up to the lip, the cut
 * face behind it, a band down each side with its dyed line, and the banner that
 * hangs over the flank. The middle of the deck stays the terrain's own snow, so
 * tracks show on it. A built ramp stands on nothing and gets all of it.
 *
 * On a steep flank the drawn terrain and the profile differ by up to half a
 * meter, one way and the other. Snow is banked against the banner's foot, high
 * enough to cover what comes through, so the cloth ends in one line.
 *
 * Behind its size and chevrons the banner is a sponsor's, and a skirt of the same
 * cloth hangs from the lip down the cut face (sponsors.js says whose).
 */

import { kickerHeight } from "../../terrain/park.js";
import { HOUSE } from "../../brands/assign.js";
import { bar, CLOTH, CYAN_TUBE, DYED, GLASS, Kit, PAINT, PINK_TUBE, round, SNOW, WORDMARK } from "./parkware.js";
import { BARE } from "./sponsors.js";

/** How proud of the ridden surface the skin lies, m. */
export const PROUD = 0.006;
/** From the side of the deck in to where its edge is cut, and out to the banner's foot, m. */
const EDGE = 0.42, FOOT = 0.04, BUILT_FOOT = -0.14;
/** The dyed side line's width inside the edge, and how far in the skin goes, m. */
const DYE = 0.15, INNER = 1.0;
const UP_LIP = 0.95;
/** The terrain's height map has a value every so far, at the middle of each step, m. */
const TEXEL = 0.5;

/** The dye, as terrain/park.js `kickPaint` has it. */
const PINE = [0.055, 0.33, 0.22], BLUE = [0.045, 0.20, 0.49], CRANBERRY = [0.46, 0.085, 0.17], TEAL = [0.055, 0.30, 0.42];
const WHITE = [1, 1, 1];
const soak = (c) => c.map((v) => Math.min(1, (v * 0.92 + 0.04) * 1.12));

export function dyeOf(k) {
    return k.rail ? TEAL : k.H < 1.6 ? PINE : k.H < 2.1 ? BLUE : CRANBERRY;
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** Values from a to b with every multiple of `step` between, and the extra ones that fall inside. */
function breaks(a, b, step, extra = []) {
    const out = [a];
    for (let i = Math.ceil((a + 1e-6) / step); i * step < b - 1e-6; i++) out.push(i * step);
    for (const e of extra) if (e > a + 1e-6 && e < b - 1e-6) out.push(e);
    out.push(b);
    return out.sort((p, q) => p - q).filter((v, i, l) => !i || v - l[i - 1] > 1e-5);
}

const _nodes = new Float32Array(64 * 64), _wx = [0, 0, 0, 0], _wz = [0, 0, 0, 0];
function weights(w, t) {
    const q = 1 - t;
    w[0] = q * q * q / 6; w[1] = (4 - 6 * t * t + 3 * t * t * t) / 6; w[2] = (1 + 3 * t + 3 * t * t - 3 * t * t * t) / 6; w[3] = t * t * t / 6;
}

/** A kicker's height as the terrain draws it: its height map's values, smoothed (heightfield.js `baseAt`). Good until the next call, over 32 m. */
function drawnHeight(k) {
    _nodes.fill(-1);
    return (x, z) => {
        const fx = x / TEXEL - 0.5, fz = z / TEXEL - 0.5, ix = Math.floor(fx), iz = Math.floor(fz);
        weights(_wx, fx - ix);
        weights(_wz, fz - iz);
        let sum = 0;
        for (let j = 0; j < 4; j++) {
            for (let i = 0; i < 4; i++) {
                const gx = ix + i - 1, gz = iz + j - 1, at = (gz & 63) * 64 + (gx & 63);
                if (_nodes[at] < 0) _nodes[at] = kickerHeight(k, (gx + 0.5) * TEXEL, (gz + 0.5) * TEXEL);
                sum += _wx[i] * _wz[j] * _nodes[at];
            }
        }
        return sum;
    };
}

/** Each value no higher than any it was near, and no corners. */
function settle(list, r) {
    const near = (l, i, f) => f(...l.slice(Math.max(0, i - r), i + r + 1));
    const low = list.map((_, i) => near(list, i, Math.min));
    return low.map((_, i) => near(low, i, (...q) => q.reduce((a, b) => a + b) / q.length));
}

/** The banner strip, down from its head in parts of its scale: where the hem ends, and where the row of names does (art/park/trims.py). */
const HEM = 0.13, ROW = 0.45;
/** Cloth to leave between print and snow, m. */
const CLEAR = 0.04;

/** A sponsor's cloth: its hem (wider under a light tube, which hides it from above), the least and most a name on it is high, and the gap after it by its height, m. */
const SEAM = 0.05, LIT_SEAM = 0.27, NAME_LOW = 0.13, NAME_HIGH = 0.95, NAME_GAP = 0.9;

const sizeOf = (k) => (k.H > 2.7 ? 4 : k.H < 1.6 ? 1 : k.H < 2.1 ? 2 : 3);

/**
 * What a banner says. Nothing printed on it may run into the snow: one row of
 * whole names as large as the cloth that shows allows, or bars where fewer
 * than two fit.
 * @param {any} k the kicker
 * @param {number} foot where the cloth begins
 * @param {(u: number) => number} shown how much cloth is clear of the snow at u, m
 * @param {boolean} numbered whether it says how big the kicker is
 * @param {number} [brand] whose cloth it is: up to three of a sponsor's wordmarks go
 *   where our name or the bars would, or none with BARE
 */
export function bannerPlan(k, foot, shown, numbered, brand = HOUSE) {
    const L = k.L, step = (L - foot) / 60, clear = Array.from({ length: 61 }, (_, i) => shown(foot + i * step) - CLEAR);
    const least = (from, to) => {
        let d = 9;
        for (let i = Math.max(0, Math.floor((from - foot) / step)); i <= Math.min(60, Math.ceil((to - foot) / step)); i++) d = Math.min(d, clear[i]);
        return d;
    };
    const at = (size, chevrons) => {
        const plates = [], top = 0.15 * size;
        let end = L - 0.10;
        const plate = (name, most, wide) => {
            const h = Math.min(most, least(end - most * wide, end) - top);
            if (h < 0.12) return;
            plates.push({ name, from: end - h * wide, w: h * wide, top, h });
            end -= h * wide;
        };
        if (numbered) plate("size", Math.max(0.42, 0.5 * size), 1);
        if (chevrons) for (let i = 0; i < 3; i++) plate("chevron", 0.34 * size, 0.75);
        return { size, plates, to: end - 0.14 * size };
    };
    let best = null;
    for (let size = 1.6; size > 0.47; size -= 0.05) {
        const p = at(size, true);
        let n = 0;
        while (p.to - (n + 1) * size > foot && least(p.to - (n + 1) * size, p.to - n * size) > ROW * size) n++;
        // Three large names say more than five small ones, and one by itself looks lost.
        const worth = Math.min(n, 3) * size;
        if (n > 1 && (!best || worth > best.worth)) best = { ...p, n, worth };
    }
    if (brand < HOUSE && !k.big) {
        const p = best || at(0.5, false);
        if (brand === BARE) return { ...p, what: "stripes", from: foot };
        const end = p.to + (best ? 0 : 0.02), seam = numbered ? SEAM : LIT_SEAM;
        let names = null;
        for (let n = 1; n <= 3; n++) {
            for (let h = NAME_HIGH; h >= NAME_LOW; h -= 0.02) {
                const from = end - n * (6 + NAME_GAP) * h;
                if (from < foot || least(from, end) < seam + h + 0.02) continue;
                // A second name has to be nearly as large as one alone.
                const worth = h * Math.min(n, 2) ** 0.4;
                if (!names || worth > names.worth) names = { n, h, seam, w: 6 * h, step: (6 + NAME_GAP) * h, worth };
                break;
            }
        }
        if (names) return { ...p, to: end, what: "sponsor", from: foot, names };
    }
    // The big jump's cloth is no deeper than this and 20 m long: its name is on the curtain below.
    if (best && k.big) return { ...best, what: "plain", from: best.to };
    if (best) return { ...best, what: "names", from: best.to - best.n * best.size };
    const p = at(0.5, false);
    return { ...p, what: "stripes", from: foot };
}

/**
 * @param {any} k a kicker, as park.js describes it
 * @param {(x: number, z: number) => number} base the ground without it
 * @param {{ led?: "cyan"|"pink"|null, far?: boolean, brand?: number }} [o] `led`: a built ramp, edged with light;
 *   `far`: fewer triangles; `brand`: whose it is
 * @returns {Kit}
 */
export function rampKit(k, base, { led = null, far = false, brand = HOUSE } = {}) {
    const kit = new Kit(2600);
    const { L, H } = k, hw = k.W * 0.5, back = Math.max(0.8, 0.7 * H);
    const sy = Math.sin(k.yaw || 0), cy = Math.cos(k.yaw || 0);
    const X = (u, v) => k.x + u * sy + v * cy, Z = (u, v) => k.z + u * cy - v * sy;
    const ride = (u, v) => { const x = X(u, v), z = Z(u, v); return base(x, z) + kickerHeight(k, x, z); };
    // The ground's own tilt, the same for the whole ramp.
    const gu = (base(X(L, 0), Z(L, 0)) - base(X(0, 0), Z(0, 0))) / L;
    const gv = (base(X(L * 0.6, hw), Z(L * 0.6, hw)) - base(X(L * 0.6, -hw), Z(L * 0.6, -hw))) / k.W;
    const prof = (u) => (u <= L ? H * (u / L) ** 2 : H * (1 - (u - L) / back));
    const wide = (v) => { const t = clamp(Math.abs(v) - hw + 0.7, 0, 1); return 1 - t * t * (3 - 2 * t); };

    /** A piece of the surface from (u0, v0) to (u1, v1), `v0` and `v1` numbers or functions of u; `face` 1 if it is behind the lip, `off` meters square off it. */
    const patch = (u0, u1, nu, v0, v1, nv, row, map, lift = null, face = 0, off = 0) => {
        // `row` null: `map` gives places on a sponsor's mark, which may lie outside it.
        const [r0, r1] = !row ? [0, 1] : typeof row === "string" ? kit.row(row) : row, e = face ? 1e-4 : -1e-4;
        // Sides that are not straight are worked out once a column.
        const along = (v) => (v.call ? Array.from({ length: nu + 1 }, (_, j) => v(u0 + ((u1 - u0) * j) / nu)) : null), from = along(v0), to = along(v1);
        kit.sheet(nv, nu, (i, j, o) => {
            const u = u0 + ((u1 - u0) * j) / nu, a = from ? from[j] : v0, b = to ? to[j] : v1, v = a + ((b - a) * i) / nv;
            const q = Math.abs(u - L) < 1e-6 ? u + e : u;
            const du = (q <= L ? (2 * H * q) / (L * L) : -H / back) * wide(v) + gu;
            const t = clamp(Math.abs(v) - hw + 0.7, 0, 1);
            const dv = -prof(q) * 6 * t * (1 - t) * Math.sign(v) + gv;
            const l = Math.hypot(1, du, dv);
            const nx = -(du * sy + dv * cy) / l, nz = -(du * cy - dv * sy) / l;
            const up = PROUD + (lift ? lift(u, v) : 0);
            o[0] = X(u, v) + nx * off; o[1] = ride(q, v) + up + off / l; o[2] = Z(u, v) + nz * off;
            o[3] = nx; o[4] = 1 / l; o[5] = nz;
            const m = map(u, v);
            o[6] = m[0]; o[7] = row ? r0 + (r1 - r0) * clamp(m[1], 0, 1) : m[1];
        });
    };
    const dye = soak(led ? (led === "pink" ? CRANBERRY : TEAL) : dyeOf(k));
    const snow = (tint = WHITE, lit = 0) => kit.look({ tint, rough: 0.9, kind: SNOW, lit });

    // ------------------------------------------------------------ the deck
    // Groomed up the ramp: ridges run the way it is ridden, 0.63 m to a strip, in
    // step with those the terrain shader combs into the middle (`parkDeck`).
    const edge = hw - EDGE, line = edge - DYE, inner = led ? 0 : Math.max(0, hw - INNER);
    const foot = led ? 0 : L * 0.3;
    const us = led ? breaks(0, L, 0.5, [L - 0.335, L - 0.105]) : breaks(foot, L, 0.5, [L - UP_LIP, L - 0.6, L - 0.335, L - 0.105]);
    const sink = (u, v) => {
        // Its inner edges dive under the terrain's snow.
        if (led) return 0;
        const a = clamp((L - 0.6 - u) / (UP_LIP - 0.6), 0, 1), b = clamp((inner + 0.25 - Math.abs(v)) / 0.25, 0, 1);
        return -0.022 * Math.max(Math.min(a, b), clamp((foot + 0.5 - u) / 0.5, 0, 1));
    };
    // The deck rolls over at its sides: enough columns there to lie within a centimeter of it.
    const roll = far ? 3 : 5;
    const vs = breaks(-edge, edge, 0.32, [-line, line, -inner, inner, -inner - 0.25, inner + 0.25]);
    for (let i = 0; i + 1 < us.length; i++) {
        const u0 = us[i], u1 = us[i + 1], um = (u0 + u1) / 2;
        for (let j = 0; j + 1 < vs.length; j++) {
            const v0 = vs[j], v1 = vs[j + 1], vm = Math.abs(v0 + v1) / 2;
            if (!led && um < L - UP_LIP && vm < inner) continue;
            const dyed = vm > line || (um > L - 0.335 && um < L - 0.105);
            snow(dyed ? dye : WHITE, dyed && led ? 0.11 : 0);
            const s = Math.floor((v0 + v1) / 2 / 0.63) * 0.63;
            patch(u0, u1, 1, v0, v1, vm > line ? roll : 1, "cord", (u, v) => [u / 4, (v - s) / 0.63], sink);
        }
    }

    // ------------------------------------------------------ the cut face
    const slope = Math.hypot(H, back), out = hw + 0.27;
    const ws = breaks(-out, out, far ? 3 : 1.2, [-edge, edge, -hw + 0.7, hw - 0.7, -hw + 0.2, hw - 0.2, -hw - 0.04, hw + 0.04, 0.55 - hw, hw - 0.55]);
    const ds = breaks(0, slope, 1, [0.09, slope - 0.35]);
    const dig = (u) => -0.05 * clamp(((u - L) / back * slope - slope + 0.35) / 0.35, 0, 1);
    for (let i = 0; i + 1 < ds.length; i++) {
        const d0 = ds[i], d1 = ds[i + 1], top = Math.floor(d0 + 1e-6);
        for (let j = 0; j + 1 < ws.length; j++) {
            const lipped = d1 < 0.1 && Math.abs(ws[j] + ws[j + 1]) / 2 < edge;
            snow(lipped ? dye : WHITE);
            patch(L + (d0 / slope) * back, L + (d1 / slope) * back, 1, ws[j], ws[j + 1], 1, "rake",
                (u, v) => [v / 4, 1 - (((u - L) / back) * slope - top)], dig, 1);
        }
    }

    // The skirt: a sponsor's cloth from just under the lip, its name once, as large as
    // it fits. It stops where the deck begins to roll over, so it lies flat.
    if (brand >= 0 && brand < HOUSE && H > 1.35) {
        const d0 = led ? 0.17 : k.big ? 0.34 : 0.13, tall = k.big ? 1.9 : Math.min(0.85, slope * 0.42), w = k.big ? 7 : hw - 0.72;
        const h = Math.min(tall - SEAM - 0.06, (2 * w - 0.3) / 6), mid = d0 + SEAM + (tall - SEAM) / 2;
        const at = (d) => L + (d / slope) * back, d = (u) => ((u - L) / back) * slope;
        // In the same steps across as the face behind it: where the hill bends, both bend alike.
        const cols = breaks(-w, w, far ? 3 : 1.2), lay = (from, to, row, map) => {
            for (let i = 0; i + 1 < cols.length; i++) patch(at(from), at(to), 1, cols[i], cols[i + 1], 1, row, map, null, 1, 0.04);
        };
        kit.brand(brand, DYED, { lit: led ? 0.3 : 0, onSnow: true });
        lay(d0, d0 + SEAM, "banner", (u, v) => [v / 2, 1 - (d(u) - d0) / 0.42]);
        kit.brand(brand, WORDMARK, { lit: led ? 0.3 : 0, onSnow: true });
        // Read from down the hill, looking up at it.
        lay(d0 + SEAM, d0 + tall, null, (u, v) => [0.5 - v / (6 * h), 0.5 - (d(u) - mid) / h]);
    }

    // ------------------------------------------------- the flanks and trim
    /** How far down the cloth from its head a place is, m. */
    const down = (u, v) => Math.hypot(prof(Math.min(u, L)) * (wide(edge) - wide(v)), Math.abs(v) - edge);
    const low = hw - (led ? BUILT_FOOT : FOOT);
    const paint = led ? [0.038, 0.081, 0.12] : dye.map((v) => v * 0.92);
    const tall = H > 0.9, nu = Math.max(4, Math.ceil((L - foot) / (far ? 1.2 : 0.6)));
    /** Snow banked along the banner's foot on side `s`; how far out the cloth is bare to, by u. */
    const bank = (s) => {
        const step = 0.3, n = Math.round((L - foot) / step), du = (L - foot) / n;
        const drawn = led ? null : drawnHeight(k), high = (u, v) => (drawn ? drawn(X(u, v), Z(u, v)) : 0);
        const rows = Array.from({ length: n + 1 }, (_, i) => foot + i * du);
        const bare = settle(rows.map((u) => {
            let v = edge;
            while (v < low && high(u, s * (v + 0.02)) + 0.015 < prof(u) * wide(v + 0.02)) v += 0.02;
            return v;
        }), Math.round(0.3 / du)).map((v) => clamp(v, edge + 0.05, low));
        const hem = (u) => { const q = clamp((u - foot) / du, 0, n - 1e-6), i = Math.floor(q); return bare[i] + (bare[i + 1] - bare[i]) * (q - i); };
        // Round the corner at the lip it runs out into the cut face.
        rows.push(L + 0.12, L + 0.3, L + 0.45);
        const m = far ? 4 : 7, at = rows.map((u) => {
            const v0 = hem(u), y0 = prof(u) * wide(v0), wide_ = hw + 0.6 - v0, line = [];
            for (const w of far ? [-0.02, 0.03, 0.18, 0.42, wide_] : [-0.02, 0.03, 0.08, 0.14, 0.22, 0.32, (0.32 + wide_) / 2, wide_]) {
                const v = v0 + w, x = X(u, s * v), z = Z(u, s * v);
                // A small lip, then as steep as the flank: no more snow than it takes.
                const heap = y0 + 0.012 - 1.5 * prof(u) * Math.max(0, w - 0.03);
                const dug = Math.max(w > wide_ - 0.01 ? 0.09 : 0, u > L + 0.4 ? 0.12 : u < foot + 0.01 ? 0.05 : 0);
                line.push([x, base(x, z) + Math.max(heap, prof(u) * wide(v) + 0.012, high(u, s * v) + 0.02) - dug, z]);
            }
            return line;
        });
        const [r0, r1] = kit.row("rake");
        snow();
        kit.sheet(m, rows.length - 1, (i, j, o) => {
            const p = at[j][i], e = at[j][Math.min(m, i + 1)], w = at[j][Math.max(0, i - 1)], f = at[Math.min(rows.length - 1, j + 1)][i], g = at[Math.max(0, j - 1)][i];
            const ax = e[0] - w[0], ay = e[1] - w[1], az = e[2] - w[2], bx = f[0] - g[0], by = f[1] - g[1], bz = f[2] - g[2];
            const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1);
            o[0] = p[0]; o[1] = p[1]; o[2] = p[2];
            o[3] = nx / l; o[4] = ny / l; o[5] = nz / l;
            o[6] = rows[j] / 4; o[7] = r0 + (r1 - r0) * clamp(i / m, 0.02, 0.98);
        });
        return hem;
    };
    /** The big jump's own: a sponsor's cloth straight down from the edge of side `s` to the snow, its name once and as large as fits. */
    const curtain = (s) => {
        const v = s * (hw + 0.34), from = L * 0.42, to = L - 0.08, hang = 0.55, foot = (u) => base(X(u, v), Z(u, v)) - 0.1;
        const head = (u) => base(X(u, s * edge), Z(u, s * edge)) + prof(u) - hang, right = L - 1.75;
        let h = 2;
        while (h > 0.5 && head(right - 6 * h) - foot(right - 6 * h) - 0.1 < 1.25 * h + 0.1) h -= 0.02;
        const mid = right - 3 * h, n = far ? 10 : 20;
        kit.brand(brand, WORDMARK, { lit: 0.3 });
        kit.sheet(n, 1, (i, j, o) => {
            const u = from + ((to - from) * i) / n, t = head(u), y = j ? t : Math.min(t - 0.02, foot(u)), q = (u - mid) / (6 * h) + 0.5;
            o[0] = X(u, v); o[1] = y; o[2] = Z(u, v);
            o[3] = s * cy; o[4] = 0; o[5] = -s * sy;
            o[6] = s < 0 ? 1 - q : q; o[7] = 1 - (t - y - 0.13 * h) / h;
        });
        // How big it is, by the lip as on every kicker.
        const [p0, q0, p1, q1] = kit.ware.meta.prints["size" + sizeOf(k)], size = 1.05, first = L - 0.28 - size;
        kit.look({ tint: paint, rough: 0.62, kind: CLOTH, lit: 0.3 });
        kit.sheet(1, 1, (i, j, o) => {
            const u = first + size * i, t = s < 0 ? 1 - i : i;
            o[0] = X(u, v + s * 0.03); o[1] = head(first) - 0.16 - size * (1 - j) + (head(first + size) - head(first)) * i; o[2] = Z(u, v + s * 0.03);
            o[3] = s * cy; o[4] = 0; o[5] = -s * sy;
            o[6] = p0 + (p1 - p0) * t; o[7] = q0 + (q1 - q0) * j;
        });
        kit.look({ tint: PAINT.steel, rough: 0.5, metal: 0.4 });
        kit.sweep("galv", Array.from({ length: n + 1 }, (_, i) => { const u = from + ((to - from) * i) / n; return [X(u, v), head(u), Z(u, v)]; }), round(0.035, 6));
        for (let u = to; u > from; u -= 2.6) kit.sweep("galv", [[X(u, v), head(u), Z(u, v)], [X(u, s * (edge + 0.1)), head(u) + 0.12, Z(u, s * (edge + 0.1))]], round(0.02, 4), { up: [0, 1, 0], caps: false });
    };
    const steel = round(0.021, far ? 4 : 7), at = (u, v, up) => [X(u, v), ride(Math.min(u, L - 1e-4), v) + up, Z(u, v)];
    for (const s of [-1, 1]) {
        const a = s * edge, b = s * (tall ? low : hw - FOOT), c = s * out;
        if (tall) {
            const cloth = () => kit.look({ tint: paint, rough: 0.62, metal: led ? 1 : 0, kind: CLOTH, lit: led ? 0.35 : 0 });
            const hem = bank(s);
            /** How much cloth shows at u, m, and the place at u that is d down the cloth. */
            const shown = (u) => down(u, hem(u));
            const vAt = (u, d) => {
                let lo = edge, hi = low, dl = 0, dh = down(u, low);
                if (dh <= d) return low;
                for (let i = 0; i < 4; i++) { const q = (lo + hi) / 2, dq = down(u, q); if (dq < d) { lo = q; dl = dq; } else { hi = q; dh = dq; } }
                return lo + ((hi - lo) * (d - dl)) / (dh - dl);
            };
            const plan = bannerPlan(k, foot, shown, !led, brand), { size, names } = plan;
            // Three bands: the hem, the one the names are in, and what is left down to the snow.
            const bands = [[0, HEM * size, 1], [HEM * size, ROW * size, far ? 1 : 2], [ROW * size, 9, far ? 1 : 2]];
            const deep = Math.max(shown(L), ROW * size) - HEM * size;
            const { prints } = kit.ware.meta, [p0, q0, p1, q1] = prints.stripes;
            const lay = (from, to, what) => {
                if (to - from < 0.01) return;
                const n = Math.max(1, Math.round((nu * (to - from)) / (L - foot)));
                bands.forEach(([d0, d1, nv], band) => {
                    const striped = band && what === "stripes", wordless = band > 1 || (band && what !== "names");
                    patch(from, to, n, d0 ? (u) => s * vAt(u, d0) : a, d1 < 9 ? (u) => s * vAt(u, d1) : b, nv, striped ? [q0, q1] : "banner", (u, v) => {
                        const d = down(u, v);
                        // Bars that lean toward the lip.
                        if (striped) return [p0 + (p1 - p0) * ((u - from + d * 0.8) / Math.max(16 * 0.24, to - from + 0.8)), 0.5];
                        return [((u - plan.to) * s) / (4 * size), wordless ? 0.20 - 0.19 * clamp((d - HEM * size) / deep, 0, 1) : 1 - d / size];
                    }, (u) => (u < foot + 0.4 ? -0.02 : 0));
                });
            };
            cloth();
            if (names) {
                const glow = { lit: led ? 0.35 : 0 }, { h, w, step, seam } = names, top = seam + (Math.min(shown(plan.to), 1.2 * h + seam) - seam - h) * 0.4;
                kit.brand(brand, DYED, glow);
                const lap = (u) => (u < foot + 0.4 ? -0.02 : 0), hem = (u) => s * vAt(u, SEAM), along = (u) => ((u - plan.to) * s) / 2;
                patch(foot, plan.to, Math.round(nu * 0.8), a, hem, 1, "banner", (u, v) => [along(u), 1 - down(u, v) / 0.42], lap);
                // The rest of a wider one is plain: further down the print are our names.
                if (seam > SEAM) patch(foot, plan.to, Math.round(nu * 0.8), hem, (u) => s * vAt(u, seam), 1, "banner", (u, v) => [along(u), 0.18 - 0.4 * (down(u, v) - SEAM)], lap);
                kit.brand(brand, WORDMARK, glow);
                for (let i = 0; i < names.n; i++) {
                    // Each name has the cloth to halfway to the next; the last has all the rest.
                    const end = plan.to - step * i, from = i + 1 < names.n ? end - step : foot, left = end - (step + w) / 2;
                    const n = Math.max(2, Math.round((nu * (end - from)) / (L - foot)));
                    patch(from, end, n, (u) => s * vAt(u, seam), b, far ? 2 : 3, null, (u, v) => {
                        const t = (u - left) / w;
                        return [s < 0 ? 1 - t : t, 1 - (down(u, v) - top) / h];
                    }, (u) => (u < foot + 0.4 ? -0.02 : 0));
                }
                cloth();
            } else {
                lay(foot, plan.from, "plain");
                lay(plan.from, plan.to, plan.what);
            }
            lay(plan.to, L, "plain");
            // At the lip, how big it is, and chevrons on the way to it.
            for (const { name, from, w, top, h } of plan.plates) {
                const [p0, q0, p1, q1] = prints[name === "size" ? "size" + sizeOf(k) : name], m = name === "size" && s < 0;
                patch(from, from + w, far ? 1 : 3, (u) => s * vAt(u, top), (u) => s * vAt(u, top + h), far ? 1 : 3, [q0, q1],
                    (u, v) => { const t = (u - from) / w; return [p0 + (p1 - p0) * (m ? 1 - t : t), 1 - (down(u, v) - top) / h]; }, null, 0, 0.022);
            }
        } else {
            snow();
            patch(foot, L, nu, a, b, 4, "rake", (u, v) => [u / 4, (Math.abs(b) - Math.abs(v)) / 0.5], sink);
        }
        snow();
        if (!tall) patch(foot, L, nu, b, c, 2, "rake", (u, v) => [u / 4, (out - Math.abs(v)) * 1.6 * (0.3 + (u / L) ** 2)], (u, v) => (Math.abs(v) > out - 0.01 ? -0.05 : 0));
        if (!tall) continue;
        // A tube of steel along the banner's head, and one down its end at the lip.
        kit.look({ tint: PAINT.steel, rough: 0.5, metal: 0.4 });
        const head = [], n = Math.ceil((L - foot) / 0.7);
        for (let i = 0; i <= n; i++) head.push(at(foot + ((L - 0.02 - foot) * i) / n, a, -0.013));
        kit.sweep("galv", head, steel);
        const end = [];
        for (let i = 0; i <= 6; i++) end.push(at(L - 0.02, a + ((s * (hw + 0.02) - a) * i) / 6, -0.013));
        kit.sweep("galv", end, steel, { up: [sy, 0, cy] });
        if (k.big && brand >= 0 && brand < HOUSE) curtain(s);
        if (!led) continue;
        // The light: a tube in a dark channel just under the edge.
        const kind = led === "pink" ? PINK_TUBE : CYAN_TUBE, run = [], cup = [], lit = L * Math.sqrt(0.07 / H);
        for (let i = 0; i <= n; i++) {
            const u = lit + ((L - 0.02 - lit) * i) / n;
            run.push(at(u, a + s * 0.045, 0.012)); cup.push(at(u, a + s * 0.050, -0.010));
        }
        kit.look({ rough: 0.5 }).sweep("housing", cup, bar(0.034, 0.022));
        kit.look({ tint: GLASS[kind], rough: 0.2, kind }).sweep("neon", run, round(0.019, far ? 4 : 7));
    }
    if (led) {
        // And across the lip, let into the top of the cut face.
        const kind = led === "pink" ? PINK_TUBE : CYAN_TUBE, run = [], cup = [];
        for (let i = 0; i <= 6; i++) {
            const v = -edge + (2 * edge * i) / 6;
            const p = at(L, v, 0);
            run.push([p[0] + sy * 0.040, p[1] - 0.013, p[2] + cy * 0.040]);
            cup.push([p[0] + sy * 0.044, p[1] - 0.052, p[2] + cy * 0.044]);
        }
        kit.look({ rough: 0.5 }).sweep("housing", cup, bar(0.026, 0.022));
        kit.look({ tint: GLASS[kind], rough: 0.2, kind }).sweep("neon", run, round(0.022, far ? 4 : 7));
    }
    return kit.trim();
}
