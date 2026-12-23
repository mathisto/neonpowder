/**
 * Procedural sky, image-based lighting, and the sun's own colour.
 *
 * No HDRI. The whole look rests on a sun 5-15 degrees up, and with an analytic
 * model the elevation slider drags the horizon warmth, the zenith gradient and
 * the ambient tint along with it, consistently. A captured HDRI would freeze
 * those relationships at whatever elevation it was shot at.
 *
 * The scattering integral is far too heavy for per-pixel work, so it bakes into
 * an equirectangular LUT once, and again only when the sun actually moves.
 * Everything downstream — skybox, ambient SH, specular reflections, aerial
 * inscatter — reads that one texture.
 */

import { Vector2, Vector3, Vector4, Color3 } from "@babylonjs/core/Maths/math";
import { ProceduralTexture } from "@babylonjs/core/Materials/Textures/Procedurals/proceduralTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { S } from "../core/settings.js";
import { weather } from "../core/weather.js";
import { SLOPE_GRADE } from "../core/world.js";
import { whenReady } from "../core/gpuUtil.js";

const LUT_W = 512;
const LUT_H = 256;
const SH_W = 64; // low-res copy, read back on the CPU for the SH projection
const SH_H = 32;

/**
 * Converts the `sunIntensity` slider into the shared radiometric scale used by
 * both the sky integral and the direct sun. Its absolute value is arbitrary —
 * exposure handles overall brightness — but it must be *one* number, applied to
 * both, or the sun/sky ratio stops meaning anything.
 */
const SUN_SCALE_BASE = 5.5;

const _dir = new Vector3();

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

