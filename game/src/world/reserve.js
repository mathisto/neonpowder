/**
 * Snow set aside for landmarks: the big jump, the pond and the tunnel whale.
 *
 * Placement works on whole park cells (terrain/park.js). The mountain is cut
 * into blocks of COLS by ROWS cells, about the width of one run through the
 * forest by 2.4 km of descent. Each block holds one jump, and most hold a pond
 * and a tunnel whale further down. A landmark owns three columns of cells for a
 * few rows; everything else that places things on the hill (park features,
 * groomed runs, whales, slaloms, lifts, light towers, trees) asks this module
 * first and stays out. Outside those cells nothing moves.
 *
 * Like park.js, this file is the single source for the CPU and the GPU:
 * `reserveWGSL()` carries the same rules into the shaders, and the shapes of
 * the ground (`JUMP`, `POND`, `TUNNEL`) are written into both from here.
 */

import { BASIN } from "../core/course.js";
import { CELL_X, CELL_Z, hash } from "../terrain/park.js";

/** Block size, cells. */
const COLS = 9;
const ROWS = 20;
/** The first row of each landmark in its block, and how many rows it owns. */
const KINDS = [
    null,
    { kind: 1, name: "jump", row: 0, rows: 5, chance: 1 },
    { kind: 2, name: "pond", row: 8, rows: 3, chance: 0.8 },
    { kind: 3, name: "tunnel", row: 14, rows: 2, chance: 0.8 },
];
/** Nothing above this row: the start and its first cells stay as they are. */
const FIRST_ROW = 3;
/** The block below the start opens with a jump here, so a new rider meets one. */
const START_PHASE = 4;

/**
 * The big jump, in meters from the top of its cells (u down the hill, v across).
 * `knots` are [u, height, slope] of the ground's center line, joined by cubics.
 * A 24 m kicker (`KICK`) stands on the mound at the end of the in-run, so the
 * lip is as sharp on the CPU as any other kicker's.
 */
export const JUMP = {
    LEN: 600, FLAT0: 25, FLAT1: 49, LIP: 160,
    KICK: { L: 24, H: 4.4, W: 18 },
    knots: [
        [0, 0, -0.27], [25, -7.1, -0.3], [105, -31.1, -0.3], [160, -39.35, 0],
        [195, -44.3, -0.32], [540, -154.7, -0.32], [600, -162, -0.27],
    ],
};

/**
 * The pond: a level terrace cut into the hill, with a steep bank down to it and
 * a steep bank away from it. `A` and `B` are half its length and width, `U` its
 * middle, `DEPTH` how deep the basin is.
 */
export const POND = {
    LEN: 360, FLAT0: 31, FLAT1: 50, U: 178, A: 38, B: 25, DEPTH: 2.6,
    LEVEL0: 138, LEVEL1: 220,
    knots: [
        [0, 0, -0.27], [20, -5.7, -0.31], [110, -38.4, -0.4], [138, -44, 0],
        [220, -44, 0], [252, -51, -0.44], [338, -89.6, -0.44], [360, -97.2, -0.27],
    ],
};

/** The tunnel whale: a long loaf of machine snow, half-length A, half-width B, height H. */
export const TUNNEL = {
    LEN: 240, FLAT0: 15, FLAT1: 40, U: 122, A: 42, B: 11.5, H: 7,
    /** The bore: half-width and height of the arch, and the slot in the roof (middle, half-length, half-width). */
    W: 3.7, ARCH: 4.2, SLOT: { U: 3, A: 9, B: 2.1 },
    knots: [[0, 0, -0.27], [240, -64.8, -0.27]],
};

const SHAPES = [null, JUMP, POND, TUNNEL];

const _sites = new Map();

