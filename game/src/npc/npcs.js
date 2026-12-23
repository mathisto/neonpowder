import { pairUp } from "../world/resort.js";
import { groomSD } from "../terrain/groom.js";
import { cutTrack } from "../terrain/contact.js";
/**
 * Other riders: computer-driven snowboarders and skiers sharing the mountain.
 *
 * Each AI rider is a full CharacterController, the player's own physics, fed
 * by its own input object instead of the pad (see `bindControls` in the
 * controller). So they carve, launch off kickers, lock onto rails, spin, grab,
 * land sketchy and bail by exactly the rules the player rides by. A Brain
 * (brain.js) works the controls; a Puppet (crowd.js) draws the result.
 *
 * The system keeps a ring of riders around the player: mostly downhill and in
 * view, some uphill, coming past. Riders far behind or far ahead are recycled
 * into new ones. Collisions between any two riders, the player included,
 * knock the one who takes the bigger hit down; see COLLIDE.
 *
 * Every rider carries `mass` (kg) and `poise` (0..1), which decide who stays
 * up. The player's live on the player's controller (`character.mass`,
 * `character.poise`), defaulted here, for later stats to raise. (Not
 * `balance`: the controller already uses that name for the rail balance.)
 */

import { CharacterController } from "../character/controller.js";
import { Crowd, newPuppetState, stateFromController } from "./crowd.js";
import { riderStyle } from "../character/figure.js";
import { hillOutfit } from "./sponsored.js";
import { Brain, KINDS, newControls, rand } from "./brain.js";
import { mark } from "../core/perf.js";
import { CELL_X, CELL_Z, cellFeatures } from "../terrain/park.js";
import { courseAt } from "../world/slalom.js";
import { MAX_RIDERS } from "./crowd.js";

/** Half the spacing of a skier's two lines, metres. */
const SKI_GAP = 0.13;
/** Brushes the riders may queue a frame. The player's own carve is queued
 * after them and the field caps the total at 96, so the riders stay well under. */
const CARVE_BUDGET = 30;

/**
 * Collision tuning. A hit's push on a rider is the velocity change an elastic
 * bump would give it: closing speed times 2 m_other / (m_self + m_other). It
 * knocks the rider down past BASE + PER_POISE * poise. A rider moving more
 * than MUCH_FASTER times the other's speed (and at least MARGIN m/s faster)
 * plows through and stays up whatever the push.
 */
export const COLLIDE = {
    /** Contact distance between two riders' centers, m, and the height window. */
    radius: 0.8,
    height: 1.4,
    /** Closing speed under this just shoves, m/s. */
    minClosing: 1.6,
    base: 2.0,
    perPoise: 9.0,
    muchFaster: 1.8,
    margin: 4.0,
    /** Player defaults until stats exist. */
    playerMass: 75,
    playerPoise: 0.6,
};

/** The ring: spawn bands along the player's line of travel, m. */
const AHEAD_NEAR = 75, AHEAD_FAR = 150;
const BEHIND_NEAR = 35, BEHIND_FAR = 60;
const LATERAL = 60;
const DROP_BEHIND = 75, DROP_AHEAD = 240, DROP_LATERAL = 140;
export const DEFAULT_COUNT = 18;

/** Kinds by share of the crowd. */
const MIX = [["beginner", 0.32], ["cruiser", 0.38], ["park", 0.30]];

const RIG = { chaseYaw: 0, addTrauma() {}, fovKick() {} };

let seedCounter = 1;

export class NpcRider {
    constructor(system, kind, gear, seed, puppet) {
        this.system = system;
        this.kind = kind;
        this.gear = gear;
        this.seed = seed;
        this.puppet = puppet;
        const K = KINDS[kind];
        this.mass = rand(K.mass[0], K.mass[1]);
        this.poise = rand(K.poise[0], K.poise[1]);
        this.ch = new CharacterController(system.terrain);
        this.ch.input = newControls();
        this.ch.park = system.park;
        this.brain = new Brain(this);
        this.state = newPuppetState();
        this.alive = true;
        this._wasBail = 0;
    }
}

