/**
 * The rail jam's setup: a drop-in deck, five features in two rows, a fence, a
 * ring of floodlights, and the back rows of the crowd.
 *
 * Down the hill from the deck (u, metres) and across it (v):
 *   u 32   a down rail (v -7), a box (0), a kinked rail (7)
 *   u 72   a kicker with a gap onto a rail (v -5), a rainbow rail (5.5)
 * The feed ramps and the kicker are built kickers in the park's own sense, the
 * rails the park's own rails, so they ride and are named like the rest. The
 * site is the nearest stretch of open snow long enough for it.
 */

import { Rail, Park } from "../../terrain/park.js";
import { RailMeshes } from "../../terrain/railMeshes.js";
import { pisteCenter, pisteHalfWidth } from "../../world/trees.js";
import { aabb, apply, geo, tube } from "../../world/lifts.js";
import { openSnow } from "./courses.js";
import { BEACON, CYAN, DARK, EDGE, Neon, PINK, STEEL, STRIP } from "./neon.js";

export const HALF_W = 10.5;
/** Where a pass is over, and where the crowd at the bottom stands. */
export const PASS_END = 111, BOTTOM = 119;
const LENGTH = 126;
export const DECK_H = 2.3;

export const FEATURES = [
    { id: "down", name: "Down rail", v: -7, u: 32, len: 13, prof: [[0, 0.55], [1, 0.55]], tag: "" },
    { id: "box", name: "Box", v: 0, u: 32, len: 11, prof: [[0, 0.45], [1, 0.45]], tag: "Box", box: true },
    { id: "kink", name: "Kinked rail", v: 7, u: 32, len: 13, prof: [[0, 0.55], [0.32, 1.0], [0.64, 0.5], [1, 0.8]], tag: "Kink" },
    { id: "gap", name: "Gap rail", v: -5, u: 71, len: 22, gap: 6, kicker: { L: 5.5, H: 1.4, W: 3.6 }, prof: [[0, 1.3], [1, 0.8]], tag: "Gap" },
    { id: "rainbow", name: "Rainbow", v: 5.5, u: 74, len: 15, prof: [[0, 0.55], [0.2, 1.2], [0.4, 1.45], [0.6, 1.45], [0.8, 1.2], [1, 0.7]], tag: "Rainbow" },
];
const FEED = { L: 3, H: 0.45, W: 2.4 };

/** Seats: v, u of the front rows, both sides and along the bottom. */
export const FRONT = [];
for (const s of [-1, 1]) for (const u of [30, 38, 47, 73, 82, 92]) FRONT.push([s * (HALF_W + 1.3 + ((u * 7) % 5) * 0.22), u]);
FRONT.push([-4.5, BOTTOM], [-1.2, BOTTOM + 0.6], [2.1, BOTTOM - 0.3], [5, BOTTOM + 0.5]);

