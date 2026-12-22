/**
 * The machines' shapes, and the kit that draws them.
 *
 * Everything is a thin instance of a template on one copy of the lifts'
 * material (world/lifts.js), so painted steel, fog, the light pool and the
 * night glow match the chairlifts. The vertex color's alpha is the lifts' glow
 * mask: 1 cyan (what can be ridden), 2 a bright magenta lamp, 3 a magenta edge.
 *
 * Every template is in its own frame: origin on the snow (a snowcat), at the
 * skids (the helicopter) or on the cable (a cabin), +z the way it travels.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { whenReady } from "../../core/gpuUtil.js";
import { geo, aabb, seg, tube, apply } from "../../world/lifts.js";

// ------------------------------------------------------------- palette (linear)
const STEEL = [0.16, 0.17, 0.2];
const STEEL_LT = [0.36, 0.38, 0.42];
const RUBBER = [0.035, 0.035, 0.045];
const GLASS = [0.02, 0.03, 0.05];
const VIOLET = [0.26, 0.09, 0.62];
const MAGENTA = [0.95, 0.08, 0.62];
const CYAN = [0.02, 0.8, 0.96];
const INK = [0.05, 0.035, 0.1];
const FROST = [0.8, 0.83, 0.9];
const LAMP = [0.9, 0.85, 0.75];
const CONCRETE = [0.42, 0.42, 0.4];

// ------------------------------------------------------------------- shapes

/** A flat four-sided face, corners in order; normals from the first three. */
function quad(g, a, b, c, d, col, mask = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const base = g.pos.length / 3;
    for (const p of [a, b, c, d]) {
        g.pos.push(p[0], p[1], p[2]);
        g.nrm.push(nx, ny, nz);
        g.col.push(col[0], col[1], col[2], mask);
    }
    g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/**
 * A solid from a side profile: [z, y] points going round it, drawn out to
 * +-half-width, or to a half-width per point. `side` colors the two flanks.
 */
function profile(g, pts, hw, col, side = col) {
    const w = (i) => (Array.isArray(hw) ? hw[i] : hw);
    let area = 0, cz = 0, cy = 0;
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        area += a[0] * b[1] - b[0] * a[1];
        cz += a[0] / pts.length; cy += a[1] / pts.length;
    }
    const order = area > 0 ? 1 : -1;
    for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        const a = pts[i], b = pts[j];
        const A = [-w(i), a[1], a[0]], B = [w(i), a[1], a[0]], C = [w(j), b[1], b[0]], D = [-w(j), b[1], b[0]];
        if (order > 0) quad(g, A, D, C, B, col); else quad(g, A, B, C, D, col);
        for (const s of [-1, 1]) {
            const m = [s * Math.max(w(i), w(j)), cy, cz];
            const p = [s * w(i), a[1], a[0]], q = [s * w(j), b[1], b[0]];
            if ((s > 0) === (order > 0)) quad(g, m, p, q, m, side); else quad(g, m, q, p, m, side);
        }
    }
}

/** The line over a snowcat, [z, y] from its nose to its tail: ramp, cage, roof, cage, ramp. */
export const CAT_LINE = [
    [6.1, 0.05], [5.0, 0.38], [3.9, 0.95], [2.8, 1.62], [1.7, 2.2], [0.7, 2.5],
    [-0.9, 2.5], [-2.0, 2.2], [-3.1, 1.62], [-4.2, 0.95], [-5.3, 0.38], [-6.4, 0.05],
];
/** Half the ramps' width, and the line height below which it is a ramp rather than the cage. */
export const CAT_RAMP = 1.55;
export const CAT_RAMP_TOP = 1.0;
/** A snowcat's solid parts, in its frame. */
export const CAT_BOXES = [
    { x0: -1.95, x1: 1.95, z0: -2.9, z1: 2.9, y0: -1, y1: 1.0 },
    { x0: -1.15, x1: 1.15, z0: -0.9, z1: 1.9, y0: -1, y1: 2.15 },
    { x0: -1.5, x1: 1.5, z0: 2.9, z1: 4.6, y0: -1, y1: 0.55 },
    { x0: -1.5, x1: 1.5, z0: -4.9, z1: -2.9, y0: -1, y1: 0.55 },
];

