/**
 * The ponds as the rider sees them: the water and its ice, the wake a board
 * leaves, rings and splashes, and the lights and signs around the shore.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Vector2, Vector4 } from "@babylonjs/core/Maths/math.vector";

import { whenReady } from "../../core/gpuUtil.js";
import { S } from "../../core/settings.js";
import { laneHalf, POND, pondR, pondWGSL } from "../../world/reserve.js";
import { hash } from "../../terrain/park.js";
import { Build, CYAN, DARK, litMaterial, WHITE, STEEL, registerSolid, worldMesh } from "./kit.js";
import vert from "./pond.vertex.wgsl?raw";
import frag from "./pond.fragment.wgsl?raw";
import foamVert from "./foam.vertex.wgsl?raw";
import foamFrag from "./foam.fragment.wgsl?raw";

const POOL = 2;
/** The wake: points kept, how far apart (m), and how long they last (s). */
const TRAIL = 72, TRAIL_STEP = 0.65, TRAIL_LIFE = 3.4;
const RINGS = 8;

export class PondView {
    constructor(game, material) {
        this.game = game;
        this.clock = 0;
        this.slots = [];
        for (let i = 0; i < POOL; i++) {
            const m = litMaterial(game, "lmPond" + i, vert, frag.replace("RESERVE_POND_SOURCE", pondWGSL()),
                ["position", "normal", "color"], ["pond", "clock", "rings", "floeA", "floeB", "nightGlow"]);
            const water = worldMesh("pond" + i, game.scene, m);
            const posts = worldMesh("pondPosts" + i, game.scene, material);
            blank(water);
            new Build().apply(posts);
            registerSolid(game, water, "pond" + i, false);
            registerSolid(game, posts, "pondPosts" + i);
            water.isVisible = posts.isVisible = false;
            this.slots.push({
                water, posts, material: m, pond: null, solids: [], lamps: [],
                a: new Float32Array(48), b: new Float32Array(48), at: new Vector4(),
            });
        }
        this.rings = new Float32Array(RINGS * 4);
        this._glow = new Vector2();
        this._ring = 0;
        this.trail = [];
        this.foamMat = litMaterial(game, "lmFoam", foamVert, foamFrag, ["position", "uv", "uv2"], [], { blend: true });
        this.foam = new Mesh("pondFoam", game.scene);
        this.foam.renderingGroupId = 2;
        this.foam.alwaysSelectAsActiveMesh = true;
        this.foam.doNotSyncBoundingInfo = true;
        this.foam.isPickable = false;
        this.foam.material = this.foamMat;
        this._pos = new Float32Array(TRAIL * 6);
        this._uv = new Float32Array(TRAIL * 4);
        this._uv2 = new Float32Array(TRAIL * 4);
        const idx = [];
        for (let i = 0; i + 1 < TRAIL; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
        const vd = new VertexData();
        vd.positions = this._pos;
        vd.uvs = this._uv;
        vd.uvs2 = this._uv2;
        vd.indices = idx;
        vd.applyToMesh(this.foam, true);
        this.foam.isVisible = false;
    }

    async warmUp() {
        for (const s of this.slots) await whenReady(s.material, "pond", [s.water, false]);
        await whenReady(this.foamMat, "pond foam", [this.foam, false]);
    }

    /** Draw the nearest ponds. `lineOf` gives a pond's ground heights. */
    place(ponds) {
        let dirty = false;
        const want = ponds.slice(0, POOL);
        for (const s of this.slots) {
            if (s.pond && !want.includes(s.pond)) {
                s.pond = null;
                s.solids = s.lamps = [];
                s.water.isVisible = s.posts.isVisible = false;
                dirty = true;
            }
        }
        for (const p of want) {
            if (this.slots.some((s) => s.pond === p)) continue;
            const s = this.slots.find((q) => !q.pond);
            s.pond = p;
            waterMesh(s.water, p);
            this._shore(s, p);
            s.water.isVisible = s.posts.isVisible = true;
            dirty = true;
        }
        return dirty;
    }

    /** Lanterns around the water, and the speed it takes to cross, above the run-in. */
    _shore(slot, p) {
        const b = new Build(), s = p.site, y = (z) => p.line.y(z), level = p.y + 0.14;
        const n = 40;
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            // Clear of the way in and the way out.
            if (Math.abs(Math.sin(a)) < 0.52) continue;
            let r = 1;
            for (let k = 0; k < 5; k++) r *= 1.17 / pondR(Math.cos(a) * POND.A * r, Math.sin(a) * POND.B * r, p.seed);
            const u = Math.cos(a) * POND.A * r, v = Math.sin(a) * POND.B * r;
            if (POND.U + u > POND.LEVEL1 - 1 || POND.U + u < POND.LEVEL0 + 1) continue;
            b.wand(p.x + v, level, p.z + u, Math.sign(v), 0.8);
        }
        // The board over the run-in: the speed that carries a rider across.
        const u = 84, z = s.z0 + u, g = y(z), w = laneHalf(2, u) + 2.4;
        b.at(0, 0);
        // Cable-supported speed board. A single continuous tension member
        // carries the sign, leaving the crossing open above the snow.
        const ink = [0.018, 0.062, 0.095], pad = [0.035, 0.25, 0.36];
        b.bar([p.x - w, g + 9.3, z], [p.x + w, g + 9.3, z], 0.056);
        b.box(p.x, g + 7.78, z, 4.85, 1.09, 0.095, ink);
        b.text("75 KM/H", p.x, g + 7.78, z - 0.19, 1.32, WHITE, 0.066);
        for (const m of [-1, 1]) {
            const x = p.x + m * w;
            b.bar([x, g - 1, z], [x, g + 9.5, z], 0.115, STEEL, 8);
            b.box(x, g + 1.05, z, 0.25, 1.2, 0.25, pad);
            b.box(x, g + 1.88, z, 0.26, 0.075, 0.26, DARK, CYAN);
            b.box(x, g + 9.54, z, 0.18, 0.08, 0.18, DARK, WHITE);
            b.bar([p.x + m * 4.35, g + 8.87, z], [p.x + m * 4.35, g + 9.3, z], 0.045);
            b.box(p.x + m * 4.45, g + 7.78, z - 0.11, 0.25, 1.09, 0.02, pad);
            for (let q = 92; q < 132; q += 7) {
                const xq = p.x + m * (laneHalf(2, q) + 0.8);
                b.wand(xq, y(s.z0 + q), s.z0 + q, m);
            }
        }
        b.apply(slot.posts);
        slot.solids = [-1, 1].map((m) => ({ x: p.x + m * w, z, r: 0.3, top: g + 9, what: "Hit a sign" }));
        slot.lamps = [];
        for (const [i, lu] of [30, 118, 160, 206].entries()) {
            for (const m of i < 1 ? [1] : [-1, 1]) {
                const v = lu < 132 ? laneHalf(2, lu) + 8 : POND.B + 10;
                slot.lamps.push({ key: s.key + ":" + lu + m, x: p.x + m * v, z: s.z0 + lu, h: 10 });
            }
        }
    }

