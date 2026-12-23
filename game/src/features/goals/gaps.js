import { careerKey } from "../../core/career.js";
/**
 * Named gaps, and the book of the ones found.
 *
 * A gap is a line worth remembering: one landing that does something specific
 * with what the mountain put there. Each has a test over the description in
 * air.js. Landing it marks it in the book. The best two of one air also join
 * the chain with the points below, on top of what the trick system already
 * pays for the trick and for clearing things, so the plain ones are small. The
 * points never drop for a repeat, and a bail earns nothing.
 *
 * In one `group` only the hardest pays: over two towers is not also over one.
 */

const KEY = careerKey("neonpowder.gaps.v1");
/** Most gaps one air pays for. */
export const PAID_MAX = 2;

/** @type {{ id: string, name: string, hint: string, group: string, points: number, test: (c: any) => boolean }[]} */
export const GAPS = [
    // Lifts
    { id: "toll-free", name: "Toll Free", group: "tower", points: 200,
        hint: "Fly over a lift tower.", test: (c) => c.n.tower > 0 },
    { id: "wrong-way-toll", name: "Wrong Way Toll", group: "tower", points: 600,
        hint: "Take off switch and fly over a lift tower.", test: (c) => c.n.tower > 0 && c.switch0 },
    { id: "tower-twister", name: "Tower Twister", group: "tower", points: 900,
        hint: "Spin a 720 or more over a lift tower.", test: (c) => c.n.tower > 0 && c.spin >= 720 },
    { id: "double-toll", name: "Double Toll", group: "tower", points: 1600,
        hint: "Fly over two lift towers in one air.", test: (c) => c.n.tower + c.n.terminal > 1 },
    { id: "last-stop", name: "Last Stop", group: "terminal", points: 250,
        hint: "Fly over the wheel at the end of a lift.", test: (c) => c.n.terminal > 0 },
    { id: "roof-rack", name: "Roof Rack", group: "terminal", points: 150,
        hint: "Fly over a lift hut.", test: (c) => c.n.hut > 0 },
    { id: "station-break", name: "Station Break", group: "terminal", points: 800,
        hint: "Fly over a lift hut and the wheel beside it in one air.", test: (c) => c.n.hut > 0 && c.n.terminal > 0 },
    { id: "cut-the-line", name: "Cut the Line", group: "lift", points: 150,
        hint: "Cross a chairlift above both ropes.", test: (c) => c.n.lift > 0 },
    { id: "laundry-day", name: "Laundry Day", group: "lift", points: 1200,
        hint: "Cross a chairlift above both ropes with two flips.", test: (c) => c.n.lift > 0 && c.flips >= 2 },

    // Lights
    { id: "lamplighter", name: "Lamplighter", group: "light", points: 200,
        hint: "Fly over a light tower at night.", test: (c) => c.n.light > 0 },
    { id: "long-exposure", name: "Long Exposure", group: "light", points: 700,
        hint: "Fly over a light tower holding one grab for a second.", test: (c) => c.n.light > 0 && c.longGrab >= 1 },
    { id: "two-bulbs", name: "Two Bulbs", group: "light", points: 1800,
        hint: "Fly over two light towers in one air.", test: (c) => c.n.light > 1 },
    { id: "power-line", name: "Power Line", group: "mix", points: 1200,
        hint: "Clear a lift and a light tower in one air.",
        test: (c) => c.n.light > 0 && c.n.tower + c.n.terminal + c.n.lift > 0 },

    // Trees
    { id: "timber", name: "Timber", group: "tree", points: 250,
        hint: "Fly over three trees in one air.", test: (c) => c.n.tree >= 3 },
    { id: "canopy-flip", name: "Canopy Flip", group: "tree", points: 700,
        hint: "Flip over three trees in one air.", test: (c) => c.n.tree >= 3 && c.flips > 0 },
    { id: "evergreen-express", name: "Evergreen Express", group: "tree", points: 1100,
        hint: "Fly over six trees in one air.", test: (c) => c.n.tree >= 6 },

    // Snow guns and whales
    { id: "fan-mail", name: "Fan Mail", group: "gun", points: 150,
        hint: "Fly over a snow gun.", test: (c) => c.n.gun > 0 },
    { id: "blowhole", name: "Blowhole", group: "gun", points: 700,
        hint: "Fly over a snow gun and land on the mound of snow it made.", test: (c) => c.ownWhale },
    { id: "breach", name: "Breach", group: "whale", points: 400,
        hint: "Take off from a snow gun's mound and fly 40 m.", test: (c) => c.fromWhale && c.distance >= 40 },

    // Riders
    { id: "heads-up", name: "Heads Up", group: "rider", points: 150,
        hint: "Fly over another rider.", test: (c) => c.n.rider > 0 },
    { id: "photo-bomb", name: "Photo Bomb", group: "rider", points: 500,
        hint: "Flip over another rider.", test: (c) => c.n.rider > 0 && c.flips > 0 },
    { id: "crowd-surf", name: "Crowd Surf", group: "rider", points: 800,
        hint: "Fly over two riders in one air.", test: (c) => c.n.rider > 1 },
    { id: "leash-law", name: "Leash Law", group: "hound", points: 1500,
        hint: "Fly over the Drifthound while it hunts.", test: (c) => c.hound },

    // Steel
    { id: "loading-dock", name: "Loading Dock", group: "rail", points: 300,
        hint: "Jump from a kicker down onto a rail.", test: (c) => c.launch === "kicker" && c.toRail && !c.toCable },
    { id: "track-change", name: "Track Change", group: "rail", points: 500,
        hint: "Jump from one rail to the next without touching snow.",
        test: (c) => c.newRail && !c.fromCable && !c.toCable },
    { id: "high-wire", name: "High Wire", group: "rail", points: 350,
        hint: "Jump from a kicker up onto a lift rope.", test: (c) => c.launch === "kicker" && c.toCable },
    { id: "rope-swap", name: "Rope Swap", group: "rail", points: 1000,
        hint: "Hop from one rope of a lift to the other.", test: (c) => c.ropeSwap },
    { id: "next-stop", name: "Next Stop", group: "rail", points: 1000,
        hint: "Pop off a lift rope and land past the tower on the same rope, 15 m on.",
        test: (c) => c.ropeHop && c.distance >= 15 },
    { id: "wire-transfer", name: "Wire Transfer", group: "rail", points: 1300,
        hint: "Jump between a lift rope and a park rail.", test: (c) => c.newRail && c.fromCable !== c.toCable },
    { id: "off-the-hook", name: "Off the Hook", group: "from-rail", points: 450,
        hint: "Pop off a rail or a rope and clear something.", test: (c) => c.fromRail && c.total > 0 },

    // Lines
    { id: "storm-drain", name: "Storm Drain", group: "pipe", points: 800,
        hint: "Jump right across a halfpipe, deck to deck.", test: (c) => c.pipe },
    { id: "off-the-map", name: "Off the Map", group: "gates", points: 600,
        hint: "Take off between two gates and clear something.", test: (c) => c.midGates && c.total > 0 },
    { id: "grand-tour", name: "Grand Tour", group: "mix", points: 1400,
        hint: "Clear three different kinds of thing in one air.", test: (c) => c.kinds >= 3 },
    { id: "everything-must-go", name: "Everything Must Go", group: "mix", points: 3000,
        hint: "Clear four different kinds of thing in one air.", test: (c) => c.kinds >= 4 },

    // Sheer size
    { id: "long-shot", name: "Long Shot", group: "size", points: 200,
        hint: "Fly 75 m.", test: (c) => c.distance >= 75 },
    { id: "nosebleed", name: "Nosebleed", group: "size", points: 500,
        hint: "Get 20 m above the snow.", test: (c) => c.height >= 20 },
    { id: "century", name: "Century", group: "size", points: 800,
        hint: "Fly 100 m.", test: (c) => c.distance >= 100 },
    { id: "long-haul", name: "Long Haul", group: "size", points: 2200,
        hint: "Fly 150 m.", test: (c) => c.distance >= 150 },
];

