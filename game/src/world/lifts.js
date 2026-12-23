/**
 * Chairlifts: lift lines up the endless slope, with grindable haul ropes,
 * solid towers and moving chairs.
 *
 * Placement. Lift lines run straight up the fall line (along Z) on the night
 * pylons' column boundaries (x = 56 k, k != 0), which `pylonAt` never uses:
 * pylons stand at least 8.4 m inside a column, so a line there is never cut by
 * one. Each 1000 m block of a column holds a lift with some probability, 450
 * to 850 m long, plus one fixed lift beside the start. A park feature's ramp
 * spotlight tower that would stand under the line splits the lift and the
 * longest clear stretch is kept. Towers stand every 40 to 70 m on sites clear
 * of every feature's run-in, ramp and landing and of slalom courses; the two
 * ends are terminals with a bull wheel and a hut.
 *
 * Heights. Tower heights are solved per span so the rope's low point stays
 * CLEAR metres above the snow under both ropes (about 6 m mid-span, 9 to 12 m
 * at the towers), with a parabolic sag of 2.2% of the span, which is the
 * shallow-sag limit of a catenary. Heights come from the CPU height mirror, so
 * lifts build only where it covers and rebuild when it moves (as rails do).
 *
 * Cables are rails. Each rope span is a `CableRail` with the park rail
 * contract (dx/dy/dz, length, pointAt), sagging along the curve: pointAt also
 * moves dx/dy/dz to the local tangent, so the controller's gravity and
 * velocity follow the sag. The controller asks `railContact` here through its
 * `railSources` list. Rolling off a span at a tower lands straight on the next
 * one, so a grind can run tower to tower; each span scores as "Cable 50-50" or
 * "Cable Boardslide". Quadratic drag holds a long cable grind near 20 m/s.
 *
 * Chairs are passable. The hanger clamps the rope's outer flank and bends out
 * and down, so the top of the rope stays clear: a grinder rides past a grip
 * with a knock in the pad. Bailing on every chair would end a grind every one
 * or two seconds at chair spacing, and it would drop the rider 6 m into a
 * second bail. Towers and terminals are solid, by the light towers' rule: a
 * hit at 4 m/s or more crashes, slower contact pushes out.
 */

import { barLift, watchers } from "./resort.js";
import { MILL } from "../core/course.js";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import "@babylonjs/core/ShadersWGSL/ShadersInclude/instancesDeclaration";
import "@babylonjs/core/ShadersWGSL/ShadersInclude/instancesVertex";

import { S } from "../core/settings.js";
import { weather } from "../core/weather.js";
import { rumble } from "../core/input.js";
import { whenReady } from "../core/gpuUtil.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import { hash } from "../terrain/park.js";
import { coursesIn } from "./slalom.js";
import { spotFor } from "./night.js";
import { reserveCuts } from "./reserve.js";
import { Hardware, nameTag } from "../render/hardware/hardware.js";
import { sponsorOf } from "../brands/brands.js";
import { People, OUTFITS } from "../render/people/people.js";

import liftVert from "../shaders/lift.vertex.wgsl?raw";
import liftFrag from "../shaders/lift.fragment.wgsl?raw";
import liftDepthVert from "../shaders/liftDepth.vertex.wgsl?raw";
import liftPrepassVert from "../shaders/liftPrepass.vertex.wgsl?raw";

/** Column spacing: must match PX in night.js, whose pylons keep off its boundaries. */
export const COL = 56;
export const BLOCK = 1000;
const P_LIFT = 0.6;
const LEN_MIN = 300;
/** A spotlight tower nearer the line than this splits the lift. */
const SPOT_CLEAR = 5.2;

const GAP_MIN = 40;
const GAP_MAX = 70;
/** Longest span allowed, to carry the line over a feature or a slalom. */
const SPAN_MAX = 160;
/** Rope above the snow at a span's worst point, metres. */
const CLEAR = 6.2;
/** Rope height at a terminal's bull wheel. */
const TERM_H = 5.2;
const H_MIN = 8.5;
const H_MAX = 17;
/** Mid-span sag as a fraction of the span. */
const SAG = 0.022;
const SEGS = 16;
const ROPE_R = 0.045;

/** Haul rope speed (fixed-grip chairlifts run about 2 to 2.5 m/s). */
export const ROPE_V = 2.3;
export const CHAIR_GAP = 24;
/** Chairs drawn within this distance of the camera; per-template capacity. */
const CHAIR_FAR = 340;
const CHAIR_CAP = 160;
/** Towers are drawn to TOWER_FAR; within NEAR their sheaves turn and they carry their number, past MID they are one piece, m. */
const NEAR = 34;
const MID = 100;
const TOWER_FAR = 900;
/** The safety bar's hinge in the chair's frame, and how far it swings up (radians). */
const BAR = { y: -1.83, z: -0.36, up: 1.9 };

/** Where a lift's sponsor is painted: across the slats of a chair's back, four seats wide or two, and round the towers' pads. */
const QUAD = 0, DOUBLE = 1, PAD = 2;
const LIFT_MARKS = [
    { style: QUAD, on: "-z", at: [0, -2.115], out: 0.33, mark: "wordmark", tall: 0.35, ground: [1.17, 0.265] },
    { style: DOUBLE, on: "-z", at: [0, -2.115], out: 0.33, mark: "lockup", tall: 0.36, ground: [0.59, 0.265] },
    { style: PAD, on: "post", at: [0, 1.59], out: 0.47, run: 0.57, mark: "lockup", tall: 0.35, ground: [2, 0.95, 0.01, -0.23] },
];

/** Cable magnetism: lateral reach, window above and below the rope (m), heading (cos). */
const CABLE_REACH = 1.0;
const CABLE_ABOVE = 0.9;
const CABLE_BELOW = 0.7;
const CABLE_ALIGN = 0.55;
/** Quadratic drag on a cable grind (1/m): terminal speed near 20 m/s on the grade. */
const CABLE_DRAG = 0.009;
/** Collision reach around a solid part, as for the light towers. */
const REACH = 0.32;

/**
 * Cable kickers: a built ramp under a rope, a little below a tower, so a rider
 * who hits it straight comes down onto the rope mid-span. Length, height and
 * width of the ramp, and how far below the tower it starts (m).
 */
const RAMP_L = 6.5;
const RAMP_H = 2.4;
const RAMP_W = 3.2;
const RAMP_AFTER = 10;
const RAMP_DECK = [0.7, 0.73, 0.78];

/**
 * "Over" ramps: a built ramp uphill of something solid, that throws the rider
 * over it. Before a lift's terminals and towers here; `rampSources` (the
 * trees) adds the ones before light towers and stands of pines. Length, height
 * and width (m), and how far short of a tower the lip stands.
 */
export const OVER_L = 7.5;
export const OVER_H = 2.6;
export const OVER_W = 4;
export const OVER_GAP = 17;
/** Clear snow an over ramp needs uphill of it, and past the tower to land on. */
export const OVER_RUNIN = 12;
export const OVER_LANDING = 36;
/** A tower needs this much room below the one before it to have a ramp. */
const OVER_SPAN = 45;
/** The board passes this far over the top of a tower. */
const OVER_CLEAR = 1.7;
/** A landing this close above a tower leaves no time to turn away from it (m). */
const OVER_DODGE = 24;
/** No ramp where it would have to throw the rider higher than this over its lip. */
const OVER_RISE = 9;
/** How far from the rider ramps from `rampSources` are built (m). */
const SRC_X = 220;
const SRC_BACK = 120;
const SRC_AHEAD = 380;
/** They are gathered again once the rider has moved this far (m): each change is a rebuild. */
const SRC_STEP = 80;

