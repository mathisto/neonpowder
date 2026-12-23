import { MILL } from "../core/course.js";
/**
 * The baked macro heightfield.
 *
 * Two textures and one CPU mirror:
 *
 *   heightTex  R32F, 4096² over a 2048 m field (0.5 m/texel). Sampled bicubically
 *              by the clipmap vertex shader.
 *   auxTex     RGBA16F, 2048². Slope XY, rock mask, exposure. Derived from
 *              heightTex rather than from the analytic function, so the normals
 *              describe exactly the surface the vertices displace to.
 *   heightCPU  Float32Array mirror of heightTex, read back once.
 *
 * Endless world: the bake covers a 2048 m window that is re-centred ahead of
 * the rider (`follow`). Heights are a function of absolute world position, so
 * a re-bake joins the old one exactly; only the window moves. The CPU mirror
 * covers a smaller 1024 m window around the rider, read back from the GPU
 * after each re-bake, and keeps its own origin so it stays valid while the
 * next readback is in flight.
 *
 * The CPU mirror is the point of baking at all. Character grounding, footfall
 * placement and spell impact points all need heights, and re-implementing the
 * noise in JavaScript would mean f32 GPU maths against f64 JS maths — the two
 * would disagree by centimetres and the character would visibly float or sink.
 * Reading back the exact bake makes disagreement structurally impossible.
 */

import { ProceduralTexture } from "@babylonjs/core/Materials/Textures/Procedurals/proceduralTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Vector2, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Park, kickerHeight, pipeCell, pipeEnvelope, pipeProfile, CELL_X, CELL_Z, PIPE_LIP, PIPE_DEPTH } from "./park.js";
import { S } from "../core/settings.js";
import { SLOPE_GRADE } from "../core/world.js";
import { bakeOnce } from "../core/gpuUtil.js";
import { countEvent } from "../core/perf.js";

export const WORLD_SIZE = 2048; // metres across the whole field
export const HEIGHT_RES = 4096; // 0.5 m per texel
export const AUX_RES = 2048;

/** How far ahead (downhill, +Z) of the rider the bake window is centred. */
const AHEAD = 320;
/** Re-centre once the rider drifts this far from where the window expects them. */
const RECENTER_AT = 160;
/** CPU mirror window, metres across, centred on the rider at bake time. */
const CPU_SPAN = 1024;

export class Heightfield {
    /** @param {import("@babylonjs/core/scene").Scene} scene */
    constructor(scene) {
        /** Kickers and rails. The bake draws them; the CPU adds them exactly. */
        this.park = new Park();
        this.park.hf = this;
        /** Bumped each time the CPU mirror moves; rails rebuild on it. */
        this.cpuVersion = 0;
        this.refreshAge = 2;
        this.scene = scene;
        this.origin = new Vector2(-WORLD_SIZE / 2, AHEAD - WORLD_SIZE / 2);
        this.size = WORLD_SIZE;
        this.texelWorld = WORLD_SIZE / HEIGHT_RES;
        /** CPU mirror origin, world metres; independent of the GPU window. */
        this.cpuOrigin = new Vector2(-CPU_SPAN / 2, -CPU_SPAN / 2);
        this.cpuSize = CPU_SPAN;
        this._busy = false;
        this._next = new Vector2();
        /** Re-bakes so far, for the overlay and for tests. */
        this.recenters = 0;

        /** @type {Float32Array|null} */
        this.heightCPU = null;
        this.cpuRes = 0;
        /** Measured relief, filled in by `_readback`. */
        this.minHeight = 0;
        this.maxHeight = 0;

        this.heightTex = new ProceduralTexture(
            "heightTex",
            { width: HEIGHT_RES, height: HEIGHT_RES },
            "heightBake",
            scene,
            {
                generateMipMaps: false,
                type: Constants.TEXTURETYPE_FLOAT,
                // Two channels, not four: the bake writes height in R and the
                // rock mask in G, and nothing reads B or A. At 4096² the two
                // unused channels would be 134 MB of VRAM holding zeroes.
                format: Constants.TEXTUREFORMAT_RG,
                samplingMode: Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
                shaderLanguage: ShaderLanguage.WGSL,
                skipSceneRegistration: true,
            }
        );
        this.heightTex.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.heightTex.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.heightTex.refreshRate = 0;

        this.auxTex = new ProceduralTexture(
            "auxTex",
            { width: AUX_RES, height: AUX_RES },
            "auxBake",
            scene,
            {
                generateMipMaps: false,
                type: Constants.TEXTURETYPE_HALF_FLOAT,
                format: Constants.TEXTUREFORMAT_RGBA,
                samplingMode: Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
                shaderLanguage: ShaderLanguage.WGSL,
                skipSceneRegistration: true,
            }
        );
        this.auxTex.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.auxTex.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.auxTex.refreshRate = 0;
    }