function catGeo() {
    const g = geo();
    // Tracks: two long loops of rubber with bogie wheels in them.
    for (const s of [-1, 1]) {
        const loop = [[2.5, 0.62], [2.1, 0.96], [-2.1, 0.96], [-2.55, 0.6], [-2.2, 0.1], [-1.9, 0], [1.7, 0], [2.1, 0.12]];
        const x = s * 1.42;
        const at = g.pos.length / 3;
        profile(g, loop, 0.5, RUBBER, [0.06, 0.06, 0.075]);
        for (let i = at * 3; i < g.pos.length; i += 3) g.pos[i] += x;
        for (const z of [-1.55, -0.78, 0, 0.78, 1.5]) tube(g, x + s * 0.44, 0.36, z, x + s * 0.55, 0.36, z, 0.3, 0.3, 10, STEEL_LT, 0, true);
        for (const z of [-2.15, 2.05]) tube(g, x + s * 0.44, 0.56, z, x + s * 0.55, 0.56, z, 0.34, 0.34, 10, VIOLET, 0, true);
        // A cyan line along the guard over each track.
        aabb(g, x, 1.03, -0.05, 0.56, 0.05, 2.2, INK);
        aabb(g, x + s * 0.57, 1.03, -0.05, 0.02, 0.03, 2.2, CYAN, 1);
    }
    // Hull, engine deck behind, cab in front.
    aabb(g, 0, 0.75, 0, 0.92, 0.42, 2.5, INK);
    profile(g, [[-0.85, 1.1], [-2.6, 1.1], [-2.6, 1.42], [-2.2, 1.62], [-0.85, 1.95]], 0.95, VIOLET, VIOLET);
    for (let i = 0; i < 4; i++) aabb(g, 0, 1.36, -2.62, 0.7 - i * 0.02, 0.018, 0.02, STEEL_LT);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) aabb(g, s * 0.955, 1.4, -1.15 - i * 0.2, 0.012, 0.16, 0.06, INK);
    tube(g, 0.62, 1.6, -1.5, 0.62, 2.35, -1.6, 0.07, 0.07, 8, STEEL_LT, 0, true);
    profile(g, [[1.95, 1.1], [1.95, 1.35], [1.35, 2.12], [-0.85, 2.18], [-0.85, 1.1]], 1.02, MAGENTA, MAGENTA);
    // Glass: windshield, doors, back window.
    quad(g, [-0.9, 1.4, 1.93], [0.9, 1.4, 1.93], [0.86, 2.06, 1.42], [-0.86, 2.06, 1.42], GLASS);
    for (const s of [-1, 1]) {
        quad(g, [s * 1.032, 1.38, 1.72], [s * 1.032, 2.04, 1.28], [s * 1.032, 2.06, -0.6], [s * 1.032, 1.38, -0.6], GLASS);
        aabb(g, s * 1.04, 1.72, 0.35, 0.012, 0.34, 0.03, MAGENTA);
        // Mirrors.
        seg(g, s * 1.02, 1.9, 1.5, s * 1.35, 1.95, 1.7, 0.02, 0.02, STEEL);
        aabb(g, s * 1.38, 1.85, 1.7, 0.03, 0.16, 0.1, INK);
    }
    quad(g, [-0.8, 1.5, -0.86], [0.8, 1.5, -0.86], [0.8, 2.04, -0.86], [-0.8, 2.04, -0.86], GLASS);
    // The operator.
    aabb(g, 0.1, 1.6, 0.35, 0.2, 0.24, 0.14, CYAN);
    aabb(g, 0.1, 1.95, 0.36, 0.11, 0.12, 0.11, FROST);
    // Roof lamp bar, headlights on the hull, tail lamps: the lit ones glow at night.
    aabb(g, 0, 2.26, 1.12, 0.92, 0.05, 0.07, INK);
    for (const x of [-0.78, -0.55, 0.55, 0.78]) aabb(g, x, 2.28, 1.2, 0.09, 0.065, 0.03, LAMP);
    for (const x of [-0.7, 0.7]) aabb(g, x, 1.2, 1.97, 0.13, 0.08, 0.03, LAMP);
    for (const x of [-0.85, 0.85]) aabb(g, x, 1.28, -2.62, 0.08, 0.06, 0.02, MAGENTA, 2);
    // The cage: two bars along the line, cyan because they are ridden, on hoops.
    const P = CAT_LINE;
    for (const s of [-1, 1]) {
        for (let i = 2; i < P.length - 3; i++) {
            const [z0, y0] = P[i], [z1, y1] = P[i + 1];
            tube(g, s * 0.3, y0 - 0.05, z0, s * 0.3, y1 - 0.05, z1, 0.055, 0.055, 7, CYAN, 1);
        }
        for (const [z, y] of [[1.7, 2.2], [0.7, 2.5], [-0.9, 2.5], [-2.0, 2.2]]) {
            const foot = z > 1 ? 1.3 : z > -0.85 ? 2.12 : z > -1 ? 2.1 : 1.6;
            if (y - foot > 0.05) tube(g, s * 0.3, y - 0.08, z, s * (z > 1 ? 0.95 : 0.6), foot, z, 0.035, 0.035, 6, STEEL_LT);
        }
        // Struts holding the ramps off the hull.
        tube(g, s * 0.7, 0.75, 2.3, s * 0.9, 0.72, 3.9, 0.07, 0.07, 6, STEEL_LT);
        tube(g, s * 0.7, 0.75, -2.3, s * 0.9, 0.72, -4.2, 0.07, 0.07, 6, STEEL_LT);
    }
    for (const [z, y] of P.slice(2, 10)) seg(g, -0.3, y - 0.06, z, 0.3, y - 0.06, z, 0.03, 0.025, STEEL_LT);
    // The two ramps: the blade in front, the tiller's cover behind.
    ramp(g, P.slice(0, 4), CAT_RAMP, 1);
    ramp(g, P.slice(8).reverse(), CAT_RAMP, -1);
    // Blade wings, and the tiller: a finned drum and its comb behind the tracks.
    for (const s of [-1, 1]) {
        quad(g, [s * CAT_RAMP, 0.02, 4.7], [s * 2.35, 0.02, 4.95], [s * 2.35, 0.78, 4.6], [s * CAT_RAMP, 0.78, 4.2], VIOLET);
        seg(g, s * CAT_RAMP, 0.8, 4.2, s * 2.35, 0.8, 4.6, 0.035, 0.035, MAGENTA, 3);
    }
    tube(g, -2.25, 0.3, -3.5, 2.25, 0.3, -3.5, 0.26, 0.26, 10, STEEL, 0, true);
    for (let i = 0; i < 16; i++) aabb(g, -2.1 + i * 0.28, 0.3, -3.5, 0.03, 0.33, 0.05, STEEL_LT);
    aabb(g, 0, 0.66, -3.45, 2.3, 0.035, 0.42, INK);
    for (const s of [-1, 1]) quad(g, [s * CAT_RAMP, 0.03, -5.0], [s * 2.3, 0.03, -4.6], [s * 2.3, 0.45, -3.8], [s * CAT_RAMP, 0.45, -3.8], RUBBER);
    // The beacon's post, behind the cab, out of the line.
    tube(g, -0.72, 2.1, -0.7, -0.72, 2.32, -0.7, 0.04, 0.04, 6, STEEL_LT);
    tube(g, -0.72, 2.32, -0.7, -0.72, 2.5, -0.7, 0.1, 0.08, 8, MAGENTA, 2, true);
    return g;
}

