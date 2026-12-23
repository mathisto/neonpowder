import { careerKey } from "../../core/career.js";
/**
 * The player's best run on each mountain, in localStorage: the same text a link
 * carries, so about 2 to 3 KB a mountain, for the MOUNTAINS ridden last. The
 * scored daily runs are kept apart, one small entry a day.
 */

import { seedText } from "../../core/worldSeed.js";

const LINES_KEY = careerKey("neonpowder.lines.v1");
const DAILY_KEY = "neonpowder.daily.v1";
const MOUNTAINS = 30;
/** Most characters all the lines may take together. */
const BUDGET = 200000;
const DAYS = 400;

/** Drop the entries touched longest ago until `fits`. */
function trim(all, fits) {
    const old = Object.keys(all).sort((a, b) => (all[a].at || 0) - (all[b].at || 0));
    while (old.length && !fits()) delete all[old.shift()];
}

function read(key) {
    try {
        const v = JSON.parse(localStorage.getItem(key) || "{}");
        return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    } catch {
        return {};
    }
}

function write(key, v) {
    try {
        localStorage.setItem(key, JSON.stringify(v));
        return true;
    } catch {
        return false;
    }
}

/** @returns {{ score: number, at: number, run: string } | null} */
export function bestLine(seed) {
    const e = read(LINES_KEY)[seedText(seed)];
    return e && typeof e.run === "string" ? e : null;
}

/** Keep a run as its mountain's best line. */
export function keepLine(seed, score, run, now = Date.now()) {
    const all = read(LINES_KEY);
    all[seedText(seed)] = { score, at: now, run };
    trim(all, () => Object.keys(all).length <= MOUNTAINS && JSON.stringify(all).length <= BUDGET);
    return write(LINES_KEY, all);
}

export function dropLine(seed) {
    const all = read(LINES_KEY);
    delete all[seedText(seed)];
    write(LINES_KEY, all);
}

/** The scored run of a day ("2026-12-21"), or null. @returns {{ score: number, at: number } | null} */
export const scoredRun = (date) => read(DAILY_KEY)[date] || null;

export function keepScored(date, score, now = Date.now()) {
    const all = read(DAILY_KEY);
    if (all[date]) return;
    all[date] = { score, at: now };
    trim(all, () => Object.keys(all).length <= DAYS);
    write(DAILY_KEY, all);
}
