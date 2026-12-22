/**
 * What is left of the rider: their own body and jacket, cut at the joints into
 * twelve parts that hang together as a ragdoll until something tears one off.
 * Behind every joint sits a torn end for each side, meat and bone, shown once
 * the joint goes. When the waist goes, what was inside strings out between the
 * halves. Scraps and the board tumble with the rest.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { apply } from "../../world/lifts.js";
import { buildBody, hoodRimPoint } from "../../character/build.js";
import { makePanels } from "../../character/cloth.js";
import { Body, Ragdoll, rot, GRAVITY } from "./ragdoll.js";
import { geo, tube, spike, blob, stump, rng, MEAT, BONE, RAW, IVORY } from "./shapes.js";

const PART_OF_BONE = [
    "pelvis", "chest", "chest", "head", "head", "head",
    "upperL", "foreL", "foreL", "upperR", "foreR", "foreR", "thighL", "shinL", "shinL", "thighR", "shinR", "shinR",
];
/** Mass, kg, and the bone the part starts out following. */
const PARTS = {
    pelvis: [15, 0], chest: [23, 2], head: [6, 4], upperL: [2.6, 6], foreL: [2, 7], upperR: [2.6, 9], foreR: [2, 10],
    thighL: [8, 12], shinL: [4.5, 13], thighR: [8, 15], shinR: [4.5, 16],
};
/** name: [a, b, where, direction out of a, stump radius, widest swing]. The direction out of b is its opposite. */
const JOINTS = {
    waist: ["chest", "pelvis", [0, 1.09, 0], [0, -1, 0], 0.135, 1.0],
    neck: ["chest", "head", [0, 1.46, 0], [0, 1, 0], 0.07, 0.8],
    shoulderL: ["chest", "upperL", [-0.18, 1.39, 0], [-0.8, -0.6, 0], 0.075, 1.7],
    shoulderR: ["chest", "upperR", [0.18, 1.39, 0], [0.8, -0.6, 0], 0.075, 1.7],
    elbowL: ["upperL", "foreL", [-0.23, 1.123, 0], [-0.05, -1, 0], 0.056, 2.3],
    elbowR: ["upperR", "foreR", [0.23, 1.123, 0], [0.05, -1, 0], 0.056, 2.3],
    hipL: ["pelvis", "thighL", [-0.1, 0.88, 0], [-0.2, -1, 0], 0.095, 1.5],
    hipR: ["pelvis", "thighR", [0.1, 0.88, 0], [0.2, -1, 0], 0.095, 1.5],
    kneeL: ["thighL", "shinL", [-0.1, 0.46, 0], [0, -1, 0], 0.075, 2.2],
    kneeR: ["thighR", "shinR", [0.1, 0.46, 0], [0, -1, 0], 0.075, 2.2],
};
/** The fastest a piece goes once something is torn, m/s. */
const THROWN = 11;
const SCRAPS = 14;
const ROPES = 3, NODES = 18, SIDES = 6;
const PIECES = Object.keys(PARTS).length + SCRAPS;
/** Numbers in one recorded moment: what is torn, which scraps are out, places and turns, the strings. */
export const ROW = 2 + PIECES * 7 + ROPES * NODES * 3;

const _m = new Matrix(), _s = new Vector3(), _t = new Vector3(), _q = new Quaternion();
const _v = new Float64Array(3), _w = new Float64Array(3);

const mix = (a, b, u) => a + (b - a) * u;

