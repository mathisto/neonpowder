/**
 * An avalanche to outrun (docs/features/avalanche.md).
 *
 * Two ways to meet one. "Avalanche run" is a mode of its own: no clock, ranked
 * by how far down the hill the rider gets before it takes them. With the menu
 * option on, a smaller one comes down now and then in free riding, warned well
 * ahead and gone after half a minute.
 *
 * The parts: front.js is where the snow is and how fast it comes, cloud.js
 * draws it, blocks.js the solid pieces, sound.js the noise. This file is the
 * game around them: the lead and its points, the push a landed trick gives,
 * riding a slab, the lift ropes, and being caught.
 */

import { S } from "../../core/settings.js";
import { input, rumble } from "../../core/input.js";
import { registerMode } from "../../game/runs.js";
import { addOption } from "../../ui/options.js";
import { pisteCenter } from "../../world/trees.js";

import { Blocks, SLAB_H, SLAB_L, SLAB_W } from "./blocks.js";
import { Cloud } from "./cloud.js";
import { BODY, Front, PROFILES } from "./front.js";
import { AvalancheSound } from "./sound.js";
import "./avalanche.css";

/** Seconds of riding before the slope lets go in a run, and of warning in free riding. */
const CALM = 4;
const WARNING = 8;
/** Free riding: seconds of riding before the first one, and between them. */
const FREE_FIRST = [240, 420];
const FREE_NEXT = [330, 600];
const FREE_AWARD = 2500;

/** Riding the edge: paid inside this lead, m, at this many points a second (far, near). */
const EDGE = 40;
const EDGE_PAY = [40, 260];

/** A landed trick's push: extra thrust m/s^2 and top speed m/s, and its length. */
const PUSH_THRUST = 7;
const PUSH_CAP = 8;
const PUSH_MAX = 2.4;

const UNDER_AWARD = 1500;

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
    const t = clamp01((v - a) / (b - a));
    return t * t * (3 - 2 * t);
};
const num = (v) => Math.round(v).toLocaleString("en-US");
const between = ([a, b]) => a + Math.random() * (b - a);

export function create(game) {
    return new Avalanche(game);
}

class Avalanche {
    constructor(game) {
        this.game = game;
        this.front = new Front();
        this.cloud = new Cloud(game);
        this.blocks = new Blocks(game);
        this.sound = new AvalancheSound(game.sfx);
        this.materials = [this.cloud.material, this.blocks.material];

        /** "off", "calm" (about to break), "chase", "caught" (tumbling), "buried". */
        this.phase = "off";
        /** "run" or "free". */
        this.kind = "run";
        this.t = 0;
        /** "run", "free" or "off", from the menu. */
        this.when = "run";
        this.freeWait = between(FREE_FIRST);
        this._queue = [];
        this.replay = { save: (old) => this._keep(old), load: (s) => this._show(s) };
        this._captor = { step: (h, ch, rig) => this._tumble(h, ch, rig) };
        this._surfer = { step: (h, ch) => this._surf(h, ch) };
        this._reset();
        this._dom();

        addOption({
            page: "Game", kind: "select", key: "avalanches", label: "Avalanches", def: "run",
            options: [["run", "Avalanche run only"], ["free", "Free riding too"], ["off", "Off"]],
            apply: (v) => {
                this.when = v;
                if (v !== "free" && this.kind === "free" && this.phase !== "off") this.clear();
            },
        });
        registerMode({
            id: "avalanche", name: "Avalanche run", order: 30, fair: false,
            blurb: "The slope lets go behind you. Get as far down the hill as you can before it catches you.",
            seconds: null,
            value: () => Math.round(this.dist),
            format: (v) => `${num(v)} m`,
            title: (ev) => ev.cause || "Run over",
            rows: (runs) => [
                ["Score", num(runs.tricks.score)],
                ["Time ahead of it", `${this.ahead.toFixed(1)} s`],
                ["Time on the edge", `${this.edgeTime.toFixed(1)} s`],
                ["Slab surfs", String(this.surfs)],
            ],
            start: () => this._startRun(),
            update: (dt, runs) => {
                runs.stats.distance = Math.max(this.dist, 0);
            },
            end: (runs, ev) => {
                // Caught: the burial stays on screen behind the results.
                if (ev && this.phase === "buried") this.done = true;
                else this.clear();
            },
        });
    }

    /** What one run adds up. */
    _reset() {
        this.z0 = null;
        this.dist = 0;
        this.ahead = 0;
        this.edgeTime = 0;
        this.surfs = 0;
        this.lead = 0;
        this.head = 0;
        this.done = false;
        this.push = 0;
        this.edge = { pts: 0, t: 0, off: 0 };
        this._glance = -1;
        this._passing = false;
        this._slabWait = 9;
        this._slab = null;
        this._again = -1;
        this._veil = 0;
        this._white = 0;
        this._rumbleT = 0;
        this._prevY = 0;
        this._queue.length = 0;
    }

    async warmUp() {
        await this.cloud.warmUp();
        await this.blocks.warmUp();
    }

