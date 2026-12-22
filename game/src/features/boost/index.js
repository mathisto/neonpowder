/**
 * Boost: tricks fill a tank, the tank burns for speed, and a full one buys a
 * signature trick in the air (signature.js).
 *
 * Fills: landed tricks and what they cleared, by worth; perfect pops, gates,
 * knockdowns; and near misses, passing something solid close at speed. A bail
 * spills part of it. Burning pushes the board and lifts its top speed; it
 * rests in the air, so a jump costs nothing and flies on the speed carried in.
 *
 * Other features read `game.features.by.boost`: `tank` 0..1, `active` (burning),
 * `full`, `add(amount, why)`, `nearMisses` (this frame's), `signature` (the name
 * of the trick in the air, or "").
 */

import "./boost.css";
import { input, rumble } from "../../core/input.js";
import { BoostFx, CYAN, MAGENTA, ACID } from "./fx.js";
import { BoostSound } from "./sound.js";
import { Signature, TRICKS, pick, OUT, IN, HOME } from "./signature.js";

/** A full tank burns this long, s. */
const BURN_T = 4;
/** Push along the board while it burns, m/s^2, and the top speed it lifts to, m/s. */
const THRUST = 16;
const CAP = 44;
/** After the burn the limit comes back down at this rate, m/s per second. */
const CAP_FALL = 5;
/** In a halfpipe: a gentler push, and only down the pipe. */
const PIPE_THRUST = 7;
/** On a rail: push, and the speed it stops pushing at. */
const RAIL_THRUST = 9;
const RAIL_MAX = 30;
/** Least fuel that lights, as a share of the tank. */
const LIGHT_MIN = 0.04;

/** A landing worth `p` points fills LAND_MAX * (1 - e^(-p / LAND_P)). */
const LAND_MAX = 0.45;
const LAND_P = 1050;
const FILL = { perfect: 0.06, gate: 0.025, knockdown: 0.12, note: 0.1 };
/** A bail spills this much, plus the second part for the hardest slam. */
const SPILL = [0.2, 0.25];

/** Near misses: own speed, m/s; the widest gap that counts, from the rider's side to its, m. */
const NEAR_SPEED = 14;
const NEAR_GAP = 1.25;
const NEAR_GAP_RIDER = 1.1;
/** Half the rider's own width, m. */
const BODY = 0.35;
/** Higher off the snow than this is flying over it, not past it, m. */
const NEAR_AIR = 3;
const NEAR_FILL = 0.05;
/** Seconds to the next one that keep a streak going. */
const NEAR_STREAK = 1.8;

/** With less than this share of the air a trick needs left, the press does not start it. */
const AIR_SHARE = 0.85;

const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** @param {any} game */
export function create(game) {
    return new Boost(game);
}

class Boost {
    constructor(game) {
        this.game = game;
        this.ch = game.character;
        this.tank = 0;
        /** Lit: the button is down (or L3 latched) and there is fuel. */
        this.active = false;
        this.full = false;
        /** One frame: the tank just filled. */
        this.filled = false;
        /** Things passed close this frame: { what, gap, close 0..1, side, streak, x, z }. */
        this.nearMisses = [];
        this.fx = new BoostFx(game);
        this.sound = new BoostSound(game.sfx);
        this.sig = new Signature(game);
        game.night.extraLights.push((lights) => this.fx.light(lights));

        const ch0 = this.ch.position;
        this._latch = false; // L3 clicked on
        this._spent = false; // ran dry with the button still down
        this._cap = 0;
        this._applied = null;
        this._from = { x: 0, z: 0 };
        this._at = { x: ch0.x, z: ch0.z };
        this._recent = [];
        this._riderAt = new WeakMap();
        this._clock = 0;
        this._streak = 0;
        this._streakAt = -9;
        this._sigEase = 0;
        this._slow = null;
        this._hud();
    }

    /** The signature trick in the air now, or "". */
    get signature() {
        return this.sig.trick?.name || "";
    }

