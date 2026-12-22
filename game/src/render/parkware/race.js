/**
 * What a race and a rail jam put up on the snow: truss arches with a cloth
 * board, checkpoint masts, lines of light, a drop-in deck and a banner fence.
 * Their places and sizes are features/rivals' own; the light sits where the
 * plain boxes had it.
 */

import { HOUSE } from "../../brands/assign.js";
import { bar, BEACON, CLOTH, CYAN_TUBE, GLASS, Kit, LOCKUP, PAINT, PATTERN, PINK_TUBE, PLAIN, round, seat, WORDMARK } from "./parkware.js";

const UPHILL = [0, 0, -1];
const GALV = { tint: [0.80, 0.82, 0.88], rough: 0.45, metal: 0.35 };
const kindOf = (color) => (color === "pink" ? PINK_TUBE : CYAN_TUBE);

/** A light tube in its channel along a path. `out` is the way it shines. */
export function neonTube(kit, path, color, { r = 0.05, out = [0, 1, 0], w = r * 1.9, far = false } = {}) {
    const off = (d) => path.map((p) => [p[0] + out[0] * d, p[1] + out[1] * d, p[2] + out[2] * d]);
    kit.look({ rough: 0.5 });
    kit.sweep("housing", off(-r * 0.55), far ? bar(w, r * 0.55) : bar(w, r * 0.55, r * 0.2, 0, 0, 1), { up: out });
    kit.look({ tint: GLASS[kindOf(color)], rough: 0.2, kind: kindOf(color) });
    kit.sweep("neon", off(r * 0.35), round(r, far ? 4 : 8), { up: out });
    return kit;
}

/** A line of light lying across the snow, in a low ramp of rubber. */
export function snowLine(kit, xa, xb, z, y, color) {
    const n = Math.ceil((xb - xa) / 1.5), path = [];
    for (let i = 0; i <= n; i++) {
        const x = xa + ((xb - xa) * i) / n;
        path.push([x, y(x, z) + 0.035, z]);
    }
    kit.look({ tint: PAINT.dark, rough: 0.85 });
    kit.sweep("painted", path, [...ridge]);
    kit.look({ tint: GLASS[kindOf(color)], rough: 0.2, kind: kindOf(color) });
    kit.sweep("neon", path.map((p) => [p[0], p[1] + 0.045, p[2]]), round(0.055, 8));
    return kit;
}
const ridge = bar(0.17, 0.030, 0.028, 0, 0.0, 2);

/** A square truss: four chords and a zigzag on each face, from a to b (both [x, y, z]). */
function truss(kit, a, b, half, r, pitch, across) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d);
    const s = across, u = [(d[1] * s[2] - d[2] * s[1]) / l, (d[2] * s[0] - d[0] * s[2]) / l, (d[0] * s[1] - d[1] * s[0]) / l];
    const at = (t, i, j) => [0, 1, 2].map((k) => a[k] + d[k] * t + (s[k] * i) * half + (u[k] * j) * half);
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]], up = d[1] / l > 0.7 ? [0, 0, 1] : [0, 1, 0];
    kit.look(GALV);
    for (const [i, j] of C) kit.sweep("galv", [at(0, i, j), at(1, i, j)], round(r, 8), { up });
    const n = Math.max(1, Math.round(l / pitch)), thin = round(r * 0.45, 5);
    for (let q = 0; q < 4; q++) {
        const c = C[q], e = C[(q + 1) % 4], path = [];
        for (let i = 0; i <= n; i++) path.push(at((i + 0.02) / (n + 0.04), ...((i + q) & 1 ? c : e)));
        for (let i = 0; i < n; i++) kit.sweep("galv", [path[i], path[i + 1]], thin, { up, caps: false });
    }
}

/**
 * The start or the finish: two truss towers and a board of cloth between them,
 * and under it our name and the course's sponsor. From behind the board is the
 * sponsor's.
 * @param {(x: number, z: number) => number} y the ground
 * @param {{ x: number, z: number, top: number, half: number, finish: boolean, brand?: number }} o
 */
