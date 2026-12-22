/**
 * Gondola lines: towers and stations of their own, a thick cable each way that
 * is ground like a chairlift's, and big cabins gliding along it. The cable runs
 * in a slot along a cabin's roof, so a slide goes from the cable over a roof and
 * back onto the cable without leaving it.
 *
 * The line's plan has the same fields as a chairlift's, so the lift system's own
 * `_chairAt` and `_ropeY` say where a cabin hangs.
 */

import { hash } from "../../terrain/park.js";
import { BLOCK, COL, OVER_L, CableRail, Lifts, geo, tube, apply } from "../../world/lifts.js";
import { OUTFITS } from "../../render/people/people.js";
import { Body, BodyRail, slideDir, pushOut } from "./body.js";
import { RAMP_THROW, gondolaAt } from "./place.js";
import { CABIN, CABIN_BOXES, STATION, WAIST, WRAP } from "./meshes.js";
import { nameTag } from "../../render/hardware/hardware.js";
import { sponsorOf } from "../../brands/brands.js";

/** Cabin speed, m/s, and the spacing on the cable, m. */
export const CABIN_V = 5;
const SPACING = 58;
/** Lines are built within this reach of the rider, m, and cabins posed within the second. */
const REACH_X = 400;
const REACH_UP = 400;
const REACH_DOWN = 640;
const CABIN_FAR = 430;
/** Snow to cable at the middle of a span, tower height limits, m. */
const CLEAR = 9.2;
const H_MIN = 10;
const H_MAX = 26;
const SEGS = 16;
const CABLE_R = 0.075;
/** How far to the side of a cable a board still lands on it, m. */
const REACH_CABLE = 1.6;
const CABLE = [0.12, 0.13, 0.17];
/** The cable passes over a cabin just left for this long, s. */
const LEFT_FOR = 1.2;
/** A line adjusts its pace for a ramp's rider from this far off, to keep cabins this far from their way, m. */
const PACE_FROM = 75;
const PACE_GAP = 11;
/** Share of the lines whose cabins wear their sponsor's pattern all over, besides the one beside the first big jump. */
const P_WRAP = 0.45;
/** Height the ramps throw the board over the cable, m. */
const RAMP_OVER = 1.3;

const _q = { x: 0, y: 0, z: 0, tx: 0, tz: 1, up: false };
const _r = { x: 0, y: 0, z: 0, tx: 0, tz: 1, up: false };
const _c = { x: 0, y: 0, z: 0 };
const _at = { x: 0, y: 0, z: 0 };

export class Gondolas {
    /** @param {*} game @param {import("./meshes.js").Kit} kit */
    constructor(game, kit) {
        this.game = game;
        this.kit = kit;
        this.park = game.park;
        this.terrain = game.terrain;
        this.hf = game.terrain.heightfield;
        this.lifts = game.lifts;
        this.time = 0;
        this.live = new Map();
        /** Cable spans, both sides of every line. */
        this.rails = [];
        this.solids = [];
        /** Towers and stations standing: their line, place, snow and cable heights. */
        this.stands = [];
        /** Cabins near the rider this frame. */
        this.cabins = [];
        this._pool = new Map();
        this._cpu = -1;
        this._dirty = false;
        this._left = null;
        this._leftT = 0;
    }

    pre(dt, p) {
        this.time += dt;
        this._leftT -= dt;
        this._gather(p);
        for (const G of this.live.values()) G.want = G.H ? this._pace(G) : 1;
        this.cabins.length = 0;
        for (const G of this.live.values()) {
            if (!G.H) continue;
            const want = Math.max(0.2, Math.min(1.9, G.want));
            G.pace = (G.pace ?? 1) + (want - (G.pace ?? 1)) * Math.min(1, dt * 5);
            G.clock = (G.clock ?? this.time) + dt * G.pace;
            this._cabins(G, dt, p);
        }
    }