    /** Fill (or, negative, drain) the tank. `why` is for whoever listens. */
    add(amount, why = "") {
        const was = this.tank;
        this.tank = Math.min(1, Math.max(0, this.tank + amount));
        if (this.tank > was) this._gain = 0.26;
        this.lastWhy = why;
        if (this.tank >= 1 && !this.full) {
            this.full = this.filled = true;
            this.sound.full();
            rumble(0.2, 0.7, 180);
        }
        return this.tank - was;
    }

    warmUp() {
        return this.fx.warmUp();
    }

    // ------------------------------------------------------------- each frame

    /** Slow motion runs on real time, so it ends however slow the world is. */
    idle(dt) {
        const s = this._slow;
        if (!s) return;
        s.t += dt;
        const k = Math.min(1, Math.max(0, (s.t - s.hold) / s.out));
        this.game.timeScale = s.to + (1 - s.to) * k * k * (3 - 2 * k);
        if (k >= 1) {
            this.game.timeScale = 1;
            this._slow = null;
        }
    }

    _slowTo(to, hold, out) {
        this._slow = { to, hold, out, t: 0 };
        this.game.timeScale = to;
    }

    pre(dt) {
        const ch = this.ch, g = this.game;
        this.filled = false;
        for (const ev of g.runs.events) if (ev.kind === "runStart") this._reset();
        // Put somewhere else since the last frame: whatever was going on is over.
        if (Math.hypot(ch.position.x - this._at.x, ch.position.z - this._at.z) > 8) this._moved();
        this._from.x = ch.position.x;
        this._from.z = ch.position.z;
        if (!(dt > 0)) return;
        const h = Math.min(dt, 1 / 30);
        this._clock += h;

        // ------------------------------------------------ the signature trick
        const air = !ch.grounded && !ch.rail && !ch.captor && ch.bail <= 0;
        if (this.sig.open && (ch.captor || (ch.grounded && !ch.report))) this.sig.cancel();
        let took = false;
        if (this.full && air && !this.sig.trick && input.signaturePressed) {
            const T = pick(input, ch);
            if (this.airLeft() > needs(T) * AIR_SHARE) {
                this._startSignature(T);
                took = true;
            }
        }
        if (this.sig.trick) {
            const was = this.sig.done;
            this.sig.advance(h, input.signatureHeld);
            if (this.sig.done && !was) {
                this.sound.home();
                rumble(0.4, 0.3, 80);
            }
            // The hands and the stick are busy: no grabs, and any spin only finishes itself.
            input.grab = 0;
            ch._latchX = ch._latchZ = true;
        }

        // ---------------------------------------------------------- the burn
        const down = ch.grounded || ch.rail;
        if (!input.boostHeld || took) this._spent = took;
        if (input.boostClick && down) this._latch = !this._latch;
        const want = (input.boostHeld && !this._spent) || this._latch;
        const can = ch.bail <= 0 && !ch.captor && !this.sig.trick;
        const lit = this.active;
        if (this.active) this.active = want && can && this.tank > 0;
        else this.active = want && can && down && this.tank >= LIGHT_MIN;
        if (this._latch && !this.active && (lit || down)) this._latch = false;
        if (this.active && !lit) this._ignite();
        if (this.active && down) {
            this.tank -= h / BURN_T;
            if (this.tank <= 0) {
                this.tank = 0;
                this.active = this._latch = false;
                this._spent = true;
            }
        }
        if (this.tank < 0.985) this.full = false;
        if (lit && !this.active) this.sound.out();
        this.burning = this.active && !!down;

        // What the rider's physics get of it, for this step only: see `step`.
        let thrust = 0;
        if (this.burning && ch.grounded) {
            thrust = ch.pipeRide.active ? PIPE_THRUST * Math.max(0, Math.cos(ch.facing)) : THRUST;
            if (!ch.pipeRide.active) this._cap = CAP;
        }
        if (this.burning && ch.rail) ch._railSpeed = Math.max(ch._railSpeed, Math.min(RAIL_MAX, ch._railSpeed + RAIL_THRUST * h));
        if (!this.active || ch.pipeRide.active) this._cap = Math.max(0, this._cap - CAP_FALL * h);
        const cap = Math.max(0, this._cap - ch.ext.cap);
        this._applied = { thrust, cap };
        ch.ext.thrust += thrust;
        ch.ext.cap += cap;
    }

