/**
 * The race mode: gets the rider and three rivals to a start line, counts them
 * down, runs the race (raceCore.js), and puts the mountain back afterwards.
 */

import { registerMode } from "../../game/runs.js";
import { addPage } from "../../ui/options.js";
import { rumble } from "../../core/input.js";
import { CAST, Memory, line, pickRivals } from "./cast.js";
import { GRID_GAP, clock, nearestCourses } from "./courses.js";
import { LEVELS, MISS, Race } from "./raceCore.js";
import { RaceBrain } from "./raceBrain.js";
import { CourseMeshes } from "./gates.js";
import { ORDINAL, RaceHud, Tags, el } from "./ui.js";

const PREFS = "corduroy.race.v1";
/** Seconds from the first frame at the gate to the green light. */
const COUNT = 3.8;
/** Letting go of the jump this close to green, s: a perfect start, and a good one. */
const PERFECT = 0.13, GOOD = 0.3;
/** Speed off the line, m/s. */
const START = { none: 8, good: 13, perfect: 17 };
/** Other riders kept on the hill during a race. */
const AMBIENT = 5;
/** Rivals further than the ground is known ride on rails: no physics, their pace, the course. */
const FAR_MARGIN = 40, BACK_MARGIN = 70;
/** Riding on past the line before the results. */
const ROLL_OUT = 1.8;
const DNF = 9999;

export class RaceMode {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        this.world = { park: game.park, trees: game.trees };
        this.memory = new Memory();
        this.prefs = { level: "even", turn: 0, best: {} };
        try { Object.assign(this.prefs, JSON.parse(localStorage.getItem(PREFS))); } catch { /* storage blocked */ }
        if (!LEVELS[this.prefs.level]) this.prefs.level = "even";
        this.meshes = new CourseMeshes(game);
        this.hud = new RaceHud(game);
        this.tags = new Tags(game);
        /** "off", "placing", "gate", "race" or "over". */
        this.phase = "off";
        this.race = null;
        /** The course picked in the menu, used once. */
        this.pick = null;
        this.last = null;
        this._token = 0;
        this._block = null;
        /** This frame's moments, for sound and for other features. */
        this.events = [];

