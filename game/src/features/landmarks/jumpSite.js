/**
 * What stands on the big jump: neon rails and running lights down the in-run,
 * pointed arches to ride through, two towers with the name strung between
 * them, a lit edge on the lip, and distance boards down the landing. The
 * boards count meters down the hill from the lip, as the card does.
 */

import { JUMP, jumpKicker, laneHalf } from "../../world/reserve.js";
import { bar, Kit, PAINT, round, WORDMARK } from "../../render/parkware/parkware.js";
import { kickerBrand } from "../../render/parkware/sponsors.js";
import { Build, CYAN, DARK, LIME, MAGENTA, STEEL, WHITE } from "./kit.js";

export const JUMP_NAME = "Overshoot";
/** The lip towers: how far out, how tall, and where (m from the top). */
export const TOWER = { U: 157, V: 15.5, H: 44 };
const HOOPS = [30, 62, 94, 126];
const BOARDS = [50, 100, 150, 200, 250, 300, 350, 400];

/** Half-distance between the boards at `mark` meters past the lip. */
const boardV = (mark) => laneHalf(1, JUMP.LIP + mark) + 3.5;

/** Posts a rider can hit: { x, z, r, h (above the snow), what }. */
export function jumpSolids(s) {
    const out = [];
    for (const m of [-1, 1]) {
        out.push({ x: s.x + m * TOWER.V, z: s.z0 + TOWER.U, r: 1.7, h: TOWER.H, what: "Hit a jump tower" });
        for (const u of HOOPS) out.push({ x: s.x + m * hoopHalf(u), z: s.z0 + u, r: 0.3, h: 8, what: "Hit an arch" });
        for (const d of BOARDS) {
            const v = m * (boardV(d) + 1.6);
            out.push({ x: s.x + v, z: s.z0 + JUMP.LIP + d, r: 0.35, h: 6.5, what: "Hit a distance board" });
        }
    }
    return out;
}

/** Light towers for the night (world/night.js), beside the landing and the start. */
export function jumpLamps(s) {
    const out = [];
    let i = 0;
    for (let u = 20; u < JUMP.LEN - 20; u += u < 140 ? 40 : 52) {
        if (Math.abs(u - TOWER.U) < 22) continue;
        const m = i++ % 2 ? 1 : -1;
        const v = m * (u < 172 ? 18 : laneHalf(1, u) + 9);
        out.push({ key: s.key + ":" + u, x: s.x + v, z: s.z0 + u, h: u < 172 ? 11 : 15 });
    }
    return out;
}

function hoopHalf(u) {
    return laneHalf(1, u) + 2.2;
}

/** The middle of the name between the towers, over the snow there, and half its truss, m. */
const NAME_Y = 27, TRUSS = 3.4;

/**
 * The jump's sponsor, hung under the name's truss: cloth, read from both sides.
 * Nobody flies as high as its foot, 20 m over the lip. And a strip of its cloth
 * under every distance board's figure, between the posts that are there already.
 * @param {any} s the site
 * @param {(z: number) => number} y as for `buildJump`
 */
export function jumpBanner(s, y) {
    const kit = new Kit(1200), W = 19.2, H = 3.1, z = s.z0 + TOWER.U, top = y(z) + NAME_Y - TRUSS - 0.45, brand = kickerBrand(jumpKicker(s));
    for (const m of [-1, 1]) kit.panel(brand, WORDMARK, [s.x + (m * W) / 2, top - H, z + m * 0.03], [-m * W, 0, 0], [0, H, 0], { room: 0.03, lit: 0.35 });
    kit.look({ tint: PAINT.steel, rough: 0.5, metal: 0.4 });
    for (const h of [top, top - H]) kit.sweep("galv", [[s.x - W / 2 - 0.1, h, z], [s.x + W / 2 + 0.1, h, z]], round(0.07, 6));
    for (let i = -3; i <= 3; i++) kit.sweep("galv", [[s.x + i * 3.1, top, z], [s.x + i * 3.1, top + 0.45, z]], bar(0.03, 0.03), { up: [0, 0, 1], caps: false });
    // Stays from its corners to the towers.
    for (const m of [-1, 1]) for (const h of [top, top - H]) kit.sweep("galv", [[s.x + (m * W) / 2, h, z], [s.x + m * (TOWER.V - 0.8), h, z]], round(0.03, 4), { caps: false });
    for (const d of BOARDS) {
        const big = d % 100 === 0, h = big ? 3 : 2.1, w = h * 1.45, z = s.z0 + JUMP.LIP + d, foot = y(z) + 2.6 + h / 2 - h * 0.72, tall = big ? 0.86 : 0.62;
        for (const m of [-1, 1]) {
            const x = s.x + m * (boardV(d) + 1.6);
            kit.panel(brand, WORDMARK, [x - w * 0.8, foot - 0.08 - tall, z + 0.1], [w * 1.6, 0, 0], [0, tall, 0], { room: 0.08, lit: 0.45 });
        }
    }
    return kit.trim();
}

