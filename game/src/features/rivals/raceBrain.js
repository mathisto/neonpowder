/**
 * How a rival rides a race: the ordinary rider's brain (npc/brain.js) with the
 * wandering taken out. It plans a line five times a second (planner.js), steers
 * along it, holds the pace the race asks for, takes the ramps its style likes,
 * gets up from a fall and gets itself out of a stand of trees.
 *
 * It works the same controls a player does. The only help it gets is a small
 * push (`ch.ext.thrust`) when the race wants more pace than a tuck gives.
 */

import { Brain } from "../../npc/brain.js";
import { angleDelta } from "../../character/controller.js";
import { ROWS, along, planLine } from "./planner.js";

const REPLAN = 0.2;
/** A rider this slow for this long takes a hop toward the line. */
const STUCK_SPEED = 1.2, STUCK_AFTER = 1.3;
/** Paloma's push out of a clean landing, m/s^2 and seconds. */
const LAND_PUSH = 5, LAND_FOR = 1.3;

const _p = { x: 0, z: 0 };
const _others = [];

export class RaceBrain extends Brain {
    /**
     * @param {any} r the NpcRider
     * @param {any} race raceCore.js
     * @param {any} entry this rider's place in it
     */
    constructor(r, race, entry) {
        super(r);
        this.race = race;
        this.entry = entry;
        this.style = entry.c.style;
        this.line = new Float32Array(ROWS + 1);
        this.lineZ = null;
        this.tight = 0;
        this._replan = Math.random() * REPLAN;
        this._land = 0;
        this.rescues = 0;
        this._slow = 0;
    }

    think(dt) {
        const r = this.r, ch = r.ch, I = this.in, race = this.race;
        const wasHeld = I.jumpHeld;
        I.jumpPressed = false;
        I.jumpReleased = false;
        I.moveZ = 0;
        I.grab = 0;
        I.tuck = 0;
        I.brake = 0;
        ch.ext.thrust = 0;
        this.stuck = 0;        // the race looks after its own (npcs.js would remove it)
        if (ch.captor) {       // held at the gate, or too far off to have ground under it
            I.moveX = 0;
            I.jumpHeld = false;
            this.lineZ = null;
            return;
        }

        if (this.down || ch.bail > 0) {
            I.moveX = 0;
            I.jumpHeld = false;
            if (this.target) this.drop();
            this.plan = null;
            this._afterBail = 0.35;
            this._slow = 0;
            return;
        }
        if (this._afterBail > 0) this._afterBail -= dt;
        if (ch.rail) { this._rail(dt, wasHeld); this._wasGrounded = false; return; }
        if (!ch.grounded) {
            this._air(dt, wasHeld);
            this._trick = this._trick || Math.abs(ch.spin) > 2.5 || !!I.grab;
            this._wasGrounded = false;
            return;
        }
        if (!this._wasGrounded) {
            // Lands a trick and rides out of it faster: her whole plan.
            if (this._trick && this.style.ramps > 1) this._land = LAND_FOR;
            this._trick = false;
            this.lineZ = null;
        }
        this.plan = null;
        this._wasGrounded = true;
        I.jumpHeld = false;

        // ---------------------------------------------------------- the line
        const p = ch.position;
        this._replan -= dt;
        if (this._replan <= 0 || this.lineZ === null) {
            this._replan = REPLAN;
            this._plan();
        }
        let look = Math.max(6, ch.speed * 0.5);
        along(this.line, this.lineZ, p.z, look, _p);
        let want = Math.atan2(_p.x - p.x, _p.z - p.z);
        if (this.target) {
            const w = this._approach(dt, wasHeld);
            if (w !== null) want = w;
        }
        want += this._dodge();
        want = Math.max(-1.3, Math.min(1.3, want));
        const err = angleDelta(ch.facing, want);
        I.moveX = Math.max(-1, Math.min(1, err * 3.2));

        // ------------------------------------------------------------- pace
        let tgt = race.pace(this.entry);
        // After someone in reach: match them, within what the race allows.
        const c = this.chase;
        if (c && Math.abs(c.z - p.z) < 14) tgt = Math.max(tgt * 0.84, Math.min(tgt * 1.08, c.speed));
        if (this.tight > 2.5) tgt = Math.min(tgt, 23);
        if (this.tight > 6) tgt = Math.min(tgt, 17);
        const ds = tgt - ch.speed;
        if (ds > 0) I.tuck = Math.min(1, ds * 0.6);
        else if (ds < -2.5) I.brake = Math.min(0.6, -ds * 0.12);
        if (Math.abs(err) > 1) I.brake = Math.max(I.brake, 0.3);
        if (this._land > 0) {
            this._land -= dt;
            ch.ext.thrust += LAND_PUSH;
        }
        // A tuck tops out near 32 m/s; what the pace wants past that.
        if (ds > 1) ch.ext.thrust += Math.min(race.push, ds * 0.8);

        // A caught edge now and then, less often the better they are.
        if (this.entry.c && race.started && this.entry.done === null && Math.random() < (race.falls / 60) * dt) {
            this.entry.falls++;
            this.fall();
        }

        // ------------------------------------------------------------ stuck
        this._slow = ch.speed < STUCK_SPEED ? this._slow + dt : 0;
        if (this._slow > STUCK_AFTER) this._free();
    }

