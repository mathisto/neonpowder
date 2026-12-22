/**
 * The solid pieces of the avalanche: blocks thrown out ahead of the front, the
 * line of the crack, the slabs that slide out in front and can be ridden, and
 * what sticks out of the snow after a burial.
 *
 * All of it uses the lifts' lit material and their shadow and prepass stages,
 * as thin instances: a draw call each, and none while nothing is out.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";

import { aabb, apply, geo, tube } from "../../world/lifts.js";
import { whenReady } from "../../core/gpuUtil.js";

const SNOW = [0.80, 0.84, 0.90];
const SHADE = [0.55, 0.62, 0.72];
const CRACK = [0.05, 0.08, 0.14];

const BLOCKS = 130;
const RESTING = 90;
const CRACKS = 110;
const SLABS = 4;

export const SLAB_W = 3.6, SLAB_L = 5.6, SLAB_H = 0.85;

/** A pool of one mesh, placed by matrices. */
class Pool {
    constructor(name, g, cap, scene, material) {
        const m = (this.mesh = new Mesh(name, scene));
        apply(m, g);
        m.material = material;
        m.renderingGroupId = 1;
        m.alwaysSelectAsActiveMesh = true;
        m.isPickable = false;
        m.doNotSyncBoundingInfo = true;
        this.buf = new Float32Array(16 * cap);
        this.buf[15] = 1;
        this.buf[13] = -1e4;
        m.thinInstanceSetBuffer("matrix", this.buf, 16, false);
        m.thinInstanceCount = 1;
        m.isVisible = false;
        this.n = 0;
    }

    begin() {
        this.n = 0;
    }

    /** Yaw about y, then tumble about the side axis; scaled by sx, sy, sz. */
    add(x, y, z, yaw, tip, roll, sx, sy = sx, sz = sx) {
        const o = this.n++ * 16, b = this.buf;
        const cy = Math.cos(yaw), sy0 = Math.sin(yaw), cp = Math.cos(tip), sp = Math.sin(tip);
        const cr = Math.cos(roll), sr = Math.sin(roll);
        // Rows are the piece's x, y and z axes in the world.
        const xx = cy * cr + sy0 * sp * sr, xy = cp * sr, xz = -sy0 * cr + cy * sp * sr;
        const yx = -cy * sr + sy0 * sp * cr, yy = cp * cr, yz = sy0 * sr + cy * sp * cr;
        b[o] = xx * sx; b[o + 1] = xy * sx; b[o + 2] = xz * sx; b[o + 3] = 0;
        b[o + 4] = yx * sy; b[o + 5] = yy * sy; b[o + 6] = yz * sy; b[o + 7] = 0;
        b[o + 8] = sy0 * cp * sz; b[o + 9] = -sp * sz; b[o + 10] = cy * cp * sz; b[o + 11] = 0;
        b[o + 12] = x; b[o + 13] = y; b[o + 14] = z; b[o + 15] = 1;
    }

    end() {
        this.mesh.isVisible = this.n > 0;
        if (!this.n) return;
        this.mesh.thinInstanceCount = this.n;
        this.mesh.thinInstanceBufferUpdated("matrix");
    }
}

export class Blocks {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        const { scene, lifts, shadows, depthPass } = game;
        this.material = lifts._makeMaterial("avalancheBlocks", true);
        lifts.extraMaterials.push(this.material);
        this.blocks = new Pool("avalancheBlocks", blockGeo(), BLOCKS + RESTING, scene, this.material);
        this.cracks = new Pool("avalancheCrack", crackGeo(), CRACKS, scene, this.material);
        this.slabs = new Pool("avalancheSlab", slabGeo(), SLABS, scene, this.material);
        this.grave = new Pool("avalancheGrave", graveGeo(), 1, scene, this.material);

        const depth = (c) => still(new ShaderMaterial(
            "avalancheBlocksDepth" + c, scene, { vertex: "liftDepth", fragment: "terrainDepth" },
            {
                attributes: ["position"], uniforms: ["world", "lightViewProjection"],
                shaderLanguage: ShaderLanguage.WGSL, defines: ["BOARD_CASCADE " + c],
            }
        ));
        const pre = still(new ShaderMaterial(
            "avalancheBlocksPrepass", scene, { vertex: "liftPrepass", fragment: "prepassMoving" },
            { attributes: ["position"], uniforms: ["world", "viewProjection"], shaderLanguage: ShaderLanguage.WGSL }
        ));
        for (const p of [this.blocks, this.cracks, this.slabs, this.grave]) {
            if (p !== this.cracks) shadows.registerCaster(p.mesh, depth, 2);
            depthPass.registerCaster(p.mesh, pre);
        }

