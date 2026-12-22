/**
 * Which brand is which, where its pieces are, and who sponsors what: everything
 * in brands.js that works without a browser. Import it from there.
 *
 * A brand is a number, 0 to 11, and 12 is our own (`HOUSE`). Rects are
 * [u0, v0, u1, v1] with v up, as Babylon's meshes have it.
 *
 * Who sponsors what comes from a hash of the place and the mountain's seed. It
 * draws from no random sequence, so replays and daily runs are none the wiser.
 */

import { seededHash, WORLD_SEED } from "../core/worldSeed.js";
import { BRANDS } from "./data.js";
import { ADS, AD_KINDS, DECKS, HOUSE, KINDS, MARKS, SPONSORS, adPx, deckPx, markPx } from "./layout.js";

export { AD_KINDS, BRANDS, HOUSE, KINDS, SPONSORS };

const INDEX = new Map(BRANDS.map((b) => [b.id, b.index]));
/** The number of a brand by its id ("murk", not its name "Whom"), or -1. */
export const brandIndex = (id) => INDEX.get(id) ?? -1;

// ------------------------------------------------------------------ pieces
const uv = ([x, y, w, h], s) => [x / s.w, 1 - (y + h) / s.h, (x + w) / s.w, 1 - y / s.h];
const sold = (brand) => brand >= 0 && brand < SPONSORS;

/** @param {number} brand 0..12 @param {"wordmark"|"lockup"|"pattern"|"badge"} kind */
export const markRect = (brand, kind) => uv(markPx(brand, kind), MARKS);

/** A billboard (2 : 1) or the poster (2 : 3); null for the house, which has none. @param {"a"|"b"|"poster"} which */
export const adRect = (brand, which) => (sold(brand) ? uv(adPx(brand, which), ADS) : null);

/** Top sheet `n` (0 is there for every sponsor), or "base"; null if the brand has none such. Nose at v1. */
export function deckRect(brand, n = 0) {
    const i = n === "base" ? BRANDS[brand].base : (BRANDS[brand].decks[n] ?? -1);
    return i < 0 ? null : uv(deckPx(i), DECKS);
}

/** The same pieces as [x, y, w, h] in pixels from the sheet's top left, for `drawImage` and CSS. */
export const piecePx = {
    mark: markPx,
    ad: (brand, which) => (sold(brand) ? adPx(brand, which) : null),
    deck: (brand, n = 0) => {
        const i = n === "base" ? BRANDS[brand].base : (BRANDS[brand].decks[n] ?? -1);
        return i < 0 ? null : deckPx(i);
    },
};

// ----------------------------------------------------------- who gets what
/** What can carry a name: every brand ranks all of these in its `places`. */
export const SURFACES = ["kicker", "fence", "checkpoint", "tower", "lift-pad", "chair", "cabin", "cat", "helicopter", "snow-gun",
    "slalom", "billboard", "lodge", "jacket", "board", "loading-screen"];
/** Each place down a brand's list, it wants the surface this much less. */
const FALL = 0.8;
const WANTS = new Map(SURFACES.map((s) => [s, BRANDS.slice(0, SPONSORS).map((b) => {
    const at = b.places.indexOf(s);
    return FALL ** (at < 0 ? SURFACES.length : at);
})]));

/** Draw at `h` (0..1) from the brands by how much each wants `surface`, leaving out those in `not`. */
function draw(h, surface, not) {
    const w = WANTS.get(surface);
    if (!w) throw new Error(`no such surface: ${surface}`);
    let sum = 0, last = 0;
    for (let i = 0; i < SPONSORS; i++) if (!not.includes(i)) sum += w[i];
    let t = h * sum;
    for (let i = 0; i < SPONSORS; i++) {
        if (not.includes(i)) continue;
        last = i;
        if ((t -= w[i]) < 0) return i;
    }
    return last;
}

const salt = (surface) => 7919 + SURFACES.indexOf(surface);

/**
 * A sponsor, 0..11, for one thing by itself. The same seed gives the same one.
 * @param {number} seed any whole number @param {string} surface one of SURFACES
 * @param {number[]} [not] brands it must not be, such as the one next to it
 */
export const pickBrand = (seed, surface, not = []) => draw(seededHash(seed, 0, 0, salt(surface)), surface, not);

/**
 * A sponsor for number `i` of a row, or cell (i, j) of a grid: never the same as
 * the one before or after it, left or right. Any one can be asked for alone.
 */
export function brandAt(seed, surface, i, j = 0) {
    const free = (a, b) => draw(seededHash(seed, a, b, salt(surface)), surface, []);
    // Like a chessboard: white squares choose, and black ones choose among what is left.
    if (((i + j) & 1) === 0) return free(i, j);
    return draw(seededHash(seed, i, j, salt(surface)), surface, [free(i - 1, j), free(i + 1, j), free(i, j - 1), free(i, j + 1)]);
}

/** Things made of many parts, and the surface that says who wants them. */
const WHOLE = { course: "checkpoint", lift: "lift-pad", gondola: "cabin" };

function textHash(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    return h | 0;
}

/**
 * The one sponsor of a whole kicker, course, lift or gondola on this mountain:
 * ask with the same kind and id for every part of it.
 * @param {string} kind "kicker", "course", "lift", "gondola", or any of SURFACES
 * @param {number|[number, number]|string} id its number, its cell, or its key.
 *     Numbers and cells next to each other get different sponsors; keys are only hashed.
 */
export function sponsorOf(kind, id, seed = WORLD_SEED) {
    const surface = WHOLE[kind] || kind;
    if (typeof id === "string") return draw(seededHash(seed, textHash(id), 1, salt(surface)), surface, []);
    return Array.isArray(id) ? brandAt(seed, surface, id[0], id[1]) : brandAt(seed, surface, id);
}
