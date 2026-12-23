import { GEAR_BY_ID } from "./gear.js";
import { careerKey } from "../../core/career.js";
import { BRANDS } from "../../brands/assign.js";

// In-game figures only. A clip is a line in the rider's local log, not a
// recording or a network post. Replays can be off without affecting pay.
const KEY = careerKey("neonpowder.season.v1");
export const USED = [
    { id: "contour", price: 80 },
    { id: "equalizer", price: 80 },
    { id: "grid", price: 165 },
    { id: "cathode", price: 125 },
    { id: "aurora", price: 245 },
    { id: "last-light", price: 375 },
    { id: "constellation", price: 640 },
];

export const OFFERS = [
    ["thirdthermos", 150, "Land 10 tricks", r => r.tricks >= 10],
    ["wrongfoot", 150, "Link 5 tricks", r => r.longestChain >= 5],
    ["halflight", 300, "Time 6 perfect jumps", r => r.perfects >= 6],
    ["obergrat", 300, "Pass 12 gates", r => r.gates >= 12],
    ["murk", 550, "Bank a 10,000 point chain", r => r.bestChain >= 10000],
    ["bigduvet", 550, "Ride 1,200 m without falling", r => r.distance >= 1200 && !r.bails],
    ["sundayriot", 950, "Link 9 tricks", r => r.longestChain >= 9],
    ["yowl", 950, "Score 4,000 in one landing", r => r.bestPts >= 4000],
    ["clacker", 1500, "Land 15 tricks without falling", r => r.tricks >= 15 && !r.bails],
    ["slicks", 1500, "Reach 120 km/h", r => r.topSpeed >= 120 / 3.6],
    ["longway", 2400, "Score 70,000 points", r => r.score >= 70000],
    ["lastrun", 2400, "Link 12 tricks without falling all run", r => r.longestChain >= 12 && !r.bails],
].map(([id, fans, task, met]) => ({ id, fans, task, met, name: BRANDS.find(b => b.id === id).name }));

const count = n => Number.isSafeInteger(n) && n > 0 ? n : 0;
const offer = id => OFFERS.find(b => b.id === id);

export class Season {
    constructor(storage, veteran = false) {
        let saved;
        try {
            this.storage = storage ?? globalThis.localStorage;
            saved = JSON.parse(this.storage.getItem(KEY));
        } catch { /* session only */ }
        this.passed = saved ? saved.passed === true : veteran;
        this.cash = count(saved?.cash);
        this.fans = count(saved?.fans);
        this.items = new Set(Array.isArray(saved?.items) ? saved.items : []);
        this.teams = new Set(OFFERS.filter(b => Array.isArray(saved?.teams) && saved.teams.includes(b.id)).map(b => b.id));
        this.community = saved?.community === true;
        this.clips = Array.isArray(saved?.clips) ? saved.clips.filter(c => typeof c?.title === "string").slice(0,6) : [];
        this.signed = offer(saved?.signed) ?? null;
        this.last = count(saved?.last);
        // Persist the starting state before the first failed lesson can turn
        // an unschooled rider into a veteran on a reload.
        if (!saved) this.save();
    }

    save() {
        try {
            this.storage.setItem(KEY, JSON.stringify({
                passed: this.passed, cash: this.cash, fans: this.fans, items: [...this.items],
                community: this.community, teams: [...this.teams], signed: this.signed?.id, clips: this.clips, last: this.last,
            }));
            this.unsaved = false;
        } catch { this.unsaved = true; }
    }

    hasBoard(owned) {
        return [...owned].some(id => id !== "chevron" && GEAR_BY_ID.get(id)?.slot === "board");
    }

    buy(id, owned) {
        const piece = USED.find(x => x.id === id);
        if (!this.passed || !piece || piece.price > this.cash || owned.has(id) || this.items.has(id)) return false;
        if (GEAR_BY_ID.get(id)?.slot !== "board" && !this.hasBoard(owned)) return false;
        this.cash -= piece.price;
        this.items.add(id);
        this.save();
        return true;
    }

    sign(id, owned) {
        const b = offer(id);
        if (!this.passed || !b || this.fans < b.fans || this.teams.has(id) || !this.hasBoard(owned)) return false;
        this.signed = b;
        this.save();
        return true;
    }

    settle(r, { passed = false, goal = "", owned }) {
        if (r.at === this.last) return null;
        const lesson = r.mode === "lesson";
        if (lesson ? this.passed || !passed : !this.passed) return null;
        const team = !lesson && this.signed?.met(r) ? this.signed : null;
        if (!lesson && !goal && !team && !r.bestPts) return null;
        this.last = r.at;
        this.passed = true;
        const quality = Math.min(85, Math.round(Math.sqrt(r.bestPts || 0) + Math.min(12, r.longestChain || 0) * 3));
        const pay = 12 + Math.floor(quality / 2);
        const cash = lesson ? 35 : (this.community ? Math.floor(pay / 2) : pay) + (goal ? 55 : 0) + (team ? 120 : 0);
        const fans = lesson ? 15 : (8 + quality) * (this.community ? 2 : 1) + (goal ? 55 : 0) + (team ? 125 : 0);
        const title = lesson ? "First linked turns" : r.best || goal || team?.task || "Clean landing";
        this.cash += cash;
        this.fans += fans;
        let item;
        if (team) {
            this.teams.add(team.id);
            this.signed = null;
            item = [...GEAR_BY_ID.values()].find(g => g.id.startsWith(team.id + "-") && g.slot === "board" && !owned.has(g.id))
                || [...GEAR_BY_ID.values()].find(g => g.id.startsWith(team.id + "-") && !owned.has(g.id));
            if (item) this.items.add(item.id);
        }
        const clip = { title, cash, fans, sponsor: team?.name, community: !lesson && this.community };
        this.clips.unshift(clip);
        this.clips.length = Math.min(6, this.clips.length);
        this.save();
        return { ...clip, item };
    }
}

// The first 110 meters of the existing starter slope. Use distance traveled
// across the slope to judge the turns, so tapping left/right at rest fails.
export function lessonMode() {
    return {
        id: "lesson", name: "Bunny hill", order: -1, seconds: 40,
        blurb: "Turn both ways and ride 110 m downhill without falling.",
        start(runs) {
            runs.stats.lesson = { left: false, right: false, low: 0, high: 0, passed: false };
            runs.game.placeRider(0, 0, { speed: 6 });
        },
        update(dt, runs) {
            if (dt <= 0) return;
            const ch = runs.game.character, { x, z } = ch.position, l = runs.stats.lesson;
            if (ch.grounded && !ch.rail && !ch.bail && z > 1) {
                l.low = Math.min(l.low, x);
                l.high = Math.max(l.high, x);
                l.left ||= l.high - x >= 2;
                l.right ||= x - l.low >= 2;
            }
            if (runs.stats.bails || ch.bail > 0) return runs.finish("Try again");
            if (z >= 110 && ch.grounded) {
                l.passed = l.left && l.right;
                runs.finish(l.passed ? "Pass earned" : "Try again");
            }
        },
    };
}