    get running() {
        return this.phase !== "off";
    }

    // ------------------------------------------------------------ start, stop

    _startRun() {
        this.clear();
        this.kind = "run";
        this.phase = "calm";
        this.t = 0;
        const spot = this._startSpot();
        this.game.placeRider(spot.x, spot.z, { facing: spot.facing, speed: 17 });
    }

    /** A clear stretch of the nearest run, a little down the hill from here. */
    _startSpot() {
        const p = this.game.character.position;
        const k = Math.round(p.x / 300);
        let best = null, most = -1;
        for (let i = 0; i < 14; i++) {
            const z = p.z + 10 + i * 10;
            const x = pisteCenter(k, z);
            const room = Math.min(14, this._room(x, z + 8, 14)) - i * 0.3;
            if (room > most) {
                most = room;
                best = { x, z, facing: Math.atan2(pisteCenter(k, z + 30) - x, 30) };
            }
        }
        return best;
    }

    /** Distance to the nearest trunk, tower or pole within `r`, m. */
    _room(x, z, r) {
        let d = r;
        const near = (sx, sz, sr) => {
            d = Math.min(d, Math.hypot(sx - x, sz - z) - (sr || 0));
        };
        this.game.trees.forEachSolidNear?.(x - r, z - r, x + r, z + r, near);
        this.game.lifts.forEachSolidNear?.(x - r, z - r, x + r, z + r, near);
        return d;
    }

    /** Back to nothing: the rider, the camera, the sound and the screen. */
    clear() {
        const ch = this.game.character;
        if (ch.captor === this._captor || ch.captor === this._surfer) this._letGo(0, 0);
        this._showRider();
        this.phase = "off";
        this.front.active = false;
        this.blocks.clear();
        this.sound.stop();
        this._reset();
        this._paint();
    }

    _showRider() {
        if (!this._hidden) return;
        this._hidden = false;
        this.game.figure.setVisible(S.showCharacter);
        this.game.board.setVisible(S.showCharacter);
    }

    /** The rider stands on the snow again, moving at vx, vz. */
    _letGo(vx, vz) {
        const ch = this.game.character;
        ch.launchFrom("place", vx, 0, vz);
        ch.grounded = true;
        ch.airTime = 0;
        ch.spin = ch.flip = 0;
        ch._tumbleFlip = ch._tumbleSpin = 0;
        ch.position.y = ch.groundY = this.game.terrain.heightAt(ch.position.x, ch.position.z);
        if (this._slab) this._slab.held = false;
        this._slab = null;
    }

    _release(gap) {
        const ch = this.game.character, p = ch.position;
        this.front.release(this.kind, p.x, p.z - gap, this.head);
        this.blocks.crack(p.x, p.z - gap, this.front.p.halfW * 0.8);
        this.sound.crack(this.kind === "run" ? 1 : 0.7);
        this.game.rig.addTrauma(reduced.matches ? 0 : 0.55);
        rumble(1, 0.4, 500);
        // A look back at it, if the way ahead is clear for as long as that takes.
        const clear = !reduced.matches && ch.grounded && this._room(p.x + ch.velocity.x * 1.7, p.z + ch.velocity.z * 1.7, 36) > 10;
        this._glance = clear ? 0 : -1;
    }

    // -------------------------------------------------------------- the phases

    idle() {
        const ch = this.game.character;
        // Something else took the rider (a new place, another feature).
        if ((this.phase === "caught" || this.phase === "buried") && ch.captor !== this._captor) this.clear();
    }

    pre(dt) {
        if (!(dt > 0)) return;
        const ch = this.game.character, ext = ch.ext;
        // The results are closed and the world moves again: dig the rider out.
        if (this.done && !this.game.results?.isOpen) {
            const p = ch.position;
            this.clear();
            this._puff(p.x, p.y, p.z, 50, 3.5);
            this.game.rig.resetView();
        }
        if (this.push > 0 && ch.bail <= 0) {
            ext.thrust += PUSH_THRUST * Math.min(1, this.push * 1.5);
            ext.cap += PUSH_CAP * Math.min(1, this.push);
        }
        this.push = Math.max(0, this.push - dt);
    }

    step(dt) {
        if (!(dt > 0)) return;
        const g = this.game, ch = g.character, p = ch.position;

        const inRun = g.runs.state !== "free";
        if (this.phase === "off") {
            this._freeClock(dt, inRun, ch);
            return;
        }
        if (this.kind === "free" && inRun) {
            this.clear();
            return;
        }
        // One hunter at a time.
        if (g.hound) {
            if (g.hound.state && g.hound.state !== "away") g.hound._gone?.(40);
            g.hound.wait = Math.max(g.hound.wait || 0, 8);
        }
        this.t += dt;
        const f = this.front;
        if (this.kind === "run" && (this.phase === "calm" || this.phase === "chase")) {
            if (this.z0 === null) this.z0 = p.z;
            this.dist = Math.max(this.dist, p.z - this.z0);
        }

        if (this.phase === "calm") {
            if (this.t >= (this.kind === "run" ? CALM : WARNING)) {
                this.phase = "chase";
                this.t = 0;
                this._release(PROFILES[this.kind].gap);
                if (this.kind === "run") this._queue.push(() => g.hud.card("gap", "Avalanche", "", "Ride down. Tricks you land push you on."));
            }
        } else if (f.active) {
            f.update(dt, this._rider(ch));
            this._carryOthers(dt);
            if (this.phase === "chase") this._chase(dt, ch);
        } else if (this.phase === "chase") {
            this._gone(dt, ch);
        }
        this.blocks.update(dt, f, p);
        this._prevY = p.y;
    }

