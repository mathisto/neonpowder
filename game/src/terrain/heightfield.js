import { BASIN } from "../core/course.js";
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
import { Park, kickerHeight, pipeBakeHeight, pipeCell, CELL_X, CELL_Z, PIPE_LIP } from "./park.js";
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
        if (BASIN && !this.basin) this.basin = await (await import("./basin.js")).bindBasin(this.heightTex);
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
        if (this._busy) return;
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

        this._readback(x, z)
            .catch((e) => console.warn("[heightfield] readback failed", e))
            .finally(() => { this._busy = false; });
    }

    /**
     * Mirror a CPU_SPAN window of the bake around (x, z) to the CPU.
     * @param {number} x @param {number} z
     */
    async _readback(x, z) {
        const t = this.texelWorld;
        const span = Math.round(CPU_SPAN / t);
        let tx = Math.round((x - CPU_SPAN / 2 - this.origin.x) / t);
        let tz = Math.round((z - CPU_SPAN / 2 - this.origin.y) / t);
        tx = clampi(tx, 0, HEIGHT_RES - span);
        tz = clampi(tz, 0, HEIGHT_RES - span);
        const ox = this.origin.x + tx * t;
        const oz = this.origin.y + tz * t;

        const raw = await this.heightTex.readPixels(0, 0, null, true, false, tx, tz, span, span);
        if (!raw) {
            console.warn("[heightfield] readback failed; grounding will be flat");
            return;
        }
        const src = /** @type {Float32Array} */ (raw);
        countEvent("terrain readbacks");
        countEvent("terrain readback bytes", src.byteLength);

        // Derived rather than assumed. `readPixels` may hand back the texture's
        // own channel count or a widened RGBA copy depending on the backend, and
        // getting this wrong does not throw — it silently shears the grounding
        // field, which then shows up as the character sinking into slopes.
        const stride = Math.max(1, Math.round(src.length / (span * span)));

        // Take the park's kickers back out: the CPU adds them exactly in
        // `heightAt`, so its smoothed grid carries only the landform.
        if (this.park) {
            const x1 = ox + span * t, z1 = oz + span * t;
            for (const k of this.park.featuresIn(ox, oz, x1, z1)) {
                if (k.pipe || k.runout) continue;
                const r = k.L + Math.max(0.8, 0.7 * k.H) + k.W;
                const i0 = Math.max(0, Math.floor((k.x - r - ox) / t)), i1 = Math.min(span - 1, Math.ceil((k.x + r - ox) / t));
                const j0 = Math.max(0, Math.floor((k.z - r - oz) / t)), j1 = Math.min(span - 1, Math.ceil((k.z + r - oz) / t));
                for (let j = j0; j <= j1; j++) {
                    const wz = oz + (j + 0.5) * t;
                    for (let i = i0; i <= i1; i++) {
                        const kh = kickerHeight(k, ox + (i + 0.5) * t, wz);
                        if (kh > 0) src[(j * span + i) * stride] -= kh;
                    }
                }
            }
            // And the halfpipes, as the bake stored them (prefiltered). The
            // flattened landform under them stays: it is smooth.
            const ci0 = Math.floor(ox / CELL_X), ci1 = Math.floor(x1 / CELL_X);
            const cj0 = Math.floor(oz / CELL_Z), cj1 = Math.floor(z1 / CELL_Z);
            for (let cj = cj0; cj <= cj1; cj++) {
                for (let ci = ci0; ci <= ci1; ci++) {
                    if (!pipeCell(ci, cj)) continue;
                    const xc = (ci + 0.5) * CELL_X, r = PIPE_LIP + 1;
                    const i0 = Math.max(0, Math.floor((xc - r - ox) / t)), i1 = Math.min(span - 1, Math.ceil((xc + r - ox) / t));
                    const j0 = Math.max(0, Math.floor((cj * CELL_Z - oz) / t)), j1 = Math.min(span - 1, Math.ceil(((cj + 1) * CELL_Z - oz) / t));
                    for (let j = j0; j <= j1; j++) {
                        const wz = oz + (j + 0.5) * t;
                        for (let i = i0; i <= i1; i++) {
                            const ph = pipeBakeHeight(ox + (i + 0.5) * t, wz);
                            if (ph !== 0) src[(j * span + i) * stride] -= ph;
                        }
                    }
                }
            }
        }

        // Keep only R, at half resolution: 1 m spacing is ample for grounding
        // and avoids holding 67 MB resident forever.
        //
        // Averaged as a 2x2 box rather than point-sampled. Point-sampling texel
        // 2x puts the sample at world (x + 0.25) while `heightAt` reconstructs
        // as though it sat at (x + 0.5), and a quarter-texel shift on a steep
        // dune face sinks the character into the surface. The box filter lands
        // the sample exactly on the centre `heightAt` assumes.
        const res = span / 2;
        const dst = new Float32Array(res * res);
        for (let y = 0; y < res; y++) {
            const r0 = y * 2 * span;
            const r1 = (y * 2 + 1) * span;
            for (let x = 0; x < res; x++) {
                const c0 = x * 2;
                const c1 = c0 + 1;
                dst[y * res + x] =
                    (src[(r0 + c0) * stride] + src[(r0 + c1) * stride] +
                     src[(r1 + c0) * stride] + src[(r1 + c1) * stride]) * 0.25;
            }
        }

        this.heightCPU = dst;
        this.cpuRes = res;
        this.cpuOrigin.set(ox, oz);
        this.cpuSize = span * t;
        this.cpuTexel = this.cpuSize / res;
        this.cpuVersion++;

        // Actual relief, for anything that needs to bound the world vertically —
        // the shadow cascades size their light volume from it. Measured rather
        // than assumed, because the bake's amplitude is a tunable and a bound
        // that is quietly wrong clips geometry out of the depth map.
        let lo = Infinity;
        let hi = -Infinity;
        // Relief above the slope plane, which is what stays bounded on an
        // endless downhill; absolute height is only bounded per window.
        let rlo = Infinity;
        let rhi = -Infinity;
        for (let y = 0; y < res; y++) {
            const z = oz + (y + 0.5) * this.cpuTexel;
            for (let x = 0; x < res; x++) {
                const v = dst[y * res + x];
                if (v < lo) lo = v;
                if (v > hi) hi = v;
                const r = v + SLOPE_GRADE * z;
                if (r < rlo) rlo = r;
                if (r > rhi) rhi = r;
            }
        }
        this.minHeight = lo;
        this.maxHeight = hi;
        this.minRelief = rlo;
        this.maxRelief = rhi;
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
        for (const t of this.basin?.textures || []) t.dispose();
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
