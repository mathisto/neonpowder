import { MILL } from "../core/course.js";
/**
 * The contextual riding HUD keeps terrain and the rider clear. Records and
 * full history have on-demand views; immediate control and danger outrank
 * teaching and celebrations. Product-specific trick artwork stays expressive.
 */

import { input, GRABS } from "../core/input.js";
import { S } from "../core/settings.js";
import { RECORD_FIELDS, RANKS, CHAIN_WINDOW } from "../character/tricks.js";
import { countOf } from "../character/overs.js";
import "./hud.css";
import { hudSettings, onHudSettings, hudAttention, attentionPriority } from "./hudSettings.js";
import { bindingLabel } from "../core/bindings.js";

const CARD_TIME = 2.6;
const NEW_TIME = 3.5;

/** First letter up: "a skier" opens a line as "A skier". */
function cap(s) {
    return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** A stamina meter: width, and amber then red as it empties (Road Rash's green to red). */
function meter(bar, v) {
    const k = Math.max(0, Math.min(1, v));
    bar.style.width = (k * 100).toFixed(1) + "%";
    bar.dataset.level = k < 0.25 ? "low" : k < 0.5 ? "mid" : "";
}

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

        const root = this.root = el("div", "hud", document.body);
        this.announcer = el("div", "hud-announcer", root);
        this.announcer.setAttribute("role", "status");
        this.announcer.setAttribute("aria-live", "polite");
        this.announcer.setAttribute("aria-atomic", "true");
        this._pendingCard = null;
        this._announceWait = 0;
        this._announcement = "";

        this.hurt = el("div", "hud-hurt", root);

        // The left column: the score block, what features add, then the log.
        const left = el("div", "hud-left", root);
        // Score and the style rank.
        const score = this.scoreEl = el("div", "hud-score", left);
        this.scoreValue = el("div", "hud-score-value", score);
        this.rankEl = el("div", "hud-rank", score);
        this.rankName = el("span", "hud-rank-name", this.rankEl);
        this.rankMult = el("span", "hud-rank-mult", this.rankEl);
        this.rankBar = el("i", "", el("div", "hud-bar", score));
        // Speed, km/h, under the meter.
        this.speedEl = el("div", "hud-speed", score);
        this._speedShown = -1;
        this._speedT = 0;
        // The run clock, under the meter while a timed run is on.
        this.timer = el("div", "hud-timer", score);
        // How far behind the Drifthound is, while it hunts: top center.
        // The center column: warnings on top, then the airtime and trick card.
        const center = el("div", "hud-center", root);
        const top = el("div", "hud-top", center);
        this.houndEl = el("div", "hud-hound", top);
        this._houndShown = -1;
        this._regions = {
            left: el("div", "hud-ext hud-ext-left", left),
            top: el("div", "hud-ext hud-ext-top", top),
            right: null, bottom: el("div", "hud-ext hud-ext-bottom", root),
        };

        // The trick log: a chat-log of what was landed, newest at the bottom.
        this.log = el("ol", "hud-log", left);
        this.log.setAttribute("aria-label", "Trick log");
        // The log gives way when the column is short: a line shows whole or not at all.
        this._logObserver = new ResizeObserver(() => this._fitLog());
        this._logObserver.observe(this.log);

        // The center slot: airtime live, the trick card on landing.
        // One column, so nothing in it can overlap: the live readout and the
        // trick card share the top cell, and the chain sits under them.
        const slot = el("div", "hud-slot", center);
        const stack = el("div", "hud-stack", slot);
        this.air = el("div", "hud-air", stack);
        this.airValue = el("div", "hud-air-value", this.air);
        this.airSub = el("div", "hud-air-sub", this.air);
        this.cardEl = el("div", "hud-card", stack);
        this.cardName = el("div", "hud-card-name", this.cardEl);
        this.cardPoints = el("div", "hud-card-points", this.cardEl);
        this.cardStats = el("div", "hud-card-stats", this.cardEl);
        this.cardRecords = el("div", "hud-card-records", this.cardEl);

        // The open chain.
        this.chainEl = el("div", "hud-chain", slot);
        this.chainMoves = el("div", "hud-chain-moves", this.chainEl);
        this.chainTotal = el("div", "hud-chain-total", this.chainEl);
        this.chainBar = el("i", "", el("div", "hud-bar", this.chainEl));

        // Jump charge.
        this.chargeEl = el("div", "hud-charge", root);
        const chargeTrack = el("div", "hud-bar", this.chargeEl);
        // The perfect-release window, shown on a kicker's lip.
        this.chargeSweet = el("b", "hud-sweet", chargeTrack);
        this.chargeBar = el("i", "", chargeTrack);
        this.perfectEl = el("div", "hud-perfect", root);
        this.perfectEl.textContent = "Perfect!";

        // Fights: the player's stamina and weapon, and the rider opposite.
        this.fight = el("div", "hud-fight", root);
        const you = el("div", "hud-fight-row", this.fight);
        el("span", "hud-fight-name", you).textContent = "You";
        this.fightWeapon = el("span", "hud-fight-weapon", you);
        this.fightBar = el("i", "", el("div", "hud-meter", this.fight));
        this.foeEl = el("div", "hud-fight-foe", this.fight);
        const foeRow = el("div", "hud-fight-row", this.foeEl);
        this.foeName = el("span", "hud-fight-name", foeRow);
        this.foeWeapon = el("span", "hud-fight-weapon", foeRow);
        this.foeBar = el("i", "", el("div", "hud-meter", this.foeEl));
        /** @type {import("../combat/combat.js").Combat|null} */
        this.combat = null;
        this._fightKey = "";

        // Manual balance: a needle to keep centered.
        this.balanceEl = el("div", "hud-balance", root);
        this.balanceNeedle = el("i", "", el("div", "hud-balance-track", this.balanceEl));

        // Records.
        const right = el("div", "hud-right", root);
        // Detached reference data, never part of the riding composition.
        const rec = el("div", "hud-records");
        this._regions.right = el("div", "hud-ext hud-ext-right", right);
        el("div", "hud-records-title", rec).textContent = "Records";
        this.recRows = {};
        for (const f of RECORD_FIELDS) {
            const row = el("div", "hud-rec", rec);
            el("span", "hud-rec-label", row).textContent = f.label;
            const v = el("span", "hud-rec-value", row);
            this.recRows[f.k] = { row, v, fmt: f.fmt, fresh: 0 };
        }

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
        this._unsettings = onHudSettings(() => this._preferences());
        this._preferences();
    }

    dispose() {
        this._unsettings();
        this._logObserver.disconnect();
        this.root.remove();
    }

    _preferences() {
        this.root.dataset.preset = hudSettings.preset;
        this.root.dataset.danger = String(hudSettings.danger);
        this.root.style.setProperty("--hud-scale", String(hudSettings.textScale));
        this.speedEl.hidden = !hudSettings.speed && hudSettings.preset !== "detailed";
        this.log.hidden = !hudSettings.history && hudSettings.preset !== "detailed";
    }

    /** Brief semantic events only; never announce ticking meters or speed. */
    announce(text) {
        if (!text || (hudSettings.preset === "hidden" && !hudSettings.danger)) return;
        this._announcement = text;
    }

    /** Features may ask before presenting noncritical information. */
    canAttend(kind = "coach") {
        return hudSettings.preset !== "hidden" && (kind === "coach" ? hudAttention.safe : hudAttention.priority === "riding");
    }

    _attention() {
        const ch = this.ch;
        const danger = this._hurt > 0 || ch.bail > 0 || !!ch.captor ||
            !!(this.hound && ["chase", "rising"].includes(this.hound.state)) ||
            !!this.combat?.view?.foe || !!(this._avLine ||= this._regions.top.querySelector(".av-line"))?.classList.contains("on");
        hudAttention.priority = attentionPriority({ danger, control: !!ch.rail || !!ch.pressDir || ch.charge01 > 0.04,
            airborne: !ch.grounded, celebration: this._card > 0 || !!this.tricks.chain });
        hudAttention.safe = hudAttention.priority === "riding" && !ch.lipZone;
        this.root.dataset.attention = hudAttention.priority;
        return danger;
    }

    /**
     * A place for a feature's own readout: "left" (under the score), "top"
     * (over the airtime, one line), "right" (under the records) or "bottom"
     * (over the jump bar). Append your element; keep it empty when idle.
     * @param {"left"|"top"|"right"|"bottom"} name
     */
    region(name) {
        return this._regions[name];
    }

    /** The big center card: tone "bank", "clean", "bail" or "gap". */
    card(tone, name, points = "", stats = "") {
        this._card_(tone, name, points, stats, null);
    }

    /** A line in the trick log: kind "", "rank", "bank", "bail" or "muted". */
    logLine(text, pts = "", kind = "") {
        this._logLine(text, pts, kind);
    }

    update(dt) {
        const ch = this.ch;
        const t = this.tricks;
        this._attention();
        const eventActive = !!this.runs && this.runs.state !== "free";
        this.scoreValue.hidden = (MILL && hudSettings.map !== "off") || (!eventActive && hudSettings.preset !== "detailed");
        // The container remains for the optional speed readout and event clock.
        this._announceWait = Math.max(0, this._announceWait - dt);

        const scoreText = MILL && eventActive ? this.runs.game.course.label : eventActive
            ? (this.runs.mode.format || ((v) => Math.round(v).toLocaleString("en-US")))(this.runs.value)
            : t.score.toLocaleString("en-US");
        if (scoreText !== this._lastScore) {
            this._lastScore = scoreText;
            this.scoreValue.textContent = scoreText;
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
            else if (ev.kind === "perfect") {
                this.perfectEl.classList.remove("on");
                void this.perfectEl.offsetWidth;
                this.perfectEl.classList.add("on");
            }
            else if (ev.kind === "bank" && ev.count > 1) this._showBank(ev);
            else if (ev.kind === "knockdown") {
                this._card_("bank", "Knockdown", `+${ev.points.toLocaleString("en-US")}`,
                    ev.took ? `${cap(ev.name)}, and you took the ${ev.took.toLowerCase()}` : cap(ev.name), null);
            }
            this._logEvent(ev);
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

        // Timed run: the clock, then the result.
        const runs = this.runs;
        if (runs) {
            for (const ev of runs.events) this._runEvent(ev);
            const on = runs.state !== "free";
            this.timer.classList.toggle("on", on);
            if (on) {
                // No clock: count up.
                const s = Number.isFinite(runs.left) ? Math.ceil(runs.left) : Math.floor(runs.elapsed);
                const txt = runs.state === "ending" ? "Time" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
                if (txt !== this._timerTxt) {
                    this._timerTxt = txt;
                    this.timer.textContent = txt;
                }
                this.timer.classList.toggle("low", runs.state === "ending" || runs.left <= 10);
            }
        }

        this._updateFight();

        // Speed: ten updates a second is plenty to read, and cheap.
        this._speedT -= dt;
        if (this._speedT <= 0) {
            this._speedT = 0.1;
            const kmh = Math.round(ch.speed * 3.6);
            if (kmh !== this._speedShown) {
                this._speedShown = kmh;
                this.speedEl.textContent = kmh + " km/h";
            }
        }
        this._houndLine();

        // Balance: a manual's front-to-back, or a grind's side to side.
        const pressing = !!ch.pressDir || !!ch.rail;
        this.balanceEl.classList.toggle("on", pressing);
        if (pressing) {
            const b = Math.max(-1, Math.min(1, ch.rail ? ch.railBal : ch.balance));
            this.balanceEl.classList.toggle("fore-aft", !ch.rail && input.pressBalance != null);
            this.balanceNeedle.style.left = ((b + 1) * 50).toFixed(1) + "%";
            this.balanceEl.classList.toggle("edge", Math.abs(b) > 0.7);
        }

        // Jump charge.
        const charging = ch.charge01 > 0.04 && ch.grounded;
        this.chargeEl.classList.toggle("on", charging);
        if (charging) {
            this.chargeBar.style.width = (ch.charge01 * 100).toFixed(1) + "%";
            this.chargeEl.classList.toggle("full", ch.charge01 >= 1);
            this.chargeEl.classList.toggle("lip", !!ch.lipZone);
            const t = ch.charge01 * 0.6;
            this.chargeEl.classList.toggle("sweet", !!ch.lipZone && t >= 0.45 && t <= 0.55);
        }

        // The bail flash fades out.
        if (this._hurt > 0) {
            this._hurt = Math.max(0, this._hurt - dt);
            this.hurt.style.opacity = (Math.min(1, this._hurt / 0.6)).toFixed(3);
        }

        // Airtime counts while the rider is up; a rail shows its trick live.
        const up = !ch.grounded && !ch.rail && ch.airTime > 0.3 && ch.bail <= 0;
        // A slalom course or a tree run: the trick system tracks both.
        const sl = t.gateRun;
        // A landing card has the spot until it times out; only a new air (below)
        // takes it early. Landing from an air straight onto a rail would
        // otherwise draw the rail's name over the card.
        if (this._card > 0 && !up) {
            this._showAir(false);
        } else if (ch.rail) {
            this.airValue.textContent = ch.railStyle;
            this.airSub.textContent = "";
            this._showAir(true);
        } else if (ch.pressDir && ch.pressTime > 0.15) {
            this.airValue.textContent = ch._pressEnd(ch.pressDir) + " Manual";
            this.airSub.textContent = ch.pressTime.toFixed(1) + " s · keep the needle centered";
            this._showAir(true);
        } else if (sl && !up) {
            this.airValue.textContent = `${sl.passed} / ${sl.total}`;
            const streak = t.gateStreak > sl.passed ? ` · streak ${t.gateStreak}` : "";
            this.airSub.textContent = `gates${streak} · \u00d7${t.gateMult}`;
            this._showAir(true);
        } else if (up) {
            this.airValue.textContent = ch.airTime.toFixed(2);
            const deg = Math.round(Math.abs(ch.spin) * 180 / Math.PI / 10) * 10;
            const flips = Math.abs(ch.flip) / (Math.PI * 2);
            const bits = ["seconds in the air"];
            if (deg >= 90) bits.push(deg + "°");
            if (flips >= 0.25) bits.push(flips.toFixed(1) + " flip");
            if (ch.grab) bits.push(GRABS[ch.grab]);
            const over = this.overs?.list;
            if (over?.length) bits.push("over " + countOf(over[over.length - 1].what, over.filter((o) => o.what === over[over.length - 1].what).length));
            this.airSub.textContent = bits.join(" · ");
            this._showAir(true);
        } else {
            this._showAir(false);
        }

        if (this._card > 0) {
            this._card -= dt;
            if (this._card <= 0 || up) {
                this._card = 0;
                this.cardEl.classList.remove("on");
            }
        }

        for (const k in this.recRows) {
            const r = this.recRows[k];
            if (r.fresh > 0) {
                r.fresh -= dt;
                r.row.classList.toggle("new", r.fresh > 0);
            }
        }

        if (this._pad !== input.padConnected && this._pad !== null) {
            this.padNote.textContent = input.padConnected
                ? "Controller connected: " + shortPadName(input.padId)
                : "Controller disconnected";
            this.padNote.classList.add("on");
            this._padNote = 4;
            this.announce(this.padNote.textContent);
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
        this._pad = input.padConnected;
        this._attention();
        if (this._pendingCard && hudAttention.priority === "riding") {
            const card = this._pendingCard;
            this._pendingCard = null;
            this._card_(...card);
        }
        if (this._announcement && this._announceWait <= 0) {
            this.announcer.textContent = this._announcement;
            this._announcement = "";
            this._announceWait = 2;
        }
    }

    /** The Drifthound's distance, in whole meters, while it hunts. */
    _houndLine() {
        const h = this.hound;
        const on = !!h && (h.state === "chase" || h.state === "rising");
        const m = on ? Math.max(0, Math.round(h.gap)) : -1;
        if (m === this._houndShown) return;
        this._houndShown = m;
        this.houndEl.classList.toggle("on", on);
        this.houndEl.classList.toggle("near", on && m < 20);
        this.houndEl.textContent = on ? `Drifthound ${m} m behind` : "";
        if (on && (m < 20) !== this._houndNear) this.announce(m < 20 ? "Drifthound close behind" : "Drifthound pursuing");
        this._houndNear = on && m < 20;
    }

    /** One line in the trick log. */
    _logEvent(ev) {
        let text = "", pts = "", kind = "";
        if (ev.kind === "land") {
            text = ev.name;
            pts = "+" + ev.points.toLocaleString("en-US");
            kind = ev.grade === "sketchy" ? "sketchy" : "";
        } else if (ev.kind === "bank" && ev.count > 1) {
            text = `Chain banked, ${ev.count} tricks`;
            pts = "+" + ev.points.toLocaleString("en-US");
            kind = "bank";
        } else if (ev.kind === "bail") {
            text = ev.name ? `Bail: ${ev.name}` : `Bail: ${ev.injury}`;
            pts = ev.lost > 0 ? "\u2212" + ev.lost.toLocaleString("en-US") : "";
            kind = "bail";
        } else if (ev.kind === "gate" && ev.multUp) {
            text = `Gate streak ${ev.streak}, now \u00d7${ev.mult}`;
            pts = "+" + ev.points.toLocaleString("en-US");
            kind = "rank";
        } else if (ev.kind === "slalom" && ev.passed > 0) {
            text = `Missed a gate after ${ev.passed}`;
            kind = "muted";
        } else if (ev.kind === "knockdown") {
            text = `Knocked down ${ev.name}` + (ev.took ? `, took the ${ev.took.toLowerCase()}` : "");
            pts = "+" + ev.points.toLocaleString("en-US");
            kind = "rank";
        } else if (ev.kind === "note") {
            text = ev.text;
            if (ev.points) pts = "+" + ev.points.toLocaleString("en-US");
            kind = ev.tone || "muted";
        } else if (ev.kind === "perfect") {
            text = "Perfect pop";
            kind = "rank";
        } else if (ev.kind === "rank" && ev.up) {
            text = `Style up: ${RANKS[ev.rank].name}`;
            kind = "rank";
        } else {
            return;
        }
        this._logLine(text, pts, kind);
    }

    _logLine(text, pts, kind) {
        const max = Math.round(S.trickLog) | 0;
        if (max <= 0) {
            this.log.textContent = "";
            return;
        }
        const row = el("li", "hud-log-row" + (kind ? " " + kind : ""), this.log);
        el("span", "hud-log-name", row).textContent = text;
        if (pts) el("span", "hud-log-pts", row).textContent = pts;
        while (this.log.children.length > max) this.log.firstChild.remove();
        // Older lines fade, so the newest reads first.
        const rows = this.log.children;
        for (let i = 0; i < rows.length; i++) {
            const age = rows.length - 1 - i;
            rows[i].style.opacity = String(Math.max(0.35, 1 - age * (0.6 / Math.max(1, max - 1))));
        }
        this._fitLog();
    }

    /** Hides the lines the log has no full room for, oldest first. */
    _fitLog() {
        const top = this.log.getBoundingClientRect().top - 1;
        for (const row of this.log.children) row.style.visibility = row.getBoundingClientRect().top < top ? "hidden" : "";
    }

    _runEvent(ev) {
        if (ev.kind === "runStart") {
            const m = ev.seconds / 60;
            const len = !ev.seconds ? "" : Number.isInteger(m) ? `, ${m} min` : `, ${ev.seconds} s`;
            this._logLine(`${ev.mode.name}${len}`, "", "rank");
            this.padNote.textContent = `${ev.mode.name} started. ${bindingLabel("run")} restarts`;
            this.announce(`${ev.mode.name} started`);
            this.padNote.classList.add("on");
            this._padNote = 3;
        } else if (ev.kind === "runEnd") {
            // The results screen shows the rest.
            const place = ev.record ? "New best run" : `Run ${ev.place} of ${ev.of}`;
            this._logLine(`${ev.cause || "Run over"} · ${place}`, (ev.mode.format || ((v) => Math.round(v).toLocaleString("en-US")))(ev.run.value), "bank");
        }
    }

    /** The fight panel, bottom left: shown in a fight and while the player's bar refills. */
    _updateFight() {
        const c = this.combat;
        const v = c ? c.view : null;
        const on = !!(v && v.show);
        this.fight.classList.toggle("on", on);
        if (v && v.hurt > 0) {
            this._hurt = Math.max(this._hurt, 0.35 * v.hurt);
            this.hurt.style.opacity = (Math.min(1, this._hurt / 0.6)).toFixed(3);
        }
        if (!on) return;
        meter(this.fightBar, v.stamina);
        const w = v.weapon ? `${v.weapon} · ${v.uses}` : "Fists";
        const foe = v.foe;
        const key = w + "|" + (foe ? foe.name + "|" + foe.weapon : "");
        if (key !== this._fightKey) {
            this._fightKey = key;
            this.fightWeapon.textContent = w;
            if (foe) {
                this.foeName.textContent = cap(foe.name);
                this.foeWeapon.textContent = foe.weapon || "";
            }
        }
        this.foeEl.classList.toggle("on", !!foe);
        if (foe && foe.stamina >= 0) meter(this.foeBar, foe.stamina);
    }

    _showAir(on) {
        if (this._airOn === on) return;
        this._airOn = on;
        this.air.classList.toggle("on", on);
        if (on) this.cardEl.classList.remove("on");
    }

    _showCard(ev) {
        const grade = ev.grade === "clean" ? "Clean" : "Sketchy";
        const count = ev.count > 1 ? ` · ${ev.count} tricks` : "";
        this._card_(ev.tone || ev.grade, ev.name, `+${ev.points.toLocaleString("en-US")} · ${grade}${count}`,
            ev.stats || "", ev.records);
    }

    _showBail(ev) {
        const lost = ev.lost > 0
            ? `Lost ${ev.lost.toLocaleString("en-US")} · ${ev.count} trick${ev.count === 1 ? "" : "s"}`
            : ev.crash ? ev.name : ev.unfinished ? `Landed before the ${ev.unfinished} was done` : ev.name ? `Under-rotated ${ev.name}` : "";
        // The bill is a joke figure, shown as an estimate.
        const bill = ev.bill > 0 ? ` · est. bill $${ev.bill.toLocaleString("en-US")}` : "";
        this._card_("bail", "Bail", ev.injury + bill, lost, null);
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
        // Keep only the latest deferred celebration; its full history is retained.
        if (grade !== "bail" && (hudAttention.priority === "danger" || hudAttention.priority === "control")) {
            this._pendingCard = [grade, name, points, stats, records];
            return;
        }
        this.cardName.textContent = name;
        this.cardPoints.textContent = points;
        this.cardEl.dataset.grade = grade;
        this.cardStats.textContent = stats;
        const recs = (records || [])
            .map((k) => this.recRows[k] && RECORD_LABEL[k])
            .filter(Boolean);
        this.cardRecords.textContent = recs.length
            ? hudSettings.preset === "detailed" ? "New record: " + recs.join(", ") : "New record"
            : "";
        this.cardEl.classList.remove("on");
        void this.cardEl.offsetWidth; // restart the entrance
        this.cardEl.classList.add("on");
        this._card = CARD_TIME;
        this.announce(name + (recs.length ? ". New record" : ""));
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

/** Fresh on-demand view: callers may append it to Progress or run results. */
export function recordsView(tricks) {
    const box = el("section", "hud-records-view");
    el("h2", "", box).textContent = "Records";
    const list = el("dl", "pr-stats", box);
    for (const field of RECORD_FIELDS) {
        el("dt", "", list).textContent = field.label;
        el("dd", "", list).textContent = tricks.records[field.k] ? field.fmt(tricks.records[field.k]) : "No record yet";
    }
    return box;
}

/** On-demand history uses the same retained entries without riding visibility. */
export function historyView(hud) {
    const box = el("section", "hud-history-view");
    el("h2", "", box).textContent = "Recent tricks";
    const list = el("ol", "", box);
    for (const row of hud.log.children) el("li", "", list).textContent = row.textContent;
    if (!list.children.length) el("p", "", box).textContent = "Land a trick to start your history.";
    return box;
}

/** "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e ...)" -> "Xbox Wireless Controller". */
function shortPadName(id = "") {
    return id.replace(/\s*\(.*$/, "").trim() || "gamepad";
}

const RECORD_LABEL = Object.fromEntries(RECORD_FIELDS.map((f) => [f.k, f.label.toLowerCase()]));
