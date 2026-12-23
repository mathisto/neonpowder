/**
 * Ambient snowfall: world-space flakes in three wrapped boxes around the camera.
 *
 * Nothing per flake runs on the CPU. The mesh is a static grid of quads, and
 * the vertex shader derives each flake's position, drift and flutter from its
 * index and the time (see `snowfall.vertex.wgsl`). Per frame the CPU writes a
 * dozen uniforms: the camera basis, its smoothed velocity, the time, and for
 * each box the camera position modulo the box size, taken in f64 so the wrap
 * stays exact however far down the slope the run goes.
 *
 * Why world space: snow that is spawned around the camera and moves with it
 * turns into the warp-speed starfield once the rider is doing 25 m/s, because
 * every flake then streams straight out of the vanishing point. Real snow
 * barely moves in the world; the rider moves through it. Research and the
 * adopt/reject table: docs/research/11-aurora-sky-snowfall.md, part 2.
 *
 * Settings: `S.snowfall` (day amount), `S.snowfallNight` (multiplier at night),
 * `S.flakeSize`, `S.snowWind`. The global `S.windStrength` and
 * `S.windDirection` steer the drift too, so the flakes agree with the sastrugi.
 */

import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math";

import { S } from "../core/settings.js";
import { weather } from "../core/weather.js";
import { whenReady } from "../core/gpuUtil.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";

import snowfallVert from "../shaders/snowfall.vertex.wgsl?raw";
import snowfallFrag from "../shaders/snowfall.fragment.wgsl?raw";

/**
 * The three boxes: edge length in metres and flake capacity. The near box is
 * sparse in count but dense per cubic metre; the far box fills the distance
 * with flakes that land at the 1.5 px floor. Capacity is the count at
 * `amount = 1`; the settings scale a stable fraction of it.
 */
const LAYERS = [
    { size: 8, count: 1800 },
    { size: 18, count: 3400 },
    { size: 40, count: 4800 },
];
const CAPACITY = LAYERS.reduce((a, l) => a + l.count, 0);

/** Exposure the dash length is measured over, seconds. */
const EXPOSURE = 1 / 60;
/** Wrap for the shader clock: one reshuffle an hour keeps f32 exact. */
const TIME_WRAP = 3600;
/** Above this the camera teleported (a respawn); do not smear the flakes. */
const MAX_CAM_SPEED = 80;

const _right = new Vector3();
const _up = new Vector3();
const _fwd = new Vector3();
const _params = new Vector4();

let registered = false;
function register() {
    if (registered) return;
    registered = true;
    const vert = snowfallVert
        .replace("SNOWFALL_N0", LAYERS[0].count.toFixed(1))
        .replace("SNOWFALL_N1", LAYERS[1].count.toFixed(1));
    ShaderStore.ShadersStoreWGSL["snowfallVertexShader"] = vert;
    ShaderStore.ShadersStoreWGSL["snowfallPixelShader"] = snowfallFrag;
}

export class Snowfall {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     */
    constructor(scene, sky, shadows) {
        register();
        this.scene = scene;
        this.sky = sky;
        this.shadows = shadows;
        /** Set by `attachNight`: heavier snow and lamp light at night. */
        this.night = null;

        this.mesh = buildMesh(scene);
        this.material = this._makeMaterial();
        this.mesh.material = this.material;
        // After the opaque pass, with the spray: blended, depth-tested, no depth write.
        this.mesh.renderingGroupId = 2;

        this._t = 0;
        this._lastCam = new Vector3();
        this._hasCam = false;
        /** Smoothed camera velocity, m/s. */
        this.camVel = new Vector3();
        this._speed = 0;
        this._layerCam = new Float32Array(12);
        this._wind = new Vector3();
        this._drift = new Vector3();
        /** Fraction of capacity drawn this frame, for the overlay and tests. */
        this.fraction = 0;
    }

    /**
     * Read the night's amount and its light pool. The pool is filled by the
     * night each frame for every consumer material, this one included.
     * @param {import("../world/night.js").Night} night
     */
    attachNight(night) {
        this.night = night;
        night.addConsumers(this.material);
    }