    /**
     * How fast a line runs, 1 as a rule. A ramp throws its rider up through the
     * height the cabins hang at, so a line whose ramp is being ridden at hurries
     * or dawdles a little to have no cabin there when the rider comes through.
     */
    _pace(G) {
        const ch = this.game.character, p = ch.position;
        if (!ch.grounded || ch.velocity.z < 3 || Math.abs(p.x - G.x) > 10) return 1;
        for (const r of G.ramps) {
            const d = r.z + OVER_L - p.z;
            if (d < 0 || d > PACE_FROM || Math.abs(p.x + (ch.velocity.x * d) / ch.velocity.z - r.x) > 4) continue;
            const t = d / Math.max(ch.velocity.z, 12) + 0.5;
            const side = r.x > G.x ? 1 : -1, way = side === G.upSide ? -1 : 1;
            for (const cab of this.cabins) {
                if (cab.G !== G || cab.side !== side || cab.turning) continue;
                const off = (cab.body.m[14] - (r.z + OVER_L + 9)) * way + CABIN_V * t;
                if (Math.abs(off) < PACE_GAP) return 1 + (Math.sign(off || 1) * (PACE_GAP - Math.abs(off) + 1)) / (CABIN_V * Math.max(t, 0.5));
            }
        }
        return 1;
    }

    _gather(p) {
        const { live, hf } = this;
        if (hf.cpuVersion !== this._cpu) {
            this._cpu = hf.cpuVersion;
            for (const G of live.values()) G.cpu = -1;
            this._dirty = true;
        }
        const k0 = Math.ceil((p.x - REACH_X) / COL), k1 = Math.floor((p.x + REACH_X) / COL);
        const j0 = Math.floor((p.z - REACH_UP) / BLOCK), j1 = Math.floor((p.z + REACH_DOWN) / BLOCK);
        for (let j = j0; j <= j1; j++) {
            for (let k = k0; k <= k1; k++) {
                const G = gondolaAt(k, j, this.park);
                if (!G || live.has(G.key) || !near(G, p)) continue;
                live.set(G.key, G);
                G.cpu = -1;
                const brand = sponsorOf("gondola", [k, j]);
                G.name = nameTag(brand);
                G.cabinName = nameTag(brand, G.first || hash(k, j, 211) < P_WRAP ? WRAP : WAIST);
                this._dirty = true;
            }
        }
        for (const [key, G] of live) {
            if (near(G, p)) continue;
            live.delete(key);
            this._dirty = true;
        }
        if (!this._dirty) return;
        this._dirty = false;
        for (const G of live.values()) if (G.cpu !== this._cpu) this._solve(G);
        this._build();
    }

    /** Ground and cable height at every tower the CPU mirror covers. */
    _solve(G) {
        G.cpu = this._cpu;
        const { hf, terrain: t } = this;
        const { x, half, sites } = G, n = sites.length;
        const covered = (z) => hf.covers(x - 8, z, 6) && hf.covers(x + 8, z, 6);
        G.g = sites.map((z) => (covered(z) ? t.heightAt(x, z) : NaN));
        const need = [];
        for (let i = 0; i < n - 1; i++) {
            const g0 = G.g[i], g1 = G.g[i + 1], za = sites[i], span = sites[i + 1] - za;
            const end0 = i === 0, end1 = i + 1 === n - 1;
            let m = Number.isNaN(g0) || Number.isNaN(g1) ? NaN : -Infinity;
            for (let s = 1; s < SEGS && !Number.isNaN(m); s++) {
                const f = s / SEGS, z = za + span * f;
                if (!covered(z)) { m = NaN; break; }
                // Next to a station the cable comes down to the wheel by design.
                if ((end0 && f < 0.35) || (end1 && f > 0.65)) continue;
                const ground = Math.max(t.heightAt(x - half, z), t.heightAt(x + half, z));
                const edge = Math.min(end0 ? f * 1.5 : 1, end1 ? (1 - f) * 1.5 : 1, 1);
                const want = ground + STATION.cable + (CLEAR - STATION.cable) * edge + 4 * 0.022 * span * f * (1 - f);
                m = Math.max(m, end0 ? (want - (1 - f) * (g0 + STATION.cable) - f * g1) / f
                    : end1 ? (want - f * (g1 + STATION.cable) - (1 - f) * g0) / (1 - f)
                        : want - (g0 + (g1 - g0) * f));
            }
            need.push(m);
        }
        G.H = sites.map((_, i) => {
            if (i === 0 || i === n - 1) return Number.isNaN(G.g[i]) ? NaN : STATION.cable;
            const a = need[i - 1], b = need[i];
            return Number.isNaN(a) || Number.isNaN(b) ? NaN : Math.min(H_MAX, Math.max(H_MIN, a, b));
        });
    }