    /** Run both bakes and mirror the height to the CPU. */
    async bake() {
        if (MILL && !this.mill) this.mill = await (await import("./mill.js")).bindMill(this.heightTex);
        this._setBakeUniforms(this.origin);
        await bakeOnce(this.heightTex, "heightBake");

        // The aux bake differentiates the height bake, so it has to run after.
        this.auxTex.setTexture("heightTex", this.heightTex);
        this.auxTex.setFloat("texelWorld", this.texelWorld);
        this.auxTex.setFloat("invHeightRes", 1 / HEIGHT_RES);
        await bakeOnce(this.auxTex, "auxBake");

        await this._readback(0, 0);
    }

    _setBakeUniforms(origin) {
        const windAngle = (S.windDirection * Math.PI) / 180;
        this.heightTex.setVector2("worldOrigin", origin);
        this.heightTex.setFloat("worldSize", this.size);
        this.heightTex.setFloat("windAngle", windAngle);
        this.heightTex.setFloat("heightAmp", S.macroHeightScale);
    }

    /**
     * Keep the bake window ahead of the rider. Cheap to call every frame: it
     * does nothing until the rider has drifted far enough.
     *
     * Both bakes are issued and the window origin is swapped in one synchronous
     * step, with no await between, so no frame ever draws the new texture at
     * the old origin. Only the CPU readback is asynchronous, and the old CPU
     * mirror stays valid meanwhile because it carries its own origin.
     * @param {number} x @param {number} z rider position
     */
    follow(x, z) {
        // Ground queries always use the complete current mirror. Let existing
        // flag and light caches re-seat on successive ticks so their mesh
        // work doesn't coincide with lift clearance and rail collision.
        if (this.refreshAge < 2) this.refreshAge = this.covers(x, z, 200) ? this.refreshAge + 1 : 2;
        if (this._busy) {
            const resume = this._resumeMirror;
            this._resumeMirror = null;
            // When simulation outruns GPU completion, protect the 200 m
            // landing preview. Only enlarge reads as the old window runs out.
            if (resume) resume(this.covers(x, z, 300) ? 64 : this.covers(x, z, 260) ? 512 : Infinity);
            return;
        }
        const half = this.size / 2;
        const cx = this.origin.x + half;
        const cz = this.origin.y + half - AHEAD;
        if (Math.hypot(x - cx, z - cz) < RECENTER_AT) return;

        // Snap to whole texels so every re-bake samples the noise at the same
        // world positions and the surface cannot shimmer between bakes.
        const t = this.texelWorld;
        this._next.set(
            Math.round((x - half) / t) * t,
            Math.round((z + AHEAD - half) / t) * t
        );

        this._busy = true;
        this._setBakeUniforms(this._next);
        this.heightTex.render();
        this.auxTex.render();
        this.origin.copyFrom(this._next);
        this.recenters++;
        countEvent("terrain recenters");

        this._readback(x, z, this.covers(x, z, 240))
            .catch((e) => console.warn("[heightfield] readback failed", e))
            .finally(() => { this._busy = false; });
    }

