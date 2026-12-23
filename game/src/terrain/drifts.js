import { seededHash, WORLD_SEED } from "../core/worldSeed.js";

// Settled snow retains its storm bearing even when the live wind changes.
// Two oblique grids keep the long lee pockets broken by smaller cross-drifts.
// The same normalized depth drives the baked surface, powder drag and tracks.
const LEE = 173;
const CROSS = 174;
const smooth = t => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

function layer(x, z, tag) {
    const i = Math.floor(x), j = Math.floor(z);
    const u = smooth(x - i), v = smooth(z - j);
    return mix(
        mix(seededHash(WORLD_SEED, i, j, tag), seededHash(WORLD_SEED, i + 1, j, tag), u),
        mix(seededHash(WORLD_SEED, i, j + 1, tag), seededHash(WORLD_SEED, i + 1, j + 1, tag), u), v);
}

export function powderDepth(x, z) {
    // A second storm offsets the long crests downwind, keeping deposits
    // continuous over a turn but breaking up the straight lattice edges.
    const cross = layer((x - 0.27 * z) / 10, (z + 0.27 * x) / 22, CROSS);
    const lee = layer((x + 0.63 * z - 6 * (cross - 0.5)) / 20, (z - 0.63 * x) / 49, LEE);
    const cover = 0.76 * lee + 0.24 * cross;
    return smooth(Math.max(0, Math.min(1, (cover - 0.18) / 0.67)));
}

// Metres of relief relative to the bed. Keep both bakes on the same profile.
const CREST = 1.48;
const SCOUR = 0.10;
export function driftRelief(depth) {
    return CREST * depth * depth - SCOUR;
}

// Mill Creek uploads its surveyed bed once. Protect the shaped takeoffs,
// then bank loose snow on the shoulders and across the unprepared bowls.
export function millDeposit(x, z, outside) {
    if (outside <= 2) return 0;
    return 0.56 * smooth(Math.min(1, (outside - 2) / 10)) * driftRelief(powderDepth(x, z));
}

// A thaw followed by a clear, cold night leaves a supporting skin on
// deeper sheltered pockets. Keep the shoulder gradual in both bakes.
export function crustCover(depth) {
    return smooth(Math.max(0, Math.min(1, (depth - 0.54) / 0.32)));
}

export const DRIFT_WGSL = /* wgsl */ `
fn stormLayer(p: vec2f, tag: i32) -> f32 {
    let cell = vec2i(floor(p));
    let f = fract(p);
    let t = f * f * (3.0 - 2.0 * f);
    let a = mix(groomHash(cell.x, cell.y, tag), groomHash(cell.x + 1, cell.y, tag), t.x);
    let b = mix(groomHash(cell.x, cell.y + 1, tag), groomHash(cell.x + 1, cell.y + 1, tag), t.x);
    return mix(a, b, t.y);
}

fn powderDepth(p: vec2f) -> f32 {
    let crossD = stormLayer(vec2f(p.x - 0.27 * p.y, p.y + 0.27 * p.x) / vec2f(10.0, 22.0), ${CROSS});
    let lee = stormLayer(vec2f(p.x + 0.63 * p.y - 6.0 * (crossD - 0.5), p.y - 0.63 * p.x) / vec2f(20.0, 49.0), ${LEE});
    return smoothstep(0.18, 0.85, 0.76 * lee + 0.24 * crossD);
}

fn driftRelief(depth: f32) -> f32 {
    return ${CREST} * depth * depth - ${SCOUR};
}
`;
