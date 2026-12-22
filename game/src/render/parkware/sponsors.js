/**
 * Whose name is on what in the park: a brand's number, HOUSE for our own, or
 * BARE for cloth with no name on it. Every answer comes from a hash of the place
 * and the mountain (brands/assign.js), never from the game's own chance.
 *
 * The features of a line belong to one sponsor, so riding it reads as theirs.
 * About one kicker in six stays Neon Powder's and one in six has bars only.
 */

import { HOUSE, brandAt, sponsorOf } from "../../brands/assign.js";
import { seededHash, WORLD_SEED } from "../../core/worldSeed.js";

export const BARE = -1;
/** Of every kicker, the share that is ours, and up to where they are bare. */
const OURS = 1 / 6, NONE = 1 / 3;
/** The share of rails and boxes with a sponsor's cloth under them. */
const RAILS = 0.4;

/** A number 0..1 for a place. */
const chance = (a, b, n) => seededHash(WORLD_SEED, a, b, 6211 + n);

/** @param {any} k a kicker as terrain/park.js describes it, or a built ramp */
export function kickerBrand(k) {
    if (k.jam) return HOUSE;
    // A built ramp has no cell: it is known by where it stands.
    const at = k.built || k.ci === undefined, a = at ? Math.round(k.x) : k.ci, b = at ? Math.round(k.z) : k.cj;
    const share = k.big ? 1 : chance(a, b, k.n || 0);
    if (share < OURS) return HOUSE;
    if (share < NONE) return BARE;
    return sponsorOf("kicker", at ? a + "," + b : [a, b]);
}

/** @param {string} key a rail's key in `park.rails`: its cell, and its number in a line */
export function railBrand(key) {
    if (key === "box") return jamBrand();
    const [ci, cj, n = 0] = key.split(",").map(Number);
    if (!Number.isInteger(ci) || !Number.isInteger(cj)) return BARE;
    return chance(ci, cj, 40 + n) < RAILS ? sponsorOf("kicker", [ci, cj]) : BARE;
}

/** Whose name is on the pad of the light tower at (x, z): ours on one in six. */
export function towerBrand(x, z) {
    const a = Math.round(x), b = Math.round(z);
    return chance(a, b, 60) < OURS ? HOUSE : sponsorOf("tower", a + "," + b);
}

/** The title sponsor of a race course. @param {string} id its id, "c" and its run and block */
export const courseBrand = (id) => sponsorOf("course", /** @type {[number, number]} */ (id.slice(1).split(",").map(Number)));

/** The midnight jam's own sponsor: on the front of its stage, and its box. */
export const jamBrand = () => sponsorOf("course", "jam");

/** Panel `i` of the jam's fence on side `side`: any sponsor but the one beside it. */
export const fenceBrand = (i, side) => brandAt(WORLD_SEED, "fence", i, side * 2);