    _rider(ch) {
        const t = this.game.terrain, p = ch.position, f = this.front;
        const z = f.toeAt(p.x);
        const fall = (t.heightAt(p.x, z - 20) - t.heightAt(p.x, z + 20)) / 40 / 0.27;
        return { x: p.x, z: p.z, vz: ch.velocity.z, speed: ch.speed, down: ch.bail > 0, grade: Number.isFinite(fall) ? fall : 1 };
    }

    _chase(dt, ch) {
        const f = this.front, g = this.game, p = ch.position;
        const gap = (this.lead = f.gap(p.x, p.z));
        const over = p.y - g.terrain.heightAt(p.x, p.z);
        const deep = f.depthAt(p.x, p.z);
        const riding = ch.captor === this._surfer;
        if (deep > 0 && over < deep && !riding && !ch.captor) {
            this._catch(ch);
            return;
        }
        if (f.power > 0.4) {
            if (gap > 0) this.ahead += dt;
        }

        // Above it, on a lift's rope: it goes by underneath.
        this._passing = gap < 0 && over >= deep && !f.fading;
        if (gap < -(BODY + 12) && !f.fading) {
            f.fading = true;
            this._passing = false;
            this._payEdge();
            this._queue.push(() => {
                g.tricks.award("Let it pass underneath", UNDER_AWARD);
                g.hud.card("gap", "It went under you", `+${num(UNDER_AWARD)}`, this.kind === "run" ? "Another one is coming" : "");
            });
        }

        // The daring edge.
        const e = this.edge;
        if (gap > 0 && gap < EDGE && f.t > 3 && ch.bail <= 0 && f.power > 0.5) {
            e.t += dt;
            e.off = 0;
            this.edgeTime += dt;
            e.pts += dt * (EDGE_PAY[0] + (EDGE_PAY[1] - EDGE_PAY[0]) * smooth(EDGE, 6, gap));
        } else if (e.t > 0 && (e.off += dt) > 0.8) {
            this._payEdge();
        }
        this._slabs(dt, ch, gap);
    }

    /** The snow has stopped, with the rider still riding. */
    _gone(dt, ch) {
        this.lead = 0;
        if (this.kind === "run") {
            // The next part of the slope lets go, as fast as the last one had become.
            this.head += this.front.t;
            this.front.t = 0;
            this._again = this._again < 0 ? 1.6 : this._again - dt;
            if (this._again <= 0) {
                this._again = -1;
                this._release(105);
            }
            return;
        }
        this._payEdge();
        this._queue.push(() => {
            this.game.tricks.award("Outran an avalanche", FREE_AWARD);
            this.game.hud.card("gap", "Outran it", `+${num(FREE_AWARD)}`);
        });
        this._endFree();
    }

    _endFree() {
        const q = this._queue.slice();
        this.clear();
        this._queue.push(...q);
        this.freeWait = between(FREE_NEXT);
    }

    _payEdge() {
        const e = this.edge;
        const pts = Math.round(e.pts / 10) * 10, t = e.t;
        e.pts = e.t = e.off = 0;
        if (pts >= 50) this._queue.push(() => this.game.tricks.award(`On the edge ${t.toFixed(1)} s`, pts));
    }

    /** Free riding: count down to the next one, and warn. */
    _freeClock(dt, inRun, ch) {
        if (this.when !== "free" || inRun || ch.captor) return;
        const hunted = this.game.hound?.state && this.game.hound.state !== "away";
        if (ch.speed > 8 && ch.bail <= 0) this.freeWait -= dt;
        if (this.freeWait > 0 || hunted || ch.rail || !ch.grounded) return;
        this._reset();
        this.kind = "free";
        this.phase = "calm";
        this.t = 0;
        this._queue.push(() => this.game.hud.card("gap", "Avalanche warning", "", "The slope above you is about to go. Ride down."));
    }

    // ------------------------------------------------------------------- slabs