export class NpcSystem {
    /**
     * @param {object} o
     * @param {import("@babylonjs/core/scene").Scene} o.scene
     * @param {import("../terrain/terrain.js").Terrain} o.terrain
     * @param {import("../render/sky.js").Sky} o.sky
     * @param {import("../render/shadows.js").ShadowSystem} o.shadows
     * @param {import("../terrain/park.js").Park} o.park
     * @param {import("../world/night.js").Night} o.night
     * @param {import("../vfx/particles.js").SprayField} [o.spray]
     * @param {import("../character/controller.js").CharacterController} o.player
     */
    constructor(o) {
        this.terrain = o.terrain;
        this.park = o.park;
        this.night = o.night;
        this.spray = o.spray;
        this.player = o.player;
        if (this.player.mass === undefined) this.player.mass = COLLIDE.playerMass;
        if (this.player.poise === undefined) this.player.poise = COLLIDE.playerPoise;
        this.crowd = new Crowd(o.scene, o.terrain, o.sky, o.shadows, o.wardrobe);
        /** @type {NpcRider[]} */
        this.riders = [];
        /**
         * World systems the riders steer around and never spawn inside, each
         * with forEachSolidNear(x0, z0, x1, z1, cb(x, z, r)): lifts, trees.
         */
        this.obstacles = [];
        this.count = DEFAULT_COUNT;
        this.enabled = true;
        /** Kickers or rails claimed by a park rat (by feature key), so two do not share one. */
        this.claims = new Map();
        this._courses = new Map();
        this._started = false;
        this.ms = 0;
        /** Last few knockdowns, for tests and the log: { who, by, push, t }. */
        this.events = [];
        this._t = 0;
    }

    /** Set how many riders share the mountain (0 to MAX_RIDERS). */
    setCount(n) {
        this.count = Math.max(0, Math.min(MAX_RIDERS, n | 0));
        // A feature's own riders (`guest`) stay until the feature removes them.
        for (let i = this.riders.length - 1; i >= 0 && this.riders.length > this.count; i--) {
            if (!this.riders[i].guest) this._remove(this.riders[i]);
        }
    }

    setEnabled(on) {
        this.enabled = !!on;
        this.crowd.setVisible(this.enabled);
        if (!this.enabled) this.setCount(0);
    }

    // ------------------------------------------------------------- world

    /**
     * The park features in cell (ci, cj): one, none, or a stretch of a park
     * line. The park caches them, with dx, dz (heading) and a unique key.
     */
    features(ci, cj) {
        return cellFeatures(ci, cj);
    }

    /** The slalom course in cell (ci, cj), cached. */
    course(ci, cj) {
        const key = ci * 100003 + cj;
        let c = this._courses.get(key);
        if (c === undefined) {
            c = courseAt(ci, cj);
            this._courses.set(key, c);
        }
        return c;
    }