export class Remains {
    /**
     * @param {object} game
     * @param {any} material the flesh material, fuzz 0
     * @param {(m: any) => void} cast
     */
    constructor(game, material, cast) {
        this.game = game;
        this.scene = game.scene;
        this.material = material;
        this.doll = new Ragdoll(game.terrain, new Vector3());
        /** @type {Record<string, Body & { mesh: any, origin: number[], len: number }>} */
        this.parts = {};
        this.meshes = [];
        const cuts = Object.entries(JOINTS).map(([name, j]) => ({ name, at: j[2], r: j[4] }));
        const shapes = this._cut(cuts);
        for (const [name, [mass]] of Object.entries(PARTS)) this._part(name, mass, shapes[name], cast);
        for (const [name, [a, b, at, d, r, max]] of Object.entries(JOINTS)) {
            const A = this.parts[a], B = this.parts[b];
            const n = Math.hypot(...d), u = d.map((k) => k / n);
            const j = {
                name, a: A, b: B, on: true, max,
                pa: at.map((k, i) => k - A.origin[i]), pb: at.map((k, i) => k - B.origin[i]), da: u, db: u,
                ends: [this._end(a, name, at, u, r, cast), this._end(b, name, at, u.map((k) => -k), r, cast)],
            };
            this.doll.joints.push(j);
        }
        this.joints = Object.fromEntries(this.doll.joints.map((j) => [j.name, j]));
        this._scraps(cast);
        this._rope(cast);
        // The board, as a body of its own.
        this.board = new Body("board", 3.4, [0.13, 0.03, 0.74]);
        this.board.friction = 0.12;
        this.doll.bodies.push(this.board);
        this.shown = false;
        this.gore = true;
        this._hide();
    }