/**
 * @param {any} s the site
 * @param {(z: number) => number} y height of its center line at world z
 * @param {number} best the hill record, m
 */
export function buildJump(s, y, best) {
    const b = new Build();
    const at = (u) => s.z0 + u;
    const Y = (u) => y(at(u));
    const k = jumpKicker(s);

    // ---- rails: a tube along each side of the in-run, lights running to the lip
    for (const m of [-1, 1]) {
        for (let u = 2; u < 154; u += 4) {
            const u1 = Math.min(156, u + 4);
            const v0 = m * (laneHalf(1, u) + 0.9), v1 = m * (laneHalf(1, u1) + 0.9);
            b.at(u / 46, 1).neon([s.x + v0, Y(u) + 0.55, at(u)], [s.x + v1, Y(u1) + 0.55, at(u1)], 0.075, MAGENTA);
            if ((u - 2) % 8 === 0) b.at(0, 0).bar([s.x + v0, Y(u) - 0.4, at(u)], [s.x + v0, Y(u) + 0.6, at(u)], 0.045);
        }
        // Chevrons between the rails and the arches, pointing down the hill.
        for (let u = 14; u < 150; u += 8) {
            const v = m * (laneHalf(1, u) + 2.2), g = Y(u) + 0.35;
            if (HOOPS.some((h) => Math.abs(h - u) < 3)) continue;
            b.at(u / 46, 1);
            b.neon([s.x + v, g, at(u + 1.8)], [s.x + v - 0.8, g + 0.1, at(u)], 0.06, CYAN, 5);
            b.neon([s.x + v, g, at(u + 1.8)], [s.x + v + 0.8, g + 0.1, at(u)], 0.06, CYAN, 5);
        }
    }

    // ---- arches: four of them, each taller than the last
    HOOPS.forEach((u, i) => {
        const w = hoopHalf(u), g = Y(u), h = 7 + i * 1.4, peak = h + 4 + i * 0.8;
        for (const [r, c, d] of [[0.13, MAGENTA, 0], [0.07, CYAN, 0.5]]) {
            const p = [[-w - d, g - 0.5], [-w - d, g + h], [0, g + peak + d], [w + d, g + h], [w + d, g - 0.5]];
            b.at(u / 46, 1);
            for (let j = 0; j < 4; j++) b.neon([s.x + p[j][0], p[j][1], at(u)], [s.x + p[j + 1][0], p[j + 1][1], at(u)], r, c, 7);
        }
        b.at(0, 0);
        for (const m of [-1, 1]) {
            b.bar([s.x + m * (w + 0.25), g - 1, at(u) + 0.25], [s.x + m * (w + 0.25), g + h, at(u) + 0.25], 0.14);
            b.bar([s.x + m * (w + 0.25), g + h, at(u) + 0.25], [s.x, g + peak + 0.2, at(u) + 0.25], 0.12);
        }
    });

    // ---- towers: tapering lattice, a tube up every corner, a beacon on top
    const tg = Y(TOWER.U);
    for (const m of [-1, 1]) {
        const cx = s.x + m * TOWER.V, cz = at(TOWER.U), n = 9;
        const half = (t) => 1.7 - 1.05 * t;
        const corner = (t, i) => [cx + (i & 1 ? 1 : -1) * half(t), tg - 1.5 + (TOWER.H + 1.5) * t, cz + (i & 2 ? 1 : -1) * half(t)];
        const RING = [0, 1, 3, 2];
        for (let j = 0; j < n; j++) {
            const t0 = j / n, t1 = (j + 1) / n;
            for (let i = 0; i < 4; i++) {
                const p = RING[i], q = RING[(i + 1) % 4];
                b.at(0, 0).bar(corner(t0, p), corner(t1, p), 0.11);
                b.bar(corner(t0, j % 2 ? p : q), corner(t1, j % 2 ? q : p), 0.06, STEEL, 4);
                b.bar(corner(t1, p), corner(t1, q), 0.06, STEEL, 4);
            }
            // The corner the rider sees from the in-run, lights climbing it.
            for (const i of [m < 0 ? 1 : 0]) b.at(156 / 46 + t0 * 0.9, 1).neon(corner(t0, i), corner(t1, i), 0.1, MAGENTA, 6);
        }
        const top = tg + TOWER.H;
        b.at(0, 0).box(cx, top + 0.3, cz, 0.8, 0.3, 0.8, STEEL);
        b.neon([cx, top + 0.6, cz], [cx, top + 4.2, cz], 0.16, CYAN, 8);
        b.box(cx, top + 0.9, cz, 0.95, 0.12, 0.95, DARK, CYAN);
    }

    // ---- the name, on a truss between the towers
    const sy = tg + NAME_Y, sz = at(TOWER.U);
    b.at(0, 0);
    for (const dy of [-TRUSS, TRUSS]) {
        for (const dz of [-0.4, 0.8]) b.bar([s.x - TOWER.V, sy + dy, sz + dz], [s.x + TOWER.V, sy + dy, sz + dz], 0.09);
        b.neon([s.x - TOWER.V + 1.2, sy + dy, sz - 0.55], [s.x + TOWER.V - 1.2, sy + dy, sz - 0.55], 0.06, CYAN);
    }
    for (let i = -6; i <= 6; i++) {
        b.bar([s.x + i * 2.2, sy - 3.4, sz + 0.8], [s.x + (i + (i % 2 ? 1 : -1) * 0.5) * 2.2, sy + 3.4, sz + 0.8], 0.05, STEEL, 4);
    }
    b.text(JUMP_NAME.toUpperCase(), s.x, sy, sz - 0.6, 4.1, MAGENTA, 0.17);

    // ---- the lip: a lit edge under the takeoff and up both sides of the kicker
    const lipY = Y(JUMP.LIP) + k.H - 0.12, hw = k.W / 2;
    b.neon([s.x - hw, lipY, at(JUMP.LIP) + 0.12], [s.x + hw, lipY, at(JUMP.LIP) + 0.12], 0.1, CYAN, 8);

    // ---- distance boards down both sides of the landing
    for (const d of BOARDS) {
        const u = JUMP.LIP + d, big = d % 100 === 0, h = big ? 3 : 2.1, c = CYAN;
        for (const m of [-1, 1]) {
            const x = s.x + m * (boardV(d) + 1.6), g = Y(u), cy = g + 2.6 + h / 2, w = h * 1.45;
            b.at(0, 0);
            for (const i of [-1, 1]) b.bar([x + i * w * 0.8, g - 0.6, at(u) + 0.2], [x + i * w * 0.8, cy + h * 0.7, at(u) + 0.2], 0.08);
            b.box(x, cy, at(u) + 0.16, w, h * 0.72, 0.06);
            b.text(String(d), x, cy, at(u), h, c, big ? 0.12 : 0.085);
            if (big) for (const i of [-1, 1]) b.neon([x - w, cy + i * h * 0.72, at(u)], [x + w, cy + i * h * 0.72, at(u)], 0.05, c, 5);
        }
    }

    // ---- the record: a lime marker at each end of the painted line
    if (best > 0) {
        const u = JUMP.LIP + best, w = laneHalf(1, u) + 1, g = Y(u);
        for (const m of [-1, 1]) {
            b.at(0, 0).neon([s.x + m * w, g + 0.4, at(u)], [s.x + m * w, g + 3.6, at(u)], 0.09, LIME, 7);
            b.neon([s.x + m * w, g + 3.6, at(u)], [s.x + m * (w - 1.5), g + 3, at(u)], 0.07, LIME, 5);
            b.neon([s.x + m * w, g + 2.4, at(u)], [s.x + m * (w - 1.5), g + 3, at(u)], 0.07, LIME, 5);
        }
    }
    // White lamps over the start gate of the in-run.
    b.at(0, 0);
    for (const m of [-1, 1]) b.box(s.x + m * (laneHalf(1, 2) + 0.9), Y(2) + 1.1, at(2), 0.18, 0.18, 0.18, DARK, WHITE);
    return b;
}
