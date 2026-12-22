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
 */

import { kickerHeight } from "../../terrain/park.js";
import { bar, CYAN_TUBE, GLASS, Kit, PAINT, PINK_TUBE, round, SNOW } from "./parkware.js";

/** How proud of the ridden surface the skin lies, m. */
export const PROUD = 0.006;
/** From the side of the deck in to where its edge is cut, and out to the banner's foot, m. */
const EDGE = 0.42, FOOT = 0.04;
/** The dyed side line's width inside the edge, and how far in the skin goes, m. */
const DYE = 0.26, INNER = 1.0;
const UP_LIP = 0.95;

/** The dye, as terrain/park.js `kickPaint` has it. */
const LIME = [0.45, 0.92, 0.08], VIOLET = [0.42, 0.14, 0.98], MAGENTA = [0.95, 0.08, 0.62], CYAN = [0.02, 0.80, 0.96];
const WHITE = [1, 1, 1];
const soak = (c) => c.map((v) => Math.min(1, (v * 0.92 + 0.04) * 1.12));

export function dyeOf(k) {
    return k.rail ? CYAN : k.H < 1.6 ? LIME : k.H < 2.1 ? VIOLET : MAGENTA;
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

/**
 * @param {any} k a kicker, as park.js describes it
 * @param {(x: number, z: number) => number} base the ground without it
 * @param {{ led?: "cyan"|"pink"|null, far?: boolean }} [o] `led`: a built ramp, edged with light;
 *   `far`: fewer triangles
 * @returns {Kit}
 */
export function rampKit(k, base, { led = null, far = false } = {}) {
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

    /** A piece of the surface from (u0, v0) to (u1, v1); `face` 1 if it is behind the lip. */
    const patch = (u0, u1, nu, v0, v1, nv, row, map, lift = null, face = 0) => {
        const [r0, r1] = kit.row(row), e = face ? 1e-4 : -1e-4;
        kit.sheet(nv, nu, (i, j, o) => {
            const u = u0 + ((u1 - u0) * j) / nu, v = v0 + ((v1 - v0) * i) / nv;
            const q = Math.abs(u - L) < 1e-6 ? u + e : u;
            const du = (q <= L ? (2 * H * q) / (L * L) : -H / back) * wide(v) + gu;
            const t = clamp(Math.abs(v) - hw + 0.7, 0, 1);
            const dv = -prof(q) * 6 * t * (1 - t) * Math.sign(v) + gv;
            const l = Math.hypot(1, du, dv);
            const nx = -(du * sy + dv * cy) / l, nz = -(du * cy - dv * sy) / l;
            const up = PROUD + (lift ? lift(u, v) : 0);
            o[0] = X(u, v); o[1] = ride(q, v) + up; o[2] = Z(u, v);
            o[3] = nx; o[4] = 1 / l; o[5] = nz;
            const m = map(u, v);
            o[6] = m[0]; o[7] = r0 + (r1 - r0) * clamp(m[1], 0, 1);
        });
    };
    const dye = soak(led ? (led === "pink" ? MAGENTA : CYAN) : dyeOf(k));
    const snow = (tint = WHITE, lit = 0) => kit.look({ tint, rough: 0.9, kind: SNOW, lit });

    // ------------------------------------------------------------ the deck
    // Groomed up the ramp: ridges run the way it is ridden, 0.64 m to a strip.
    const edge = hw - EDGE, line = edge - DYE, inner = led ? 0 : Math.max(0, hw - INNER);
    const foot = led ? 0 : L * 0.3;
    const us = led ? breaks(0, L, far ? 1.2 : 0.5, [L - 0.45, L - 0.05]) : breaks(foot, L, far ? 1.2 : 0.5, [L - UP_LIP, L - 0.6, L - 0.45, L - 0.05]);
    const sink = (u, v) => {
        // Its inner edges dive under the terrain's snow.
        if (led) return 0;
        const a = clamp((L - 0.6 - u) / (UP_LIP - 0.6), 0, 1), b = clamp((inner + 0.25 - Math.abs(v)) / 0.25, 0, 1);
        return -0.022 * Math.max(Math.min(a, b), clamp((foot + 0.5 - u) / 0.5, 0, 1));
    };
    // The deck rolls over at its sides: enough columns there to lie within a centimeter of it.
    const roll = far ? 2 : 5;
    const vs = breaks(-edge, edge, far ? 0.64 : 0.32, [-line, line, -inner, inner, -inner - 0.25, inner + 0.25]);
    for (let i = 0; i + 1 < us.length; i++) {
        const u0 = us[i], u1 = us[i + 1], um = (u0 + u1) / 2;
        for (let j = 0; j + 1 < vs.length; j++) {
            const v0 = vs[j], v1 = vs[j + 1], vm = Math.abs(v0 + v1) / 2;
            if (!led && um < L - UP_LIP && vm < inner) continue;
            const dyed = vm > line || (um > L - 0.45 && um < L - 0.05);
            snow(dyed ? dye : WHITE, dyed && led ? 0.5 : 0);
            const s = Math.floor((v0 + v1) / 2 / 0.64) * 0.64;
            patch(u0, u1, 1, v0, v1, vm > line ? roll : 1, "cord", (u, v) => [u / 4, (v - s) / 0.64], sink);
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

    // ------------------------------------------------- the flanks and trim
    const drop = H * (wide(edge) - wide(hw - FOOT));
    const paint = led ? [0.17, 0.060, 0.42] : dye.map((v) => v * 0.92);
    const tall = H > 0.9, nu = Math.max(4, Math.ceil((L - foot) / (far ? 1.2 : 0.6)));
    const steel = round(0.021, far ? 4 : 7), at = (u, v, up) => [X(u, v), ride(Math.min(u, L - 1e-4), v) + up, Z(u, v)];
    for (const s of [-1, 1]) {
        const a = s * edge, b = s * (hw - FOOT), c = s * out;
        if (tall) {
            kit.look({ tint: paint, rough: 0.62, lit: led ? 0.35 : 0 });
            patch(foot, L, nu, a, b, far ? 2 : 5, "banner", (u, v) => [((u - L) * s) / 4, 1 - (prof(Math.min(u, L)) * (wide(edge) - wide(v))) / drop], (u) => (u < foot + 0.4 ? -0.02 : 0));
        } else {
            snow();
            patch(foot, L, nu, a, b, 4, "rake", (u, v) => [u / 4, (Math.abs(b) - Math.abs(v)) / 0.5], sink);
        }
        snow();
        patch(foot, L, nu, b, c, 2, "rake", (u, v) => [u / 4, (out - Math.abs(v)) * 1.6 * (0.3 + (u / L) ** 2)], (u, v) => (Math.abs(v) > out - 0.01 ? -0.05 : 0));
        if (!tall) continue;
        // A tube of steel along the banner's head, and one down its end at the lip.
        kit.look({ tint: PAINT.steel, rough: 0.5, metal: 0.4 });
        const head = [], n = Math.ceil((L - foot) / 0.7);
        for (let i = 0; i <= n; i++) head.push(at(foot + ((L - 0.02 - foot) * i) / n, a, -0.013));
        kit.sweep("galv", head, steel);
        const end = [];
        for (let i = 0; i <= 6; i++) end.push(at(L - 0.02, a + ((s * (hw + 0.02) - a) * i) / 6, -0.013));
        kit.sweep("galv", end, steel, { up: [sy, 0, cy] });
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