// ------------------------------------------------------------- palette (linear)
const STEEL = [0.16, 0.17, 0.2];
const STEEL_LT = [0.36, 0.38, 0.42];
const CONCRETE = [0.42, 0.42, 0.4];
const RUBBER = [0.04, 0.04, 0.05];
const ACCENT = [0.26, 0.09, 0.62]; // electric violet, dimmed for paint
const ROPE = [0.12, 0.13, 0.14];
const HUT = [0.16, 0.09, 0.26];
const SNOWCAP = [0.85, 0.88, 0.92];
const GLASS = [0.03, 0.03, 0.05];
/** Seat pads: magenta on quads, cyan on doubles. */
const SEAT_QUAD = [0.95, 0.08, 0.62];
const SEAT_DOUBLE = [0.02, 0.8, 0.96];
const JACKETS = [
    [0.95, 0.08, 0.62], [0.02, 0.8, 0.96], [0.45, 0.92, 0.08], [1.0, 0.36, 0.04], [0.42, 0.14, 0.98], [0.9, 0.9, 0.92],
];
const PANTS = [[0.06, 0.06, 0.07], [0.12, 0.13, 0.16], [0.2, 0.17, 0.12]];
const HELMET = [[0.9, 0.9, 0.92], [0.05, 0.05, 0.06], [0.95, 0.08, 0.62]];

const _tmp = { x: 0, y: 0, z: 0 };
const FLAT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const _m = new Float32Array(FLAT);

let shadersReady = false;
function registerLiftShaders() {
    if (shadersReady) return;
    shadersReady = true;
    ShaderStore.ShadersStoreWGSL.liftVertexShader = liftVert;
    ShaderStore.ShadersStoreWGSL.liftPixelShader = liftFrag;
    ShaderStore.ShadersStoreWGSL.liftDepthVertexShader = liftDepthVert;
    ShaderStore.ShadersStoreWGSL.liftPrepassVertexShader = liftPrepassVert;
}

// ----------------------------------------------------------------- placement


/** Can a tower (or, `wide`, a terminal and its hut) stand at (x, z)? */
export function siteClear(park, x, z, half, wide) {
    const side = wide ? half + 6 : 2.5;
    for (const f of park.featuresIn(x - 25, z - 80, x + 25, z + 80)) {
        const dx = x - f.x, dz = z - f.z;
        const sy = Math.sin(f.yaw), cy = Math.cos(f.yaw);
        const u = dx * sy + dz * cy, v = dx * cy - dz * sy;
        const far = f.L + Math.max(0.8, 0.7 * f.H) + (f.rail ? f.railLen : 0) + 22;
        if (u > -28 && u < far && Math.abs(v) < f.W * 0.5 + side) return false;
    }
    const m = wide ? half + 8 : 5;
    return coursesIn(x - m, z - m, x + m, z + m).length === 0;
}

/** No park feature or slalom near a cable kicker's run-in, ramp or landing. */
function rampClear(park, x, z0, z1) {
    for (const f of park.featuresIn(x - 25, z0 - 80, x + 25, z1 + 80)) {
        const dx = x - f.x, sy = Math.sin(f.yaw), cy = Math.cos(f.yaw);
        for (let z = z0; z <= z1; z += 4) {
            const dz = z - f.z;
            const u = dx * sy + dz * cy, v = dx * cy - dz * sy;
            const far = f.L + Math.max(0.8, 0.7 * f.H) + (f.rail ? f.railLen : 0) + 10;
            if (u > -12 && u < far && Math.abs(v) < f.W * 0.5 + RAMP_W) return false;
        }
    }
    return coursesIn(x - 6, z0, x + 6, z1).length === 0;
}

/**
 * Is a straight strip down the hill clear for an over ramp: no park feature or
 * slalom on it, and no spotlight tower standing in it?
 */
export function overClear(park, x, z0, z1) {
    if (!rampClear(park, x, z0, z1)) return false;
    for (const f of park.featuresIn(x - 30, z0 - 30, x + 30, z1 + 30)) {
        const s = spotFor(f);
        if (Math.abs(s.x - x) < 3.5 && s.z > z0 && s.z < z1) return false;
    }
    return true;
}

/**
 * The lift in column k, block j, or null. Pure placement: no heights, so the
 * same stretch of mountain always has the same lifts.
 */
export function liftAt(k, j, park) {
    if (MILL) return null;
    if (k === 0) return null;
    // Always try for one on each side of the start, in view of it.
    const forced = j === 0 && Math.abs(k) === 1;
    if (!forced && hash(k, j, 71) >= P_LIFT) return null;
    const x = k * COL + (hash(k, j, 72) - 0.5) * 3;
    const quad = forced || hash(k, j, 73) < 0.5;
    const half = quad ? 2.6 : 2.1;
    let z0 = j * BLOCK + 40 + 180 * hash(k, j, 74);
    let z1 = Math.min(z0 + 450 + 400 * hash(k, j, 75), (j + 1) * BLOCK - 40);
    if (forced) { z0 = 0; z1 = 760; }

    // Split at spotlight towers that would stand under the line; keep the
    // longest clear stretch.
    const cuts = [];
    for (const f of park.featuresIn(x - 30, z0 - 30, x + 30, z1 + 30)) {
        const s = spotFor(f);
        if (Math.abs(s.x - x) < SPOT_CLEAR && s.z > z0 - 12 && s.z < z1 + 12) cuts.push(s.z);
    }
    reserveCuts(x, z0, z1, half + 7, cuts);
    cuts.sort((a, b) => a - b);
    let best = [z0, z1], bestLen = -1, a = z0;
    for (const c of [...cuts, Infinity]) {
        const b = Math.min(z1, c - 12);
        if (b - a > bestLen) { bestLen = b - a; best = [a, b]; }
        a = Math.max(a, c + 12);
        if (a >= z1) break;
    }
    [z0, z1] = best;
    if (z1 - z0 < LEN_MIN) return null;

    // Tower sites, top terminal first.
    const sites = [];
    let s0 = null;
    for (let z = z0; z < z0 + 160; z += 4) if (siteClear(park, x, z, half, true)) { s0 = z; break; }
    if (s0 === null) return null;
    sites.push(s0);
    for (let i = 0; i < 40; i++) {
        const last = sites[sites.length - 1];
        const want = last + GAP_MIN + (GAP_MAX - GAP_MIN) * hash(k, j, 80 + i);
        if (want > z1 - 20) {
            // The bottom terminal: at the end if it is clear, else as near it as can be.
            let t = null;
            for (let z = Math.min(z1, last + SPAN_MAX); z > last + 28; z -= 4) {
                if (siteClear(park, x, z, half, true)) { t = z; break; }
            }
            if (t !== null) sites.push(t);
            break;
        }
        // Near the planned spacing if a site is clear; else a longer span
        // (up to SPAN_MAX) over whatever is in the way, a slalom say.
        let got = null;
        for (let d = 0; d <= 21 && got === null; d += 3) {
            for (const z of d ? [want + d, want - d] : [want]) {
                if (z < last + 32 || z > last + GAP_MAX + 6) continue;
                if (siteClear(park, x, z, half, false)) { got = z; break; }
            }
        }
        for (let z = last + GAP_MAX + 9; got === null && z <= last + SPAN_MAX && z < z1 - 20; z += 3) {
            if (siteClear(park, x, z, half, false)) got = z;
        }
        if (got === null) break;
        sites.push(got);
    }
    // The last site becomes the bottom terminal; it must be clear as one.
    while (sites.length > 2 && !siteClear(park, x, sites[sites.length - 1], half, true)) sites.pop();
    if (sites.length < 5 || sites[sites.length - 1] - sites[0] < LEN_MIN) return null;
    const upSide = hash(k, j, 76) < 0.5 ? -1 : 1;
    // Cable kickers under the downhill rope, on ordinary tower-to-tower spans.
    const ramps = [];
    const rx = x - upSide * half;
    for (let i = 1; i < sites.length - 2 && ramps.length < 2; i++) {
        const span = sites[i + 1] - sites[i];
        if (span < GAP_MIN || span > GAP_MAX + 6) continue;
        if (hash(k, j, 120 + i) >= 0.55 && !(ramps.length === 0 && i === sites.length - 3)) continue;
        const z = sites[i] + RAMP_AFTER;
        if (!rampClear(park, rx, z - 10, sites[i + 1])) continue;
        ramps.push({ span: i, x: rx, z });
    }
    // Ramps over the terminals and towers, on the lift's center line.
    const overs = [];
    for (let i = 0; i < sites.length; i++) {
        if (i > 0 && sites[i] - sites[i - 1] < OVER_SPAN) continue;
        const z = sites[i] - OVER_GAP - OVER_L;
        if (overClear(park, x, z - OVER_RUNIN, sites[i] + OVER_LANDING)) overs.push({ site: i, x, z });
    }
    return {
        key: k + "," + j, k, j, x, half, quad, sites, ramps, overs,
        /** Which rope carries chairs uphill: +1 the +x rope, -1 the -x rope. */
        upSide,
        phase: hash(k, j, 78) * CHAIR_GAP,
        /** Ground and rope height per site, from the CPU mirror (NaN until known). */
        g: null, H: null, cpu: -1,
    };
}