/** A ramp deck on a profile rising from its toe, with skirts and lit edges. */
function ramp(g, pts, hw, dir) {
    for (let i = 0; i < pts.length - 1; i++) {
        const [z0, y0] = pts[i], [z1, y1] = pts[i + 1];
        const A = [-hw, y0 - 0.02, z0], B = [hw, y0 - 0.02, z0], C = [hw, y1 - 0.02, z1], D = [-hw, y1 - 0.02, z1];
        if (dir > 0) quad(g, A, D, C, B, FROST); else quad(g, A, B, C, D, FROST);
        // Two darker lanes show which way it is ridden.
        for (const s of [-1, 1]) {
            const a = s * 0.62, b = s * 0.78;
            quad(g, [a, y0, z0], [b, y0, z0], [b, y1, z1], [a, y1, z1], VIOLET);
            const y = Math.max(0, y1 - 0.6);
            quad(g, [s * hw, -0.05, z0], [s * hw, y0, z0], [s * hw, y1, z1], [s * hw, y, z1], INK);
            seg(g, s * hw, y0, z0, s * hw, y1, z1, 0.045, 0.04, CYAN, 1);
        }
    }
    const [zt, yt] = pts[pts.length - 1];
    seg(g, -hw, yt, zt, -0.35, yt, zt, 0.04, 0.04, CYAN, 1);
    seg(g, 0.35, yt, zt, hw, yt, zt, 0.04, 0.04, CYAN, 1);
    // The apron: a flap lying on the snow.
    const [z0, y0] = pts[0];
    seg(g, -hw, y0, z0, hw, y0, z0, 0.05, 0.03, CYAN, 1);
}