export function archKit(y, { x, z, top, half, finish, brand = HOUSE }) {
    const kit = new Kit(30000), color = finish ? "cyan" : "pink";
    for (const s of [-1, 1]) {
        const px = x + s * (half + 0.4), g = y(px, z);
        truss(kit, [px, g - 0.6, z], [px, top + 0.7, z], 0.32, 0.05, 0.62, [1, 0, 0]);
        // Sandbags on its base plate, and a cap.
        kit.look({ tint: PAINT.dark, rough: 0.7 });
        kit.sweep("tread", [[px, g + 0.02, z - 0.62], [px, g + 0.02, z + 0.62]], bar(0.62, 0.03));
        for (const [dx, dz, a] of [[-0.05, -0.62, 0.1], [0.06, 0.62, 3.3]]) kit.put("ballast", px + dx, y(px + dx, z + dz), z + dz, seat(y, px + dx, z + dz, a));
        kit.put("heap", px + s * 0.5, y(px + s * 0.5, z + 0.1) - 0.04, z + 0.1, seat(y, px + s * 0.5, z + 0.1, s * 1.1));
        kit.look({ ...GALV, metal: 0.5 });
        kit.sweep("galv", [[px, top + 0.7, z - 0.37], [px, top + 0.7, z + 0.37]], bar(0.37, 0.02));
        // Up the inside edge, facing up the hill.
        neonTube(kit, [[px - s * 0.4, g + 0.25, z - 0.40], [px - s * 0.4, top - 0.8, z - 0.40]], color, { r: 0.065, out: UPHILL });
        for (let h = g + 0.7; h < top - 0.9; h += 1.24) {
            kit.look(GALV);
            kit.sweep("galv", [[px - s * 0.40, h, z - 0.36], [px - s * 0.28, h, z - 0.32]], round(0.016, 5));
        }
    }
    // Between them a truss of its own, dressed in cloth front and back.
    const w = half + 0.8, h = 0.75;
    kit.look(GALV);
    for (const j of [-0.72, 0.72]) for (const k of [-0.2, 0.2]) kit.sweep("galv", [[x - w, top + j, z + k], [x + w, top + j, z + k]], round(0.035, 7));
    for (let i = 0; i <= 14; i++) {
        const a = x - w + (2 * w * i) / 14;
        for (const j of [-0.72, 0.72]) kit.sweep("galv", [[a, top + j, z - 0.2], [a, top + j, z + 0.2]], round(0.016, 5));
    }
    kit.look({ rough: 0.65, lit: 0.5 });
    const cloth = (name, x0, x1, back = false, part) => {
        const q = back ? 0.27 : -0.27;
        kit.print(name, [back ? x1 : x0, top - h, z + q], [back ? x0 - x1 : x1 - x0, 0, 0], [0, 2 * h, 0], { part });
    };
    if (finish) {
        const m = 5.1;
        cloth("finish", x - m, x + m);
        cloth("checks", x - w, x - m);
        cloth("checks", x + m, x + w);
    } else {
        // The lamps' plate is in the middle, a word on each side of it.
        cloth("start", x - w, x - 2.15, false, [0.13, 0.87]);
        cloth("name", x + 2.15, x + w, false, [0.10, 0.90]);
        kit.look({ tint: PAINT.dark, rough: 0.55, lit: 0.2 });
        kit.sweep("tread", [[x - 2.15, top, z - 0.25], [x + 2.15, top, z - 0.25]], bar(0.03, h));
        for (let i = -1; i <= 1; i++) kit.put("hood", x + i * 1.5, top, z - 0.42);
    }
    kit.look({ rough: 0.65, lit: 0.3 });
    if (brand < HOUSE) {
        kit.panel(brand, WORDMARK, [x + 5, top - h, z + 0.27], [-10, 0, 0], [0, 2 * h, 0], { room: 0.05, lit: 0.3 });
        presented(kit, x, top - h - 0.24, z, finish, brand);
        kit.look({ rough: 0.65, lit: 0.3 });
    } else cloth("name", x - 5, x + 5, true);
    cloth("checks", x - w, x - 5, true);
    cloth("checks", x + 5, x + w, true);
    for (const s of [-1, 1]) neonTube(kit, [[x - w, top + s * 0.86, z - 0.28], [x + w, top + s * 0.86, z - 0.28]], color, { r: 0.07, out: UPHILL });
    snowLine(kit, x - half, x + half, z, y, color);
    return kit;
}