/** The landmark of `kind` in block (bi, bj), or null. */
function siteIn(bi, bj, kind) {
    if (BASIN) return null;
    const key = (bi * 4096 + bj) * 4 + kind;
    let s = _sites.get(key);
    if (s !== undefined) return s;
    s = null;
    const K = KINDS[kind];
    const cj = phase(bi) + bj * ROWS + K.row;
    const first = bi === 0 && bj === 0;
    if (cj >= FIRST_ROW && (first || hash(bi, bj, 200 + kind) < K.chance)) {
        const ci = bi * COLS + (first && kind === 1 ? 0 : Math.min(2, Math.floor(hash(bi, bj, 210 + kind) * 3)) - 1);
        const S = SHAPES[kind];
        s = {
            key: K.name + bi + "," + bj, kind: K.name, k: kind, ci, cj, rows: K.rows,
            /** Center line, top edge and length, m. */
            x: (ci + 0.5) * CELL_X, z0: cj * CELL_Z, len: S.LEN,
            seed: Math.floor(hash(bi, bj, 220 + kind) * 65536) / 65536,
        };
    }
    if (_sites.size > 4096) _sites.clear();
    _sites.set(key, s);
    return s;
}

function phase(bi) {
    return bi === 0 ? START_PHASE : Math.floor(hash(bi, 0, 199) * ROWS);
}

/** The landmark that owns park cell (ci, cj), or null. */
export function landmarkCell(ci, cj) {
    const bi = Math.floor((ci + 4) / COLS);
    const at = cj - phase(bi), bj = Math.floor(at / ROWS), r = at - bj * ROWS;
    for (let k = 1; k <= 3; k++) {
        if (r < KINDS[k].row || r >= KINDS[k].row + KINDS[k].rows) continue;
        const s = siteIn(bi, bj, k);
        return s && Math.abs(ci - s.ci) <= 1 ? s : null;
    }
    return null;
}

/** The landmark whose ground holds (x, z), within `pad` meters, or null. */
export function reservedAt(x, z, pad = 0) {
    const s = landmarkCell(Math.floor(x / CELL_X), Math.floor(z / CELL_Z));
    if (s || !pad) return s;
    for (const dx of [-pad, pad]) {
        for (const dz of [-pad, pad]) {
            const q = landmarkCell(Math.floor((x + dx) / CELL_X), Math.floor((z + dz) / CELL_Z));
            if (q) return q;
        }
    }
    return null;
}

/** Trees may stand on the outer banks of a landmark, clear of where riders go. */
export function reservedFromTrees(x, z) {
    const s = reservedAt(x, z);
    return !!s && Math.abs(x - s.x) < SHAPES[s.k].FLAT1 - 6;
}

/** Points to cut a line down the hill at, so nothing long crosses a landmark (lifts). */
export function reserveCuts(x, z0, z1, half, out) {
    for (let cj = Math.floor(z0 / CELL_Z); cj <= Math.floor(z1 / CELL_Z); cj++) {
        const s = reservedAt(x, (cj + 0.5) * CELL_Z, half);
        if (s) for (let z = cj * CELL_Z; z <= (cj + 1) * CELL_Z; z += 20) out.push(z);
    }
}

/** Every landmark whose cells overlap the rectangle. */
export function landmarksIn(x0, z0, x1, z1) {
    const out = [];
    for (let bi = Math.floor((x0 / CELL_X + 4) / COLS); bi <= Math.floor((x1 / CELL_X + 4) / COLS); bi++) {
        const ph = phase(bi);
        for (let bj = Math.floor((z0 / CELL_Z - ph) / ROWS); bj <= Math.floor((z1 / CELL_Z - ph) / ROWS); bj++) {
            for (let k = 1; k <= 3; k++) {
                const s = siteIn(bi, bj, k);
                if (s && s.x + 51 > x0 && s.x - 51 < x1 && s.z0 + s.len > z0 && s.z0 < z1) out.push(s);
            }
        }
    }
    return out;
}

/** The kicker at the end of a jump's in-run, as a park feature. */
export function jumpKicker(s) {
    const { L, H, W } = JUMP.KICK;
    const z = s.z0 + JUMP.LIP - L;
    return { ci: s.ci, cj: Math.floor(z / CELL_Z), rail: false, big: true, x: s.x, z, yaw: 0, L, H, W, railLen: 0 };
}

