/**
 * The three goals under the records on the right, and the block about goals
 * and gaps on the results screen. In a run they show at full strength with
 * their bars; in free riding they step back until one of them moves.
 */

import { BRANDS, piecePx, sheetUrl } from "../../brands/brands.js";
import { MARKS } from "../../brands/layout.js";
import { GEAR_BY_ID, earned, howTo } from "./gear.js";
import { soFar } from "./sponsorGear.js";
import { BY_ID } from "./goalData.js";
import { hudSettings, hudAttention, setHudSetting } from "../../ui/hudSettings.js";

/** Seconds a goal stays bright after it moved, in free riding. */
const BRIGHT = 5;

export function el(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
}

/** Show a brand's mark as the background of `e`, which has the mark's shape. The words in `e` stay for whoever can't see it. */
export function putMark(e, brand, kind) {
    const [x, y, w, h] = piecePx.mark(brand, kind);
    e.style.background = `${BRANDS[brand].colors.cloth} url("${sheetUrl("marks")}") ${(x / (MARKS.w - w)) * 100}% ${(y / (MARKS.h - h)) * 100}% / ${(MARKS.w / w) * 100}%`;
    e.classList.add("gl-marked");
}

export class GoalHud {
    /** @param {HTMLElement} region @param {import("./goals.js").GoalBoard} board @param {import("./gaps.js").GapBook} book */
    constructor(region, board, book) {
        this.board = board;
        this.book = book;
        this.root = el("section", "gl", region);
        // The HUD is a live region; counters that tick all run would never let it rest.
        this.root.setAttribute("aria-live", "off");
        this.title = el("div", "gl-title", this.root, "Goals");
        this.rows = [0, 1, 2].map(() => {
            const row = el("div", "gl-row", this.root);
            const text = el("span", "gl-text", row);
            const num = el("span", "gl-num", row);
            const bar = el("i", "", el("div", "hud-bar gl-bar", row));
            return { row, text, num, bar, goal: null, shown: "", part: -1, step: 0, bright: 0 };
        });
        this.pin = el("div", "gl-pin", this.root);
        this._pin = "";
        this._quiet = null;
        this.notice = el("div", "gl-completion", this.root);
        this._noticeTime = 0;
    }

    update(dt, inRun, have) {
        let bright = inRun;
        for (let i = 0; i < 3; i++) {
            const r = this.rows[i], o = this.board.open[i];
            r.row.hidden = !o || (hudSettings.preset !== "detailed" && o.id !== hudSettings.pinnedGoal);
            if (!o) continue;
            if (r.goal !== o) {
                r.goal = o;
                r.text.textContent = this.board.text(o);
                r.row.dataset.tier = BY_ID.get(o.id).tier;
                r.row.classList.remove("done", "tick");
                r.shown = "\0";
                r.part = -1;
                r.step = Math.floor(o.v);
                r.bright = BRIGHT;
            }
            const txt = o.done ? "Done" : this.board.progress(o);
            if (txt !== r.shown) {
                r.shown = txt;
                r.num.textContent = txt;
                r.row.classList.toggle("counted", !!txt);
            }
            const part = this.board.part(o);
            if (Math.abs(part - r.part) > 0.004 || (part === 1) !== (r.part === 1)) {
                r.part = part;
                r.bar.style.transform = `scaleX(${part.toFixed(3)})`;
            }
            // A whole step up: a small jump, so it is seen without reading.
            const g = BY_ID.get(o.id);
            const step = g.fmt ? Math.floor(part * 4) : Math.floor(o.v);
            if (step > r.step) this._pulse(r, "tick");
            r.step = step;
            if (r.bright > 0) {
                r.bright -= dt;
                bright = true;
            }
        }
        if (this._quiet !== !bright) {
            this._quiet = !bright;
            this.root.classList.toggle("quiet", !bright);
        }
        const p = this.book.pinned;
        const gear = GEAR_BY_ID.get(hudSettings.pinnedGear);
        if (hudSettings.pinnedGear && (!gear || earned(gear, have))) setHudSetting("pinnedGear", "");
        const key = hudSettings.pinnedGear || p?.id || "";
        this._countdown = (this._countdown || 0) - dt;
        if (key !== this._pin || (gear && this._countdown <= 0)) {
            this._pin = key;
            this._countdown = 0.5;
            if (!hudSettings.pinnedGear) this.pin.textContent = p ? `Gap to try: ${p.hint.replace(/\.$/, "")}` : "";
            else {
                const progress = gear.contract ? "" : gear.need ? soFar(gear.need, have)
                    : gear.sets ? `${have.sets} of ${gear.sets}` : `${have.gaps} of ${gear.gaps}`;
                const text = `${gear.name}: ${howTo(gear)}` + (progress ? `. ${progress}` : "");
                if (this.pin.textContent !== text) this.pin.textContent = text;
            }
        }
        this.pin.hidden = !!hudSettings.pinnedGoal || !key;
        this.title.hidden = true;
        if (hudSettings.pinnedGoal && !this.board.open.some((o) => o.id === hudSettings.pinnedGoal)) setHudSetting("pinnedGoal", "");
        const safeNotice = hudAttention.priority === "riding";
        if (safeNotice) this._noticeTime = Math.max(0, this._noticeTime - dt);
        this.notice.hidden = this._noticeTime <= 0 || !safeNotice;
        this.root.hidden = hudSettings.preset === "hidden" ||
            (!this.rows.some((r) => !r.row.hidden) && this.pin.hidden && this.notice.hidden);
    }

