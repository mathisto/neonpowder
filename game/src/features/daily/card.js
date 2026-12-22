/**
 * The result card: a few lines of plain text to paste in a chat, with the run
 * drawn as a strip of SLOTS characters, each an equal slice of the clock.
 *
 *   ▁        riding, nothing landed
 *   ▂ to █   the points landed in that slice
 *   ═        on a rail
 *   ¦        through gates
 *   ×        a bail
 *
 * Pure: no DOM (card.test.mjs).
 */

const SLOTS = 24;
const BARS = "▁▂▃▄▅▆▇█";
/** Points for the first step up, and how many times more each later step takes: █ is 2,400. */
const STEP = 100;
const GROW = 1.7;

export const LEGEND = "Each mark is a slice of the clock. A taller bar is a bigger landing, ═ a rail, ¦ gates, × a bail.";

const NUM = (n) => Math.round(n).toLocaleString("en-US");

export class Picture {
    /** @param {number} seconds the run's clock */
    constructor(seconds) {
        this.slice = seconds / SLOTS;
        this.points = new Float64Array(SLOTS);
        this.gates = new Uint16Array(SLOTS);
        this.rail = new Uint16Array(SLOTS);
        this.bail = new Uint8Array(SLOTS);
        /** Slices ridden so far. */
        this.n = 0;
    }

    /** @param {number} t seconds in @param {any[]} events the trick system's, this frame @param {any} ch the rider */
    add(t, events, ch) {
        // A last trick landed past the buzzer belongs to the last slice.
        const i = Math.min(SLOTS - 1, Math.floor(t / this.slice));
        this.n = i + 1;
        if (ch.rail) this.rail[i]++;
        for (const ev of events) {
            if (ev.kind === "land") this.points[i] += ev.points;
            else if (ev.kind === "gate") this.gates[i]++;
            else if (ev.kind === "bail") this.bail[i] = 1;
        }
    }

    toString() {
        let s = "";
        for (let i = 0; i < this.n; i++) {
            const p = this.points[i];
            const step = p < STEP ? 0 : Math.min(BARS.length - 1, 1 + Math.floor(Math.log(p / STEP) / Math.log(GROW)));
            // The one thing worth telling about the slice: a fall first, then a
            // big landing, then what was ridden.
            s += this.bail[i] ? "×" : step >= 4 ? BARS[step] : this.rail[i] ? "═" : this.gates[i] > 1 ? "¦" : BARS[step];
        }
        return s;
    }
}

/**
 * @param {{ where: string, score: number, picture: string, note?: string, best?: string, bestPts?: number, link?: string }} o
 */
export function cardText(o) {
    return [
        `Neon Powder, ${o.where}`,
        `${NUM(o.score)} points${o.note ? `, ${o.note}` : ""}`,
        o.picture,
        o.best ? `Best trick: ${o.best}, ${NUM(o.bestPts || 0)}` : "",
        o.link || "",
    ].filter(Boolean).join("\n");
}