    /**
     * Mirror a CPU_SPAN window of the bake around (x, z) to the CPU.
     * @param {number} x @param {number} z
     */
    async _readback(x, z, streaming = false) {
        const t = this.texelWorld;
        const span = Math.round(CPU_SPAN / t);
        let tx = Math.round((x - CPU_SPAN / 2 - this.origin.x) / t);
        let tz = Math.round((z - CPU_SPAN / 2 - this.origin.y) / t);
        tx = clampi(tx, 0, HEIGHT_RES - span);
        tz = clampi(tz, 0, HEIGHT_RES - span);
        const ox = this.origin.x + tx * t;
        const oz = this.origin.y + tz * t;

        const res = span / 2;
        const dst = this._spareMirror || new Float32Array(res * res);
        const mirror = { dst, ox, oz, span, t, res, lo: Infinity, hi: -Infinity, rlo: Infinity, rhi: -Infinity };
        const park = this.park;
        mirror.kickers = park ? Array.from(park.featuresIn(ox, oz, ox + span * t, oz + span * t)) : [];
        // A moving rider still has at least 240 m of valid ground. Stage one
        // strip per follow tick instead of mapping 32 MiB in one callback.
        // Initial placement and long jumps need their grounding immediately.
        let rows = streaming ? 64 : span;
        for (let row = 0; row < span; row += rows) {
            if (row) {
                const budget = await new Promise(resolve => { this._resumeMirror = resolve; });
                rows = Math.min(span - row, budget);
            }
            if (this._disposed) return;
            // Only the first copy must flush the two bake passes.
            const raw = await this.heightTex.readPixels(0, 0, null, row === 0, false, tx, tz + row, span, rows);
            if (this._disposed) return;
            if (!raw?.length) throw Error("Empty heightfield readback");
            countEvent("terrain readback bytes", raw.byteLength);
            countEvent("terrain strips");
            reduceStrip(mirror, raw, row, rows, !!park);
        }
        // Never expose a mix of two coordinate frames to rendering or physics.
        this._spareMirror = this.heightCPU;
        this.heightCPU = dst;
        this.cpuRes = res;
        this.cpuOrigin.set(ox, oz);
        this.cpuSize = span * t;
        this.cpuTexel = this.cpuSize / res;
        this.minHeight = mirror.lo;
        this.maxHeight = mirror.hi;
        this.minRelief = mirror.rlo;
        this.maxRelief = mirror.rhi;
        this.refreshAge = streaming ? 0 : 2;
        this.cpuVersion++;
        countEvent("terrain readbacks");
    }

    /**
     * Bicubic B-spline height lookup, matching the vertex shader's
     * reconstruction so the ground the character stands on is the ground that
     * is drawn.
     * @param {number} x @param {number} z
     */
    heightAt(x, z) {
        return this.baseAt(x, z) + (this.park ? this.park.featureHeight(x, z) : 0);
    }

    /** The landform alone: the smoothed grid, without park features. */
    /** True when (x, z) lies inside the CPU mirror, `margin` metres from its edge. */
    covers(x, z, margin = 4) {
        if (!this.heightCPU) return false;
        const o = this.cpuOrigin, s = this.cpuSize;
        return x > o.x + margin && x < o.x + s - margin && z > o.y + margin && z < o.y + s - margin;
    }

    baseAt(x, z) {
        const h = this.heightCPU;
        if (!h) return 0;
        const res = this.cpuRes;

        const fx = ((x - this.cpuOrigin.x) / this.cpuSize) * res - 0.5;
        const fz = ((z - this.cpuOrigin.y) / this.cpuSize) * res - 0.5;

        const ix = Math.floor(fx);
        const iz = Math.floor(fz);
        const tx = fx - ix;
        const tz = fz - iz;

        // Cubic B-spline weights.
        const wx = _w;
        const wz = _w2;
        bsplineWeights(tx, wx);
        bsplineWeights(tz, wz);

        let sum = 0;
        for (let j = 0; j < 4; j++) {
            const zz = clampi(iz - 1 + j, 0, res - 1);
            const row = zz * res;
            let rowSum = 0;
            for (let i = 0; i < 4; i++) {
                const xx = clampi(ix - 1 + i, 0, res - 1);
                rowSum += h[row + xx] * wx[i];
            }
            sum += rowSum * wz[j];
        }
        return sum;
    }

    /**
     * Surface normal from the same reconstruction, by central difference.
     * @param {number} x @param {number} z @param {Vector3} out
     */
    normalAt(x, z, out) {
        // The landform's slope over a grid cell; the kickers' and pipes' over
        // 5 cm, so a lip's angle is the lip's and not smeared into the drop behind it.
        const e = this.cpuTexel || 1;
        let gx = (this.baseAt(x + e, z) - this.baseAt(x - e, z)) / (2 * e);
        let gz = (this.baseAt(x, z + e) - this.baseAt(x, z - e)) / (2 * e);
        if (this.park) {
            const k = 0.05;
            gx += (this.park.featureHeight(x + k, z) - this.park.featureHeight(x - k, z)) / (2 * k);
            gz += (this.park.featureHeight(x, z + k) - this.park.featureHeight(x, z - k)) / (2 * k);
        }
        out.set(-gx, 1, -gz);
        out.normalize();
        return out;
    }

    dispose() {
        this._disposed = true;
        this._resumeMirror?.();
        this._resumeMirror = null;
        this._spareMirror = null;
        for (const t of this.mill?.textures || []) t.dispose();
        this.heightTex.dispose();
        this.auxTex.dispose();
        this.heightCPU = null;
    }
}

