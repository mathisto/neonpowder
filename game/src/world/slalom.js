/**
 * Slalom courses: lines of gates in some of the park's empty cells.
 *
 * A course is 6 to 8 gates down the fall line, 16 m apart, each one
 * offset to alternate sides so the line between them is a run of linked
 * turns. Each gate is a pair of flag panels on poles, red and blue in turn as
 * on a race hill, and the rider passes between the two panels.
 *
 * Every gate also builds a gate streak of its own, apart from the chain: each
 * gate in an unbroken run of gates (across courses) is worth more, and a miss
 * or a bail resets it.
 *
 * Passing a gate keeps the trick chain open (so a slalom links a jump before it
 * to a jump after it) and holds the style meter. Missing one ends the run of
 * gates; three or more in a row score as a trick, and a clean course scores
 * half again. See docs/GAMEPLAY.md.
 *
 * Placement is deterministic on the park's cell grid, so the same stretch of
 * mountain always has the same courses, and pylons and features keep clear.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Color3 } from "@babylonjs/core/Maths/math";

import { S } from "../core/settings.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import { CELL_X, CELL_Z, cellFeature, hash } from "../terrain/park.js";
import { box } from "./night.js";

/** Share of the park's empty cells that hold a course. */
const P_COURSE = 0.45;
const SPACING = 16;
/** Half the gap between a gate's two panels: pass inside this. */
const GATE_HALF = 2.3;
/** One panel: width between its two poles, and its top and bottom. */
const PANEL_W = 0.75;
const PANEL_LO = 0.85;
const PANEL_HI = 1.6;
const POLE_H = 1.85;

const RED = [0.82, 0.03, 0.50];  // Neon Powder: magenta gate
const BLUE = [0.02, 0.62, 0.86]; // and cyan

/** The course in park cell (ci, cj), or null: { key, gates: [{x, z}], x0, x1, z0, z1 }. */
export function courseAt(ci, cj) {
    if (cj === 0 && (ci === 0 || ci === -1)) return null;
    if (cellFeature(ci, cj)) return null;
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
     */
    constructor(scene, terrain) {
        this.terrain = terrain;
        /** Built courses near the rider, by key. */
        this.courses = new Map();
        /** The course being run, for the HUD: { passed, total, t } or null. */
        this.active = null;
        this._dirty = true;
        this._prev = null;
        this.meshes = [RED, BLUE].map((c, i) => {
            const m = new Mesh(i ? "gatesBlue" : "gatesRed", scene);
            m.renderingGroupId = 1;
            m.alwaysSelectAsActiveMesh = true;
            m.doNotSyncBoundingInfo = true;
            const mat = new ShaderMaterial(
                m.name, scene, { vertex: "board", fragment: "board" },
                {
                    attributes: ["position", "normal"],
                    uniforms: [
                        "world", "viewProjection", "cameraPos", "sunDir", "sunRadiance",
                        "shR", "ambientIntensity", "topColor", "stripeColor", "propMode", "glow", "glowColor",
                        ...SPELL_LIGHT_UNIFORMS,
                    ],
                    shaderLanguage: ShaderLanguage.WGSL,
                }
            );
            mat.backFaceCulling = false;
            mat.setColor3("topColor", new Color3(c[0], c[1], c[2]));
            mat.setColor3("stripeColor", new Color3(c[0], c[1], c[2]));
            mat.setFloat("propMode", 1);
            m.material = mat;
            apply(m, { pos: [], nrm: [], idx: [] });
            return m;
        });
        this.materials = this.meshes.map((m) => m.material);
    }

    /**
     * @param {number} dt
     * @param {import("../character/controller.js").CharacterController} ch
     * @param {import("../character/tricks.js").TrickSystem} tricks
     * @param {import("@babylonjs/core/Cameras/camera").Camera} camera
     * @param {import("../render/sky.js").Sky} sky
     */
    update(dt, ch, tricks, camera, sky) {
        this._place(ch.position);
        this._judge(dt, ch, tricks);
        for (const m of this.materials) {
            m.setVector3("cameraPos", camera.position);
            m.setVector3("sunDir", sky.sunDir);
            m.setColor3("sunRadiance", sky.sunRadiance);
            m.setArray4("shR", sky.sh);
            m.setFloat("ambientIntensity", S.ambientIntensity);
        }
    }

    _place(p) {
        const hf = this.terrain.heightfield;
        const keep = new Set();
        for (const c of coursesIn(p.x - 150, p.z - 80, p.x + 150, p.z + 300)) {
            if (!hf.covers(c.gates[0].x, c.z0) || !hf.covers(c.gates[c.gates.length - 1].x, c.z1)) continue;
            keep.add(c.key);
            if (!this.courses.has(c.key)) {
                c.next = 0;
                c.passed = 0;
                c.done = false;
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
            this._dirty = true;
        }
        if (this._dirty) {
            this._dirty = false;
            this._rebuild();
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
            if (inside) {
                c.passed++;
                c.next++;
                if (c.passed === 1) this.active = { passed: 0, total: c.gates.length, t: 0, course: c };
                this.active.passed = c.passed;
                tricks.gate(c.passed, c.gates.length);
                if (c.next >= c.gates.length) this._finish(c, tricks);
            } else if (c.passed > 0) {
                this._finish(c, tricks);
            } else if (c.next === 0) {
                // Rode past the first gate without going through it: not
                // racing this course.
                c.done = true;
            }
        }
    }

    _finish(c, tricks) {
        c.done = true;
        const t = this.active && this.active.course === c ? this.active.t : 0;
        tricks.slalom(c.passed, c.gates.length, t);
        if (this.active && this.active.course === c) this.active = null;
    }

    _rebuild() {
        const geo = [{ pos: [], nrm: [], idx: [] }, { pos: [], nrm: [], idx: [] }];
        for (const c of this.courses.values()) {
            c.gates.forEach((g, i) => {
                const G = geo[i % 2];
                for (const s of [-1, 1]) {
                    const a = g.x + s * GATE_HALF;
                    const b = g.x + s * (GATE_HALF + PANEL_W);
                    const ya = this.terrain.heightAt(a, g.z);
                    const yb = this.terrain.heightAt(b, g.z);
                    box(G, a, ya - 0.3, g.z, a, ya + POLE_H, g.z, 0.022, 0.022);
                    box(G, b, yb - 0.3, g.z, b, yb + POLE_H, g.z, 0.022, 0.022);
                    // The panel: a thin slab between the poles.
                    const y = (ya + yb) * 0.5;
                    const mid = (PANEL_LO + PANEL_HI) * 0.5;
                    box(G, a, y + mid, g.z, b, y + mid, g.z, 0.008, (PANEL_HI - PANEL_LO) * 0.5);
                }
            });
        }
        this.meshes.forEach((m, i) => apply(m, geo[i]));
    }
}

function apply(mesh, g) {
    let { pos, nrm, idx } = g;
    if (!idx.length) {
        pos = [0, -1e4, 0, 0, -1e4, 0, 0, -1e4, 0];
        nrm = [0, 1, 0, 0, 1, 0, 0, 1, 0];
        idx = [0, 1, 2];
    }
    const vd = new VertexData();
    vd.positions = pos;
    vd.normals = nrm;
    vd.indices = idx;
    vd.applyToMesh(mesh, true);
}
