import { careerKey } from "../../core/career.js";
/**
 * The six rivals: who they are, how they ride, and what they remember.
 *
 * A rider's `style` numbers feed the line planner (planner.js) and the brain
 * (raceBrain.js):
 *   pace     share of the difficulty's racing speed they hold
 *   groom    how much they value a groomed lane over the straight line, 0..1
 *   trees    how much a stand of trees costs them: 1 stays out, 0 goes through
 *   ramps    pull toward kickers (positive) or away (negative)
 *   start    how good their start is, 0..1
 *   shove    how hard they lean on whoever is beside them, 0..1
 *
 * Memory is one record per rival in localStorage: races, their wins and
 * yours, and a grudge, 0 to 3, with the reason for it. A grudge puts them on
 * the start line more often, makes them ride at you, and at 2 they bring a pole.
 */

import { BRANDS, brandIndex } from "../../brands/assign.js";
import { deckOf, dye, wear } from "../../npc/sponsored.js";

const KEY = careerKey("corduroy.rivals.v1");

/**
 * A rival in their sponsor's clothes, on their sponsor's board. Each has one sponsor for both:
 *
 *   Quill     Obergrat        measures everything, and so do they
 *   Bracken   Kachunk         makes loud, heavy contact and rides away from it
 *   Paloma    Sunday Racket   wants to be watched from the lift
 *   Fenn      Uncle Slick's   points it straight, trees or not, and tells it well afterward
 *   Ottoline  Halflight       is gone before anyone else is up
 *   Sorrel    Whom            is noticed at the bottom
 *
 * `sponsor` is the brand's id, not a name to show. `fit` is the outfit's name in brands/data.js, `look` is npc/wardrobe.js, `skin` is linear.
 * `more` sets rows of the palette after that: 5 trim, 8 lens, 14 hair, 15 backpack.
 */
function team(sponsor, gear, fit, skin, look, more = {}) {
    const brand = brandIndex(sponsor), n = BRANDS[brand].outfits.findIndex((o) => o.name === fit);
    const rows = Object.assign([[], [], [0.23, 0.225, 0.205, 0.82], [], [...skin, 0.85], [], [0.02, 0.02, 0.024, 0.72], []], { look });
    wear(rows, brand, n);
    for (const [i, row] of Object.entries(more)) rows[i] = row;
    // Skis wear the base art, a name from tip to tail, where there is one: it takes the squeeze best.
    rows.deck = gear === "ski" && BRANDS[brand].base >= 0 ? BRANDS[brand].base : deckOf(brand);
    return { sponsor, gear, outfit: rows };
}

