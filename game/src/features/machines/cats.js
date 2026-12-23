/**
 * Snowcats: tracked groomers driving loops on the groomed runs (place.js picks
 * the stretches). Each has a ramp at both ends and a cage rail over the cab
 * that joins them, so it is ridden end to end from the snow, or landed on.
 */

import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CELL_X, hash } from "../../terrain/park.js";
import { OUTFITS } from "../../render/people/people.js";
import { nameTag } from "../../render/hardware/hardware.js";
import { brandIndex } from "../../brands/brands.js";
import { Body, BodyRail, slideDir, pushOut } from "./body.js";
import { CAT_BLOCK, PASS, catLine, catRuns } from "./place.js";
import { CAT_BOXES, CAT_LINE, CAT_RAMP, CAT_RAMP_TOP } from "./meshes.js";

/** Working speed on a pass, and round the ends of the loop, m/s. */
const SPEED = 2.8;
const SPEED_TURN = 1.3;
/** Cats are kept within this reach of the rider, m. */
const REACH_X = 230;
const REACH_UP = 160;
const REACH_DOWN = 420;
/** Placement lookups that miss the cache, per frame: the first look at a stretch costs most of a millisecond. */
const LOOKUPS = 2;
/** Where the ground is read under a cat, m ahead and to the side. */
const WHEEL_Z = 2.0;
const WHEEL_X = 1.4;
/** Whose names are on them: the ones who make tools, and the ones who make wax. */
const CREWS = [brandIndex("clacker"), brandIndex("slicks")];
/** Snow off the tiller: grains a second, near the camera only. */
const TILL_RATE = 26;
const TILL_NEAR = 90;
const LAST_RUN = 1.2;

const _n = { x: 0, y: 0, z: 0 };
const _at = { x: 0, z: 0 };
const _bk = { x: 0, z: 0 };
const _p = new Vector3();

export class Cats {
    /** @param {*} game @param {number} [lookups] new stretches looked at in a frame */
    constructor(game, lookups = LOOKUPS) {
        this.game = game;
        this.lookups = lookups;
        this.park = game.park;
        this.hf = game.terrain.heightfield;
        this.time = 0;
        /** Cats near the rider, by key. */
        this.live = new Map();
        this.list = [];
        this._known = new Set();
    }

    /** Advance and pose every cat near `p`. Runs before the rider moves. */
    pre(dt, p) {
        this.time += dt;
        this._gather(p);
        for (const c of this.list) {
            c.ready = this.hf.covers(c.x, c.z, 14);
            if (!c.ready) { c.body.fresh = true; continue; }
            c.body.begin(dt);
            this._pose(c);
        }
    }

    _gather(p) {
        const { live, park } = this;
        const c0 = Math.floor((p.x - REACH_X) / CELL_X), c1 = Math.floor((p.x + REACH_X) / CELL_X);
        const b0 = Math.floor((p.z - REACH_UP) / CAT_BLOCK), b1 = Math.floor((p.z + REACH_DOWN) / CAT_BLOCK);
        let looks = this.lookups;
        let changed = false;
        for (let b = b0; b <= b1; b++) {
            for (let ci = c0; ci <= c1; ci++) {
                const id = ci * 4096 + b;
                if (!this._known.has(id)) {
                    if (looks-- <= 0) continue;
                    if (this._known.size > 3000) this._known.clear();
                    this._known.add(id);
                }
                for (const r of catRuns(ci, b, park)) {
                    if (live.has(r.key) || !this._near(r, p)) continue;
                    live.set(r.key, this._make(r));
                    changed = true;
                }
            }
        }
        for (const [key, c] of live) {
            if (this._near(c.run, p) || this.game.character.rail === c.rail) continue;
            live.delete(key);
            changed = true;
        }
        if (changed) this.list = [...live.values()];
    }

    _near(r, p) {
        return r.z1 > p.z - REACH_UP && r.z0 < p.z + REACH_DOWN && Math.abs((r.ci + 0.5) * CELL_X - p.x) < REACH_X + CELL_X;
    }