    _slabs(dt, ch, gap) {
        const f = this.front, b = this.blocks, p = ch.position;
        this._slabWait -= dt;
        if (this.kind === "run" && this._slabWait <= 0 && gap > 6 && gap < 115 && f.t > 6 && ch.speed > 12) {
            const side = Math.random() < 0.5 ? -1 : 1;
            const x = p.x + side * (4.5 + Math.random() * 4);
            // With a long lead it joins closer up, still out of sight behind.
            const z = Math.max(f.toeAt(x) + 2, p.z - 30);
            if (b.addSlab(x, z, Math.max(f.v, ch.velocity.z) + 8)) this._slabWait = 6 + Math.random() * 5;
        }
        for (const s of b.slabList) {
            if (s.held) continue;
            const dz = s.z - p.z, dx = p.x - s.x;
            // It runs past the rider, swings in front, then lets them come up on it.
            if (dz > 13) s.ahead = true;
            const want = !s.ahead ? Math.max(f.v + 7, ch.velocity.z + 11) : ch.velocity.z - 3.2;
            s.vz += (want - s.vz) * (1 - Math.exp(-2.2 * dt));
            const swing = dz > 6 ? Math.max(-6, Math.min(6, dx * 1.2)) : 0;
            s.vx += (swing + (dz > 6 ? ch.velocity.x * 0.8 : 0) - s.vx) * (1 - Math.exp(-3 * dt));
            if (s.ahead && dz < -3) s.life -= dt * 3;
            this._slabPowder(s, dt);
            if (Math.abs(dx) > SLAB_W * 0.5 + 0.35 || Math.abs(dz) > SLAB_L * 0.5 + 0.45 || s.age < 0.4) continue;
            const top = s.y + SLAB_H;
            if (ch.captor || ch.bail > 0 || ch.rail) continue;
            if (!ch.grounded && ch.vy < 2 && p.y <= top + 0.15 && this._prevY >= top - 0.45) {
                ch._land(top, this.game.rig, 3);
                if (ch.bail > 0) continue;
                s.held = true;
                s.vz = Math.max(s.vz, ch.velocity.z);
                s.life = 6.4;
                this._slab = s;
                this._surfT = 0;
                ch.captor = this._surfer;
            } else if (ch.grounded) {
                // Rode into it: it breaks up under the board and costs speed.
                s.life = 0;
                ch.velocity.x *= 0.86;
                ch.velocity.z *= 0.86;
                this.game.rig.addTrauma(0.4);
                rumble(0.7, 0.5, 160);
                this._puff(s.x, s.y + 0.4, s.z, 40, 4, ch.velocity.z * 0.7);
            }
        }
    }

    /** Standing on a slab: it carries the rider, who leans it left and right. */
    _surf(h, ch) {
        const s = this._slab, f = this.front, t = this.game.terrain;
        if (!s) {
            this._letGo(ch.velocity.x, ch.velocity.z);
            return;
        }
        this._surfT += h;
        s.vz += (Math.max(f.v + 3.5, 29) - s.vz) * (1 - Math.exp(-1.6 * h));
        s.vx += (Math.max(-1, Math.min(1, input.moveX)) * 11 - s.vx) * (1 - Math.exp(-4 * h));
        s.x += s.vx * h;
        s.z += s.vz * h;
        s.y = t.heightAt(s.x, s.z);
        s.yaw += (Math.atan2(s.vx, s.vz) * 0.6 - s.yaw) * (1 - Math.exp(-5 * h));
        const p = ch.position;
        p.set(s.x, s.y + SLAB_H, s.z);
        ch.velocity.set(s.vx, 0, s.vz);
        ch.facing = Math.atan2(s.vx, s.vz);
        this.game.rig.chaseYaw += (ch.facing - this.game.rig.chaseYaw) * (1 - Math.exp(-2.2 * h));
        ch.grounded = true;
        ch.vy = 0;
        ch.groundY = p.y;
        t.normalAt(p.x, p.z, ch.boardNormal);
        this.game.rig.addTrauma(reduced.matches ? 0 : 0.5 * h);
        this._rumble(0.35, 0.5, h);
        this._slabPowder(s, h, 3);
        const wall = this._room(s.x + s.vx * 0.12, s.z + s.vz * 0.12, 4) < 1.6;
        const jump = input.jumpReleased && this._surfT > 0.15;
        if (!jump && !wall && s.life > 0 && !s.dead) return;
        // Off it: a jump goes high, a slab that breaks up only throws.
        const secs = this._surfT;
        s.held = false;
        s.life = Math.min(s.life, jump ? 0.9 : 0);
        this._slab = null;
        this._puff(s.x, s.y + 0.4, s.z, 46, 4.5, s.vz * 0.7);
        ch.launchFrom("jump", s.vx, -0.27 * s.vz + (jump ? 10.5 : 5.5), s.vz + 1.5);
        this.push = Math.min(PUSH_MAX, this.push + 1);
        this.surfs++;
        this._queue.push(() => this.game.tricks.addTrick("Slab Surf", 400 + 350 * secs, { stats: `${secs.toFixed(1)} s on the debris`, tone: "gap" }));
    }