    /** The rider's own body and jacket, bind pose, sorted into parts. */
    _cut(cuts) {
        const pal = this.game.figure._matAlbedo;
        const out = Object.fromEntries(Object.keys(PARTS).map((k) => [k, geo()]));
        const color = (id, ao) => {
            const k = (id | 0) * 4, s = 0.45 + 0.55 * ao;
            return [pal[k] * s, pal[k + 1] * s, pal[k + 2] * s];
        };
        /** Soaked near the cuts, spattered elsewhere. */
        const mask = (x, y, z) => {
            let d = 9;
            for (const c of cuts) d = Math.min(d, Math.hypot(x - c.at[0], y - c.at[1], z - c.at[2]) - c.r);
            return 0.22 + 0.68 * Math.exp(-Math.max(0, d) / 0.1);
        };
        const tri = (part, P, N, C) => {
            const g = out[part], b = g.pos.length / 3;
            for (let k = 0; k < 3; k++) {
                g.pos.push(...P[k]); g.nrm.push(...N[k]); g.col.push(...C[k], mask(...P[k])); g.idx.push(b + k);
            }
        };
        const mesh = buildBody(this.scene);
        const pos = mesh.getVerticesData("position"), nrm = mesh.getVerticesData("normal"), aux = mesh.getVerticesData("aux");
        const bi = mesh.getVerticesData("boneIdx"), bw = mesh.getVerticesData("boneWt"), idx = mesh.getIndices();
        mesh.dispose();
        for (let i = 0; i < idx.length; i += 3) {
            const v = [idx[i], idx[i + 1], idx[i + 2]], w = new Float32Array(18);
            for (const k of v) for (let c = 0; c < 4; c++) w[bi[k * 4 + c]] += bw[k * 4 + c];
            let part = PART_OF_BONE[w.indexOf(Math.max(...w))];
            const y = (pos[v[0] * 3 + 1] + pos[v[1] * 3 + 1] + pos[v[2] * 3 + 1]) / 3;
            if (part === "chest" || part === "pelvis") part = y > 1.09 ? "chest" : "pelvis";
            tri(part, v.map((k) => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]]), v.map((k) => [nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]]),
                v.map((k) => {
                    return color(aux[k * 2], aux[k * 2 + 1]);
                }));
        }
        for (const p of makePanels()) {
            const at = (i, j) => {
                const o = (j * p.cols + ((i + p.cols) % p.cols)) * 3;
                return [p.bindPos[o], p.bindPos[o + 1], p.bindPos[o + 2]];
            };
            const normal = (i, j) => {
                const a = at(i - 1, j), b = at(i + 1, j), c = at(i, Math.max(0, j - 1)), d = at(i, Math.min(p.rows - 1, j + 1));
                const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
                const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n) || 1;
                return n.map((k) => k / l);
            };
            for (let j = 0; j < p.rows - 1; j++) {
                for (let i = 0; i < p.cols; i++) {
                    const part = PART_OF_BONE[p.bone[j * p.cols + i]];
                    const ao = (q) => p.aoTop + ((p.aoBottom - p.aoTop) * q) / (p.rows - 1);
                    const c0 = color(p.matId, ao(j)), c1 = color(p.matId, ao(j + 1));
                    const P = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)], N = [normal(i, j), normal(i + 1, j), normal(i, j + 1), normal(i + 1, j + 1)];
                    tri(part, [P[0], P[1], P[3]], [N[0], N[1], N[3]], [c0, c0, c1]);
                    tri(part, [P[0], P[3], P[2]], [N[0], N[3], N[2]], [c0, c1, c1]);
                }
            }
        }
        // The fur around the hood.
        const r = rng(31), h = out.head, a = [0, 0, 0];
        for (let i = 0; i < 90; i++) {
            hoodRimPoint(i / 90 + r() * 0.01, a);
            const ox = a[0], oy = a[1] - 1.63, l = Math.hypot(ox, oy) || 1, s = 0.05 + 0.04 * r();
            spike(h, ...a, a[0] + (ox / l) * s + (r() - 0.5) * 0.02, a[1] + (oy / l) * s, a[2] + 0.02 + 0.03 * r(), 0.02, [0.7, 0.72, 0.76], 0.55, 3);
        }
        return out;
    }

    _mesh(name, g, cast) {
        const m = new Mesh("remains-" + name, this.scene);
        apply(m, g);
        m.material = this.material;
        m.isPickable = false;
        m.alwaysSelectAsActiveMesh = true;
        m.renderingGroupId = 1;
        m.rotationQuaternion = new Quaternion();
        cast(m);
        this.meshes.push(m);
        return m;
    }

    _part(name, mass, g, cast) {
        const lo = [9, 9, 9], hi = [-9, -9, -9];
        for (let i = 0; i < g.pos.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], g.pos[i]); hi[k] = Math.max(hi[k], g.pos[i]); }
        const o = lo.map((v, k) => (v + hi[k]) / 2);
        for (let i = 0; i < g.pos.length; i++) g.pos[i] -= o[i % 3];
        const b = /** @type {any} */ (new Body(name, mass, lo.map((v, k) => (hi[k] - v) / 2)));
        b.origin = o;
        b.mesh = this._mesh(name, g, cast);
        b.bleed = 0;
        this.parts[name] = b;
        this.doll.bodies.push(b);
    }

    /** One side of a torn joint. */
    _end(part, joint, at, d, R, cast) {
        const g = geo(), r = rng(part.length * 7 + joint.length * 31 + (d[1] > 0 ? 5 : 0)), o = this.parts[part].origin;
        const p = at.map((v, k) => v - o[k] - d[k] * 0.015);
        const arm = /shoulder|elbow/.test(joint);
        const cloth = /shin|thigh/.test(part) || /hip/.test(joint) ? [0.03, 0.022, 0.048] : [0.5, 0.018, 0.27];
        const waist = joint === "waist";
        stump(g, r, ...p, d, R, {
            bone: waist ? 0.03 : arm ? 0.017 : 0.024, reach: waist ? (part === "chest" ? 0.2 : 0.1) : 0.06 + 0.05 * r(),
            bones: joint.startsWith("elbow") || joint.startsWith("knee") ? 2 : 1, cloth, strips: waist ? 20 : 10,
        });
        if (waist && part === "chest") {
            // Ribs through the bottom of the coat.
            for (let i = 0; i < 6; i++) {
                const s = i < 3 ? 1 : -1, z = 0.075 - (i % 3) * 0.065;
                tube(g, p[0] + s * 0.105, p[1] + 0.05, p[2] + z, p[0] + s * 0.128, p[1] - 0.05, p[2] + z * 1.1, 0.012, 0.011, 6, IVORY, BONE);
                spike(g, p[0] + s * 0.128, p[1] - 0.05, p[2] + z * 1.1, p[0] + s * 0.1, p[1] - 0.13 - 0.04 * r(), p[2] + z, 0.011, IVORY, BONE, 5);
            }
        }
        if (waist) for (let i = 0; i < 7; i++) {
            const a = r() * 6.3, q = 0.09 * r();
            blob(g, p[0] + Math.cos(a) * q, p[1] + d[1] * (0.02 + 0.05 * r()), p[2] + Math.sin(a) * q, 0.03 + 0.03 * r(), 0.03, 0.03 + 0.02 * r(), RAW, MEAT, 7);
        }
        const m = this._mesh(`${part}-${joint}`, g, cast);
        m.parent = this.parts[part].mesh;
        return m;
    }

    _scraps(cast) {
        this.scraps = [];
        for (let i = 0; i < SCRAPS; i++) {
            const g = geo(), r = rng(100 + i * 17), s = 0.03 + 0.045 * r();
            if (i % 7 === 6) {
                // A length of rib or shin.
                tube(g, 0, -s * 1.6, 0, s * 0.3, s * 1.4, 0, 0.013, 0.011, 6, IVORY, BONE, true);
                spike(g, s * 0.3, s * 1.4, 0, s * 0.6, s * 2.1, 0, 0.011, IVORY, BONE, 5);
                blob(g, 0, -s * 0.8, 0, s * 0.35, s * 0.6, s * 0.35, RAW, MEAT, 6);
            } else if (i % 7 === 3) {
                // Torn jacket.
                for (let k = 0; k < 5; k++) spike(g, 0, 0, 0, (r() - 0.5) * 0.26, (r() - 0.5) * 0.04, (r() - 0.5) * 0.26, 0.045, [0.5, 0.018, 0.27], 0.75, 4);
            } else {
                blob(g, 0, 0, 0, s, s * 0.6, s * 0.8, RAW, MEAT, 7);
                for (let k = 0; k < 5; k++) spike(g, 0, 0, 0, (r() - 0.5) * s * 4.5, (r() - 0.5) * s * 1.6, (r() - 0.5) * s * 4.5, s * 0.4, RAW, MEAT, 4);
            }
            const b = /** @type {any} */ (new Body("scrap" + i, 0.5, [s, s * 0.6, s]));
            b.mesh = this._mesh("scrap" + i, g, cast);
            b.bleed = 0;
            this.scraps.push(b);
            this.doll.bodies.push(b);
        }
        this._next = 0;
    }

    /** The strings between the halves: points in a chain, a tube laid over them each frame. */
    _rope(cast) {
        this.ropes = [];
        const n = ROPES * NODES * SIDES, idx = [];
        for (let r = 0; r < ROPES; r++) {
            this.ropes.push({ p: new Float64Array(NODES * 3), o: new Float64Array(NODES * 3), ends: [true, true], len: 0.055 + 0.012 * r, r: 0.021 + 0.004 * (r % 2), at: [(r - 1) * 0.05, 0.02 * r] });
            for (let i = 0; i < NODES - 1; i++) for (let s = 0; s < SIDES; s++) {
                const a = (r * NODES + i) * SIDES + s, b = (r * NODES + i) * SIDES + ((s + 1) % SIDES);
                idx.push(a, b, b + SIDES, a, b + SIDES, a + SIDES);
            }
        }
        const m = new Mesh("remains-rope", this.scene), col = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) col.set([0.4, 0.1, 0.1, MEAT], i * 4);
        this._rp = new Float32Array(n * 3);
        this._rn = new Float32Array(n * 3).fill(0.577);
        m.setVerticesData(VertexBuffer.PositionKind, this._rp, true, 3);
        m.setVerticesData(VertexBuffer.NormalKind, this._rn, true, 3);
        m.setVerticesData(VertexBuffer.ColorKind, col, false, 4);
        m.setIndices(idx);
        m.material = this.material;
        m.isPickable = false;
        m.alwaysSelectAsActiveMesh = true;
        m.renderingGroupId = 1;
        cast(m);
        this.ropeMesh = m;
        this.strung = false;
    }

    // ------------------------------------------------------------------ use

    /**
     * Take the rider's place, as they are this frame.
     * @param {boolean} gore false: only the board
     */
    take(vx, vy, vz, gore) {
        for (const b of Object.values(this.parts)) b.limit = 60;
        const { figure, board, character } = this.game;
        this.shown = true;
        this.gore = gore;
        for (const [name, [, bone]] of Object.entries(PARTS)) {
            const b = this.parts[name];
            Matrix.FromArrayToRef(figure.figure.skin, bone * 16, _m);
            _m.decompose(_s, _q, undefined);
            Vector3.TransformCoordinatesFromFloatsToRef(b.origin[0], b.origin[1], b.origin[2], _m, _t);
            b.x.set([_t.x, _t.y, _t.z]);
            b.q.set([_q.x, _q.y, _q.z, _q.w]);
            b.v.set([vx, vy, vz]);
            b.w.set([(Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2]);
            b.on = gore;
            b.asleep = 0; b.hit = 0; b.bleed = 0;
            b.mesh.setEnabled(gore);
        }
        for (const j of this.doll.joints) {
            j.on = gore;
            j.ends[0].setEnabled(false);
            j.ends[1].setEnabled(false);
        }
        for (const s of this.scraps) { s.on = false; s.mesh.setEnabled(false); }
        this.strung = false;
        this.ropeMesh.setEnabled(false);
        const B = this.board, m = board.mesh, q = m.rotationQuaternion || Quaternion.Identity();
        B.x.set([m.position.x, m.position.y, m.position.z]);
        B.q.set([q.x, q.y, q.z, q.w]);
        B.v.set([vx, vy, vz]);
        B.w.set([0, 0, 0]);
        B.on = true;
        B.asleep = 0;
    }

    _hide() {
        this.shown = false;
        for (const m of this.meshes) m.setEnabled(false);
        this.ropeMesh?.setEnabled(false);
        for (const b of this.doll.bodies) b.on = false;
        this.strung = false;
        this.doll.holds.length = 0;
    }

    hide() {
        if (this.shown) this._hide();
    }

    /** Hold a point of a part (in the rider's bind pose) to a place in the world. */
    hold(part, bind, soft = 1) {
        const b = this.parts[part];
        const k = { body: b, p: bind.map((v, i) => v - b.origin[i]), to: [0, 0, 0], soft, on: true, from: null };
        b.at(k.p, _v);
        k.to = [..._v];
        this.doll.holds.push(k);
        return k;
    }

    release(k) {
        const i = this.doll.holds.indexOf(k);
        if (i >= 0) this.doll.holds.splice(i, 1);
    }

    /** Where a joint is, world space. */
    where(joint, o) {
        const j = this.joints[joint];
        return j.a.at(j.pa, o);
    }

    /** Break a joint; the far side flies off along (vx, vy, vz) if given. */
    tear(joint, kick = null) {
        for (const b of Object.values(this.parts)) b.limit = THROWN;
        const j = this.joints[joint];
        if (!j.on) return false;
        j.on = false;
        j.ends[0].setEnabled(true);
        j.ends[1].setEnabled(true);
        j.a.bleed = Math.max(j.a.bleed, 1);
        j.b.bleed = Math.max(j.b.bleed, 1);
        if (kick) {
            for (const b of this._beyond(j.b, j)) {
                b.v[0] += kick[0]; b.v[1] += kick[1]; b.v[2] += kick[2];
                b.asleep = 0;
            }
            for (let k = 0; k < 3; k++) j.b.w[k] += (Math.random() - 0.5) * 22;
        }
        if (joint === "waist") this._string();
        return true;
    }

    _beyond(b, but, seen = [b]) {
        for (const j of this.doll.joints) {
            if (!j.on || j === but) continue;
            const o = j.a === b ? j.b : j.b === b ? j.a : null;
            if (o && !seen.includes(o)) { seen.push(o); this._beyond(o, j, seen); }
        }
        return seen;
    }

    /** Throw scraps from a point. */
    scatter(n, x, y, z, vx, vy, vz, spread) {
        if (!this.gore) return;
        for (let i = 0; i < n; i++) {
            const s = this.scraps[this._next++ % SCRAPS], r = () => (Math.random() - 0.5) * 2 * spread;
            s.x.set([x, y, z]);
            s.v.set([vx + r(), vy + Math.abs(r()), vz + r()]);
            s.w.set([r() * 6, r() * 6, r() * 6]);
            s.on = true;
            s.asleep = 0; s.hit = 0; s.bleed = 0.7;
            s.mesh.setEnabled(true);
        }
    }

    _string() {
        const j = this.joints.waist;
        j.a.at(j.pa, _v);
        j.b.at(j.pb, _w);
        for (const r of this.ropes) {
            for (let i = 0; i < NODES; i++) {
                const t = i / (NODES - 1);
                for (let k = 0; k < 3; k++) r.p[i * 3 + k] = r.o[i * 3 + k] = _v[k] + (_w[k] - _v[k]) * t + (Math.random() - 0.5) * 0.09;
            }
            r.ends = [true, true];
            r.snap = 1.15 + 0.35 * Math.random();
        }
        this.strung = true;
        this.ropeMesh.setEnabled(true);
    }

    step(dt) {
        if (!this.shown || dt <= 0) return;
        this.doll.step(dt);
        if (this.strung) this._ropes(dt);
    }

    _ropes(dt) {
        const j = this.joints.waist, n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
        for (const r of this.ropes) {
            const ends = [[j.a, j.pa], [j.b, j.pb]].map(([b, p]) => /** @type {any} */ (b).at([p[0] + r.at[0], p[1], p[2] + r.at[1]], new Float64Array(3)));
            const far = Math.hypot(ends[0][0] - ends[1][0], ends[0][1] - ends[1][1], ends[0][2] - ends[1][2]);
            if (r.ends[0] && r.ends[1] && far > r.snap) r.ends[Math.random() < 0.6 ? 0 : 1] = false;
            const lvl = this.game.terrain.heightAt(r.p[27], r.p[29]), nx = this.doll._n;
            this.game.terrain.normalAt(r.p[27], r.p[29], nx);
            const x0 = r.p[27], z0 = r.p[29];
            for (let s = 0; s < n; s++) {
                for (let i = 0; i < NODES; i++) {
                    const o = i * 3;
                    const g = lvl - (nx.x * (r.p[o] - x0) + nx.z * (r.p[o + 2] - z0)) / nx.y + r.r;
                    const low = r.p[o + 1] <= g + 0.005, d = low ? 0.86 : 0.997;
                    for (let k = 0; k < 3; k++) {
                        const v = (r.p[o + k] - r.o[o + k]) * d;
                        r.o[o + k] = r.p[o + k];
                        r.p[o + k] += v - (k === 1 ? GRAVITY * h * h : 0);
                    }
                    if (r.p[o + 1] < g) r.p[o + 1] = g;
                }
                for (let it = 0; it < 6; it++) {
                    for (const e of [0, 1]) if (r.ends[e]) for (let k = 0; k < 3; k++) r.p[(e ? NODES - 1 : 0) * 3 + k] = ends[e][k];
                    for (let i = 0; i < NODES - 1; i++) {
                        const a = i * 3, dx = r.p[a + 3] - r.p[a], dy = r.p[a + 4] - r.p[a + 1], dz = r.p[a + 5] - r.p[a + 2];
                        const l = Math.hypot(dx, dy, dz) || 1e-6, f = ((l - r.len) / l) * 0.5;
                        if (l < r.len * 0.5) continue;
                        r.p[a] += dx * f; r.p[a + 1] += dy * f; r.p[a + 2] += dz * f;
                        r.p[a + 3] -= dx * f; r.p[a + 4] -= dy * f; r.p[a + 5] -= dz * f;
                    }
                }
            }
        }
    }

    /** Meshes to where the bodies are. */
    sync() {
        if (!this.shown) return;
        for (const b of /** @type {any[]} */ (this.doll.bodies)) {
            if (!b.on || !b.mesh) continue;
            b.mesh.position.set(b.x[0], b.x[1], b.x[2]);
            b.mesh.rotationQuaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]);
        }
        if (this.strung) this._drawRopes();
    }

    /** This moment, for a replay: ROW numbers. */
    record(out, o) {
        let torn = this.strung ? 1 : 0, loose = 0;
        this.doll.joints.forEach((j, i) => { if (!j.on) torn |= 2 << i; });
        this.scraps.forEach((s, i) => { if (s.on) loose |= 1 << i; });
        out[o++] = torn;
        out[o++] = loose;
        for (const b of /** @type {any[]} */ (this.doll.bodies)) {
            if (!b.mesh) continue;
            out.set(b.x, o);
            out.set(b.q, o + 3);
            o += 7;
        }
        for (const r of this.ropes) { out.set(r.p, o); o += NODES * 3; }
    }

    /** Draw a moment between two recorded ones. The live pieces stay where they are. */
    show(rows, a, b, u) {
        const torn = rows[a], loose = rows[a + 1], strung = !!(torn & 1);
        this.doll.joints.forEach((j, i) => { for (const e of j.ends) e.setEnabled(!!(torn & (2 << i))); });
        let k = 2, scrap = 0;
        for (const c of /** @type {any[]} */ (this.doll.bodies)) {
            if (!c.mesh) continue;
            const out = this.scraps.includes(c) ? !!(loose & (1 << scrap++)) : true, m = c.mesh, p = a + k, q = b + k;
            k += 7;
            m.setEnabled(out);
            if (!out) continue;
            m.position.set(mix(rows[p], rows[q], u), mix(rows[p + 1], rows[q + 1], u), mix(rows[p + 2], rows[q + 2], u));
            const s = rows[p + 3] * rows[q + 3] + rows[p + 4] * rows[q + 4] + rows[p + 5] * rows[q + 5] + rows[p + 6] * rows[q + 6] < 0 ? -1 : 1;
            m.rotationQuaternion.set(mix(rows[p + 3], s * rows[q + 3], u), mix(rows[p + 4], s * rows[q + 4], u), mix(rows[p + 5], s * rows[q + 5], u), mix(rows[p + 6], s * rows[q + 6], u)).normalize();
        }
        this.ropeMesh.setEnabled(strung);
        if (!strung) return;
        const n = NODES * 3, at = this._shown || (this._shown = this.ropes.map(() => new Float64Array(n)));
        at.forEach((d, r) => { for (let i = 0; i < n; i++) d[i] = mix(rows[a + k + r * n + i], rows[b + k + r * n + i], u); });
        this._drawRopes(at);
    }

    /** Nothing of it to be seen; `restore` brings the live pieces back. */
    blank() {
        for (const m of this.meshes) m.setEnabled(false);
        this.ropeMesh.setEnabled(false);
    }

    restore() {
        this.blank();
        if (!this.shown) return;
        for (const b of /** @type {any[]} */ (this.doll.bodies)) if (b.mesh) b.mesh.setEnabled(b.on);
        for (const j of this.doll.joints) for (const e of j.ends) e.setEnabled(this.gore && !j.on);
        this.ropeMesh.setEnabled(this.strung);
        this.sync();
    }

    _drawRopes(at = this.ropes.map((r) => r.p)) {
        const P = this._rp, N = this._rn, O = this._ro || (this._ro = new Vector3());
        O.set(at[0][0], at[0][1], at[0][2]);
        this.ropeMesh.position.copyFrom(O);
        this.ropes.forEach((r, ri) => {
            const p = at[ri];
            for (let i = 0; i < NODES; i++) {
                const o = i * 3, a = Math.max(0, i - 1) * 3, b = Math.min(NODES - 1, i + 1) * 3;
                let dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
                const l = Math.hypot(dx, dy, dz) || 1;
                dx /= l; dy /= l; dz /= l;
                let ux = -dz, uy = 0.01, uz = dx;
                const ul = Math.hypot(ux, uy, uz) || 1;
                ux /= ul; uy /= ul; uz /= ul;
                const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
                // Knuckled along its length, like the real thing.
                const R = r.r * (0.8 + 0.35 * Math.abs(Math.sin(i * 1.7 + ri)));
                for (let s = 0; s < SIDES; s++) {
                    const t = (s / SIDES) * Math.PI * 2, c = Math.cos(t), q = Math.sin(t), k = ((ri * NODES + i) * SIDES + s) * 3;
                    const nx = ux * c + vx * q, ny = uy * c + vy * q, nz = uz * c + vz * q;
                    N[k] = nx; N[k + 1] = ny; N[k + 2] = nz;
                    P[k] = p[o] - O.x + nx * R; P[k + 1] = p[o + 1] - O.y + ny * R; P[k + 2] = p[o + 2] - O.z + nz * R;
                }
            }
        });
        this.ropeMesh.updateVerticesData(VertexBuffer.PositionKind, P);
        this.ropeMesh.updateVerticesData(VertexBuffer.NormalKind, N);
    }

    /** Put the real board where the flying one is, after board.update has placed it. */
    syncBoard() {
        const b = this.board, m = this.game.board.mesh;
        if (!this.shown || !b.on) return;
        m.position.set(b.x[0], b.x[1], b.x[2]);
        m.rotationQuaternion?.set(b.q[0], b.q[1], b.q[2], b.q[3]);
    }
}
export { rot };