// --------------------------------------------------------------- cable rails

/**
 * One rope span as a rail: a polyline along the catenary, evenly spaced in
 * plan. Same contract as the park's `Rail`; `pointAt` also turns dx/dy/dz to
 * the local tangent, so a grind follows the sag.
 */
export class CableRail {
    constructor(xs, ys, zs, lift, span, side) {
        const n = xs.length - 1;
        this.xs = xs; this.ys = ys; this.zs = zs; this.n = n;
        this.lift = lift; this.span = span; this.side = side;
        this.cum = new Float32Array(n + 1);
        for (let i = 0; i < n; i++) {
            this.cum[i + 1] = this.cum[i] + Math.hypot(xs[i + 1] - xs[i], ys[i + 1] - ys[i], zs[i + 1] - zs[i]);
        }
        this.length = this.cum[n];
        this.x0 = xs[0]; this.y0 = ys[0]; this.z0 = zs[0];
        this.x1 = xs[n]; this.y1 = ys[n]; this.z1 = zs[n];
        const hx = this.x1 - this.x0, hz = this.z1 - this.z0;
        /** Plan length, and the horizontal unit direction. */
        this.plan = Math.hypot(hx, hz);
        this.hx = hx / this.plan; this.hz = hz / this.plan;
        this.minX = Math.min(this.x0, this.x1); this.maxX = Math.max(this.x0, this.x1);
        this.minZ = Math.min(this.z0, this.z1); this.maxZ = Math.max(this.z0, this.z1);
        this.styleTag = "Cable";
        this.drag = CABLE_DRAG;
        this.posts = [];
        this._seg = 0;
        this._tangent(0);
    }

    _tangent(i) {
        const l = this.cum[i + 1] - this.cum[i] || 1;
        this.dx = (this.xs[i + 1] - this.xs[i]) / l;
        this.dy = (this.ys[i + 1] - this.ys[i]) / l;
        this.dz = (this.zs[i + 1] - this.zs[i]) / l;
        const hl = Math.hypot(this.dx, this.dz) || 1;
        this.hh = hl;
    }

    pointAt(s, out) {
        let i = Math.min(Math.max(this._seg, 0), this.n - 1);
        while (i > 0 && s < this.cum[i]) i--;
        while (i < this.n - 1 && s > this.cum[i + 1]) i++;
        this._seg = i;
        const l = this.cum[i + 1] - this.cum[i] || 1;
        const f = Math.min(1, Math.max(0, (s - this.cum[i]) / l));
        out.x = this.xs[i] + (this.xs[i + 1] - this.xs[i]) * f;
        out.y = this.ys[i] + (this.ys[i + 1] - this.ys[i]) * f;
        out.z = this.zs[i] + (this.zs[i + 1] - this.zs[i]) * f;
        this._tangent(i);
        return out;
    }

    /** Rope height and arc length at plan distance `a` along the span. */
    at(a) {
        const u = Math.min(this.n, Math.max(0, (a / this.plan) * this.n));
        const i = Math.min(this.n - 1, Math.floor(u));
        const f = u - i;
        _tmp.y = this.ys[i] + (this.ys[i + 1] - this.ys[i]) * f;
        _tmp.s = this.cum[i] + (this.cum[i + 1] - this.cum[i]) * f;
        return _tmp;
    }
}

// ------------------------------------------------------------------ geometry

export function geo() {
    return { pos: [], nrm: [], col: [], idx: [] };
}

function pushV(g, x, y, z, nx, ny, nz, c, a) {
    g.pos.push(x, y, z);
    g.nrm.push(nx, ny, nz);
    g.col.push(c[0], c[1], c[2], a);
}

