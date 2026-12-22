/**
 * First-ride tips: one short line above the jump bar the first time each
 * thing matters (the first ride, the first kicker lip, the first air, the
 * first rail, the first landed trick), worded for the controls in use. Each
 * tip shows once, ever; they are remembered in localStorage.
 */

import { input } from "../core/input.js";
import { CHAIN_WINDOW } from "../character/tricks.js";

const KEY = "neonpowder.tips.v1";
const SHOW = 6;
const GAP = 5;

/** text(pad, scheme) for each tip. */
const TIPS = {
    jump: (pad) => pad
        ? "Hold A, then release to jump. A longer hold jumps higher."
        : "Hold Space or left click, then release to jump. A longer hold jumps higher.",
    perfect: () => "Release while the bar is in the green window for a perfect pop.",
    air: (pad, scheme) => !pad
        ? "In the air: A and D spin, W and S flip, J K L grab."
        : scheme === "advanced"
            ? "In the air: RB and LB spin, RT and LT flip, X B Y grab."
            : "In the air: the left stick spins and flips, X B Y grab.",
    rail: (pad) => pad
        ? "Hold A on a rail to charge a pop off the end."
        : "Hold Space on a rail to charge a pop off the end.",
    chain: () => `Land the next trick within ${CHAIN_WINDOW} seconds to chain it. A bail loses the chain.`,
    boost: (pad) => pad
        ? "Click L3 on the snow to burn boost, and again to stop. Tricks and close calls fill it."
        : "Hold Shift on the snow to burn boost. Tricks and close calls fill it.",
    signature: (pad, scheme) => {
        const key = !pad ? "press Shift" : scheme === "advanced" ? "click L3 and R3" : "press LB and RB";
        return `Boost is full. In a big jump, ${key} for a signature trick. The direction held picks which.`;
    },
    run: (pad) => pad
        ? "D-pad left starts a timed run."
        : "R starts a timed run.",
};

export class Coach {
    constructor() {
        let seen = {};
        try {
            seen = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
        } catch { /* a fresh start */ }
        this.seen = seen;
        this.el = document.createElement("div");
        this.el.className = "hud-tip";
        this.el.setAttribute("role", "status");
        (document.querySelector(".hud") || document.body).appendChild(this.el);
        this.current = "";
        this._t = 0;
        this._gap = 2;
        this._riding = 0;
    }

    /** Forget every tip, so they show again. */
    reset() {
        this.seen = {};
        localStorage.removeItem(KEY);
    }

    _show(id) {
        if (this.seen[id] || this.current || this._gap > 0) return;
        this.current = id;
        this.seen[id] = 1;
        try {
            localStorage.setItem(KEY, JSON.stringify(this.seen));
        } catch { /* storage full or blocked */ }
        this.el.textContent = TIPS[id](input.pad, input.scheme);
        this.el.classList.add("on");
        this._t = SHOW;
    }

    /** A one-off notice in the tip line (not a tip: it is not remembered). */
    say(text, seconds = SHOW) {
        this.current = "note";
        this.el.textContent = text;
        this.el.classList.add("on");
        this._t = seconds;
    }

    _hide() {
        this.current = "";
        this.el.classList.remove("on");
        this._gap = GAP;
    }

    /**
     * @param {number} dt
     * @param {import("../character/controller.js").CharacterController} ch
     * @param {Array<{kind: string}>} events this frame's trick events
     * @param {string} runState the run system's state
     */
    update(dt, ch, events, runState) {
        if (dt <= 0) return;
        this._gap -= dt;
        const air = !ch.grounded && !ch.rail;
        if (ch.grounded && ch.speed > 3) this._riding += dt;

        // A tip whose lesson has happened goes early.
        if (this.current) {
            this._t -= dt;
            const done =
                (this.current === "jump" && air) ||
                (this.current === "air" && ch.grounded && this._t < SHOW - 1.5) ||
                (this.current === "rail" && !ch.rail) ||
                (this.current === "run" && runState !== "free");
            if (this._t <= 0 || done) this._hide();
            return;
        }

        if (ch.rail) this._show("rail");
        else if (ch.lipZone) this._show("perfect");
        else if (air && ch.airTime > 0.35) this._show("air");
        else if (events.some((e) => e.kind === "land") && this.seen.air) this._show("chain");
        else if (this._riding > 2) this._show("jump");
        if (!this.current && this._riding > 45 && this.seen.chain && runState === "free") this._show("run");
    }
}
