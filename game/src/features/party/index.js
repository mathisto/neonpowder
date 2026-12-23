/**
 * Two party modes, Tag and Hot potato (docs/features/party.md).
 *
 * Alone, three to five AI riders play (bots.js). In a room, whoever starts one
 * hosts it for everyone there: the others see a notice, ride in when it starts,
 * and follow the host's messages (wire.js). Nobody rides for the computer in a
 * room. The rules themselves are in rules.js.
 *
 * Who decides what, in a room: the host owns the game. The rider who is it
 * decides, in their own game, that they reached someone, and the rider the ball
 * is flying at decides whether it hit them, so nobody is caught by lag; the
 * host checks both claims before they count.
 */

import { input, rumble } from "../../core/input.js";
import { bindingLabel } from "../../core/bindings.js";
import { B_HAND_R } from "../../character/figure.js";
import { MODES, registerMode } from "../../game/runs.js";
import { addOption } from "../../ui/options.js";
import { PartyGame, PHASE, BALL, POTATO, TAG, HOWS, aimAt, ballHits, ballRadius } from "./rules.js";
import { MAX_RIDERS } from "../../npc/crowd.js";
import { packState, readState, readClaim, applyState, judge, successors } from "./wire.js";
import { Bot, CAST } from "./bots.js";
import { Marks, LIME, CYAN } from "./marks.js";
import { PartyHud } from "./hud.js";
import { PartySound } from "./sound.js";

const NAMES = { tag: "Tag", potato: "Hot potato" };
/** Seconds from the start of a mode to the first rider being it: alone, and in a room, where people have to notice. */
const LEAD = 3, LEAD_ROOM = 6;
/** Host's messages a second, and how often a claim is repeated and for how long, s. */
const HOST_HZ = 6, RETRY = 0.15, GIVE_UP = 1.2;
/** A rider not heard from this long is out; a host not heard from this long is replaced, s. */
const LOST_RIDER = 7, LOST_HOST = 4;
/** Room riders further than this from the pack are brought back to it, m, after this long, s. */
const FAR_PACK = 105, FAR_FOR = 2.5;
/** Pressing the snowball button this soon before the ball arrives is a clean catch, s; a miss-timed press waits. */
const CATCH = 0.36, CATCH_AGAIN = 0.75;
/** Whoever is it, or holds the ball, has this much more top speed, m/s. */
const FASTER = 2.5;
/** Pose of an arm drawn back to throw (figure.js attack kind 3). */
const DRAWN = 0.2;