    _make(run) {
        const body = new Body();
        const len = run.z1 - run.z0, arc = Math.PI * PASS;
        const c = {
            key: run.key, run, body, len, arc,
            number: 1 + Math.floor(hash(run.ci, Math.round(run.z0), 192) * 40),
            period: (2 * len) / SPEED + (2 * arc) / SPEED_TURN,
            start: hash(run.ci, Math.round(run.z0), 191),
            name: nameTag(CREWS[hash(run.ci, Math.round(run.z0), 193) < 0.5 ? 0 : 1]),
            x: catLine(run.ci, run.z0), z: run.z0, y: 0, yaw: 0, dist: 0, till: 0, ready: false,
            rail: new BodyRail(body, CAT_LINE.map(([z, y]) => [0, y, z]), {
                styleTag: "Snowcat", entry: 3, minSpeed: 2.5, worth: 2, bonus: 150,
                reach: 0.95, above: 0.7, below: 0.7,
                mouth: { half: CAT_RAMP - 0.05, depth: 1.2, top: CAT_RAMP_TOP },
            }),
        };
        c.rail.machine = c;
        return c;
    }

    /** Where a cat's center is, `d` meters round its loop: down one pass, up the other. */
    _on(c, d, out) {
        const { len, arc, run } = c;
        const loop = 2 * (len + arc);
        d = ((d % loop) + loop) % loop;
        let z, side;
        if (d < len) { z = run.z0 + d; side = 1; }
        else if (d < len + arc) {
            const a = (d - len) / PASS;
            z = run.z1 + Math.sin(a) * PASS; side = Math.cos(a);
        } else if (d < 2 * len + arc) { z = run.z1 - (d - len - arc); side = -1; }
        else {
            const a = (d - 2 * len - arc) / PASS;
            z = run.z0 - Math.sin(a) * PASS; side = -Math.cos(a);
        }
        out.x = catLine(run.ci, z) + side * PASS;
        out.z = z;
        return out;
    }

    _pose(c) {
        let t = ((this.time / c.period + c.start) % 1) * c.period;
        const tp = c.len / SPEED, ta = c.arc / SPEED_TURN;
        let d;
        if (t < tp) d = t * SPEED;
        else if ((t -= tp) < ta) d = c.len + t * SPEED_TURN;
        else if ((t -= ta) < tp) d = c.len + c.arc + t * SPEED;
        else d = 2 * c.len + c.arc + (t - tp) * SPEED_TURN;
        c.dist = d;
        this._on(c, d + 1.2, _at);
        this._on(c, d - 1.2, _bk);
        c.yaw = Math.atan2(_at.x - _bk.x, _at.z - _bk.z);
        this._on(c, d, _at);
        c.x = _at.x; c.z = _at.z;
        const h = this.game.terrain;
        const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = fz, rz = -fx;
        const f = h.heightAt(c.x + fx * WHEEL_Z, c.z + fz * WHEEL_Z), b = h.heightAt(c.x - fx * WHEEL_Z, c.z - fz * WHEEL_Z);
        const r = h.heightAt(c.x + rx * WHEEL_X, c.z + rz * WHEEL_X), l = h.heightAt(c.x - rx * WHEEL_X, c.z - rz * WHEEL_X);
        const gf = (f - b) / (2 * WHEEL_Z), gr = (r - l) / (2 * WHEEL_X);
        _n.x = -(fx * gf + rx * gr); _n.y = 1; _n.z = -(fz * gf + rz * gr);
        const k = 1 / Math.hypot(_n.x, 1, _n.z);
        c.y = (f + b + r + l) / 4;
        c.body.set(c.x, c.y, c.z, c.yaw, _n.x * k, k, _n.z * k);
    }

    railContact(px, py, pz, pos, vel, vy, grounded) {
        for (const c of this.list) {
            if (!c.ready || Math.abs(pos.x - c.x) > 9 || Math.abs(pos.z - c.z) > 9) continue;
            const hit = c.rail.contact(px, py, pz, pos, vel, vy, grounded);
            if (hit) {
                hit.dir = slideDir(c.rail, vel, vy);
                return hit;
            }
        }
        return null;
    }

    collide(ch, rig) {
        const p = ch.position;
        for (const c of this.list) {
            if (!c.ready || Math.abs(p.x - c.x) > 8 || Math.abs(p.z - c.z) > 8) continue;
            if (pushOut(c.body, CAT_BOXES, ch, rig, "Hit a snowcat")) return;
        }
    }

    /** Solids for the other riders to steer round: three circles along each cat. */
    forEachSolidNear(x0, z0, x1, z1, cb) {
        for (const c of this.list) {
            if (!c.ready || c.x < x0 - 6 || c.x > x1 + 6 || c.z < z0 - 6 || c.z > z1 + 6) continue;
            const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
            for (let i = -1; i <= 1; i++) {
                const x = c.x + fx * i * 3.6, z = c.z + fz * i * 3.6;
                if (x > x0 && x < x1 && z > z0 && z < z1) cb(x, z, 2);
            }
        }
    }

