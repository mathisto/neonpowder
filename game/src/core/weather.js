/** Spatial weather: identical seed and location always give identical weather.
 * No wall clock, random stream, simulation step or replay payload is involved.
 * Settings remain the user's base values; consumers read the derived scales.
 */
import { WORLD_SEED, seededHash } from "./worldSeed.js";

export const weather = {
    storm: 0, boundary: 0, snowfall: 0.18, windScale: 1,
    fogScale: 1, fogStartScale: 1, sunScale: 1,
};

const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

/** Allocation-free sampling into a caller-owned object, also used by tests. */
export function sampleWeather(out, x, z, snowfall, seed = WORLD_SEED) {
    // Broad diagonal fronts: enough warning to read the next feature. The first
    // front arrives after the drop-in; later bands recur down the endless hill.
    const distance = z + x * 0.28;
    const cell = Math.floor(distance / 3200);
    const start = cell * 3200 + 650 + seededHash(seed, cell, 0, 7493) * 260;
    const u = distance - start;
    const band = smooth(0, 420, u) * (1 - smooth(1500, 2050, u));
    const enabled = smooth(0, 0.12, snowfall);
    const storm = Math.max(smooth(0.32, 0.85, snowfall), band * 0.92 * enabled);
    const gust = 0.5 + 0.5 * Math.sin(z * 0.019 + x * 0.011 + cell * 2.7);
    out.boundary = band;
    out.storm = storm;
    out.snowfall = Math.min(1, Math.max(0, snowfall) * (1 + band * 4.2));
    out.windScale = 1 + storm * (1.1 + gust * 0.6);
    out.fogScale = 1 + storm * 2.0;
    out.fogStartScale = 1 - storm * 0.38;
    out.sunScale = 1 - storm * 0.94;
    return out;
}