/**
 * What hangs under an arch's board, its top at `y`: the sponsor under two words.
 * The start has our name on the board already; the finish has it here, beside them.
 */
function presented(kit, x, y, z, ours, brand) {
    const H = 1.02, strip = 0.30, w = 5.0, own = 4.0, x0 = ours ? x - (w + own) / 2 : x - w / 2, x1 = x0 + (ours ? own : 0);
    const { prints } = kit.ware.meta, [u0, v0, u1, v1] = prints.presents, k = w / strip / (512 / 72);
    const dark = { rough: 0.65, lit: 0.45 };
    if (ours) kit.panel(HOUSE, WORDMARK, [x0, y - H, z - 0.20], [own, 0, 0], [0, H, 0], { room: 0.08, lit: 0.45 });
    kit.look(dark);
    // The words in the middle of their strip, its plain ends stretched to the corners.
    const at = [0, 0.5 - 0.5 / k, 0.5 + 0.5 / k, 1], us = [0.005, 0.03, 0.97, 0.995];
    kit.sheet(3, 1, (i, j, o) => {
        o[0] = x1 + w * at[i]; o[1] = y - strip * (1 - j); o[2] = z - 0.20; o[3] = 0; o[4] = 0; o[5] = -1;
        o[6] = u0 + (u1 - u0) * us[i]; o[7] = v0 + (v1 - v0) * j;
    });
    kit.panel(brand, WORDMARK, [x1, y - H, z - 0.20], [w, 0, 0], [0, H - strip, 0], { room: 0.04, lit: 0.45 });
    // Its back is ours.
    kit.panel(HOUSE, WORDMARK, [x1 + w, y - H, z - 0.18], [x0 - x1 - w, 0, 0], [0, H, 0], { room: 0.08, lit: 0.3 });
    // A pipe along its head and one in its hem, hung from the truss.
    kit.look(GALV);
    for (const h of [y, y - H]) kit.sweep("galv", [[x0 - 0.05, h, z - 0.19], [x1 + w + 0.05, h, z - 0.19]], round(0.022, 6));
    for (const p of [x0 + 0.3, x1 + w - 0.3]) kit.sweep("galv", [[p, y, z - 0.19], [p, y + 0.24, z - 0.19]], round(0.012, 5), { up: [0, 0, 1] });
}

/** The start's three lamps: `kinds` for each, or 0 for one that is off. */
export function lampKit(x, y, z, kinds) {
    const kit = new Kit(600);
    kinds.forEach((kind, i) => {
        kit.put("lens", x + (i - 1) * 1.5, y, z, 0, { kind: kind || PLAIN, tint: kind === CYAN_TUBE ? GLASS[CYAN_TUBE] : kind ? [0.95, 0.10, 0.42] : [0.05, 0.035, 0.06] });
    });
    return kit;
}

/**
 * A checkpoint: two masts with a lantern on top, chevrons of light on a boom
 * pointing in, and the line between them. The course's sponsor has a flag on the
 * outside of each mast, so nothing hangs in the gate but what shows the way.
 * @param {number} [brand]
 */
