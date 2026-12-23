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
    const lee = layer((x + 0.63 * z) / 17, (z - 0.63 * x) / 36, LEE);
    const cross = layer((x - 0.27 * z) / 9, (z + 0.27 * x) / 19, CROSS);
    const cover = 0.73 * lee + 0.27 * cross;
    return smooth(Math.max(0, Math.min(1, (cover - 0.23) / 0.58)));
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
    let lee = stormLayer(vec2f(p.x + 0.63 * p.y, p.y - 0.63 * p.x) / vec2f(17.0, 36.0), ${LEE});
    let crossD = stormLayer(vec2f(p.x - 0.27 * p.y, p.y + 0.27 * p.x) / vec2f(9.0, 19.0), ${CROSS});
    return smoothstep(0.23, 0.81, 0.73 * lee + 0.27 * crossD);
}
`;
