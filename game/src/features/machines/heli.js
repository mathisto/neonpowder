/**
 * The helicopter: it turns up every couple of minutes, flies over the rider to
 * a big kicker down the hill and hovers past its lip. When the rider goes off
 * the kicker it slides in under the landing with a skid out, and a rider who
 * comes down on it is flown down the hill until the balance goes. Missed, it
 * follows low beside the rider for a while, where a full pop reaches a skid.
 */

import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Body, BodyRail, slideDir, pushOut } from "./body.js";
import { HELI_BOXES, ROTOR, SKID } from "./meshes.js";
import { reservedAt } from "../../world/reserve.js";
import { nameTag } from "../../render/hardware/hardware.js";
import { brandIndex } from "../../brands/brands.js";

/** Riding time before the first visit, and between visits, s. */
const FIRST = 50;
const EVERY = 80;
const EVERY_MORE = 45;
/** A kicker worth hovering at: height, m, and how far down the hill it is looked for, m. */
const KICK_H = 1.6;
const LOOK_NEAR = 150;
const LOOK_FAR = 430;
const LOOK_X = 80;
/** How long it hovers, follows low, and carries, s. */
const HOVER_MAX = 40;
const LOW_FOR = 16;
const CARRY_STEADY = 5;
/** Flying height with a rider on a skid, and beside the rider on the low pass, m. */
const CARRY_H = 5.5;
const LOW_H = 3.6;
const CARRY_V = 14;
/** Gravity in the controller, m/s^2. */
const G = 17;
/** Vertical speed of the rider past the skid at the catch, and sideways, m/s. */
const SINK = 2.4;
const SLIP = 2.6;
/** Hardest it pulls toward a catch, m/s^2. */
const PULL = 42;
const REACH = 90;
/** The rotor's turn, rad/s. */
export const ROTOR_RATE = ROTOR.rate;
/** It flies for the travel company. */
const NAME = nameTag(brandIndex("longway"));
/** Distance kept from a lift or gondola line, m. */
const LINE_KEEP = 15;

