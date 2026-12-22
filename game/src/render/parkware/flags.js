/**
 * Soft dressing, as a snow event has it: feather flags on whippy poles, and low
 * banners staked in the snow. None of it is solid, and it fades out within 4 m of the
 * camera (`Kit.soft`). Where it goes is dressing.js's.
 *
 * A flag is one sheet that reads from both sides. Its uv lie along the name, which
 * runs up the flag: u is how far across from the middle, by the name's height, and
 * v is 0 to 1 along it. The shader puts the badge above.
 */

import { bar, FEATHER, Kit, LOCKUP, PAINT, round, WORDMARK } from "./parkware.js";

/** Of a flag of size 1, m: its height, the cloth's width and foot, and where the pole begins to bend. */
export const FLAG = { TOP: 3.95, W: 0.88, FOOT: 0.55, BEND: 3.0 };
/** Its name: how high its letters are, and where it begins. */
const LETTER = 0.40, FROM = 0.68;

/** How far the bent pole has come over the cloth at height `h`. */
const lean = (h) => {
    const t = Math.min(1, Math.max(0, (h - FLAG.BEND) / (FLAG.TOP - FLAG.BEND)));
    return FLAG.W * (1 - Math.sqrt(1 - t * t));
};

/**
 * A feather flag. Its middle is over (x, z) and it faces up the hill, turned by `yaw`.
 * @param {Kit} kit @param {number} g the ground there
 * @param {{ yaw?: number, size?: number }} [o]
 */
export function featherFlag(kit, x, g, z, brand, { yaw = 0, size = 1 } = {}) {
    // Seen from up the hill the pole is on the left and the cloth flies to the right, +x.
    const c = Math.cos(yaw), s = Math.sin(yaw), W = FLAG.W;
    const at = (a, h, off = 0) => [x + ((a - W / 2) * c + off * s) * size, g + h * size, z + (-(a - W / 2) * s + off * c) * size];
    const was = kit.soft;
    kit.soft = true;
    const path = [at(0, -0.3), at(0, 1.4)], scale = [1, 0.8];
    for (let i = 0; i <= 6; i++) {
        const h = FLAG.BEND + (FLAG.TOP - FLAG.BEND) * Math.sin((i / 6) * Math.PI * 0.5);
        path.push(at(lean(h), h)); scale.push(0.66 - 0.055 * i);
    }
    kit.look({ tint: PAINT.dark, rough: 0.5 });
    kit.sweep("painted", path, round(0.024 * size, 5), { up: [s, 0, c], scale, caps: false });
    kit.brand(brand, FEATHER, { lit: 0.12 });
    const nu = 4, rows = [0, 0.14, 0.28, 0.42, 0.56, 0.70, 0.80, 0.88, 0.94, 0.98, 1];
    kit.sheet(nu, rows.length - 1, (i, j, o) => {
        // Its foot is cut a little up toward the pole's side, its head follows the bend.
        const h0 = FLAG.FOOT + (FLAG.TOP - 0.02 - FLAG.FOOT) * rows[j], l = lean(h0), a = l + ((W - l) * i) / nu;
        const h = h0 - 0.10 * (a / W) * (1 - rows[j]), p = at(a, h);
        o[0] = p[0]; o[1] = p[1]; o[2] = p[2];
        o[3] = -s; o[4] = 0; o[5] = -c;
        o[6] = (a - W / 2) / LETTER; o[7] = (h - FROM) / (6 * LETTER);
        // How freely it moves there.
        kit._mat[3] = Math.round(255 * Math.min(1, (a - l) / W) * (0.55 + 0.45 * rows[j]));
    });
    kit.soft = was;
    return kit;
}

/**
 * A low banner on stakes from (xa, za) to (xb, zb), left to right for who reads its
 * front; both sides are printed.
 */
export function stakedBanner(kit, y, xa, za, xb, zb, brand, { piece = WORDMARK, high = 0.8, clear = 0.14 } = {}) {
    const l = Math.hypot(xb - xa, zb - za), dx = (xb - xa) / l, dz = (zb - za) / l, ya = y(xa, za) + clear, yb = y(xb, zb) + clear;
    for (const s of [1, -1]) {
        const ox = -dz * 0.008 * s, oz = dx * 0.008 * s, o = s > 0 ? [xa - ox, ya, za - oz] : [xb - ox, yb, zb - oz];
        kit.panel(brand, piece, o, [(xb - xa) * s, (yb - ya) * s, (zb - za) * s], [0, high, 0], { room: 0.09, lit: 0.12 });
    }
    kit.look({ tint: PAINT.dark, rough: 0.6 });
    // Stakes at its ends only: one between would cross the name. A cord carries the rest.
    kit.sweep("painted", [[xa, ya + high, za], [xb, yb + high, zb]], round(0.012, 4), { caps: false });
    for (const t of [0, 1]) {
        const px = xa + (xb - xa) * t, pz = za + (zb - za) * t, h = ya + (yb - ya) * t;
        kit.sweep("painted", [[px, h - clear - 0.4, pz], [px, h + high + 0.05, pz]], round(0.022, 5), { up: [0, 0, 1] });
    }
    return kit;
}

/** A pad of a sponsor's cloth round a mast: its name runs up each side. `half` its half width. */
export function brandPad(kit, x, g, z, brand, half, from, to) {
    const H = to - from, h = Math.min(half * 1.3, H / 8), v0 = (H - 7.9 * h) / 2;
    kit.brand(brand, FEATHER, { lit: 0.16 });
    for (const [nx, nz] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        // To the reader's right, who looks along -n.
        const rx = -nz, rz = nx;
        kit._mat[3] = 0;
        kit.sheet(1, 1, (i, j, o) => {
            const a = (i - 0.5) * 2 * half;
            o[0] = x + nx * half + rx * a; o[1] = g + from + H * j; o[2] = z + nz * half + rz * a;
            o[3] = nx; o[4] = 0; o[5] = nz;
            o[6] = a / h; o[7] = (H * j - v0) / (6 * h);
        });
    }
    kit.look({ tint: PAINT.dark, rough: 0.7 });
    kit.sweep("painted", [[x, g + to - 0.004, z], [x, g + to + 0.012, z]], bar(half, half), { up: [0, 0, 1] });
    return kit;
}

/** One cluster of dressing (dressing.js) as it stands on the snow. */
export function dressingKit(d, y) {
    const kit = new Kit(900);
    kit.soft = true;
    for (const f of d.flags) featherFlag(kit, f.x, y(f.x, f.z), f.z, d.brand, f);
    for (const b of d.banners) stakedBanner(kit, y, b.xa, b.za, b.xb, b.zb, d.brand, { piece: b.wide ? WORDMARK : LOCKUP, high: b.high });
    return kit.trim();
}