export const CAST = [
    {
        id: "quill", name: "Quill", does: "Tucks and stays on the corduroy.", color: "#ff8a73",
        ...team("obergrat", "ski", "Works Team", [0.3, 0.2, 0.15],
            { hat: "helmet", top: "shell", legs: "slim", build: -1, height: 1.05, pattern: "diagonal" }, { 8: [0.55, 0.56, 0.6, 0.1] }),
        style: { pace: 1.02, groom: 1, trees: 1.2, ramps: -0.6, start: 0.7, shove: 0 },
        lines: {
            before: ["Stay off my lane.", "I measured this one."],
            knock: ["You put me in the snow. I wrote it down.", "I have the time and the place."],
            close: ["Under a second. Again.", "You had the better wax."],
            won: ["As measured.", "The groomed line was open. You could have taken it."],
            lost: ["I'll check my numbers.", "Fine. Faster."],
        },
    },
    {
        id: "bracken", name: "Bracken", does: "Rides close and swings first.", color: "#ffcf4a",
        ...team("clacker", "board", "Second Shift", [0.22, 0.14, 0.09],
            { hat: "beanie", top: "vest", legs: "baggy", build: 1, height: 1.05, pattern: "plain" }, { 5: [0.03, 0.03, 0.034, 0.68], 8: [0.95, 0.36, 0.05, 0.1] }),
        style: { pace: 0.98, groom: 0.5, trees: 0.8, ramps: 0, start: 0.45, shove: 1 },
        lines: {
            before: ["Plenty of room. For me.", "Bring a helmet."],
            knock: ["Good hit. My turn.", "Now it's a race."],
            close: ["Next time I lean harder.", "You were right there and I missed."],
            won: ["You looked tired.", "Told you there was room."],
            lost: ["You're quick when you're scared.", "Enjoy it."],
        },
    },
    {
        id: "paloma", name: "Paloma", does: "Takes every ramp and lands faster.", color: "#6fdcd6",
        ...team("sundayriot", "board", "The Defendant", [0.135, 0.095, 0.072],
            { hat: "hair", top: "shell", legs: "baggy", build: -1, height: 0.97, pattern: "sleeves" }, { 8: [0.95, 0.13, 0.62, 0.1], 14: [0.05, 0.018, 0.012, 0.5] }),
        style: { pace: 1.02, groom: 0.3, trees: 0.7, ramps: 1.6, start: 0.6, shove: 0 },
        lines: {
            before: ["I counted the ramps.", "Look up now and then."],
            knock: ["You hit me mid-air. Really?", "I had that landed."],
            close: ["I should have skipped the grab.", "One more ramp and I had you."],
            won: ["Did you see the second one?", "The air was worth it."],
            lost: ["I still landed everything.", "Boring line. Good time."],
        },
    },
    {
        id: "fenn", name: "Fenn", does: "Cuts through the trees.", color: "#8fd97a",
        ...team("slicks", "board", "The Tin", [0.36, 0.25, 0.19],
            { hat: "hood", top: "shell", legs: "slim", build: 0, height: 0.99, pattern: "yoke" }, { 8: [0.1, 0.75, 0.55, 0.1] }),
        style: { pace: 0.97, groom: 0, trees: 0.12, ramps: 0, start: 0.55, shove: 0.2 },
        lines: {
            before: ["There's a shorter way.", "See you at the bottom. Not before."],
            knock: ["The trees are kinder than you.", "I know where you turn now."],
            close: ["One tree. One.", "I came out of the woods late."],
            won: ["You went around, didn't you.", "Short line."],
            lost: ["Somebody showed you the gap.", "That one had too few trees."],
        },
    },
    {
        id: "ottoline", name: "Ottoline", does: "First off the line, slower by the end.", color: "#ffc6a6",
        ...team("halflight", "ski", "One", [0.07, 0.045, 0.03],
            { hat: "helmet", top: "puffer", legs: "slim", build: 0, height: 0.94, pattern: "band" }, { 8: [0.12, 0.35, 0.95, 0.1] }),
        style: { pace: 1, groom: 0.7, trees: 1, ramps: -0.3, start: 1, shove: 0.1, fade: 0.09 },
        lines: {
            before: ["You'll see my back first.", "I like the first half."],
            knock: ["Rude. And early.", "I was winning when you did that."],
            close: ["Ten meters shorter and I win.", "My legs went."],
            won: ["Start fast. That's all of it.", "You never caught up."],
            lost: ["I led for a while.", "Long course."],
        },
    },
    {
        id: "sorrel", name: "Sorrel", does: "Sits behind you, passes late.", color: "#d2a6ff",
        ...team("murk", "board", "Third Chair Along", [0.3, 0.2, 0.15],
            { hat: "beanie", top: "puffer", legs: "baggy", build: 1, height: 1.0, pattern: "plain", pack: 1 }, { 8: [0.55, 0.56, 0.6, 0.1], 15: [...dye([0.1022, 0.0284, 0.4564]), 0.6] }),
        style: { pace: 1, groom: 0.6, trees: 0.6, ramps: 0, start: 0.35, shove: 0.3, late: 0.09 },
        lines: {
            before: ["I'll be right behind you.", "Go on. After you."],
            knock: ["I was only following.", "You looked back. Good."],
            close: ["I waited one gate too long.", "Next time I go sooner."],
            won: ["Thanks for the tow.", "You didn't look back."],
            lost: ["You kept something for the end.", "I couldn't get out of your spray."],
        },
    },
];

export const byId = (id) => CAST.find((c) => c.id === id);

const blank = () => ({ races: 0, won: 0, lost: 0, grudge: 0, why: "" });

/** What they remember, by rival id. */
export class Memory {
    constructor() {
        this.of = {};
        let saved = {};
        try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* storage blocked */ }
        for (const c of CAST) this.of[c.id] = { ...blank(), ...saved[c.id] };
    }

    save() {
        try { localStorage.setItem(KEY, JSON.stringify(this.of)); } catch { /* this session only */ }
    }

    clear() {
        for (const c of CAST) this.of[c.id] = blank();
        this.save();
    }

    /**
     * After a race. A knockdown is worth two, losing by under a second one;
     * a rival who beat the player calls it even a step at a time.
     * @param {string} id
     * @param {{ knocks: number, beatPlayer: boolean, gap: number }} r gap: seconds between them, always positive
     * @returns {"knock"|"close"|"won"|"lost"} what they have to say about it
     */
    race(id, { knocks, beatPlayer, gap }) {
        const m = this.of[id];
        m.races++;
        if (beatPlayer) m.won++; else m.lost++;
        let what = beatPlayer ? "won" : "lost";
        if (knocks > 0) {
            m.grudge += 2;
            m.why = what = "knock";
        } else if (!beatPlayer && gap < 1) {
            m.grudge += 1;
            m.why = what = "close";
        } else if (beatPlayer && m.grudge > 0) {
            m.grudge -= 1;
        }
        m.grudge = Math.min(3, m.grudge);
        if (!m.grudge) m.why = "";
        this.save();
        return what;
    }
}

/** One of a rival's lines, picked by a number so a race repeats itself. */
export function line(c, kind, n) {
    const l = c.lines[kind];
    return l[Math.abs(n) % l.length];
}

/**
 * Three rivals for a race: those with a grudge first (most of the time), the
 * rest in an order that moves on by one each race.
 */
export function pickRivals(memory, turn, random = Math.random) {
    const rest = CAST.map((c, i) => ({ c, w: ((i * 5 + turn * 2) % CAST.length) - (random() < 0.75 ? memory.of[c.id].grudge * 4 : 0) }));
    rest.sort((a, b) => a.w - b.w);
    return rest.slice(0, 3).map((r) => r.c);
}