    /** A ring spreading from (x, z). */
    ring(x, z, k) {
        const o = this._ring * 4;
        this._ring = (this._ring + 1) % RINGS;
        this.rings.set([x, z, this.clock, k], o);
    }

    /** The board's wake: called every step the player is on the water. */
    wake(ch, y, k) {
        const p = ch.position, last = this.trail[this.trail.length - 1];
        const gap = !last || last.broken || Math.hypot(p.x - last.x, p.z - last.z) > 4;
        if (!gap && Math.hypot(p.x - last.x, p.z - last.z) < TRAIL_STEP) return;
        const l = Math.hypot(ch.velocity.x, ch.velocity.z) || 1;
        this.trail.push({
            x: p.x, z: p.z, y: y + 0.03, dx: ch.velocity.x / l, dz: ch.velocity.z / l, t: this.clock, k: gap ? 0 : k,
            d: (last?.d || 0) + 1, broken: false,
        });
        if (this.trail.length > TRAIL) this.trail.shift();
    }

    /** The board left the water: the next wake does not join this one. */
    lift() {
        const last = this.trail[this.trail.length - 1];
        if (last && !last.broken) {
            last.broken = true;
            last.k = 0;
        }
    }

    /** Spray off a planing board: two sheets out to the sides, more on the loaded edge. */
    spray(ch, y, dt) {
        const { spray } = this.game, p = ch.position, v = ch.speed;
        const l = v || 1, fx = ch.velocity.x / l, fz = ch.velocity.z / l;
        this._debt = (this._debt || 0) + dt * Math.min(260, 40 + v * 7);
        while (this._debt > 1) {
            this._debt--;
            const side = Math.random() < 0.5 + 0.4 * Math.max(-1, Math.min(1, ch.carve * 2)) ? 1 : -1;
            const out = (0.8 + 2.6 * Math.random()) * (0.4 + v / 26), back = v * (0.35 + 0.3 * Math.random());
            // Each drop lives about as long as it flies: the water is flat, and
            // one that sank into it would show a cut edge.
            const up = 0.9 + Math.random() * (1.4 + v * 0.09);
            spray.emit(p.x + fz * side * 0.25 - fx * 0.5, y + 0.06, p.z - fx * side * 0.25 - fz * 0.5,
                fz * side * out + fx * back, up, -fx * side * out + fz * back,
                0.02 + 0.045 * Math.random(), 0.08 + up * 0.17, 0, 0.7, 0.75);
        }
    }