/** Lugs on both track runs, one spacing apart; the cat slides them by the ground it covers. */
export const LUG = 0.3;
function lugGeo() {
    const g = geo();
    for (const s of [-1, 1]) {
        for (let z = -1.95; z <= 1.75; z += LUG) {
            aabb(g, s * 1.42, 0.98, -z, 0.5, 0.035, 0.035, [0.09, 0.09, 0.11]);
        }
    }
    return g;
}

/** Cabin frame: origin on top of the cable, which the roof deck runs just under. */
export const CABIN = { hw: 1.3, hl: 2.7, deck: -0.12, floor: -2.75 };
export const CABIN_BOXES = [{ x0: -1.25, x1: 1.25, z0: -2.4, z1: 2.4, y0: CABIN.floor - 0.15, y1: CABIN.deck - 0.45 }];

function cabinGeo(col, riders) {
    const g = geo();
    const { hw, hl, deck, floor } = CABIN;
    // The roof: a deck with a slot for the cable, snow on it, edges lit cyan.
    for (const s of [-1, 1]) {
        aabb(g, s * (hw + 0.09) / 2, deck - 0.05, 0, (hw - 0.09) / 2, 0.05, hl, FROST);
        seg(g, s * hw, deck - 0.03, -hl, s * hw, deck - 0.03, hl, 0.045, 0.05, CYAN, 1);
        // The truck: rollers either side of the cable, under the board.
        for (const z of [-1.6, -0.6, 0.6, 1.6]) tube(g, s * 0.075, deck - 0.02, z, s * 0.075, deck - 0.2, z, 0.06, 0.06, 7, RUBBER, 0, true);
    }
    for (const z of [-hl, hl]) {
        seg(g, -hw, deck - 0.03, z, -0.1, deck - 0.03, z, 0.045, 0.05, CYAN, 1);
        seg(g, 0.1, deck - 0.03, z, hw, deck - 0.03, z, 0.045, 0.05, CYAN, 1);
    }
    aabb(g, 0, deck - 0.22, 0, 1.0, 0.07, hl - 0.35, INK);
    // The body: sill, waist, glass all round, belly tapered in.
    const H = deck - 0.29;
    const shell = (y0, y1, x0, z0, x1, z1, c, mask = 0) => {
        const p = (x, y, z) => [x, y, z];
        quad(g, p(-x0, y0, z0), p(x0, y0, z0), p(x1, y1, z1), p(-x1, y1, z1), c, mask);
        quad(g, p(x0, y0, -z0), p(-x0, y0, -z0), p(-x1, y1, -z1), p(x1, y1, -z1), c, mask);
        quad(g, p(x0, y0, z0), p(x0, y0, -z0), p(x1, y1, -z1), p(x1, y1, z1), c, mask);
        quad(g, p(-x0, y0, -z0), p(-x0, y0, z0), p(-x1, y1, z1), p(-x1, y1, -z1), c, mask);
    };
    shell(H - 0.18, H, 1.22, 2.35, 1.16, 2.2, col);
    shell(H - 1.2, H - 0.18, 1.24, 2.4, 1.22, 2.35, GLASS);
    shell(floor + 0.3, H - 1.2, 1.2, 2.3, 1.24, 2.4, col);
    shell(floor, floor + 0.3, 0.95, 1.9, 1.2, 2.3, INK);
    quad(g, [-0.95, floor, -1.9], [0.95, floor, -1.9], [0.95, floor, 1.9], [-0.95, floor, 1.9], INK);
    // Window posts and the doors.
    for (const s of [-1, 1]) {
        for (const z of [-2.38, -0.75, 0, 0.75, 2.38]) seg(g, s * 1.25, H - 1.2, z, s * 1.22, H - 0.18, z * 0.985, 0.045, 0.045, col);
        for (const x of [-0.5, 0.5]) seg(g, x, H - 1.2, s * 2.41, x, H - 0.18, s * 2.36, 0.035, 0.035, col);
        aabb(g, s * 1.23, H - 1.7, 0, 0.02, 0.02, 0.7, FROST);
        // Ski racks.
        for (const z of [-1.4, 1.4]) aabb(g, s * 1.3, H - 1.5, z, 0.06, 0.05, 0.45, STEEL);
        // Passengers at the windows.
        for (const [z, jacket] of riders) {
            aabb(g, s * 0.78, H - 1.05, z * s, 0.2, 0.36, 0.17, jacket);
            aabb(g, s * 0.8, H - 0.58, z * s, 0.11, 0.12, 0.11, FROST);
        }
    }
    // A lit magenta line round the waist.
    for (const s of [-1, 1]) {
        aabb(g, s * 1.25, H - 1.27, 0, 0.02, 0.03, 2.38, MAGENTA, 3);
        aabb(g, 0, H - 1.27, s * 2.4, 1.2, 0.03, 0.02, MAGENTA, 3);
    }
    return g;
}