export class Stage {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        const { scene, sky, shadows, depthPass, night } = game;
        this.neon = new Neon(game);
        this.mat = this.neon.material("jamStage");
        this.crowdMat = this.neon.material("jamCrowd");
        this.steel = this.neon.mesh("jamStage", this.mat);
        this.rows = [0, 1, 2].map((i) => this.neon.mesh("jamCrowd" + i, this.crowdMat, 1));
        /** What the park needs to be for its contact test and its mesh: my rails only. */
        this.set = { rails: new Map(), version: 0 };
        this.railMeshes = new RailMeshes(scene, sky, shadows, /** @type {any} */ (this.set));
        this.railMeshes.registerPrepass(depthPass);
        this.railMeshes.mesh.setEnabled(false);
        this.source = { railContact: (...a) => Park.prototype.railContact.apply(this.set, a) };
        this.materials = [...this.neon.materials, this.railMeshes.material];
        this.night = night;
        this.up = false;
    }

    async warmUp() {
        await this.neon.warmUp("rail jam stage", this.steel);
        await this.neon.warmUp("rail jam crowd", this.rows[0]);
        this.railMeshes.mesh.setEnabled(true);
        await this.railMeshes.warmUp();
        this.railMeshes.mesh.setEnabled(false);
    }

    /** The nearest clear site to (x, z), or null: { x, z }. */
    find(x, z) {
        const world = { park: this.game.park, trees: this.game.trees };
        const k0 = Math.round(x / 300);
        const j0 = Math.max(6, Math.round(z / 20));
        for (let d = 0; d < 90; d++) {
            for (const j of d ? [j0 + d, j0 - d] : [j0]) {
                if (j < 5) continue;
                const sz = j * 20, zm = sz + LENGTH / 2;
                const c = pisteCenter(k0, zm), room = pisteHalfWidth(k0, zm) - HALF_W - 8;
                for (let i = 0; i <= 8; i++) {
                    const sx = Math.round(c + ((i & 1 ? 1 : -1) * Math.ceil(i / 2) / 4) * room);
                    if (openSnow(world, sx, sz - 8, sz + LENGTH, HALF_W + 1.5)) return { x: sx, z: sz };
                }
            }
        }
        return null;
    }

    /** Put it all up around the site; the ground there must be known. */
    build(site) {
        const { game } = this, { park, terrain, character, lifts } = game;
        this.site = site;
        const y = (x, z) => terrain.heightfield.baseAt(x, z);
        const g = geo();
        this.kickers = [];
        this.set.rails.clear();
        for (const f of FEATURES) {
            const x = site.x + f.v, z = site.z + f.u;
            const k = { built: true, rail: false, pipe: false, x, z, yaw: 0, railLen: 0, jam: true, ...(f.kicker || FEED) };
            this.kickers.push(k);
            lifts._rampGeo(g, k, f.kicker ? PINK : CYAN, 7);
            const z0 = z + k.L + (f.gap || 0);
            const xs = [], ys = [], zs = [], n = f.prof.length - 1;
            for (const [t, h] of f.prof) {
                xs.push(x); zs.push(z0 + t * f.len); ys.push(y(x, z0 + t * f.len) + h);
            }
            // Nowhere may the snow come through a straight stretch.
            for (let i = 0; i < n; i++) {
                for (let q = 1; q < 8; q++) {
                    const t = q / 8, zq = zs[i] + (zs[i + 1] - zs[i]) * t;
                    const short = 0.3 - (ys[i] + (ys[i + 1] - ys[i]) * t - y(x, zq));
                    if (short > 0) { ys[i] += short; ys[i + 1] += short; }
                }
            }
            const r = new Rail(xs, ys, zs, { heightAt: y });
            r.box = !!f.box;
            r.reach = f.box ? 1.1 : f.gap || f.id === "rainbow" ? 1.05 : 0.85;
            if (f.tag) r.styleTag = f.tag;
            r.jam = f.id;
            this.set.rails.set(f.id, r);
        }
        this.set.version++;
        this.railMeshes.mesh.setEnabled(true);

        // The lifts replace the park's built kickers whenever theirs change:
        // ours go in with every list while the jam is on.
        const own = Park.prototype.setBuilt, mine = this.kickers;
        park.setBuilt = (list) => own.call(park, list.filter((k) => !k.jam).concat(mine));
        park.setBuilt(park.built);
        character.railSources.push(this.source);

        this._deck(g, y);
        this._fence(g, y);
        apply(this.steel, g);
        this.steel.setEnabled(true);
        this._crowd(y);
        const lamp = (v, u, tv, tu, tH = 0.6, h = 9.5) => ({
            key: "jam" + v + "," + u, spot: true, power: 2.6, x: site.x + v, z: site.z + u, h, tx: site.x + tv, tz: site.z + tu, tH,
        });
        const e = HALF_W + 3.4;
        this.night.only = [
            lamp(-e, 26, -5, 40), lamp(e, 26, 5, 40), lamp(-e, 66, -5, 80), lamp(e, 66, 5.5, 80),
            lamp(-e, 100, -4, 96), lamp(e, 100, 3, 112, 1), lamp(e, -4, 0, 10, 0.5, 8), lamp(-e, 48, 2, 58, 0.2),
        ];
        this.up = true;
    }

    /** Take it all down again. */
    clear() {
        if (!this.up) return;
        this.up = false;
        const { park, character } = this.game;
        delete park.setBuilt;
        park.setBuilt(park.built.filter((k) => !k.jam));
        const i = character.railSources.indexOf(this.source);
        if (i >= 0) character.railSources.splice(i, 1);
        if (character.rail && character.rail.jam) character.rail = null;
        this.set.rails.clear();
        this.set.version++;
        this.railMeshes.mesh.setEnabled(false);
        this.steel.setEnabled(false);
        for (const m of this.rows) m.setEnabled(false);
        this.night.only = null;
    }

    _deck(g, y) {
        const { x, z } = this.site;
        const top = y(x, z) + DECK_H, hw = 2.4;
        aabb(g, x, top - 0.1, z - 3.2, hw, 0.1, 3, [0.62, 0.64, 0.7]);
        for (const s of [-1, 1]) {
            for (const dz of [-6, -3, -0.4]) tube(g, x + s * hw, y(x + s * hw, z + dz) - 0.4, z + dz, x + s * hw, top, z + dz, 0.06, 0.06, 6, STEEL);
            tube(g, x + s * hw, top - 0.1, z - 6, x + s * hw, y(x + s * hw, z - 0.4), z - 0.4, 0.04, 0.04, 5, STEEL);
            aabb(g, x + s * (hw + 0.04), top + 0.02, z - 3.2, 0.05, 0.07, 3, PINK, EDGE);
        }
        aabb(g, x, top + 0.02, z - 0.18, hw, 0.07, 0.05, CYAN, STRIP);
    }

    /** Low boards down both sides and across the bottom, lit along the top. */
    _fence(g, y) {
        const { x, z } = this.site;
        const panel = (xa, za, xb, zb, c, a) => {
            const ya = y(xa, za), yb = y(xb, zb);
            const base = g.pos.length / 3;
            const nx = zb - za, nz = xa - xb, l = Math.hypot(nx, nz) || 1;
            for (const [px, py, pz] of [[xa, ya - 0.3, za], [xa, ya + 0.95, za], [xb, yb + 0.95, zb], [xb, yb - 0.3, zb]]) {
                g.pos.push(px, py, pz);
                g.nrm.push(nx / l, 0, nz / l);
                g.col.push(DARK[0], DARK[1], DARK[2], 0);
            }
            g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
            tube(g, xa, ya + 0.97, za, xb, yb + 0.97, zb, 0.05, 0.05, 5, c, a);
        };
        for (const s of [-1, 1]) {
            for (let u = 24, i = 0; u < 108; u += 4, i++) {
                panel(x + s * HALF_W, z + u, x + s * HALF_W, z + u + 3.7, i & 1 ? CYAN : PINK, i & 1 ? STRIP : EDGE);
            }
        }
        for (let v = -HALF_W, i = 0; v < HALF_W - 1; v += 3.5, i++) {
            panel(x + v, z + BOTTOM - 1.8, x + v + 3.3, z + BOTTOM - 1.8, i & 1 ? CYAN : PINK, i & 1 ? STRIP : EDGE);
        }
    }

    /** The back rows: plain dark figures, some holding a light, in three groups that bounce apart. */
    _crowd(y) {
        const { x, z } = this.site;
        const coats = [[0.16, 0.02, 0.05], [0.02, 0.05, 0.16], [0.02, 0.12, 0.05], [0.18, 0.09, 0.01], [0.09, 0.02, 0.14], [0.03, 0.03, 0.035]];
        const gs = this.rows.map(() => geo());
        let seed = 1;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        const person = (g, px, pz, toX, toZ) => {
            const b = y(px, pz) - 0.05, s = 0.92 + 0.16 * rnd(), c = coats[Math.floor(rnd() * coats.length)];
            const l = Math.hypot(toX - px, toZ - pz) || 1, fx = (toX - px) / l, fz = (toZ - pz) / l, rx = fz, rz = -fx;
            for (const q of [-0.11, 0.11]) tube(g, px + rx * q, b, pz + rz * q, px + rx * q * 0.8, b + 0.82 * s, pz + rz * q * 0.8, 0.09, 0.11, 6, [0.02, 0.02, 0.03]);
            tube(g, px, b + 0.78 * s, pz, px, b + 1.42 * s, pz, 0.21, 0.24, 8, c, 0, true);
            tube(g, px, b + 1.5 * s, pz, px, b + 1.76 * s, pz, 0.13, 0.11, 8, coats[Math.floor(rnd() * coats.length)], 0, true);
            const up = rnd();
            for (const q of [-1, 1]) {
                const sx = px + rx * q * 0.26, sz = pz + rz * q * 0.26, raised = q > 0 ? up > 0.35 : up > 0.7;
                const hx = sx + rx * q * 0.12 + fx * 0.2, hz = sz + rz * q * 0.12 + fz * 0.2, hy = b + (raised ? 1.95 : 0.95) * s;
                tube(g, sx, b + 1.36 * s, sz, hx, hy, hz, 0.07, 0.05, 5, c);
                if (raised && rnd() < 0.55) aabb(g, hx, hy + 0.06, hz, 0.05, 0.07, 0.05, rnd() < 0.5 ? CYAN : PINK, rnd() < 0.7 ? STRIP : BEACON);
            }
        };
        let n = 0;
        const put = (v, u) => person(gs[n++ % 3], x + v, z + u, x + v * 0.1, z + u - (u > BOTTOM ? 14 : 2));
        for (const s of [-1, 1]) {
            for (let u = 27; u < 104; u += 2.3 + rnd() * 1.6) put(s * (HALF_W + 2.6 + rnd() * 1.6), u);
        }
        for (let v = -10; v < 10; v += 1.1 + rnd() * 0.7) put(v, BOTTOM + 1.8 + rnd() * 1.6);
        this.rows.forEach((m, i) => { apply(m, gs[i]); m.setEnabled(true); });
        this.people = n;
    }

    /**
     * @param {number} t seconds
     * @param {number} hype 0..1
     * @param {number} beat 0..1, a swell after something good
     */
    draw(t, hype, beat) {
        if (!this.up) return;
        this.railMeshes.update(this.game.rig.camera.position);
        const sun = this.night._daySun;
        this.railMeshes.material.setFloat("glow", sun * (0.045 + 0.03 * beat));
        this.neon.glow(this.mat, 1 + 0.5 * hype + 0.9 * beat);
        this.neon.glow(this.crowdMat, 1 + 1.6 * hype * (0.5 + 0.5 * Math.sin(t * 9)) + beat);
        const h = 0.02 + 0.2 * hype * hype + 0.22 * beat;
        this.rows.forEach((m, i) => { m.position.y = h * Math.abs(Math.sin(t * (4.6 + i * 0.35) + i * 2.1)); });
    }
}