    /** Something hit the water: a crown of spray and a ring. */
    splash(x, y, z, k, vx = 0, vz = 0) {
        const { spray } = this.game;
        this.ring(x, z, 0.10 + 0.14 * k);
        const n = Math.round(50 + 130 * k);
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, o = (0.6 + 2.6 * Math.random()) * (0.6 + k), r = 0.3 + 0.6 * Math.random();
            const up = 2 + (3 + 4 * k) * Math.random();
            spray.emit(x + Math.cos(a) * r, y + 0.05, z + Math.sin(a) * r, Math.cos(a) * o + vx * 0.3, up,
                Math.sin(a) * o + vz * 0.3, 0.035 + 0.13 * Math.random() * (0.5 + k), 0.1 + up * 0.17, 0, 0.6, 0.8);
        }
    }

    draw(dt) {
        this.clock += dt;
        const cam = this.game.rig.camera.position, night = this.game.night;
        const sun = night._daySun * night.amount;
        const glow = this._glow.set(sun * 0.055 * S.auroraStrength, sun * 0.075);
        for (const s of this.slots) {
            const p = s.pond;
            if (!p) continue;
            p.drift(this.clock, dt);
            p.floes.forEach((f, i) => {
                s.a.set([f.x, f.z, f.dy, 0], i * 4);
                s.b.set([f.tx, f.tz, 0, 0], i * 4);
            });
            const m = s.material;
            m.setVector3("cameraPos", cam);
            m.setVector4("pond", s.at.set(p.x, p.z, p.seed, 0));
            m.setFloat("clock", this.clock);
            m.setVector2("nightGlow", glow);
            m.setArray4("rings", this.rings);
            m.setArray4("floeA", s.a);
            m.setArray4("floeB", s.b);
            this.game.spray._pushShared(m);
        }
        this._ribbon(cam);
    }

    _ribbon(cam) {
        const T = this.trail;
        while (T.length && this.clock - T[0].t > TRAIL_LIFE) T.shift();
        this.foam.isVisible = T.length > 2;
        if (T.length <= 2) return;
        for (let i = 0; i < TRAIL; i++) {
            const q = T[Math.min(i, T.length - 1)], age = this.clock - q.t, w = 0.5 + age * 2.1;
            for (let j = 0; j < 2; j++) {
                const m = j ? 1 : -1, o = i * 2 + j;
                this._pos[o * 3] = q.x + q.dz * m * w;
                this._pos[o * 3 + 1] = q.y;
                this._pos[o * 3 + 2] = q.z - q.dx * m * w;
                this._uv[o * 2] = m;
                this._uv[o * 2 + 1] = age;
                this._uv2[o * 2] = q.d;
                this._uv2[o * 2 + 1] = q.k * Math.min(1, age * 8);
            }
        }
        this.foam.updateVerticesData("position", this._pos);
        this.foam.updateVerticesData("uv", this._uv);
        this.foam.updateVerticesData("uv2", this._uv2);
        this.foamMat.setVector3("cameraPos", cam);
        this.game.spray._pushShared(this.foamMat);
    }
}