    _makeMaterial() {
        const mat = new ShaderMaterial(
            "snowfall", this.scene, { vertex: "snowfall", fragment: "snowfall" },
            {
                attributes: ["position"],
                uniforms: [
                    "viewProjection", "cameraPos", "camRight", "camUp", "camFwd", "camVel",
                    "snowTime", "layerCam", "windVec", "snowDrift", "snowParams",
                    "sunDir", "sunRadiance", "shR",
                    "cascadeMatrices", "cascadeSplits", "cascadeParams",
                    "shadowTexel", "shadowSoftness", "shadowBias",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                    "ambientIntensity",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                samplers: ["skyLUT", "cascade0", "cascade1", "cascade2"],
                shaderLanguage: ShaderLanguage.WGSL,
                needAlphaBlending: true,
            }
        );
        mat.backFaceCulling = false;
        mat.disableDepthWrite = true;
        mat.alphaMode = Constants.ALPHA_COMBINE;
        mat.needAlphaBlending = () => true;
        mat.setTexture("skyLUT", this.sky.lut);
        for (let i = 0; i < CASCADE_COUNT; i++) {
            mat.setTexture("cascade" + i, this.shadows.maps[i]);
        }
        return mat;
    }

    /**
     * @param {number} dt seconds; zero while time is frozen
     * @param {Vector3} cameraPos
     * @param {(m: ShaderMaterial) => void} pushShared binds the lighting,
     *   shadow and fog uniforms the spray already computes
     */
    update(dt, cameraPos, pushShared) {
        // Camera velocity from its own motion, so the dash matches what the
        // eye sees whatever moved the camera (rider, rig spring, zoom).
        if (dt > 0) {
            if (this._hasCam) {
                const vx = (cameraPos.x - this._lastCam.x) / dt;
                const vy = (cameraPos.y - this._lastCam.y) / dt;
                const vz = (cameraPos.z - this._lastCam.z) / dt;
                if (Math.hypot(vx, vy, vz) < MAX_CAM_SPEED) {
                    const k = Math.min(1, dt * 12);
                    this.camVel.x += (vx - this.camVel.x) * k;
                    this.camVel.y += (vy - this.camVel.y) * k;
                    this.camVel.z += (vz - this.camVel.z) * k;
                } else {
                    this.camVel.set(0, 0, 0);
                }
            }
            this._t = (this._t + dt) % TIME_WRAP;
        }
        this._lastCam.copyFrom(cameraPos);
        this._hasCam = true;

        const speed = Math.hypot(this.camVel.x, this.camVel.z);
        this._speed += (speed - this._speed) * Math.min(1, dt * 2);

        const nightAmt = this.night ? this.night.amount : 0;
        const amount = weather.snowfall * (1 + (S.snowfallNight - 1) * nightAmt);
        // Thinner at speed, slightly: the flakes already read denser when the
        // rider is plowing through them, and fewer keeps the screen calm.
        const thin = 1 - 0.3 * smooth01((this._speed - 10) / 25);
        this.fraction = Math.min(1, Math.max(0, amount * thin));
        this.mesh.isVisible = this.fraction > 0.001;
        if (!this.mesh.isVisible) return;

        const m = this.material;
        const cam = this.scene.activeCamera;
        const v = cam.getViewMatrix();
        _right.set(v.m[0], v.m[4], v.m[8]);
        _up.set(v.m[1], v.m[5], v.m[9]);
        _fwd.set(v.m[2], v.m[6], v.m[10]);

        // Camera modulo each box, in f64. The shader adds the camera back.
        for (let i = 0; i < LAYERS.length; i++) {
            const L = LAYERS[i].size;
            const o = i * 4;
            this._layerCam[o] = mod(cameraPos.x, L);
            this._layerCam[o + 1] = mod(cameraPos.y, L);
            this._layerCam[o + 2] = mod(cameraPos.z, L);
            this._layerCam[o + 3] = L;
        }

        const wa = (S.windDirection * Math.PI) / 180;
        const w = 1.3 * S.windStrength * S.snowWind * weather.windScale;
        this._wind.set(Math.sin(wa) * w, Math.min(0.9, w * 0.7), Math.cos(wa) * w);
        // Integrate only the new step. Rescaling the entire elapsed time
        // when crossing a treeline used to teleport every flake.
        this._drift.x += dt * this._wind.x;
        this._drift.z += dt * this._wind.z;
        m.setVector3("snowDrift", this._drift);

        const engine = this.scene.getEngine();
        const pxPerRad = engine.getRenderHeight() / (2 * Math.tan(cam.fov * 0.5));
        _params.set(this.fraction, S.flakeSize, pxPerRad, EXPOSURE);

        m.setVector3("cameraPos", cameraPos);
        m.setVector3("camRight", _right);
        m.setVector3("camUp", _up);
        m.setVector3("camFwd", _fwd);
        m.setVector3("camVel", this.camVel);
        m.setFloat("snowTime", this._t);
        m.setArray4("layerCam", this._layerCam);
        m.setVector3("windVec", this._wind);
        m.setVector4("snowParams", _params);
        pushShared(m);
    }

    async warmUp() {
        await whenReady(this.material, "snowfall material", [this.mesh, false]);
    }

    dispose() {
        this.mesh.dispose();
        this.material.dispose();
    }
}

function mod(a, n) {
    return ((a % n) + n) % n;
}

function smooth01(x) {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
}

/** Static quads: `position` = (flake index, cornerX, cornerY). */
function buildMesh(scene) {
    const pos = new Float32Array(CAPACITY * 4 * 3);
    const idx = new Uint32Array(CAPACITY * 6);
    const CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1];
    for (let i = 0; i < CAPACITY; i++) {
        for (let c = 0; c < 4; c++) {
            const o = (i * 4 + c) * 3;
            pos[o] = i;
            pos[o + 1] = CORNERS[c * 2];
            pos[o + 2] = CORNERS[c * 2 + 1];
        }
        const b = i * 4;
        const q = i * 6;
        idx[q] = b; idx[q + 1] = b + 1; idx[q + 2] = b + 2;
        idx[q + 3] = b; idx[q + 4] = b + 2; idx[q + 5] = b + 3;
    }
    const mesh = new Mesh("snowfall", scene);
    const vd = new VertexData();
    vd.positions = pos;
    vd.indices = idx;
    vd.applyToMesh(mesh, false);
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    mesh.metadata = { triangles: CAPACITY * 2, vertices: CAPACITY * 4 };
    return mesh;
}

export { CAPACITY as SNOWFALL_CAPACITY };