const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const secs = (t) => (t < 60 ? `${t.toFixed(1)} s` : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`);
const rand = (a, b) => a + Math.random() * (b - a);
const hyp = Math.hypot;

export class Party {
    constructor(game) {
        this.g = game;
        this.opts = { seconds: 120, bots: 4 };
        /** The game being played, or null. @type {PartyGame|null} */
        this.play = null;
        /** "solo", "host" or "copy". */
        this.role = "solo";
        this.link = { host: "", term: 0, n: 0 };
        this.me = "";
        this.time = 0;
        /** Real seconds, which run while a menu stops the world. */
        this.wall = 0;
        this.seen = 0;
        this.bots = [];
        this.bodies = new Map();
        this.beat = 0;
        this.beatV = 0;
        this.marks = new Marks(game);
        this.hud = new PartyHud(game);
        this.sound = new PartySound(game.sfx);
        this.world = {
            ground: (x, z) => game.terrain.heightAt(x, z),
            body: (id) => this.bodies.get(id) || null,
        };
        this._names = [];
        this._rows = [];
        this._pend = null;
        this._hold = -1;
        this.topSpeed = game.character.ext.cap;
        this.faster = FASTER;
        this._reset();
        const { net, combat } = game;
        net.onExtra = (m) => this._receive(m);
        combat.onHit = (att, vic, how) => this._hit(att, vic, how);
        // A background tab gets no frames: keep a room's game going without them.
        setInterval(() => this._stalled(), 250);
    }

    _reset() {
        this.leaving = false;
        this.far = 0;
        this.throwT = 0;
        this.swing = 0;
        this.press = -9;
        this.aimAt = "";
        this.count = 9;
        this.done = 0;
        this.placing = false;
        this._pend = null;
        this._hold = -1;
        this._result = null;
        this._outIn = 0;
        this._echo = {};
        this._met = -1;
        this._gathered = "";
        this.stats = { itFor: 0, tags: 0 };
        this.ballAt = { x: 0, y: 0, z: 0 };
    }

    get inRoom() {
        return this.g.net.state === "in" && this.g.net.peers.size > 0;
    }

    /** How long the run is: the host's choice when it is someone else's. */
    get length() {
        return this._entering ? this._entering.seconds : this.play?.seconds || this.opts.seconds;
    }

    get owner() {
        return this.role !== "copy";
    }

    /** Extra push for whoever is it, m/s^2. */
    push(g) {
        return g.kind === "tag" ? TAG.push : POTATO.push;
    }

    // ------------------------------------------------------- start and stop

    /** The mode was started, from the menu, the run button or a host's message. */
    start(kind) {
        const old = this.play;
        if (this._entering) return;
        // The run button in someone else's game only puts the rider back in it.
        if (old && this.role === "copy" && this.leaving && old.phase !== PHASE.over) {
            this.leaving = false;
            this.g.runs.mode = MODES.get(old.kind);
            this.g.hud.logLine("Only the host can restart this game", "", "muted");
            return;
        }
        if (old) this._close(old.phase !== PHASE.over);
        if (!this.inRoom) this.g.placeRider(0, 0);
        this._open(kind);
    }

    _open(kind) {
        const { net } = this.g, room = this.inRoom;
        this._reset();
        this.role = room ? "host" : "solo";
        this.me = net.id;
        this.play = new PartyGame({
            kind, id: Math.random().toString(36).slice(2, 10).padEnd(6, "0"), seconds: this.opts.seconds, lead: room ? LEAD_ROOM : LEAD,
        });
        this.seen = 0;
        this.play.add(net.id, net.prefs.name);
        if (room) {
            this.link = { host: net.id, term: 1, n: 0 };
            this._tell();
        }
        this._hill(true);
        if (!room) this._bots();
        this.hud.show(true);
    }

    /** The AI riders, one name each. */
    _bots() {
        const cast = CAST.slice(0, this.opts.bots);
        this.bots = cast.map((c, i) => new Bot(this, "bot" + i + "00", c));
        // The crowd draws so many riders and no more: the furthest make room.
        const { npcs, character } = this.g, p = character.position;
        const far = (r) => (r.ch.position.x - p.x) ** 2 + (r.ch.position.z - p.z) ** 2;
        const spare = [...npcs.riders].sort((x, y) => far(y) - far(x));
        while (spare.length && npcs.crowd.puppets.filter((q) => !q.active && q.slot < MAX_RIDERS).length < cast.length) npcs._remove(spare.shift());
        for (const b of this.bots) {
            this.play.add(b.id, b.name, true);
            b.place(true);
        }
    }

    /** Clear the hill of everyone who is not playing, or give it back. */
    _hill(ours) {
        const { npcs, hound, menu } = this.g;
        if (ours && !this.saved) {
            this.saved = { count: npcs.count, hound: hound.mode, menu: menu?.opts.hound };
            npcs.count = 0;
            hound.setMode("off");
        } else if (!ours && this.saved) {
            const s = this.saved;
            this.saved = null;
            npcs.count = Math.min(s.count, MAX_RIDERS);
            // Back in from outside the picture, not in front of the rider.
            npcs._started = true;
            while (npcs.riders.length > npcs.count) npcs._remove(npcs.riders[npcs.riders.length - 1]);
            // As it was, unless the menu's switch was turned while we had it off.
            hound.setMode(menu && menu.opts.hound !== s.menu ? menu.opts.hound : s.hound);
        }
    }

    /** Riders who are not in the game go as soon as nobody is looking. */
    _clearHill() {
        const { npcs, hound, rig } = this.g;
        // Someone changed "Other riders" or the Drifthound in the menu: that is for afterwards.
        if (npcs.count !== 0) { this.saved.count = npcs.count; npcs.count = 0; }
        if (hound.enabled) hound.setMode("off");
        if (npcs.riders.length <= this.bots.length) return;
        const cam = rig.camera.position, v = rig.camera.getViewMatrix().m;
        for (let i = npcs.riders.length - 1; i >= 0; i--) {
            const r = npcs.riders[i];
            if (this.bots.some((b) => b.r === r)) continue;
            const q = r.ch.position, dx = q.x - cam.x, dz = q.z - cam.z, d = hyp(dx, dz);
            const ahead = (dx * v[2] + dz * v[10]) / (d || 1);
            if (d > 70 || ahead < 0.4 || this.play.phase !== PHASE.count) npcs._remove(r);
        }
    }

    /** Put everything back. `tell`: others may still be playing, so say we are out. */
    _close(tell = false) {
        const g = this.play;
        if (!g) return;
        if (tell && this.role === "copy") this._claim({ k: "out" }, 3);
        else if (tell && this.role === "host") this._resign();
        this.play = null;
        for (const b of this.bots) b.release();
        this.bots = [];
        this._hill(false);
        this.marks.hide();
        this.hud.show(false);
        if (!this._invite) this.hud.notice("", "");
        this.sound.quiet();
        this.bodies.clear();
        this.g.character.atk01 = 0;
        this._reset();
        this.role = "solo";
    }

    /** The host is leaving on purpose: name who carries on. */
    _resign() {
        const g = this.play, { net } = this.g;
        g.leave(net.id);
        const next = successors(g, net.id, (id) => net.peers.has(id))[0];
        for (let i = 0; i < 3; i++) net.sendExtra(packState(g, net.id, this.link.term, ++this.link.n, next || ""));
    }

    /** The run stopped. With `ev` it is over and the results are up; without, it was left or restarted. */
    end(ev) {
        if (!this.play) return;
        if (!ev) { this.leaving = true; return; }
        if (this.role === "host") {
            // Say so for a while longer, then let go.
            this.done = 3;
            this._quiet();
        } else this._close(this.role === "copy" && this.play.phase !== PHASE.over);
    }

    /** Over, but the host still has messages to send: nothing left on screen or on the hill. */
    _quiet() {
        this._hill(false);
        this.marks.hide();
        this.hud.show(false);
        this.sound.quiet();
        this.g.character.atk01 = 0;
    }

    // --------------------------------------------------------------- frame

    /** Every frame in real time, paused or not. */
    idle(dt) {
        this.wall += dt;
        this._frameAt = performance.now();
        this._room(dt);
        return false;
    }

    /** No frame for a while (a tab in the background): a room's game goes on. */
    _stalled() {
        const t = performance.now(), gone = t - (this._frameAt || t);
        if (gone < 600 || (!this.play && !this._invite)) return;
        this._frameAt = t;
        this.wall += gone / 1000;
        this._room(Math.min(1.2, gone / 1000), true);
    }

    _room(dt, hidden = false) {
        const g = this.play, { net, menu, results } = this.g;
        if (this._invite) this._waiting(dt);
        if (!g) return;
        if (this.leaving) { this._close(true); return; }
        if (this.role === "solo") return;
        if (net.state !== "in") {
            // We left the room: the game cannot go on for us.
            if (this.done > 0 || g.phase === PHASE.over) this._close();
            else { g.short = true; this.g.runs.finish("Left the room", { bank: true }); this._close(); }
            return;
        }
        if (this.done > 0) {
            this.done -= dt;
            this._send(dt);
            if (this.done <= 0) this._close();
            return;
        }
        this._bodies();
        const away = hidden || menu.isOpen || results.isOpen || !!this.g.features?.by.clips?.playing;
        const mine = g.rider(this.me);
        if (this.owner) {
            if (mine) { mine.quiet = 0; mine.away = away; }
            for (const r of g.riders) if (r.id !== this.me && !r.gone && (r.quiet > LOST_RIDER || !net.peers.has(r.id))) g.leave(r.id);
            const e = g.epoch, p = g.phase;
            g.step(dt, this.world);
            // Nobody else has this version of the game: ride with the AI after all.
            if (p === PHASE.count && g.phase !== p && g.riders.length < 2) {
                const kind = g.kind;
                this._close();
                this._open(kind);
                return;
            }
            if (g.epoch !== e || g.phase !== p) this._tell();
            this._send(dt);
        } else {
            g.tick(dt, this.world);
            this._beat(dt, away);
            this._retry(dt);
            this._hostGone(dt);
        }
        // Over while a menu holds the world still: the result waits underneath.
        if (g.phase === PHASE.over && this.g.runs.state !== "free" && !results.isOpen && menu.isOpen) this._finish();
    }

    /** With the world moving: riders, touches, the ball. After everyone has moved. */
    step(dt) {
        const g = this.play;
        if (!g || this.done > 0 || !(dt > 0)) return;
        this.time += dt;
        this._clearHill();
        this._bodies();
        if (this.role === "solo") g.step(dt, this.world);
        if (g.phase === PHASE.play) {
            for (const b of this.bots) b.band();
            this._touch();
            this._meet();
            this._catches(dt);
            this._hands(dt);
            if (this.role !== "solo") this._pack(dt);
        }
        for (const b of this.bots) b.update(dt, this.world);
        this._events();
        if (this.play && g.phase === PHASE.over && this.g.runs.state !== "free") this._finish();
    }

    /** Controls and the extra push, before the rider moves. */
    pre(dt) {
        const g = this.play, ch = this.g.character;
        const on = !!g && g.phase === PHASE.play && this.done <= 0, mine = on && !!g.held && g.held.id === this.me;
        // Top speed goes up a little with it. Another feature may be holding it
        // higher, or put our value back after we are done, so look every frame.
        const cap = this.topSpeed + FASTER;
        if (mine && ch.ext.cap < cap) ch.ext.cap = cap;
        else if (!mine && ch.ext.cap === cap) ch.ext.cap = this.topSpeed;
        if (!on || !(dt > 0)) return;
        if (g.kind === "potato" && input.throwPressed) {
            // The snowball button is the big ball's here.
            input.throwPressed = false;
            if (mine) this._throw();
            else if (this.time - this.press > CATCH_AGAIN) this.press = this.time;
        }
        if (mine && ch.grounded && !ch.rail && !ch.captor && ch.bail <= 0) {
            const h = Math.min(dt, 1 / 30), a = this.push(g) * h;
            ch.velocity.x += Math.sin(ch.facing) * a;
            ch.velocity.z += Math.cos(ch.facing) * a;
        }
    }

    /** Where everyone is, in one shape, whoever moves them. */
    _bodies() {
        const g = this.play, { net, character, npcs } = this.g;
        for (const r of g.riders) {
            let b = this.bodies.get(r.id);
            if (!b) this.bodies.set(r.id, (b = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grounded: true, down: false, facing: 0, ch: null, here: false }));
            const ch = r.id === this.me ? character : r.bot ? this.bots.find((q) => q.id === r.id)?.r?.ch : null;
            if (ch) {
                b.x = ch.position.x; b.y = ch.position.y; b.z = ch.position.z;
                b.vx = ch.velocity.x; b.vz = ch.velocity.z; b.vy = ch.grounded ? 0 : ch.vy;
                b.grounded = ch.grounded; b.down = ch.bail > 0; b.facing = ch.facing; b.ch = ch;
                b.here = true;
            } else {
                const p = net.peers.get(r.id);
                b.here = !!p && p.buf.received > 0;
                if (!p) continue;
                const s = p.state;
                b.x = s.x; b.y = s.y; b.z = s.z; b.vx = s.vx; b.vz = s.vz; b.vy = s.grounded ? 0 : s.vy;
                b.grounded = s.grounded; b.down = s.bail > 0; b.facing = s.facing;
                b.ch = this.g.combat._remotes.get(r.id)?.ch || null;
                r.name = p.name;
            }
        }
        const mine = g.rider(this.me);
        if (mine) mine.name = "You";
    }

    /** Is this rider one that this game moves? */
    _local(id) {
        return id === this.me || (this.owner && !!g_bot(this.bots, id));
    }

    // ------------------------------------------------------------ passing on

    _pass(from, to, how) {
        const g = this.play;
        if (!g.canPass(from, to)) return;
        if (this.owner) {
            g.pass(from, to, how);
            if (this.role === "host") this._tell();
        } else if (from === this.me && !this._pend) this._ask({ k: "tag", e: g.epoch, to, how });
    }

    /** Whoever is it reaches out to anyone beside them. */
    _touch() {
        const g = this.play, h = g.held;
        if (g.kind !== "tag" || !h || !this._local(h.id)) return;
        const a = this.bodies.get(h.id);
        if (!a || a.down) return;
        let best = null, bd = TAG.reach * TAG.reach;
        for (const r of g.riders) {
            const b = this.bodies.get(r.id);
            if (r === h || !b || !b.here || b.down || Math.abs(a.y - b.y) > 1.9 || !g.canPass(h.id, r.id)) continue;
            const d = (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
            if (d < bd) { bd = d; best = r; }
        }
        if (best) this._pass(h.id, best.id, "touch");
    }

    /** From the fights: a swing, a shove or a snowball landed on someone. */
    _hit(att, vic, how) {
        const g = this.play;
        if (!g || g.phase !== PHASE.play) return;
        const id = (f) => (f.player ? this.me : f.remote || this.bots.find((b) => b.r === f.npc)?.id || "");
        const from = id(att), to = id(vic);
        if (!from || !to || !g.held || g.held.id !== from) return;
        if (g.kind === "tag") this._pass(from, to, how === "Snowball" ? "snowball" : how === "Shove" ? "shove" : "hit");
        else if (how === "Shove") this._pass(from, to, "shove");
    }

    /** Throw the ball: at whoever the rider faces, else at someone right beside them, else straight on. */
    _throw() {
        const g = this.play, a = this.bodies.get(this.me);
        if (!a || a.down || !g.canThrow(this.me)) return;
        const t = this.aimAt && this.bodies.get(this.aimAt);
        const o = { x: a.x, y: a.y + 1.7, z: a.z };
        const fast = g.ball.clean ? 1.25 : 1;
        let v;
        if (t) v = aimAt(o, a, t, this.world.ground, POTATO.speed * fast);
        else {
            const m = this.g.rig.camera.getViewMatrix().m, l = hyp(m[2], m[10]) || 1;
            v = [a.vx + (m[2] / l) * POTATO.speed, 4, a.vz + (m[10] / l) * POTATO.speed];
        }
        this._loose(this.me, [o.x, o.y, o.z], v.map((n) => Math.max(-78, Math.min(78, n))), t ? this.aimAt : "");
        this.swing = 0.34;
        rumble(0.3, 0.6, 90);
    }

    botThrow(bot, world) {
        const g = this.play, t = g.canThrow(bot.id) ? bot.aim(world) : null;
        if (!t) return;
        bot.swing = 0.34;
        this._loose(bot.id, [t.o.x, t.o.y, t.o.z], t.v, t.to);
    }

    _loose(from, p, v, to) {
        const g = this.play, e = g.epoch;
        if (this.owner) {
            if (g.throwBall(from, p, v, to) && this.role === "host") this._tell();
            return;
        }
        // Our own throw leaves at once; the host's word follows.
        if (this._pend || !this._ahead("throw", () => g.throwBall(from, p, v, to))) return;
        this._ask({ k: "throw", e, p: p.map(r2), v: v.map(r2), to }, g.epoch);
    }

    /**
     * A friend threw it at us. They aimed at where they saw us, which is where we
     * were a moment ago, and the news took a moment more; at speed that is several
     * meters. So the throw is aimed again here, once, at where we really are when
     * it appears. Getting out of its way from then on is up to us.
     */
    _meet() {
        const g = this.play, b = g.ball;
        if (this.role === "solo" || g.kind !== "potato" || b.state !== BALL.fly || b.down > 0 || this._met === g.epoch) return;
        this._met = g.epoch;
        const me = g.rider(this.me), from = g.held, a = from && this.bodies.get(from.id), q = this.bodies.get(this.me);
        if (!me || b.to !== me.i || from === me || !a || !q || hyp(b.x - q.x, b.z - q.z) > 60) return;
        [b.vx, b.vy, b.vz] = aimAt(b, a, q, this.world.ground);
        if (this.role === "host") this._tell();
    }

    /** The ball against the riders this game speaks for. */
    _catches(dt) {
        const g = this.play, b = g.ball;
        if (g.kind !== "potato" || b.state !== BALL.fly || b.down > 0 || b.t < 0.06) return;
        const r = ballRadius(b.passes);
        for (const q of g.riders) {
            const body = this.bodies.get(q.id);
            if (q.i === g.holder || !body || body.down || !g.alive(q) || q.away || !this._local(q.id) || !ballHits(b, r, body)) continue;
            const clean = q.id === this.me ? this.time - this.press < CATCH : Math.random() < 0.12;
            const e = g.epoch;
            if (this.owner) {
                const from = g.held;
                g.catchBall(q.id, clean);
                const bot = g_bot(this.bots, q.id);
                if (bot) {
                    bot.grudge = from ? from.id : "";
                    bot.wait = clean ? 0.15 : rand(0.5, 1.5) * (1.1 - 0.6 * b.heat);
                }
                if (this.role === "host") this._tell();
            } else if (!this._pend && this._ahead("hit", () => g.catchBall(q.id, clean))) {
                this._ask({ k: "catch", e, c: clean ? 1 : 0 }, g.epoch);
            }
            return;
        }
    }

    /** Arms: whoever has the ball holds it drawn back; a throw follows through. */
    _hands(dt) {
        const g = this.play;
        this.swing = Math.max(0, this.swing - dt);
        for (const b of this.bots) b.swing = Math.max(0, (b.swing || 0) - dt);
        if (g.kind !== "potato") { this.aimAt = ""; return; }
        const held = g.ball.state === BALL.held ? g.held : null;
        const pose = (ch, holds, swing) => {
            if (!ch || (!holds && swing <= 0) || ch.bail > 0) return;
            const f = this._camDir();
            ch.atk01 = holds ? 1 : Math.min(1, swing / 0.12);
            ch.atkPhase = holds ? DRAWN : 1 - 0.8 * (swing / 0.34);
            ch.atkKind = 3;
            ch.atkDirX = ch === this.g.character ? f.x : Math.sin(ch.facing);
            ch.atkDirZ = ch === this.g.character ? f.z : Math.cos(ch.facing);
        };
        pose(this.g.character, held && held.id === this.me, this.swing);
        for (const b of this.bots) pose(b.r?.ch, held && held.id === b.id, b.swing || 0);
        this.aimAt = held && held.id === this.me ? this._choose() : "";
    }

    _camDir() {
        const m = this.g.rig.camera.getViewMatrix().m, l = hyp(m[2], m[10]) || 1;
        const o = this._cd ||= { x: 0, z: 0 };
        o.x = m[2] / l;
        o.z = m[10] / l;
        return o;
    }

    /** Who a throw would go to: nearest the middle of the view, within range. */
    _choose() {
        const g = this.play, a = this.bodies.get(this.me), f = this._camDir();
        let best = "", bs = -1e9;
        for (const r of g.riders) {
            const b = this.bodies.get(r.id);
            if (r.id === this.me || !b || !b.here || !g.alive(r) || r.away) continue;
            const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz);
            if (d > POTATO.range || d < 0.5) continue;
            const cos = (dx * f.x + dz * f.z) / d;
            if (cos < 0.64 && d > 13) continue;
            const s = cos * 22 - d * 0.35 - (b.down ? 8 : 0) + (r.id === this.aimAt ? 1.5 : 0);
            if (s > bs) { bs = s; best = r.id; }
        }
        return best;
    }

    /** A room rider who has lost the others rides back in beside them. */
    _pack(dt) {
        const g = this.play, mine = g.rider(this.me), a = this.bodies.get(this.me), ch = this.g.character;
        if (!mine || !g.alive(mine) || this.placing) return;
        // The middle of the pack; of two riders, the lower one.
        const zs = g.riders.filter((r) => g.alive(r) && !r.away && this.bodies.get(r.id)?.here).map((r) => this.bodies.get(r.id)).sort((p, q) => p.z - q.z);
        if (zs.length < 2) return;
        const mid = zs[Math.floor(zs.length / 2)], d = hyp(mid.x - a.x, mid.z - a.z);
        // At the start everyone gathers, wherever they were on the hill.
        const early = this._gathered !== g.id;
        if (early && d < 45) this._gathered = g.id;
        this.far = d > (early ? 45 : FAR_PACK) ? this.far + dt : 0;
        if (this.far > (early ? 0.3 : FAR_FOR) && !ch.captor) {
            this.far = 0;
            this._gathered = g.id;
            this.placing = true;
            const s = Math.max(10, hyp(mid.vx, mid.vz)), fx = hyp(mid.vx, mid.vz) > 2 ? mid.vx / hyp(mid.vx, mid.vz) : 0, fz = Math.sqrt(1 - fx * fx);
            let x = 0, z = 0;
            for (let i = 0; i < 12; i++) {
                const back = rand(9, 20), lat = rand(5, 11) * (i % 2 ? 1 : -1);
                x = mid.x - fx * back + fz * lat;
                z = mid.z - fz * back - fx * lat;
                if (!this.g.terrain.heightfield.covers(x, z, 40) || this.g.npcs._clear(x, z)) break;
            }
            this.g.placeRider(x, z, { facing: Math.atan2(fx, fz), speed: s }).then(() => { this.placing = false; });
            this.g.hud.logLine("Back with the others", "", "muted");
        }
    }

    // -------------------------------------------------------------- results

    _finish() {
        const g = this.play;
        const me = g.rider(this.me), won = g.winner >= 0 && g.riders[g.winner].id === this.me;
        if (won && g.kind === "potato" && !g.short) this.g.tricks.award("Last one standing", POTATO.points.win);
        this._result = this._sum();
        this.g.runs.finish(g.short ? "Everyone else left" : won ? `Won at ${NAMES[g.kind]}` : `${NAMES[g.kind]}, ${ordinal(g.placeOf(this.me))}`, { bank: true });
        if (me) this.sound.play(won ? "go" : "it");
    }

    /** What the results screen says, taken before the game is put away. */
    _sum() {
        const g = this.play, s = g.standings();
        const place = g.placeOf(this.me), me = g.rider(this.me);
        return {
            kind: g.kind, room: this.role !== "solo", place, of: s.length, short: g.short, time: me?.time || 0, points: me?.points || 0, tags: me?.tags || 0,
            rows: s.map((r, i) => [`${ordinal(i + 1)}: ${r.name}`, r.gone ? "Left" : g.kind === "tag" ? `${secs(r.time)} as it` : livesText(r.lives)]),
        };
    }

    result() {
        return this._result || (this.play ? this._sum() : { kind: "tag", place: 0, of: 0, time: 0, points: 0, tags: 0, rows: [], short: false });
    }

    // --------------------------------------------------- what everyone sees

    _events() {
        const g = this.play;
        for (const e of g.events) {
            if (e.n <= this.seen) continue;
            this.seen = e.n;
            // Our own throw or catch, already shown, now confirmed by the host.
            if (!this.owner && this._echo[e.kind] > this.wall && g.riders[e.a]?.id === this.me) { this._echo[e.kind] = 0; continue; }
            this._show(e);
            if (!this.play) return;
        }
    }

    _near(b, range = 60) {
        const c = this.g.rig.camera.position;
        return b ? Math.max(0, 1 - hyp(b.x - c.x, b.z - c.z) / range) : 0;
    }

    _show(e) {
        const g = this.play, { hud, rig, spray, tricks } = this.g;
        const A = g.riders[e.a], B = g.riders[e.b], a = A && this.bodies.get(A.id);
        const me = A && A.id === this.me, by = B && B.id === this.me;
        const name = (r) => (r ? r.name : "");
        if (e.kind === "go") this.sound.play("go");
        else if (e.kind === "it" || e.kind === "hit" || e.kind === "deal") {
            const potato = g.kind === "potato";
            if (a) this.marks.spark(a, potato ? [1, 0.42, 0.06] : LIME, me);
            if (me) {
                const from = B && e.kind !== "deal" ? ` from ${name(B)}` : "";
                const clean = e.kind === "hit" && e.x === 1;
                if (clean) {
                    tricks.award("Clean catch", POTATO.points.clean);
                    this.sound.play("clean");
                } else {
                    this.sound.play("itMe");
                    if (e.kind !== "deal" && a) this._flurry(a, 16);
                }
                this.hud.flash(potato ? "rgba(255, 140, 40, 0.55)" : "rgba(215, 255, 58, 0.5)", 0.9);
                rig.addTrauma(clean ? 0.12 : 0.3);
                rumble(0.7, 0.9, 180);
                hud.logLine(potato ? (from ? `Hot potato${from}` : "You have the hot potato") : B ? `Tagged by ${name(B)}` : "You are it", "", clean ? "rank" : "bail");
            } else if (by) {
                this.stats.tags++;
                this.sound.play("itThem");
                rumble(0.3, 0.6, 90);
                const how = HOWS[e.kind === "it" ? e.x : 0];
                tricks.award(potato ? `Passed it to ${name(A)}` : how === "snowball" ? `Tagged ${name(A)} with a snowball` : `Tagged ${name(A)}`, POTATO.points.hit);
            } else {
                // Between others: the line at the top says who has it now.
                this.sound.play("it", this._near(a, 90) + 0.25);
            }
            if (e.kind === "hit" && a) this.g.sfx.fight?.("splat", this._near(a, 45));
        } else if (e.kind === "throw") {
            this.g.sfx.fight?.("throw", 0.4 + 0.6 * this._near(a, 45));
        } else if (e.kind === "miss") {
            this._flurry(g.ball, 14);
        } else if (e.kind === "burst") this._burst(A, a, e.x);
        else if (e.kind === "gone" && !me && A) hud.logLine(`${name(A)} left the game`, "", "muted");
    }

    /** It went off. */
    _burst(r, b, lives) {
        const g = this.play, { rig, spray, terrain, character, tricks, hud } = this.g;
        const p = this.ballAt, at = b || p, me = r.id === this.me;
        const y = terrain.heightAt(at.x, at.z);
        this.marks.burst(at.x, y, at.z, b);
        const vx = b ? b.vx : 0, vz = b ? b.vz : 0;
        // A column straight up, a wall outward, clods, and powder that hangs. It
        // keeps most of the rider's speed, or the pack would be past it at once.
        // Repeated blasts in the same hole have little loose snow left.
        const fresh = terrain.deform.bowls.add(at.x, at.z);
        for (let i = 0; i < (fresh ? 900 : 120); i++) {
            const a = Math.random() * Math.PI * 2, k = Math.random(), sort = i % 9;
            const col = sort < 3, clod = sort === 8;
            const out = col ? 0.4 + k * 2.4 : clod ? 3 + k * 9 : 3 + k * 10, up = col ? 5 + k * 15 : clod ? 6 + Math.random() * 9 : 1 + Math.random() * 6;
            const keep = col ? 0.75 : 0.6;
            spray.emit(at.x + Math.cos(a) * 0.7 * Math.random(), y + 0.2 + Math.random() * 1.2, at.z + Math.sin(a) * 0.7 * Math.random(),
                Math.cos(a) * out + vx * keep, up, Math.sin(a) * out + vz * keep,
                clod ? 0.04 + Math.random() * 0.08 : 0.16 + Math.random() * 0.36, 1.1 + Math.random() * (col ? 2.2 : 1.5), clod ? 1 : 0,
                clod ? 0.5 : col ? 0.9 : 1.6);
        }
        const near = this._near(at, 70);
        this.sound.play("boom", 0.25 + 0.75 * near);
        rig.addTrauma(me ? 1 : 0.6 * near);
        if (near > 0.4) rig.fovKick?.(0.1 * near);
        rumble(me ? 1 : near, me ? 1 : near, me ? 500 : 220);
        // Off their feet, and anyone close is thrown aside.
        for (const q of g.riders) {
            const o = this.bodies.get(q.id);
            if (!o || !this._local(q.id) || !o.ch) continue;
            const ch = q.id === this.me ? character : o.ch;
            const dx = o.x - at.x, dz = o.z - at.z, d = hyp(dx, dz);
            if (q === r) this._launch(ch, me);
            else if (d < 7 && !ch.rail) {
                const k = (1 - d / 7) * 7;
                ch.velocity.x += (dx / (d || 1)) * k;
                ch.velocity.z += (dz / (d || 1)) * k;
            }
        }
        if (me) {
            this.hud.flash("rgba(255, 77, 109, 0.75)", 1);
            hud.logLine(lives > 0 ? `It went off. ${livesText(lives)} left` : "It went off, and you are out", "", "bail");
        } else {
            const mine = g.rider(this.me);
            if (g.alive(mine)) tricks.award(lives > 0 ? `${r.name} blew up` : `${r.name} is out`, POTATO.points.survive);
            else hud.logLine(lives > 0 ? `${r.name} blew up` : `${r.name} is out`, "", "muted");
        }
        if (me && lives <= 0 && this.role === "solo") this._outIn = 2.4;
    }

    /** Up and over, tumbling; the crash does the rest when they come down. */
    _launch(ch, me) {
        const { rig } = this.g, still = { addTrauma() {}, fovKick() {} };
        const vx = ch.velocity.x, vz = ch.velocity.z, a = Math.random() * Math.PI * 2;
        ch.launchFrom("burst", vx * 0.6 + Math.cos(a) * 3, 11.5, vz * 0.6 + Math.sin(a) * 3);
        ch.crash("Blown up by the hot potato", 0, 0, me ? rig : still);
        ch.bail = Math.max(ch.bail, 2.3);
        ch.bailHit = 1;
    }

    _flurry(p, n) {
        const { spray } = this.g;
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, o = 1 + Math.random() * 2.4;
            spray.emit(p.x, p.y + 1, p.z, Math.cos(a) * o + (p.vx || 0) * 0.7, 0.8 + Math.random() * 2, Math.sin(a) * o + (p.vz || 0) * 0.7,
                0.05 + Math.random() * 0.08, 0.5 + Math.random() * 0.7, 0, 3.2);
        }
    }

    /** Beams, the ball, names, the arrow and the lines of text: last, with the camera in place. */
    draw(dt) {
        const g = this.play;
        if (!g || this.done > 0) return;
        const { hud } = this;
        if (dt > 0) this._bodies();
        this.marks.begin(dt);
        const cam = this.g.rig.camera.position, held = g.held, me = this.me;
        const mine = !!held && held.id === me, h = held && this.bodies.get(held.id);
        if (g.kind === "tag" && h && g.phase === PHASE.play) this.marks.over(h, LIME, mine);
        if (g.kind === "potato") this._drawBall(dt, held, h);
        else this.sound.fuse(0, 0, 0);
        this.marks.end();

        // ---- names, and who the arrow points to
        let n = 0;
        const target = mine ? (g.kind === "potato" ? this.aimAt : this._prey()) : "";
        for (const r of g.riders) {
            const b = this.bodies.get(r.id);
            if (r.id === me || !b || !b.here || !g.alive(r)) continue;
            const it = r === held && g.phase === PHASE.play;
            // Friends carry their own name tag (net/nameTags.js); this one says who is it.
            if (!r.bot && !it && r.id !== target) continue;
            const o = this._names[n] ||= {};
            n++;
            // A friend's own name tag is just below this one, so it only adds what they are.
            o.name = r.bot ? (it && g.kind === "tag" ? `${r.name} is it` : r.name) : !it ? "Target" : g.kind === "tag" ? "It" : "Has it";
            o.x = b.x; o.y = b.y + (r.bot ? 0 : 0.35) + (it && g.kind === "potato" ? 0.75 : 0); o.z = b.z;
            o.d = hyp(b.x - cam.x, b.z - cam.z);
            o.it = it;
            o.aim = r.id === target;
        }
        hud.names(this._names, n);
        const you = this.bodies.get(me);
        const at = g.phase !== PHASE.play ? null : mine ? target && this.bodies.get(target) : h;
        const at2 = at && at.here !== false && you ? at : null;
        hud.point(at2, at2 ? hyp(at2.x - you.x, at2.z - you.z) : 0, mine ? this._name(target) : held ? held.name : "", mine);
        hud.update(dt);
        // Ten times a second is plenty to read, and a change of hands shows at once.
        this._textT = (this._textT || 0) - dt;
        if (this._textT <= 0 || this._textE !== g.epoch || this._textP !== g.phase) {
            this._textT = 0.1;
            this._textE = g.epoch;
            this._textP = g.phase;
            this._text();
        }
    }

    _name(id) {
        return this.play.rider(id)?.name || "";
    }

    /** Whoever the player could tag soonest. */
    _prey() {
        const g = this.play, a = this.bodies.get(this.me);
        let best = "", bd = 1e9;
        for (const r of g.riders) {
            const b = this.bodies.get(r.id);
            if (r.id === this.me || !b || !b.here || !g.alive(r) || r.away) continue;
            const d = hyp(b.x - a.x, b.z - a.z) + (r.immune > 0 ? 60 : 0) + (b.z < a.z - 4 ? 25 : 0);
            if (d < bd) { bd = d; best = r.id; }
        }
        return best;
    }

    _drawBall(dt, held, h) {
        const g = this.play, b = g.ball, p = this.ballAt;
        if (g.phase !== PHASE.play || b.state === BALL.rest) { this.sound.fuse(0, 0, 0); return; }
        const r = ballRadius(b.passes);
        if (b.state === BALL.held) {
            if (!h) return;
            this._hand(held, h, r, p);
        } else { p.x = b.x; p.y = b.y + (b.down > 0 ? r * 0.6 : 0); p.z = b.z; }
        // The beat quickens with the heat: a pulse a second when new, nine at the end,
        // and no more than two with reduced motion.
        this.beat += dt * Math.min(this.hud.calm.matches ? 2 : 9, 1.1 + 8 * b.heat * b.heat);
        const f = this.beat - Math.floor(this.beat), beat = Math.exp(-f * 4.5);
        const near = this._near(p, 55);
        if (Math.floor(this.beat) !== this._tick) {
            this._tick = Math.floor(this.beat);
            this.sound.play("tick", near * (0.5 + 0.5 * b.heat));
            if (held && held.id === this.me && b.state === BALL.held) rumble(0.15 + 0.35 * b.heat, 0.1, 50);
        }
        this.marks.drawBall(p.x, p.y, p.z, r, b.heat, beat, b.state === BALL.held ? 0 : dt * 9);
        this.sound.fuse(near, b.heat, beat);
        // Smoke off it, and sparks of snow when it is about to go.
        this._puff = (this._puff || 0) + dt * (6 + 30 * b.heat);
        for (; this._puff > 1; this._puff--) {
            this.g.spray.emit(p.x + rand(-r, r) * 0.7, p.y + r * 0.7, p.z + rand(-r, r) * 0.7,
                (h ? h.vx : 0) * 0.8 + rand(-0.6, 0.6), rand(0.8, 2) + 2 * b.heat, (h ? h.vz : 0) * 0.8 + rand(-0.6, 0.6),
                rand(0.03, 0.07), rand(0.35, 0.8), 0, 2.2);
        }
    }

    /** In the throwing hand, or over the shoulder when there is no hand to be had. */
    _hand(r, b, rad, out) {
        const { figure, net } = this.g;
        const w = r.id === this.me ? figure.figure.world
            : r.bot ? this.bots.find((q) => q.id === r.id)?.r?.puppet.figure.world
            : net.peers.get(r.id)?.puppet?.puppet?.figure?.world;
        const o = B_HAND_R * 16;
        if (w && Math.abs(w[o + 12] - b.x) + Math.abs(w[o + 14] - b.z) < 4) {
            out.x = w[o + 12];
            out.y = w[o + 13] + rad * 0.85;
            out.z = w[o + 14];
        } else { out.x = b.x; out.y = b.y + 1.75 + rad; out.z = b.z; }
    }

    _text() {
        const g = this.play, { hud } = this;
        const held = g.held, mine = held && held.id === this.me, me = g.rider(this.me);
        const tag = g.kind === "tag";
        if (g.phase === PHASE.count) {
            const s = Math.ceil(g.clock);
            if (s < this.count && s > 0 && s <= 3) this.sound.play("count");
            this.count = s;
            hud.line(`${NAMES[g.kind]} starts in ${Math.max(1, s)}`, tag ? "Stay away from whoever is it" : "Do not be holding it when it goes off", false);
        } else if (g.phase === PHASE.play) {
            const b = g.ball, a = this.bodies.get(this.me), h = held && this.bodies.get(held.id);
            const d = a && h ? Math.round(hyp(a.x - h.x, a.z - h.z)) : 0;
            const place = `${ordinal(g.placeOf(this.me))} of ${g.riders.length}`;
            const lives = me ? livesText(me.lives) : "";
            if (!g.alive(me)) hud.line(held ? `${held.name} has it` : "Next one soon", `You are out. ${g.active} still in`, false);
            else if (tag) {
                hud.line(mine ? "You are it" : `${held ? held.name : "Nobody"} is it`,
                    mine ? `${this.g.combat.mode === "off" ? "Touch someone" : "Touch, shove or snowball someone"} · ${secs(me.time)}`
                        : me.immune > 0 ? `Safe for ${Math.ceil(me.immune)} s · ${place}` : `${d} m away · ${place}, ${secs(me.time)} as it`, mine);
            } else if (b.state === BALL.rest) hud.line("Next one soon", `${lives} · ${place}`, false);
            else if (b.state === BALL.fly && !mine && g.riders[b.to] === me) hud.line("Incoming", `Dodge it, jump it, or catch it with ${bindingLabel("throw", { scheme: input.scheme })}`, false, "hot");
            else if (mine) {
                hud.line(b.state === BALL.held ? "You have it" : b.state === BALL.fly ? "It is in the air" : "Missed: it comes back",
                    b.state === BALL.held ? `Throw it with ${bindingLabel("throw", { scheme: input.scheme })}${this.aimAt ? ` at ${this._name(this.aimAt)}` : ""} · ${lives}` : lives,
                    b.state === BALL.held, b.heat > 0.6 ? "hot" : "");
            } else hud.line(`${held ? held.name : "Nobody"} has it`, `${d} m away · ${lives} · ${place}`, false);
        }
        const rows = this._rows;
        rows.length = 0;
        const s = g.standings();
        for (const r of s) {
            rows.push({
                name: r.name, value: r.gone ? "Left" : tag ? secs(r.time) : r.lives > 0 ? livesText(r.lives) : "Out",
                cls: (r === held && g.phase === PHASE.play ? "it" : r.id === this.me ? "me" : "") + (g.alive(r) ? "" : " out"),
            });
        }
        hud.standings(rows);
    }

    /** After the trick system. */
    score(dt) {
        if (this._outIn > 0 && dt > 0) {
            // Out, alone: a moment to see it, then the result.
            this._outIn -= dt;
            if (this._outIn <= 0 && this.play && this.play.phase === PHASE.play) {
                this._result = this._sum();
                this.g.runs.finish(`Out, ${ordinal(this._result.place)} of ${this._result.of}`, { bank: true });
            }
        }
        const g = this.play;
        if (g && g.phase === PHASE.play && g.held?.id === this.me) this.stats.itFor += dt;
    }

    // --------------------------------------------------------------- rooms

    /** The host's word to everyone, now. */
    _tell() {
        if (this.role !== "host" || !this.play) return;
        this._next = 1 / HOST_HZ;
        this.g.net.sendExtra(packState(this.play, this.g.net.id, this.link.term, ++this.link.n));
    }

    _send(dt) {
        this._next = (this._next || 0) - dt;
        if (this._next <= 0) this._tell();
    }

    _claim(m, times = 1) {
        const { net } = this.g;
        for (let i = 0; i < times; i++) net.sendExtra({ t: "pc", g: this.play.id, ...m });
    }

    /** A claim repeated until the host's epoch moves past ours. `hold`: the epoch we expect to see. */
    _ask(m, hold = -1) {
        this._pend = { m, at: m.e, left: GIVE_UP, next: RETRY };
        this._hold = hold;
        this._claim(m);
    }

    _retry(dt) {
        const p = this._pend, g = this.play;
        if (!p) return;
        p.left -= dt;
        p.next -= dt;
        if (this._epochSeen > p.at || p.left <= 0 || g.phase !== PHASE.play) {
            this._pend = null;
            this._hold = -1;
        } else if (p.next <= 0) {
            p.next = RETRY;
            this._claim(p.m);
        }
    }

    /** Do something of our own before the host has agreed, and show it once. */
    _ahead(kind, act) {
        const g = this.play, n = g.eventN;
        if (!act()) return false;
        const e = g.events.pop();
        g.eventN = n;
        this._echo[kind] = this.wall + 2;
        this._show(e);
        return true;
    }

    /** Once a second: still here, and whether a menu is up. */
    _beat(dt, away) {
        this._hi = (this._hi || 0) - dt;
        if (this._hi > 0 && away === this._away) return;
        this._hi = 1;
        this._away = away;
        this._claim({ k: "hi", aw: away ? 1 : 0 });
    }

    /** No word from the host: the next rider in line takes over. */
    _hostGone(dt) {
        const g = this.play, { net } = this.g;
        this.silent = (this.silent || 0) + dt;
        if (g.phase === PHASE.over) return;
        const gone = !net.peers.has(this.link.host);
        const line = successors(g, this.link.host, (id) => id === this.me || net.peers.has(id));
        const rank = Math.max(0, line.indexOf(this.me));
        if (this.silent > (gone ? 0.6 : LOST_HOST) + rank * 2.5) this._takeOver();
    }

    _takeOver() {
        const g = this.play, old = this.link.host, { net } = this.g;
        this.role = "host";
        this.link = { host: net.id, term: this.link.term + 1, n: 0 };
        this._pend = null;
        this._hold = -1;
        g.leave(old);
        g.takeOver();
        this._tell();
        this.g.hud.logLine("The host left. You are the host now", "", "muted");
    }

    _receive(m) {
        if (m.t === "pc") {
            const c = readClaim(m), g = this.play;
            if (!c || !g || this.role !== "host" || c.game !== g.id) return;
            if (c.k === "hi" && g.phase === PHASE.count && !g.rider(c.from)) {
                const p = this.g.net.peers.get(c.from);
                if (p && g.add(c.from, p.name)) this._tell();
            }
            this._bodies();
            if (judge(g, c, this.world.body)) this._tell();
        } else if (m.t === "pt") {
            const st = readState(m);
            if (st) this._follow(st);
        }
    }

    /** A host's state: news of the game we are in, or of one that is starting. */
    _follow(st) {
        const g = this.play;
        if (g && st.game === g.id) {
            if (this.role === "host" && !(st.term > this.link.term || (st.term === this.link.term && st.from < this.me))) return;
            if (!applyState(g, this.link, st, this._hold)) return;
            this.silent = 0;
            this._epochSeen = st.epoch;
            if (this.role === "host") {
                // Someone took over while we were out of touch: follow them.
                this.role = "copy";
                this.done = 0;
            }
            if (st.to === this.me && st.from === this.link.host) this._takeOver();
            return;
        }
        if (st.phase === PHASE.over) return;
        if (g && this.role !== "solo" && g.phase !== PHASE.over && !this.done && st.from !== this.link.host) {
            // Already playing: only our own host can move us to another game. Two
            // started at the same moment: the lower id hosts.
            if (this.role !== "host" || g.phase !== PHASE.count || st.phase !== PHASE.count || st.from > this.me) return;
            this.g.runs.quit();
            this._close();
        }
        if (st.phase === PHASE.play && !st.riders.some((r) => r.id === this.g.net.id)) {
            if (this._told !== st.game) {
                this._told = st.game;
                this.g.hud.logLine(`${NAMES[st.kind]} is on in this room. You are in from the next one`, "", "muted");
            }
            return;
        }
        if (this._refused === st.game) return;
        const inv = this._invite && this._invite.game === st.game ? this._invite : null;
        if (!inv) {
            this._invite = { game: st.game, hi: 0, silent: 0, host: st.from };
            this.sound.play("count");
        }
        const i = this._invite;
        if (st.from !== i.host) return;
        i.st = st;
        i.left = st.clock;
        i.silent = 0;
        if (st.phase === PHASE.play) this._enter(st);
    }

    /** A game is about to start: say so, and tell the host we are here. */
    _waiting(dt) {
        const i = this._invite, { net } = this.g;
        i.left -= dt;
        i.hi -= dt;
        i.silent += dt;
        const host = net.peers.get(i.host);
        if (net.state !== "in" || !host || i.silent > 3) {
            this._invite = null;
            this.hud.notice("", "");
            return;
        }
        if (i.hi <= 0) {
            i.hi = 0.4;
            net.sendExtra({ t: "pc", g: i.game, k: "hi", aw: 0 });
        }
        this.hud.notice(NAMES[i.st.kind], `starts in ${Math.max(1, Math.ceil(i.left))} s. ${host.name} is hosting.`);
    }

    _enter(st) {
        this._invite = null;
        this.hud.notice("", "");
        if (this.play) this._close();
        const { net, runs, results } = this.g;
        results.close();
        this._entering = st;
        runs.start(st.kind);
        this._entering = null;
        this._reset();
        this.role = "copy";
        this.me = net.id;
        this.play = new PartyGame({ kind: st.kind, id: st.game, seconds: st.seconds });
        this.link = { host: st.from, term: st.term, n: st.n - 1 };
        this.seen = 0;
        this.silent = 0;
        this._epochSeen = st.epoch;
        applyState(this.play, this.link, st);
        this._hill(true);
        this.hud.show(true);
    }

    // ------------------------------------------------------------- outside

    /** For the music and the goals: `game.features.by.party.state`, or null when neither mode is on. */
    get state() {
        const g = this.play;
        if (!g || this.done > 0) return null;
        const s = this._state ||= {}, me = g.rider(this.me);
        s.mode = g.kind;
        s.phase = ["count", "play", "over"][g.phase];
        s.room = this.role !== "solo";
        s.holder = g.held ? g.held.name : "";
        s.mine = !!g.held && g.held.id === this.me;
        s.riders = g.riders.length;
        s.active = g.active;
        s.place = g.placeOf(this.me);
        s.left = g.kind === "tag" ? g.clock : null;
        s.lives = g.kind === "potato" && me ? me.lives : null;
        /** 0..1: how close the ball is to going off, for the music. */
        s.heat = g.kind === "potato" ? g.ball.heat : 0;
        s.tags = this.stats.tags;
        s.itFor = this.stats.itFor;
        return s;
    }
}

const r2 = (v) => Math.round(v * 100) / 100;
const livesText = (n) => (n === 1 ? "1 life" : `${n} lives`);
const g_bot = (bots, id) => bots.find((b) => b.id === id);

export function create(game) {
    const party = new Party(game);
    const mode = (id, order, name, blurb, more) => registerMode({
        id, order, name, blurb,
        // Ranked among games of the same size; one that others left early is not ranked at all.
        board: () => {
            const r = party.result();
            return r.short ? "unfinished " + Date.now() : `${r.room ? "room" : "solo"} ${r.of}`;
        },
        start: () => party.start(id),
        update: (dt, runs) => more.clock?.(runs, dt),
        title: (ev) => {
            const r = party.result();
            return r.short ? ev.cause || "Everyone else left" : r.place === 1 ? "You win" : `${ordinal(r.place)} of ${r.of}`;
        },
        rows: () => party.result().rows,
        end: (runs, ev) => party.end(ev),
        ...more.mode,
    });
    mode("tag", 60, "Tag", "One rider is it. Touch, shove or snowball someone to pass it on. Least time as it wins.", {
        // The room's clock is the game's own, so the run's follows it.
        clock: (runs, dt) => {
            const g = party.play;
            if (g) runs.left = (g.phase === PHASE.play ? Math.max(0.01, g.clock) : party.length) + dt;
        },
        mode: { seconds: () => (party._entering ? party.length : party.opts.seconds), value: () => Math.round(party.result().time * 10) / 10, lowWins: true, format: (v) => `${secs(v)} as it` },
    });
    mode("potato", 65, "Hot potato", "A snowball with a lit fuse. Throw it at someone before it goes off. Last rider with lives wins.", {
        mode: { seconds: null, value: () => party.result().points, format: (v) => `${Math.round(v).toLocaleString("en-US")} points` },
    });
    addOption({ kind: "select", key: "tagSeconds", label: "Tag length", def: 120, options: [[120, "2 minutes"], [180, "3 minutes"]], apply: (v) => (party.opts.seconds = v) });
    addOption({ kind: "select", key: "partyBots", label: "AI riders in Tag and Hot potato", def: 4, options: [[3, "3"], [4, "4"], [5, "5"]], apply: (v) => (party.opts.bots = v) });
    return {
        warmUp: () => party.marks.warmUp(),
        idle: (dt) => party.idle(dt),
        pre: (dt) => party.pre(dt),
        step: (dt) => party.step(dt),
        score: (dt) => party.score(dt),
        draw: (dt) => party.draw(dt),
        get state() { return party.state; },
        party,
    };
}
