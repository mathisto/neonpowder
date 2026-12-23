/**
 * A ridden line on the mountain: carved into the snow through the old tracks
 * (character/oldTracks.js), so it draws like any track and riding in it is as
 * fast, and tinted by a thin ribbon that glows at night like the dye on a race
 * course. The ribbon covers a window around the rider and slides along with
 * them; ground heights are looked up once per point.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color3 } from "@babylonjs/core/Maths/math";

import { whenReady } from "../../core/gpuUtil.js";
import { Playback } from "./playback.js";
import { F_GROUND, F_BAIL, F_RAIL } from "./codec.js";

import lineVert from "./line.vertex.wgsl?raw";
import lineFrag from "./line.fragment.wgsl?raw";

/** Points along the carved line, and along the ribbon (every RIB-th), m. */
const STEP = 0.5;
const RIB = 3;
/** Ribbon cross-sections in the mesh, and how many of them lie behind the rider. */
const SECTIONS = 220;
const BEHIND = 25;
/** Half-width of the glow, m, and its height over the snow. */
const HALF = 0.55;
const LIFT = 0.16;
/** Cross-sections given their ground height in one frame; the rest wait. */
const NEW_HEIGHTS = 40;

/**
 * The line of a run, resampled STEP apart: where the rider was on the snow.
 * @param {import("./codec.js").Run} run
 */
export function traceLine(run) {
    const p = new Playback(run), flat = () => 0;
    const x = [], z = [], yaw = [], cut = [];
    let lx = NaN, lz = NaN, gap = true;
    for (let t = 0; t <= p.length; t += 1 / 60) {
        const s = p.at(t, flat);
        const on = run.flags[p.i] & run.flags[p.i + 1] & F_GROUND && !((run.flags[p.i] | run.flags[p.i + 1]) & (F_BAIL | F_RAIL));
        if (!on) { gap = true; continue; }
        if (!gap && Math.hypot(s.x - lx, s.z - lz) < STEP) continue;
        x.push(s.x); z.push(s.z); yaw.push(Math.atan2(s.vx, s.vz)); cut.push(gap ? 1 : 0);
        lx = s.x; lz = s.z; gap = false;
    }
    return { x: Float32Array.from(x), z: Float32Array.from(z), yaw: Float32Array.from(yaw), cut: Uint8Array.from(cut) };
}

export class CarvedLine {
    /** @param {any} game @param {string} name @param {number[]} rgb */
    constructor(game, name, rgb) {
        this.game = game;
        this.name = name;
        this.pts = null;
        ShaderStore.ShadersStoreWGSL.riddenLineVertexShader = lineVert;
        ShaderStore.ShadersStoreWGSL.riddenLinePixelShader = lineFrag;
        const mat = (this.material = new ShaderMaterial("line_" + name, game.scene, { vertex: "riddenLine", fragment: "riddenLine" }, {
            attributes: ["position", "uv"],
            uniforms: ["viewProjection", "cameraPos", "tint", "light", "strength"],
            shaderLanguage: ShaderLanguage.WGSL,
            needAlphaBlending: true,
        }));
        mat.backFaceCulling = false;
        mat.disableDepthWrite = true;
        mat.alphaMode = Constants.ALPHA_COMBINE;
        mat.needAlphaBlending = () => true;
        mat.setColor3("tint", new Color3(rgb[0], rgb[1], rgb[2]));
        const mesh = (this.mesh = new Mesh("line_" + name, game.scene));
        mesh.renderingGroupId = 2;
        mesh.alwaysSelectAsActiveMesh = true;
        mesh.doNotSyncBoundingInfo = true;
        mesh.isPickable = false;
        mesh.material = mat;
        this._pos = new Float32Array(SECTIONS * 6);
        this._uv = new Float32Array(SECTIONS * 4);
        const vd = new VertexData();
        vd.positions = this._pos;
        vd.uvs = this._uv;
        vd.indices = [];
        for (let i = 0; i < SECTIONS - 1; i++) vd.indices.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
        vd.applyToMesh(mesh, true);
        mesh.isVisible = false;
        this._at = -1;
        this._near = 0;
    }

