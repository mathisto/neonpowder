import { careerKey, inCareer } from "../../core/career.js";
/**
 * Gear: jackets, board designs and edge glows, earned by finishing sets of
 * goals or finding gaps, and the sponsors' boards and jackets
 * (sponsorGear.js), earned by what each sponsor cares about. Nothing is sold
 * and nothing is random: each item says what earns it. The first of each kind
 * is what the rider has always worn.
 *
 * Jacket colors are linear albedo in the character palette's slots (see
 * PALETTE in character/character.js, which explains why they run dark and
 * saturated): shell, yoke, trim, pants. `net` is the color friends in a room
 * see on the rider and the name tag.
 */

import { SPONSOR_GEAR, asks, met } from "./sponsorGear.js";

const KEY = careerKey("neonpowder.gear.v1");

/**
 * `brand` is the sponsor's number (brands/data.js); our own gear has none.
 * @typedef {{ id: string, slot: "jacket"|"board"|"glow", name: string, sets?: number, gaps?: number,
 *   contract?: [string, number, string], brand?: number, deck?: number, need?: [string, any] }} Item
 * What the rider has done: sets of goals finished, gaps found (how many, and
 * which), the trick system's bests and the totals of game/runs.js.
 * @typedef {{ awards?: Set<string>, sets: number, gaps: number, found: Record<string, any>, records: any, lifetime: any }} Have
 */

/** Our own. */
export const HOUSE_GEAR = [
    { id: "magenta", slot: "jacket", name: "Magenta Shell", net: "",
        shell: [0.56, 0.018, 0.30], yoke: [0.02, 0.01, 0.06], trim: [0.01, 0.42, 0.56], pants: [0.03, 0.022, 0.048] },
    { id: "cathode", slot: "jacket", name: "Cold Cathode", sets: 1, net: "#22f3ff",
        shell: [0.012, 0.36, 0.52], yoke: [0.008, 0.012, 0.06], trim: [0.56, 0.018, 0.30], pants: [0.018, 0.022, 0.05] },
    { id: "lime", slot: "jacket", name: "Sour Lime", gaps: 6, net: "#d7ff3a",
        shell: [0.30, 0.50, 0.010], yoke: [0.02, 0.01, 0.06], trim: [0.56, 0.018, 0.30], pants: [0.026, 0.024, 0.034] },
    { id: "taillight", slot: "jacket", name: "Taillight", sets: 3, net: "#ff4350",
        shell: [0.56, 0.016, 0.022], yoke: [0.03, 0.006, 0.012], trim: [0.55, 0.30, 0.02], pants: [0.028, 0.026, 0.03] },
    { id: "ultraviolet", slot: "jacket", name: "Ultraviolet", sets: 5, net: "#9a5cff",
        shell: [0.16, 0.02, 0.54], yoke: [0.012, 0.006, 0.04], trim: [0.32, 0.52, 0.01], pants: [0.022, 0.016, 0.05] },
    { id: "sodium", slot: "jacket", name: "Sodium Lamp", sets: 7, net: "#ffa23a",
        shell: [0.60, 0.19, 0.008], yoke: [0.012, 0.03, 0.08], trim: [0.01, 0.42, 0.56], pants: [0.014, 0.02, 0.05] },
    { id: "aurora", slot: "jacket", name: "Aurora", gaps: 14, net: "#34ffa2",
        shell: [0.010, 0.34, 0.16], yoke: [0.10, 0.012, 0.32], trim: [0.42, 0.03, 0.46], pants: [0.02, 0.012, 0.055] },
    { id: "blackout", slot: "jacket", name: "Blackout", sets: 10, net: "#6d5a9c",
        shell: [0.014, 0.012, 0.02], yoke: [0.56, 0.018, 0.30], trim: [0.01, 0.42, 0.56], pants: [0.012, 0.011, 0.016] },
    { id: "first-tracks", slot: "jacket", name: "First Tracks", gaps: 26, net: "#f2eefe",
        shell: [0.60, 0.61, 0.66], yoke: [0.012, 0.36, 0.52], trim: [0.56, 0.018, 0.30], pants: [0.20, 0.21, 0.26] },

    { id: "chevron", slot: "board", name: "Chevron" },
    { id: "equalizer", slot: "board", name: "Equalizer", sets: 2 },
    { id: "contour", slot: "board", name: "Contour Lines", gaps: 3 },
    { id: "grid", slot: "board", name: "Night Grid", sets: 4 },
    { id: "last-light", slot: "board", name: "Last Light", gaps: 10 },
    { id: "bolt", slot: "board", name: "Short Circuit", sets: 6 },
    { id: "checkpoint", slot: "board", name: "Checkpoint", sets: 9 },
    { id: "constellation", slot: "board", name: "Constellation", gaps: 22 },
    { id: "teeth", slot: "board", name: "Hound Teeth", sets: 12 },

    { id: "glow-magenta", slot: "glow", name: "Magenta", rgb: [1.0, 0.17, 0.82] },
    { id: "glow-ice", slot: "glow", name: "Ice", sets: 8, rgb: [0.10, 0.90, 1.0] },
    { id: "glow-acid", slot: "glow", name: "Acid", gaps: 18, rgb: [0.70, 1.0, 0.12] },
    { id: "glow-ember", slot: "glow", name: "Ember", sets: 14, rgb: [1.0, 0.36, 0.06] },
];
/** @type {any[]} */
const contracts = {
    "halflight-board3": ["perfects", 6, "Time 6 perfect jumps"],
    "halflight-board2": ["perfects", 12, "Time 12 perfect jumps"],
    "halflight-board": ["perfects", 20, "Time 20 perfect jumps"],
    "wrongfoot-board": ["longestChain", 6, "Bank 6 linked tricks"],
    "obergrat-board": ["gates", 15, "Clear 15 gates"],
    "obergrat-board2": ["gates", 22, "Clear 22 gates"],
    "obergrat-board3": ["gates", 32, "Clear 32 gates"],
    "obergrat-jacket": ["gates", 40, "Clear 40 gates"],
    "clacker-board": ["bestChain", 18000, "Bank an 18,000 point chain"],
    "bigduvet-board": ["clean", 6, "Land 6 tricks without a single fall"],
    "bigduvet-jacket": ["clean", 12, "Land 12 tricks without a single fall"],
    "sundayriot-jacket": ["bestChain", 35000, "Bank a 35,000 point chain"],
    "yowl-board": ["score", 45000, "Score 45,000"],
    "yowl-jacket": ["score", 90000, "Score 90,000"],
    "thirdthermos-jacket": ["tricks", 10, "Land 10 tricks"],
    "thirdthermos-board": ["tricks", 30, "Land 30 tricks"],
    "slicks-board": ["topSpeed", 120 / 3.6, "Reach 120 km/h"],
    "slicks-jacket": ["topSpeed", 135 / 3.6, "Reach 135 km/h"],
    "lastrun-board": ["clean", 18, "Land 18 tricks without a single fall"],
    "lastrun-jacket": ["longestChain", 12, "Bank 12 linked tricks"],
};
export function careerItem(g) {
    const contract = contracts[g.id];
    if (contract) return { ...g, need: undefined, contract };
    if (g.id === "magenta") return { ...g, name: "Loaner shell", shell: [0.09, 0.14, 0.19], yoke: [0.03, 0.04, 0.05], trim: [0.28, 0.22, 0.16] };
    if (g.id === "chevron") return { ...g, name: "Rental 156" };
    if (g.id === "glow-magenta") return { ...g, name: "Unlit", rgb: [0, 0, 0] };
    return g;
}
const catalog = [...HOUSE_GEAR, ...SPONSOR_GEAR];
export const GEAR = inCareer ? catalog.map(careerItem) : catalog;