    step(dt) {
        const ch = this.ch, a = this._applied;
        if (a) {
            ch.ext.thrust -= a.thrust;
            ch.ext.cap -= a.cap;
            this._applied = null;
        }
        this._at.x = ch.position.x;
        this._at.z = ch.position.z;
        this.nearMisses.length = 0;
        if (!(dt > 0)) return;

        // Landed, or slammed: what became of the trick.
        const r = ch.report?.kind === "air" ? ch.report : null;
        const s = this.sig;
        if (s.trick || s.done) {
            const T = s.trick, name = s.done?.name || T.name;
            if (ch.bail > 0) {
                if (r) r.signature = { name, points: 0 };
                if (s.open) s.fail();
                else s.cancel();
            } else if (r) {
                r.signature = s.done;
                this._landed(T);
                // Whatever is left of the pose eases out on the snow.
                s.done = null;
            } else if (ch.grounded && !s.trick) s.done = null;
        }
        if (ch.bail <= 0) this._near();
    }

    score(dt) {
        if (!(dt > 0)) return;
        for (const ev of this.game.tricks.events) {
            if (ev.kind === "land" && !ev.signature && ev.points > 0) {
                this.add(LAND_MAX * (1 - Math.exp(-ev.points / LAND_P)), "trick");
            } else if (ev.kind === "bail") {
                this.add(-(SPILL[0] + SPILL[1] * (ev.hit || 0.5)), "bail");
                if (this.tank < 1) this.full = false;
            } else if (ev.kind === "note" && ev.points > 0) this.add(FILL.note, "note");
            else if (ev.kind in FILL && ev.kind !== "note") this.add(FILL[ev.kind], ev.kind);
        }
        if (this.tank > 0.3) this.game.coach._show("boost");
        if (this.full) this.game.coach._show("signature");
    }