    async warmUp() {
        await whenReady(this.material, "ridden line", [this.mesh, false]);
    }

    /** Show the line of a run. @param {import("./codec.js").Run|null} run */
    show(run) {
        this._at = -1;
        this._near = 0;
        if (!run) {
            this.pts = null;
            this.mesh.isVisible = false;
            this.game.tracks.removeLine(this.name);
            return;
        }
        const p = (this.pts = traceLine(run));
        this.game.tracks.addLine(this.name, p.x, p.z, p.yaw, p.cut);
        /** Ground heights at the ribbon's two edges, filled as they come near. */
        this._yl = new Float32Array(Math.ceil(p.x.length / RIB)).fill(NaN);
        this._yr = new Float32Array(this._yl.length).fill(NaN);
    }

    draw() {
        const g = this.game, p = this.pts;
        if (!p || p.x.length < 2 * RIB) return;
        const q = g.character.position;
        // The nearest cross-section: walk from the last one, and search the
        // whole line now and then, for when the rider has been moved.
        const n = this._yl.length, d2 = (k) => (p.x[k * RIB] - q.x) ** 2 + (p.z[k * RIB] - q.z) ** 2;
        let k = Math.min(this._near, n - 1);
        this._scan = ((this._scan || 0) + 1) % 90;
        if (this._scan === 1) for (let i = 0; i < n; i += 8) if (d2(i) < d2(k)) k = i;
        while (k + 1 < n && d2(k + 1) < d2(k)) k++;
        while (k > 0 && d2(k - 1) < d2(k)) k--;
        this._near = k;
        this.mesh.isVisible = d2(k) < 300 * 300;
        if (!this.mesh.isVisible) return;
        const first = Math.max(0, Math.min(n - SECTIONS, k - BEHIND));
        if (this._at < 0 || Math.abs(first - this._at) >= 6 || this._holes) this._fill(first);
        const m = this.material, night = g.night.amount;
        m.setVector3("cameraPos", g.rig.camera.position);
        m.setFloat("light", g.night._daySun * (0.2 * (1 - night) + 0.05 * night));
        m.setFloat("strength", 0.38 + 0.3 * night);
    }

    _fill(first) {
        const { terrain } = this.game, p = this.pts, hf = terrain.heightfield;
        const pos = this._pos, uv = this._uv, n = this._yl.length;
        this._at = first;
        this._holes = false;
        let left = NEW_HEIGHTS;
        for (let s = 0; s < SECTIONS; s++) {
            const k = Math.min(n - 1, first + s), i = k * RIB;
            const x = p.x[i], z = p.z[i], cx = Math.cos(p.yaw[i]) * HALF, cz = -Math.sin(p.yaw[i]) * HALF;
            if (Number.isNaN(this._yl[k])) {
                if (left > 0 && hf.covers(x, z)) {
                    left--;
                    this._yl[k] = terrain.heightAt(x - cx, z - cz) + LIFT;
                    this._yr[k] = terrain.heightAt(x + cx, z + cz) + LIFT;
                } else {
                    this._holes = true;
                }
            }
            const known = !Number.isNaN(this._yl[k]);
            const o = s * 6, u = s * 4;
            pos[o] = x - cx; pos[o + 1] = known ? this._yl[k] : 0; pos[o + 2] = z - cz;
            pos[o + 3] = x + cx; pos[o + 4] = known ? this._yr[k] : 0; pos[o + 5] = z + cz;
            // Nothing is drawn across an air: a cut between this section and
            // the next, or the one before, takes the glow to zero there.
            let a = known && first + s < n ? 1 : 0;
            for (let c = Math.max(1, i - RIB + 1); c <= Math.min(p.cut.length - 1, i + RIB); c++) if (p.cut[c]) a = 0;
            if (k === 0 || k === n - 1) a = 0;
            uv[u] = -1; uv[u + 1] = a; uv[u + 2] = 1; uv[u + 3] = a;
        }
        this.mesh.updateVerticesData("position", pos, false, false);
        this.mesh.updateVerticesData("uv", uv, false, false);
    }
}