function blank(mesh) {
    const vd = new VertexData();
    vd.positions = [0, -1e4, 0, 0, -1e4, 0, 0, -1e4, 0];
    vd.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0];
    vd.colors = new Array(12).fill(0);
    vd.indices = [0, 1, 2];
    vd.applyToMesh(mesh, true);
}

/** The water out to just past its shoreline, and the ice plates floating in it. */
function waterMesh(mesh, p) {
    const pos = [], nrm = [], col = [], idx = [];
    const v = (x, y, z, n, c) => {
        pos.push(x, y, z);
        nrm.push(...n);
        col.push(...c);
        return pos.length / 3 - 1;
    };
    const UP = [0, 1, 0], W = [0, 0, 0, 0], SEG = 96;
    const c = v(p.x, p.y, p.z, UP, W);
    for (let i = 0; i <= SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        let r = 1;
        for (let k = 0; k < 5; k++) r *= 1.04 / pondR(Math.cos(a) * POND.A * r, Math.sin(a) * POND.B * r, p.seed);
        v(p.x + Math.sin(a) * POND.B * r, p.y, p.z + Math.cos(a) * POND.A * r, UP, W);
        if (i) idx.push(c, c + i, c + i + 1);
    }
    p.floes.forEach((f, fi) => {
        // A broken plate: an uneven outline, a beveled lip, sides that lean in under water.
        const n = 11, mark = fi + 1, ice = [0.16, 0.42, 0.52, mark], top = [0.8, 0.86, 0.94, mark];
        const rad = Array.from({ length: n }, (_, i) => f.r * (0.8 + 0.3 * hash(Math.floor(f.k * 65536), i, 240)));
        const at = (i, k) => {
            const a = ((i % n) / n) * Math.PI * 2;
            return [f.x + Math.cos(a) * rad[i % n] * k, f.z + Math.sin(a) * rad[i % n] * k];
        };
        const rows = [[0.93, 0.2, UP, top], [1, 0.12, null, top], [1.02, 0.1, null, ice], [0.86, -0.34, null, ice]];
        const mid = v(f.x, p.y + 0.21, f.z, UP, top);
        const base = pos.length / 3;
        for (const [k, dy, nn, cc] of rows) {
            for (let i = 0; i < n; i++) {
                const [x, z] = at(i, k), dx = x - f.x, dz = z - f.z, l = Math.hypot(dx, dz) || 1;
                v(x, p.y + dy, z, nn || [dx / l * 0.93, 0.36, dz / l * 0.93], cc);
            }
        }
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            idx.push(mid, base + j, base + i);
            for (let q = 0; q < rows.length - 1; q++) {
                const a = base + q * n + i, b = base + q * n + j, d = a + n, e = b + n;
                idx.push(a, b, d, b, e, d);
            }
        }
    });
    const vd = new VertexData();
    vd.positions = pos;
    vd.normals = nrm;
    vd.colors = col;
    vd.indices = idx;
    vd.applyToMesh(mesh, true);
}