export const SLOTS = [["jacket", "Jackets"], ["board", "Boards"], ["glow", "Edge glow"]];
const FIRST = { jacket: "magenta", board: "chevron", glow: "glow-magenta" };
export const GEAR_BY_ID = new Map(GEAR.map((g) => [g.id, g]));

/** @param {Item} g @param {Have} have */
export function earned(g, have) {
    if (have.awards) return have.awards.has(g.id);
    if (g.contract) return (have.lifetime.events?.[g.contract[0]] ?? 0) >= g.contract[1];
    return (!g.sets || have.sets >= g.sets) && (!g.gaps || have.gaps >= g.gaps) && met(g.need, have);
}

/** What earns an item, for its tile. @param {Item} g */
export function howTo(g) {
    if (g.contract) return g.contract[2] + " in one completed run";
    if (g.need) return asks(g.need);
    if (g.sets) return g.sets === 1 ? "Finish a set of goals" : `Finish ${g.sets} sets of goals`;
    return g.gaps ? `Find ${g.gaps} gaps` : "";
}

/** The next item that finishing sets earns, or null. */
export function nextBySets(sets) {
    return GEAR.filter((g) => g.sets > sets).sort((a, b) => a.sets - b.sets)[0] || null;
}

/** "the Taillight jacket", for a sentence. */
export function called(g) {
    const name = "the " + g.name.replace(/^The /, "");
    if (g.slot === "jacket") return /(Coat|Jacket)$/.test(name) ? name : name + " jacket";
    return name + (g.slot === "board" ? " board" : " edge glow");
}

/** What the rider wears, saved, and put on the rider. */
export class Wardrobe {
    constructor(storage) {
        this.worn = { ...FIRST };
        try {
            this.storage = storage ?? globalThis.localStorage;
            const s = JSON.parse(this.storage.getItem(KEY) || "{}") || {};
            for (const k of Object.keys(FIRST)) if (GEAR_BY_ID.get(s[k])?.slot === k) this.worn[k] = s[k];
        } catch { /* storage blocked */ }
    }

    get(slot) {
        return GEAR_BY_ID.get(this.worn[slot]);
    }

    /** Take off anything that is not earned (a wiped book, an edited save). @param {Have} have */
    check(have) {
        for (const k of Object.keys(FIRST)) if (!earned(this.get(k), have)) this.worn[k] = FIRST[k];
    }

    wear(id) {
        const g = GEAR_BY_ID.get(id);
        if (!g) return;
        this.worn[g.slot] = id;
        try { this.storage.setItem(KEY, JSON.stringify(this.worn)); } catch { /* storage full */ }
    }
}
