/** The jam's readout: the hype meter with its multiplier, the five features, and the wipe between passes. */

import { FEATURES } from "./stage.js";
import { el, say } from "./ui.js";

/** Hype from which the crowd is this loud. */
export const TIERS = [[0, "Quiet"], [30, "Warm"], [60, "Loud"], [85, "Wild"]];

export class JamHud {
    constructor(game) {
        const r = (this.root = el("div", "rv-jam", game.hud.region("top")));
        r.hidden = true;
        const head = el("div", "rv-hype-head", r);
        this.name = el("b", "", head, "");
        this.mult = el("span", "", head, "");
        const bar = el("div", "rv-hype", r);
        this.fill = el("i", "", bar);
        for (const [at] of TIERS.slice(1)) el("u", "", bar).style.left = at + "%";
        const chips = el("div", "rv-chips", r);
        this.chips = FEATURES.map((f) => [f.id, el("span", "", chips, f.name)]);
        this.words = el("div", "rv-split", r);
        this.sweep = el("div", "rv-wipe", document.body);
        this._hold = 0;
    }

    open() {
        this.root.hidden = false;
        say(this.words, "");
        this._n = -1;
    }

    close() {
        this.root.hidden = true;
        this.sweep.className = "rv-wipe";
    }

    say(text, tone) {
        say(this.words, text);
        this.words.dataset.tone = tone;
        this._hold = 1.6;
    }

    wipe() {
        this.sweep.className = "rv-wipe";
        void this.sweep.offsetWidth;
        this.sweep.className = "rv-wipe on";
    }

    update(dt, jam) {
        const n = jam.tier, w = Math.round(jam.hype);
        if (n !== this._n) {
            this._n = n;
            say(this.name, TIERS[n][1]);
            this.root.dataset.tier = String(n);
        }
        if (w !== this._w) {
            this._w = w;
            this.fill.style.transform = `scaleX(${w / 100})`;
        }
        say(this.mult, "x" + jam.mult.toFixed(1));
        for (const [id, e] of this.chips) {
            const on = jam.lit.has(id);
            if (e._on !== on) { e._on = on; e.classList.toggle("on", on); }
        }
        if (this._hold > 0 && (this._hold -= dt) <= 0) say(this.words, "");
    }
}