// -------------------------------------------------------------- shapes (CPU)

/** Height of a shape's center line at u, before it is fitted to the hill. */
export function profileAt(knots, u) {
    let i = 0;
    while (i < knots.length - 2 && u > knots[i + 1][0]) i++;
    return hermite(knots[i], knots[i + 1], u);
}

function hermite(a, b, u) {
    const w = b[0] - a[0], t = Math.min(1, Math.max(0, (u - a[0]) / w)), t2 = t * t, t3 = t2 * t;
    return a[1] * (2 * t3 - 3 * t2 + 1) + a[2] * w * (t3 - 2 * t2 + t) + b[1] * (3 * t2 - 2 * t3) + b[2] * w * (t3 - t2);
}

/** Half the width of the packed lane down a landmark, or -1 where there is none. */
export function laneHalf(k, u) {
    if (k === 1) {
        if (u < 172) return 14 - 4 * smoothstep(0, 60, u);
        return 10 + 12 * smoothstep(176, 236, u) - 12 * smoothstep(530, 600, u);
    }
    if (k === 2) return u < 132 ? 11 + 7 * smoothstep(60, 130, u) : u > 226 ? 18 - 8 * smoothstep(226, 340, u) : -1;
    return 12;
}

/** Signed distance to a landmark's packed lane at (x, z), as `groomSD` gives for a run. */
export function laneSD(s, x, z) {
    const u = z - s.z0, h = laneHalf(s.k, u);
    if (h < 0) return 40;
    return Math.abs(x - s.x) - h + 40 * (1 - endFade(u, s.len)) + (s.k === 2 ? 40 * smoothstep(108, 134, u) * (1 - smoothstep(224, 250, u)) : 0);
}

/** 1 through a landmark's rows, easing to 0 over 12 m at each end. */
export function endFade(u, len) {
    return smoothstep(0, 12, u) * (1 - smoothstep(len - 12, len, u));
}

/** Height of the tunnel whale over its ground at (u, v) from its middle, m. */
export function tunnelHeight(u, v) {
    const a = u / TUNNEL.A, b = v / TUNNEL.B, a2 = a * a;
    const k = 1 - a2 * a2 - b * b;
    return k > 0 ? TUNNEL.H * k * k * (3 - 2 * k) : 0;
}

/** Height of the bore's arch over its floor at v, or 0 beside it. */
export function archHeight(v) {
    const a = Math.abs(v) / TUNNEL.W;
    return a < 1 ? TUNNEL.ARCH * Math.sqrt(1 - a * a * a) : 0;
}

/** Under the open slot in the roof? */
export function inSlot(u, v) {
    const { U, A, B } = TUNNEL.SLOT;
    return ((u - U) / A) ** 2 + (v / B) ** 2 < 1;
}

/**
 * How far out from the pond's middle (u, v) is: 0 there, 1 on the shoreline.
 * The shore wobbles, so it reads as melt rather than as an ellipse.
 */
export function pondR(u, v, seed) {
    const a = Math.atan2(v / POND.B, u / POND.A), p = seed * 6.2831853;
    const w = 1 + 0.06 * Math.sin(3 * a + p) + 0.045 * Math.sin(5 * a - 2 * p) + 0.02 * Math.sin(11 * a + 3 * p);
    return Math.hypot(u / POND.A, v / POND.B) / w;
}

export function smoothstep(a, b, x) {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
}

// -------------------------------------------------------------------- WGSL

const f = (v) => { const s = String(+v.toFixed(5)); return /[.e]/.test(s) ? s : s + ".0"; };

function knotsWGSL(name, knots) {
    let s = `fn ${name}(u: f32) -> f32 {\n`;
    for (let i = 0; i + 1 < knots.length; i++) {
        const [a, b] = [knots[i], knots[i + 1]];
        const call = `return lmHermite(vec3f(${a.map(f).join(", ")}), vec3f(${b.map(f).join(", ")}), u);`;
        s += i + 2 < knots.length ? `    if (u <= ${f(b[0])}) { ${call} }\n` : `    ${call}\n}\n`;
    }
    return s;
}