        /** Thrown blocks: flat arrays, one entry each. */
        this.live = Array.from({ length: BLOCKS }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, b: 0, c: 0, ra: 0, rb: 0, s: 1 }));
        /** @type {Slab[]} */
        this.slabList = [];
        this._throw = 0;
        this.crackT = -1;
        this.crackLine = [];
        this.graveAt = null;
        /** Blocks that came to rest, kept until something else needs the room. */
        this.rest = [];
    }

    async warmUp() {
        await whenReady(this.material, "avalanche blocks", [this.blocks.mesh, true]);
    }

    clear() {
        for (const b of this.live) b.on = false;
        this.slabList.length = 0;
        this.crackT = -1;
        this.graveAt = null;
        this.rest.length = 0;
        this.draw();
    }

    /** The crack: a jagged line across the hill, laid out now and drawn as it runs. */
    crack(x, z, half) {
        const t = this.game.terrain;
        this.crackT = 0;
        this.crackLine.length = 0;
        const n = CRACKS / 2, step = half / n;
        for (const side of [-1, 1]) {
            let cz = z, px = x;
            for (let i = 0; i < n; i++) {
                const nx = px + side * step;
                const nz = z + 7 * Math.sin(i * 0.37 + side) + (Math.random() - 0.5) * 5 - i * i * 0.012;
                const mx = (px + nx) / 2, mz = (cz + nz) / 2;
                this.crackLine.push({
                    x: mx, z: mz, y: t.heightAt(mx, mz), yaw: Math.atan2(nx - px, nz - cz),
                    len: Math.hypot(nx - px, nz - cz) * 1.15, w: 0.35 + 0.7 * Math.random() * (1 - i / n), d: i * step,
                });
                px = nx; cz = nz;
            }
        }
    }

    /**
     * @param {number} dt
     * @param {import("./front.js").Front} front
     * @param {{ x: number, z: number }} near the rider: blocks fly where they are seen
     */
    update(dt, front, near) {
        if (this.crackT >= 0) {
            this.crackT += dt;
            if (this.crackT > 6) this.crackT = -1;
        }
        const t = this.game.terrain;
        const live = front.active && front.t > 0.8 && front.power > 0.35;
        const size = Math.min(1, front.p.height / 34);
        // Throw: more when it surges.
        this._throw += live ? dt * (front.beat === "surge" ? 85 : 50) * front.power : 0;
        for (const b of this.live) {
            if (!b.on) {
                if (this._throw < 1) continue;
                this._throw -= 1;
                const x = near.x + (Math.random() + Math.random() - 1) * 85;
                const s = -1 + Math.random() * 7;
                const z = front.toeAt(x) - s;
                if (Math.abs(x - front.x) > front.p.halfW) continue;
                b.on = true;
                b.x = x; b.z = z;
                b.y = t.heightAt(x, z) + s * (0.5 + Math.random() * 1.6);
                b.vx = (Math.random() - 0.5) * 9;
                b.vz = front.v * (1.02 + 0.28 * Math.random());
                b.vy = -0.27 * front.v + 2 + Math.random() * 9 * size;
                const r = Math.random();
                b.s = (0.22 + 0.5 * r + 1.5 * r * r * r * r * r) * (0.5 + 0.5 * size);
                b.a = Math.random() * 6; b.b = Math.random() * 6; b.c = Math.random() * 6;
                b.ra = (6 + Math.random() * 9) / (0.6 + b.s); b.rb = (Math.random() - 0.5) * 8;
                continue;
            }
            b.vy -= 17 * dt;
            b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
            b.b += b.ra * dt; b.c += b.rb * dt;
            const g = t.heightAt(b.x, b.z) + b.s * 0.45;
            if (b.y < g) {
                b.y = g;
                const slope = -0.27 * b.vz;
                b.vy = slope + Math.max(0, slope - b.vy) * (0.25 + 0.3 * Math.random());
                b.vz *= 1 - 0.5 * Math.min(1, dt * 9 + 0.05);
                b.vx *= 0.8;
            }
            // Overtaken: back into the flow.
            if (front.gap(b.x, b.z) < -7 || b.vz < 3 || !front.active) b.on = false;
        }
        if (this._throw > 4) this._throw = 4;
        for (let i = this.slabList.length - 1; i >= 0; i--) {
            const s = this.slabList[i];
            s.age += dt;
            if (!s.held) {
                s.x += s.vx * dt;
                s.z += s.vz * dt;
            }
            // It wears down from the edges, faster with a rider on it.
            s.life -= dt * (s.held ? 1.6 : 1);
            s.y = t.heightAt(s.x, s.z);
            if (s.life <= 0 || front.gap(s.x, s.z) < -6 || !front.active) {
                s.dead = true;
                this.slabList.splice(i, 1);
            }
        }
    }

    /** @returns {Slab | null} */
    addSlab(x, z, vz) {
        if (this.slabList.length >= SLABS) return null;
        const s = { x, y: this.game.terrain.heightAt(x, z), z, vx: 0, vz, yaw: (Math.random() - 0.5) * 0.3, age: 0, life: 14, ahead: false, held: false, dead: false };
        this.slabList.push(s);
        return s;
    }

    /** What is left after a burial: a glove and the tip of the board. */
    bury(x, y, z, yaw) {
        this.graveAt = { x, y, z, yaw };
    }

    /** Leave broken snow lying around a spot, clear of its middle; `arc` keeps it to the uphill side. */
    settle(x, z, r0, r1, n, arc = false) {
        const t = this.game.terrain;
        for (let i = 0; i < n; i++) {
            const a = arc ? Math.PI * (1 + Math.random()) : Math.random() * Math.PI * 2, r = r0 + (r1 - r0) * Math.sqrt(Math.random());
            const bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r;
            const s = 0.10 + 0.55 * Math.random() ** 3;
            this.rest.push({ x: bx, y: t.heightAt(bx, bz) + s * 0.18, z: bz, a: Math.random() * 6, b: Math.random() * 6, c: Math.random() * 6, s });
        }
        const over = this.rest.length - RESTING;
        if (over > 0) this.rest.splice(0, over);
    }

    /** Until the next `draw`. */
    hide() {
        for (const p of [this.blocks, this.cracks, this.slabs, this.grave]) p.mesh.isVisible = false;
    }

    draw() {
        const p = this.blocks;
        p.begin();
        for (const b of this.rest) p.add(b.x, b.y, b.z, b.a, b.b, b.c, b.s, b.s * 0.8, b.s * 1.15);
        for (const b of this.live) if (b.on) p.add(b.x, b.y, b.z, b.a, b.b, b.c, b.s, b.s * 0.8, b.s * 1.15);
        p.end();

        const c = this.cracks;
        c.begin();
        if (this.crackT >= 0) {
            const run = this.crackT * 190;
            for (const l of this.crackLine) {
                if (l.d > run) continue;
                const open = Math.min(1, (run - l.d) / 40);
                c.add(l.x, l.y + 0.02, l.z, l.yaw, 0, 0, l.w * open * 2.2, 1, l.len);
            }
        }
        c.end();

        const sl = this.slabs, t = this.game.terrain;
        sl.begin();
        for (const s of this.slabList) {
            const w = Math.min(1, 0.45 + s.life * 0.12);
            const up = Math.min(1, s.age * 2.2);
            const tip = Math.atan2(t.heightAt(s.x, s.z - 2) - t.heightAt(s.x, s.z + 2), 4);
            const wob = Math.sin(s.age * 9 + s.x) * 0.025 * (s.held ? 2 : 1);
            sl.add(s.x, s.y - 0.5 * (1 - up), s.z, s.yaw, tip + wob, Math.sin(s.age * 7) * 0.03, w, up, w);
        }
        sl.end();

        const g = this.grave, a = this.graveAt;
        g.begin();
        if (a) g.add(a.x, a.y, a.z, a.yaw, 0, 0, 1);
        g.end();
    }
}

