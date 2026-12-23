import { careerKey } from "../core/career.js";
/** Optional coaching: an offered instruction is never proof of learning. */
import { input } from "../core/input.js";
import { bindingLabel, onChange as onBindingsChange } from "../core/bindings.js";
import { CHAIN_WINDOW } from "../character/tricks.js";
import { hudSettings, hudAttention } from "./hudSettings.js";
import { demonstratedLessons } from "./coachProgress.js";

const KEY = careerKey("neonpowder.tips.v2");
const SHOW = 5, GAP = 8;
const key = (id) => bindingLabel(id);
export const LESSONS = Object.freeze({
    jump: () => `Hold ${key("jump")}, then release to jump.`,
    perfect: () => "Release in the green window on a kicker lip.",
    air: () => `In the air, ${key("spinLeft")} / ${key("spinRight")} spin. Try a small turn.`,
    rail: () => `On a rail, hold ${key("jump")} and release to pop off.`,
    chain: () => `Land another trick within ${CHAIN_WINDOW} seconds to keep the chain.`,
    boost: () => input.lastDevice === "gamepad"
        ? `${key("boost")} starts boost; press again to stop.`
        : `Hold ${key("boost")} on snow to use boost.`,
    signature: () => `With full boost, use ${key("signature")} in a big jump for a signature trick.`,
    run: () => `${key("run")} starts a timed run.`,
});

export class Coach {
    constructor() {
        this.progress = {};
        try {
            const stored = JSON.parse(localStorage.getItem(KEY) || "{}");
            if (stored && typeof stored === "object" && !Array.isArray(stored)) this.progress = stored;
        } catch { /* Fresh optional lessons. */ }
        this.seen = Object.fromEntries(Object.entries(this.progress).filter(([, p]) => p?.demonstrated).map(([id]) => [id, 1]));
        this.offered = new Set();
        this.el = document.createElement("div");
        this.el.className = "hud-tip";
        this.el.setAttribute("role", "status");
        this.el.setAttribute("aria-atomic", "true");
        (document.querySelector(".hud") || document.body).appendChild(this.el);
        this.current = "";
        this.selected = "";
        this._t = 0;
        this._gap = 3;
        this._riding = 0;
        this._rail = false;
        this._pendingNote = null;
        this._unbindings = onBindingsChange(() => {
            if (LESSONS[this.current]) this.el.textContent = LESSONS[this.current]();
        });
    }
    dispose() { this._unbindings(); this.el.remove(); }
    _save() {
        try { localStorage.setItem(KEY, JSON.stringify(this.progress)); } catch { /* Session-only progress. */ }
    }
    reset() {
        this.progress = {};
        this.seen = {};
        this.offered.clear();
        this.selected = "";
        this._hide();
        try { localStorage.removeItem(KEY); } catch { /* Blocked storage. */ }
    }
    /** Controls may select/revisit a lesson. It waits for safe riding to begin. */
    practice(id) {
        if (!LESSONS[id]) return false;
        this.selected = id;
        this.offered.delete(id);
        this._hide();
        this._gap = 0;
        return true;
    }
    revisit(id) { return this.practice(id); }
    get lessons() {
        return Object.keys(LESSONS).map((id) => ({ id, text: LESSONS[id](), offered: !!this.progress[id]?.offered,
            demonstrated: !!this.progress[id]?.demonstrated, selected: this.selected === id }));
    }
    _safe() { return hudSettings.teaching && hudSettings.preset !== "hidden" && hudAttention.safe; }
    _show(id) {
        if (!LESSONS[id] || !this._safe() || this.current || this._gap > 0 ||
            (this.selected ? this.selected !== id : this.seen[id] || this.offered.has(id))) return;
        this.current = id;
        this.offered.add(id);
        this.progress[id] = { ...this.progress[id], offered: true };
        this._save();
        this.el.textContent = LESSONS[id]();
        this.el.classList.add("on");
        this._t = SHOW;
    }
    /** Noncritical notices wait for a clear riding moment. Latest notice wins. */
    say(text, seconds = SHOW) { this._pendingNote = { text, seconds }; }
    _hide() {
        this.current = "";
        this.el.classList.remove("on");
        this._gap = GAP;
    }
    update(dt, ch, events, runState) {
        if (dt <= 0) return;
        this._gap -= dt;
        if (ch.grounded && ch.speed > 3) this._riding += dt;
        this._boostEl ||= document.querySelector('.hud .boost');
        const boosting = this._boostEl?.dataset.state === "burning";
        for (const id of demonstratedLessons(ch, events, runState, this._rail, boosting)) {
            if (this.seen[id]) continue;
            this.seen[id] = 1;
            this.progress[id] = { ...this.progress[id], demonstrated: true };
            this._save();
            if (this.selected === id) this.selected = "";
            if (this.current === id) this._hide();
        }
        this._rail = !!ch.rail;
        if (this.current) {
            this._t -= dt;
            if (!this._safe() || this._t <= 0) this._hide();
            return;
        }
        if (!this._safe() || this._gap > 0) return;
        if (!this.selected && !this._pendingNote && ch.pipeRide?.active && ch.pipeRide.slowTime > 0.7 &&
            !this.offered.has("recoverPipe")) {
            this.offered.add("recoverPipe");
            this.say("Turn downhill to build speed, then carve across to the other wall.", 3);
        }
        if (this._pendingNote) {
            const note = this._pendingNote;
            this._pendingNote = null;
            this.current = "note";
            this.el.textContent = note.text;
            this._t = note.seconds;
            this.el.classList.add("on");
        } else if (this.selected) this._show(this.selected);
        else if (this._riding > 45 && runState === "free" && !this.seen.run && !this.offered.has("run")) this._show("run");
        else if (this._riding > 2 && !this.seen.jump && !this.offered.has("jump")) this._show("jump");
        else if (this.seen.jump && !this.seen.air && !this.offered.has("air")) this._show("air");
        else if (this.seen.air && !this.seen.chain && !this.offered.has("chain")) this._show("chain");
    }
}