/** Half the skids' spacing, their half-length, and the main rotor: height over the skids, radius. */
export const SKID = { x: 1.42, z: 2.35 };
export const ROTOR = { y: 3.35, z: 0.1, r: 4.7 };
export const HELI_BOXES = [
    { x0: -0.72, x1: 0.72, z0: -2.0, z1: 2.5, y0: 0.72, y1: 2.6 },
    { x0: -0.2, x1: 0.2, z0: -6.6, z1: -2.0, y0: 1.4, y1: 2.3 },
];

function heliGeo() {
    const g = geo();
    // Fuselage: rings of a rounded box along z.
    const rings = [
        [2.75, 1.25, 0.12, 0.14], [2.5, 1.3, 0.48, 0.42], [1.9, 1.45, 0.72, 0.72], [1.0, 1.62, 0.82, 0.9],
        [-0.4, 1.66, 0.82, 0.92], [-1.5, 1.72, 0.66, 0.74], [-2.3, 1.85, 0.34, 0.38], [-6.1, 2.05, 0.13, 0.15],
    ];
    const N = 12;
    const at = (r, i) => {
        const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const k = (v) => Math.sign(v) * Math.abs(v) ** 0.72;
        return [k(c) * r[2], r[1] + k(s) * r[3], r[0]];
    };
    for (let j = 0; j < rings.length - 1; j++) {
        for (let i = 0; i < N; i++) {
            const mid = ((i + 0.5) / N) * Math.PI * 2;
            // The bubble: glass over the nose and down the sides of the cockpit.
            const glass = j < 3 && Math.sin(mid) > (j < 1 ? -0.3 : -0.1) || j === 3 && Math.abs(Math.sin(mid)) < 0.55 && Math.cos(mid) !== 0;
            const stripe = j >= 3 && Math.abs(Math.sin(mid)) < 0.3;
            quad(g, at(rings[j], i), at(rings[j], i + 1), at(rings[j + 1], i + 1), at(rings[j + 1], i),
                glass ? GLASS : stripe ? MAGENTA : j < 6 ? INK : VIOLET);
        }
    }
    // Engine cowling, mast, exhausts.
    profile(g, [[0.9, 2.5], [0.4, 2.85], [-1.2, 2.85], [-2.0, 2.3], [-1.6, 2.2], [0.9, 2.3]], 0.46, VIOLET);
    for (const s of [-1, 1]) tube(g, s * 0.36, 2.6, -1.1, s * 0.5, 2.62, -1.65, 0.11, 0.13, 8, STEEL_LT);
    tube(g, 0, 2.8, ROTOR.z, 0, ROTOR.y, ROTOR.z, 0.09, 0.07, 8, STEEL_LT);
    // Tail: fin, stabilizer, rotor guard.
    profile(g, [[-5.6, 2.0], [-6.5, 3.05], [-6.95, 3.05], [-6.5, 1.95], [-6.7, 1.35], [-6.4, 1.35]], 0.05, MAGENTA);
    aabb(g, 0, 2.02, -4.9, 0.95, 0.035, 0.24, VIOLET);
    for (const s of [-1, 1]) aabb(g, s * 0.95, 2.05, -4.95, 0.03, 0.24, 0.3, MAGENTA);
    // Skids: cyan along the top, because they are ridden. The nose turns up.
    for (const s of [-1, 1]) {
        const x = s * SKID.x;
        tube(g, x, -0.06, -SKID.z, x, -0.06, SKID.z, 0.06, 0.06, 8, CYAN, 1, true);
        tube(g, x, -0.06, SKID.z, x, 0.1, SKID.z + 0.32, 0.055, 0.045, 8, CYAN, 1, true);
        aabb(g, x, -0.13, 0, 0.04, 0.03, SKID.z - 0.1, STEEL);
        for (const z of [-1.15, 1.2]) {
            tube(g, x, -0.06, z, s * 1.05, 0.62, z, 0.05, 0.05, 7, STEEL_LT);
            tube(g, s * 1.05, 0.62, z, s * 0.3, 0.86, z, 0.05, 0.05, 7, STEEL_LT);
        }
    }
    // The searchlight under the nose, and running lights.
    tube(g, 0, 0.72, 1.75, 0, 0.5, 1.95, 0.1, 0.17, 10, STEEL_LT, 0, true);
    aabb(g, 0, 0.47, 1.98, 0.1, 0.03, 0.1, LAMP);
    aabb(g, 0, 0.7, -0.6, 0.06, 0.06, 0.06, MAGENTA, 2);
    aabb(g, 0, 3.1, -6.78, 0.05, 0.05, 0.05, MAGENTA, 2);
    // The pilot.
    aabb(g, 0.32, 1.5, 1.35, 0.2, 0.28, 0.15, CYAN);
    aabb(g, 0.32, 1.92, 1.38, 0.13, 0.14, 0.13, FROST);
    return g;
}