        const self = this;
        this.mode = {
            id: "race", name: "Race", order: 40, seconds: null, fair: true, lowWins: true,
            blurb: "Three rivals, one course, any line you like. Pick a course on the Races page, or start here for the nearest.",
            value: () => (self.race && self.race.you.done !== null ? self.race.you.done : DNF),
            format: (v) => (v >= DNF ? "No time" : clock(v)),
            board: () => self.course?.id || "",
            title: (ev) => self._title(ev),
            rows: () => self._rows(),
            start: () => self._start(),
            update: (dt, runs) => { if (self.race) runs.elapsed = self.race.clock; },
            end: (runs, ev) => self._end(ev),
        };
        registerMode(this.mode);
        addPage({ name: "Races", build: (menu) => this._page(menu), sync: () => this._sync() });
    }

    save() {
        try { localStorage.setItem(PREFS, JSON.stringify(this.prefs)); } catch { /* this session only */ }
    }

    // ----------------------------------------------------------- the start

    _start() {
        const { game } = this, p = game.character.position;
        // A restart rides the same course; a rider who has left it gets the nearest.
        const L = this.last;
        const still = L && p.z > L.start.z - 150 && p.z < L.gates[L.gates.length - 1].z + 500 && p.x > L.x0 - 60 && p.x < L.x1 + 60;
        this.course = this.pick || (still ? L : nearestCourses(this.world, p.x, p.z, 1)[0]?.course);
        this.pick = null;
        if (!this.course) {
            game.hud.logLine("No course near here", "", "muted");
            queueMicrotask(() => game.runs.quit());
            return;
        }
        this.last = this.course;
        this._borrow();
        this.phase = "placing";
        const token = ++this._token, s = this.course.start;
        this.race = new Race({ course: this.course, level: this.prefs.level });
        const you = this.race.add(game.character);
        you.falls = 0;
        game.placeRider(s.x - GRID_GAP / 2, s.z, { facing: 0, speed: 0 }).then(() => {
            if (token === this._token) this._line();
        });
    }

    /** Everyone on the line, the count about to begin. */
    _line() {
        const { game, course, race } = this;
        const { npcs, terrain, character } = game;
        this.phase = "gate";
        this.t = -COUNT;
        this.start = "none";
        this._beat = 4;
        this._pressed = null;
        const turn = this.prefs.turn++;
        this.save();
        this._turn = turn;
        const cast = pickRivals(this.memory, turn);
        const slots = [-1.5, 0.5, 1.5];
        for (let i = 0; i < cast.length; i++) {
            const c = cast[i];
            const x = course.start.x + slots[i] * GRID_GAP, z = course.start.z;
            const r = npcs.spawnAt(c.style.ramps > 1 ? "park" : "cruiser", c.gear, x, z, 0, 0);
            if (!r) continue;       // a full lobby has every figure in use
            r.guest = true;
            npcs.crowd.dress(r.puppet, c.outfit);
            r.mass = c.id === "bracken" ? 95 : 72;
            r.poise = 0.85;
            const e = race.add(r.ch, c);
            e.r = r;
            e.grudge = this.memory.of[c.id].grudge;
            e.px = x; e.pz = z;
            r.brain = new RaceBrain(r, race, e);
            this._arm(e);
            r.ch.captor = this._hold(x, z);
            this.tags.add(e, c.name, c.color, e.grudge > 0);
        }
        character.captor = this._hold(course.start.x - GRID_GAP / 2, course.start.z);
        character.velocity.set(0, 0, 0);
        this.meshes.set(course);
        const talker = race.entries.filter((e) => e.c).sort((a, b) => b.grudge - a.grudge || (turn & 1 ? 1 : -1))[0];
        this.hud.open(
            { name: course.name, marks: race.at.slice(1, -1).map((s) => s / race.length) }, race.entries,
            `${(race.length / 1000).toFixed(1)} km · ${LEVELS[race.level].name} · ${this._bestText(course)}`,
            talker && { name: talker.c.name, color: talker.c.color, text: line(talker.c, talker.grudge && this.memory.of[talker.c.id].why || "before", turn) },
        );
    }

    /** A rival's fighting side: named, and on the lookout if that is their way or they owe you one. */
    _arm(e) {
        const { combat } = this.game;
        const fi = combat._npcFighter(e.r), f = fi.f;
        const mean = e.c.style.shove >= 1 || e.grudge > 0;
        fi.name = e.c.name;
        fi.kind = mean ? "rowdy" : e.r.kind;
        fi.rowdy = f.rowdy = mean;
        f.max = f.stamina = 100;
        f.weapon = e.grudge > 1 || e.c.style.shove >= 1 ? 1 : 0;
        f.uses = f.weapon ? 14 : 0;
        f.rest = 5 + Math.random() * 4;
        e.r.fighter = e.fighter = fi;
    }

    /** Stands a rider on a spot until it is let go. */
    _hold(x, z) {
        const { terrain } = this.game;
        return {
            step: (h, ch) => {
                ch.position.x = x; ch.position.z = z;
                ch.position.y = ch.groundY = terrain.heightAt(x, z);
                terrain.normalAt(x, z, ch.groundNormal);
                ch.velocity.set(0, 0, 0);
                ch.speed = 0;
                ch.facing = 0;
                ch.grounded = true;
            },
        };
    }

    // ------------------------------------------------------------ the frame

    /** Before the rider moves: the count, and the start they earn. */
    pre(dt) {
        this.events.length = 0;
        if (this.phase === "off" || dt <= 0) return;
        const { input } = this.game;
        if (this.phase === "gate") {
            this.t += dt;
            this._listen(input);
            const n = Math.ceil(-this.t);
            if (n !== this._beat && n <= 3 && n >= 1) {
                this._beat = n;
                this.hud.beat(String(n));
                this.meshes.light(4 - n);
                this.events.push({ kind: "count", n });
            }
            if (this.t >= 0) this._go();
        } else if (this.phase === "race" && this.race.clock < PERFECT + 0.02) {
            this._listen(input);
        }
    }

    /** Jump let go, or tuck pressed, against the green light. */
    _listen(input) {
        if (input.jumpPressed || (input.jumpHeld && this._pressed === null)) this._pressed = this.t;
        const tuck = input.tuck > 0.5;
        let off = 9;
        if (input.jumpReleased && this._pressed !== null) {
            if (this.t - this._pressed > 0.25 || this.phase === "race") off = Math.abs(this.phase === "race" ? this.race.clock : this.t);
            this._pressed = null;
            if (off <= PERFECT) this._earn("perfect");
            else if (off <= GOOD) this._earn("good");
        }
        if (tuck && !this._tuck && Math.abs(this.phase === "race" ? this.race.clock : this.t) <= GOOD) this._earn("good");
        this._tuck = tuck;
    }

    _earn(what) {
        const rank = { none: 0, good: 1, perfect: 2 };
        if (rank[what] <= rank[this.start]) return;
        this.start = what;
        if (this.phase === "race") this._push(this.game.character);
    }

    /** The rider's start, on the snow: also when it was earned a moment after green. */
    _push(ch) {
        const v = START[this.start];
        if (ch.velocity.z < v) ch.velocity.z = v;
        ch.speed = Math.max(ch.speed, v);
        if (this.start === "perfect") ch._boost = 1.4;      // the perfect pop's own push
        if (this.start !== "none") {
            this.hud.note(this.start === "perfect" ? "Perfect start" : "Good start", this.start === "perfect" ? "best" : "");
            this.game.rig.fovKick(0.05);
            rumble(0.4, 0.5, 160);
        }
    }

    _go() {
        const { race, game } = this;
        this.phase = "race";
        race.started = true;
        game.character.captor = null;
        this._push(game.character);
        for (const e of race.entries) {
            if (!e.r) continue;
            e.ch.captor = null;
            const v = 8 + 9 * e.c.style.start * (0.7 + 0.3 * Math.random());
            e.ch.velocity.set(0, 0, v);
            e.ch.speed = v;
        }
        this.hud.beat("Go", true);
        this.meshes.light(4);
        this.events.push({ kind: "go", start: this.start });
    }

    /** After everyone has moved. */
    step(dt) {
        const { race, game } = this;
        if (!race || dt <= 0 || this.phase === "off" || this.phase === "placing") return;
        const { trees, lifts, terrain, combat } = game, hf = terrain.heightfield;
        const rig = trees._rig;
        for (const e of race.entries) {
            if (!e.r) continue;
            const ch = e.ch, p = ch.position;
            if (ch.captor) {
                if (ch.captor.far && hf.covers(p.x, p.z, BACK_MARGIN)) this._land(e);
                continue;
            }
            if (!hf.covers(p.x, p.z, FAR_MARGIN)) { ch.captor = this._far(e); continue; }
            // The other riders only steer round trees and towers. A racer hits them.
            trees.collide(ch, NO_RIG);
            lifts.collide(ch, NO_RIG);
            // Someone with a score to settle comes for the player.
            const f = e.fighter.f;
            if (e.grudge > 0 && combat.mode === "rowdy" && !f.foe && f.rest <= 0 && this.phase === "race") {
                const q = race.you.ch.position;
                if (Math.abs(q.z - p.z) < 22 && Math.abs(q.x - p.x) < 18) {
                    f.foe = combat.you;
                    f.foeT = 7;
                    f.react = 0.5;
                }
            }
        }
        trees._rig = rig;
        const was = race.you.place;
        race.step(dt);
        for (const ev of race.events) if (ev.e === race.you) this._gate(ev);
        if (race.started && was !== race.you.place && race.clock > 1.5 && race.you.done === null) {
            this.events.push({ kind: "place", place: race.you.place, up: race.you.place < was });
        }
        if (this.phase === "over") {
            this._roll -= dt;
            if (this._roll <= 0) game.runs.finish("", { bank: true });
        } else if (race.clock > this.course.par * 2.2 + 30) {
            game.hud.logLine("Race over: out of time", "", "muted");
            game.runs.quit();
        }
    }

    /** The player crossed a checkpoint's line, or the finish. */
    _gate({ gate, ok, last }) {
        const { race } = this, you = race.you, best = this.prefs.best[this.course.id];
        const at = you.splits[gate];
        const d = best && best.splits[gate] !== undefined ? at - best.splits[gate] : null;
        if (!ok) this.hud.note(`Missed: +${MISS} s`, "bad");
        else if (d !== null) this.hud.note(`${d < 0 ? "−" : "+"}${Math.abs(d).toFixed(2)} s`, d < 0 ? "" : "slow");
        else this.hud.note(clock(at), "");
        rumble(ok ? 0.15 : 0.5, 0.3, 90);
        this.events.push({ kind: last ? "finish" : ok ? "gate" : "miss", gate, place: you.place });
        if (!last) return;
        this.phase = "over";
        this._roll = ROLL_OUT;
        // The place as it will stand: nobody behind can still beat a time already set.
        const next = race.order().find((e) => e !== you);
        const g = race.time(next) - you.done;
        this.game.hud.card(
            you.place === 1 ? "bank" : "gap", you.place === 1 ? "You win" : ORDINAL(you.place), clock(you.done),
            you.place === 1 ? `${next.c.name} is ${Math.abs(g).toFixed(1)} s back` : `${next.c.name} was ${Math.abs(g).toFixed(1)} s ahead`, null,
        );
    }

    /** After the trick system: whose fall was the player's doing. */
    score() {
        if (!this.race || this.phase === "off") return;
        for (const ev of this.game.tricks.events) {
            if (ev.kind !== "knockdown") continue;
            const e = this.race.entries.find((x) => x.c && x.c.name === ev.name);
            if (e) this.race.knocked(e);
        }
    }

    draw(dt) {
        if (this.phase === "off" || this.phase === "placing") return;
        const { race } = this, p = race.you.ch.position;
        this.meshes.update(dt, race.you.next);
        this.hud.update(dt, race);
        for (const e of race.entries) if (e.r) this.tags.place(e, e.ch.position, e.ch.position.z - p.z, e.ch.captor?.far ? 0 : 110);
        this.tags.untangle();
    }

    // ------------------------------------------- rivals out of the known world

    /** Past the ground's edge a rival has no physics: their pace, along the course. */
    _far(e) {
        const { race, game } = this;
        e.ch.bail = 0;
        e.r.brain.down = null;
        return {
            far: true,
            step: (h, ch) => {
                const g = race.gate(e, 0), p = ch.position;
                const dx = g.x - p.x, dz = Math.max(10, g.z - p.z), l = Math.hypot(dx, dz);
                // What they lose to turns and bumps when they are really riding.
                const v = race.pace(e) * 0.95;
                ch.velocity.set((dx / l) * v, 0, (dz / l) * v);
                ch.speed = v;
                ch.facing = Math.atan2(dx, dz);
                p.x += ch.velocity.x * h; p.z += ch.velocity.z * h;
                p.y = ch.groundY = game.terrain.heightAt(p.x, p.z);
                ch.grounded = true;
                ch.rail = null;
            },
        };
    }

    _land(e) {
        const { terrain, npcs } = this.game, ch = e.ch, p = ch.position;
        // Not on top of a trunk or a ramp.
        for (let i = 0; i < 12 && !npcs._clear(p.x, p.z); i++) p.x += (i & 1 ? 1 : -1) * (i + 1) * 1.5;
        p.y = ch.groundY = terrain.heightAt(p.x, p.z);
        ch.captor = null;
        ch.vy = 0;
        e.px = p.x;
    }

    // ---------------------------------------------------------------- the end

    /** What the race takes from the mountain, and gives back in `_return`. */
    _borrow() {
        const { npcs, hound, character } = this.game;
        this.kept = { count: npcs.count, hound: hound.mode, captor: character.captor };
        hound.setMode("off");
        npcs.count = Math.min(npcs.count, AMBIENT) + 3;
        // Everyone else goes: the rider is about to be somewhere else.
        for (let i = npcs.riders.length - 1; i >= 0; i--) npcs._remove(npcs.riders[i]);
    }

    _return() {
        const { npcs, hound, character, menu } = this.game;
        for (let i = npcs.riders.length - 1; i >= 0; i--) if (npcs.riders[i].guest) npcs._remove(npcs.riders[i]);
        // The menu's own settings win over what was found: they may have changed during the race.
        npcs.setCount(menu?.opts.riders ?? this.kept.count);
        hound.setMode(menu?.opts.hound ?? this.kept.hound);
        if (this.phase === "gate") character.captor = null;
    }

    _title(ev) {
        const { race } = this, you = race.you;
        if (you.done === null) return ev.cause || "Did not finish";
        const order = race.order(), i = order.indexOf(you);
        this.talk = [];
        for (const e of race.entries) {
            if (!e.c) continue;
            const g = race.time(e) - you.done;
            const kind = this.memory.race(e.c.id, { knocks: e.knocks, beatPlayer: g < 0, gap: Math.abs(g) });
            const rank = { knock: 0, close: 1, won: g < 0 && order[0] === e ? 2 : 4, lost: 3 }[kind];
            this.talk.push({ rank, c: e.c, text: line(e.c, kind, this._turn) });
        }
        this.talk.sort((a, b) => a.rank - b.rank);
        const best = this.prefs.best[this.course.id];
        if (!best || you.done < best.t) {
            this.prefs.best[this.course.id] = { t: you.done, splits: you.splits.map((s) => Math.round(s * 100) / 100) };
            this.save();
        }
        this.result = { place: i + 1, level: race.level, course: this.course.id, time: you.done, knocks: race.entries.reduce((n, e) => n + e.knocks, 0) };
        return i === 0 ? "You won" : `${ORDINAL(i + 1)} of ${order.length}`;
    }

    _rows() {
        const { race } = this, you = race.you;
        if (you.done === null) return [["Course", this.course.name]];
        const rows = [["Course", `${this.course.name}, ${LEVELS[race.level].name}`]];
        race.order().forEach((e, i) => {
            const g = race.time(e) - you.done;
            rows.push([`${ORDINAL(i + 1)} ${e.c ? e.c.name : "You"}`, e.c ? `${g < 0 ? "−" : "+"}${Math.abs(g).toFixed(2)} s` : clock(you.done)]);
        });
        if (you.missed) rows.push(["Missed checkpoints", `${you.missed}, +${you.missed * MISS} s`]);
        return rows;
    }

    _end(ev) {
        this._token++;
        if (this.phase !== "off") this._return();
        this.phase = "off";
        this.meshes.set(null);
        this.hud.close();
        this.tags.clear();
        if (ev && this.talk?.length && this.race.you.done !== null) this._quotes();
        this.race = null;
    }

    /** What two of them have to say, on the results screen. */
    _quotes() {
        this.clearQuotes();
        const b = (this._block = el("div", "rv-quotes", this.game.results.extra));
        for (const t of this.talk.slice(0, 2)) {
            const p = el("p", "", b);
            el("b", "", p, t.c.name + ": ").style.color = t.c.color;
            p.append(`“${t.text}”`);
        }
        this._shown = false;
    }

    clearQuotes() {
        this._block?.remove();
        this._block = null;
    }

    /** Every frame: the block goes when its results screen has closed. */
    idle() {
        // A replay closes the results and brings them back.
        if (!this._block || this.game.features?.by.clips?.playing) return;
        if (this.game.results.isOpen) this._shown = true;
        else if (this._shown) this.clearQuotes();
    }

    // --------------------------------------------------------- the menu page

    _bestText(c) {
        const b = this.prefs.best[c.id];
        return b ? `Best ${clock(b.t)}` : "No time yet";
    }

    _page(menu) {
        const s = el("section", "rv-page");
        el("h2", "", s, "Courses near you");
        this.listEl = el("div", "rv-courses", s);
        s.append(menu._select("Rivals", null, Object.entries(LEVELS).map(([k, l]) => [k, l.name]), (v) => {
            this.prefs.level = v;
            this.save();
        }, () => this.prefs.level));
        el("h2", "", s, "Who you are racing");
        this.castEl = el("ul", "rv-roster", s);
        this._menu = menu;
        this._sync();
        return s;
    }

    _sync() {
        const { game } = this, p = game.character.position;
        this.listEl.replaceChildren();
        const list = nearestCourses(this.world, p.x, p.z, 3).map((o) => o.course);
        if (this.last && !list.includes(this.last)) list.unshift(this.last);
        for (const c of list) {
            const b = el("button", "pm-mode", this.listEl);
            b.type = "button";
            el("span", "pm-mode-name", b, c.name);
            el("span", "pm-mode-blurb", b, `${(c.length / 1000).toFixed(1)} km, ${c.gates.length - 1} checkpoints. ${this._bestText(c)}.`);
            b.onclick = () => this._menu.confirmRun("Race " + c.name, () => {
                game.runs.pick(this.mode.id);
                this.pick = c;
                this._menu.close();
                this._menu._wantRun = true;
            });
        }
        this.castEl.replaceChildren();
        for (const c of CAST) {
            const m = this.memory.of[c.id], li = el("li", "", this.castEl);
            const n = el("div", "", li);
            el("b", "", n, c.name).style.color = c.color;
            n.append(" ");
            el("span", "", n, c.does);
            el("div", "rv-rec", li, m.races ? `You ${m.lost}, ${c.name} ${m.won}` : "");
            if (m.grudge) el("div", "rv-why", li, m.why === "knock" ? "Holds a grudge: you knocked them down." : "Holds a grudge: you beat them by a hair.");
        }
    }
}

const NO_RIG = { chaseYaw: 0, addTrauma() {}, fovKick() {} };
