/**
 * The riding HUD: score and combo top left, all-time records top right, and
 * one slot at the top center that counts airtime while the rider is up and
 * names the trick when they land. Nothing sits over the middle of the screen.
 */

import { input, GRABS } from "../core/input.js";
import { RECORD_FIELDS } from "../character/tricks.js";

const CARD_TIME = 2.6;
const NEW_TIME = 3.5;

const KEYS_HINT =
    "A/D carve &nbsp;·&nbsp; W tuck &nbsp;·&nbsp; S brake &nbsp;·&nbsp; hold Space, release to jump" +
    "<br>In the air: A/D spin, W/S flip, J K L I U grab &nbsp;·&nbsp; Click, then move the mouse to look";
const PAD_HINT =
    "Left stick carves &nbsp;·&nbsp; RT tuck &nbsp;·&nbsp; LT brake &nbsp;·&nbsp; hold A, release to jump" +
    "<br>In the air: left stick spins and flips, X B Y RB LB grab &nbsp;·&nbsp; Right stick looks";

function el(tag, cls, parent) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
}

export class Hud {
    /**
     * @param {import("../character/controller.js").CharacterController} ch
     * @param {import("../character/tricks.js").TrickSystem} tricks
     */
    constructor(ch, tricks) {
        this.ch = ch;
        this.tricks = tricks;

        const root = el("div", "hud", document.body);
        root.setAttribute("aria-live", "polite");

        // Score and combo.
        const score = el("div", "hud-score", root);
        this.scoreValue = el("div", "hud-score-value", score);
        this.comboValue = el("div", "hud-combo", score);

        // The center slot: airtime live, the trick card on landing.
        const slot = el("div", "hud-slot", root);
        this.air = el("div", "hud-air", slot);
        this.airValue = el("div", "hud-air-value", this.air);
        this.airSub = el("div", "hud-air-sub", this.air);
        this.card = el("div", "hud-card", slot);
        this.cardName = el("div", "hud-card-name", this.card);
        this.cardPoints = el("div", "hud-card-points", this.card);
        this.cardStats = el("div", "hud-card-stats", this.card);
        this.cardRecords = el("div", "hud-card-records", this.card);

        // Records.
        const rec = el("div", "hud-records", root);
        el("div", "hud-records-title", rec).textContent = "Records";
        this.recRows = {};
        for (const f of RECORD_FIELDS) {
            const row = el("div", "hud-rec", rec);
            el("span", "hud-rec-label", row).textContent = f.label;
            const v = el("span", "hud-rec-value", row);
            this.recRows[f.k] = { row, v, fmt: f.fmt, fresh: 0 };
        }

        this.hint = document.getElementById("hint");
        this._pad = null;
        this._card = 0;
        this._lastScore = -1;
        this._lastCombo = -1;
        this._refreshRecords();
    }

    update(dt) {
        const ch = this.ch;
        const t = this.tricks;

        if (t.score !== this._lastScore) {
            this._lastScore = t.score;
            this.scoreValue.textContent = t.score.toLocaleString("en-US");
        }
        if (t.combo !== this._lastCombo) {
            this._lastCombo = t.combo;
            this.comboValue.textContent = t.combo > 1 ? "×" + t.combo.toFixed(2).replace(/0$/, "") : "";
        }

        // Events: a landing card, or a quiet record.
        const ev = t.event;
        if (ev) {
            t.event = null;
            if (ev.kind === "land") this._showCard(ev);
            for (const k of ev.records || []) if (this.recRows[k]) this.recRows[k].fresh = NEW_TIME;
            this._refreshRecords();
        }

        // Airtime counts while the rider is up; a rail shows its trick live.
        const up = !ch.grounded && !ch.rail && ch.airTime > 0.3;
        if (ch.rail) {
            this.airValue.textContent = ch.railStyle;
            this.airSub.textContent = "";
            this._showAir(true);
        } else if (up) {
            this.airValue.textContent = ch.airTime.toFixed(2);
            const deg = Math.round(Math.abs(ch.spin) * 180 / Math.PI / 10) * 10;
            const flips = Math.abs(ch.flip) / (Math.PI * 2);
            const bits = ["s air"];
            if (deg >= 90) bits.push(deg + "°");
            if (flips >= 0.25) bits.push(flips.toFixed(1) + " flip");
            if (ch.grab) bits.push(GRABS[ch.grab]);
            this.airSub.textContent = bits.join(" · ");
            this._showAir(true);
        } else {
            this._showAir(false);
        }

        if (this._card > 0) {
            this._card -= dt;
            if (this._card <= 0 || up) {
                this._card = 0;
                this.card.classList.remove("on");
            }
        }

        for (const k in this.recRows) {
            const r = this.recRows[k];
            if (r.fresh > 0) {
                r.fresh -= dt;
                r.row.classList.toggle("new", r.fresh > 0);
            }
        }

        if (this.hint && this._pad !== input.pad) {
            this._pad = input.pad;
            this.hint.innerHTML = input.pad ? PAD_HINT : KEYS_HINT;
        }
    }

    _showAir(on) {
        if (this._airOn === on) return;
        this._airOn = on;
        this.air.classList.toggle("on", on);
        if (on) this.card.classList.remove("on");
    }

    _showCard(ev) {
        this.cardName.textContent = ev.name;
        const grade = ev.grade === "clean" ? "Clean" : ev.grade === "sketchy" ? "Sketchy" : "Bail";
        this.cardPoints.textContent =
            ev.grade === "bail" ? "Bail" : `+${ev.points.toLocaleString("en-US")} · ${grade}`;
        this.card.dataset.grade = ev.grade;
        this.cardStats.textContent = ev.stats || "";
        const recs = (ev.records || [])
            .map((k) => this.recRows[k] && RECORD_LABEL[k])
            .filter(Boolean);
        this.cardRecords.textContent = recs.length ? "New record: " + recs.join(", ") : "";
        this.card.classList.remove("on");
        void this.card.offsetWidth; // restart the entrance
        this.card.classList.add("on");
        this._card = CARD_TIME;
    }

    _refreshRecords() {
        const rec = this.tricks.records;
        for (const k in this.recRows) {
            const r = this.recRows[k];
            const v = rec[k];
            r.v.textContent = v ? r.fmt(v) : "–";
        }
    }
}

const RECORD_LABEL = Object.fromEntries(RECORD_FIELDS.map((f) => [f.k, f.label.toLowerCase()]));
