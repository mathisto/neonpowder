/**
 * Blood in the snow: a square of the hill, SIZE across, that blood pools in,
 * melts into and spreads through (bloodSim.fragment.wgsl), and the snow
 * material shows (bloodSnow.wgsl).
 *
 * One pass over a RES square, STEP seconds at a time, while anything still
 * moves; it stops REST seconds after the last drop. The stain itself stays
 * until `close` or the next `open`. With nothing open the snow shader does one
 * comparison per pixel and nothing else runs.
 */

import { ProceduralTexture } from "@babylonjs/core/Materials/Textures/Procedurals/proceduralTexture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Vector2, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { whenReady } from "../../core/gpuUtil.js";
import simFrag from "./bloodSim.fragment.wgsl?raw";

const SIZE = 26;
const RES = 1024;
const STEP = 1 / 30;
const REST = 55;
/** Splats taken in per step; the rest wait their turn. */
const BATCH = 64;
const QUEUE = 1024;
/** How deep full melt sits below the snow, m. */
const PIT = 0.05;

export class BloodField {
    /** @param {any} scene @param {any} snow the terrain's material */
    constructor(scene, snow) {
        ShaderStore.ShadersStoreWGSL.bloodSimPixelShader = simFrag;
        this.scene = scene;
        this.snow = snow;
        this.center = new Vector2(0, 0);
        this.open_ = false;
        this.size = SIZE;
        this._win = new Vector4(0, 0, 0, PIT);
        this._q = [];
        this._data = new Float32Array(BATCH * 3 * 4);
        this._splats = RawTexture.CreateRGBATexture(
            this._data, BATCH, 3, scene, false, false, Constants.TEXTURE_NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT
        );
        this._targets = [0, 1].map((i) => {
            const t = new ProceduralTexture("blood" + i, { width: RES, height: RES }, "bloodSim", scene, {
                generateMipMaps: false, type: Constants.TEXTURETYPE_HALF_FLOAT, format: Constants.TEXTUREFORMAT_RGBA,
                samplingMode: Constants.TEXTURE_BILINEAR_SAMPLINGMODE, shaderLanguage: ShaderLanguage.WGSL, skipSceneRegistration: true,
            });
            t.wrapU = t.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
            t.refreshRate = 0;
            t.autoClear = false;
            t.setTexture("splatTex", this._splats);
            return t;
        });
        this._write = 0;
        this._owed = 0;
        this._quiet = 0;
        this._tick = 0;
        this._fall = new Vector2(0, 0);
        /** Where marks are written down for a replay, or null. */
        this.tape = null;
        /** Steps run so far, for tests. */
        this.steps = 0;
        snow.setTexture("bloodTex", this._targets[1]);
        snow.setVector4("bloodWin", this._win);
    }

    async warmUp() {
        await whenReady(this._targets[0], "blood target 0");
        await whenReady(this._targets[1], "blood target 1");
        this._render(0, 0, true);
        this._render(0, 0, true);
    }

    /** Clean snow, centered here. */
    open(x, z, fallX = 0, fallZ = 0) {
        this.center.set(x, z);
        this._fall.set(fallX, fallZ);
        this._q.length = 0;
        this._render(0, 0, true);
        this._render(0, 0, true);
        this.open_ = true;
        this._quiet = 0;
        this._win.set(x, z, SIZE, PIT);
        this.snow.setVector4("bloodWin", this._win);
    }

    close() {
        if (!this.open_) return;
        this.open_ = false;
        this._q.length = 0;
        this._win.z = 0;
        this.snow.setVector4("bloodWin", this._win);
    }

    covers(x, z) {
        const h = SIZE / 2 - 0.3;
        return this.open_ && Math.abs(x - this.center.x) < h && Math.abs(z - this.center.y) < h;
    }

    /**
     * Blood landing on the snow.
     * @param {number} x @param {number} z
     * @param {number} r radius, m
     * @param {number} amount 0.1 a fleck, 1 soaked, 2 a pool
     * @param {number} [yaw] of the long axis (0 along x, turning toward z)
     * @param {number} [long] how much longer it is that way
     * @param {number} [ragged] 0 round .. 1 torn
     * @param {number} [melt] pit it makes at once
     */
    splat(x, z, r, amount, yaw = 0, long = 1, ragged = 0.7, melt = 0) {
        if (this._q.length >= QUEUE || !this.covers(x, z)) return;
        const row = [x, z, Math.max(r, 0.03), amount, Math.cos(yaw), Math.sin(yaw), long, Math.random() * 50, ragged, melt, 0, 0];
        this.tape?.log("splat", row);
        this.put(row);
    }

    /** One mark, as `splat` made it. */
    put(row) {
        this._q.push(row);
        this._quiet = 0;
    }

    /** Make this the square the snow shows: there is another for replays. */
    show() {
        this.snow.setTexture("bloodTex", this._targets[1 - this._write]);
        this.snow.setVector4("bloodWin", this._win);
    }

    /** @param {number} dt real seconds */
    update(dt) {
        if (!this.open_ || this._quiet > REST) return;
        this._quiet += dt;
        this._owed = Math.min(this._owed + dt, STEP * 3);
        while (this._owed >= STEP) {
            this._owed -= STEP;
            const n = Math.min(BATCH, this._q.length);
            if (n) {
                const d = this._data;
                for (let i = 0; i < n; i++) {
                    const s = this._q[i];
                    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) d[(r * BATCH + i) * 4 + c] = s[r * 4 + c];
                }
                this._q.splice(0, n);
                this._splats.update(d);
            }
            this._render(STEP, n, false);
            // Splats are read when the pass is drawn: one upload, one pass.
            if (this._q.length) break;
        }
    }

    _render(dt, n, wipe) {
        const t = this._targets[this._write], prev = this._targets[1 - this._write];
        t.setTexture("prevTex", prev);
        t.setVector2("center", this.center);
        t.setFloat("size", SIZE);
        t.setFloat("res", RES);
        t.setFloat("dt", dt);
        t.setFloat("splats", n);
        t.setFloat("stride", 2 + (this._tick++ % 3));
        t.setVector2("fall", this._fall);
        t.setFloat("wipe", wipe ? 1 : 0);
        t.render();
        this.snow.setTexture("bloodTex", t);
        this._write = 1 - this._write;
        this.steps++;
    }
}