    /** Call `fn(feature)` for every feature whose cell is near the box. */
    eachFeature(x0, z0, x1, z1, fn) {
        const i0 = Math.floor(x0 / CELL_X) - 1, i1 = Math.floor(x1 / CELL_X) + 1;
        const j0 = Math.floor(z0 / CELL_Z) - 1, j1 = Math.floor(z1 / CELL_Z) + 1;
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const f = this.features(i, j);
                for (let n = 0; n < f.length; n++) fn(f[n]);
            }
        }
    }

    eachCourse(x0, z0, x1, z1, fn) {
        const i0 = Math.floor(x0 / CELL_X) - 1, i1 = Math.floor(x1 / CELL_X) + 1;
        const j0 = Math.floor(z0 / CELL_Z) - 1, j1 = Math.floor(z1 / CELL_Z);
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const c = this.course(i, j);
                if (c && c.x1 > x0 && c.x0 < x1 && c.z1 > z0 && c.z0 < z1) fn(c);
            }
        }
    }

    /** Somewhere a rider can stand: on the height mirror, off every feature and pole. */
    _clear(x, z) {
        const hf = this.terrain.heightfield;
        if (hf.covers && !hf.covers(x, z, 40)) return false;
        if (this.park.kickerHeight(x, z) > 0) return false;
        let ok = true;
        this.eachFeature(x - 6, z - 6, x + 6, z + 6, (k) => {
            const ex = x - k.x, ez = z - k.z;
            const u = ex * k.dx + ez * k.dz, v = ex * k.dz - ez * k.dx;
            if (u > -6 && u < k.L + k.railLen + 4 && Math.abs(v) < k.W * 0.5 + 3) ok = false;
        });
        if (!ok) return false;
        for (const t of this.night.pylons.values()) {
            if ((t.x - x) ** 2 + (t.z - z) ** 2 < 9) return false;
        }
        for (const o of this.obstacles) o.forEachSolidNear(x - 4, z - 4, x + 4, z + 4, () => { ok = false; });
        if (!ok) return false;
        for (const r of this.riders) {
            const p = r.ch.position;
            if ((p.x - x) ** 2 + (p.z - z) ** 2 < 16) return false;
        }
        return true;
    }

    // ----------------------------------------------------------- spawning

    /**
     * The kind furthest below its share of MIX. Riders leave at different
     * rates (the player passes beginners, park rats outrun the player), so a
     * plain weighted draw lets the slow and the fast thin out over a run.
     */
    _pickKind() {
        const have = { beginner: 0, cruiser: 0, park: 0 };
        for (const r of this.riders) have[r.kind]++;
        const n = this.riders.length + 1;
        let best = "cruiser", gap = -Infinity;
        for (const [k, w] of MIX) {
            const g = w * n - have[k] + Math.random() * 0.5;
            if (g > gap) { gap = g; best = k; }
        }
        return best;
    }

    /** The player's line of travel: velocity, leaning on the fall line. */
    _frame() {
        const v = this.player.velocity;
        const s = Math.hypot(v.x, v.z);
        let dx = 0, dz = 1;
        if (s > 3) {
            dx = v.x / s * 0.7; dz = v.z / s * 0.7 + 0.3;
            const l = Math.hypot(dx, dz);
            dx /= l; dz /= l;
        }
        return { dx, dz, s };
    }

    /**
     * Add a rider somewhere in the ring.
     * @param {"init"|"recycle"} why
     */
    _spawn(why) {
        const kind = this._pickKind();
        const K = KINDS[kind];
        const f = this._frame();
        const p = this.player.position;
        const fast = K.speed[1] > f.s + 2;
        for (let tries = 0; tries < 12; tries++) {
            let along;
            if (why === "init") along = rand(-BEHIND_NEAR, AHEAD_FAR);
            else if (fast && Math.random() < 0.45) along = -rand(BEHIND_NEAR, BEHIND_FAR);
            else along = rand(AHEAD_NEAR, AHEAD_FAR);
            // Triangular across the hill: most riders land near the line
            // the player is riding, where the camera sees them.
            const lat = (rand(-LATERAL, LATERAL) + rand(-LATERAL, LATERAL)) * 0.5 * (along < 0 ? 0.6 : 1);
            if (Math.abs(along) < 14 && Math.abs(lat) < 10) continue;
            const x = p.x + f.dx * along + f.dz * lat;
            const z = p.z + f.dz * along - f.dx * lat;
            if (!this._clear(x, z)) continue;
            return this.spawnAt(kind, null, x, z);
        }
        return null;
    }

    /**
     * Put one rider on the snow (also the test hook).
     * @param {"beginner"|"cruiser"|"park"} kind
     * @param {"board"|"ski"|null} gear null picks by kind
     * @returns {NpcRider|null}
     */
    spawnAt(kind, gear, x, z, facing, speed) {
        const K = KINDS[kind];
        if (!K) return null;
        gear = gear || (Math.random() < K.ski ? "ski" : "board");
        const seed = (seedCounter++ * 2654435761) >>> 0;
        const puppet = this.crowd.acquire(hillOutfit(seed, gear), gear);
        if (!puppet) return null;
        const r = new NpcRider(this, kind, gear, seed, puppet);
        puppet.figure.style = riderStyle(seed, r.poise);
        const ch = r.ch;
        ch.position.set(x, this.terrain.heightAt(x, z), z);
        ch.facing = facing ?? r.brain.startFacing();
        const v = speed ?? rand(K.speed[0], K.speed[1]);
        ch.velocity.set(Math.sin(ch.facing) * v, 0, Math.cos(ch.facing) * v);
        ch.speed = v;
        this.terrain.normalAt(x, z, ch.groundNormal);
        ch.boardNormal.copyFrom(ch.groundNormal);
        this.riders.push(r);
        return r;
    }

    _remove(r) {
        this.crowd.release(r.puppet);
        r.alive = false;
        r.brain.drop();
        const i = this.riders.indexOf(r);
        if (i >= 0) this.riders.splice(i, 1);
    }

    _recycle() {
        const p = this.player.position;
        const f = this._frame();
        for (let i = this.riders.length - 1; i >= 0; i--) {
            const r = this.riders[i];
            if (r.guest) continue;
            const q = r.ch.position;
            const ex = q.x - p.x, ez = q.z - p.z;
            const along = ex * f.dx + ez * f.dz;
            const lat = Math.abs(ex * f.dz - ez * f.dx);
            const lost = !this.terrain.heightfield.covers(q.x, q.z, 30);
            if (along < -DROP_BEHIND || along > DROP_AHEAD || lat > DROP_LATERAL || lost || r.brain.stuck > 10) {
                this._remove(r);
            }
        }
        // At most two new riders a frame, so a refill never hitches.
        for (let n = 0; n < 2 && this.riders.length < this.count; n++) {
            const lead = this._spawn(this._started ? "recycle" : "init");
            if (!lead) break;
            if (n || lead.kind !== "cruiser" || this.riders.length >= this.count) continue;
            const q = lead.ch.position, side = lead.seed & 1 ? 1 : -1;
            const x = q.x - side * 4, z = q.z - 8;
            if ((x - p.x) ** 2 + (z - p.z) ** 2 < 18 ** 2 || !this._clear(x, z)) continue;
            const tail = this.spawnAt("cruiser", null, x, z, lead.ch.facing, lead.ch.speed);
            if (tail) {
                pairUp(lead, tail, side);
                break;
            }
        }
        if (this.riders.length >= this.count) this._started = true;
    }

    // ------------------------------------------------------------- update

    /**
     * Think, ride, collide and pose. After the player's update and the light
     * towers' collision pass, before the trick system reads the player's crash.
     * @param {number} dt
     * @param {import("../core/camera.js").CameraRig} rig the player's (for the player's own crash)
     */
    update(dt, rig) {
        const t0 = performance.now();
        if (!this.enabled) return;
        this._t += dt;
        if (dt > 0) this._recycle();
        this._carves = 0;
        const riders = this.riders;
        if (dt > 0) {
            for (let i = 0; i < riders.length; i++) {
                const r = riders[i];
                r.brain.think(dt);
                r.ch.update(dt, RIG);
                this.night.collide(r.ch, RIG);
                r.brain.after(dt);
                this._effects(r);
            }
            this._collide(rig);
        }
        const cam = rig.camera.position;
        for (let i = 0; i < riders.length; i++) {
            const r = riders[i];
            stateFromController(r.ch, r.state);
            r.brain.dress(r.state);
            // Far riders pose every other frame: at 80 m a frame's lag is
            // a fraction of a pixel.
            const q = r.ch.position;
            const far = (q.x - cam.x) ** 2 + (q.z - cam.z) ** 2 > 80 * 80;
            r._poseDt = (r._poseDt || 0) + dt;
            if (far && ((this._frameN + r.puppet.slot) & 1) && !r.puppet._fresh) continue;
            r.puppet.pose(r.state, r._poseDt);
            r._poseDt = 0;
        }
        this._frameN = (this._frameN || 0) + 1;
        this.ms = performance.now() - t0;
        mark("cpu npcs", this.ms);
    }

    /** Upload poses and lighting; after the shadow refit. */
    sync(cameraPos) {
        if (this.enabled) this.crowd.update(cameraPos);
    }

    /** Powder thrown by a bail or a hard landing near the camera. */
    /**
     * Riders cut the snow the way the player does, through the same
     * deformation field: one groove for a board, two thin lines for skis.
     * The field only covers 80 m around the player, and `brush` drops
     * anything outside it.
     */
    _carve(r) {
        const ch = r.ch, f = this.terrain.deform;
        const p = ch.position;
        const ax = r.cutX, az = r.cutZ;
        r.cutX = p.x;
        r.cutZ = p.z;
        if (!f || !ch.grounded || ch.rail || ch.onWater || ch.speed < 1.5) {
            r.cutX = undefined;
            return;
        }
        if (ax === undefined || this._carves >= CARVE_BUDGET) return;
        const half = f.size * 0.5;
        if (Math.abs(p.x - f.center.x) > half || Math.abs(p.z - f.center.y) > half) return;
        const pipe = ch.park?.pipeAt(p.x, p.z);
        const scale = pipe ? 1 / Math.max(0.15, Math.cos(pipe.angle)) : 1;
        const packed = !!pipe || groomSD(p.x, p.z) < 0 || ch.surface === "track";
        const ski = r.gear === "ski";
        this._carves += ski ? 2 : 1;
        const rx = Math.cos(ch.facing) * SKI_GAP / scale, rz = -Math.sin(ch.facing) * SKI_GAP;
        for (let side = ski ? -1 : 0; side <= 1; side += 2) {
            const x = side * rx, z = side * rz;
            cutTrack(f, ax + x, az + z, p.x + x, p.z + z, ch.facing, ch.carve,
                Math.min(1, ch.landImpact / 13), packed, scale, 0.88, ski);
        }
    }

    _effects(r) {
        const ch = r.ch;
        this._carve(r);
        const s = this.spray;
        if (!s) return;
        let count = 0, force = 0;
        if (ch.bailHit > 0) { count = 30 + 50 * ch.bailHit; force = 3 + 2 * ch.bailHit; }
        else if (ch.pop > 0.15) { count = 6 + 14 * ch.pop; force = 1 + ch.pop; }
        else if (ch.landImpact > 7) { count = Math.min(30, ch.landImpact * 2); force = 1 + ch.landImpact * 0.1; }
        if (!count) return;
        const p = ch.position, pl = this.player.position;
        if ((p.x - pl.x) ** 2 + (p.z - pl.z) ** 2 > 90 * 90) return;
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const rr = 0.2 + Math.random() * 0.6;
            const out = force * (0.3 + Math.random() * 0.7);
            s.emit(
                p.x + Math.cos(a) * rr, p.y + 0.05 + Math.random() * 0.3, p.z + Math.sin(a) * rr,
                Math.cos(a) * out + ch.velocity.x * 0.35, 0.8 + Math.random() * force * 0.8,
                Math.sin(a) * out + ch.velocity.z * 0.35,
                0.06 + Math.random() * 0.1, 0.8 + Math.random() * 1.2, 0, 3.5
            );
        }
    }

    /**
     * Rider against rider, the player included. See COLLIDE for the rule.
     * @param {import("../core/camera.js").CameraRig} rig
     */
    _collide(rig) {
        const rs = this.riders;
        const n = rs.length;
        for (let i = -1; i < n; i++) {
            const a = i < 0 ? this.player : rs[i].ch;
            for (let j = i + 1; j < n; j++) {
                const b = rs[j].ch;
                this._pair(a, i < 0 ? null : rs[i], b, rs[j], rig);
            }
        }
    }

    _pair(a, ra, b, rb, rig) {
        const C = COLLIDE;
        const dx = a.position.x - b.position.x, dz = a.position.z - b.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > C.radius * C.radius) return;
        if (Math.abs(a.position.y - b.position.y) > C.height) return;
        if (a.rail && b.rail) return;
        const d = Math.sqrt(d2) || 1e-3;
        // n points from b to a.
        const nx = d2 > 1e-6 ? dx / d : 1, nz = d2 > 1e-6 ? dz / d : 0;
        const closing = (b.velocity.x - a.velocity.x) * nx + (b.velocity.z - a.velocity.z) * nz;
        const ma = ra ? ra.mass : a.mass, mb = rb.mass;
        const ba = ra ? ra.poise : a.poise, bb = rb.poise;

        // Out of each other, the lighter one moved further.
        const push = C.radius - d;
        const wa = mb / (ma + mb), wb = ma / (ma + mb);
        if (!a.rail) { a.position.x += nx * push * wa; a.position.z += nz * push * wa; }
        if (!b.rail) { b.position.x -= nx * push * wb; b.position.z -= nz * push * wb; }
        if (closing < C.minClosing) return;

        const sa = a.speed, sb = b.speed;
        const hitA = closing * 2 * mb / (ma + mb);
        const hitB = closing * 2 * ma / (ma + mb);
        // Plowing through a much slower rider keeps you up, unless that rider
        // was coming at you: a head-on hit puts both down.
        const along = (a.velocity.x * b.velocity.x + a.velocity.z * b.velocity.z);
        const headOn = along < -C.margin * Math.max(1, Math.min(sa, sb));
        const plowA = !headOn && sa > sb * C.muchFaster && sa - sb > C.margin;
        const plowB = !headOn && sb > sa * C.muchFaster && sb - sa > C.margin;
        const downA = a.bail <= 0 && !plowA && hitA > C.base + C.perPoise * ba;
        const downB = b.bail <= 0 && !plowB && hitB > C.base + C.perPoise * bb;

        // Who stays up still trades momentum along the contact (restitution 0.3).
        const j = closing * 1.3;
        if (!downA && !a.rail) { a.velocity.x += nx * j * wa; a.velocity.z += nz * j * wa; }
        if (!downB && !b.rail) { b.velocity.x -= nx * j * wb; b.velocity.z -= nz * j * wb; }

        if (downA) {
            if (ra) ra.brain.knock(nx, nz, hitA);
            else a.crash("Ran into a rider", nx, nz, rig);
        }
        if (downB) rb.brain.knock(-nx, -nz, hitB);
        if (downA || downB) {
            const ev = { t: this._t, closing, a: ra ? ra.kind : "player", b: rb.kind, downA, downB, hitA, hitB };
            this.events.push(ev);
            if (this.events.length > 20) this.events.shift();
        }
    }

    /** Count by kind and gear, for the debug global. */
    census() {
        const c = { beginner: 0, cruiser: 0, park: 0, ski: 0, board: 0, down: 0 };
        for (const r of this.riders) {
            c[r.kind]++;
            c[r.gear]++;
            if (r.ch.bail > 0) c.down++;
        }
        return c;
    }

    registerPrepass(depth) { this.crowd.registerPrepass(depth); }
    get material() { return this.crowd.material; }
    async warmUp() { await this.crowd.warmUp(); }
}