    _slabPowder(s, dt, k = 1) {
        const spray = this.game.spray;
        for (let n = dt * 40 * k; n > 0; n--) {
            if (n < 1 && Math.random() > n) break;
            const side = Math.random() < 0.5 ? -1 : 1;
            spray.emit(
                s.x + side * SLAB_W * 0.45, s.y + 0.15, s.z + (Math.random() - 0.5) * SLAB_L,
                s.vx + side * (1 + Math.random() * 3), -0.27 * s.vz + 1.5 + Math.random() * 2.5, s.vz * (0.55 + Math.random() * 0.3),
                0.08 + Math.random() * 0.12, 0.5 + Math.random() * 0.6, Math.random() < 0.25 ? 1 : 0, 2.5
            );
        }
    }

    // ------------------------------------------------------------------ caught

    _catch(ch) {
        const g = this.game;
        this._payEdge();
        this.phase = "caught";
        this.t = 0;
        this._glance = -1;
        this.push = 0;
        this._passing = false;
        this._slab = null;
        this._from = { vx: ch.velocity.x, vz: ch.velocity.z, y: Math.max(0, ch.position.y - g.terrain.heightAt(ch.position.x, ch.position.z)) };
        this._tumbled = false;
        ch.rail = null;
        ch.captor = this._captor;
        this.sound.bury();
    }

    /** The captor: lifted, turned over and over, and laid under. */
    _tumble(h, ch, rig) {
        const f = this.front, t = this.game.terrain, p = ch.position, from = this._from;
        if (!this._tumbled) {
            this._tumbled = true;
            ch.crashReport = { what: "Caught by the avalanche", hit: 1, site: "chest" };
            ch.bailHit = 0.8;
            ch.grounded = false;
            ch.grab = 0;
            rig.addTrauma(reduced.matches ? 0.2 : 1);
            rumble(1, 1, 900);
        }
        const T = this.t;
        if (this.phase === "buried") {
            ch.velocity.set(0, 0, 0);
            ch.bail = 0.5;
            ch.grounded = true;
            return;
        }
        // Up to the front's own speed at once, then slowing as the snow sets.
        const k = 1 - Math.exp(-6 * h);
        const slow = 1 - smooth(1.1, 2.4, T);
        from.vz += (Math.max(8, f.v * 0.95) * slow - from.vz) * k;
        from.vx += (Math.sin(T * 5) * 3 - from.vx) * k;
        p.x += from.vx * h;
        p.z += from.vz * h;
        const lift = 0.4 + 2.6 * Math.sin(Math.min(1, T / 1.5) * Math.PI) + 0.5 * Math.sin(T * 11);
        from.y += (Math.max(0, lift) - from.y) * (1 - Math.exp(-9 * h));
        ch.groundY = t.heightAt(p.x, p.z);
        p.y = ch.groundY + from.y;
        ch.velocity.set(from.vx, 0, from.vz);
        ch.grounded = false;
        ch.vy = 0;
        ch.airTime = 0;
        ch.bail = 1;
        const spin = 1 - 0.7 * smooth(0.9, 2, T);
        ch.flip -= 10.5 * spin * h;
        ch.spin += 5.2 * spin * h;
    }

    /** After the tumble's frame: bury the rider in a run, let go of them otherwise. */
    _afterCatch() {
        const g = this.game, ch = g.character, p = ch.position;
        if (this.phase === "caught") {
            this._white = smooth(0.35, 1.15, this.t);
            if (this.kind === "free") {
                this._white *= 0.85;
                if (this.t < 1.9) return;
                // A small one lets the rider up again.
                this.front.fading = true;
                this._letGo(0, 7);
                ch.bail = 0.9;
                this.blocks.settle(p.x, p.z + 10, 2.5, 26, 60);
                this._puff(p.x, p.y, p.z, 70, 5);
                this.phase = "out";
                this.t = 0;
                return;
            }
            if (this.t < 1.35) return;
            this.phase = "buried";
            this.t = 0;
            this.front.active = false;
            const spot = this._graveSpot(p.x, p.z);
            p.set(spot.x, g.terrain.heightAt(spot.x, spot.z), spot.z);
            ch.velocity.set(0, 0, 0);
            ch.spin = ch.flip = 0;
            this._hidden = true;
            g.figure.setVisible(false);
            g.board.setVisible(false);
            this.blocks.clear();
            this.blocks.bury(p.x, p.y, p.z, -0.35);
            this.blocks.settle(p.x, p.z, 3, 17, 70);
            this.blocks.settle(p.x, p.z, 0.8, 4, 20, true);
            this._stamp = 14;
            this.camYaw = null;
            return;
        }
        if (this.phase === "out") {
            this._white = Math.max(0, 0.85 * (1 - this.t / 0.9));
            if (!this.front.active && this.t > 1) this._endFree();
            return;
        }
        // Buried: the white clears onto what is left.
        this._white = 1 - smooth(0.45, 1.9, this.t);
        const skip = this.t > 1.6 && (input.jumpPressed || input.runPressed);
        if (!this.done && (this.t > 3.7 || skip) && g.runs.state !== "free") {
            if (!input.runPressed) g.runs.finish("Caught by the avalanche");
        }
    }

