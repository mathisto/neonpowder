import { MILL } from "../core/course.js";
import { actionPad, wireActions } from "./dialogActions.js";
/**
 * The end of a timed run: a full screen of what the run was worth, where it
 * places against earlier runs of the same length, and the two things a rider
 * wants next (ride again, or ride free). The world stands still while it is up.
 *
 * Pad: A presses the focused button, either axis moves between them, B rides
 * free. Keyboard: Enter or Space presses, Escape rides free.
 */

import { input } from "../core/input.js";
import { worth } from "../game/runs.js";

const ORDINAL = (n) => {
    const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th";
    return n + s;
};
const NUM = (n) => Math.round(n).toLocaleString("en-US");
const LENGTH = (s) => (s % 60 === 0 ? `${s / 60}-minute` : `${s}-second`);

function el(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
}

export class RunResults {
    /** @param {import("../game/runs.js").Runs} runs */
    constructor(runs) {
        this.runs = runs;
        this.isOpen = false;
        this._prev = {};
        this._wantRun = false;
        // A held button from the last second of riding must not press "Ride again".
        this._armed = 0;

        const d = el("dialog", "pm pr", document.body);
        wireActions(d);
        d.setAttribute("aria-labelledby", "pr-title");
        this.dialog = d;
        const head = el("div", "pm-head", d);
        this.titleEl = el("h1", "", head, "Run over");
        this.titleEl.id = "pr-title";
        const body = this.body = el("div", "pm-body", d);

        const top = el("div", "pr-top", body);
        this.scoreEl = el("div", "pr-score", top);
        this.placeEl = el("div", "pr-place", top);

        const details = this.details = el("div", "pr-details", body);
        details.id = "run-breakdown";
        this.statsEl = el("dl", "pr-stats", details);

        const hist = el("section", "pr-hist", details);
        this.histTitle = el("h2", "", hist);
        this.histList = el("ol", "pr-list", hist);

        /** Features put their own block here (a card to copy): cleared by them, shown last in the scrolling part. */
        this.extra = el("div", "pr-extra", details);
        const actions = (this.actions = el("div", "pm-actions pr-actions", d));
        this.againBtn = el("button", "pm-primary", actions, "Ride again");
        this.againBtn.type = "button";
        this.freeBtn = el("button", "", actions, "Free ride");
        this.freeBtn.type = "button";
        const toggle = this.toggle = el("button", "", actions, "Run details");
        toggle.type = "button";
        toggle.setAttribute("aria-controls", details.id);
        toggle.onclick = () => {
            details.hidden = !details.hidden;
            toggle.setAttribute("aria-expanded", String(!details.hidden));
            toggle.textContent = details.hidden ? "Run details" : "Hide details";
            body.scrollTop = 0;
        };

        this.againBtn.addEventListener("click", () => {
            this._wantRun = true;
            this.close();
        });
        this.freeBtn.addEventListener("click", () => this.close());
        d.addEventListener("cancel", (e) => {
            e.preventDefault();
            this.close();
        });
    }

    showCareer(label) {
        if (!this.careerBtn) {
            const b = this.careerBtn = el("button", "", null);
            b.type = "button";
            this.againBtn.after(b);
            b.onclick = () => {
                this.close();
                const { menu } = this.runs.game;
                menu.open();
                menu.showPage("Career");
                menu.dialog.querySelector(".career button:enabled")?.focus({ preventScroll: true });
            };
        }
        this.careerBtn.textContent = label;
        if (this.runs.mode.id === "lesson" && this.runs.stats.lesson?.passed) this.careerBtn.focus();
    }

