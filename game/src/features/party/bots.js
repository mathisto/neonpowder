/**
 * AI riders who play Tag and Hot potato. Each is one of the hill's riders
 * (npc/npcs.js) steered by its brain's `chase` point, the way the fights steer
 * it, so it carves, dodges trees and falls like the rest of them.
 *
 * The one who is it picks someone and goes for them, leading them and throwing
 * a snowball when they are in range. The others keep away: they run flat out
 * when it is close behind, cut to the side when it is about to reach them, and
 * hop a ball that is coming in. Out of danger they ride the park, near the pack.
 */

import { BALL, POTATO, aimAt } from "./rules.js";

const rand = (a, b) => a + Math.random() * (b - a);

/** Names and how each one plays: nerve is how close they let it come, aim how true they throw. */
export const CAST = [
    { name: "Pixel", nerve: 0.3, aim: 0.75, kind: "park" },
    { name: "Mogul", nerve: 0.7, aim: 0.55, kind: "cruiser" },
    { name: "Yuki", nerve: 0.5, aim: 0.9, kind: "park" },
    { name: "Bender", nerve: 0.9, aim: 0.45, kind: "cruiser" },
    { name: "Comet", nerve: 0.4, aim: 0.65, kind: "park" },
];

/** Further than this behind or ahead of the player, a rider is brought back, m. */
const BEHIND = 48, AHEAD = 110, WIDE = 80;

export class Bot {
    constructor(party, id, cast) {
        this.party = party;
        this.id = id;
        this.cast = cast;
        this.name = cast.name;
        this.r = null;
        this.point = { x: 0, z: 0, speed: 10, ch: null };
        this.prey = "";
        this.think = 0;
        this.juke = 0;
        this.jukeT = 0;
        this.wait = rand(0.5, 1.2);
        this.lane = rand(-1, 1);
        /** Where they like to ride, m downhill of the player: in the picture. */
        this.spot = rand(4, 24);
        this.dodged = -1;
        this.grudge = "";
    }

    /** Put on the snow near the player: beside and ahead at the start, behind the camera later. */
    place(first) {
        const { g } = this.party, { npcs, terrain, character: me } = g;
        const p = me.position, v = me.velocity, s = Math.hypot(v.x, v.z);
        const dx = s > 2 ? v.x / s : Math.sin(me.facing), dz = s > 2 ? v.z / s : Math.cos(me.facing);
        for (let tries = 0; tries < 14; tries++) {
            const along = first ? rand(8, 24) + tries : rand(-34, -22), lat = rand(-1, 1) * (first ? 14 : 12) + Math.sign(this.lane) * 3;
            const x = p.x + dx * along + dz * lat, z = p.z + dz * along - dx * lat;
            if (!npcs._clear(x, z) && tries < 13) continue;
            const speed = Math.max(9, s), facing = Math.atan2(dx, dz);
            if (!this.r || !this.r.alive) {
                const r = npcs.spawnAt(this.cast.kind, "board", x, z, facing, speed);
                if (!r) return false;
                this.r = r;
                r.poise = 0.75;
                const f = r.fighter = g.combat._npcFighter(r);
                Object.assign(f, { name: this.name, rowdy: false, kind: "cruiser" });
                Object.assign(f.f, { rowdy: false, weapon: 0, uses: 0, max: 100, stamina: 100 });
            } else {
                const ch = this.r.ch;
                ch.launchFrom("place", dx * speed, 0, dz * speed);
                ch.grounded = true;
                ch.airTime = 0;
                ch.position.set(x, terrain.heightAt(x, z), z);
                ch.groundY = ch.position.y;
                this.r.brain.down = null;
                this.r.brain.stuck = 0;
                this.r.puppet._fresh = true;
            }
            return true;
        }
        return false;
    }

    /** Keep them in the game: far off the pack, or taken off the hill, they come back behind the player. */
    band() {
        const me = this.party.g.character, r = this.r;
        if (!r || !r.alive) return this.place(false);
        const p = me.position, q = r.ch.position;
        const dz = q.z - p.z, dx = Math.abs(q.x - p.x);
        if (dz < -BEHIND || dz > AHEAD || dx > WIDE || r.brain.stuck > 4) this.place(false);
        return true;
    }