/**
 * @typedef {{ x: number, y: number, z: number, vx: number, vz: number, yaw: number,
 *   age: number, life: number, ahead: boolean, held: boolean, dead: boolean }} Slab
 */

function still(m) {
    m.backFaceCulling = false;
    return m;
}

/** A flat-shaded polygon, facing away from (cx, cy, cz). */
function face(g, pts, c, a, cx = 0, cy = 0, cz = 0) {
    const [p, q, r] = pts;
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
    const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    const s = (nx * (p[0] - cx) + ny * (p[1] - cy) + nz * (p[2] - cz) < 0 ? -1 : 1) / l;
    nx *= s; ny *= s; nz *= s;
    const base = g.pos.length / 3;
    for (const v of pts) {
        g.pos.push(v[0], v[1], v[2]);
        g.nrm.push(nx, ny, nz);
        g.col.push(c[0], c[1], c[2], a);
    }
    for (let i = 2; i < pts.length; i++) g.idx.push(base, base + i - 1, base + i);
}

/** A broken lump: a ball of 80 faces dented all over, its edges a little worn. */
function blockGeo() {
    const g = geo();
    const f = (1 + Math.sqrt(5)) / 2, l0 = Math.hypot(1, f);
    const v = [
        [-1, f, 0], [1, f, 0], [-1, -f, 0], [1, -f, 0], [0, -1, f], [0, 1, f],
        [0, -1, -f], [0, 1, -f], [f, 0, -1], [f, 0, 1], [-f, 0, -1], [-f, 0, 1],
    ].map((p) => p.map((q) => q / l0));
    const tri = [
        [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
    // Dents by direction, so corners shared by faces stay shared.
    const out = ([x, y, z]) => {
        const k = 0.52 * (1 + 0.20 * Math.sin(x * 3.1 + 1.3) * Math.cos(z * 2.7) + 0.13 * Math.sin(y * 6.3 + x * 4.1)
            + 0.09 * Math.sin(z * 11.3 + y * 7.7 + 0.5));
        return [x * k * 1.05, y * k * 0.9, z * k];
    };
    const mid = (p, q) => {
        const m = [p[0] + q[0], p[1] + q[1], p[2] + q[2]], l = Math.hypot(...m);
        return m.map((e) => e / l);
    };
    let i = 0;
    for (const [a, b, c] of tri) {
        const ab = mid(v[a], v[b]), bc = mid(v[b], v[c]), ca = mid(v[c], v[a]);
        for (const t of [[v[a], ab, ca], [ab, v[b], bc], [ca, bc, v[c]], [ab, bc, ca]]) {
            const at = g.nrm.length;
            face(g, t.map(out), SNOW.map((q) => q * (0.90 + 0.025 * (i++ * 7 % 5))), 0);
            for (let n = 0; n < 3; n++) {
                const o = at + n * 3, w = [0, 1, 2].map((e) => g.nrm[o + e] * 0.55 + t[n][e] * 0.45), l = Math.hypot(...w);
                for (let e = 0; e < 3; e++) g.nrm[o + e] = w[e] / l;
            }
        }
    }
    return g;
}

/** One stretch of the crack: a dark gash with a lifted lip on the uphill side. */
function crackGeo() {
    const g = geo();
    aabb(g, 0, 0.03, 0, 0.5, 0.03, 0.5, CRACK);
    aabb(g, 0.62, 0.12, 0, 0.14, 0.14, 0.5, SNOW);
    return g;
}

/**
 * A plate of wind-packed snow broken out of the slope: a ragged outline, layers
 * down its sides, lumps on top, and a lit rim to aim a landing at.
 */
function slabGeo() {
    const g = geo();
    const n = 26, ring = [];
    const h = (i, k) => {
        const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
        return v - Math.floor(v);
    };
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        // Between an ellipse and a box, with bites taken out of it.
        const sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
        const k = (0.35 + 0.65 * sq) * (0.80 + 0.24 * h(i, 1));
        ring.push([Math.cos(a) * k * SLAB_W * 0.5, Math.sin(a) * k * SLAB_L * 0.5]);
    }
    const at = (i, k, y) => [ring[i % n][0] * k, y, ring[i % n][1] * k];
    // Side layers, top to bottom: [inset, height].
    const layers = [[1, SLAB_H], [0.99, SLAB_H - 0.16], [0.94, SLAB_H - 0.2], [0.97, SLAB_H - 0.5], [0.89, SLAB_H - 0.55], [0.86, -0.4]];
    for (let i = 0; i < n; i++) {
        const j = i + 1, cut = (q, l) => layers[l][0] * (l ? 0.95 + 0.07 * h(q % n, l + 3) : 1);
        for (let l = 0; l + 1 < layers.length; l++) {
            const c = SHADE.map((v) => v * (l % 2 ? 0.8 : 1.12 - 0.08 * l));
            const y0 = layers[l][1], y1 = layers[l + 1][1];
            const dip = (q, k) => (k && k < 5 ? 0.09 * (h(q % n, k + 11) - 0.5) : 0);
            face(g, [
                at(i, cut(i, l), y0 + dip(i, l)), at(j, cut(j, l), y0 + dip(j, l)),
                at(j, cut(j, l + 1), y1 + dip(j, l + 1)), at(i, cut(i, l + 1), y1 + dip(i, l + 1)),
            ], c, 0, 0, SLAB_H / 2, 0);
        }
        // The rim, then the top in two rings of facets.
        face(g, [at(i, 1, SLAB_H), at(j, 1, SLAB_H), at(j, 0.95, SLAB_H + 0.01), at(i, 0.95, SLAB_H + 0.01)], [0.10, 0.62, 0.72], 1, 0, -9, 0);
        const up = (q) => SLAB_H + 0.02 + 0.09 * h(q % n, 9);
        const c = SNOW.map((v) => v * (0.92 + 0.08 * h(i, 5)));
        face(g, [at(i, 0.95, SLAB_H + 0.01), at(j, 0.95, SLAB_H + 0.01), at(j, 0.55, up(j))], c, 0, 0, -9, 0);
        face(g, [at(i, 0.95, SLAB_H + 0.01), at(j, 0.55, up(j)), at(i, 0.55, up(i))], c, 0, 0, -9, 0);
        face(g, [at(i, 0.55, up(i)), at(j, 0.55, up(j)), [0, SLAB_H + 0.04, 0]], c, 0, 0, -9, 0);
    }
    return g;
}

/**
 * A glove reaching out of the snow, and behind it the board's tip, flat toward
 * the camera that finds them (index.js, `camera`).
 */
function graveGeo() {
    const g = geo();
    const GLOVE = [0.035, 0.034, 0.042], SLEEVE = [0.56, 0.018, 0.30], TRIM = [0.01, 0.42, 0.56];
    // Forearm, cuff, palm, then the fingers, spread and a little curled.
    tube(g, -0.05, -1.1, -0.04, 0.02, 0.17, 0.01, 0.085, 0.066, 14, SLEEVE);
    tube(g, 0.018, 0.13, 0.01, 0.026, 0.215, 0.013, 0.078, 0.082, 14, TRIM, 0, true);
    tube(g, 0.026, 0.2, 0.013, 0.034, 0.30, 0.016, 0.052, 0.066, 12, GLOVE, 0, true);
    tube(g, 0.034, 0.30, 0.016, 0.036, 0.335, 0.017, 0.066, 0.058, 12, GLOVE, 0, true);
    for (let i = 0; i < 4; i++) {
        const o = (i - 1.5) * 0.034, up = [0.085, 0.105, 0.10, 0.075][i];
        const x = 0.036 + o, y = 0.32, x1 = x + o * 0.75, y1 = y + up;
        tube(g, x, y, 0.017, x1, y1, 0.03, 0.022, 0.0195, 9, GLOVE, 0, true);
        tube(g, x1, y1, 0.03, x1 + o * 0.35, y1 + 0.045, 0.062, 0.0195, 0.015, 9, GLOVE, 0, true);
    }
    tube(g, -0.02, 0.25, 0.03, -0.085, 0.31, 0.05, 0.026, 0.022, 9, GLOVE, 0, true);
    tube(g, -0.085, 0.31, 0.05, -0.105, 0.355, 0.07, 0.022, 0.016, 9, GLOVE, 0, true);
    // The board, tip up and leaning, black with a cyan stripe.
    const bx = 0.75, bz = -0.35;
    const at = (h, s, d) => [bx + 0.30 * h + s * 0.96, h - 0.18 * s, bz - 0.22 * h + s * 0.2 + d];
    const prof = [[-0.8, 0.145], [0.34, 0.142], [0.50, 0.125], [0.60, 0.085], [0.645, 0.03]];
    for (let i = 0; i + 1 < prof.length; i++) {
        const [h0, w0] = prof[i], [h1, w1] = prof[i + 1];
        for (const d of [0, 0.024]) {
            face(g, [at(h0, -w0, d), at(h0, w0, d), at(h1, w1, d), at(h1, -w1, d)], [0.022, 0.023, 0.028], 0, bx, 0.2, bz + (d ? -9 : 9));
        }
        for (const s of [-1, 1]) {
            face(g, [at(h0, s * w0, 0), at(h0, s * w0, 0.024), at(h1, s * w1, 0.024), at(h1, s * w1, 0)], [0.02, 0.62, 0.78], 1, bx, 0.2, bz);
        }
        const k = 0.3;
        for (const d of [-0.002, 0.026]) {
            face(g, [at(h0, -w0 * k, d), at(h0, w0 * k, d), at(h1, w1 * k, d), at(h1, -w1 * k, d)], [0.02, 0.62, 0.78], 1, bx, 0.2, bz + (d > 0 ? -9 : 9));
        }
    }
    return g;
}