    _plan() {
        const { r, race, entry, style } = this, ch = r.ch, p = ch.position;
        _others.length = 0;
        for (const e of race.entries) {
            if (e === entry) continue;
            const q = e.ch.position;
            // Someone they mean to ride at is not steered around.
            if (this.chase && this.chase.ch === e.ch) continue;
            if (Math.abs(q.z - p.z) < 70 && Math.abs(q.x - p.x) < 40) _others.push({ x: q.x, z: q.z, vx: e.ch.velocity.x, vz: e.ch.velocity.z });
        }
        for (const o of r.system.riders) {
            if (o.guest) continue;
            const q = o.ch.position;
            if (q.z - p.z < 70 && q.z > p.z - 3 && Math.abs(q.x - p.x) < 40) _others.push({ x: q.x, z: q.z, vx: o.ch.velocity.x, vz: o.ch.velocity.z });
        }
        // Lean on someone alongside: a fighter's target, or whoever is close.
        let pull = null;
        const c = this.chase;
        if (c && Math.abs(c.z - p.z) < 14 && Math.abs(c.x - p.x) < 16) pull = { x: c.x, w: 0.05 };
        else if (race.shove(entry) > 0) {
            const you = race.you.ch.position, dz = you.z - p.z;
            // Just ahead of the player: drift into their lane and sit there.
            if (dz < 2 && dz > -22 && Math.abs(you.x - p.x) < 14) pull = { x: you.x, w: 0.03 * race.shove(entry) };
        }
        this.tight = planLine({
            x: p.x, z: p.z, dir: ch.facing, speed: ch.speed, style,
            goal: race.gate(entry, 0), after: race.gate(entry, 1),
            npcs: r.system, park: r.ch.park, others: _others, pull,
        }, this.line);
        this.lineZ = p.z;
        // A kicker on the line, for a rider who wants one: line up and time the pop.
        if (style.ramps > 1 && !this.target) this._ramp();
    }

    /** Pick the kicker the planned line runs over. */
    _ramp() {
        const p = this.r.ch.position;
        let best = null;
        this.r.system.eachFeature(p.x - 40, p.z + 14, p.x + 40, p.z + 80, (k) => {
            if (k.rail || k.pipe || k.runout || k.z < p.z + 14 || k.z > p.z + 80) return;
            along(this.line, this.lineZ, k.z, 0, _p);
            if (Math.abs(_p.x - k.x) > 2.2 || (best && k.z > best.z)) return;
            // The flight is about 55 m straight on: the next gate must still be in reach.
            const land = k.z + k.L + 55, g = this.race.gate(this.entry, 0), g2 = this.race.gate(this.entry, 1);
            const off = Math.abs(k.x - g.x) - g.half + 3;
            if (off > 0.3 * Math.max(0, g.z - land)) return;
            if (g.z < land + 20 && g2 && Math.abs(k.x - g2.x) - g2.half > 0.3 * (g2.z - land)) return;
            best = k;
        });
        if (!best) return;
        this.target = best;
        this._lineQ = undefined;
        this._perfect = Math.random() < 0.6;
    }

    /** A last-moment nudge round a trunk or a pole the plan's rows straddle. */
    _dodge() {
        const { r } = this, ch = r.ch, p = ch.position;
        const fx = Math.sin(ch.facing), fz = Math.cos(ch.facing);
        const far = Math.max(7, ch.speed * 0.7);
        let bias = 0;
        const test = (x, z, rad) => {
            const ex = x - p.x, ez = z - p.z;
            const a = ex * fx + ez * fz;
            if (a < 0 || a > far) return;
            const lat = ex * fz - ez * fx, need = rad + 1.1;
            if (Math.abs(lat) >= need) return;
            bias -= (lat >= 0 ? 1 : -1) * (1 - a / far * 0.6) * (1 - Math.abs(lat) / need) * 1.1;
        };
        for (const o of r.system.obstacles) o.forEachSolidNear(p.x - far, p.z - far, p.x + far, p.z + far, test);
        for (const t of r.system.night.pylons.values()) if (Math.abs(t.x - p.x) < far && Math.abs(t.z - p.z) < far) test(t.x, t.z, 0.5);
        return Math.max(-0.8, Math.min(0.8, bias));
    }

    /** Wedged against something: a hop onto the line, a few metres on. */
    _free() {
        const ch = this.r.ch, p = ch.position;
        this._slow = 0;
        this.rescues++;
        this._plan();
        along(this.line, this.lineZ, p.z, 6, _p);
        ch.facing = Math.atan2(_p.x - p.x, _p.z - p.z);
        ch.launchFrom("hop", Math.sin(ch.facing) * 6, 4, Math.cos(ch.facing) * 6);
    }

    /** Falls in a race are short. */
    knock(nx, nz, hit) {
        super.knock(nx, nz, hit);
        this.entry.falls++;
        const p = this.r.ch.position, q = this.race.you.ch.position;
        if ((p.x - q.x) ** 2 + (p.z - q.z) ** 2 < 1.7) this.race.knocked(this.entry);
    }
}