    _graveSpot(x, z) {
        let best = { x, z }, most = -1;
        for (let i = 0; i < 9; i++) {
            const a = i * 2.4, r = i ? 1.5 + i : 0;
            const sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r;
            const d = this._room(sx, sz, 6);
            if (d > most + 0.5) {
                most = d;
                best = { x: sx, z: sz };
            }
        }
        return best;
    }

    /** Other riders in its way go down and go with it. */
    _carryOthers(dt) {
        const f = this.front;
        for (const r of this.game.npcs.riders) {
            const ch = r.ch, p = ch.position;
            const deep = f.depthAt(p.x, p.z);
            if (deep <= 0 || p.y - this.game.terrain.heightAt(p.x, p.z) > deep) continue;
            if (ch.bail <= 0) r.brain.knock(0, 1, 12);
            ch.bail = Math.max(ch.bail, 1.2);
            const k = 1 - Math.exp(-5 * dt);
            ch.velocity.z += (f.v * 0.85 - ch.velocity.z) * k;
            ch.velocity.x += ((p.x > f.x ? 2 : -2) - ch.velocity.x) * k;
        }
    }

    // ---------------------------------------------------------------- the rest

    score(dt) {
        const g = this.game, ch = g.character;
        // A trick landed well pushes the rider on.
        if (this.phase === "chase" && dt > 0) {
            for (const ev of g.tricks.events) {
                if (ev.kind !== "land" || ev.grade === "bail" || !(ev.points > 0)) continue;
                const k = ev.grade === "clean" ? 1 : 0.5;
                this.push = Math.min(PUSH_MAX, this.push + k * Math.min(1.6, 0.5 + ev.points / 900));
                g.rig.fovKick?.(reduced.matches ? 0 : 0.03 * k);
            }
        }
        if (this._queue.length) for (const fn of this._queue.splice(0)) fn();
        if (dt > 0 && (this.phase === "caught" || this.phase === "buried" || this.phase === "out")) this._afterCatch();
        if (dt > 0) this._feel(dt, ch);
        this._look(dt);
        if (dt > 0 || this.phase === "off") this._paint(dt);
    }

    /** 0..1: how close the front is to the rider. */
    get near() {
        if (this.phase === "caught") return 1;
        if (this.phase !== "chase" || !this.front.active) return 0;
        const small = this.front.p.height / 42;
        return clamp01(1 - Math.max(0, Math.abs(this.lead + (this._passing ? 30 : 0)) - 2) / 95) * (0.45 + 0.55 * small) * this.front.power;
    }

    /** Shake, rumble and sound. */
    _feel(dt, ch) {
        const f = this.front, near = this.near;
        if (this.phase === "off") {
            this.sound.levels(0, 0);
            return;
        }
        let ground = 0;
        if (this.phase === "calm") {
            const T = this.kind === "run" ? CALM : WARNING;
            ground = 0.5 * smooth(T * 0.35, T, this.t);
        } else if (f.active) {
            ground = Math.min(1, 0.45 + 0.55 * near) * f.power;
        }
        const surge = f.active && f.beat === "surge" ? 1 : 0;
        const under = this.phase === "buried" ? 1 : this.phase === "caught" ? smooth(0.25, 1.1, this.t) : 0;
        this.sound.levels(ground * (this.phase === "buried" ? 0 : 1) * (1 - 0.4 * under), near * near * (1 - 0.5 * under), surge);
        this.sound.muffle(under);
        if (this.phase === "buried") return;
        const shake = reduced.matches ? 0 : 0.10 * ground + 0.42 * near * near + 0.10 * surge * near;
        // Trauma drains at 1.15 a second: hold it at `shake` without adding to a bigger knock.
        const rig = this.game.rig;
        if (rig.trauma < shake) rig.trauma = Math.min(shake, rig.trauma + 3 * dt);
        this._rumble(0.25 * ground + 0.6 * near * near, 0.35 * near, dt);
    }

    _rumble(strong, weak, dt) {
        this._rumbleT -= dt;
        if (this._rumbleT > 0 || strong < 0.06) return;
        this._rumbleT = 0.18;
        rumble(strong * (0.7 + 0.5 * Math.random()), weak, 230);
    }

    /** The glance back when it breaks. */
    _look(dt) {
        if (this._glance < 0 || !(dt > 0)) return;
        const rig = this.game.rig;
        const mine = input.lookX || input.lookY || Math.abs(input.moveX) > 0.5;
        this._glance += dt;
        const t = this._glance;
        if (t > 2.85 || mine || this.phase !== "chase") {
            this._glance = -1;
            rig._lookIdle = 99;
            return;
        }
        rig.lookYaw = 2.95 * (smooth(0.5, 0.95, t) - smooth(2.35, 2.85, t));
        rig._lookIdle = 0;
        rig.pitch += (0.06 - rig.pitch) * (1 - Math.exp(-6 * dt));
    }