export function checkpointKit(y, { x, z, half }, H, brand = HOUSE) {
    const kit = new Kit(16000);
    for (const s of [-1, 1]) {
        const px = x + s * half, g = y(px, z), h = g + 4.4;
        kit.look({ tint: PAINT.violet, rough: 0.4, lit: 0.55 });
        kit.sweep("painted", [[px, g - 0.5, z], [px, g + H, z]], bar(0.17, 0.17, 0.035, 0, 0, 2), { up: [0, 0, 1] });
        kit.put("ballast", px, g, z, seat(y, px, z, s * 0.25));
        kit.put("heap", px + s * 0.2, y(px + s * 0.2, z - 0.35) - 0.05, z - 0.35, seat(y, px + s * 0.2, z - 0.35, s, 0.9));
        kit.put("beacon", px, g + H + 0.2, z, 0.4, { tint: [1, 1, 1] });
        // Light on the faces a rider sees coming down, and on the inside edge.
        neonTube(kit, [[px, g + 0.75, z - 0.21], [px, g + H - 0.15, z - 0.21]], "cyan", { r: 0.065, out: UPHILL });
        neonTube(kit, [[px - s * 0.21, g + 0.75, z], [px - s * 0.21, g + H - 0.15, z]], "cyan", { r: 0.05, out: [-s, 0, 0] });
        // The boom, stayed from the top of the mast.
        kit.look(GALV);
        kit.sweep("galv", [[px, h, z + 0.04], [px - s * 3.5, h, z + 0.04]], round(0.042, 8));
        kit.sweep("galv", [[px, g + H - 0.12, z + 0.02], [px - s * 2.7, h + 0.03, z + 0.04]], round(0.012, 5));
        kit.sweep("galv", [[px - s * 0.12, h, z + 0.02], [px - s * 0.34, h, z + 0.04]], bar(0.10, 0.10, 0.02, 0, 0, 1));
        for (let i = 0; i < 3; i++) {
            const a = px - s * (0.9 + i * 0.95), tip = a - s * 0.7;
            neonTube(kit, [[a, h + 1, z - 0.06], [tip, h, z - 0.06], [a, h - 1, z - 0.06]], "pink", { r: 0.07, out: UPHILL });
        }
        if (brand < HOUSE) {
            const w = 2.7, tall = 1.0, foot = h - tall / 2, near = px + s * 0.24, far = px + s * (0.24 + w);
            const lo = Math.min(near, far), hi = Math.max(near, far);
            kit.panel(brand, LOCKUP, [lo, foot, z - 0.012], [w, 0, 0], [0, tall, 0], { room: 0.05, lit: 0.4 });
            kit.panel(brand, LOCKUP, [hi, foot, z + 0.012], [-w, 0, 0], [0, tall, 0], { room: 0.05, lit: 0.4 });
            kit.look(GALV);
            for (const e of [foot, foot + tall]) kit.sweep("galv", [[px + s * 0.1, e, z], [far + s * 0.04, e, z]], round(0.024, 7));
        }
    }
    snowLine(kit, x - half, x + half, z, y, "cyan");
    return kit;
}