    update(dt, world) {
        const { party } = this, g = party.play, r = this.r;
        if (!r || !r.alive) return;
        const ch = r.ch, b = r.brain, f = r.fighter?.f;
        if (f) f.foe = null;
        ch.ext.thrust = 0;
        const me = g.rider(this.id);
        if (!me || !g.alive(me) || g.phase !== 1 || ch.bail > 0) { b.chase = null; return; }
        this.think -= dt;
        this.jukeT -= dt;
        const mine = g.held === me;
        // A rider is as fast as the pack needs them to be, and no faster than the snow allows.
        const pack = Math.max(8, party.g.character.speed);
        if (mine) this._hunt(dt, world, g, me, pack);
        else this._run(dt, world, g, me, pack);
        const c = this.point;
        // A push that grows with how far short of that they are, more when the player is far below.
        const want = c.speed > 0 ? c.speed : b.targetSpeed, short = want - ch.speed;
        const lag = clamp((party.g.character.position.z + 6 - ch.position.z) / 28, 0, 1);
        ch.ext.cap = party.topSpeed + (mine ? party.faster : 4 * lag);
        if (short > 0.5) ch.ext.thrust = Math.min((mine ? 5 : 3) + 13 * lag, short * 1.5);
        b.chase = c.speed > 0 ? c : null;
        if (this.throwT > 0) {
            this.throwT -= dt;
            if (this.throwT <= 0) party.botThrow(this, world);
        }
    }

    /** It: choose someone worth chasing and ride where they will be. */
    _hunt(dt, world, g, me, pack) {
        const ch = this.r.ch, p = ch.position, potato = g.kind === "potato";
        if (this.wait > 0) this.wait -= dt;
        let t = g.rider(this.prey);
        if (this.think <= 0 || !t || !g.alive(t) || t.immune > 0 || t.away) {
            this.think = rand(1.6, 3.2);
            let best = 1e9;
            t = null;
            for (const o of g.riders) {
                if (o === me || !g.alive(o) || o.away) continue;
                const q = world.body(o.id);
                if (!q) continue;
                const d = Math.hypot(q.x - p.x, q.z - p.z);
                // Near and downhill first; nobody still safe; a grudge; and in Hot potato, whoever has the most lives.
                let cost = d + (q.z < p.z - 3 ? 25 : 0) + (o.immune > 0 ? 40 : 0) + rand(0, 12);
                if (o.id === this.grudge) cost -= 10;
                if (potato) cost -= o.lives * 6;
                if (cost < best) { best = cost; t = o; }
            }
            this.prey = t ? t.id : "";
        }
        const q = t && world.body(t.id), c = this.point;
        if (!q) { c.speed = pack; c.x = p.x; c.z = p.z + 20; c.ch = null; return; }
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        const lead = Math.min(0.9, d / 22);
        c.x = q.x + q.vx * lead;
        c.z = q.z + q.vz * lead;
        c.ch = q.ch;
        const vq = Math.hypot(q.vx, q.vz);
        if (potato) {
            // Ride at throwing range, then let go; hotter, sooner.
            c.speed = Math.max(5, vq + clamp((d - 9) * 0.6, -5, 9));
            const hurry = 1 - 0.75 * g.ball.heat;
            if (g.canThrow(me.id) && !(this.throwT > 0) && this.wait <= 0 && !q.down && d < 30 && d > 2) {
                const ahead = (dx * Math.sin(ch.facing) + dz * Math.cos(ch.facing)) / (d || 1);
                if (d < 14 || g.ball.heat > 0.55 || Math.random() < 0.6 * dt) {
                    // Over the shoulder takes a moment longer.
                    this.throwT = (ahead > 0.2 ? 0.12 : 0.35) + rand(0, 0.35) * hurry;
                }
            }
        } else {
            // From behind, close fast; from ahead, sit up and let them come.
            const ahead = dz < -2;
            c.speed = ahead ? Math.max(4, vq - 7) : Math.max(9, vq + clamp(3 + d * 0.35, 3, 11));
            const fi = this.r.fighter, combat = this.party.g.combat;
            if (this.wait <= 0 && !q.down && d > 4 && d < 20 && t.immune <= 0 && g.heldFor > 1.5 && combat.mode !== "off"
                && fi && fi.f.snowCd <= 0 && !fi.f.atk && ch.grounded && !ahead) {
                this.wait = rand(1.1, 2.6);
                const target = combat.fighters.find((x) => x.ch === q.ch);
                if (target && Math.random() < 0.45 + this.cast.aim * 0.4) combat._start(fi, "throw", target);
            }
        }
    }