    draw(dt, kit, cam) {
        const { spray, terrain } = this.game;
        for (const c of this.list) {
            if (!c.ready) continue;
            const m = c.body.m;
            drawCat(kit, c, m, kit.cat.distance(c.x, c.z));
            if (!(dt > 0)) continue;
            // Behind the tiller: tracks ironed out, so the corduroy shows again.
            const back = c.body.out(0, 0, -4.6, _p);
            const near = Math.hypot(back.x - cam.x, back.z - cam.z);
            if (near > TILL_NEAR) { c.cut = null; continue; }
            terrain.deform.brush(back.x, back.z, 2.3, -0.6 * dt, -0.6 * dt, -LAST_RUN * dt, 0, c.yaw, 0, 0.5);
            // A low windrow at each blade tip. Sweep the real outside arc
            // through the turnaround, decimated by distance rather than time.
            if (near < 46) {
                const edge = c.cut ??= [{}, {}];
                for (let i = 0; i < 2; i++) {
                    const tip = c.body.out(i ? 2.37 : -2.37, 0, -4.65, _p);
                    const prev = edge[i];
                    const d2 = (prev.x - tip.x) ** 2 + (prev.z - tip.z) ** 2;
                    if (d2 < .35 ** 2) continue;
                    if (d2 < 1.5 ** 2) {
                        terrain.deform.stroke(prev.x, prev.z, tip.x, tip.z, .16, .022, .021, .54, i ? 1 : -1, 1, false);
                    }
                    prev.x = tip.x;
                    prev.z = tip.z;
                }
            } else c.cut = null;
            c.till += TILL_RATE * dt;
            while (c.till >= 1) {
                c.till -= 1;
                const q = c.body.out((Math.random() - 0.5) * 4.4, 0.15 + Math.random() * 0.2, -4.7 - Math.random() * 0.6, _p);
                spray.emit(q.x, q.y, q.z,
                    -m[8] * (0.8 + Math.random()) + (Math.random() - 0.5), 0.7 + Math.random() * 1.1, -m[10] * (0.8 + Math.random()) + (Math.random() - 0.5),
                    0.07 + Math.random() * 0.12, 0.7 + Math.random() * 0.8, 0, 2.6, 0.55);
            }
        }
    }
}

/** Cleats round each track. */
const CLEATS = 54;
const _w = new Float32Array(16);

/** One cat and its running gear, turned by the ground it has covered (`c.dist`), so a replay turns them too. */
function drawCat(kit, c, m, d) {
    kit.catBody.add(m, d);
    kit.catBody.mark(c.number, c.name);
    kit.catDriver.add(m, d);
    kit.catDriver.mark(c.number % OUTFITS, c.number);
    kit.catGlass.add(m, d);
    if (d > 60) return;
    const { loop, track, trackX, wheels, wheelX, idler, sprocket } = kit.cat.meta;
    for (const s of [-1, 1]) {
        const x = s * (trackX + wheelX);
        for (let i = 0; i < wheels.length; i++) {
            const [z, y, r] = wheels[i];
            // Each wheel rides its own little bumps, on its spring.
            const lift = 0.014 * Math.sin(c.dist * 2.3 + i * 2.1 + s) * Math.sin(c.dist * 0.9 + i * 1.3);
            kit.catWheels.addTurned(m, x, y + lift, z, -c.dist / r + i, s, d);
        }
        kit.catIdlers.addTurned(m, x, idler[1], idler[0], -c.dist / idler[2], s, d);
        kit.catSprockets.addTurned(m, x, sprocket[1], sprocket[0], -c.dist / sprocket[2], s, d);
        const n = track.length, step = loop / CLEATS;
        for (let i = 0; i < CLEATS; i++) {
            // The run on the snow stands still while the cat goes over it.
            let u = (i * step - c.dist) % loop;
            if (u < 0) u += loop;
            const k = (u / loop) * n, j = Math.floor(k) % n, a = track[j], b = track[(j + 1) % n], f = k - Math.floor(k);
            const dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1;
            const tz = dz / l, ty = dy / l, z = a[0] + dz * f, y = a[1] + dy * f, X = s * trackX;
            for (let q = 0; q < 3; q++) {
                const Y = m[4 + q], Z = m[8 + q];
                _w[q] = m[q];
                _w[4 + q] = Z * ty - Y * tz;
                _w[8 + q] = Z * tz + Y * ty;
                _w[12 + q] = m[q] * X + Y * y + Z * z + m[12 + q];
            }
            _w[15] = 1;
            (i % 3 ? kit.catCleats : kit.catCleatsSnowy).add(_w, d);
        }
    }
}