/** The jam's drop-in deck, its top at `top`, reaching 6 m up the hill from (x, z). `brand`: who shares its front with us. */
export function deckKit(kit, y, x, z, top, brand = HOUSE, hw = 2.4) {
    // Tread plates on joists; their top is where the plain deck's was.
    kit.look({ tint: [1, 1, 1], rough: 0.45, metal: 0.2 });
    const [r0, r1] = kit.row("tread"), rows = Math.round((2 * hw) / 0.6);
    for (let i = 0; i < rows; i++) {
        const a = x - hw + (2 * hw * i) / rows, b = a + (2 * hw) / rows;
        kit.sheet(1, 1, (p, q, o) => {
            o[0] = p ? b : a; o[1] = top; o[2] = z - 6.2 + 6 * q; o[3] = 0; o[4] = 1; o[5] = 0; o[6] = (6 * q) / 4 + i * 0.37; o[7] = p ? r1 : r0;
        });
    }
    kit.look({ tint: PAINT.dark, rough: 0.6 });
    kit.sweep("painted", [[x, top - 0.02, z - 6.2], [x, top - 0.02, z - 0.2]], bar(hw, 0.012));
    for (let i = 0; i < 6; i++) {
        kit.look(GALV);
        const q = z - 6.1 + i * 1.16;
        kit.sweep("galv", [[x - hw, top - 0.11, q], [x + hw, top - 0.11, q]], bar(0.035, 0.07));
    }
    for (const s of [-1, 1]) {
        const e = x + s * hw;
        for (const dz of [-6, -3, -0.4]) {
            const g = y(e, z + dz);
            if (top - g < 0.2) continue;
            kit.look(GALV).sweep("galv", [[e, g - 0.4, z + dz], [e, top - 0.05, z + dz]], round(0.05, 9), { up: [0, 0, 1], caps: false });
            for (const p of ["foot", "packed"]) kit.put(p, e, g - 0.01, z + dz, seat(y, e, z + dz, dz));
        }
        kit.look(GALV);
        kit.sweep("galv", [[e, top - 0.15, z - 6], [e, y(e, z - 0.4) + 0.15, z - 0.4]], round(0.024, 7));
        kit.look({ tint: PAINT.violet, rough: 0.45, lit: 0.4 });
        kit.sweep("painted", [[e + s * 0.03, top - 0.09, z - 6.2], [e + s * 0.03, top - 0.09, z - 0.2]], bar(0.02, 0.10));
        neonTube(kit, [[e + s * 0.055, top + 0.035, z - 6.2], [e + s * 0.055, top + 0.035, z - 0.2]], "pink", { r: 0.04 });
    }
    // Cloth down the front, under the edge that is dropped in from.
    let f = y(x, z) - 0.15;
    if (brand < HOUSE) {
        // The sponsor along the foot of it, on the snow.
        const tall = 0.84;
        kit.panel(brand, WORDMARK, [x + hw, f, z - 0.17], [-2 * hw, 0, 0], [0, tall, 0], { room: 0.05, lit: 0.4, shift: 0.05 });
        f += tall;
    }
    kit.look({ rough: 0.65, lit: 0.4 });
    kit.sheet(6, 1, (i, j, o) => {
        const [u0, v0, u1, v1] = kit.ware.meta.prints.name;
        o[0] = x + hw - (2 * hw * i) / 6; o[1] = f + (top - 0.2 - f) * j; o[2] = z - 0.17; o[3] = 0; o[4] = 0; o[5] = 1;
        o[6] = u0 + (u1 - u0) * (0.09 + (0.82 * i) / 6); o[7] = v0 + (v1 - v0) * j;
    });
    neonTube(kit, [[x - hw, top + 0.030, z - 0.185], [x + hw, top + 0.030, z - 0.185]], "cyan", { r: 0.04 });
    return kit;
}

/**
 * One panel of the jam's fence: cloth between two posts, a tube along its head.
 * Of six in a row one has our name large, one has it in rows, and four are
 * `brand`'s: three with the name and one in its pattern.
 */