const BY_ID = new Map(GAPS.map((g) => [g.id, g]));

/** Every gap this air makes, hardest first. */
export function gapsIn(c) {
    return GAPS.filter((g) => g.test(c)).sort((a, b) => b.points - a.points);
}

/** Of those, the ones that pay: the best of each group, two at most. */
export function paidGaps(found) {
    const out = [];
    for (const g of found) {
        if (out.length < PAID_MAX && !out.some((o) => o.group === g.group)) out.push(g);
    }
    return out;
}

/** Which gaps were landed, how often, and the best air each was part of. */
export class GapBook {
    constructor(storage) {
        /** @type {Record<string, { n: number, best: number, at: number }>} */
        this.found = {};
        /** A gap shown on the HUD to try for, by id, or "". */
        this.pin = "";
        try {
            this.storage = storage ?? globalThis.localStorage;
            const s = JSON.parse(this.storage.getItem(KEY) || "{}") || {};
            for (const [id, v] of Object.entries(s.found || {})) {
                if (BY_ID.has(id) && v?.n > 0) this.found[id] = { n: v.n, best: v.best || 0, at: v.at || 0 };
            }
            if (BY_ID.has(s.pin)) this.pin = s.pin;
        } catch { /* storage blocked: this session only */ }
    }

    get count() {
        return Object.keys(this.found).length;
    }

    get pinned() {
        return BY_ID.get(this.pin) || null;
    }

    /** Mark one as landed in an air worth `score`. Returns true the first time. */
    land(id, score) {
        const f = this.found[id];
        if (f) {
            f.n++;
            f.best = Math.max(f.best, score);
        } else {
            this.found[id] = { n: 1, best: score, at: Date.now() };
        }
        this.save();
        return !f;
    }

    setPin(id) {
        this.pin = id;
        this.save();
    }

    save() {
        try {
            this.storage.setItem(KEY, JSON.stringify({ found: this.found, pin: this.pin }));
        } catch { /* storage full or blocked */ }
    }
}