const _w = new Float32Array(4);
const _w2 = new Float32Array(4);

function bsplineWeights(t, out) {
    const t2 = t * t;
    const t3 = t2 * t;
    out[0] = (1 - 3 * t + 3 * t2 - t3) / 6;
    out[1] = (4 - 6 * t2 + 3 * t3) / 6;
    out[2] = (1 + 3 * t + 3 * t2 - 3 * t3) / 6;
    out[3] = t3 / 6;
}

function clampi(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

// Strip rows are paired at the original half-meter phase. Preserve the
// Float32 writes and addition order of the full-window grounding mirror.
export function reduceStrip(m, src, row, rows, park) {
    const { ox, oz, t, span, res, dst } = m;
    const stride = src.length / (span * rows);
    if (![1, 2, 4].includes(stride)) throw Error("Unexpected height texture channels");
    const last = row + rows - 1;
    for (const k of m.kickers) {
        if (k.pipe || k.runout) continue;
        const r = k.L + Math.max(0.8, 0.7 * k.H) + k.W;
        const j0 = Math.max(row, Math.floor((k.z - r - oz) / t)), j1 = Math.min(last, Math.ceil((k.z + r - oz) / t));
        if (j0 > j1) continue;
        const i0 = Math.max(0, Math.floor((k.x - r - ox) / t)), i1 = Math.min(span - 1, Math.ceil((k.x + r - ox) / t));
        for (let j = j0; j <= j1; j++) {
            const wz = oz + (j + 0.5) * t;
            for (let i = i0; i <= i1; i++) {
                const kh = kickerHeight(k, ox + (i + 0.5) * t, wz);
                if (kh > 0) src[((j - row) * span + i) * stride] -= kh;
            }
        }
    }
    // Within this narrow band even the outer filter taps lie in the
    // same column. Resolve the cell and envelope once per row. Retain the
    // original inclusive boundary rows where neighboring pipe cells meet.
    const endX = Math.floor((ox + span * t) / CELL_X);
    const endZ = Math.min(Math.floor((oz + span * t) / CELL_Z), Math.floor((oz + last * t) / CELL_Z));
    if (park) for (let cj = Math.max(Math.floor(oz / CELL_Z), Math.floor((oz + row*t) / CELL_Z) - 1); cj <= endZ; cj++) {
        const j0 = Math.max(row, Math.floor((cj * CELL_Z - oz) / t)), j1 = Math.min(last, Math.ceil(((cj + 1) * CELL_Z - oz) / t));
        if (j0 > j1) continue;
        for (let ci = Math.floor(ox / CELL_X); ci <= endX; ci++) {
            if (!pipeCell(ci, cj)) continue;
            const xc = (ci + 0.5) * CELL_X, r = PIPE_LIP + 1;
            const i0 = Math.max(0, Math.floor((xc - r - ox) / t)), i1 = Math.min(span - 1, Math.ceil((xc + r - ox) / t));
            for (let j = j0; j <= j1; j++) {
                const wz = oz + (j + 0.5) * t, cell = Math.floor(wz / CELL_Z);
                if (cell !== cj && !pipeCell(ci, cell)) continue;
                const e = pipeEnvelope(ci, cell, wz);
                if (!e) continue;
                const at = i => e * (pipeProfile(ox + (i + 0.5) * t - xc) - PIPE_DEPTH);
                let left = at(i0 - 1), middle = at(i0);
                for (let i = i0; i <= i1; i++) {
                    const right = at(i + 1);
                    const ph = (8 * middle - left - right) / 6;
                    if (ph !== 0) src[((j - row) * span + i) * stride] -= ph;
                    left = middle;
                    middle = right;
                }
            }
        }
    }
    let { lo, hi, rlo, rhi } = m;
    for (let j = 0; j < rows; j += 2) {
        const y = (row + j) / 2, z = oz + (y + 0.5) * (2 * t);
        const slope = SLOPE_GRADE * z;
        const pitch = span * stride;
        for (let x = 0, i = j * pitch; x < res; x++, i += 2 * stride) {
            const v = Math.fround((src[i] + src[i+stride] + src[i+pitch] + src[i+pitch+stride]) * 0.25);
            dst[y * res + x] = v;
            if (v < lo) lo = v;
            if (v > hi) hi = v;
            const relief = v + slope;
            if (relief < rlo) rlo = relief;
            if (relief > rhi) rhi = relief;
        }
    }
    Object.assign(m, { lo, hi, rlo, rhi });
}
