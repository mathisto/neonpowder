/**
 * First-run frame-rate check. The game starts on Ultra; on a weaker GPU that
 * can mean 20 fps until the player finds the pause menu. So, once, after a few
 * seconds of riding, measure the median frame interval and step the quality
 * down (Ultra, High, Balanced, then resolution down to 60%) until it holds
 * about 45 fps. The result is saved through the pause menu, so the menu shows
 * it and the next visit starts there. It never runs again once it settles, and
 * not at all once the player has chosen a quality.
 */

import { S } from "./settings.js";

const LADDER = ["ultra", "high", "balanced"];
const LABEL = { ultra: "Ultra", high: "High", balanced: "Balanced" };
/** Seconds of riding before each measurement: pipelines and streaming settle. */
const WARM = 4;
/** Seconds per measurement. */
const WINDOW = 4;
/** A median frame longer than this is too slow (about 45 fps). */
const SLOW_MS = 22;
const MIN_SCALE = 0.6;

export class AutoQuality {
    /**
     * @param {import("../ui/pauseMenu.js").PauseMenu} menu
     * @param {import("../ui/coach.js").Coach} coach
     */
    constructor(menu, coach) {
        this.menu = menu;
        this.coach = coach;
        this.done = menu.opts.autoQuality === "done";
        this.changed = false;
        this._t = 0;
        this._samples = [];
    }

    /**
     * @param {number} frameMs wall time since the last frame
     * @param {boolean} running false while paused, on a results screen or frozen
     */
    update(frameMs, running) {
        if (this.done) return;
        if (this.menu.opts.autoQuality === "done") { this.done = true; return; }
        if (!running || document.hidden) return;
        this._t += frameMs / 1000;
        if (this._t < WARM) return;
        this._samples.push(frameMs);
        if (this._t < WARM + WINDOW) return;

        const s = this._samples.sort((a, b) => a - b);
        const median = s[s.length >> 1];
        this._samples = [];
        this._t = 0;
        if (median <= SLOW_MS || !this._stepDown()) this._finish();
    }

    /** One step down the ladder; false when there is nowhere left to go. */
    _stepDown() {
        const i = LADDER.indexOf(this.menu.opts.quality);
        if (i >= 0 && i < LADDER.length - 1) {
            this.menu.setQuality(LADDER[i + 1]);
        } else if (S.resolutionScale > MIN_SCALE + 0.01) {
            this.menu.setResolution(Math.max(MIN_SCALE, Math.round((S.resolutionScale - 0.15) * 20) / 20));
        } else {
            return false;
        }
        this.changed = true;
        return true;
    }

    _finish() {
        this.done = true;
        this.menu.opts.autoQuality = "done";
        this.menu._save();
        if (!this.changed) return;
        const name = LABEL[this.menu.opts.quality] || "a lower setting";
        const res = S.resolutionScale < 0.84 ? ` at ${Math.round(S.resolutionScale * 100)}% resolution` : "";
        this.coach.say(`Graphics set to ${name}${res} to keep the frame rate up. You can change this in the pause menu.`, 7);
    }
}
