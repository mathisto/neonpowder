/**
 * The riding HUD: score and style rank top left, all-time records top right,
 * one slot at the top center that counts airtime while the rider is up and
 * names the trick when they land, and under it the open chain. The jump charge
 * is a bar low in the middle. Nothing sits over the middle of the screen.
 */

import { input, GRABS } from "../core/input.js";
import { RECORD_FIELDS, RANKS, CHAIN_WINDOW } from "../character/tricks.js";

const CARD_TIME = 2.6;
const NEW_TIME = 3.5;

const KEYS_HINT =
    "A/D or hold right click and move the mouse to carve &nbsp;·&nbsp; W tuck &nbsp;·&nbsp; S brake" +
    " &nbsp;·&nbsp; hold Space or left click, release to jump" +
    "<br>In the air: A/D spin, W/S flip, J K L I U grab &nbsp;·&nbsp; Move the mouse to look" +
    " &nbsp;·&nbsp; Wheel zooms &nbsp;·&nbsp; T night &nbsp;·&nbsp; M mute, N next track";
const PAD_HINT_ADV =
    "Left stick carves &nbsp;·&nbsp; RT lean forward (tuck) &nbsp;·&nbsp; LT lean back (brake) &nbsp;·&nbsp; hold A, release to jump" +
    "<br>In the air: RB / LB spin, RT / LT flip, X B Y L3 D-pad left grab &nbsp;·&nbsp; Menu switches to Classic" +
    " &nbsp;·&nbsp; D-pad up/down zooms, right for night &nbsp;·&nbsp; View next track";