/**
 * The same rules for the shaders. Spliced in with the groomed runs (groom.js),
 * whose hash it uses, because every shader that draws snow carries those.
 */
export function reserveWGSL() {
    return /* wgsl */ `
const JUMP_KICK: vec3f = vec3f(${f(JUMP.KICK.L)}, ${f(JUMP.KICK.H)}, ${f(JUMP.KICK.W)});
const JUMP_FOOT_Z: f32 = ${f(JUMP.LIP - JUMP.KICK.L)};

fn lmPhase(bi: i32) -> i32 {
    if (bi == 0) { return ${START_PHASE}; }
    return i32(floor(groomHash(bi, 0, 199) * ${ROWS}.0));
}

// The landmark that owns park cell (ci, cj): (kind, center column, top row,
// hash of its seed in 1/65536), kind 0 for none, 1 jump, 2 pond, 3 tunnel.
fn landmarkCell(ci: i32, cj: i32) -> vec4i {
    let bi = i32(floor(f32(ci + 4) / ${COLS}.0));
    let at = cj - lmPhase(bi);
    let bj = i32(floor(f32(at) / ${ROWS}.0));
    let r = at - bj * ${ROWS};
    var kind = 0;
    var row = 0;
    var chance = 1.0;
    if (r < ${KINDS[1].rows}) { kind = 1; }
    else if (r >= ${KINDS[2].row} && r < ${KINDS[2].row + KINDS[2].rows}) { kind = 2; row = ${KINDS[2].row}; chance = ${f(KINDS[2].chance)}; }
    else if (r >= ${KINDS[3].row} && r < ${KINDS[3].row + KINDS[3].rows}) { kind = 3; row = ${KINDS[3].row}; chance = ${f(KINDS[3].chance)}; }
    if (kind == 0) { return vec4i(0); }
    let top = cj - r + row;
    if (top < ${FIRST_ROW}) { return vec4i(0); }
    let first = bi == 0 && bj == 0;
    if (!first && groomHash(bi, bj, 200 + kind) >= chance) { return vec4i(0); }
    var cc = bi * ${COLS};
    if (!(first && kind == 1)) { cc += min(2, i32(floor(groomHash(bi, bj, 210 + kind) * 3.0))) - 1; }
    if (abs(ci - cc) > 1) { return vec4i(0); }
    return vec4i(kind, cc, top, i32(groomHash(bi, bj, 220 + kind) * 65536.0));
}

fn lmLen(kind: i32) -> f32 {
    if (kind == 1) { return ${f(JUMP.LEN)}; }
    if (kind == 2) { return ${f(POND.LEN)}; }
    return ${f(TUNNEL.LEN)};
}

fn lmEndFade(u: f32, len: f32) -> f32 {
    return smoothstep(0.0, 12.0, u) * (1.0 - smoothstep(len - 12.0, len, u));
}

// Signed distance to the packed lane down landmark l at p (laneSD in reserve.js), and the lane's half-width.
fn lmLane(l: vec4i, p: vec2f) -> vec2f {
    let u = p.y - f32(l.z) * ${CELL_Z}.0;
    let v = p.x - (f32(l.y) + 0.5) * ${CELL_X}.0;
    var h = 12.0;
    var push = 40.0 * (1.0 - lmEndFade(u, lmLen(l.x)));
    if (l.x == 1) {
        h = 14.0 - 4.0 * smoothstep(0.0, 60.0, u);
        if (u >= 172.0) { h = 10.0 + 12.0 * smoothstep(176.0, 236.0, u) - 12.0 * smoothstep(530.0, 600.0, u); }
    } else if (l.x == 2) {
        if (u < 132.0) { h = 11.0 + 7.0 * smoothstep(60.0, 130.0, u); }
        else if (u > 226.0) { h = 18.0 - 8.0 * smoothstep(226.0, 340.0, u); }
        else { return vec2f(40.0, 1.0); }
        push += 40.0 * smoothstep(108.0, 134.0, u) * (1.0 - smoothstep(224.0, 250.0, u));
    }
    return vec2f(abs(v) - h + push, h);
}

fn lmTunnelHeight(u: f32, v: f32) -> f32 {
    let a = u / ${f(TUNNEL.A)};
    let b = v / ${f(TUNNEL.B)};
    let k = 1.0 - a * a * a * a - b * b;
    if (k <= 0.0) { return 0.0; }
    return ${f(TUNNEL.H)} * k * k * (3.0 - 2.0 * k);
}

${pondWGSL()}

// Dye on a jump's landing: a cyan line every 50 m from the lip, bolder on the
// hundreds, and the hill record in lime. For the snow material alone.
fn landmarkPaint(p: vec2f, pw: f32, record: f32) -> vec4f {
    let l = landmarkCell(i32(floor(p.x / ${f(CELL_X)})), i32(floor(p.y / ${f(CELL_Z)})));
    if (l.x != 1) { return vec4f(0.0); }
    let mark = p.y - f32(l.z) * ${f(CELL_Z)} - ${f(JUMP.LIP)};
    if (mark < 20.0) { return vec4f(0.0); }
    let lane = lmLane(l, p);
    let inside = 1.0 - smoothstep(0.0, max(pw, 0.05), lane.x + 0.6);
    let aa = max(pw, 0.03);
    if (record > 20.0) {
        let d = abs(mark - record);
        let a = max(1.0 - smoothstep(0.0, aa, d - 0.28), 0.8 * (1.0 - smoothstep(0.0, aa, abs(d - 0.95) - 0.1)));
        if (a * inside > 0.01) { return vec4f(0.42, 0.95, 0.04, a * inside); }
    }
    let n = round(mark / 50.0);
    if (n < 1.0 || n > 8.0) { return vec4f(0.0); }
    let hundred = i32(n) % 2 == 0;
    let half = select(0.16, 0.34, hundred);
    // The fifties are dashed, so the eye counts the hundreds.
    let v = p.x - (f32(l.y) + 0.5) * ${f(CELL_X)};
    let dash = select(step(fract(v / 4.0 + 0.3), 0.6), 1.0, hundred);
    return vec4f(0.02, 0.62, 0.85, (1.0 - smoothstep(0.0, aa, abs(mark - n * 50.0) - half)) * inside * dash);
}
`;
}