    show(ev) {
        const r = ev.run, mode = ev.mode;
        const fmt = mode.format || NUM;
        // "2-minute run" for the plain timed run, the mode's name for the rest.
        const kind = mode.id === "score" ? `${LENGTH(r.seconds)} run` : mode.name;
        this.titleEl.textContent = ev.title;
        this.scoreEl.textContent = fmt(worth(r));
        this.placeEl.textContent = ev.record
            ? `New best ${kind}`
            : ev.of > 1 ? `${ORDINAL(ev.place)} of ${ev.of} · ${kind}` : `First ${kind}`;
        if (MILL) this.placeEl.textContent = ev.record ? "Personal best" : ev.of > 1 ? `${ORDINAL(ev.place)} of ${ev.of} descents` : "First descent";
        this.placeEl.classList.toggle("pr-record", !!ev.record);

        const rows = [
            ...ev.rows,
            ["Best trick", r.best ? `${r.best}, ${NUM(r.bestPts)}` : "None landed"],
            ["Biggest chain", r.longestChain ? `${r.longestChain} ${r.longestChain === 1 ? "trick" : "tricks"}, ${NUM(r.bestChain)}` : "None banked"],
            ["Tricks landed", NUM(r.tricks)],
            ["Perfect pops", NUM(r.perfects || 0)],
            ["Gates", NUM(r.gates)],
            ["Bails", NUM(r.bails)],
            ["Top speed", `${Math.round((r.topSpeed || 0) * 3.6)} km/h`],
            ["Distance", `${NUM(r.distance)} m`],
        ];
        this.statsEl.replaceChildren();
        for (const [k, v] of rows) {
            el("dt", "", this.statsEl, k);
            el("dd", "", this.statsEl, v);
        }

        // The best runs of this length, this one marked.
        const same = [r, ...this.runs.peers(r)]
            .sort((a, b) => (mode.lowWins ? worth(a) - worth(b) : worth(b) - worth(a))).slice(0, 5);
        this.histTitle.textContent = MILL ? "Fastest descents" : `Best ${kind}${mode.id === "score" ? "s" : ""}`;
        this.histList.replaceChildren();
        const fmtDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
        for (const h of same) {
            const li = el("li", h === r ? "pr-this" : "", this.histList);
            el("span", "pr-list-score", li, fmt(worth(h)));
            el("span", "pr-list-when", li, h === r ? "This run" : fmtDate.format(new Date(h.at)));
        }
        this.open();
    }

    open() {
        if (this.isOpen) return;
        this.isOpen = true;
        this.details.hidden = true;
        this.toggle.setAttribute("aria-expanded", "false");
        this.toggle.textContent = "Run details";
        this._armed = 0.6;
        if (document.pointerLockElement) document.exitPointerLock();
        this.dialog.showModal();
        this.againBtn.focus();
    }

    close() {
        if (!this.isOpen) return;
        this.isOpen = false;
        this.dialog.close();
        if (MILL && !this._wantRun && !this.runs.game.features.by.clips.playing) this.runs.game.placeRider(0, 0);
        document.getElementById("view")?.focus();
    }

    /**
     * Once a frame, before the game reads input. A "Ride again" press turns
     * into the run button on the first frame after the screen closes.
     * @returns {boolean} true while the world should stand still
     */
    update(dt) {
        if (this._wantRun && !this.isOpen) {
            this._wantRun = false;
            input.runPressed = true;
        }
        if (!this.isOpen) return false;
        this._armed -= dt;
        this._pad();
        return true;
    }

    _pad() {
        const now = actionPad();
        if (this._armed <= 0) {
            if (!this.details.hidden && now.scroll) this.body.scrollTop += now.scroll * 9;
            const step = (now.right && !this._prev.right ? 1 : 0) - (now.left && !this._prev.left ? 1 : 0);
            if (step) {
                const all = [...this.dialog.querySelectorAll("button")].filter((b) => !b.disabled && b.offsetParent !== null);
                all[(all.indexOf(/** @type {any} */ (document.activeElement)) + step + all.length) % all.length]?.focus();
            }
            if (now.a && !this._prev.a && document.activeElement instanceof HTMLButtonElement) {
                document.activeElement.click();
            }
            if (now.b && !this._prev.b) this.close();
        }
        this._prev = now;
    }
}