/** Main rotor about its hub: four blades with lit tips. */
function rotorGeo() {
    const g = geo();
    tube(g, 0, -0.12, 0, 0, 0.12, 0, 0.17, 0.13, 8, STEEL_LT, 0, true);
    for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const r = ROTOR.r;
        quad(g, [c * 0.2 - s * 0.09, 0.02, s * 0.2 + c * 0.09], [c * r - s * 0.13, 0.06, s * r + c * 0.13],
            [c * r + s * 0.13, 0.03, s * r - c * 0.13], [c * 0.2 + s * 0.09, 0, s * 0.2 - c * 0.09], [0.07, 0.07, 0.09]);
        seg(g, c * (r - 0.35), 0.06, s * (r - 0.35), c * r, 0.06, s * r, 0.1, 0.02, MAGENTA, 3);
    }
    return g;
}

/** Tail rotor about its hub, in the plane of the boom. */
function tailGeo() {
    const g = geo();
    tube(g, -0.06, 0, 0, 0.06, 0, 0, 0.07, 0.07, 6, STEEL_LT, 0, true);
    for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        seg(g, 0.05, 0, 0, 0.05, Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.06, 0.012, [0.07, 0.07, 0.09]);
    }
    return g;
}

// ------------------------------------------------------------- gondola line

/** A gondola tower: one pole, a beam each side of it, and thin saddles under the cables that the roofs pass below. */
export function gondolaTowerGeo(g, x, z, gy, yr, half) {
    aabb(g, x, gy, z, 1.2, 0.5, 1.2, CONCRETE);
    tube(g, x, gy - 0.6, z, x, yr + 0.5, z, 0.62, 0.36, 10, STEEL);
    for (let y = gy + 2.2; y < yr - 1.5; y += 2.6) tube(g, x, y, z, x, y + 0.16, z, 0.64 - 0.26 * ((y - gy) / (yr - gy)), 0.64 - 0.26 * ((y - gy) / (yr - gy)), 10, VIOLET);
    const inner = half - CABIN.hw - 0.35;
    for (const s of [-1, 1]) {
        // Deep near the pole, then a tongue a hand thick out over the cabins' roofs.
        profileX(g, [[0, yr - 1.35], [inner, yr - 0.5], [inner, yr - 0.03], [0, yr + 0.35]], x, s, z, 0.32, STEEL);
        aabb(g, x + s * (inner + half + 0.2) / 2, yr - 0.045, z, (half + 0.2 - inner) / 2, 0.018, 0.55, STEEL_LT);
        aabb(g, x + s * (half + 0.2), yr - 0.045, z, 0.02, 0.022, 0.55, MAGENTA, 3);
    }
    aabb(g, x, yr + 0.64, z, 0.13, 0.14, 0.13, MAGENTA, 2);
}