/** The shoreline's shape (`pondR`), for the bake and for the water. */
export function pondWGSL() {
    return /* wgsl */ `
const POND_DEPTH: f32 = ${f(POND.DEPTH)};
fn lmPondR(u: f32, v: f32, seed: f32) -> f32 {
    let q = vec2f(u / ${f(POND.A)}, v / ${f(POND.B)});
    let a = atan2(q.y, q.x + select(0.0, 1e-5, abs(q.x) < 1e-5));
    let p = seed * 6.2831853;
    let w = 1.0 + 0.06 * sin(3.0 * a + p) + 0.045 * sin(5.0 * a - 2.0 * p) + 0.02 * sin(11.0 * a + 3.0 * p);
    return length(q) / w;
}
`;
}

/**
 * The bore cut through the tunnel whale. Every pass that draws the snow drops
 * the pixels inside it; features/landmarks/tunnel.js draws what is behind them.
 * t is (center x, center z, floor height there, floor slope down the hill).
 */
export function tunnelCutWGSL() {
    const { A, W, ARCH, SLOT } = TUNNEL;
    return /* wgsl */ `
fn tunnelArch(v: f32) -> f32 {
    let a = min(1.0, abs(v) / ${f(W)});
    return ${f(ARCH)} * sqrt(1.0 - a * a * a);
}
fn tunnelSlot(u: f32, v: f32) -> f32 {
    return length(vec2f((u - ${f(SLOT.U)}) / ${f(SLOT.A)}, v / ${f(SLOT.B)}));
}
fn tunnelCut(p: vec3f, t: vec4f) -> bool {
    let v = p.x - t.x;
    let u = p.z - t.y;
    if (abs(v) > ${f(W)} || abs(u) > ${f(A + 1)}) { return false; }
    let h = p.y - (t.z + t.w * u);
    return h > 0.07 && (h < tunnelArch(v) || tunnelSlot(u, v) < 1.0);
}
`;
}