const _v = { x: 0, y: 0, z: 0 };
const _a = { x: 0, y: 0, z: 0 };
const _p = new Vector3();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Heli {
    /** @param {*} game @param {import("./gondola.js").Gondolas} gondolas */
    constructor(game, gondolas) {
        this.game = game;
        this.gondolas = gondolas;
        this.body = new Body();
        /** "away", "in", "hover", "low", "catch", "carry" or "leave". */
        this.state = "away";
        this.wait = FIRST;
        this.t = 0;
        this.p = { x: 0, y: 0, z: 0 };
        this.v = { x: 0, y: 0, z: 0 };
        this.yaw = 0; this.pitch = 0; this.roll = 0;
        this.rotor = 0;
        this.side = 1;
        this.kicker = null;
        this.aim = { x: 0, y: 0, z: 0 };
        this.time = 0;
        this.visits = 0;
        this._catch = { left: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
        this._snow = 0;
        this.rails = [-1, 1].map((s) => {
            const r = new BodyRail(this.body, [[s * SKID.x, 0, -SKID.z], [s * SKID.x, 0, SKID.z]], {
                styleTag: "Skid", entry: 0, minSpeed: 0, friction: 15, worth: 1.5, bonus: 1500, shake: 1.5,
                reach: 0.95, above: 0.9, below: 0.7,
                // A crouched dismount must fit under the rotor. Keep the
                // relative rise below a meter, even on a climbing skid.
                dismountPop: 5.2,
            });
            r.machine = this;
            r.side = s;
            return r;
        });
    }

    get here() { return this.state !== "away"; }

    /** Bring it in now, to `kicker` or to the best one ahead (also for tests). */
    call(kicker = this._pick()) {
        const p = this.game.character.position;
        this.visits++;
        this.kicker = kicker;
        this.side = Math.random() < 0.5 ? -1 : 1;
        this.body.fresh = true;
        this.p.x = p.x - this.side * 30; this.p.z = p.z - 130;
        this.p.y = this._floor(p.x, p.z) + 40;
        this.v.x = 0; this.v.y = 0; this.v.z = 42;
        this.yaw = 0;
        this._go(kicker ? "in" : "low");
    }

    dismiss() {
        if (this.here && this.state !== "leave") this._go("leave");
    }

    _go(state) {
        this.state = state;
        this.t = 0;
        if (state === "away") this.wait = EVERY + EVERY_MORE * Math.random();
    }

    /** The big kicker down the hill nearest the way the rider is going, or null. */
    _pick() {
        const { character: ch, park, terrain } = this.game;
        const p = ch.position;
        let best = null, cost = Infinity;
        for (const f of park.featuresIn(p.x - LOOK_X, p.z + LOOK_NEAR, p.x + LOOK_X, p.z + LOOK_FAR)) {
            if (f.pipe || f.rail || f.runout || f.H < KICK_H || !terrain.heightfield.covers(f.x, f.z + 60, 20)) continue;
            if (reservedAt(f.x, f.z)) continue; // the big jump lands far past where it hovers
            if (f.z < p.z + LOOK_NEAR || this._line(f.x, f.z + 30)) continue;
            const c = Math.abs(f.x - p.x - Math.sin(ch.facing) * 40) * 3 + Math.abs(f.z - p.z - 220) * 0.5 - f.H * 20;
            if (c < cost) { cost = c; best = f; }
        }
        return best;
    }

    /** A lift or gondola line too close to (x, z), or null. */
    _line(x, z) {
        for (const set of [this.game.lifts.active, this.gondolas.live]) {
            for (const L of set.values()) {
                if (Math.abs(x - L.x) < LINE_KEEP && z > L.sites[0] - 20 && z < L.sites[L.sites.length - 1] + 20) return L;
            }
        }
        return null;
    }

    /** Height of the snow, or of the trees and light towers standing there. */
    _floor(x, z) {
        const { terrain, trees, night } = this.game;
        if (!terrain.heightfield.covers(x, z, 4)) return this.p.y - 12;
        const g = terrain.heightAt(x, z);
        let y = g;
        for (const t of trees.near(x, z, 5)) y = Math.max(y, g + t.h);
        if (night.amount > 0.5) for (const q of night.pylons.values()) if (Math.abs(q.x - x) < 5 && Math.abs(q.z - z) < 5) y = Math.max(y, q.ly);
        return y;
    }

    /** The highest of `_floor` over the next stretch of its way. */
    _ahead() {
        let y = -Infinity;
        for (let i = 0; i < 4; i++) {
            const t = i * 0.5;
            y = Math.max(y, this._floor(this.p.x + this.v.x * t, this.p.z + this.v.z * t) - (i > 2 ? 1 : 0));
        }
        return y;
    }

    pre(dt) {
        const { character: ch } = this.game;
        if (!(dt > 0)) return;
        this.time += dt;
        this.t += dt;
        if (this.state === "away") {
            if (ch.speed > 5 && !ch.captor) this.wait -= dt;
            if (this.wait <= 0 && !ch.rail && !ch.captor && ch.bail <= 0) this.call();
            return;
        }
        const riding = ch.rail && ch.rail.machine === this;
        if (riding && this.state !== "carry") {
            this._go("carry");
            for (const r of this.rails) r.shake = 1.5;
        } else if (!riding && this.state === "carry") this._go("leave");
        this.body.begin(dt);
        this[this.state](dt, ch);
        this._pose(dt);
        const p = ch.position;
        if (this.state !== "carry" && (this.state === "leave" ? this.t > 1 : this.t > 4) && Math.hypot(this.p.x - p.x, this.p.z - p.z) > (this.state === "leave" ? 260 : 560)) this._go("away");
    }

    /** Fly toward a point: arrive over about `soft` seconds, no harder than `acc`. */
    _fly(dt, x, y, z, vx, vy, vz, soft, acc, top) {
        let wx = vx + (x - this.p.x) / soft, wy = vy + (y - this.p.y) / soft, wz = vz + (z - this.p.z) / soft;
        const w = Math.hypot(wx, wz);
        if (w > top) { wx *= top / w; wz *= top / w; }
        wy = Math.max(-16, Math.min(16, wy));
        let ax = (wx - this.v.x) * 2.6, ay = (wy - this.v.y) * 3, az = (wz - this.v.z) * 2.6;
        const a = Math.hypot(ax, ay, az);
        if (a > acc) { ax *= acc / a; ay *= acc / a; az *= acc / a; }
        this._push(dt, ax, ay, az);
    }

    _push(dt, ax, ay, az) {
        const { p, v } = this;
        _a.x = ax; _a.y = ay; _a.z = az;
        p.x += v.x * dt + 0.5 * ax * dt * dt; p.y += v.y * dt + 0.5 * ay * dt * dt; p.z += v.z * dt + 0.5 * az * dt * dt;
        v.x += ax * dt; v.y += ay * dt; v.z += az * dt;
    }

    /** Where it waits: beside the way a rider at this speed will fly, half way to the landing. */
    _post(ch) {
        const f = this.kicker, sy = Math.sin(f.yaw), cy = Math.cos(f.yaw);
        const v = Math.min(26, Math.max(14, ch.speed)), vy = v * Math.max(0.15, (2 * f.H) / f.L - 0.27) + 3;
        const t = (vy + 3) / G, on = f.L + v * t * 0.62;
        const lip = this.game.terrain.heightfield.baseAt(f.x + sy * f.L, f.z + cy * f.L) + f.H;
        const x = f.x + sy * on + cy * this.side * 5.6, z = f.z + cy * on - sy * this.side * 5.6;
        this.aim.x = x; this.aim.z = z;
        // Under the flight, so the rider comes down onto the skid from above.
        this.aim.y = Math.max(this._floor(x, z) + 2.4, lip + vy * t - 0.5 * G * t * t - 2.2);
    }

    in(dt, ch) {
        this._post(ch);
        const { aim } = this;
        const d = Math.hypot(aim.x - this.p.x, aim.z - this.p.z);
        const y = Math.max(aim.y, this._ahead() + Math.min(20, d * 0.16));
        this._fly(dt, aim.x, y, aim.z, 0, 0, 0, 1.3, 24, 46);
        this._turn(dt, d > 25 ? Math.atan2(this.v.x, this.v.z) : this.kicker.yaw, 1.8);
        if (d < 6) this._go("hover");
        this._watch(ch);
    }

    hover(dt, ch) {
        this._post(ch);
        this._fly(dt, this.aim.x, this.aim.y + 0.3 * Math.sin(this.time * 1.3), this.aim.z, 0, 0, 0, 0.8, 12, 14);
        this._turn(dt, this.kicker.yaw, 1.6);
        this._watch(ch);
        if (this.t > HOVER_MAX) this._go("low");
    }

    /** A rider in the air near enough to meet, or one who rode past. */
    _watch(ch) {
        if (this._meet(ch)) return;
        const f = this.kicker, p = ch.position;
        if (p.z > f.z + f.L + 14 && ch.grounded || Math.abs(p.x - f.x) > 110) this._go("low");
    }

    low(dt, ch) {
        const p = ch.position, vx = ch.velocity.x, vz = ch.velocity.z;
        const f = Math.atan2(vx, vz) * (ch.speed > 3 ? 1 : 0);
        let x = p.x + vx * 0.1 + Math.sin(f) * 4 + Math.cos(f) * this.side * 5;
        const z = p.z + vz * 0.1 + Math.cos(f) * 4 - Math.sin(f) * this.side * 5;
        const L = this._line(x, z + 20);
        if (L) x = L.x + (p.x >= L.x ? 1 : -1) * LINE_KEEP;
        this._fly(dt, x, this._ahead() + LOW_H - Math.min(1.6, this.v.z * 0.08), z, vx, -0.27 * vz, vz, 1.1, 26, 48);
        this._turn(dt, Math.hypot(this.v.x, this.v.z) > 6 ? Math.atan2(this.v.x, this.v.z) : 0, 2);
        if (this._meet(ch)) return;
        if (this.t > LOW_FOR && ch.grounded) this._go("leave");
    }

    /**
     * Can it be under the rider's landing? The flight is a parabola, so take
     * the moment on the way down when the rider sinks at a landing's pace, high
     * enough for the skid to be clear of the snow, and near enough to reach.
     */
    _meet(ch) {
        if (ch.grounded || ch.rail || ch.captor || ch.bail > 0 || ch.airTime < 0.04) return false;
        const p = ch.position, g = (ch.airGravity ?? G) * (ch.ext?.gravity ?? 1);
        if (Math.hypot(p.x - this.p.x, p.z - this.p.z) > REACH) return false;
        const { terrain } = this.game;
        const c = this._catch;
        const top = Math.max(0, ch.vy / g);
        let found = false;
        // The hill falls away under both of them at this pace.
        const fall = 0.27 * Math.max(0, ch.velocity.z);
        for (let t = Math.max(0.45, top + 0.12); t < top + 1.1; t += 0.05) {
            const x = p.x + ch.velocity.x * t, z = p.z + ch.velocity.z * t, y = p.y + ch.vy * t - 0.5 * g * t * t;
            if (!terrain.heightfield.covers(x, z, 4) || y - terrain.heightAt(x, z) < 0.7 + Math.max(0, g * t - ch.vy - SINK - fall) ** 2 / 34) break;
            if (this._line(x, z)) break;
            const need = 2 * Math.hypot(x - this.p.x - this.v.x * t, y - this.p.y - this.v.y * t, z - this.p.z - this.v.z * t) / (t * t);
            if (need > PULL * 0.8) continue;
            c.left = t;
            found = true;
            if (g * t - ch.vy - fall > 6.5) break;
        }
        if (!found) return false;
        const f = Math.atan2(ch.velocity.x, ch.velocity.z);
        const right = (p.x - this.p.x) * Math.cos(f) - (p.z - this.p.z) * Math.sin(f);
        c.side = right >= 0 ? 1 : -1;
        this._go("catch");
        return true;
    }

    /** Slide in under the rider: the pull that puts the skid there on time, corrected every frame. */
    catch(dt, ch) {
        const c = this._catch, p = ch.position, g = (ch.airGravity ?? G) * (ch.ext?.gravity ?? 1);
        c.left -= dt;
        if (ch.grounded || ch.rail || ch.captor || ch.bail > 0 || c.left < -0.4) return void this._go(this.t < 0.2 ? "low" : "leave");
        const T = Math.max(c.left, 0), f = Math.atan2(ch.velocity.x, ch.velocity.z);
        const sx = Math.cos(f) * c.side, sz = -Math.sin(f) * c.side;
        const vy = ch.vy - g * T;
        // Where the skid has to be, and how the machine moves there: rising past
        // the rider's fall and slipping out under them.
        const tx = p.x + ch.velocity.x * T - sx * SKID.x, tz = p.z + ch.velocity.z * T - sz * SKID.x;
        const ty = p.y + ch.vy * T - 0.5 * g * T * T;
        const ux = ch.velocity.x + sx * SLIP * Math.min(1, T * 4), uz = ch.velocity.z + sz * SLIP * Math.min(1, T * 4), uy = Math.max(-12, vy + SINK);
        const { v, p: q } = this;
        let ax, ay, az;
        if (T > 0.12) {
            // The cubic from here and this speed to there and that speed, in T.
            ax = (6 * (tx - q.x)) / (T * T) - (4 * v.x + 2 * ux) / T;
            ay = (6 * (ty - q.y)) / (T * T) - (4 * v.y + 2 * uy) / T;
            az = (6 * (tz - q.z)) / (T * T) - (4 * v.z + 2 * uz) / T;
        } else {
            ax = (tx - q.x) * 40 + (ux - v.x) * 12;
            ay = (ty - q.y) * 40 + (uy - v.y) * 12;
            az = (tz - q.z) * 40 + (uz - v.z) * 12;
        }
        const a = Math.hypot(ax, ay, az);
        const lim = T > 0.12 ? PULL : PULL * 1.6;
        if (a > lim) { ax *= lim / a; ay *= lim / a; az *= lim / a; }
        this._push(dt, ax, ay, az);
        // Never into the snow.
        const low = this.game.terrain.heightAt(q.x, q.z) + 0.6;
        if (q.y < low) { q.y = low; v.y = Math.max(v.y, 0); }
        this._turn(dt, f, 5);
    }

    carry(dt, ch) {
        const z = this.p.z + 20;
        let x = this.p.x + ch.velocity.x * 0.4;
        const L = this._line(x, z) || this._line(this.p.x, z + 30);
        if (L) x = L.x + (this.p.x >= L.x ? 1 : -1) * (LINE_KEEP + 3);
        const v = Math.max(CARRY_V, Math.hypot(this.v.x, this.v.z) - 6 * dt);
        const vx = Math.max(-6, Math.min(6, (x - this.p.x) * 0.6));
        const h = this._ahead() + CARRY_H;
        const vy = Math.max(-7, Math.min(9, (h - this.p.y) * 1.4 - 0.27 * v * 0.6));
        const late = Math.max(0, this.t - CARRY_STEADY);
        this._push(dt, (vx - this.v.x) * 1.4, Math.max(-9, Math.min(14, (vy - this.v.y) * 2.5)), (v - this.v.z) * 1.2);
        this._turn(dt, Math.atan2(this.v.x, this.v.z), 1.4);
        // It holds steady for a few seconds, then tries to shake the rider off.
        for (const r of this.rails) r.shake = 1.5 + late * 0.9;
        this._buck = late;
    }

    leave(dt) {
        const s = this.side;
        this._push(dt, (s * 16 - this.v.x) * 0.9, (15 - this.v.y) * 1.6, (30 - this.v.z) * 0.8);
        const low = this._ahead() + 3;
        if (this.p.y < low) this.v.y = Math.max(this.v.y, 14);
        this._turn(dt, Math.atan2(this.v.x, this.v.z), 1.6);
    }

    _turn(dt, yaw, rate) {
        this.yaw += Math.max(-rate * dt, Math.min(rate * dt, wrap(yaw - this.yaw)));
    }

    _pose(dt) {
        const f = this.yaw, sy = Math.sin(f), cy = Math.cos(f);
        const fwd = _a.x * sy + _a.z * cy, side = _a.x * cy - _a.z * sy;
        // Level out as the skid reaches the rider, and stay level with one aboard.
        const calm = this.state === "catch" ? Math.min(1, Math.max(0, this._catch.left) * 1.4) * 0.7 : this.state === "carry" ? 0.35 : 1;
        const fast = (this.v.x * sy + this.v.z * cy) * 0.004;
        const wantP = Math.max(-0.3, Math.min(0.3, fwd * 0.016 + fast)) * calm;
        const buck = this.state === "carry" ? Math.min(0.2, (this._buck || 0) * 0.05) : 0;
        const wantR = Math.max(-0.45, Math.min(0.45, side * 0.03)) * calm + (0.02 + buck) * Math.sin(this.time * 2.7);
        const k = 1 - Math.exp(-5 * dt);
        this.pitch += (wantP - this.pitch) * k;
        this.roll += (wantR - this.roll) * k;
        this.body.setEuler(this.p.x, this.p.y, this.p.z, f, this.pitch, this.roll);
        this.rotor = (this.rotor + dt * ROTOR_RATE) % (Math.PI * 2);
    }

    railContact(px, py, pz, pos, vel, vy, grounded) {
        // A skid moving up into a rising board must not pick it up.
        if (!this.here || grounded || vy > 0 || this.state === "leave" || this.body.fresh || Math.abs(pos.x - this.p.x) > 8 || Math.abs(pos.z - this.p.z) > 8) return null;
        for (const r of this.rails) {
            const hit = r.contact(px, py, pz, pos, vel, vy, grounded);
            if (hit) {
                hit.dir = slideDir(r, vel, vy);
                return hit;
            }
        }
        return null;
    }

    collide(ch, rig, was) {
        if (!this.here || this.body.fresh) return;
        const p = ch.position;
        if (Math.abs(p.x - this.p.x) > 9 || Math.abs(p.z - this.p.z) > 9) return;
        // Allow the skid to slide underneath a descending rider. A rider
        // jumping up into the disc still hits it, even during interception.
        const catching = this.state === "catch" || (this.state === "leave" && this.t < 0.7);
        if (ch.bail <= 0) {
            const a = this.body.into(was.x, was.y, was.z, _a, this.body.p);
            const q = this.body.into(p.x, p.y, p.z, _v);
            const up = ch.vy > 0 && !ch.grounded && a.y < ROTOR.y && q.y >= ROTOR.y;
            if (up || (!catching && a.y > ROTOR.y && q.y <= ROTOR.y)) {
                // Test at the plane crossing, including the helicopter's
                // translation and tilt between simulation samples.
                const t = (ROTOR.y - a.y) / (q.y - a.y);
                const x = a.x + (q.x - a.x) * t, z = a.z + (q.z - a.z) * t - ROTOR.z;
                const d = Math.hypot(x, z), m = this.body.m;
                if (d < ROTOR.r) {
                    if (up) {
                        p.y = Math.max(ch.groundY, was.y);
                        ch.vy = -Math.min(ch.vy * 0.15, 2);
                    }
                    ch.crash("Hit the rotor", d ? (m[0] * x + m[8] * z) / d : m[0],
                        d ? (m[2] * x + m[10] * z) / d : m[2], rig);
                    return;
                }
            }
        }
        if (catching) return;
        pushOut(this.body, HELI_BOXES, ch, rig, "Hit a helicopter");
    }

    draw(dt, kit) {
        if (!this.here) return;
        const m = this.body.m, d = kit.heli.distance(this.p.x, this.p.z);
        kit.heliBody.add(m, d);
        kit.heliBody.mark(0, NAME);
        kit.heliGlass.add(m, d);
        kit.heliPilot.add(m, d);
        kit.heliPilot.mark(4, 0);
        for (const s of [kit.heliHub, kit.heliBlades]) spin(s, m, 0, ROTOR.y, ROTOR.z, this.rotor, d);
        kit.rotor.put(m, 0, ROTOR.y, ROTOR.z, this.rotor, false);
        kit.tail.put(m, -0.2, 2.15, -6.5, this.rotor * 3, true);
        // Snow blown out from under it.
        const { terrain, spray } = this.game;
        if (!(dt > 0) || !terrain.heightfield.covers(this.p.x, this.p.z)) return;
        const h = this.p.y - terrain.heightAt(this.p.x, this.p.z);
        if (h > 14) return;
        this._snow += (1 - h / 14) * 150 * dt;
        while (this._snow >= 1) {
            this._snow -= 1;
            const a = Math.random() * Math.PI * 2, r = 2.5 + Math.random() * 4.5, o = 5 + Math.random() * 6;
            const x = this.p.x + Math.cos(a) * r, z = this.p.z + Math.sin(a) * r;
            spray.emit(x, terrain.heightAt(x, z) + 0.1, z, Math.cos(a) * o + this.v.x * 0.3, 0.5 + Math.random() * 1.8, Math.sin(a) * o + this.v.z * 0.3,
                0.12 + Math.random() * 0.22, 0.6 + Math.random() * 0.8, 0, 1.8, 0.4);
        }
    }

    /** The searchlight's place, for the lights. */
    lamp(out) {
        return this.body.out(0, 0.45, 2.0, out || _p);
    }
}

/** A part turned about the body's up axis, at a local point. */
function spin(set, m, x, y, z, a, d) {
    const at = set.next(d);
    if (!at) return;
    const { buf: b, o } = at, c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < 3; i++) {
        const X = m[i], Y = m[4 + i], Z = m[8 + i];
        b[o + i] = X * c - Z * s;
        b[o + 4 + i] = Y;
        b[o + 8 + i] = X * s + Z * c;
        b[o + 12 + i] = X * x + Y * y + Z * z + m[12 + i];
    }
    b[o + 3] = b[o + 7] = b[o + 11] = 0;
    b[o + 15] = 1;
}
