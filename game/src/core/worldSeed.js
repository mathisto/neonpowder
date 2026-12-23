/**
 * Which mountain this page is: a 32-bit seed from the address, read once when
 * the page loads. Everything placed in the world comes from a hash of its cell,
 * and every copy of that hash (terrain/park.js and character/oldTracks.js on
 * the CPU, `parkHash` and `groomHash` on the GPU) mixes in `SEED_MIX`.
 *
 *   ?seed=9f3a01c2    1 to 8 hex digits; without it, the seed is 0
 *   ?go=daily         today's mountain (features/daily/), whatever the seed says
 *
 * Seed 0 mixes in 0, so it is the mountain the game has always had, bit for
 * bit. The land's shape (the dunes) is the same on every seed; what stands on
 * it is not. To change the seed the page has to load again.
 */

import { dailySeed, dayOf } from "../features/daily/dates.js";

const RE = /^[0-9a-f]{1,8}$/i;

/** The seed in a query string, or 0 when it has none or it is malformed. */
export function seedFromQuery(query) {
    const q = new URLSearchParams(query || "");
    if (q.get("go") === "daily") return dailySeed(dayOf());
    const s = q.get("seed") || "";
    return RE.test(s) ? parseInt(s, 16) >>> 0 : 0;
}

/** A seed as it is written in an address. */
export const seedText = (seed) => (seed >>> 0).toString(16).padStart(8, "0");

/** Spread a seed over 32 bits, so neighboring seeds share nothing. 0 stays 0. */
export function mixSeed(seed) {
    let h = seed | 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return h ^ (h >>> 16);
}

/** The placement hash for any seed, 0..1 (terrain/park.js has the fast copy for this page's). */
export function seededHash(seed, a, b, c) {
    let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1) ^ mixSeed(seed);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

import { MILL } from "./course.js";
export const WORLD_SEED = MILL ? 0 : seedFromQuery(globalThis.location?.search);
/** Signed, for the CPU hashes. */
export const SEED_MIX = mixSeed(WORLD_SEED);
/** The same number as a WGSL literal, for the GPU copies. */
export const SEED_WGSL = (SEED_MIX >>> 0) + "u";