export function fencePanel(kit, y, xa, za, xb, zb, color, i, brand = HOUSE) {
    const l = Math.hypot(xb - xa, zb - za), dx = (xb - xa) / l, dz = (zb - za) / l;
    const ya = y(xa, za), yb = y(xb, zb), nx = dz, nz = -dx, named = i % 3 === 1;
    const [r0, r1] = kit.row("banner"), [u0, v0, u1, v1] = kit.ware.meta.prints.name;
    // Printed over and over with the name, or once and large.
    const tint = i % 3 ? [0.09, 0.035, 0.24] : color === "pink" ? PAINT.pink : [0.03, 0.42, 0.55];
    kit.look(named ? { rough: 0.65, lit: 0.55 } : { tint, rough: 0.65, metal: i % 3 ? 1 : 0, kind: CLOTH, lit: 0.55 });
    // Both sides are seen: the print must read from each, so each has its own.
    const sheet = (s, t0, t1, nt, h0, h1, nh, uv) => {
        kit.sheet(nt, nh, (p, q, o) => {
            const t = t0 + ((t1 - t0) * p) / nt, h = h0 + ((h1 - h0) * q) / nh, belly = Math.sin(Math.PI * t) * Math.sin(Math.PI * h) * 0.045 + 0.004 * s;
            o[0] = xa + (xb - xa) * t + nx * belly; o[2] = za + (zb - za) * t + nz * belly;
            o[1] = ya + (yb - ya) * t - 0.12 + 1.04 * h;
            o[3] = nx * s; o[4] = 0; o[5] = nz * s;
            uv(s > 0 ? t : 1 - t, h, o);
        });
    };
    // Whole names only: as many to a panel as fit, one fewer in the row below,
    // and under that plain cloth for the snow to lie against.
    const n = Math.round(l), a = 0.5 / n, put = (o, u, y) => { o[6] = u; o[7] = r0 + (r1 - r0) * y; };
    const names = (m, h, o) => put(o, (m * n) / 4, 1 - (1 - h) * 1.15), below = (m, h, o) => put(o, (m * n - 0.5) / 4, 1 - (1 - h) * 1.15);
    const plain = (m, h, o) => put(o, (m * n) / 4, 0.01 + 0.31 * h);
    const one = 1 - 0.45 / 1.15, two = 1 - 0.77 / 1.15;
    const sold = brand < HOUSE && i % 6 !== 1 && i % 6 !== 5;
    if (sold) {
        const high = 1.04, names = i % 6 !== 3, h = Math.min(0.60, (l - 0.24) / 6);
        kit.brand(brand, names ? WORDMARK : PATTERN, { lit: 0.55 });
        // Where the snow lies against it there is no lettering; a pattern is one tile high.
        const print = names ? (m, t, o) => { o[6] = ((m - 0.5) * l) / (6 * h) + 0.5; o[7] = (t * high - 0.60) / h + 0.5; }
            : (m, t, o) => { o[6] = (m * l) / (2 * high); o[7] = 0.001 + 0.998 * t; };
        for (const s of [-1, 1]) sheet(s, 0, 1, 6, 0, 1, 2, print);
    }
    for (const s of sold ? [] : [-1, 1]) {
        if (named) {
            // The print's lowest tenth, stretched, is all the snow may cover.
            const big = (m, h, o) => { o[6] = u0 + (u1 - u0) * m; o[7] = v0 + (v1 - v0) * (h > 0.29 ? 0.10 + 0.90 * (h - 0.29) / 0.71 : 0.07 + 0.10 * h); };
            sheet(s, 0, 1, 6, 0.29, 1, 2, big);
            sheet(s, 0, 1, 6, 0, 0.29, 1, big);
            continue;
        }
        sheet(s, 0, 1, 2 * n, one, 1, 1, names);
        sheet(s, a, 1 - a, 2 * n - 2, two, one, 1, below);
        sheet(s, 0, a, 1, two, one, 1, plain);
        sheet(s, 1 - a, 1, 1, two, one, 1, plain);
        sheet(s, 0, 1, 2 * n, 0, two, 1, plain);
    }
    for (const [px, py, pz] of [[xa, ya, za], [xb, yb, zb]]) {
        kit.look(GALV).sweep("galv", [[px, py - 0.4, pz], [px, py + 1.0, pz]], round(0.026, 7), { up: [0, 0, 1] });
    }
    neonTube(kit, [[xa, ya + 0.965, za], [xb, yb + 0.965, zb]], color, { r: 0.034 });
    return kit;
}

/** How each lamp state is lit. */
export const LAMP_OFF = 0, LAMP_RED = BEACON, LAMP_GO = CYAN_TUBE;