    done(o) {
        const r = this.rows.find((x) => x.goal === o);
        if (r) this._pulse(r, "done");
        this.notice.textContent = `Goal complete: ${this.board.text(o)}`;
        this._noticeTime = 4;
    }

    _pulse(r, cls) {
        r.bright = BRIGHT;
        r.row.classList.remove("tick", cls);
        void r.row.offsetWidth;
        r.row.classList.add(cls);
    }
}

/** The results screen's block: goals finished in this run, gaps landed, and what the next set earns. */
export function resultsBlock(goals, gaps, next) {
    const box = el("section", "gl-results");
    const list = el("dl", "pr-stats", box);
    const row = (k, v, cls = "") => {
        el("dt", "", list, k);
        el("dd", cls, list, v);
    };
    row("Goals done", goals.length ? goals.join(", ") : "None this run", goals.length ? "gl-hit" : "");
    const named = [...gaps].map(([g, n]) => g.name + (n.times > 1 ? ` ×${n.times}` : "") + (n.isNew ? " (new)" : ""));
    row("Gaps landed", named.length ? named.join(", ") : "None this run", named.length ? "gl-gap" : "");
    if (next) row("Next to earn", next);
    return box;
}

export function rewardRow({ item, more }) {
    const box = el("div", "gl-reward");
    const kind = item.slot === "glow" ? "edge glow" : item.slot;
    el("strong", "", box, "New " + kind + " · " + item.name + (more ? "  +" + more : ""));
    return box;
}

/** Keep simultaneous unlocks readable and pause the clock during hazards. */
export function unlockBanner(hud) {
    const box = el("div", "gl-unlock", hud.root);
    box.hidden = true;
    const title = el("span", "", box);
    const name = el("strong", "", box);
    const queue = [];
    let left = 0;
    return {
        queue(item) { queue.push(item); },
        update(dt) {
            if (hudSettings.preset === "hidden") {
                left = queue.length = 0;
                box.hidden = true;
                return;
            }
            if (!queue.length && left <= 0) return;
            if (hudAttention.priority === "danger" || hudAttention.priority === "control") {
                box.hidden = true;
                return;
            }
            if (left <= 0) {
                const item = queue.shift();
                const kind = item.slot === "glow" ? "edge glow" : item.slot;
                title.textContent = "New " + kind + " unlocked";
                name.textContent = item.name;
                hud.announce(title.textContent + ". " + item.name);
                left = 5.5;
            }
            left -= dt;
            box.hidden = left <= 0;
        },
    };
}