const PAD_HINT =
    "Left stick carves &nbsp;·&nbsp; RT tuck &nbsp;·&nbsp; LT brake &nbsp;·&nbsp; hold A, release to jump" +
    "<br>In the air: left stick spins and flips, X B Y RB LB grab &nbsp;·&nbsp; Right stick looks" +
    " &nbsp;·&nbsp; D-pad zooms and switches night &nbsp;·&nbsp; Menu for Advanced &nbsp;·&nbsp; View next track";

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

        this.hurt = el("div", "hud-hurt", root);

        // Score and the style rank.
        const score = el("div", "hud-score", root);
        this.scoreValue = el("div", "hud-score-value", score);
        this.rankEl = el("div", "hud-rank", score);
        this.rankName = el("span", "hud-rank-name", this.rankEl);
        this.rankMult = el("span", "hud-rank-mult", this.rankEl);
        this.rankBar = el("i", "", el("div", "hud-bar", score));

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

        // The open chain.
        this.chainEl = el("div", "hud-chain", root);
        this.chainMoves = el("div", "hud-chain-moves", this.chainEl);
        this.chainTotal = el("div", "hud-chain-total", this.chainEl);
        this.chainBar = el("i", "", el("div", "hud-bar", this.chainEl));

        // Jump charge.
        this.chargeEl = el("div", "hud-charge", root);
        this.chargeBar = el("i", "", el("div", "hud-bar", this.chargeEl));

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
        // Says when the browser starts or stops seeing a controller. Browsers
        // only reveal a pad after a button press while the page has focus.
        this.padNote = el("div", "hud-pad", root);
        this._padNote = 0;
        this._pad = null;
        this._card = 0;
        this._lastScore = -1;
        this._lastRank = -1;
        this._chainKey = "";
        this._hurt = 0;
        this._refreshRecords();
    }

    update(dt) {
        const ch = this.ch;
        const t = this.tricks;

        if (t.score !== this._lastScore) {
            this._lastScore = t.score;
            this.scoreValue.textContent = t.score.toLocaleString("en-US");
        }
        if (t.rank !== this._lastRank) {
            const up = t.rank > this._lastRank && this._lastRank >= 0;
            this._lastRank = t.rank;
            this.rankName.textContent = RANKS[t.rank].name;
            this.rankMult.textContent = t.rankMult > 1 ? "×" + t.rankMult : "";
            this.rankEl.dataset.rank = String(t.rank);
            this.rankEl.classList.remove("up");
            if (up) {
                void this.rankEl.offsetWidth;
                this.rankEl.classList.add("up");
            }
        }
        this.rankBar.style.width = (t.rank01 * 100).toFixed(1) + "%";

        // Events: a landing, a bail, a banked chain, a quiet record.
        for (const ev of t.events) {
            if (ev.kind === "land") this._showCard(ev);
            else if (ev.kind === "bail") this._showBail(ev);
            else if (ev.kind === "bank" && ev.count > 1) this._showBank(ev);
            if (ev.records && ev.records.length) {
                for (const k of ev.records) if (this.recRows[k]) this.recRows[k].fresh = NEW_TIME;
                this._refreshRecords();
            }
        }

        // The chain: its tricks, its running total and how long is left.
        const c = t.chain;
        this.chainEl.classList.toggle("on", !!c);
        if (c) {
            const key = c.moves.length + ":" + c.base;
            if (key !== this._chainKey) {
                this._chainKey = key;
                const names = c.moves.map((m) => m.name);
                const shown = names.slice(-4);
                const more = names.length - shown.length;
                this.chainMoves.textContent = (more > 0 ? `${more} more + ` : "") + shown.join(" + ");
                this.chainTotal.innerHTML =
                    `${c.base.toLocaleString("en-US")} <b>× ${t.chainMult}</b>`;
            }
            const left = ch.grounded && !ch.rail ? 1 - c.idle / CHAIN_WINDOW : 1;
            this.chainBar.style.width = (Math.max(0, left) * 100).toFixed(1) + "%";
        } else {
            this._chainKey = "";
        }

        // Jump charge.
        const charging = ch.charge01 > 0.04 && ch.grounded;
        this.chargeEl.classList.toggle("on", charging);
        if (charging) {
            this.chargeBar.style.width = (ch.charge01 * 100).toFixed(1) + "%";
            this.chargeEl.classList.toggle("full", ch.charge01 >= 1);
        }

        // The bail flash fades out.
        if (this._hurt > 0) {
            this._hurt = Math.max(0, this._hurt - dt);
            this.hurt.style.opacity = (Math.min(1, this._hurt / 0.6)).toFixed(3);
        }

        // Airtime counts while the rider is up; a rail shows its trick live.
        const up = !ch.grounded && !ch.rail && ch.airTime > 0.3 && ch.bail <= 0;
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

        if (this._pad !== input.pad && this._pad !== null) {
            this.padNote.textContent = input.pad
                ? "Controller connected: " + shortPadName(input.padId)
                : "Controller disconnected";
            this.padNote.classList.add("on");
            this._padNote = 4;
        }
        if (this._padNote > 0) {
            this._padNote -= dt;
            if (this._padNote <= 0) this.padNote.classList.remove("on");
        }
        if (input.schemeChanged) {
            this.padNote.textContent = input.scheme === "advanced"
                ? "Advanced controls: bumpers spin, triggers flip"
                : "Classic controls: left stick spins and flips";
            this.padNote.classList.add("on");
            this._padNote = 4;
        }
        const scheme = input.pad ? input.scheme : "keys";
        if (this.hint && (this._pad !== input.pad || this._scheme !== scheme)) {
            this._pad = input.pad;
            this._scheme = scheme;
            this.hint.innerHTML = !input.pad ? KEYS_HINT : input.scheme === "advanced" ? PAD_HINT_ADV : PAD_HINT;
        }
    }

    _showAir(on) {
        if (this._airOn === on) return;
        this._airOn = on;
        this.air.classList.toggle("on", on);
        if (on) this.card.classList.remove("on");
    }

    _showCard(ev) {
        const grade = ev.grade === "clean" ? "Clean" : "Sketchy";
        const count = ev.count > 1 ? ` · ${ev.count} tricks` : "";
        this._card_(ev.grade, ev.name, `+${ev.points.toLocaleString("en-US")} · ${grade}${count}`,
            ev.stats || "", ev.records);
    }

    _showBail(ev) {
        const lost = ev.lost > 0
            ? `Lost ${ev.lost.toLocaleString("en-US")} · ${ev.count} trick${ev.count === 1 ? "" : "s"}`
            : ev.name ? `Under-rotated ${ev.name}` : "";
        this._card_("bail", "Bail", ev.injury, lost, null);
        this._hurt = 0.5 + 0.7 * ev.hit;
        this.hurt.style.opacity = "1";
        this._card = CARD_TIME + 0.6;
    }

    _showBank(ev) {
        const rank = ev.rankMult > 1 ? ` · style ×${ev.rankMult}` : "";
        this._card_("bank", `Chain +${ev.points.toLocaleString("en-US")}`,
            `${ev.count} tricks × ${ev.mult}${rank}`, "", ev.records);
    }

    _card_(grade, name, points, stats, records) {
        this.cardName.textContent = name;
        this.cardPoints.textContent = points;
        this.card.dataset.grade = grade;
        this.cardStats.textContent = stats;
        const recs = (records || [])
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

/** "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e ...)" -> "Xbox Wireless Controller". */
function shortPadName(id = "") {
    return id.replace(/\s*\(.*$/, "").trim() || "gamepad";
}

const RECORD_LABEL = Object.fromEntries(RECORD_FIELDS.map((f) => [f.k, f.label.toLowerCase()]));