/** An axis-aligned box: center and half-sizes. */
export function aabb(g, cx, cy, cz, hx, hy, hz, c, a = 0) {
    const faces = [
        [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
        [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [0, 0, -1], [1, 0, 0]],
        [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    const h = [hx, hy, hz];
    for (const [n, u, v] of faces) {
        const base = g.pos.length / 3;
        const ox = cx + n[0] * hx, oy = cy + n[1] * hy, oz = cz + n[2] * hz;
        const su = Math.abs(u[0]) * h[0] + Math.abs(u[1]) * h[1] + Math.abs(u[2]) * h[2];
        const sv = Math.abs(v[0]) * h[0] + Math.abs(v[1]) * h[1] + Math.abs(v[2]) * h[2];
        for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            pushV(g,
                ox + u[0] * su * p + v[0] * sv * q, oy + u[1] * su * p + v[1] * sv * q, oz + u[2] * su * p + v[2] * sv * q,
                n[0], n[1], n[2], c, a);
        }
        g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
}

/** A box along A-B, half-sizes hw (side) and hh (up). */
export function seg(g, ax, ay, az, bx, by, bz, hw, hh, c, a = 0) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
    let sx = -dz, sz = dx;
    let sl = Math.hypot(sx, sz);
    if (sl < 1e-3) { sx = 1; sz = 0; sl = 1; }
    sx /= sl; sz /= sl;
    const ux = dy * sz, uy = dz * sx - dx * sz, uz = -dy * sx;
    const corner = (t, p, q) => [
        (t ? bx : ax) + sx * hw * p + ux * hh * q,
        (t ? by : ay) + uy * hh * q,
        (t ? bz : az) + sz * hw * p + uz * hh * q,
    ];
    const quads = [
        [[0, -1, 1], [1, -1, 1], [1, 1, 1], [0, 1, 1], [ux, uy, uz]],
        [[0, 1, -1], [1, 1, -1], [1, -1, -1], [0, -1, -1], [-ux, -uy, -uz]],
        [[0, 1, 1], [1, 1, 1], [1, 1, -1], [0, 1, -1], [sx, 0, sz]],
        [[0, -1, -1], [1, -1, -1], [1, -1, 1], [0, -1, 1], [-sx, 0, -sz]],
        [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1], [dx, dy, dz]],
        [[0, -1, 1], [0, 1, 1], [0, 1, -1], [0, -1, -1], [-dx, -dy, -dz]],
    ];
    for (const q of quads) {
        const n = q[4];
        const base = g.pos.length / 3;
        for (let i = 0; i < 4; i++) {
            const p = corner(...q[i]);
            pushV(g, p[0], p[1], p[2], n[0], n[1], n[2], c, a);
        }
        g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
}

/** A round tube A-B, radius r0 at A and r1 at B, smooth sides, optional caps. */
export function tube(g, ax, ay, az, bx, by, bz, r0, r1, sides, c, a = 0, caps = false) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
    // Two unit vectors across the axis.
    let ex, ey, ez;
    if (Math.abs(dy) < 0.9) { ex = -dz; ey = 0; ez = dx; } else { ex = 1; ey = 0; ez = 0; }
    const el = Math.hypot(ex, ey, ez);
    ex /= el; ey /= el; ez /= el;
    const fx = dy * ez - dz * ey, fy = dz * ex - dx * ez, fz = dx * ey - dy * ex;
    const base = g.pos.length / 3;
    for (let i = 0; i <= sides; i++) {
        const t = (i / sides) * Math.PI * 2;
        const cs = Math.cos(t), sn = Math.sin(t);
        const nx = ex * cs + fx * sn, ny = ey * cs + fy * sn, nz = ez * cs + fz * sn;
        pushV(g, ax + nx * r0, ay + ny * r0, az + nz * r0, nx, ny, nz, c, a);
        pushV(g, bx + nx * r1, by + ny * r1, bz + nz * r1, nx, ny, nz, c, a);
    }
    for (let i = 0; i < sides; i++) {
        const k = base + i * 2;
        g.idx.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
    if (!caps) return;
    for (const [px, py, pz, r, s] of [[ax, ay, az, r0, -1], [bx, by, bz, r1, 1]]) {
        const c0 = g.pos.length / 3;
        pushV(g, px, py, pz, dx * s, dy * s, dz * s, c, a);
        for (let i = 0; i <= sides; i++) {
            const t = (i / sides) * Math.PI * 2;
            const cs = Math.cos(t), sn = Math.sin(t);
            pushV(g, px + (ex * cs + fx * sn) * r, py + (ey * cs + fy * sn) * r, pz + (ez * cs + fz * sn) * r,
                dx * s, dy * s, dz * s, c, a);
        }
        for (let i = 0; i < sides; i++) {
            g.idx.push(c0, c0 + 1 + i, c0 + 2 + i);
        }
    }
}

/** The growing arrays of `geo()` as typed arrays, to cache. */
function packGeo(g) {
    return {
        pos: new Float32Array(g.pos), nrm: new Float32Array(g.nrm),
        col: new Float32Array(g.col), idx: new Uint32Array(g.idx),
    };
}

// Rope meshes contain only uncapped hexagonal tubes. Allocate once at
// the exact vertex count. Index topology and vertex order match tube().
const ropeRing = Array.from({length: 7}, (_, i) => {
    const t = (i / 6) * Math.PI * 2;
    return [Math.cos(t), Math.sin(t)];
});
function ropeMesh(L) {
    let segments = 0;
    for (let i = 0; i < L.H.length; i++) {
        if (Number.isNaN(L.H[i])) continue;
        if (!i || i === L.H.length - 1) segments += 28;
        if (i && !Number.isNaN(L.H[i - 1])) segments += 2 * SEGS;
    }
    const n = segments * 14;
    return { pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), col: new Float32Array(n * 4),
        idx: new Uint32Array(segments * 36), vertices: 0, indices: 0 };
}

function ropeSegment(g, ax, ay, az, bx, by, bz) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const length = Math.hypot(dx, dy, dz) || 1;
    dx /= length; dy /= length; dz /= length;
    let ex = Math.abs(dy) < 0.9 ? -dz : 1, ez = Math.abs(dy) < 0.9 ? dx : 0;
    const el = Math.hypot(ex, 0, ez);
    ex /= el; ez /= el;
    const fx = dy * ez, fy = dz * ex - dx * ez, fz = -dy * ex;
    const { pos, nrm, col, idx } = g;
    let k = g.indices;
    for (let i = 0; i <= 6; i++) {
        const cs = ropeRing[i][0], sn = ropeRing[i][1];
        const nx = ex * cs + fx * sn, ny = fy * sn, nz = ez * cs + fz * sn;
        const v = g.vertices, p = v * 3, c = v * 4;
        pos[p] = ax + nx * ROPE_R; pos[p+1] = ay + ny * ROPE_R; pos[p+2] = az + nz * ROPE_R;
        pos[p+3] = bx + nx * ROPE_R; pos[p+4] = by + ny * ROPE_R; pos[p+5] = bz + nz * ROPE_R;
        nrm[p] = nrm[p+3] = nx; nrm[p+1] = nrm[p+4] = ny; nrm[p+2] = nrm[p+5] = nz;
        col[c] = col[c+4] = ROPE[0]; col[c+1] = col[c+5] = ROPE[1]; col[c+2] = col[c+6] = ROPE[2];
        if (i < 6) {
            idx[k++] = v; idx[k++] = v+1; idx[k++] = v+3;
            idx[k++] = v; idx[k++] = v+3; idx[k++] = v+2;
        }
        g.vertices += 2;
    }
    g.indices = k;
}

/** The haul rope round a terminal's bull wheel. */
function wheelRope(g, L, z, gy) {
    const { x, half } = L;
    const wy = gy + TERM_H - ROPE_R;
    const N = 28;
    for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
        ropeSegment(g, x + Math.cos(a0) * half, wy, z + Math.sin(a0) * half, x + Math.cos(a1) * half, wy, z + Math.sin(a1) * half);
    }
}

// --------------------------------------------------------------------- Lifts

export class Lifts {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../terrain/terrain.js").Terrain} terrain
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     */
    constructor(scene, sky, terrain, shadows) {
        registerLiftShaders();
        this.scene = scene;
        this.sky = sky;
        this.terrain = terrain;
        this.hf = terrain.heightfield;
        this.park = terrain.heightfield.park;
        /** Placement cache by "k,j" (null for an empty slot). */
        this._defs = new Map();
        /** Lifts near the rider, by key. */
        this.active = new Map();
        /** Every built rope span, both sides: the controller grinds these. */
        this.rails = [];
        /** Solid parts: { c: true, x, z, r, y0, y1, what } or { x0, x1, z0, z1, y0, y1, what }. */
        this.solids = [];
        /**
         * More over ramps, from other systems: objects with
         * `overRamps(x0, z0, x1, z1)` returning { key, x, z, over: [{ x, z, h }] },
         * h the height over the snow the board must pass at.
         */
        this.rampSources = [];
        this._srcRamps = new Map();
        this._srcX = this._srcZ = NaN;
        this.time = 0;
        /** A chair someone hangs from: { L, c, tilt }, tilt its extra swing (radians). */
        this.hung = null;
        this._cpuVersion = -1;
        this._dirty = true;
        this._tickZ = NaN;

        this.material = this._makeMaterial("lifts", false);
        this.chairMaterial = this._makeMaterial("liftChairs", true);
        /** Other materials made with _makeMaterial (the Drifthound's), fed the same uniforms. */
        this.extraMaterials = [];

        this.mesh = new Mesh("lifts", scene);
        this.mesh.renderingGroupId = 1;
        this.mesh.alwaysSelectAsActiveMesh = true;
        this.mesh.doNotSyncBoundingInfo = true;
        this.mesh.material = this.material;
        apply(this.mesh, geo());

        // Chairs, towers and terminals: models, with levels of detail.
        const hw = this.hardware = new Hardware("lift", { scene, sky, shadows, lifts: this });
        hw.marked({ decals: LIFT_MARKS });
        const still = { moving: false, cascades: 3 }, padded = { ...still, marked: true };
        const of = (name, near, mid, far, cap, o) => hw.set([[name + near[0], near[1]], [name + mid[0], mid[1]], [name + far[0], far[1]]], cap, o);
        const seat = (n) => ({
            chair: of("chair" + n, ["a", 13], ["b", 48], ["c", CHAIR_FAR], CHAIR_CAP, { marked: true }),
            bar: hw.set([[`bar${n}a`, 13], [`bar${n}b`, 90]], 48),
        });
        this._quads = seat(4);
        this._doubles = seat(2);
        // A tower near by is its parts; farther off a mast and a head; then one piece.
        this._base = hw.set([["base0", NEAR]], 16, padded);
        this._pole = hw.set([["pole0", NEAR]], 16, still);
        this._arm = hw.set([["arm0", NEAR]], 16, still);
        this._train = hw.set([["train0", NEAR]], 32, still);
        this._sheave = hw.set([["sheave", NEAR]], 128, { cascades: 1 });
        this._digits = Array.from({ length: 10 }, (_, i) => hw.set([["n" + i, NEAR]], 16, { shadow: false, prepass: false }));
        this._mast = hw.set([["mast1", MID]], 64, { ...padded, from: NEAR });
        this._head = hw.set([["head1", MID]], 64, { ...still, from: NEAR });
        this._tower = hw.set([["tower2", TOWER_FAR]], 256, { ...padded, from: MID });
        this._drive = hw.set([["drive0", NEAR]], 4, still);
        this._canopy = hw.set([["canopy0", NEAR]], 4, still);
        this._term = hw.set([["term1", MID], ["term2", TOWER_FAR]], 32, { ...still, from: NEAR });
        this._bull = hw.set([["bull0", NEAR], ["bull1", MID]], 16, { cascades: 3 });
        this._hut = of("hut", ["0", 26], ["1", MID], ["2", TOWER_FAR], 32, still);
        this._hutGlass = hw.set([["hglass", MID]], 16, { glass: true });
        /** Towers and terminals standing: place, snow and rope heights, number. */
        this._stands = [];

        // Passengers (render/people/loads.js): two loads for a quad and two for a
        // double, each with two casts in the same seats.
        const people = this.people = new People({ scene, sky, shadows });
        this.extraMaterials.push(people.material);
        hw.materials.push(people.material);
        const load = (name) => ["a", "b"].map((cast) => people.on(hw, name + cast, [14, 50, CHAIR_FAR], CHAIR_CAP));
        this._quads.loads = [load("q0"), load("q1")];
        this._doubles.loads = [load("d0"), load("d1")];
        this._visitors = ["jamPockets", MILL ? "jamShout" : "jamFolded"].map(name =>
            people.on(hw, name, [13, 85], 16));
        this._operator = people.on(hw, "hut", [9, 45], 16, still);

        const depthMat = (c) => noCull(new ShaderMaterial(
            "liftsDepth" + c, scene, { vertex: "liftDepth", fragment: "terrainDepth" },
            {
                attributes: ["position"],
                uniforms: ["world", "lightViewProjection"],
                shaderLanguage: ShaderLanguage.WGSL,
                defines: ["BOARD_CASCADE " + c],
            }
        ));
        shadows.registerCaster(this.mesh, depthMat);
    }

