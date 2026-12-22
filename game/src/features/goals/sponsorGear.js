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
    // Three boards named for the minutes left until sunrise: the numbers are theirs.
    board("halflight", "The One", ["ride", 1000], 2),
    board("halflight", "The Twelve", ["ride", 12000], 1),
    board("halflight", "The Forty", ["ride", 40000], 0),
    jacket("halflight", "The Early Coat", 0, "#7f9db5", ["gap", "timber"]),

    board("wrongfoot", "Long Dennis", undefined, 0),
    board("wrongfoot", "Eight Lefts", ["gap", "track-change"], 2),
    board("wrongfoot", "Team Photo", ["gap", "wrong-way-toll"], 1),

    // One length, one shape. The other two are the same board in their skis' prints.
    board("obergrat", "The Exception", ["gates", 10], 0),
    board("obergrat", "The Exception, Datum print", ["streak", 12], 1),
    board("obergrat", "The Exception, Compass print", ["gates", 150], 2),
    jacket("obergrat", "Foreman Jacket", 0, "#f0452a", ["streak", 20]),

    board("murk", "Somebody Else", ["gap", "heads-up"]),
    jacket("murk", "The Reversible Alibi", 0, "#c3c9d2", ["gap", "lamplighter"]),

    board("clacker", "Fig. 1 and Fig. 2", ["high", 12]),

    board("bigduvet", "The Daybed"),
    jacket("bigduvet", "The King", 0, "#ffdf83", ["hang", 3]),

    jacket("sundayriot", "The Defendant", 0, "#12b7b2", ["chain", 5000]),
    board("sundayriot", "Now in Louder", ["gap", "laundry-day"]),

    board("yowl", "The Gullet", ["fly", 50]),
    jacket("yowl", "Pump House Shell", 0, "#c8f531", ["fly", 100]),

    jacket("thirdthermos", "Tomato Soup, To Wear", 1, "#e0582f", ["runs", 1]),
    board("thirdthermos", "The Pull", ["runs", 10]),

    board("slicks", "The Thermometer", ["speed", 100]),
    jacket("slicks", "Counter Coat", 0, "#c2454a", ["speed", 125]),

    jacket("longway", "Purser's Coat", 0, "#4a74c4", ["gap", "last-stop"]),
    board("longway", "Detour", ["gap", "cut-the-line"]),

    board("lastrun", "Covered Area", ["bails", 1]),
    jacket("lastrun", "The Adjuster", 0, "#48b89e", ["bails", 40]),
];

/** What each says over its own gear: its tagline or one of its ads. */
export const SAYS = {
    halflight: "Good morning. Keep it down.", wrongfoot: "Both ends are the front.", obergrat: "There is also a snowboard.",
    murk: "Don't wave.", clacker: "Listen for it.", bigduvet: "Bring the bed.", sundayriot: "Turn that jacket down.",
    yowl: "Open wide.", thirdthermos: "Coldest person goes first.", slicks: "Waxed once. Still going.",
    longway: "Twice around, then we land.", lastrun: "Your deductible is one mitten.",
};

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
