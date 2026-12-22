/**
 * Which sponsor the results screen thanks, and what it has to say. The run
 * picks it: each sponsor below notices one thing, and the one with the most to
 * notice speaks. When nobody does, the sponsors take turns.
 */

import { BRANDS, brandIndex, sponsorOf } from "../../brands/assign.js";

const NUM = (v) => Math.round(v).toLocaleString("en-US");

/**
 * [id, how strongly it noticed (1 or more is enough), what it says].
 * @type {[string, (r: any, at: any) => number, (r: any, at: any) => string][]}
 */
const NOTICES = [
    ["lastrun", (r) => (/Drifthound/.test(r.cause || "") ? 9 : r.bails / 3), (r) => (/Drifthound/.test(r.cause || "") ? "Mauled? That's page two." : "We'll be along shortly.")],
    ["slicks", (r) => (r.topSpeed * 3.6) / 115, (r) => `You did ${NUM(r.topSpeed * 3.6)} km/h. We'll be telling it as ${NUM(r.topSpeed * 3.6 * 2)}.`],
    ["obergrat", (r) => r.gates / 12, (r) => `${NUM(r.gates)} gates. We counted.`],
    ["yowl", (r) => r.bestPts / 2000, () => "We heard that one from the parking lot."],
    ["sundayriot", (r) => r.longestChain / 7, (r) => `${NUM(r.longestChain)} tricks in one chain. Somebody complained.`],
    ["clacker", (r) => (r.bails ? 0 : r.tricks / 12), (r) => `${NUM(r.tricks)} tricks, no falls. Walt didn't look up.`],
    ["wrongfoot", (r, at) => (at.of > 3 && at.place === at.of ? 1.4 : 0), () => "Your lowest one yet. We'd like to print it."],
    ["longway", (r) => r.distance / 4000, (r) => `You went ${(r.distance / 1000).toFixed(1)} km. There was a shorter way.`],
    ["bigduvet", (r) => (r.tricks || r.elapsed < 30 ? 0 : 1.2), () => "No tricks at all. That looked restful."],
    ["murk", (r, at) => (at.night ? 1.1 : 0), () => "Nobody saw that."],
];

/** What the others say when it is their turn. */
const TURN = {
    halflight: "Good morning. Keep it down.", wrongfoot: "If it felt strange, do it again the same way.", obergrat: "Your left turn was late.",
    murk: "Somebody just passed you.", clacker: "Eight screws hold you on. Go and look.", bigduvet: "Five more minutes.",
    sundayriot: "We heard your pants.", yowl: "The echo is free.", thirdthermos: "Sit down. You're dripping on the good stool.",
    slicks: "Slick outran his shadow. It caught up at lunch.", longway: "Sit on the left.", lastrun: "The tree's account differs.",
};

/**
 * @param {any} run the finished run (game/runs.js)
 * @param {{ night?: boolean, place?: number, of?: number, nth?: number, last?: number }} [at]
 *     `nth` counts runs, for turns; `last` is the sponsor of the run before, which waits a run
 * @returns {{ brand: number, name: string, says: string }}
 */
export function sponsorLine(run, at = {}) {
    let brand = -1, says = "", most = 1;
    for (const [id, notice, say] of NOTICES) {
        const v = notice(run, at), i = brandIndex(id);
        if (!(v >= most) || i === at.last) continue;
        [brand, says, most] = [i, say(run, at), v];
    }
    if (brand < 0) {
        // Runs next to each other never get the same one, unless a notice came between.
        brand = sponsorOf("loading-screen", at.nth ?? 0);
        if (brand === at.last) brand = sponsorOf("loading-screen", (at.nth ?? 0) + 1);
        says = TURN[BRANDS[brand].id];
    }
    return { brand, name: BRANDS[brand].name, says };
}