    /** Not it: keep away, or enjoy the hill. */
    _run(dt, world, g, me, pack) {
        const ch = this.r.ch, p = ch.position, c = this.point, b = this.r.brain;
        this.wait = rand(0.35, 0.95);
        this.throwT = 0;
        const h = g.held, q = h && world.body(h.id);
        const leader = this.party.g.character.position;
        const gap = p.z - leader.z;
        // Out of danger: stay within reach of the pack.
        const cruise = clamp(pack + clamp((this.spot - gap) * 0.35, -7, 12), 7, 42);
        if (!q) { this._drift(dt, c, p, cruise, leader); return; }
        const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 1;
        const potato = g.kind === "potato", close = potato ? 26 : 24;
        c.ch = null;

        // A ball on its way here: step aside or hop it, once it is near enough to see.
        const ball = g.ball;
        if (potato && ball.state === BALL.fly && ball.down === 0 && this.dodged !== g.epoch) {
            const bx = p.x - ball.x, bz = p.z - ball.z, bd = Math.hypot(bx, bz);
            const rvx = ball.vx - ch.velocity.x, rvz = ball.vz - ch.velocity.z, rv = Math.hypot(rvx, rvz) || 1;
            const eta = bd / rv, miss = Math.abs(bx * rvz - bz * rvx) / rv;
            if (eta < 0.62 && miss < 1.6 && bx * rvx + bz * rvz > 0) {
                this.dodged = g.epoch;
                const nerve = 0.18 + 0.22 * this.cast.nerve;
                if (Math.random() < nerve) {
                    if (Math.random() < 0.45 && ch.grounded) b._ollie = 0.16;
                    this.juke = (bx * rvz - bz * rvx > 0 ? -1 : 1) * (ch.velocity.z >= 0 ? 1 : -1);
                    this.jukeT = 0.7;
                }
            }
        }
        if (d > close && this.jukeT <= 0) { this._drift(dt, c, p, cruise, leader); return; }

        const behind = dz > -1;            // it is uphill of us
        if (this.jukeT <= 0 && d < (potato ? 16 : 11)) {
            // Within reach soon: cut across its line, away from the side it is on.
            this.juke = Math.abs(dx) > 1.5 ? Math.sign(dx) : Math.random() < 0.5 ? -1 : 1;
            if (Math.random() < 0.3) this.juke = -this.juke;
            this.jukeT = rand(0.7, 1.5) * (0.7 + 0.6 * this.cast.nerve);
            if (!potato && d < 5 && ch.grounded && Math.random() < 0.3) b._ollie = 0.2;
        }
        const side = this.jukeT > 0 ? this.juke : Math.sign(dx) || 1;
        if (behind) {
            const cut = d < 11 ? 14 : 7;
            c.x = p.x + side * cut;
            c.z = p.z + 18;
            // Flat out close up, but a bold rider lets it come a little first.
            c.speed = clamp(Math.hypot(q.vx, q.vz) + (d < 14 ? 6 : 2) - this.cast.nerve * 3, 8, 36);
        } else {
            // It is below us. Nobody can catch a rider who stays uphill, which is no
            // game: swing wide, and once wide enough, go past.
            const wide = Math.abs(dx) > 7 + 5 * (1 - this.cast.nerve);
            c.x = q.x + (Math.sign(dx) || side) * 13;
            c.z = p.z + (wide ? 24 : 13);
            c.speed = Math.max(8, Math.hypot(q.vx, q.vz) + (wide ? 8 : dz > -9 ? -3 : 3));
        }
        // Not out of sight of everyone, though.
        if (gap > 55) c.speed = Math.min(c.speed, pack - 3);
    }

    /** Nobody after them: park riders ride the park, the others carve near the pack. */
    _drift(dt, c, p, speed, leader) {
        const b = this.r.brain;
        if (this.cast.kind === "park" && Math.abs(p.x - leader.x) < 40) {
            b.targetSpeed = speed;
            c.speed = 0;
            return;
        }
        this.lane += Math.sin(this.party.time * 0.31 + this.cast.nerve * 9) * 0.24 * dt;
        c.x = leader.x + clamp(this.lane, -1.2, 1.2) * 18;
        c.z = p.z + 26;
        c.speed = speed;
        c.ch = null;
    }

    /** The throw itself: aimed like the player's, less true for some. */
    aim(world) {
        const g = this.party.play, t = g.rider(this.prey), a = world.body(this.id), q = t && world.body(t.id);
        if (!q || !a) return null;
        const o = { x: a.x, y: a.y + 1.7, z: a.z };
        const v = aimAt(o, a, q, world.ground);
        const err = (1 - this.cast.aim) * 2;
        v[0] += rand(-err, err);
        v[2] += rand(-err, err);
        return { o, v, to: t.id };
    }

    release() {
        const r = this.r;
        if (!r || !r.alive) return;
        r.brain.chase = null;
        r.ch.ext.thrust = 0;
        r.ch.ext.cap = this.party.topSpeed;
        r.fighter = null;
        r.brain.targetSpeed = rand(11, 17);
    }
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
