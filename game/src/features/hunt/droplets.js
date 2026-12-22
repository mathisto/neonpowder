/**
 * Blood in the air: drops drawn out along the way they fly, mist off the hard
 * hits, clots. Every drop that lands leaves its mark in the blood field, longer
 * the flatter it came in, so the spatter on the snow is the spray that made it.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Constants } from "@babylonjs/core/Engines/constants";
import { SPELL_LIGHT_UNIFORMS } from "../../spells/spellLights.js";
import { whenReady } from "../../core/gpuUtil.js";
import vert from "./drops.vertex.wgsl?raw";
import frag from "./drops.fragment.wgsl?raw";

const MAX = 2000;
export const DROP = 0, MIST = 1, CLOT = 2;
const G = 13;

export class Droplets {
    constructor(scene, lifts, terrain, field) {
        ShaderStore.ShadersStoreWGSL.bloodDropsVertexShader = vert;
        ShaderStore.ShadersStoreWGSL.bloodDropsPixelShader = frag;
        this.terrain = terrain;
        this.field = field;
        /** x y z vx vy vz size age life kind opacity */
        this.p = new Float32Array(MAX * 11);
        this.count = 0;
        /** Where drops are written down for a replay, or null. */
        this.tape = null;
        this._pos = new Float32Array(MAX * 12);
        this._col = new Float32Array(MAX * 16);
        const idx = new Uint32Array(MAX * 6);
        for (let i = 0; i < MAX; i++) idx.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6);
        const m = (this.mesh = new Mesh("bloodDrops", scene));
        m.setVerticesData(VertexBuffer.PositionKind, this._pos, true, 3);
        m.setVerticesData(VertexBuffer.ColorKind, this._col, true, 4);
        m.setIndices(idx);
        m.alwaysSelectAsActiveMesh = true;
        m.isPickable = false;
        m.renderingGroupId = 2;
        m.hasVertexAlpha = true;
        this.material = new ShaderMaterial("bloodDrops", scene, { vertex: "bloodDrops", fragment: "bloodDrops" }, {
            attributes: ["position", "color"],
            uniforms: ["world", "viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR", "ambientIntensity", ...SPELL_LIGHT_UNIFORMS],
            shaderLanguage: ShaderLanguage.WGSL, needAlphaBlending: true,
        });
        this.material.backFaceCulling = false;
        this.material.disableDepthWrite = true;
        this.material.alphaMode = Constants.ALPHA_COMBINE;
        m.material = this.material;
        m.isVisible = false;
        lifts.extraMaterials.push(this.material);
        this._seed = 0;
    }

    async warmUp() {
        this.mesh.isVisible = true;
        await whenReady(this.material, "blood drops", [this.mesh, false]);
        this.mesh.isVisible = false;
    }

    emit(x, y, z, vx, vy, vz, size, kind = DROP, life = 3, opacity = 1) {
        this.tape?.log("drop", [x, y, z, vx, vy, vz, size, kind, life, opacity]);
        const i = this.count < MAX ? this.count++ : (this._seed = (this._seed + 1) % MAX);
        this.p.set([x, y, z, vx, vy, vz, size, 0, life, kind, opacity], i * 11);
    }

    /**
     * A spurt: `n` drops from a point along a direction, spread, with mist.
     * @param {number} mist how many puffs of it
     */
    burst(x, y, z, dx, dy, dz, n, speed, spread, mist = 0, size = 0.013) {
        const r = () => (Math.random() + Math.random() + Math.random()) * 0.667 - 1;
        for (let i = 0; i < n; i++) {
            const k = speed * (0.25 + 0.95 * Math.random());
            const s = size * (0.35 + 1.9 * Math.random() ** 3);
            this.emit(x, y, z, (dx + r() * spread) * k, (dy + r() * spread) * k, (dz + r() * spread) * k, s, Math.random() < 0.06 ? CLOT : DROP, 4);
        }
        for (let i = 0; i < mist; i++) {
            const k = speed * (0.1 + 0.4 * Math.random());
            this.emit(x, y, z, (dx + r() * spread) * k, (dy + r() * spread) * k + 0.4, (dz + r() * spread) * k,
                0.1 + 0.2 * Math.random(), MIST, 0.5 + 0.6 * Math.random(), 0.12 + 0.14 * Math.random());
        }
    }

    clear() {
        this.count = 0;
        this.mesh.isVisible = false;
    }

    /** Set the live drops aside for a replay's, which leave no marks. */
    park() {
        this._parked = { p: this.p.slice(0, this.count * 11), count: this.count, field: this.field, tape: this.tape };
        this.field = this.tape = null;
        this.clear();
    }

    unpark() {
        const k = this._parked;
        this._parked = null;
        this.p.set(k.p);
        Object.assign(this, { count: k.count, field: k.field, tape: k.tape });
        this.mesh.isVisible = false;
    }

    update(dt, cam) {
        if (!this.count) {
            if (this.mesh.isVisible) this.mesh.isVisible = false;
            return;
        }
        const p = this.p;
        for (let i = 0; i < this.count; i++) {
            const o = i * 11;
            const kind = p[o + 9], size = p[o + 6];
            const drag = kind === MIST ? 3.2 : Math.min(1.6, 0.006 / size);
            const d = Math.exp(-drag * dt);
            p[o + 3] *= d; p[o + 5] *= d;
            p[o + 4] = p[o + 4] * d - (kind === MIST ? 0.7 : G) * dt;
            p[o] += p[o + 3] * dt; p[o + 1] += p[o + 4] * dt; p[o + 2] += p[o + 5] * dt;
            p[o + 7] += dt;
            let dead = p[o + 7] > p[o + 8];
            if (!dead && kind !== MIST && p[o + 4] < 2) {
                const g = this.terrain.heightAt(p[o], p[o + 2]);
                if (p[o + 1] < g + 0.01) {
                    dead = true;
                    const vx = p[o + 3], vy = p[o + 4], vz = p[o + 5], h = Math.hypot(vx, vz);
                    const long = Math.min(5, Math.max(1, Math.hypot(h, vy) / Math.max(0.6, Math.abs(vy))));
                    this.field?.splat(p[o], p[o + 2], size * (1.7 + 1.2 * Math.random()), Math.min(1.1, 0.25 + size * 26), Math.atan2(vz, vx), long, 0.75, 0.05);
                }
            }
            if (dead) {
                p.copyWithin(o, (this.count - 1) * 11, this.count * 11);
                this.count--;
                i--;
            }
        }
        this._layout(cam);
        this.mesh.isVisible = this.count > 0;
    }

    _layout(cam) {
        const p = this.p, P = this._pos, C = this._col;
        for (let i = 0; i < this.count; i++) {
            const o = i * 11, x = p[o], y = p[o + 1], z = p[o + 2], kind = p[o + 9];
            let ux = p[o + 3], uy = p[o + 4], uz = p[o + 5];
            const v = Math.hypot(ux, uy, uz) || 1;
            ux /= v; uy /= v; uz /= v;
            let cx = cam.x - x, cy = cam.y - y, cz = cam.z - z;
            const cl = Math.hypot(cx, cy, cz) || 1;
            cx /= cl; cy /= cl; cz /= cl;
            let rx = uy * cz - uz * cy, ry = uz * cx - ux * cz, rz = ux * cy - uy * cx;
            const rl = Math.hypot(rx, ry, rz) || 1;
            rx /= rl; ry /= rl; rz /= rl;
            const mist = kind === MIST, t = p[o + 7] / p[o + 8];
            const s = mist ? p[o + 6] * (1 + 2.2 * Math.sqrt(t)) : p[o + 6];
            const long = mist ? s : s * Math.min(9, 1 + v * 0.75);
            const a = p[o + 10] * (mist ? (1 - t) * (1 - t) : 1) * Math.max(0, Math.min(1, (cl - 0.7) / 1.1));
            for (let k = 0; k < 4; k++) {
                const su = k === 0 || k === 3 ? -1 : 1, sv = k < 2 ? -1 : 1;
                const q = i * 12 + k * 3, c = i * 16 + k * 4;
                P[q] = x + ux * long * sv + rx * s * su;
                P[q + 1] = y + uy * long * sv + ry * s * su;
                P[q + 2] = z + uz * long * sv + rz * s * su;
                C[c] = su; C[c + 1] = sv; C[c + 2] = kind; C[c + 3] = a;
            }
        }
        // Fold away what is not in use.
        P.fill(0, this.count * 12, Math.min(P.length, (this._last || 0) * 12));
        this._last = this.count;
        this.mesh.updateVerticesData(VertexBuffer.PositionKind, P);
        this.mesh.updateVerticesData(VertexBuffer.ColorKind, C);
    }
}
