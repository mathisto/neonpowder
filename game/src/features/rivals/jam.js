/**
 * The midnight rail jam: one minute, five features, every other light on the
 * mountain out, and a ring of riders watching.
 *
 * A pass is a drop off the deck, a rail from the first row and a rail from the
 * second. At the bottom, after a fall or off the side, the rider is back on
 * the deck at once. What counts is variety: a trick the crowd has not seen
 * tonight raises the hype, one it has seen lowers it, a bail drops it, and the
 * hype multiplies every point (x1 to x4).
 */

import { registerMode } from "../../game/runs.js";
import { rumble } from "../../core/input.js";
import { JamHud, TIERS } from "./jamHud.js";
import { Watchers } from "./crowd.js";
import { DECK_H, FEATURES, HALF_W, PASS_END, Stage } from "./stage.js";

/** Speed off the deck, m/s. */
const DROP_SPEED = 11.5;
const NIGHT_KEY = "corduroy.night.v1";
/** Hype, 0 to 100. */
const HYPE = { start: 15, fresh: 12, feature: 8, second: 3, repeat: -7, sketchy: 0.5, bail: -24, set: 22, decay: 2 };
/** Points multiplier at full hype, on top of 1. */
const MULT = 3;

export class JamMode {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        this.stage = new Stage(game);
        this.watchers = new Watchers(game);
        this.hud = new JamHud(game);
        /** "off", "placing", "ride". */
        this.phase = "off";
        this.hype = 0;
        this.events = [];
        this.t = 0;
        this.beat = 0;
        this._token = 0;
        /** An event from between frames, for the next one. */
        this._late = null;
        registerMode({
            id: "jam", name: "Midnight rail jam", order: 45, seconds: 60,
            blurb: "One minute on five rails under the floodlights. New tricks get the crowd going, repeats lose it.",
            title: (ev) => ev.cause || (this.peak >= 85 ? "They went wild" : "Jam over"),
            rows: () => this._rows(),
            start: () => this._start(),
            end: () => this._end(),
        });
    }

    get mult() { return 1 + (MULT * this.hype) / 100; }
    get tier() { let n = 0; for (let i = 0; i < TIERS.length; i++) if (this.hype >= TIERS[i][0]) n = i; return n; }

    _start() {
        const { game } = this, p = game.character.position;
        const again = this.site && Math.abs(p.z - this.site.z) < 400 && Math.abs(p.x - this.site.x) < 150;
        const site = again ? this.site : this.stage.find(p.x, p.z);
        if (!site) {
            game.hud.logLine("No room for a jam near here", "", "muted");
            queueMicrotask(() => game.runs.quit());
            return;
        }
        this.site = site;
        this._borrow();
        this.phase = "placing";
        this.hype = HYPE.start;
        this.peak = this.hype;
        this.seen = new Map();
        this.hit = new Set();
        this.lit = new Set();
        this.sets = 0;
        this.passes = 0;
        this.beat = 0;
        const token = ++this._token;
        game.placeRider(site.x, site.z + 1, { facing: 0, speed: 0 }).then(() => {
            if (token !== this._token) return;
            this.stage.build(site);
            this.watchers.open(site);
            this.hud.open();
            this._drop();
        });
    }

    /** Off the deck, already moving: the next pass starts now. */
    _drop() {
        const { game } = this, ch = game.character, { x, z } = this.site;
        this.phase = "ride";
        this.passes++;
        ch.launchFrom("drop-in", 0, 0.5, DROP_SPEED);
        ch.position.x = x;
        ch.position.z = z + 0.4;
        ch.groundY = game.terrain.heightAt(x, z + 0.4);
        ch.position.y = ch.groundY + DECK_H;
        this._down = 0;
        this._slow = 0;
        this._late = { kind: "drop", n: this.passes };
        this.hud.wipe();
    }

    /** Back up top. The chain so far is banked: the walk up is not part of it. */
    _again() {
        const { game } = this;
        // In `score`: what is raised here is wiped before anyone hears it.
        this._bank = true;
        this.phase = "placing";
        const token = this._token;
        game.placeRider(this.site.x, this.site.z + 1, { facing: 0, speed: 0 }).then(() => {
            if (token === this._token) this._drop();
        });
    }

    pre(dt) {
        this.events.length = 0;
        if (this._late) this.events.push(this._late);
        this._late = null;
        if (this.phase === "off") return;
        // The night belongs to the jam: the switch waits until it is over.
        this.game.input.nightPressed = false;
        if (dt > 0) this.t += dt;
    }

    step(dt) {
        if (this.phase !== "ride" || dt <= 0) return;
        const ch = this.game.character, u = ch.position.z - this.site.z, v = ch.position.x - this.site.x;
        if (ch.rail && ch.rail.jam && !this.hit.has(ch.rail.jam)) {
            this.hit.add(ch.rail.jam);
            this._feature = ch.rail.jam;
        } else if (ch.rail && ch.rail.jam) this._feature = ch.rail.jam;
        this._down = ch.bail > 0 ? this._down + dt : 0;
        this._slow = ch.speed < 1.5 && ch.grounded ? this._slow + dt : 0;
        // The drop off the deck is the way in, not a trick, unless something is done in it.
        const r = ch.report;
        if (r && r.launch === "drop-in" && r.grade !== "bail" && !r.spin && !r.flips && !r.grabs.length && !r.perfect) ch.report = null;
        const free = ch.grounded && !ch.rail;
        if (this.game.runs.state === "run" && (this._down > 0.95 || this._slow > 1.2
            || (free && ch.bail <= 0 && (u > PASS_END || Math.abs(v) > HALF_W - 0.6)) || u > PASS_END + 7)) this._again();
    }

    /** After the trick system: what the crowd makes of it. */
    score(dt) {
        if (this.phase === "off") return;
        const { tricks } = this.game;
        if (this._bank && tricks.chain) tricks.bankNow();
        this._bank = false;
        if (dt > 0) this._move(-HYPE.decay * dt);
        this.beat = Math.max(0, this.beat - dt * 1.1);
        for (const ev of tricks.events) {
            if (ev.kind === "bail") {
                this._move(HYPE.bail);
                this.hud.say("Bail", "bad");
                this.events.push({ kind: "ooh" });
            } else if (ev.kind === "land" && ev.points > 0 && ev.name !== "Straight Air") this._trick(ev);
        }
        tricks.gain.all = this.mult;
    }

    _trick(ev) {
        const n = this.seen.get(ev.name) || 0;
        this.seen.set(ev.name, n + 1);
        const rail = this._feature;
        this._feature = null;
        let d = n === 0 ? HYPE.fresh : n === 1 ? HYPE.second : HYPE.repeat;
        if (ev.grade === "sketchy" && d > 0) d *= HYPE.sketchy;
        const newRail = rail && !this.lit.has(rail);
        if (newRail) {
            this.lit.add(rail);
            d += HYPE.feature;
        }
        let words = n === 0 ? "New trick" : n === 1 ? "Seen it once" : "Seen it";
        if (newRail && n) words = "New feature";
        const full = this.lit.size === FEATURES.length;
        if (full) {
            this.sets++;
            this.lit.clear();
            d += HYPE.set;
            words = "All five features";
            this.game.tricks.award("All five features", 1500);
        }
        const was = this.tier;
        this._move(d);
        this.hud.say(words, full ? "best" : d > 0 ? "" : "slow");
        const k = full ? 1 : d > 0 ? Math.min(1, 0.25 + this.hype / 130) : 0;
        if (k) {
            this.beat = Math.max(this.beat, k);
            this.watchers.react(k);
            rumble(0.2 * k, 0.4 * k, 120);
        }
        this.events.push({ kind: d > 0 ? "cheer" : "flat", k, up: this.tier > was });
    }

    _move(d) {
        this.hype = Math.max(0, Math.min(100, this.hype + d));
        this.peak = Math.max(this.peak, this.hype);
    }

    draw(dt) {
        if (this.phase === "off" || !this.stage.up) return;
        const h = this.hype / 100;
        this.stage.draw(this.t, h, this.beat);
        this.watchers.update(dt, this.t, this.game.character.position, Math.max(h, this.beat));
        this.hud.update(dt, this);
    }

    /** What the jam takes from the mountain, and gives back in `_end`. */
    _borrow() {
        const { npcs, hound, night, music, tricks } = this.game;
        this.kept = { count: npcs.count, hound: hound.mode, night: night.enabled, gain: tricks.gain.all };
        hound.setMode("off");
        npcs.setCount(0);
        if (!night.enabled) {
            const saved = remembered();
            night.setEnabled(true);
            // Only for the jam: a page closed in the middle of it opens in daylight again.
            remember(this.kept.saved = saved);
        }
        music.setVolume(Math.min(1.5, (this.game.menu?.opts.music ?? 1) * 1.4));
    }

    _end() {
        if (this.phase === "off") return;
        this._token++;
        this.phase = "off";
        const { npcs, hound, night, music, tricks, menu } = this.game;
        this.stage.clear();
        this.watchers.close();
        this.hud.close();
        tricks.gain.all = this.kept.gain;
        if (night.enabled !== this.kept.night) {
            night.setEnabled(this.kept.night);
            remember(this.kept.saved);
        }
        npcs.setCount(menu?.opts.riders ?? this.kept.count);
        hound.setMode(menu?.opts.hound ?? this.kept.hound);
        music.setVolume(menu?.opts.music ?? 1);
    }

    _rows() {
        return [
            ["Peak hype", `${TIERS.filter((t) => this.peak >= t[0]).pop()[1]}, x${(1 + (MULT * this.peak) / 100).toFixed(1)}`],
            ["Different tricks", String(this.seen.size)],
            ["Features hit", `${this.hit.size} of ${FEATURES.length}`],
            ["Passes", String(this.passes)],
        ];
    }
}

/** The night switch as saved, and putting it back as it was. */
function remembered() {
    try { return localStorage.getItem(NIGHT_KEY); } catch { return null; }
}
function remember(v) {
    try {
        if (v === null) localStorage.removeItem(NIGHT_KEY);
        else localStorage.setItem(NIGHT_KEY, v);
    } catch { /* storage blocked */ }
}
