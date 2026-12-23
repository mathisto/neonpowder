/** A run shows only its chosen goal. Practice can show a pinned gap hint. */

import { BRANDS, piecePx, sheetUrl } from "../../brands/brands.js";
import { MARKS } from "../../brands/layout.js";
import { BY_ID } from "./goalData.js";
import { hudSettings, hudAttention } from "../../ui/hudSettings.js";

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
        const row = el("div", "gl-row", this.root);
        const text = el("span", "gl-text", row);
        const num = el("span", "gl-num", row);
        const bar = el("i", "", el("div", "hud-bar gl-bar", row));
        this.tracker = { row, text, num, bar, goal: null, shown: "", part: -1, step: 0 };
        this.pin = el("div", "gl-pin", this.root);
        this._pin = "";
        this.notice = el("div", "gl-completion", this.root);
        this._noticeTime = 0;
    }

    update(dt, inRun, lesson) {
        const r = this.tracker, o = inRun ? this.board.attempt : null;
        r.row.hidden = !o;
        if (o) {
            if (r.goal !== o) {
                r.goal = o;
                r.text.textContent = this.board.text(o);
                r.row.dataset.tier = BY_ID.get(o.id).tier;
                r.row.classList.remove("done", "tick");
                r.shown = "\0";
                r.part = -1;
                r.step = Math.floor(o.v);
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
        }
        const p = this.book.pinned;
        if (lesson) {
            const hint = !lesson.left && !lesson.right ? "Turn left and right" :
                !lesson.left ? "Now turn left" : !lesson.right ? "Now turn right" : "Ride out without falling";
            if (this._pin !== hint) this.pin.textContent = this._pin = hint;
        } else if ((p?.id || "") !== this._pin) {
            this._pin = p?.id || "";
            this.pin.textContent = p ? "Gap to try · " + p.hint.replace(/\.$/, "") : "";
        }
        this.pin.hidden = !lesson && (!!o || !p);
        const safeNotice = hudAttention.priority === "riding";
        if (safeNotice) this._noticeTime = Math.max(0, this._noticeTime - dt);
        this.notice.hidden = this._noticeTime <= 0 || !safeNotice;
        this.root.hidden = hudSettings.preset === "hidden" ||
            (r.row.hidden && this.pin.hidden && this.notice.hidden);
    }

    done(o) {
        if (this.tracker.goal === o) this._pulse(this.tracker, "done");
        this.notice.textContent = "Finish the run to claim your goal";
        this._noticeTime = 4;
    }

    _pulse(r, cls) {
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