/** A slab from a front profile, [x, y] points measured out from the pole, +-hz deep. */
function profileX(g, pts, x, s, z, hz, col) {
    const n = pts.length;
    for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        quad(g, [x + s * a[0], a[1], z - hz], [x + s * b[0], b[1], z - hz], [x + s * b[0], b[1], z + hz], [x + s * a[0], a[1], z + hz], col);
    }
    for (const e of [-1, 1]) {
        const p = pts.map((q) => [x + s * q[0], q[1], z + e * hz]);
        quad(g, p[0], p[1], p[2], p[3], col);
    }
}

/** Station: a hall on posts, open where the cables run through, a core with the drive wheel between them. */
export const STATION = { hx: 6.4, hz: 6.2, core: 1.5, coreZ: 3.6, cable: 5.6, roof: 9.1 };
export function stationGeo(g, x, z, gy, half) {
    const { hx, hz, core, coreZ, cable, roof } = STATION;
    aabb(g, x, gy + 1.6, z, core, 2.4, coreZ, VIOLET);
    aabb(g, x, gy + 2.7, z, core + 0.02, 0.55, coreZ - 0.5, GLASS);
    aabb(g, x, gy + 2.7, z, core - 0.4, 0.45, coreZ + 0.02, GLASS);
    aabb(g, x, gy + 4.06, z, core + 0.12, 0.07, coreZ + 0.12, MAGENTA, 3);
    const wy = gy + cable;
    tube(g, x, gy + 3.9, z, x, wy + 0.1, z, 0.5, 0.42, 12, STEEL);
    const N = 28;
    for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
        seg(g, x + Math.cos(a0) * half, wy - 0.05, z + Math.sin(a0) * half, x + Math.cos(a1) * half, wy - 0.05, z + Math.sin(a1) * half, 0.06, 0.07, STEEL_LT);
    }
    for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        seg(g, x, wy - 0.05, z, x + Math.cos(a) * half, wy - 0.05, z + Math.sin(a) * half, 0.07, 0.05, STEEL);
    }
    // The hall's roof: high enough over the cable for a rider to slide out under it.
    profile3(g, x, z, gy + roof, hx, hz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        seg(g, x + sx * (hx - 0.3), gy - 0.4, z + sz * (hz - 0.5), x + sx * (hx - 0.3), gy + roof, z + sz * (hz - 0.5), 0.16, 0.16, STEEL);
        seg(g, x + sx * (hx - 0.3), gy + roof - 1.6, z + sz * (hz - 0.5), x + sx * (hx - 1.9), gy + roof, z + sz * (hz - 0.5), 0.08, 0.08, STEEL);
    }
}

function profile3(g, x, z, y, hx, hz) {
    aabb(g, x, y + 0.2, z, hx, 0.2, hz, INK);
    aabb(g, x, y + 0.47, z, hx - 0.1, 0.09, hz - 0.1, FROST);
    for (const s of [-1, 1]) {
        aabb(g, x, y + 0.18, z + s * (hz + 0.02), hx, 0.05, 0.03, CYAN, 1);
        aabb(g, x + s * (hx + 0.02), y + 0.18, z, 0.03, 0.05, hz, MAGENTA, 3);
    }
}

// --------------------------------------------------------------------- kit

const JACKETS = [MAGENTA, CYAN, [0.45, 0.92, 0.08], [1.0, 0.36, 0.04], [0.9, 0.9, 0.92]];

