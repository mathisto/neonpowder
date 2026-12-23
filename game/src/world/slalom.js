/**
 * Slalom courses: lines of gates in some of the park's empty cells.
 *
 * A course is 6 to 8 gates down the fall line, 16 m apart, each one
 * offset to alternate sides so the line between them is a run of linked
 * turns. Each gate is a pair of flags, magenta and cyan in turn as red and
 * blue are on a race hill, and the rider passes between the two flags. A flag
 * is a giant-slalom panel: two flex poles on spring hinges with a cloth panel
 * sleeved between them (gateFlags.js). Riding into one knocks the poles over
 * and pushes the fabric aside. It never crashes the rider, but each hit costs
 * a little speed, with a whack or a slap, a buzz in the pad and a small jolt.
 *
 * Every gate also builds a gate streak of its own, apart from the chain: each
 * gate in an unbroken run of gates (across courses) is worth more, and a miss
 * or a bail resets it. A course can be joined at any gate, and after a miss
 * it can be picked up again at the next one.
 *
 * Passing a gate keeps the trick chain open (so a slalom links a jump before it
 * to a jump after it) and holds the style meter. Missing one ends the run of
 * gates; three or more in a row score as a trick, and a clean course scores
 * half again. See docs/GAMEPLAY.md.
 *
 * Placement is deterministic on the park's cell grid, so the same stretch of
 * mountain always has the same courses, and pylons and features keep clear.
 *
 * Each built course is one mesh from a fixed pool (so the shadow and depth
 * passes register them once). Only flags within SIM_REACH of the rider are
 * simulated and rewritten each frame; the rest hold their last shape.
 */

import { MILL } from "../core/course.js";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Vector2 } from "@babylonjs/core/Maths/math";

import { S } from "../core/settings.js";
import { rumble } from "../core/input.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import { CELL_X, CELL_Z, cellFeature, hash } from "../terrain/park.js";
import { landmarkCell } from "./reserve.js";
import { whenReady } from "../core/gpuUtil.js";
import { GateFlag, FLAG_VERTS, PANEL_W, PANEL_H, makeRider, riderShapes } from "./gateFlags.js";

/** Share of the park's empty cells that hold a course. */
export const P_COURSE = 0.45;
const SPACING = 16;
/** Half the gap between a gate's two panels: pass inside this. */
const GATE_HALF = 2.3;
/** Course meshes in the pool: more than are ever built at once. */
const SLOTS = 16;
/**
 * Flags this close to the rider are simulated. Nearer than NEAR they take
 * substeps with the rider in them; past HALF_RATE they step every other frame.
 */
const SIM_REACH = 80;
const NEAR = 12;
const HALF_RATE = 30;
/** Wind speed at windStrength 1, m/s. */
const WIND = 4.5;
/**
 * Share of the rider's speed a hit takes, from a glancing one to a full one:
 * a pole, and the panel across the body. One frame's hits take at most
 * HIT_LOSS_MAX between them.
 */
const POLE_LOSS = [0.015, 0.05];
const CLOTH_LOSS = [0.025, 0.08];
const HIT_LOSS_MAX = 0.14;

const RED = [0.82, 0.03, 0.50];  // Neon Powder: magenta gate
const BLUE = [0.02, 0.62, 0.86]; // and cyan

/** The course in park cell (ci, cj), or null: { key, gates: [{x, z}], x0, x1, z0, z1 }. */
export function courseAt(ci, cj) {
    if (MILL) return null;
    if (cj === 0 && (ci === 0 || ci === -1)) return null;
    if (cellFeature(ci, cj) || landmarkCell(ci, cj)) return null;
    if (hash(ci, cj, 71) >= P_COURSE) return null;
    const n = 6 + Math.floor(hash(ci, cj, 72) * 3);
    const cx = (ci + 0.5 + (hash(ci, cj, 73) - 0.5) * 0.2) * CELL_X;
    const swing = 2.6 + 1.2 * hash(ci, cj, 74);
    const first = hash(ci, cj, 75) < 0.5 ? -1 : 1;
    const z0 = (cj + 0.08) * CELL_Z;
    const gates = [];
    for (let i = 0; i < n; i++) {
        gates.push({ x: cx + swing * (i % 2 === 0 ? first : -first), z: z0 + i * SPACING });
    }
    return {
        key: ci + "," + cj, gates,
        x0: cx - swing - GATE_HALF - 2, x1: cx + swing + GATE_HALF + 2,
        z0: z0 - 4, z1: z0 + (n - 1) * SPACING + 4,
    };
}