export class Sky {
    /** @param {import("@babylonjs/core/scene").Scene} scene */
    constructor(scene) {
        this.scene = scene;
        this.engine = scene.getEngine();

        /** Unit vector pointing *toward* the sun. */
        this.sunDir = new Vector3(0, 0.2, 1);
        /** Normalised hue of direct sunlight, for tinting effects. */
        this.sunColor = new Color3(1, 0.85, 0.66);
        /**
         * Direct solar irradiance reaching the ground, in the *same units the
         * sky LUT stores radiance in*. Everything downstream reads this rather
         * than an intensity-times-colour pair, because the sun and the sky have
         * to be on one scale or the balance between them is arbitrary — and
         * that balance is the entire cool-shadow / warm-light look.
         */
        this.sunRadiance = new Color3(1, 1, 1);
        /** Shared radiometric scale for the sun and the baked sky. */
        this.sunScale = 1;
        /** Radiance leaving the snow field, solved iteratively. */
        this.groundBounce = new Color3(0, 0, 0);
        /** 36 floats: 9 SH coefficients as vec4, for the shader UBO. */
        this.sh = new Float32Array(36);
        /**
         * The SH of the baked sky alone. `sh` is this plus, at night, the
         * aurora's light, recomposed every frame in `render`.
         */
        this.shSky = new Float32Array(36);
        this._clearRadiance = new Color3();
        this._cloudRadiance = new Color3();
        this._climateKey = -1;
        this._skyVersion = 0;

        this._dirty = true;

        // ------------------------------------------------------------- LUTs
        this.clearLut = new ProceduralTexture(
            "skyLUT",
            { width: LUT_W, height: LUT_H },
            "skyBake",
            scene,
            {
                generateMipMaps: true,
                type: Constants.TEXTURETYPE_HALF_FLOAT,
                format: Constants.TEXTUREFORMAT_RGBA,
                samplingMode: Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
                shaderLanguage: ShaderLanguage.WGSL,
                skipSceneRegistration: true,
            }
        );
        this.clearLut.wrapU = Constants.TEXTURE_WRAP_ADDRESSMODE;
        this.clearLut.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.clearLut.refreshRate = 0; // manual

        this.lut = new ProceduralTexture("weatherSky", { width: LUT_W, height: LUT_H }, "skyWeather", scene, {
            generateMipMaps: true, type: Constants.TEXTURETYPE_HALF_FLOAT,
            format: Constants.TEXTUREFORMAT_RGBA, samplingMode: Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
            shaderLanguage: ShaderLanguage.WGSL, skipSceneRegistration: true,
        });
        this.lut.wrapU = Constants.TEXTURE_WRAP_ADDRESSMODE;
        this.lut.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.lut.refreshRate = 0;
        this.lut.setTexture("clearSky", this.clearLut);
        this.lut.setFloat("storm", 0);
        this.lut.setColor3("cloudRadiance", this._cloudRadiance);

        this.shLut = new ProceduralTexture(
            "skySH",
            { width: SH_W, height: SH_H },
            "skyBake",
            scene,
            {
                generateMipMaps: false,
                type: Constants.TEXTURETYPE_FLOAT,
                format: Constants.TEXTUREFORMAT_RGBA,
                samplingMode: Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
                shaderLanguage: ShaderLanguage.WGSL,
                skipSceneRegistration: true,
            }
        );
        this.shLut.refreshRate = 0;

        // ----------------------------------------------------------- skybox
        this.mesh = CreateBox("sky", { size: 2 }, scene);
        this.mesh.infiniteDistance = false; // positioned manually in the shader
        this.mesh.alwaysSelectAsActiveMesh = true;
        this.mesh.isPickable = false;
        this.mesh.renderingGroupId = 0;

        const mat = new ShaderMaterial(
            "skyMat",
            scene,
            { vertex: "sky", fragment: "sky" },
            {
                attributes: ["position"],
                uniforms: [
                    "viewProjection",
                    "cameraPosition",
                    "skyScale",
                    "sunDir",
                    "sunColor",
                    "sunIntensity",
                    "time",
                    "windDir",
                    "cloudAmount",
                    "stormAmount",
                    "sunRadiance",
                    "shR",
                    "ambientIntensity",
                    "ridgeAmp",
                    "fogDensity",
                    "fogHeightFalloff",
                    "fogStart",
                    "aerialStrength",
                    "farOrigin",
                    "farHaze",
                    "night",
                    "aurora",
                    "auroraSwell",
                    "ditherOffset",
                ],
                samplers: ["skyLUT"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.disableDepthWrite = true;
        mat.setTexture("skyLUT", this.lut);
        this.mesh.material = mat;
        this.material = mat;

        this._shReadback = null;

        /**
         * The night controller, if there is one (set by main.js). Its eased
         * `amount` fades the stars and the aurora in and out with the switch.
         * @type {{amount:number}|null}
         */
        this.night = null;
        /** Aurora clock: seconds times the speed setting, so a speed change never jumps. */
        this._auroraTime = 0;
        /** The aurora hour, 0..1: brighter, faster, and its light on the snow (features/soundtrack). */
        this.swell = 0;
        this._lastTime = 0;
        this._frame = 0;
    }

    /**
     * Recompute the sun vector and colour from the settings, and mark the LUT
     * for a rebake if anything actually moved.
     */
    syncFromSettings() {
        const az = (S.sunAzimuth * Math.PI) / 180;
        const el = (S.sunElevation * Math.PI) / 180;
        const ce = Math.cos(el);
        _dir.set(Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce);

        if (
            Math.abs(_dir.x - this.sunDir.x) > 1e-6 ||
            Math.abs(_dir.y - this.sunDir.y) > 1e-6 ||
            Math.abs(_dir.z - this.sunDir.z) > 1e-6
        ) {
            this.sunDir.copyFrom(_dir);
            this._dirty = true;
        }

        this.sunScale = S.sunIntensity * SUN_SCALE_BASE;

        // Direct sunlight reddens as it grazes: the lower the sun, the longer
        // the path through the atmosphere and the more of the blue end is
        // scattered out of the beam. At 13 degrees the beam has already lost
        // most of its blue, which is what makes the warm-light / cool-shadow
        // split physical rather than an art choice.
        const zenithDeg = (Math.acos(clamp(this.sunDir.y, -1, 1)) * 180) / Math.PI;

        // Kasten-Young air mass — stays finite at the horizon, unlike 1/cos.
        const denom =
            Math.cos((zenithDeg * Math.PI) / 180) +
            0.50572 * Math.pow(Math.max(1e-3, 96.07995 - zenithDeg), -1.6364);
        const airMass = Math.min(denom > 0 ? 1 / denom : 40, 40);

        // Vertical optical depth: scattering coefficient x scale height.
        const warm = S.sunTempWarm;
        const tauR = [0.0464, 0.108, 0.265];
        const tauM = 0.0252;
        const r = Math.exp(-(tauR[0] * warm + tauM) * airMass);
        const g = Math.exp(-(tauR[1] * warm + tauM) * airMass);
        const b = Math.exp(-(tauR[2] * warm + tauM) * airMass);
        // Night: white moonlight, seen as blue. A tint, since no air does this.
        const moon = this.night?.enabled ? MOON : WHITE;

        this.sunRadiance.set(r * moon[0] * this.sunScale, g * moon[1] * this.sunScale, b * moon[2] * this.sunScale);
        this._clearRadiance.copyFrom(this.sunRadiance);
        this.sunRadiance.scaleToRef(weather.sunScale, this.sunRadiance);

        const m = Math.max(r, Math.max(g, b)) || 1;
        this.sunColor.set(r / m, g / m, b / m);
    }

    /**
     * Rebake the LUTs if the sun moved. Safe to call every frame — it only does
     * work when something actually changed, and it silently skips until the
     * bake shader has finished compiling.
     */
    update() {
        this.syncFromSettings();
        this._resolveWeather();
        if (!this._dirty) return false;
        if (!this.clearLut.isReady() || !this.shLut.isReady()) return false;
        this._dirty = false;
        // Live re-solve when the sun slider moves. The SH readback is async, so
        // this settles over the next few frames rather than instantly — which
        // is invisible while dragging a slider and avoids a stall.
        this.solve();
        return true;
    }

    /**
     * Compile the bake shaders, then solve the sky and the snow bounce
     * together. Used during load and after any sun change.
     *
     * The two are mutually dependent: the sky lights the snow, the snow bounces
     * ~85% of that straight back up, and that bounce is itself a major source
     * of sky-hemisphere light. Solved by iteration — bake, project to SH, work
     * out what the ground is now radiating, bake again. It converges in three
     * passes because each round trip is multiplied by the albedo.
     */
    async solve() {
        this.syncFromSettings();
        await whenReady(this.lut, "skyLUT");
        await whenReady(this.clearLut, "clear sky LUT");
        await whenReady(this.shLut, "skySH");
        this._dirty = false;

        this.groundBounce.set(0, 0, 0);
        for (let i = 0; i < 3; i++) {
            this.bake();
            await this.projectSH();
            this._updateGroundBounce();
        }
        // Final bake so the LUT reflects the converged bounce, then one last
        // projection so the SH the shader uses matches the LUT it samples.
        this.bake();
        await this.projectSH();
        this._resolveWeather();
    }

    /** Radiance leaving the snow, from everything currently landing on it. */
    _updateGroundBounce() {
        // What lands on the hill: the sun as the snow shader itself takes it
        // (wrapped, on the slope and not on level ground, or the light sent up
        // is not the light of the snow on screen), plus the whole sky
        // hemisphere, which the SH already integrates.
        const up = this._irradianceUp();
        const ndl = (this.sunDir.y + SLOPE_GRADE * this.sunDir.z) / Math.hypot(1, SLOPE_GRADE);
        const c = Math.max(0, (ndl + SNOW_WRAP) / (1 + SNOW_WRAP) ** 2);
        const er = this._clearRadiance.r * c + up[0];
        const eg = this._clearRadiance.g * c + up[1];
        const eb = this._clearRadiance.b * c + up[2];

        // Lambertian re-emission: L = albedo * E / PI.
        const k = 1 / Math.PI;
        this.groundBounce.set(
            SNOW_ALBEDO[0] * er * k,
            SNOW_ALBEDO[1] * eg * k,
            SNOW_ALBEDO[2] * eb * k
        );
    }

    /** SH irradiance for an up-facing normal. */
    _irradianceUp() {
        const sh = this.shSky;
        const out = _irrTmp;
        for (let k = 0; k < 3; k++) {
            // Only the bands that survive n = (0,1,0).
            out[k] =
                sh[0 * 4 + k] * 0.886227 +
                sh[1 * 4 + k] * 2 * 0.511664 +
                sh[6 * 4 + k] * -0.247708 +
                sh[8 * 4 + k] * -0.429043;
        }
        return out;
    }

    bake() {
        for (const t of [this.clearLut, this.shLut]) {
            t.setVector3("sunDir", this.sunDir);
            t.setFloat("sunIntensity", this.sunScale);
            // Color3, so setColor3 — setVector3 would read .x/.y/.z off it,
            // find undefined, and write NaN straight into the uniform buffer.
            t.setColor3("groundBounce", this.groundBounce);
            t.setFloat("night", this.night && this.night.enabled ? 1 : 0);
            t.setFloat("blue", S.ambientBlue);
            t.render();
        }
    }

    /**
     * Project the baked sky into 9 SH coefficients on the CPU.
     *
     * Done here rather than on the GPU because it is a one-off reduction over
     * 2048 texels — dispatching that would cost more to set up than to run —
     * and because the coefficients need to reach a uniform buffer anyway.
     */
    async projectSH() {
        const data = await this.shLut.readPixels(0, 0);
        if (!data) return;
        const px = /** @type {Float32Array} */ (data);

        const sh = this.shSky;
        const Y = _shBasis;
        sh.fill(0);

        // Each texel subtends dω = sinθ · (2π/W) · (π/H).
        const dOmega = ((2 * Math.PI) / SH_W) * (Math.PI / SH_H);

        for (let y = 0; y < SH_H; y++) {
            const theta = ((y + 0.5) / SH_H) * Math.PI;
            const st = Math.sin(theta);
            const ct = Math.cos(theta);
            const w = st * dOmega;

            for (let x = 0; x < SH_W; x++) {
                const phi = ((x + 0.5) / SH_W - 0.5) * 2 * Math.PI;
                const dx = st * Math.sin(phi);
                const dy = ct;
                const dz = st * Math.cos(phi);

                // Real SH basis, bands 0..2.
                Y[0] = 0.282095;
                Y[1] = 0.488603 * dy;
                Y[2] = 0.488603 * dz;
                Y[3] = 0.488603 * dx;
                Y[4] = 1.092548 * dx * dy;
                Y[5] = 1.092548 * dy * dz;
                Y[6] = 0.315392 * (3 * dz * dz - 1);
                Y[7] = 1.092548 * dx * dz;
                Y[8] = 0.546274 * (dx * dx - dy * dy);

                const i = (y * SH_W + x) * 4;
                const r = px[i] * w;
                const g = px[i + 1] * w;
                const b = px[i + 2] * w;

                for (let c = 0; c < 9; c++) {
                    sh[c * 4] += r * Y[c];
                    sh[c * 4 + 1] += g * Y[c];
                    sh[c * 4 + 2] += b * Y[c];
                }
            }
        }
        this.sh.set(sh);
        this._skyVersion++;
    }

    /** Resolve weather without an atmosphere integration or CPU readback. */
    _resolveWeather() {
        const key = Math.round(weather.storm * 1024) + this._skyVersion * 2048;
        if (key === this._climateKey || !this.lut.isReady()) return;
        this._climateKey = key;
        // The clear sky's mean radiance, desaturated by cloud multiple scatter.
        const sh = this.shSky;
        const l = Math.max(0.001, (sh[0] * 0.2126 + sh[1] * 0.7152 + sh[2] * 0.0722) / 3.5449);
        this._cloudRadiance.set(l * 0.88, l * 0.90, l * 0.94);
        this.lut.setFloat("storm", weather.storm);
        this.lut.setColor3("cloudRadiance", this._cloudRadiance);
        this.lut.render();
    }

    /** @param {import("../core/camera.js").CameraRig} rig */
    render(rig, time) {
        const a = (S.windDirection * Math.PI) / 180;
        _wind.set(Math.sin(a), Math.cos(a));

        const m = this.material;
        m.setVector3("cameraPosition", rig.camera.position);
        m.setFloat("skyScale", rig.camera.maxZ * 0.5);
        m.setVector3("sunDir", this.sunDir);
        m.setColor3("sunColor", this.sunColor);
        m.setFloat("sunIntensity", this.sunScale * weather.sunScale);
        m.setFloat("time", time);
        m.setVector2("windDir", _wind);
        m.setFloat("cloudAmount", 0.55);
        m.setFloat("stormAmount", weather.storm);

        // The far range. Lit by the same radiance and the same SH the snow is —
        // see `shadeRidge` in the fragment shader.
        m.setColor3("sunRadiance", this.sunRadiance);
        this._composeSH();
        m.setArray4("shR", this.sh);
        m.setFloat("ambientIntensity", S.ambientIntensity);
        m.setFloat("ridgeAmp", S.showMountains ? S.mountainHeight : 0);

        // The far field follows the camera, drifting at a fraction of its
        // speed: see `farBase` in ridge.wgsl.
        const cp = rig.camera.position;
        _farOrigin.set(cp.x * FAR_PARALLAX, cp.z * FAR_PARALLAX);
        m.setVector2("farOrigin", _farOrigin);
        m.setFloat("farHaze", S.farHaze * (1 + weather.storm * 2));

        // Night sky. The aurora's clock runs on its own so the speed slider
        // scales the motion from here on rather than rescaling all of time.
        const dt = Math.min(0.1, Math.max(0, time - this._lastTime));
        this._lastTime = time;
        this._auroraTime += dt * (S.auroraSpeed + 1.6 * this.swell);
        const nightAmt = this.night ? this.night.amount : 0;
        m.setFloat("night", nightAmt);
        _aurora.set(S.auroraStrength + SWELL_SKY * this.swell, S.auroraNeon + (1 - S.auroraNeon) * this.swell, S.starBrightness, this._auroraTime);
        m.setVector4("aurora", _aurora);
        m.setFloat("auroraSwell", this.swell);
        // Golden-ratio steps: each frame's dither fills the gaps of the last,
        // so TAA converges it. A fixed pattern when TAA is off.
        this._frame = (this._frame + 1) % 4096;
        m.setFloat("ditherOffset", S.taa ? (this._frame * 0.618034) % 1 : 0);
    }

    /**
     * The aurora lights the snow: a faint green-cyan fill from the sky ahead,
     * added to the ambient SH every material already reads, so nothing else
     * has to know about it. Projected as uniform radiance over the upper
     * hemisphere, leaning down the fall line (+z) where the display hangs, and
     * breathing slowly with it.
     */
    _composeSH() {
        const sh = this.sh;
        sh.set(this.shSky);
        const storm = weather.storm;
        if (storm > 0) {
            // Isotropic overcast endpoint has only c00; higher directional bands
            // fade out, so clouds soften the lighting without another SH solve.
            for (let i = 0; i < 36; i++) sh[i] *= 1 - storm;
            sh[0] += this._cloudRadiance.r * 3.5449 * storm;
            sh[1] += this._cloudRadiance.g * 3.5449 * storm;
            sh[2] += this._cloudRadiance.b * 3.5449 * storm;
        }
        const n = this.night ? this.night.amount : 0;
        if (n * this.swell > 0) this._swellSH(sh, n * this.swell * (1 - storm));
        if (n > 0) {
            // Moonlit snow throws its light up. The bake grades the whole night
            // sky to blue, ground included, which leaves a red jacket nothing to
            // give back; this puts the snow's own color under everything that
            // stands on it. Lower hemisphere only, so the snow itself stays dark.
            for (let b = 0; b < 3; b++) {
                sh[b] += MOON_BOUNCE[b] * n * 1.7725;
                sh[4 + b] -= MOON_BOUNCE[b] * n * 1.535;
            }
        }
        const k = n * (1 - storm) * S.auroraStrength * AURORA_FILL * (0.8 + 0.2 * Math.sin(this._auroraTime * 0.37));
        if (k <= 0) return;
        const neon = S.auroraNeon;
        // The body's green, shading toward cyan with the neon setting.
        const r = 0.10 * k, g = (1.0 - 0.1 * neon) * k, b = (0.36 + 0.5 * neon) * k;
        // c00 = L * 2pi * Y00; c1y = L * pi * 0.4886; a little +z for the lean.
        for (const [i, w] of [[0, 1.7725], [1, 1.535], [2, 0.6]]) {
            sh[i * 4] += r * w;
            sh[i * 4 + 1] += g * w;
            sh[i * 4 + 2] += b * w;
        }
    }

    /**
     * The aurora hour's light on the snow: green down the fall line, with cyan
     * and magenta to either side that swing slowly across it, so the two faces
     * of every ripple and track take different colors. Each takes its turn to lead.
     */
    _swellSH(sh, k) {
        const a = this._auroraTime * 0.21;
        for (let i = 0; i < 3; i++) {
            const c = SWELL_LIGHT[i], dir = a + (i * 2 * Math.PI) / 3;
            const x = Math.sin(dir), z = Math.cos(dir);
            const w = k * SWELL_FILL * (0.6 + 0.4 * Math.sin(this._auroraTime * 0.16 - i * 2.1));
            for (let b = 0; b < 3; b++) {
                const v = w * c[b];
                sh[b] += v * 0.8862;
                sh[4 + b] += v * 0.7;
                sh[8 + b] += v * 1.25 * z;
                sh[12 + b] += v * 1.25 * x;
            }
        }
    }

    dispose() {
        this.lut.dispose();
        this.clearLut.dispose();
        this.shLut.dispose();
        this.mesh.dispose();
        this.material.dispose();
    }
}

const _shBasis = new Float32Array(9);
const _irrTmp = new Float32Array(3);
const _wind = new Vector2(0, 1);
const _farOrigin = new Vector2(0, 0);
const _aurora = new Vector4(0, 0, 0, 0);
/** The moon's beam as a rider's eye has it; the disc itself stays white. */
const MOON = [0.60, 0.80, 1.16];
const WHITE = [1, 1, 1];
/** What moonlit snow sends up at night, on top of the baked sky's lower half. */
const MOON_BOUNCE = [0.32, 0.31, 0.36];
/** Mean radiance of the aurora's fill on the snow, at strength 1. */
const AURORA_FILL = 0.004;
/** The aurora hour: strength added to the sky's, and the three lights it lays on the snow. */
const SWELL_SKY = 5;
const SWELL_FILL = 1.6;
const SWELL_LIGHT = [[0.02, 1.0, 0.32], [0.0, 0.5, 0.85], [0.95, 0.02, 0.65]];
/** Must match FAR_PARALLAX in ridge.wgsl. */
const FAR_PARALLAX = 0.2;

/** The snow's wrap: `wrapAmount` in snow.fragment.wgsl. */
const SNOW_WRAP = 0.62;
/** Fresh snow reflects most of what hits it, slightly more at the blue end. */
const SNOW_ALBEDO = [0.880, 0.895, 0.925];