    camera(dt) {
        if (this.phase !== "buried") return;
        // Low beside what sticks out of the snow, creeping closer.
        const g = this.game, a = this.blocks.graveAt, cam = g.rig.camera;
        if (!a) return;
        const t = Math.min(6, this.t);
        const d = 2.2 - 0.08 * t;
        const x = a.x - d * 0.42, z = a.z + d * 0.9;
        const y = Math.max(a.y + 0.5, g.terrain.heightAt(x, z) + 0.42);
        cam.position.set(x, y, z);
        const tx = a.x + 0.3 - x, ty = a.y + 0.3 - y, tz = a.z - 0.1 - z;
        cam.rotation.set(-Math.atan2(ty, Math.hypot(tx, tz)), Math.atan2(tx, tz), 0.03);
        cam.fov = 0.82;
    }

    draw(dt) {
        // A replay draws the front it kept, and none of the pieces.
        if (this._filmed) return;
        const f = this.front;
        if (dt > 0) {
            this._ground(dt);
            this._dust(dt);
        }
        const inside = this.phase === "caught";
        this.cloud.update(dt, f, { clear: inside ? 5 : this._passing ? 11 : 7 });
        if (this.phase !== "off" || this._drawn) this.blocks.draw();
        this._drawn = this.phase !== "off";
        const night = this.game.night;
        this.blocks.material.setFloat("glow", (night?._daySun || 0) * (0.03 + 0.02 * (night?.amount || 0)));
    }

    // -------------------------------------------------------------- in a replay

    /** Where the front is, for a replay (features/clips). Live, also what covers the screen and the sound. */
    _keep(old) {
        const clips = this.game.features?.by.clips, f = this.front;
        const s = old || { front: new Front() };
        const { active, p, x, z, t, v, ph, tongue, grow, power } = f;
        Object.assign(s.front, { active, p, x, z, t, v, ph, tongue, grow, power });
        s.at = clips?.recorder?.time ?? 0;
        s.roll = this.cloud.roll.x;
        s.inside = this.phase === "caught";
        s.live = !!clips?.playing;
        if (s.live) {
            this._filmed = true;
            this._cover(0);
            this.blocks.hide();
        }
        return s;
    }

    /** The front as it was, moved on by its own speed since the state was kept. */
    _show(s) {
        if (s.live) {
            this._filmed = false;
            this._cover(this.phase === "buried" ? 1 : 0);
            this.cloud.roll.x = s.roll;
            this._drawn = true;
            this.draw(0);
            return;
        }
        const f = Object.assign(this._film ??= new Front(), s.front);
        const d = Math.max(0, Math.min(0.1, (this.game.features.by.clips.playback.t ?? s.at) - s.at));
        f.z += f.v * d;
        f.t += d;
        f.ph += 0.35 * d;
        this.cloud.roll.x = s.roll + d;
        this.cloud.update(0, f, { clear: s.inside ? 5 : 7 });
    }

    /** The white and the dull sound of being under it: away for a replay, and back. */
    _cover(under) {
        this.sound.muffle(under);
        this._paint();
    }

    /** Broken snow left in the field round the rider where it has been. */
    _ground(dt) {
        const f = this.front, d = this.game.terrain.deform, p = this.game.character.position;
        if (!d?.brush) return;
        if (this.phase === "buried") {
            // Set at once around the grave, while the screen is white.
            if (this._stamp > 0) {
                this._stamp--;
                for (let i = 0; i < 26; i++) {
                    const a = Math.random() * 6.283, r = 2.3 + Math.sqrt(Math.random()) * 14;
                    d.brush(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 0.25 + Math.random() * 0.9, 0.12 + Math.random() * 0.2, 0.22, 0.4, 0, a, 1 + Math.random(), 1);
                }
            }
            return;
        }
        if (!f.active || f.t < 1 || f.power < 0.3) return;
        // The strip its toe crossed, plus the area behind when the rider is over it.
        const over = f.gap(p.x, p.z) < 6;
        const n = Math.min(26, 700 * dt);
        for (let i = 0; i < n; i++) {
            const x = p.x + (Math.random() - 0.5) * 78;
            const z = f.toeAt(x) - 1 - Math.random() * (over ? 45 : 6);
            if (Math.abs(z - p.z) > 42) continue;
            d.brush(x, z, 0.4 + Math.random() * 1.2, 0.14 + Math.random() * 0.24, 0.26, 0.4, 0, Math.random() * 6, 1 + Math.random(), 1);
        }
    }