/** The landmarks' ground, for the height bake alone: it needs the landform. */
export function landmarkBakeWGSL() {
    const CX = f(CELL_X), CZ = f(CELL_Z);
    return /* wgsl */ `
fn lmHermite(a: vec3f, b: vec3f, u: f32) -> f32 {
    let w = b.x - a.x;
    let t = clamp((u - a.x) / w, 0.0, 1.0);
    let t2 = t * t;
    let t3 = t2 * t;
    return a.y * (2.0 * t3 - 3.0 * t2 + 1.0) + a.z * w * (t3 - 2.0 * t2 + t)
        + b.y * (3.0 * t2 - 2.0 * t3) + b.z * w * (t3 - t2);
}
${knotsWGSL("lmJump", JUMP.knots)}
${knotsWGSL("lmPond", POND.knots)}
// The hill's own height around a point on the center line, averaged over 24 m.
fn lmHill(x: f32, z: f32, w: f32, amp: f32) -> f32 {
    var h = 0.0;
    for (var i = -1; i <= 1; i++) {
        for (var j = -1; j <= 1; j++) {
            h += terrainMacro(vec2f(x + f32(i) * 12.0, z + f32(j) * 12.0), w, amp);
        }
    }
    return h / 9.0 - SLOPE_GRADE * z;
}

// The ground a landmark is built on at p: (weight over the landform, height).
// The shape hangs between the hill's own heights at its top and its foot, so a
// dune at either end tilts it a little instead of leaving a step.
fn landmarkGround(p: vec2f, w: f32, amp: f32) -> vec2f {
    let l = landmarkCell(i32(floor(p.x / ${CX})), i32(floor(p.y / ${CZ})));
    if (l.x == 0) { return vec2f(0.0); }
    let z0 = f32(l.z) * ${CZ};
    let xc = (f32(l.y) + 0.5) * ${CX};
    let u = p.y - z0;
    let v = p.x - xc;
    let len = lmLen(l.x);
    let yT = lmHill(xc, z0, w, amp);
    let yB = lmHill(xc, z0 + len, w, amp);
    let miss = yB - yT + SLOPE_GRADE * len;
    var flat0 = ${f(TUNNEL.FLAT0)};
    var flat1 = ${f(TUNNEL.FLAT1)};
    var y = -SLOPE_GRADE * u;
    var s = u / len;
    if (l.x == 1) {
        flat0 = ${f(JUMP.FLAT0)}; flat1 = ${f(JUMP.FLAT1)};
        y = lmJump(u);
    } else if (l.x == 2) {
        flat0 = ${f(POND.FLAT0)}; flat1 = ${f(POND.FLAT1)};
        y = lmPond(u);
        // The water is level: the misfit is taken up above and below it.
        s = (clamp(u, 0.0, ${f(POND.LEVEL0)}) + clamp(u - ${f(POND.LEVEL1)}, 0.0, 1e3)) / ${f(POND.LEN - POND.LEVEL1 + POND.LEVEL0)};
        let r = lmPondR(u - ${f(POND.U)}, v, f32(l.w) / 65536.0);
        // The basin, a slushy rim just outside the shoreline, and the beach.
        y -= ${f(POND.DEPTH)} * (1.0 - smoothstep(0.72, 1.0, r));
        y += 0.32 * exp(-pow((r - 1.09) / 0.05, 2.0)) * (0.6 + 0.4 * noise2(p * 0.9));
    }
    let wz = smoothstep(0.0, 30.0, u) * (1.0 - smoothstep(len - 30.0, len, u));
    let wx = 1.0 - smoothstep(flat0, flat1, abs(v));
    return vec2f(wz * wx, yT + y + miss * s);
}
`;
}