    _makeMaterial(name, chairs) {
        const m = new ShaderMaterial(
            name, this.scene, { vertex: "lift", fragment: "lift" },
            {
                attributes: ["position", "normal", "color"],
                uniforms: [
                    "world", "viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR", "ambientIntensity",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                    "glow", "glowColor", "beaconColor",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                samplers: ["skyLUT"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        // Geometry is emitted with one winding, and the chairs are mirrored
        // per lift side: draw both faces of everything.
        m.backFaceCulling = false;
        m.setTexture("skyLUT", this.sky.lut);
        m.setColor3("glowColor", new Color3(0.1, 0.9, 1.0));
        m.setColor3("beaconColor", new Color3(1.0, 0.1, 0.62));
        m.setFloat("glow", 0);
        return m;
    }

    /** @param {import("../render/depthPass.js").DepthPass} depth */
    registerPrepass(depth) {
        const make = (fragment = "prepass") => noCull(new ShaderMaterial(
            "liftsPrepass", this.scene, { vertex: "liftPrepass", fragment },
            {
                attributes: ["position"],
                uniforms: ["world", "viewProjection"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        ));
        depth.registerCaster(this.mesh, make());
        this.hardware.registerPrepass(depth);
    }

    async warmUp() {
        await whenReady(this.material, "lifts", [this.mesh, false]);
        await this.hardware.warmUp();
    }

    _def(k, j) {
        const key = k + "," + j;
        if (!this._defs.has(key)) {
            if (this._defs.size > 600) this._defs.clear();
            const L = liftAt(k, j, this.park);
            if (L) L.brand = sponsorOf("lift", [k, j]);
            this._defs.set(key, L);
        }
        return this._defs.get(key);
    }

    /**
     * @param {number} dt
     * @param {import("@babylonjs/core/Cameras/camera").Camera} camera
     * @param {import("../character/controller.js").CharacterController} ch
     * @param {*} rig
     */
    update(dt, camera, ch, rig) {
        this.time += dt;
        const p = ch.position;
        const hf = this.hf;
        if (hf.cpuVersion !== this._cpuVersion) {
            this._cpuVersion = hf.cpuVersion;
            for (const L of this.active.values()) L.cpu = -1;
            this._dirty = true;
        }
        // Lifts whose line passes within reach of the rider.
        const keep = new Set();
        const k0 = Math.floor((p.x - 420) / COL), k1 = Math.ceil((p.x + 420) / COL);
        const j0 = Math.floor((p.z - 400) / BLOCK), j1 = Math.floor((p.z + 600) / BLOCK);
        for (let j = j0; j <= j1; j++) {
            for (let k = k0; k <= k1; k++) {
                const L = this._def(k, j);
                if (!L) continue;
                const s = L.sites;
                if (s[s.length - 1] < p.z - 400 || s[0] > p.z + 600) continue;
                keep.add(L.key);
                if (!this.active.has(L.key)) {
                    this.active.set(L.key, L);
                    L.cpu = -1;
                    this._dirty = true;
                }
            }
        }
        for (const key of this.active.keys()) {
            if (!keep.has(key)) {
                this.active.delete(key);
                this._dirty = true;
            }
        }
        if (!(Math.abs(p.x - this._srcX) < SRC_STEP && Math.abs(p.z - this._srcZ) < SRC_STEP)) this._gatherRamps(p);
        if (this._dirty) {
            this._dirty = false;
            // Rope heights are measured from the bare hill: with the built
            // ramps left in, a ramp under a rope would raise it on a re-solve.
            this.park.setBuilt([]);
            for (const L of this.active.values()) if (L.cpu !== this._cpuVersion) this._solve(L);
            this._rebuild();
        }
        this.hardware.begin(camera);
        this._chairs(dt, camera.position, ch, rig);
        this._towers();
        if (MILL) {
            for (let i = 0; i < watchers.length; i++) {
                const { x, z, side } = watchers[i];
                // Follow the rider across the bend without turning all the way around.
                const turn = Math.max(-.9, Math.min(.9, (p.z - z) / 20));
                this._visitor(x, z, -side * (Math.PI / 2 - turn), i);
            }
        }
        this.hardware.end();
        this.people.syncMotion(this.time);

        const sky = this.sky;
        for (const m of [this.material, this.chairMaterial, ...this.extraMaterials]) {
            m.setVector3("cameraPos", camera.position);
            m.setVector3("sunDir", sky.sunDir);
            m.setColor3("sunRadiance", sky.sunRadiance);
            m.setArray4("shR", sky.sh);
            m.setFloat("ambientIntensity", S.ambientIntensity);
            m.setFloat("fogDensity", S.fogDensity * weather.fogScale);
            m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
            m.setFloat("fogStart", S.fogStart * weather.fogStartScale);
            m.setFloat("aerialStrength", S.aerialStrength);
        }
    }

    _visitor(x, z, yaw, id) {
        const d = this.hardware.distance(x, z);
        if (d >= 85 || !this.hf.covers(x, z, 2)) return;
        const cast = this._visitors[id & 1];
        cast.stand(d, x, this.terrain.heightAt(x, z) - .04, z, 1, 1, 1, Math.cos(yaw), -Math.sin(yaw));
        cast.mark(Math.floor(hash(id, 0, 99) * OUTFITS), id * 1.7);
    }

    /** The over ramps other systems place near the rider. */
    _gatherRamps(p) {
        this._srcX = p.x;
        this._srcZ = p.z;
        const keep = new Set();
        for (const src of this.rampSources) {
            for (const r of src.overRamps(p.x - SRC_X, p.z - SRC_BACK, p.x + SRC_X, p.z + SRC_AHEAD)) {
                keep.add(r.key);
                if (this._srcRamps.has(r.key)) continue;
                this._srcRamps.set(r.key, { ...r, _sig: "", _geo: null });
                this._dirty = true;
            }
        }
        for (const key of this._srcRamps.keys()) {
            if (!keep.has(key)) { this._srcRamps.delete(key); this._dirty = true; }
        }
    }

    /**
     * The kicker for an over ramp at (x, z) that must pass above `over`
     * ({ z, y } in world heights), or null where the CPU mirror does not cover
     * it or the throw would be too high.
     */
    _overKicker(x, z, over, after = null) {
        const hf = this.hf;
        if (!hf.covers(x, z - 2, 6) || !hf.covers(x, z + OVER_L + 4, 6)) return null;
        const lip = hf.baseAt(x, z + OVER_L) + OVER_H;
        if (over.some((o) => !(o.y - lip < OVER_RISE))) return null;
        return { built: true, rail: false, pipe: false, x, z, yaw: 0, L: OVER_L, H: OVER_H, W: OVER_W, railLen: 0, over, after };
    }

    /** Ground and tower heights for one lift, where the CPU mirror covers it. */
    _solve(L) {
        L.cpu = this._cpuVersion;
        const hf = this.hf, t = this.terrain;
        const { x, half, sites } = L;
        const n = sites.length;
        const covered = (z) => hf.covers(x - half - 1, z, 6) && hf.covers(x + half + 1, z, 6);
        L.g = sites.map((z) => (covered(z) ? t.heightAt(x, z) : NaN));
        // Per span: the equal raise of both ends that keeps CLEAR under both ropes.
        const need = [];
        for (let i = 0; i < n - 1; i++) {
            const g0 = L.g[i], g1 = L.g[i + 1];
            if (Number.isNaN(g0) || Number.isNaN(g1)) { need.push(NaN); continue; }
            const za = sites[i], zb = sites[i + 1], span = zb - za;
            const term0 = i === 0, term1 = i + 1 === n - 1;
            let m = -Infinity;
            for (let s = 1; s < SEGS; s++) {
                const f = s / SEGS;
                const z = za + span * f;
                if (!covered(z)) { m = NaN; break; }
                // Next to a terminal the rope comes down to the wheel by design.
                if ((term0 && f < 0.3) || (term1 && f > 0.7)) continue;
                const gr = Math.max(t.heightAt(x - half, z), t.heightAt(x + half, z));
                const sag = 4 * SAG * span * f * (1 - f);
                let clear = CLEAR;
                if (term0) clear = Math.min(clear, 3.8 + (CLEAR - 3.8) * Math.min(1, f * 1.5));
                if (term1) clear = Math.min(clear, 3.8 + (CLEAR - 3.8) * Math.min(1, (1 - f) * 1.5));
                const want = gr + clear + sag;
                let h;
                if (term0) h = (want - (1 - f) * (g0 + TERM_H) - f * g1) / f;
                else if (term1) h = (want - f * (g1 + TERM_H) - (1 - f) * g0) / (1 - f);
                else h = want - (g0 + (g1 - g0) * f);
                m = Math.max(m, h);
            }
            need.push(m);
        }
        L.H = sites.map((_, i) => {
            if (i === 0 || i === n - 1) return Number.isNaN(L.g[i]) ? NaN : TERM_H;
            const a = need[i - 1], b = need[i];
            if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
            return Math.min(H_MAX, Math.max(H_MIN, a, b));
        });
    }

    /** Rope-top height of span i at fraction f. */
    _ropeY(L, i, f) {
        const ya = L.g[i] + L.H[i], yb = L.g[i + 1] + L.H[i + 1];
        const span = L.sites[i + 1] - L.sites[i];
        return ya + (yb - ya) * f - 4 * SAG * span * f * (1 - f);
    }

    _rebuild() {
        this.rails = [];
        this.solids = [];
        this._stands.length = 0;
        const parts = [];
        const built = [];
        for (const L of this.active.values()) {
            // Geometry is cached per lift and only rebuilt when its heights
            // change: a moved mirror re-reads the same heights, so most
            // rebuilds just splice the cached arrays together.
            // Cable kickers drawn and solid this time: where the CPU mirror covers them.
            const ramps = L.ramps.filter((r) =>
                this.hf.covers(r.x, r.z - 2, 6) && this.hf.covers(r.x, r.z + RAMP_L + 4, 6) &&
                !Number.isNaN(L.H[r.span]) && !Number.isNaN(L.H[r.span + 1]));
            const overs = [];
            const tops = L.sites.map((z, i) => ({
                from: z - OVER_DODGE, z,
                y: L.g[i] + L.H[i] + (i === 0 || i === L.sites.length - 1 ? 1.5 : 0) + OVER_CLEAR,
            }));
            for (const o of L.overs) {
                if (Number.isNaN(L.H[o.site])) continue;
                const k = this._overKicker(o.x, o.z, [tops[o.site]],
                    tops.slice(o.site + 1, o.site + 4).filter((t) => !Number.isNaN(t.y)));
                if (k) overs.push(k);
            }
            const sig = L.H.map((h, i) => (Number.isNaN(h) ? "x" : (L.g[i] + h).toFixed(2))).join(" ") +
                " r" + ramps.map((r) => r.span).join(",") + " o" + overs.map((k) => k.z.toFixed(1)).join(",");
            const fresh = L._sig !== sig;
            if (fresh) L._sig = sig;
            const g = fresh ? ropeMesh(L) : null;
            const { x, half, sites } = L;
            const n = sites.length;
            for (let i = 0; i < n; i++) {
                if (Number.isNaN(L.H[i])) continue;
                const z = sites[i], gy = L.g[i];
                if (i === 0 || i === n - 1) {
                    if (g) wheelRope(g, L, z, gy);
                    this._stands.push({ L, i, x, z, gy, yr: gy + TERM_H, half, end: i === 0 ? 1 : -1 });
                    this.solids.push({ c: true, x, z, r: 0.62, y0: gy - 1, y1: gy + TERM_H + 1.5, what: "Hit a lift terminal" });
                    const hx = x + L.upSide * (half + 3.4), hz = z + (i === 0 ? 2 : -2);
                    this.solids.push({
                        x0: hx - 1.5, x1: hx + 1.5, z0: hz - 1.6, z1: hz + 1.6, y0: gy - 1, y1: gy + 2.9,
                        what: "Hit the lift hut",
                    });
                } else {
                    const yr = gy + L.H[i];
                    this._stands.push({ L, i, x, z, gy, yr, half, end: 0 });
                    this.solids.push({ c: true, x, z, r: 0.42, y0: gy - 1, y1: yr - 0.6, what: "Hit a lift tower" });
                    this.solids.push({
                        x0: x - half - 0.55, x1: x + half + 0.55, z0: z - 0.17, z1: z + 0.17,
                        y0: yr - 0.97, y1: yr - 0.4, what: "Hit a lift tower",
                    });
                }
            }
            // Rope spans, both sides: drawn, and grindable.
            for (let i = 0; i < n - 1; i++) {
                if (Number.isNaN(L.H[i]) || Number.isNaN(L.H[i + 1])) continue;
                const za = sites[i], zb = sites[i + 1];
                for (const side of [-1, 1]) {
                    const rx = x + side * half;
                    const xs = [], ys = [], zs = [];
                    for (let s = 0; s <= SEGS; s++) {
                        const f = s / SEGS;
                        xs.push(rx); ys.push(this._ropeY(L, i, f)); zs.push(za + (zb - za) * f);
                    }
                    if (g) {
                        for (let s = 0; s < SEGS; s++) {
                            ropeSegment(g, xs[s], ys[s] - ROPE_R, zs[s], xs[s + 1], ys[s + 1] - ROPE_R, zs[s + 1]);
                        }
                    }
                    this.rails.push(new CableRail(xs, ys, zs, L, i, side));
                }
            }
            // Cable kickers.
            for (const r of ramps) {
                // Aim the throw 1.4 m over the rope, 16 m past the lip.
                const za = sites[r.span], zb = sites[r.span + 1];
                const f = Math.min(0.92, (r.z + RAMP_L + 16 - za) / (zb - za));
                const k = {
                    built: true, rail: false, pipe: false, x: r.x, z: r.z, yaw: 0,
                    L: RAMP_L, H: RAMP_H, W: RAMP_W, railLen: 0, apex: this._ropeY(L, r.span, f) + 1.4,
                };
                built.push(k);
                if (g) this._rampGeo(g, k);
            }
            for (const k of overs) {
                built.push(k);
                if (g) this._rampGeo(g, k, SEAT_QUAD, 7);
            }
            if (g) L._geo = g;
            parts.push(L._geo);
        }
        // Over ramps from the other systems, each cached the same way.
        for (const r of this._srcRamps.values()) {
            if (r.over.some((o) => !this.hf.covers(o.x, o.z, 4))) continue;
            const k = this._overKicker(r.x, r.z, r.over.map((o) => ({ z: o.z, y: this.hf.baseAt(o.x, o.z) + o.h })));
            if (!k) continue;
            built.push(k);
            const sig = this.hf.baseAt(k.x, k.z).toFixed(2) + " " + this.hf.baseAt(k.x, k.z + k.L).toFixed(2);
            if (r._sig !== sig) {
                r._sig = sig;
                const g = geo();
                this._rampGeo(g, k, SEAT_QUAD, 7);
                r._geo = packGeo(g);
            }
            parts.push(r._geo);
        }
        // The collision objects and kickers above are live even if the mesh
        // didn't change. Empty ramp parts carry no lift vertices.
        const visible = parts.filter(q => q.idx.length);
        if (this._parts?.length === visible.length && visible.every((q, i) => q === this._parts[i])) {
            this.park.setBuilt(built);
            return;
        }
        this._parts = visible;
        // Splice the lifts into one mesh.
        let nv = 0, ni = 0;
        for (const q of parts) { nv += q.pos.length / 3; ni += q.idx.length; }
        const out = {
            pos: new Float32Array(nv * 3), nrm: new Float32Array(nv * 3),
            col: new Float32Array(nv * 4), idx: new Uint32Array(ni),
        };
        let v = 0, k = 0;
        for (const q of parts) {
            out.pos.set(q.pos, v * 3);
            out.nrm.set(q.nrm, v * 3);
            out.col.set(q.col, v * 4);
            for (let i = 0; i < q.idx.length; i++) out.idx[k + i] = q.idx[i] + v;
            v += q.pos.length / 3;
            k += q.idx.length;
        }
        apply(this.mesh, out);
        this.park.setBuilt(built);
    }

    /**
     * A built kicker, on the park's kicker profile and edged with light: cyan for
     * a ramp to a cable, magenta for one that goes over something. The park's own
     * mesh draws it with its other ramps (terrain/railMeshes.js) from the list
     * given to `setBuilt`; here it only learns its color.
     */
    _rampGeo(g, k, led = SEAT_DOUBLE) {
        k.led = led[0] > 0.5 ? "pink" : "cyan";
    }

    /**
     * Where chair c of lift L is: rope point, travel heading, loaded or not.
     * The loop runs up one rope, round the top wheel, down the other and round
     * the bottom wheel. Returns false where the lift is not built.
     */
    _chairAt(L, u, out) {
        const { x, half: R, sites, upSide } = L;
        const zt = sites[0], zb = sites[sites.length - 1];
        const len = zb - zt;
        const arc = Math.PI * R;
        if (u < len) {
            out.x = x + upSide * R; out.z = zb - u; out.tx = 0; out.tz = -1; out.up = true;
        } else if (u < len + arc) {
            const th = (u - len) / R;
            out.x = x + upSide * R * Math.cos(th); out.z = zt - R * Math.sin(th);
            out.tx = -upSide * Math.sin(th); out.tz = -Math.cos(th); out.up = false;
        } else if (u < 2 * len + arc) {
            out.x = x - upSide * R; out.z = zt + (u - len - arc); out.tx = 0; out.tz = 1; out.up = false;
        } else {
            const th = (u - 2 * len - arc) / R;
            out.x = x - upSide * R * Math.cos(th); out.z = zb + R * Math.sin(th);
            out.tx = upSide * Math.sin(th); out.tz = Math.cos(th); out.up = false;
        }
        // Rope height under the chair.
        const z = Math.min(zb, Math.max(zt, out.z));
        let i = 0;
        while (i < sites.length - 2 && z > sites[i + 1]) i++;
        if (Number.isNaN(L.H[i]) || Number.isNaN(L.H[i + 1])) return false;
        const f = (z - sites[i]) / (sites[i + 1] - sites[i]);
        out.y = this._ropeY(L, i, f) - ROPE_R;
        return true;
    }

    _chairs(dt, cam, ch, rig) {
        const t = this.time;
        const at = { x: 0, y: 0, z: 0, tx: 0, tz: 1, up: false };
        const grind = ch.rail instanceof CableRail ? ch.rail : null;
        let near = Infinity;
        for (const L of this.active.values()) {
            if (!L.H) continue;
            const zt = L.sites[0], zb = L.sites[L.sites.length - 1];
            const loop = 2 * (zb - zt) + 2 * Math.PI * L.half;
            const count = Math.max(1, Math.round(loop / CHAIR_GAP));
            const gap = loop / count;
            const m = -L.upSide; // mirror so local +x points out from the line
            for (let c = 0; c < count; c++) {
                let u = (c * gap + L.phase + ROPE_V * t) % loop;
                if (u < 0) u += loop;
                if (!this._chairAt(L, u, at)) continue;
                const dx = at.x - cam.x, dz = at.z - cam.z;
                if (dx * dx + dz * dz > CHAIR_FAR * CHAIR_FAR) continue;
                const r = hash(L.k * 977 + L.j, c, 95);
                const loaded = at.up && r < 0.7;
                const alt = r < 0.35;
                // Heading, a little sway, and the mirror.
                const sw = 0.04 * Math.sin(1.3 * t + c * 1.7) + (this.hung && this.hung.L === L && this.hung.c === c ? this.hung.tilt : 0);
                const cs = Math.cos(sw), sn = Math.sin(sw);
                const Xx = at.tz * m, Xz = -at.tx * m;
                const b = _m;
                b[0] = Xx; b[1] = 0; b[2] = Xz;
                b[4] = at.tx * sn; b[5] = cs; b[6] = at.tz * sn;
                b[8] = at.tx * cs; b[9] = -sn; b[10] = at.tz * cs;
                b[12] = at.x; b[13] = at.y; b[14] = at.z;
                const d = this.hardware.distance(at.x, at.z);
                const seats = L.quad ? this._quads : this._doubles;
                seats.chair.add(b, d);
                seats.chair.mark(0, nameTag(L.brand, L.quad ? QUAD : DOUBLE));
                seats.bar.addTurned(b, 0, BAR.y, BAR.z, loaded ? BAR.up * barLift(u, zb - zt) : BAR.up, 1, d);
                if (loaded) {
                    const h = hash(L.k * 977 + L.j, c, 96) * OUTFITS, load = seats.loads[alt ? 1 : 0][h % 1 < 0.5 ? 0 : 1];
                    load.add(b, d);
                    load.mark(Math.floor(h), c * 1.9);
                }
                // A grip passing under the board on the rope being ground.
                if (grind && grind.lift === L && Math.abs(at.x - ch.position.x) < 0.3) {
                    const d = Math.abs(at.z - ch.position.z);
                    if (d < near) near = d;
                }
            }
        }
        // Riding over a grip: a knock in the pad and the camera.
        if (near < 0.45) {
            if (!(this._tick > 0)) {
                rumble(0.35, 0.7, 70);
                rig.addTrauma(0.08);
                this.gripPasses = (this.gripPasses || 0) + 1;
            }
            this._tick = 0.2;
        } else if (this._tick > 0) {
            this._tick -= dt;
        }
    }

    /** Draw what stands in reach: towers with their turning sheaves and numbers, and terminals. */
    _towers() {
        const hw = this.hardware, { pole, wide, wheels, wheelY } = hw.meta, run = ROPE_V * this.time;
        for (const s of this._stands) {
            const { x, z, gy, yr, half } = s, d = hw.distance(x, z, 20), k = half / wide;
            if (d > TOWER_FAR) continue;
            if (s.end) {
                const hs = s.L.upSide, a = (-hs * run) / half;
                this._drive.stand(d, x, gy, z);
                this._canopy.stand(d, x, gy, z, k, 1, k);
                this._term.stand(d, x, gy, z, k, 1, k);
                this._bull.stand(d, x, yr - ROPE_R, z, k, 1, k, Math.cos(a), Math.sin(a));
                const hx = x + hs * (half + 3.4), hz = z + s.end * 2;
                this._hut.stand(d, hx, gy, hz, hs);
                this._hutGlass.stand(d, hx, gy, hz, hs);
                this._operator.stand(d, hx, gy, hz, hs);
                if (d < 96) {
                    // A pair beside the hut turn from each other to the arriving chairs.
                    const id = (s.L.k * 977 + s.L.j) * 4 + s.end + 1;
                    const turn = Math.sin((run + s.L.phase) * 2 * Math.PI / CHAIR_GAP);
                    for (let i = 0; i < 2; i++) {
                        this._visitor(hx - hs * (.7 + i), hz + s.end * (2.5 + i * .6),
                            -hs * (Math.PI / 2 + s.end * (turn * .33 + .3 + i * .55)), id + i);
                    }
                }
                this._operator.mark(Math.floor(hash(s.L.k * 977 + s.L.j, s.end, 97) * OUTFITS), x);
                continue;
            }
            const h = (yr - 0.78 - gy) / pole, whose = nameTag(s.L.brand, PAD);
            if (d > NEAR) {
                this._mast.stand(d, x, gy, z, 1, h);
                this._mast.mark(0, whose);
                this._head.stand(d, x, yr, z, k);
                this._tower.stand(d, x, gy, z, k, (yr - gy) / (pole + 0.78));
                this._tower.mark(0, whose);
                continue;
            }
            this._base.stand(d, x, gy, z);
            this._base.mark(0, whose);
            this._pole.stand(d, x, gy, z, 1, h);
            this._arm.stand(d, x, yr, z, k);
            for (const e of [-1, 1]) {
                this._train.stand(d, x + e * half, yr, z, e);
                const a = ((run / 0.17) % (2 * Math.PI)) * (e === s.L.upSide ? 1 : -1);
                for (const o of wheels) this._sheave.addTurned(FLAT, x + e * half, yr + wheelY, z + o, a, 1, d);
            }
            // The number, on both faces of its plate.
            for (const f of [-1, 1]) {
                this._digits[Math.floor(s.i / 10) % 10].stand(d, x + f * 0.105, yr - 1.73, z + f * 0.352, 1, 1, 1, f);
                this._digits[s.i % 10].stand(d, x - f * 0.105, yr - 1.73, z + f * 0.352, 1, 1, 1, f);
            }
        }
    }

    /**
     * Should the rider lock onto a cable this frame? Same contract as the
     * park's `railContact`, but only from the air and only coming down onto
     * the rope from above.
     */
    railContact(px, py, pz, pos, vel, vy, grounded) {
        if (grounded) return null;
        const sp = Math.hypot(vel.x, vel.z);
        if (sp < 3) return null;
        for (const r of this.rails) {
            if (pos.x < r.minX - CABLE_REACH || pos.x > r.maxX + CABLE_REACH) continue;
            if (pos.z < r.minZ - 0.5 || pos.z > r.maxZ + 0.5) continue;
            const hx = pos.x - r.x0, hz = pos.z - r.z0;
            const a = hx * r.hx + hz * r.hz;
            if (a < 0 || a > r.plan - 0.3) continue;
            if (Math.abs(hx * r.hz - hz * r.hx) > CABLE_REACH) continue;
            const { y: ry, s } = r.at(a);
            const dyNow = pos.y - ry;
            if (dyNow < -CABLE_BELOW || dyNow > CABLE_ABOVE) continue;
            // Last frame the board was above the rope: coming down onto it,
            // not rising through it from below.
            const ap = (px - r.x0) * r.hx + (pz - r.z0) * r.hz;
            if (py - r.at(ap).y < -0.25) continue;
            const along = (vel.x * r.hx + vel.z * r.hz) / sp;
            if (Math.abs(along) < CABLE_ALIGN) continue;
            r.pointAt(s, _tmp);
            return { rail: r, s, dir: Math.sign(along) };
        }
        return null;
    }

    /**
     * Ground-level solids in a box, for AI riders to steer around: tower
     * poles, terminals and huts (crossarms are overhead and left out).
     * @param {(x: number, z: number, r: number) => void} cb
     */
    forEachSolidNear(x0, z0, x1, z1, cb) {
        for (const s of this.solids) {
            if (s.c) {
                if (s.x > x0 && s.x < x1 && s.z > z0 && s.z < z1) cb(s.x, s.z, s.r);
            } else if (s.y1 - s.y0 > 2.5) {
                const x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2;
                if (x > x0 && x < x1 && z > z0 && z < z1) cb(x, z, Math.hypot(s.x1 - s.x0, s.z1 - s.z0) / 2);
            }
        }
    }

    /**
     * Towers and terminals are solid, day and night: a hit at 4 m/s or more
     * crashes, slower contact pushes out (the light towers' rule).
     * @param {import("../character/controller.js").CharacterController} ch
     */
    collide(ch, rig) {
        if (ch.rail) return;
        const p = ch.position;
        for (const o of this.solids) {
            if (p.y + 1.7 < o.y0 || p.y > o.y1) continue;
            let nx, nz, d;
            if (o.c) {
                const dx = p.x - o.x, dz = p.z - o.z;
                const lim = o.r + REACH;
                if (dx * dx + dz * dz > lim * lim) continue;
                d = Math.hypot(dx, dz) || 1e-3;
                nx = dx / d; nz = dz / d;
                p.x = o.x + nx * lim;
                p.z = o.z + nz * lim;
            } else {
                const cx = Math.min(o.x1, Math.max(o.x0, p.x)), cz = Math.min(o.z1, Math.max(o.z0, p.z));
                let dx = p.x - cx, dz = p.z - cz;
                d = Math.hypot(dx, dz);
                if (d > REACH) continue;
                if (d < 1e-4) {
                    // Inside: out through the nearest face.
                    const ex = [p.x - o.x0, o.x1 - p.x, p.z - o.z0, o.z1 - p.z];
                    const m = ex.indexOf(Math.min(...ex));
                    dx = [-1, 1, 0, 0][m]; dz = [0, 0, -1, 1][m];
                    d = 1;
                }
                nx = dx / d; nz = dz / d;
                p.x = cx + nx * REACH;
                p.z = cz + nz * REACH;
            }
            const into = ch.velocity.x * nx + ch.velocity.z * nz;
            if (-into < 4 || ch.bail > 0) {
                if (into < 0) {
                    ch.velocity.x -= nx * into;
                    ch.velocity.z -= nz * into;
                }
                return;
            }
            ch.crash(o.what, nx, nz, rig);
            this.crashes = (this.crashes || 0) + 1;
            // Knocked aside and turned past it, as at the light towers.
            const side = (Math.sin(ch.facing) * nz - Math.cos(ch.facing) * nx) >= 0 ? 1 : -1;
            ch.facing += side * 0.9;
            p.x += nx * 0.5;
            p.z += nz * 0.5;
            return;
        }
    }
}

function noCull(m) {
    m.backFaceCulling = false;
    return m;
}

export function apply(mesh, g) {
    let { pos, nrm, col, idx } = g;
    if (!idx.length) {
        pos = [0, -1e4, 0, 0, -1e4, 0, 0, -1e4, 0];
        nrm = [0, 1, 0, 0, 1, 0, 0, 1, 0];
        col = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        idx = [0, 1, 2];
    }
    const vd = new VertexData();
    vd.positions = pos;
    vd.normals = nrm;
    vd.colors = col;
    vd.indices = idx;
    vd.applyToMesh(mesh, true);
}
