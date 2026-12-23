/**
 * Which sponsor the results screen thanks, and what it has to say. The run
 * picks it: each sponsor below notices one thing, and the one with the most to
 * notice speaks. When nobody does, the sponsors take turns.
 */

import { BRANDS, brandIndex, sponsorOf } from "../../brands/assign.js";
import { GEAR, earned } from "./gear.js";
import { MEASURES } from "./sponsorGear.js";
import { GAPS } from "./gaps.js";

const NUM = (v) => Math.round(v).toLocaleString("en-US");

/**
 * [id, how strongly it noticed (1 or more is enough), what it says].
 * @type {[string, (r: any, at: any) => number, (r: any, at: any) => string][]}
 */
const NOTICES = [
    ["lastrun", (r) => (/Drifthound/.test(r.cause || "") ? 9 : r.bails / 3), () => "Check your heel fit before the next lap."],
    ["slicks", (r) => (r.topSpeed * 3.6) / 115, (r) => `Top speed of ${NUM(r.topSpeed * 3.6)} km/h.`],
    ["obergrat", (r) => r.gates / 12, (r) => `${NUM(r.gates)} gates cleared.`],
    ["yowl", (r) => r.bestPts / 2000, (r) => `${NUM(r.bestPts)} points in a single trick.`],
    ["sundayriot", (r) => r.longestChain / 7, (r) => `${NUM(r.longestChain)} linked tricks.`],
    ["clacker", (r) => (r.bails ? 0 : r.tricks / 12), (r) => `${NUM(r.tricks)} tricks without a fall.`],
    ["wrongfoot", (r, at) => (at.of > 3 && at.place === at.of ? 1.4 : 0), () => "Meet the crew at the rope tow."],
    ["longway", (r) => r.distance / 4000, (r) => `${(r.distance / 1000).toFixed(1)} km from the start.`],
    ["bigduvet", (r) => (r.tricks || r.elapsed < 30 ? 0 : 1.2), () => "Look for soft snow on the lee side."],
    ["murk", (r, at) => (at.night ? 1.1 : 0), () => "Rose lenses for the night shift."],
];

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
        says = BRANDS[brand].tagline;
    }
    return { brand, name: BRANDS[brand].name, says };
}

/** Capture at the start boundary. The announcement queue may lag behind a free ride. */
export function startGear(have, pin) {
    return { pin, owned: new Set(GEAR.filter(g => earned(g, have)).map(g => g.id)) };
}

function feat(g, have) {
    if (g.contract) return g.contract[2];
    if (g.sets) return g.sets === 1 ? "First set complete" : `${have.sets} sets complete`;
    if (g.gaps) return `${have.gaps} gaps found`;
    const [key, goal] = g.need;
    if (key === "gap") return "Landed " + GAPS.find(gap => gap.id === goal).name;
    const value = MEASURES[key].of(have);
    const n = Math.floor(value).toLocaleString("en-US");
    switch (key) {
        case "ride": return n + " m in all";
        case "gates": return n + " gates in all";
        case "bails": return goal === 1 ? "First fall" : n + " falls in all";
        case "runs": return goal === 1 ? "First run finished" : n + " runs in all";
        case "streak": return n + " gates in a row";
        case "speed": return n + " km/h";
        case "fly": return n + " m across in one jump";
        case "high": return n + " m above the snow";
        case "hang": return (Math.floor(value * 10) / 10).toFixed(1) + " s in the air";
        case "chain": return n + " points in one chain";
    }
}

/** Only real unlocks can displace the ordinary rotating sponsor. */
export function runReward(start, have) {
    if (!start) return null;
    const fresh = GEAR.filter(g => !start.owned.has(g.id) && earned(g, have));
    if (!fresh.length) return null;
    const gap = g => g.need?.[0] === "gap";
    const item = fresh.find(g => g.id === "thirdthermos-jacket")
        || fresh.find(g => gap(g) && g.need[1] === start.pin) || fresh.find(gap) || fresh[0];
    const brand = item.brand === undefined ? null : BRANDS[item.brand];
    const says = brand?.reward?.item === item.id ? brand.reward.note : brand?.tagline || "";
    return { item, brand, says, feat: feat(item, have), more: fresh.length - 1 };
}