    /** Towers, stations, cables, their solids and rails, for the lines in reach. */
    _build() {
        this.rails = [];
        this.solids = [];
        this.stands.length = 0;
        const g = geo();
        for (const G of this.live.values()) {
            const { x, half, sites } = G, n = sites.length;
            for (let i = 0; i < n; i++) {
                if (Number.isNaN(G.H[i])) continue;
                const z = sites[i], gy = G.g[i], yr = gy + G.H[i];
                if (i === 0 || i === n - 1) {
                    this.stands.push({ G, x, z, gy, yr, end: i === 0 ? -1 : 1 });
                    this._round(g, x, z, yr - CABLE_R, half, i === 0 ? -1 : 1);
                    const { hx, hz, core, coreZ, roof } = STATION;
                    this._box(x, z, core, coreZ, gy - 1, gy + 4.2, "Hit a gondola station");
                    this._box(x, z, hx, hz, gy + roof, gy + roof + 0.6, "Hit a gondola station");
                    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
                        this.solids.push({ c: true, x: x + sx * (hx - 0.3), z: z + sz * (hz - 0.5), r: 0.22, y0: gy - 1, y1: gy + roof, what: "Hit a gondola station" });
                    }
                } else {
                    this.stands.push({ G, x, z, gy, yr, end: 0 });
                    this.solids.push({ c: true, x, z, r: 0.6, y0: gy - 1, y1: yr + 0.5, what: "Hit a gondola tower" });
                    this._box(x, z, half - CABIN.hw - 0.3, 0.32, yr - 1.3, yr, "Hit a gondola tower");
                }
            }
            for (let i = 0; i < n - 1; i++) {
                if (Number.isNaN(G.H[i]) || Number.isNaN(G.H[i + 1])) continue;
                const za = sites[i], zb = sites[i + 1];
                for (const side of [-1, 1]) {
                    const cx = x + side * half, xs = [], ys = [], zs = [];
                    for (let s = 0; s <= SEGS; s++) {
                        const f = s / SEGS;
                        xs.push(cx); ys.push(this.lifts._ropeY(G, i, f)); zs.push(za + (zb - za) * f);
                    }
                    for (let s = 0; s < SEGS; s++) {
                        tube(g, xs[s], ys[s] - CABLE_R, zs[s], xs[s + 1], ys[s + 1] - CABLE_R, zs[s + 1], CABLE_R, CABLE_R, 7, CABLE, 1);
                    }
                    const r = new CableRail(xs, ys, zs, G, i, side);
                    r.styleTag = "Gondola Cable";
                    r.next = (s, dir) => this._ontoRoof(r, s, dir);
                    this.rails.push(r);
                }
            }
        }
        apply(this.kit.line, g);
        // The ramps under the cables aim at heights just solved: have the lifts ask again.
        this.lifts._srcX = NaN;
    }

    /** The cable round a station's wheel, on the side away from the line. */
    _round(g, x, z, y, r, end) {
        const N = 14;
        for (let i = 0; i < N; i++) {
            const a = (i / N) * Math.PI, b = ((i + 1) / N) * Math.PI;
            tube(g, x + r * Math.cos(a), y, z + end * r * Math.sin(a), x + r * Math.cos(b), y, z + end * r * Math.sin(b), CABLE_R, CABLE_R, 7, CABLE, 1);
        }
    }

    _box(x, z, hx, hz, y0, y1, what) {
        this.solids.push({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, y0, y1, what });
    }

    /** Ramps under the cables, for the lift system to build (see `rampSources`). */
    overRamps(x0, z0, x1, z1) {
        const out = [];
        for (const G of this.live.values()) {
            if (!G.H) continue;
            for (const r of G.ramps) {
                if (r.x < x0 || r.x > x1 || r.z < z0 || r.z > z1) continue;
                if (Number.isNaN(G.H[r.span]) || Number.isNaN(G.H[r.span + 1])) continue;
                const z = r.z + OVER_L + RAMP_THROW;
                const f = (z - G.sites[r.span]) / (G.sites[r.span + 1] - G.sites[r.span]);
                if (!this.hf.covers(r.x, z, 6)) continue;
                out.push({ key: G.key + "r" + r.span, x: r.x, z: r.z, over: [{ x: r.x, z, h: this.lifts._ropeY(G, r.span, f) + RAMP_OVER - this.hf.baseAt(r.x, z) }] });
            }
        }
        return out;
    }

    // ------------------------------------------------------------- cabins

    /** Pose the cabins of line `G` near `p`, at its clock, into `to` (a replay has its own set and clock). */
    _cabins(G, dt, p, clock = G.clock, to = this) {
        const zt = G.sites[0], zb = G.sites[G.sites.length - 1];
        const loop = 2 * (zb - zt) + 2 * Math.PI * G.half;
        const count = Math.max(1, Math.round(loop / SPACING)), gap = loop / count;
        for (let c = 0; c < count; c++) {
            const u = (c * gap + G.phase * gap + CABIN_V * clock) % loop;
            const id = G.key + ":" + c;
            let cab = to._pool.get(id);
            if (!this.lifts._chairAt(G, u, _q) || Math.abs(_q.z - p.z) > CABIN_FAR || Math.abs(_q.x - p.x) > CABIN_FAR) {
                if (cab) to._pool.delete(id);
                continue;
            }
            if (!cab) to._pool.set(id, (cab = this._cabin(G, c)));
            const len = zb - zt, arc = Math.PI * G.half;
            cab.turning = !(u < len || (u > len + arc && u < 2 * len + arc));
            cab.side = _q.x > G.x ? 1 : -1;
            // Along the cable: the roof has to follow it for the slot to hold it.
            let pitch = 0;
            if (!cab.turning && this.lifts._chairAt(G, Math.min(u + 1.5, u < len ? len : 2 * len + arc), _r)) {
                const run = Math.hypot(_r.x - _q.x, _r.z - _q.z);
                pitch = run > 0.1 ? Math.atan2(_q.y - _r.y, run) : cab.pitch;
            }
            if (to !== this) {
                cab.ridden = to.ridden === id;
                cab.pitch = to.pitches.get(id) ?? pitch;
            } else cab.pitch = cab.body.fresh ? pitch : cab.pitch + (pitch - cab.pitch) * Math.min(1, dt * 6);
            cab.body.begin(dt);
            // `_chairAt` hangs things from the chairlift rope's middle: up to this cable's top.
            cab.body.setEuler(_q.x, _q.y + 0.045, _q.z, Math.atan2(_q.tx, _q.tz), cab.pitch, 0.02 * Math.sin(to.time * 0.9 + c * 2.1) * (cab.ridden ? 0 : 1));
            to.cabins.push(cab);
        }
    }

    _cabin(G, c) {
        const body = new Body();
        const cab = { key: G.key + ":" + c, G, c, body, pitch: 0, side: 1, turning: false, ridden: false, alt: hash(G.k * 31 + G.j, c, 177) < 0.5, number: 1 + (Math.floor(hash(G.k, G.j, 178) * 99) + c) % 99, rail: null };
        cab.rail = new BodyRail(body, [[0, CABIN.deck, -CABIN.hl], [0, CABIN.deck, CABIN.hl]], {
            styleTag: "Gondola", entry: 1, minSpeed: 0.9, friction: 9, brakes: 12, worth: 2, bonus: 400,
            reach: CABIN.hw + 0.15, above: 0.9, below: 0.6,
        });
        cab.rail.machine = cab;
        cab.rail.next = (s, dir) => this._ontoCable(cab, s, dir);
        return cab;
    }

    /** Off the end of a roof, or a cabin about to swing round a station's wheel: back on the cable. */
    _ontoCable(cab, s, dir) {
        const r = cab.rail;
        if (s >= 0 && s <= r.length && !cab.turning) return null;
        const speed = this.game.character._railSpeed;
        const vz = r.dz * dir * speed + r.vz;
        const m = cab.body.m;
        const z = Math.min(cab.G.sites[cab.G.sites.length - 1] - 0.2, Math.max(cab.G.sites[0] + 0.2, m[14] + r.dz * dir * CABIN.hl));
        for (const w of this.rails) {
            if (w.lift !== cab.G || w.side !== cab.side || z < w.z0 || z > w.z1) continue;
            this._left = cab;
            this._leftT = LEFT_FOR;
            const at = w.at(z - w.z0).s;
            w.pointAt(at, _c);
            return { rail: w, s: at, dir: vz >= 0 ? 1 : -1 };
        }
        return null;
    }

    /** Along the cable and into the end of a cabin: up over its roof. */
    _ontoRoof(w, s, dir) {
        const ch = this.game.character;
        w.pointAt(s, _c);
        for (const cab of this.cabins) {
            if (cab.G !== w.lift || cab.side !== w.side || cab.turning) continue;
            if (cab === this._left && this._leftT > 0) continue;
            const q = cab.body.into(_c.x, _c.y, _c.z, _q);
            if (Math.abs(q.z) > CABIN.hl - 0.05) continue;
            const r = cab.rail;
            r.off = 0;
            const at = Math.min(r.length, Math.max(0, q.z + CABIN.hl));
            r.pointAt(at, _c);
            const rel = (w.dx * r.dx + w.dy * r.dy + w.dz * r.dz) * ch._railSpeed * dir - (r.vx * r.dx + r.vy * r.dy + r.vz * r.dz);
            return { rail: r, s: at, dir: rel >= 0 ? 1 : -1 };
        }
        return null;
    }

    railContact(px, py, pz, pos, vel, vy, grounded) {
        if (grounded) return null;
        for (const cab of this.cabins) {
            const m = cab.body.m;
            if (cab.turning || Math.abs(pos.x - m[12]) > 5 || Math.abs(pos.z - m[14]) > 6) continue;
            const hit = cab.rail.contact(px, py, pz, pos, vel, vy, grounded);
            if (hit) {
                hit.dir = slideDir(cab.rail, vel, vy);
                return hit;
            }
            // Over its roof, the roof is what the rider comes down on, not the cable in its slot.
            const q = cab.body.into(pos.x, pos.y, pos.z, _q);
            if (Math.abs(q.x) < REACH_CABLE && Math.abs(q.z) < CABIN.hl && q.y > cab.rail.pts[0][1]) return null;
        }
        // The cable, with a wider reach than a chairlift's: its ramps are as wide as the snow's.
        _at.x = pos.x; _at.y = pos.y; _at.z = pos.z;
        for (const w of this.rails) {
            const d = pos.x - w.x0;
            if (Math.abs(d) < REACH_CABLE) { _at.x = w.x0 + d * 0.6; break; }
        }
        return Lifts.prototype.railContact.call(this, px, py, pz, _at, vel, vy, grounded);
    }

    collide(ch, rig) {
        for (const cab of this.cabins) {
            const m = cab.body.m, p = ch.position;
            if (Math.abs(p.x - m[12]) > 5 || Math.abs(p.z - m[14]) > 5) continue;
            if (pushOut(cab.body, CABIN_BOXES, ch, rig, "Hit a gondola cabin")) return;
        }
        Lifts.prototype.collide.call(this, ch, rig);
    }

    forEachSolidNear(x0, z0, x1, z1, cb) {
        Lifts.prototype.forEachSolidNear.call(this, x0, z0, x1, z1, cb);
    }

    draw(kit, cabins = this.cabins) {
        for (const cab of cabins) {
            const m = cab.body.m, d = kit.cabin.distance(m[12], m[14]);
            kit.cabinBody.add(m, d);
            kit.cabinBody.mark(cab.number, cab.G.cabinName);
            kit.cabinGlass.add(m, d);
            kit.cabinRacks.add(m, d);
            kit.cabinRacks.mark((cab.number * 3) % OUTFITS, 0);
            const riders = kit.cabinRiders[cab.alt ? 0 : 1];
            riders.add(m, d);
            riders.mark((cab.number * 7) % OUTFITS, cab.number * 1.7);
        }
        for (const s of this.stands) {
            const d = kit.towers.distance(s.x, s.z, 30);
            if (s.end) {
                kit.station.stand(d, s.x, s.gy, s.z);
                kit.stationGlass.stand(d, s.x, s.gy, s.z);
                kit.stationCrew.stand(d, s.x, s.gy, s.z);
                kit.stationCrew.mark(Math.floor(hash(s.G.k, s.G.j, 179) * OUTFITS), s.z);
                const a = (-s.G.upSide * CABIN_V * (s.G.clock ?? 0)) / s.G.half;
                kit.bullWheel.stand(d, s.x, s.yr - CABLE_R, s.z, 1, 1, 1, Math.cos(a), Math.sin(a));
            } else {
                const h = (s.yr - s.gy) / kit.towers.meta.pole;
                kit.towerBase.stand(d, s.x, s.gy, s.z);
                kit.towerBase.mark(0, s.G.name);
                kit.towerPole.stand(d, s.x, s.gy, s.z, 1, h);
                kit.towerMast.stand(d, s.x, s.gy, s.z, 1, h);
                kit.towerMast.mark(0, s.G.name);
                kit.tower.stand(d, s.x, s.gy, s.z, 1, h);
                kit.tower.mark(0, s.G.name);
                kit.towerHead.stand(d, s.x, s.yr, s.z);
            }
        }
    }
}

function near(G, p) {
    return Math.abs(G.x - p.x) < REACH_X && G.sites[G.sites.length - 1] > p.z - REACH_UP && G.sites[0] < p.z + REACH_DOWN;
}