    /** Powder that runs ahead of the front, past the camera and the rider. */
    _dust(dt) {
        const f = this.front, g = this.game;
        if (!f.active || f.power < 0.2 || f.t < 1) return;
        const c = g.rig.camera.position, p = g.character.position;
        const gap = f.gap(c.x, c.z);
        const close = smooth(70, 4, Math.abs(gap)) * f.power;
        const n = dt * (150 * close + 20) * Math.min(1, f.p.height / 30);
        for (let i = n; i > 0; i--) {
            if (i < 1 && Math.random() > i) break;
            // Out of the toe, low and fast, or from just behind the camera.
            const near = Math.random() < close;
            const x = (near ? c.x : p.x) + (Math.random() - 0.5) * (near ? 13 : 60);
            const z = near ? Math.max(f.toeAt(x), c.z - 5 - Math.random() * 7) : f.toeAt(x) + 1;
            const y = g.terrain.heightAt(x, z) + 0.2 + Math.random() * (near ? 3.2 : 2);
            const v = Math.max(f.v, g.character.velocity.z) * (1.05 + Math.random() * 0.5) + 4;
            g.spray.emit(
                x, y, z, (Math.random() - 0.5) * 4, -0.24 * v + Math.random() * 2, v,
                0.1 + Math.random() * 0.35, 0.6 + Math.random() * 0.9, Math.random() < 0.12 ? 1 : 0, 0.7, 0.3 + 0.35 * Math.random()
            );
        }
        // Trees it reaches throw up what lay on them.
        this._treeT = (this._treeT || 0) - dt;
        if (this._treeT <= 0) {
            this._treeT = 0.1;
            const z = f.z;
            g.trees.forEachSolidNear?.(p.x - 90, z - 12, p.x + 90, z + 110, (tx, tz) => {
                const d = f.gap(tx, tz);
                if (d > 3 || d < -4) return;
                this._puff(tx, g.terrain.heightAt(tx, tz) + 2 + Math.random() * 3, tz, 5, 5, f.v * 0.5);
            });
        }
    }

    _puff(x, y, z, n, force, vz = 0) {
        for (let i = 0; i < n; i++) {
            const a = Math.random() * 6.283, o = force * (0.3 + 0.7 * Math.random());
            this.game.spray.emit(
                x + Math.cos(a) * 0.6, y + Math.random() * 0.6, z + Math.sin(a) * 0.6,
                Math.cos(a) * o, 1 + Math.random() * force * 0.8 - 0.2 * vz, Math.sin(a) * o + vz,
                0.08 + Math.random() * 0.2, 0.7 + Math.random(), Math.random() < 0.2 ? 1 : 0, 2.6
            );
        }
    }

    // --------------------------------------------------------------------- HUD

    _dom() {
        const add = (cls, parent, tag = "div") => {
            const el = document.createElement(tag);
            el.className = cls;
            parent.appendChild(el);
            return el;
        };
        this.veilEl = add("av-veil", document.body);
        this.whiteEl = add("av-white", document.body);
        const top = this.game.hud.region("top");
        this.lineEl = add("av-line", top);
        this.lineText = add("", this.lineEl, "span");
        this.linePts = add("", this.lineEl, "b");
        this.barEl = add("av-bar", top);
        this.barFill = add("", this.barEl, "i");
        this._shown = {};
    }

    _set(key, v, fn) {
        if (this._shown[key] === v) return;
        this._shown[key] = v;
        fn(v);
    }

    _paint(dt = 0) {
        const f = this.front, chase = this.phase === "chase";
        const near = chase && f.active && this.lead < 25 && !f.fading;
        let text = "";
        if (this.phase === "calm") {
            text = this.kind === "free" ? `Avalanche in ${Math.max(1, Math.ceil(WARNING - this.t))} s` : "The slope is about to break";
        } else if (chase && f.fading) text = "Avalanche past you";
        else if (chase && this._passing) text = "Avalanche under you";
        else if (chase && f.active) text = `Avalanche ${Math.max(0, Math.round(this.lead))} m behind${f.beat === "surge" ? ", surging" : ""}`;
        else if (chase) text = "Another one is coming";
        this._set("text", text, (v) => {
            this.lineText.textContent = v;
        });
        const pts = chase && this.edge.pts >= 10 ? `+${num(Math.floor(this.edge.pts / 10) * 10)}` : "";
        this._set("pts", pts, (v) => {
            this.linePts.textContent = v;
        });
        const cls = `av-line${text ? " on" : ""}${near ? " near" : ""}`;
        this._set("cls", cls, (v) => {
            this.lineEl.className = v;
        });
        const bar = chase && f.active && !f.fading && !this._passing;
        this._set("bar", bar, (v) => this.barEl.classList.toggle("on", v));
        if (bar) this._set("fill", (Math.round(clamp01(this.lead / 110) * 100) / 100).toFixed(2), (v) => {
            this.barFill.style.transform = `scaleX(${v})`;
        });

        // White from the edges as it closes in, thick while it passes below.
        let veil = 0;
        if (chase && f.active) {
            const inside = this._passing ? 0.8 : 0;
            veil = Math.max(inside, (0.85 - 0.25 * (this.game.night?.amount || 0)) * smooth(30, 1, this.lead)) * f.power * Math.min(1, f.p.height / 30);
        } else if (this.phase === "caught") veil = 1;
        this._veil += (veil - this._veil) * (1 - Math.exp(-7 * dt));
        if (this.phase === "off" || this.phase === "buried") this._veil = 0;
        this._set("veil", (this._filmed ? 0 : this._veil).toFixed(2), (v) => {
            this.veilEl.style.opacity = v;
        });
        this._set("white", (this.phase === "off" || this._filmed ? 0 : this._white).toFixed(2), (v) => {
            this.whiteEl.style.opacity = v;
        });
    }
}