/** Courses whose box overlaps the rectangle, for keeping other things clear of them. */
export function coursesIn(x0, z0, x1, z1) {
    const out = [];
    for (let cj = Math.floor(z0 / CELL_Z) - 1; cj <= Math.floor(z1 / CELL_Z); cj++) {
        for (let ci = Math.floor(x0 / CELL_X) - 1; ci <= Math.floor(x1 / CELL_X) + 1; ci++) {
            const c = courseAt(ci, cj);
            if (c && c.x1 > x0 && c.x0 < x1 && c.z1 > z0 && c.z0 < z1) out.push(c);
        }
    }
    return out;
}

export class Slalom {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../terrain/terrain.js").Terrain} terrain
     * @param {{ shadows?: import("../render/shadows.js").ShadowSystem,
     *           depthPass?: import("../render/depthPass.js").DepthPass,
     *           sfx?: import("../audio/sfx.js").Sfx }} [opts]
     */
    constructor(scene, terrain, opts = {}) {
        this.scene = scene;
        this.terrain = terrain;
        this.sfx = opts.sfx || null;
        /** The camera rig, for a jolt on a hit; main.js sets it. */
        this.rig = null;
        /** Built courses near the rider, by key. */
        this.courses = new Map();
        /** The course being run, for the HUD: { passed, total, t } or null. */
        this.active = null;
        this._dirty = true;
        this._prev = null;
        this._time = 0;
        this._ground = (x, z) => this.terrain.heightAt(x, z);
        this._wind = { x: 0, z: 0, s: 0, dx: 0, dz: 1 };
        this._settled = null;
        this._rider = makeRider();
        this._rp = null;
        this._lean = { x: 0, z: 0 };
        this._hits = [];
        /** Per-frame numbers for tests and the debug global. */
        this.stats = { flags: 0, near: 0, mid: 0, ms: 0, slots: 0 };

        const mat = new ShaderMaterial(
            "gates", scene, { vertex: "gate", fragment: "gate" },
            {
                attributes: ["position", "normal", "color", "uv"],
                uniforms: [
                    "world", "viewProjection", "cameraPos", "sunDir", "sunRadiance",
                    "shR", "ambientIntensity", "panelSize",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.setVector2("panelSize", new Vector2(PANEL_W, PANEL_H));
        this.material = mat;
        this.materials = [mat];

        const shadowMats = [];
        const shadowMat = (c) => {
            if (shadowMats[c]) return shadowMats[c];
            const m = new ShaderMaterial(
                "gatesDepth" + c, scene, { vertex: "boardDepth", fragment: "terrainDepth" },
                {
                    attributes: ["position"],
                    uniforms: ["world", "lightViewProjection"],
                    shaderLanguage: ShaderLanguage.WGSL,
                    defines: ["BOARD_CASCADE " + c],
                }
            );
            m.backFaceCulling = false;
            return (shadowMats[c] = m);
        };
        let prepass = null;
        if (opts.depthPass) {
            prepass = new ShaderMaterial(
                "gatesPrepass", scene, { vertex: "boardPrepass", fragment: "prepass" },
                {
                    attributes: ["position"],
                    uniforms: ["world", "viewProjection"],
                    shaderLanguage: ShaderLanguage.WGSL,
                }
            );
            prepass.backFaceCulling = false;
        }

        this.slots = [];
        for (let i = 0; i < SLOTS; i++) {
            const m = new Mesh("gates" + i, scene);
            m.renderingGroupId = 1;
            m.alwaysSelectAsActiveMesh = true;
            m.doNotSyncBoundingInfo = true;
            m.material = mat;
            empty(m);
            m.setEnabled(false);
            if (opts.shadows) opts.shadows.registerCaster(m, shadowMat);
            if (prepass) opts.depthPass.registerCaster(m, prepass);
            this.slots.push({ mesh: m, course: null, pos: null, nrm: null, dirty: false });
        }
    }

    /** Compile the flag shader behind the loading screen, not on the first gate in view. */
    async warmUp() {
        await whenReady(this.material, "gates", [this.slots[0].mesh, false]);
    }

    /**
     * @param {number} dt
     * @param {import("../character/controller.js").CharacterController} ch
     * @param {import("../character/tricks.js").TrickSystem} tricks
     * @param {import("@babylonjs/core/Cameras/camera").Camera} camera
     * @param {import("../render/sky.js").Sky} sky
     */
    update(dt, ch, tricks, camera, sky) {
        this._updateWind(dt);
        this._place(ch.position);
        this._judge(dt, ch, tricks);
        this._simulate(dt, ch);
        const m = this.material;
        m.setVector3("cameraPos", camera.position);
        m.setVector3("sunDir", sky.sunDir);
        m.setColor3("sunRadiance", sky.sunRadiance);
        m.setArray4("shR", sky.sh);
        m.setFloat("ambientIntensity", S.ambientIntensity);
    }

    /** The game's wind, as the flags feel it. */
    _updateWind(dt) {
        this._time += dt;
        const a = (S.windDirection * Math.PI) / 180;
        const w = this._wind;
        w.dx = Math.sin(a);
        w.dz = Math.cos(a);
        w.s = S.windStrength;
        w.x = w.dx * WIND * w.s;
        w.z = w.dz * WIND * w.s;
    }

    _place(p) {
        const hf = this.terrain.heightfield;
        // Keep existing sites active while lifts refresh. Include discovery
        // in this delay: the new far edge can reveal whole courses or towers.
        if (this._cpuVersion >= 0 && this.terrain.heightfield.refreshAge < 1) return;
        const keep = new Set();
        for (const c of coursesIn(p.x - 150, p.z - 80, p.x + 150, p.z + 300)) {
            if (!hf.covers(c.gates[0].x, c.z0) || !hf.covers(c.gates[c.gates.length - 1].x, c.z1)) continue;
            keep.add(c.key);
            if (!this.courses.has(c.key)) {
                c.next = 0;
                c.passed = 0;
                c.start = 0;
                c.done = false;
                this._buildFlags(c);
                this.courses.set(c.key, c);
                this._dirty = true;
            }
        }
        for (const k of this.courses.keys()) {
            if (!keep.has(k)) {
                this.courses.delete(k);
                this._dirty = true;
            }
        }
        if (hf.cpuVersion !== this._cpuVersion) {
            this._cpuVersion = hf.cpuVersion;
            // An overlapping course often has exactly the same pole heights.
            // Refresh physics for every flag, upload only changed courses.
            for (const c of this.courses.values()) {
                let moved = false;
                for (const f of c.flags) if (f.reground(this._ground)) moved = true;
                if (moved && c.slot) {
                    c.slot.dirty = true;
                    this._dirty = true;
                }
            }
        }
        if (this._dirty) {
            this._dirty = false;
            this._rebuild(p);
        }
    }

    /** Gate crossings between last frame's position and this one. */
    _judge(dt, ch, tricks) {
        const x = ch.position.x, z = ch.position.z;
        const prev = this._prev;
        this._prev = { x, z };
        if (this.active) this.active.t += dt;
        if (!prev || Math.hypot(x - prev.x, z - prev.z) > 20) return; // a reset, not a ride
        for (const c of this.courses.values()) {
            if (c.done) continue;
            const g = c.gates[c.next];
            if (!(prev.z < g.z && z >= g.z)) continue;
            const t = (g.z - prev.z) / (z - prev.z);
            const gx = prev.x + (x - prev.x) * t;
            const inside = Math.abs(gx - g.x) <= GATE_HALF && ch.bail <= 0;
            c.next++;
            if (inside) {
                // Joined here (any gate counts as the start), or carried on.
                if (c.passed === 0) {
                    c.start = c.next - 1;
                    this.active = { passed: 0, total: c.gates.length - c.start, t: 0, course: c };
                }
                c.passed++;
                this.active.passed = c.passed;
                tricks.gate(c.passed, c.gates.length - c.start);
                if (c.next >= c.gates.length) this._finish(c, tricks);
            } else if (c.passed > 0) {
                // A miss ends this run of gates; the next gate can start another.
                this._finish(c, tricks);
            }
            if (c.next >= c.gates.length) c.done = true;
        }
    }

    _finish(c, tricks) {
        const t = this.active && this.active.course === c ? this.active.t : 0;
        tricks.slalom(c.passed, c.gates.length - c.start, t, c.start === 0);
        if (this.active && this.active.course === c) this.active = null;
        c.passed = 0;
    }

    /** The flags of a new course: two per gate, already hanging in the wind. */
    _buildFlags(c) {
        const w = this._wind;
        const key = Math.round(S.windDirection) + ":" + w.s.toFixed(2);
        if (!this._settled || this._settled.key !== key) {
            const t = new GateFlag(0, PANEL_W, 0, () => 0, 1, RED);
            this._settled = { key, dp: t.settle(w, this._time) };
        }
        c.flags = [];
        c.slot = null;
        c.gates.forEach((g, i) => {
            for (const s of [-1, 1]) {
                const a = g.x + s * GATE_HALF, b = g.x + s * (GATE_HALF + PANEL_W);
                const f = new GateFlag(Math.min(a, b), Math.max(a, b), g.z, this._ground, (i % 9) + 1, i % 2 ? BLUE : RED);
                f.adopt(this._settled.dp);
                c.flags.push(f);
            }
        });
    }

    /** Hand out pool meshes: free the ones whose course left, fill new ones nearest first. */
    _rebuild(p) {
        for (const s of this.slots) {
            if (s.course && this.courses.get(s.course.key) !== s.course) {
                s.course.slot = null;
                s.course = null;
                s.pos = s.nrm = null;
                empty(s.mesh);
                s.mesh.setEnabled(false);
            }
        }
        const want = [...this.courses.values()].filter((c) => !c.slot);
        const d = (c) => Math.hypot((c.x0 + c.x1) * 0.5 - p.x, Math.max(0, c.z0 - p.z, p.z - c.z1));
        want.sort((a, b) => d(a) - d(b));
        for (const c of want) {
            const s = this.slots.find((x) => !x.course);
            if (!s) break; // more courses than slots: the farthest wait
            this._fill(s, c);
        }
        for (const s of this.slots) {
            if (s.course && s.dirty) this._upload(s, true);
        }
        this.stats.slots = this.slots.filter((s) => s.course).length;
    }

    _fill(s, c) {
        const nv = c.flags.length * FLAG_VERTS;
        const col = new Float32Array(nv * 4), uv = new Float32Array(nv * 2), idx = [];
        s.pos = new Float32Array(nv * 3);
        s.nrm = new Float32Array(nv * 3);
        c.flags.forEach((f, k) => {
            f.writeStatic(col, uv, idx, k * FLAG_VERTS);
            f.writeDynamic(s.pos, s.nrm, k * FLAG_VERTS);
        });
        const vd = new VertexData();
        vd.positions = s.pos;
        vd.normals = s.nrm;
        vd.colors = col;
        vd.uvs = uv;
        vd.indices = idx;
        vd.applyToMesh(s.mesh, true);
        s.mesh.setEnabled(true);
        s.course = c;
        s.dirty = false;
        c.slot = s;
    }

    /**
     * Rewrite the moving flags of one course into its mesh. Flags are laid
     * out in course order, so only the span from the first awake flag to the
     * last goes to the GPU.
     */
    _upload(s, all) {
        const c = s.course;
        if (all) {
            c.flags.forEach((f, k) => f.writeDynamic(s.pos, s.nrm, k * FLAG_VERTS));
            s.mesh.updateVerticesData("position", s.pos, false, false);
            s.mesh.updateVerticesData("normal", s.nrm, false, false);
            s.dirty = false;
            return;
        }
        let lo = -1, hi = -1;
        c.flags.forEach((f, k) => {
            if (!f.awake) return;
            f.writeDynamic(s.pos, s.nrm, k * FLAG_VERTS);
            if (lo < 0) lo = k;
            hi = k;
        });
        if (lo >= 0) {
            const a = lo * FLAG_VERTS * 3, b = (hi + 1) * FLAG_VERTS * 3;
            s.mesh.getVertexBuffer("position").updateDirectly(s.pos.subarray(a, b), a);
            s.mesh.getVertexBuffer("normal").updateDirectly(s.nrm.subarray(a, b), a);
        }
        s.dirty = false;
    }

    /** Step the flags near the rider: poles, panels, and the rider pushing both. */
    _simulate(dt, ch) {
        if (!(dt > 0)) return;
        const t0 = performance.now();
        const p = ch.position;
        const near = [], mid = [];
        const odd = (this._frame = (this._frame || 0) + 1) & 1;
        for (const s of this.slots) {
            if (!s.course) continue;
            let any = false;
            s.course.flags.forEach((f, i) => {
                const d = Math.hypot(f.cx - p.x, f.cz - p.z);
                // Well uphill of the rider, behind the camera, a flag sleeps
                // once its poles have stopped moving.
                const behind = f.cz < p.z - 25 && f.still;
                f.awake = d < SIM_REACH && !behind && (d < HALF_RATE || (i & 1) === odd);
                if (!f.awake) return;
                any = true;
                f.lag = d < HALF_RATE ? 1 : 2;
                (d < NEAR ? near : mid).push(f);
            });
            s.dirty = any;
        }

        // The body leans into the turn: the top of the capsule follows the
        // sideways acceleration, as tan(lean) = a / g for a carving rider.
        const v = ch.velocity, acc = ch.acceleration;
        const sp = Math.hypot(v.x, v.z) || 1;
        const fx = v.x / sp, fz = v.z / sp;
        const along = acc.x * fx + acc.z * fz;
        let lx = ch.grounded ? (acc.x - fx * along) / 9.81 : 0;
        let lz = ch.grounded ? (acc.z - fz * along) / 9.81 : 0;
        const ll = Math.hypot(lx, lz);
        if (ll > 1) { lx /= ll; lz /= ll; }
        const kl = 1 - Math.exp(-8 * dt);
        this._lean.x += (lx - this._lean.x) * kl;
        this._lean.z += (lz - this._lean.z) * kl;

        const hits = this._hits;
        hits.length = 0;
        const w = this._wind, t = this._time;
        if (near.length) {
            // Substeps short enough that the rider moves less than the body's
            // radius in one, interpolating where the rider was in between.
            let rp = this._rp;
            if (!rp || Math.hypot(p.x - rp.x, p.z - rp.z) > 20) rp = { x: p.x, y: p.y, z: p.z };
            const n = Math.min(4, Math.max(1, Math.ceil(dt * 110)));
            const h = dt / n;
            const at = { x: 0, y: 0, z: 0 };
            for (let k = 1; k <= n; k++) {
                const u = k / n;
                at.x = rp.x + (p.x - rp.x) * u;
                at.y = rp.y + (p.y - rp.y) * u;
                at.z = rp.z + (p.z - rp.z) * u;
                riderShapes(this._rider, at, ch, this._lean.x, this._lean.z);
                const tk = t - dt + h * k;
                for (const f of near) f.step(h, 5, this._rider, w, tk, hits);
            }
        }
        for (const f of mid) f.step(Math.min(dt * f.lag, 1 / 30), 2, null, w, t, null);
        this._rp = { x: p.x, y: p.y, z: p.z };

        for (const s of this.slots) if (s.course && s.dirty) this._upload(s, false);
        if (hits.length) this._feel(hits, ch);

        const st = this.stats;
        st.near = near.length;
        st.mid = mid.length;
        st.flags = 0;
        for (const c of this.courses.values()) st.flags += c.flags.length;
        st.ms = performance.now() - t0;
    }

    /**
     * A hit: a share of the speed, a plastic whack for a pole or a slap for
     * the panel, a buzz in the pad and a small jolt of the camera.
     */
    _feel(hits, ch) {
        let pole = 0, cloth = 0, keep = 1;
        for (const h of hits) {
            const loss = h.kind === "pole" ? POLE_LOSS : CLOTH_LOSS;
            keep *= 1 - (loss[0] + (loss[1] - loss[0]) * h.strength);
            if (h.kind === "pole") pole = Math.max(pole, h.strength);
            else cloth = Math.max(cloth, h.strength);
        }
        keep = Math.max(1 - HIT_LOSS_MAX, keep);
        const v = ch.velocity;
        const sp = Math.hypot(v.x, v.z);
        if (ch.bail <= 0) {
            v.x *= keep;
            v.z *= keep;
        }
        this.lastHit = { pole, cloth, t: this._time, speed: sp, lost: sp * (1 - keep) };
        const k = Math.max(pole, cloth);
        rumble(0.08 + 0.25 * k, 0.25 + 0.4 * k, 60 + 40 * k);
        this.rig?.addTrauma?.(0.04 + 0.12 * k);
        if (pole > 0) this.sfx?.gate("pole", pole);
        if (cloth > 0) this.sfx?.gate("cloth", cloth);
    }
}

/** A placeholder triangle far under the world, with every attribute the shader reads. */
function empty(mesh) {
    const vd = new VertexData();
    vd.positions = [0, -1e4, 0, 0, -1e4, 0, 0, -1e4, 0];
    vd.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0];
    vd.colors = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
    vd.uvs = [0, -1, 0, -1, 0, -1];
    vd.indices = [0, 1, 2];
    vd.applyToMesh(mesh, true);
}
