/**
 * What the sponsors give a rider: a board from each of them, and a jacket from
 * those who make one. Earned like the rest, and each asks for what its brand
 * cares about (`sponsor.wants` in brands/data.js).
 *
 * `need` is something the game counts anyway, so a rider who has done it
 * already owns the piece: [what, how many], where `what` is a key of MEASURES,
 * or ["gap", id] for one named gap. Without a `need` it is there from the
 * start. All of them only ever go up, so nothing earned is lost again.
 */

import { BRANDS, brandIndex } from "../../brands/assign.js";
import { GAPS } from "./gaps.js";

const NUM = (v) => Math.floor(v).toLocaleString("en-US");
const times = (n, once, many) => (n === 1 ? once : many(NUM(n)));
const KM = (m) => (m >= 1000 && m % 1000 ? (Math.floor(m / 100) / 10).toFixed(1) : NUM(m / 1000)) + " km";
const M = (v) => NUM(v) + " m";
const best = (fmt) => (v) => `Best so far: ${fmt(v)}`;
const sum = (fmt) => (v) => `So far: ${fmt(v)}`;

/**
 * Where a number comes from, the words that ask for it, and how to say what
 * there is of it. `have` is { records, lifetime }: the trick system's bests and
 * the totals of game/runs.js.
 * @type {Record<string, { of: (have: any) => number, ask: (n: number) => string, so: (v: number) => string }>}
 */
export const MEASURES = {
    ride: { of: (h) => h.lifetime.distance, ask: (n) => `Ride ${KM(n)} in all`, so: sum((v) => (v < 1000 ? M(v) : KM(Math.floor(v / 100) * 100))) },
    gates: { of: (h) => h.lifetime.gates, ask: (n) => `Pass ${NUM(n)} gates`, so: sum(NUM) },
    bails: { of: (h) => h.lifetime.bails, ask: (n) => times(n, "Fall once", (k) => `Fall ${k} times`), so: sum(NUM) },
    runs: { of: (h) => h.lifetime.runs, ask: (n) => times(n, "Finish a run", (k) => `Finish ${k} runs`), so: sum(NUM) },
    streak: { of: (h) => h.records.gateStreak, ask: (n) => `Pass ${NUM(n)} gates in a row`, so: best(NUM) },
    speed: { of: (h) => h.records.topSpeed * 3.6, ask: (n) => `Reach ${NUM(n)} km/h`, so: best((v) => NUM(v) + "\u00a0km/h") },
    fly: { of: (h) => h.records.distance, ask: (n) => `Fly ${M(n)} in one air and land it`, so: best(M) },
    high: { of: (h) => h.records.height, ask: (n) => `Get ${M(n)} above the snow and land it`, so: best(M) },
    hang: { of: (h) => h.records.hangTime, ask: (n) => `Stay in the air for ${NUM(n)} seconds and land it`, so: best((v) => (Math.floor(v * 10) / 10).toFixed(1) + " s") },
    chain: { of: (h) => h.records.chain, ask: (n) => `Bank a chain worth ${NUM(n)}`, so: best(NUM) },
};

/** An outfit's colors as the palette takes them: no brighter than our own jackets (character/palette.js says why). */
const BRIGHTEST = 0.56;
const dye = (c) => {
    const k = Math.min(1, BRIGHTEST / Math.max(...c));
    return c.map((v) => v * k);
};

/**
 * A jacket in one of its brand's outfits. `net` is what friends see: the same
 * color, light enough for a name tag.
 */
const jacket = (brand, name, outfit, net, need) => {
    const b = brandIndex(brand), o = BRANDS[b].outfits[outfit];
    return { id: `${brand}-jacket`, slot: "jacket", brand: b, name, need, net,
        shell: dye(o.jacket), yoke: dye(o.panel), trim: dye(o.trim), pants: dye(o.pants) };
};
/** A board with top sheet `deck` of its brand (piecePx.deck). */
const board = (brand, name, need, deck = 0) =>
    ({ id: `${brand}-board${deck ? deck + 1 : ""}`, slot: "board", brand: brandIndex(brand), deck, name, need });

export const SPONSOR_GEAR = [
    board("halflight", "Hazel 150", ["ride", 1000], 2),
    board("halflight", "Red Fir 158", ["ride", 12000], 1),
    board("halflight", "Alder 154", ["ride", 40000], 0),
    jacket("halflight", "Timberline Shell", 0, "#be9167", ["gap", "timber"]),

    board("wrongfoot", "Shop Twin 152", undefined, 0),
    board("wrongfoot", "Shop Twin 149", ["gap", "track-change"], 2),
    board("wrongfoot", "Shop Twin 156", ["gap", "wrong-way-toll"], 1),

    board("obergrat", "Quarry 162", ["gates", 10], 0),
    board("obergrat", "Quarry 158", ["streak", 12], 1),
    board("obergrat", "Quarry 166", ["gates", 150], 2),
    jacket("obergrat", "Basalt Shell", 0, "#d48c5f", ["streak", 20]),

    board("murk", "Dusk 155", ["gap", "heads-up"]),
    jacket("murk", "Afterlight Shell", 0, "#e09585", ["gap", "lamplighter"]),

    board("clacker", "Traverse 161", ["high", 12]),

    board("bigduvet", "Inlet 148"),
    jacket("bigduvet", "Cove Anorak", 0, "#8bc1bd", ["hang", 3]),

    jacket("sundayriot", "Crew Shell", 0, "#d09c64", ["chain", 5000]),
    board("sundayriot", "Shaper 153", ["gap", "laundry-day"]),

    board("yowl", "Rope Tow 151", ["fly", 50]),
    jacket("yowl", "Hide Panel Shell", 0, "#d2a16a", ["fly", 100]),

    jacket("thirdthermos", "Ferry 3L", 1, "#dda14c", ["runs", 1]),
    board("thirdthermos", "Breakwater 157", ["runs", 10]),

    board("slicks", "Graphite 163", ["speed", 100]),
    jacket("slicks", "Service Coat", 0, "#91b4c1", ["speed", 125]),

    jacket("longway", "Silver Print Shell", 0, "#92a8c1", ["gap", "last-stop"]),
    board("longway", "Contact Sheet 157", ["gap", "cut-the-line"]),

    board("lastrun", "Yard 150", ["bails", 1]),
    jacket("lastrun", "Approach Coat", 0, "#cd644d", ["bails", 40]),
];

/** What each says over its own gear: its tagline or one of its ads. */
export const SAYS = Object.fromEntries(BRANDS.map(b => [b.id, b.tagline]));

const HINT = new Map(GAPS.map((g) => [g.id, g.hint.replace(/\.$/, "")]));

/** @param {[string, any]|undefined} need @param {any} have see `Have` in gear.js */
export function met(need, have) {
    if (!need) return true;
    const [what, n] = need;
    // A record not set yet is missing, and no number at all is not enough.
    return what === "gap" ? !!have.found[n] : MEASURES[what].of(have) >= n;
}

/** What `need` asks for, in plain words. */
export const asks = ([what, n]) => (what === "gap" ? HINT.get(n) : MEASURES[what].ask(n));

/** How far along the rider is, or "" for something done once or not begun. */
export function soFar([what, n], have) {
    if (what === "gap" || n <= 1) return "";
    const v = MEASURES[what].of(have) || 0;
    return v >= 1 ? MEASURES[what].so(v) : "";
}