    camera(dt) {
        const g = this.game, rig = g.rig, cam = rig.camera, ch = this.ch;
        const k = this.fx.burn;
        this._sigEase += ((this.sig.trick && this.sig.back < 0 ? 1 : 0) - this._sigEase) * (1 - Math.exp(-(this.sig.trick ? 6 : 4) * dt));
        if (k > 0) ch.streak01 += 1.3 * k * (calm.matches ? 0 : 1);
        if (calm.matches) return;
        if (k > 0) {
            cam.fov *= 1 + 0.14 * k;
            if (this.burning) rig.trauma = Math.max(rig.trauma, 0.24 * k);
        }
        // Round to the side and closer, to see the trick.
        const e = this._sigEase;
        if (e > 0.002) {
            const a = 0.42 * e, c = Math.cos(a), s = Math.sin(a), z = 1 - 0.3 * e, p = ch.position;
            // About the rider, not the pivot trailing him, so he stays where he was in the frame.
            const py = p.y + 0.85, x = cam.position.x - p.x, y = cam.position.y - py, w = cam.position.z - p.z;
            cam.position.set(p.x + (x * c + w * s) * z, py + y * z, p.z + (w * c - x * s) * z);
            cam.rotation.y += a;
            for (const v of [rig.right, rig.up, rig.forward]) v.set(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
        }
    }

    draw(dt) {
        const g = this.game, ch = this.ch;
        this.sig.placeBoard(dt);
        g.board.mesh.computeWorldMatrix(true);
        if (this.sig.trick) this.fx.sigColor = this.sig.trick.color;
        // In the air the flame idles: nothing burns there.
        this.fx.draw(dt, this.active ? (this.burning ? 1 : 0.35) : 0, this.sig.trick ? this.sig.w : 0);
        this._rim();
        if (this.burning && ch.grounded && dt > 0) this._roost(dt);
        this.sound.burn(dt > 0 && this.active ? (this.burning ? 1 : 0.3) : 0, this.tank);
        if (this.burning && Math.random() < 0.35) rumble(0.18, 0.3, 50);
        this._drawHud(dt);
    }

    // -------------------------------------------------------------- the parts

    _reset() {
        this.tank = 0;
        this.full = false;
        this._moved();
    }

    _moved() {
        this.active = this._latch = false;
        this._streak = this._cap = 0;
        this.sig.cancel();
        this.sig.loose = 0;
        this.fx.clear();
    }

    _ignite() {
        const ch = this.ch, rig = this.game.rig;
        this.sound.ignite();
        rumble(0.6, 0.8, 200);
        if (!calm.matches) {
            rig.fovKick(0.1);
            rig.addTrauma(0.3);
        }
        const p = ch.position;
        this.fx.ring(p.x, p.y, p.z, ch.groundNormal, 3.4, MAGENTA, 0.35);
    }

    _startSignature(T) {
        const ch = this.ch, rig = this.game.rig;
        this.tank = 0;
        this.full = this.active = this._latch = false;
        this.sig.start(T);
        this._slowTo(0.3, 0.3, 0.45);
        this.sound.signature();
        rumble(0.9, 0.9, 260);
        if (!calm.matches) rig.fovKick(-0.08);
        const p = ch.position;
        this.fx.ring(p.x, p.y, p.z, ch.boardNormal, 4, T.color, 0.6);
    }

    _landed(T) {
        const ch = this.ch, g = this.game, p = ch.position;
        this._slowTo(0.35, 0.1, 0.25);
        this.sound.landed();
        rumble(1, 1, 300);
        if (!calm.matches) g.rig.addTrauma(0.55);
        const c = T?.color || ACID;
        this.fx.ring(p.x, p.y, p.z, ch.groundNormal, 9, c, 0.75);
        this.fx.ring(p.x, p.y, p.z, ch.groundNormal, 5, CYAN, 0.5);
        for (let i = 0; i < 110; i++) {
            const a = Math.random() * Math.PI * 2, f = 3 + Math.random() * 6;
            g.spray.emit(p.x + Math.cos(a) * 0.5, p.y + 0.1, p.z + Math.sin(a) * 0.5,
                Math.cos(a) * f + ch.velocity.x * 0.5, 1.5 + Math.random() * 5, Math.sin(a) * f + ch.velocity.z * 0.5,
                0.07 + Math.random() * 0.13, 0.9 + Math.random() * 1.3, 0, 3);
        }
    }

    /** Seconds until this air ends, on the line the rider is on. */
    airLeft() {
        const ch = this.ch, p = ch.position, v = ch.velocity, G = 17 * ch.ext.gravity;
        for (let t = 0.1; t < 3; t += 0.1) {
            const y = p.y + ch.vy * t - 0.5 * G * t * t;
            if (y < this.game.terrain.heightAt(p.x + v.x * t, p.z + v.z * t)) return t;
        }
        return 3;
    }

    /** Snow thrown up behind the board by the push. */
    _roost(dt) {
        const ch = this.ch, p = ch.position, sp = Math.max(1, ch.speed);
        const dx = ch.velocity.x / sp, dz = ch.velocity.z / sp;
        this._debt = (this._debt || 0) + 130 * dt;
        while (this._debt >= 1) {
            this._debt--;
            const s = (Math.random() - 0.5) * 5;
            this.game.spray.emit(p.x - dx * 0.9, p.y + 0.08, p.z - dz * 0.9,
                ch.velocity.x * 0.45 + dz * s, 1.5 + Math.random() * 3.6, ch.velocity.z * 0.45 - dx * s,
                0.06 + Math.random() * 0.1, 0.5 + Math.random() * 0.6, 0, 2.6);
        }
    }

    // ------------------------------------------------------------ near misses

    _near() {
        const ch = this.ch, p = ch.position, g = this.game;
        if (ch.rail || ch.captor || ch.speed < NEAR_SPEED) return;
        const dx = p.x - this._from.x, dz = p.z - this._from.z, d = Math.hypot(dx, dz);
        if (d < 1e-4 || d > 6) return;
        this._ux = dx / d; this._uz = dz / d; this._d = d;
        if (p.y - ch.groundY < NEAR_AIR) {
            const R = 3.6;
            g.trees.forEachSolidNear(p.x - R, p.z - R, p.x + R, p.z + R, this._tree);
            g.lifts.forEachSolidNear(p.x - R, p.z - R, p.x + R, p.z + R, this._tower);
            if (g.night.amount > 0.5) for (const t of g.night.pylons.values()) this._pass(t.x, t.z, 0.13, "light tower");
        }
        for (const r of g.npcs.riders) this._rider(r);
    }

    _tree = (x, z, r) => this._pass(x, z, r, "tree");
    _tower = (x, z, r) => this._pass(x, z, r, "lift tower");

    /** Did this thing go from ahead to behind on this frame's path, and how close? */
    _pass(x, z, r, what) {
        const p = this.ch.position;
        const ex = x - p.x, ez = z - p.z;
        const along = ex * this._ux + ez * this._uz;
        if (along > 0 || along + this._d <= 0) return;
        const side = ex * this._uz - ez * this._ux; // + is on the rider's right
        const gap = Math.max(0, Math.abs(side) - r - BODY);
        if (gap > NEAR_GAP) return;
        // One tree pays once, whichever way the rider comes back past it.
        const key = Math.round(x * 10) * 1e7 + Math.round(z * 10);
        if (this._recent.includes(key)) return;
        this._recent.push(key);
        if (this._recent.length > 24) this._recent.shift();
        this._nearMiss(what, gap, 1 - gap / NEAR_GAP, Math.sign(side), x, z);
    }

    _rider(r) {
        const ch = this.ch, o = r.ch, p = ch.position, q = o.position;
        const ex = q.x - p.x, ez = q.z - p.z;
        if (ex * ex + ez * ez > 9 || Math.abs(q.y - p.y) > 1.6 || o.bail > 0) return;
        const vx = ch.velocity.x - o.velocity.x, vz = ch.velocity.z - o.velocity.z, v = Math.hypot(vx, vz);
        if (v < 5) return;
        const along = (ex * vx + ez * vz) / v;
        const h = this._d / Math.max(1, ch.speed);
        if (along > 0 || along + v * h <= 0) return;
        const side = (ex * vz - ez * vx) / v;
        const gap = Math.max(0, Math.abs(side) - 2 * BODY);
        if (gap > NEAR_GAP_RIDER || this._clock - (this._riderAt.get(r) ?? -99) < 8) return;
        this._riderAt.set(r, this._clock);
        this._nearMiss("rider", gap, 1 - gap / NEAR_GAP_RIDER, Math.sign(side), q.x, q.z);
    }

    _nearMiss(what, gap, close, side, x, z) {
        this._streak = this._clock - this._streakAt < NEAR_STREAK ? this._streak + 1 : 1;
        this._streakAt = this._clock;
        const n = this._streak, fast = Math.min(1.5, this.ch.speed / 24);
        this.nearMisses.push({ what, gap, close, side, streak: n, x, z });
        this.add(NEAR_FILL * (0.55 + 0.45 * close) * fast * Math.min(1.6, 1 + 0.15 * (n - 1)), "near");
        this.sound.near(side, close, n);
        rumble(0.1 + 0.25 * close, 0.35 + 0.3 * close, 70);
        if (!calm.matches) this.game.rig.addTrauma(0.1 + 0.12 * close);
        const el = this.nearEl;
        el.textContent = n > 1 ? `Close call \u00d7${n}` : "Close call";
        el.classList.remove("on");
        void el.offsetWidth;
        el.classList.add("on");
        this._nearShow = 0.85;
    }

    // --------------------------------------------------------------- the look

    /** The board's neon rim: lime when full, white-hot while it burns. */
    _rim() {
        const m = this.game.board.material;
        const state = this.fx.burn > 0.03 || this.sig.trick ? "hot" : this.full ? "full" : "";
        const now = m._colors3.edgeColor;
        // Whoever else paints the board (a new board, say) keeps their color.
        if (now !== _rim) {
            this._rimWas = now;
            this._glowWas = m._floats.edgeGlow;
        }
        if (!state) {
            if (now === _rim) {
                m.setColor3("edgeColor", this._rimWas);
                m.setFloat("edgeGlow", this._glowWas);
            }
            return;
        }
        const c = state === "full" ? ACID : this.sig.trick ? this.sig.trick.color : CYAN;
        const k = state === "full" ? 0.75 + 0.25 * Math.sin(this._clock * 7) : 1;
        _rim.r = c[0]; _rim.g = c[1]; _rim.b = c[2];
        m.setColor3("edgeColor", _rim);
        m.setFloat("edgeGlow", (this._glowWas || 2.8) * (state === "full" || this.sig.trick ? 1.7 : 2.6) * k);
    }

    _hud() {
        const root = (this.el = document.createElement("div"));
        root.className = "boost";
        root.innerHTML = '<div class="boost-head"><span class="boost-name">Boost</span><span class="boost-state">Full</span></div>' +
            '<div class="boost-bar"><i></i></div><div class="boost-key"></div>';
        this.bar = root.querySelector("i");
        this.keyEl = root.querySelector(".boost-key");
        this.game.hud.region("left").appendChild(root);
        this.nearEl = document.createElement("div");
        this.nearEl.className = "boost-near";
        this.nearEl.setAttribute("aria-hidden", "true");
        this.callEl = document.createElement("div");
        this.callEl.className = "boost-call";
        this._shown = this._state = this._call = "";
        this._bar = -1;
        this._gain = this._nearShow = 0;
    }

    _drawHud(dt) {
        const pct = Math.round(this.tank * 200) / 200;
        if (pct !== this._bar) {
            this._bar = pct;
            this.bar.style.transform = `scaleX(${pct})`;
        }
        const state = this.active ? "burning" : this.full ? "full" : this.tank >= LIGHT_MIN ? "some" : "empty";
        const pad = input.pad ? input.scheme : "keys";
        const key = state + pad;
        if (key !== this._shown) {
            this._shown = key;
            this.el.dataset.state = state;
            const burn = pad === "keys" ? "Shift" : "L3";
            const text = state === "empty" ? "Land tricks to fill it"
                : state === "full" ? `<b>${SIG_KEY[pad]}</b> in the air: signature trick`
                : state === "burning" && pad !== "keys" ? "<b>L3</b> stops it"
                : `<b>${burn}</b> burns it`;
            this.keyEl.innerHTML = text;
        }
        if (this._gain > 0) this._gain -= dt;
        this.el.classList.toggle("gain", this._gain > 0);

        // Over the jump bar: near misses, and the signature trick when there is air for it.
        const region = this.game.hud.region("bottom");
        if (this._nearShow > 0) this._nearShow -= dt;
        // A first-ride tip has that place while it is up.
        const tip = !!this.game.coach.current;
        const near = this._nearShow > 0 && !tip;
        if (near !== !!this.nearEl.parentNode) near ? region.appendChild(this.nearEl) : this.nearEl.remove();
        const s = this.sig, ch = this.ch;
        let call = "";
        if (tip) call = "";
        else if (s.open || s.done) call = s.done ? "Land it" : s.trick.name;
        else if (this.full && !ch.grounded && !ch.rail && ch.bail <= 0 && !ch.captor && this.airLeft() > NEED) call = SIG_KEY[pad];
        if (call !== this._call) {
            this._call = call;
            this.callEl.textContent = call;
            call ? region.appendChild(this.callEl) : this.callEl.remove();
        }
    }
}

const SIG_KEY = { keys: "Shift", classic: "LB + RB", advanced: "L3 + R3" };
/** Air a trick needs, s, and the shortest one. */
const needs = (T) => OUT + T.hold + IN * HOME;
const NEED = Math.min(...Object.values(TRICKS).map(needs));
const _rim = { r: 1, g: 1, b: 1 };