/** The materials and instanced templates. */
export class Kit {
    /** @param {*} game */
    constructor(game) {
        const { scene, lifts, shadows, depthPass, night } = game;
        this.scene = scene;
        this.material = lifts._makeMaterial("machines", true);
        this.lineMaterial = lifts._makeMaterial("gondolaLines", false);
        lifts.extraMaterials.push(this.material, this.lineMaterial);
        night.glowMats.push(this.material, this.lineMaterial);
        this.materials = [this.material, this.lineMaterial];

        const depth = [];
        this._depthMat = (c) => depth[c] || (depth[c] = noCull(new ShaderMaterial(
            "machinesDepth" + c, scene, { vertex: "liftDepth", fragment: "terrainDepth" },
            {
                attributes: ["position"], uniforms: ["world", "lightViewProjection"],
                shaderLanguage: ShaderLanguage.WGSL, defines: ["BOARD_CASCADE " + c],
            }
        )));
        const lineDepth = (c) => noCull(new ShaderMaterial(
            "gondolaLinesDepth" + c, scene, { vertex: "liftDepth", fragment: "terrainDepth" },
            {
                attributes: ["position"], uniforms: ["world", "lightViewProjection"],
                shaderLanguage: ShaderLanguage.WGSL, defines: ["BOARD_CASCADE " + c],
            }
        ));
        const pre = (name, fragment) => noCull(new ShaderMaterial(
            name, scene, { vertex: "liftPrepass", fragment },
            { attributes: ["position"], uniforms: ["world", "viewProjection"], shaderLanguage: ShaderLanguage.WGSL }
        ));
        this._pre = pre("machinesPrepass", "prepassMoving");
        this._shadows = shadows;
        this._depth = depthPass;
        /** @type {Record<string, InstSet>} */
        this.sets = {};
        const add = (name, g, cap) => { this.sets[name] = new InstSet(this, name, g, cap); };
        add("cat", catGeo(), 8);
        add("lugs", lugGeo(), 8);
        add("cabinA", cabinGeo(MAGENTA, [[-1.5, JACKETS[1]], [0.4, JACKETS[2]], [1.7, JACKETS[3]]]), 96);
        add("cabinB", cabinGeo(VIOLET, [[-0.4, JACKETS[0]], [1.4, JACKETS[4]]]), 96);
        add("heli", heliGeo(), 1);
        add("rotor", rotorGeo(), 1);
        add("tail", tailGeo(), 1);

        // Gondola towers, stations and cables: one still mesh, rebuilt when the set in range changes.
        this.line = still(new Mesh("gondolaLines", scene));
        this.line.material = this.lineMaterial;
        apply(this.line, geo());
        shadows.registerCaster(this.line, lineDepth);
        depthPass.registerCaster(this.line, pre("gondolaLinesPrepass", "prepass"));
    }

    begin() {
        for (const k in this.sets) this.sets[k].n = 0;
    }

    end() {
        for (const k in this.sets) this.sets[k].flush();
    }

    async warmUp() {
        const m = this.sets.cat.mesh;
        m.isVisible = true;
        await whenReady(this.material, "machines", [m, true]);
        m.isVisible = false;
        await whenReady(this.lineMaterial, "gondola lines", [this.line, false]);
    }
}

class InstSet {
    constructor(kit, name, g, cap) {
        const m = still(new Mesh("machine_" + name, kit.scene));
        m.material = kit.material;
        apply(m, g);
        this.buf = new Float32Array(16 * cap);
        this.buf[15] = 1; this.buf[13] = -1e4;
        this.cap = cap;
        this.n = 0;
        m.thinInstanceSetBuffer("matrix", this.buf, 16, false);
        m.thinInstanceCount = 1;
        m.isVisible = false;
        this.mesh = m;
        kit._shadows.registerCaster(m, kit._depthMat, 2);
        kit._depth.registerCaster(m, kit._pre);
    }

    /** Room for one more: the index of its matrix in `buf`, or -1. */
    next() {
        return this.n < this.cap ? 16 * this.n++ : -1;
    }

    add(m) {
        const o = this.next();
        if (o >= 0) this.buf.set(m, o);
    }

    flush() {
        this.mesh.isVisible = this.n > 0;
        if (!this.n) return;
        this.mesh.thinInstanceCount = this.n;
        this.mesh.thinInstanceBufferUpdated("matrix");
    }
}

function still(m) {
    m.renderingGroupId = 1;
    m.alwaysSelectAsActiveMesh = true;
    m.doNotSyncBoundingInfo = true;
    m.isPickable = false;
    return m;
}

function noCull(m) {
    m.backFaceCulling = false;
    return m;
}
