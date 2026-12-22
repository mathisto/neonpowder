/**
 * The avalanche's body: a wall of tumbling snow and the powder cloud over it.
 *
 * On screen it is one ray-marched rectangle (shaders/cloud.fragment.wgsl), cut
 * to the part of the view the front can be in, and not drawn at all when that is
 * nowhere: riding away from it costs nothing. A solid core a few meters inside
 * it (shaders/core.vertex.wgsl) goes into the shadow cascades and the depth
 * prepass, so its shadow runs down the hill ahead of it, and the temporal
 * resolve and the other screen passes know how far away it is.
 *
 * Light: the shared sun, sky, fog and floodlight pool, like all airborne snow.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { RawTexture3D } from "@babylonjs/core/Materials/Textures/rawTexture3D";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";

import { whenReady } from "../../core/gpuUtil.js";
import { SPELL_LIGHT_UNIFORMS } from "../../spells/spellLights.js";
import { BODY, TAIL } from "./front.js";

import shapeLib from "./shaders/shape.wgsl?raw";
import cloudVert from "./shaders/cloud.vertex.wgsl?raw";
import cloudFrag from "./shaders/cloud.fragment.wgsl?raw";
import coreVert from "./shaders/core.vertex.wgsl?raw";
import coreFrag from "./shaders/core.fragment.wgsl?raw";

const NOISE_N = 64;
/** The core's grid: along the front and along the profile. */
const CORE_U = 132, CORE_V = 24;
const SHAPE_UNIFORMS = ["avFront", "avArms", "avRoll", "avWorld"];

const _r = new Vector3(), _u = new Vector3(), _f = new Vector3();

let registered = false;
function register() {
    if (registered) return;
    registered = true;
    ShaderStore.IncludesShadersStoreWGSL.avalancheShape = shapeLib;
    Object.assign(ShaderStore.ShadersStoreWGSL, {
        avalancheCloudVertexShader: cloudVert, avalancheCloudPixelShader: cloudFrag,
        avalancheCoreVertexShader: coreVert, avalancheCorePixelShader: coreFrag,
    });
}

export class Cloud {
    /** @param {any} game */
    constructor(game) {
        register();
        this.game = game;
        const scene = (this.scene = game.scene);
        this.noise = noiseTexture(scene);
        this.front = new Vector4(0, 0, 0, 1);
        this.arms = new Vector4(0, 0, BODY, TAIL);
        this.roll = new Vector4(0, 1, 0, 1);
        this.world = new Vector3();
        this.lamps = new Vector3();
        this.rect = new Vector4(-1, -1, 1, 1);
        this._frame = 0;
        /** Share of the screen it covers this frame, 0..1, for tests. */
        this.coverage = 0;

        this.material = this._cloudMaterial();
        this.mesh = quad(scene);
        this.mesh.material = this.material;
        this.mesh.renderingGroupId = 2;
        // Behind the spray and the snowfall, which are all closer.
        this.mesh.alphaIndex = 0;
        this.mesh.isVisible = false;

        this._shapeMats = [this.material];
        this.core = coreMesh(scene);
        // On screen the core only fills the depth buffer, so lamp glows and spray
        // far behind it do not shine through the cloud drawn over it.
        const hidden = this._coreMaterial(-1);
        hidden.disableColorWrite = true;
        this.core.material = hidden;
        this.core.renderingGroupId = 1;
        this.core.isVisible = false;
        game.shadows.registerCaster(this.core, (c) => this._coreMaterial(c), 3);
        game.depthPass.registerCaster(this.core, this._coreMaterial(-1));
    }

    _cloudMaterial() {
        const g = this.game;
        const m = new ShaderMaterial(
            "avalancheCloud", this.scene, { vertex: "avalancheCloud", fragment: "avalancheCloud" },
            {
                attributes: ["position"],
                uniforms: [
                    ...SHAPE_UNIFORMS, "avRect", "avCamRight", "avCamUp", "avCamFwd", "avFrame", "avNight", "avLamps",
                    "cameraPos", "sunDir", "sunRadiance", "shR",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength", "ambientIntensity",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                samplers: ["skyLUT", "depthTex", "heightTex", "noiseTex"],
                shaderLanguage: ShaderLanguage.WGSL,
                needAlphaBlending: true,
            }
        );
        m.backFaceCulling = false;
        m.disableDepthWrite = true;
        // It reads the depth prepass itself.
        m.depthFunction = Constants.ALWAYS;
        m.alphaMode = Constants.ALPHA_COMBINE;
        m.needAlphaBlending = () => true;
        m.setTexture("skyLUT", g.sky.lut);
        m.setTexture("depthTex", g.depthPass.rtt);
        m.setTexture("heightTex", g.terrain.heightfield.heightTex);
        m.setTexture("noiseTex", this.noise);
        return m;
    }

    /** @param {number} c shadow cascade, or -1 for the depth prepass */
    _coreMaterial(c) {
        const shadow = c >= 0;
        const m = new ShaderMaterial(
            "avalancheCore" + c, this.scene,
            { vertex: "avalancheCore", fragment: shadow ? "terrainDepth" : "avalancheCore" },
            {
                attributes: ["position"],
                uniforms: [...SHAPE_UNIFORMS, shadow ? "lightViewProjection" : "viewProjection"],
                samplers: ["heightTex", "noiseTex"],
                shaderLanguage: ShaderLanguage.WGSL,
                defines: shadow ? ["AV_SHADOW", "BOARD_CASCADE " + c] : [],
            }
        );
        m.backFaceCulling = false;
        m.setTexture("heightTex", this.game.terrain.heightfield.heightTex);
        m.setTexture("noiseTex", this.noise);
        this._shapeMats.push(m);
        return m;
    }

    async warmUp() {
        await whenReady(this.material, "avalanche cloud", [this.mesh, false]);
        await whenReady(this.core.material, "avalanche core", [this.core, false]);
    }

    /**
     * @param {number} dt
     * @param {import("./front.js").Front} front
     * @param {{ clear?: number, opacity?: number }} [o] `clear`: how far round the
     *   camera the snow thins out, m, so a rider inside it is still seen
     */
    update(dt, front, o = {}) {
        const on = front.active && front.t > 0.25;
        this.core.isVisible = on;
        if (!on) {
            this.mesh.isVisible = false;
            this.coverage = 0;
            return;
        }
        const g = this.game, cam = g.rig.camera;
        const hf = g.terrain.heightfield;
        const p = front.p;
        this.roll.x = (this.roll.x + dt) % 4096;
        const height = p.height * front.grow * (0.25 + 0.75 * front.power);
        this.front.set(front.x, front.z, height, p.halfW * (0.35 + 0.65 * front.grow));
        this.arms.set(front.tongue, front.ph, BODY, TAIL);
        const inside = front.gap(cam.position.x, cam.position.z) < 9;
        this.roll.z = o.clear ?? 6;
        this.roll.w = (o.opacity ?? 1) * Math.min(1, front.power * 2.5);
        // Inside it the core would hide everything, the rider too; and a cloud
        // thinning out has none.
        this.roll.y = inside || this.roll.w < 1 ? 0 : 1;
        this.world.set(hf.origin.x, hf.origin.y, hf.size);
        for (const m of this._shapeMats) {
            m.setVector4("avFront", this.front);
            m.setVector4("avArms", this.arms);
            m.setVector4("avRoll", this.roll);
            m.setVector3("avWorld", this.world);
        }

        this.mesh.isVisible = this._measure(front, height, inside, cam);
        if (!this.mesh.isVisible) return;
        const m = this.material;
        const e = this.scene.getEngine();
        const th = Math.tan(cam.fov * 0.5), asp = e.getRenderWidth() / e.getRenderHeight();
        const v = cam.getViewMatrix().m;
        _r.set(v[0], v[4], v[8]).scaleInPlace(th * asp);
        _u.set(v[1], v[5], v[9]).scaleInPlace(th);
        _f.set(v[2], v[6], v[10]);
        m.setVector3("avCamRight", _r);
        m.setVector3("avCamUp", _u);
        m.setVector3("avCamFwd", _f);
        m.setVector3("cameraPos", cam.position);
        m.setVector4("avRect", this.rect);
        this._frame = (this._frame + 1) % 64;
        m.setFloat("avFrame", this._frame);
        const n = g.night?.amount || 0, lamp = (g.night?._daySun || 0) * 0.011 * n;
        m.setFloat("avNight", n);
        this.lamps.set(lamp, lamp * 0.9, lamp * 0.74);
        m.setVector3("avLamps", this.lamps);
        g.spray._pushShared(m);
    }

    /** The rectangle of the view the front can be in; false when it is out of sight. */
    _measure(front, height, inside, cam) {
        const r = this.rect;
        this.coverage = 1;
        r.set(-1, -1, 1, 1);
        if (inside) return true;
        const e = this.scene.getEngine();
        const th = Math.tan(cam.fov * 0.5), asp = e.getRenderWidth() / e.getRenderHeight();
        const v = cam.getViewMatrix().m, c = cam.position;
        const hill = this.game.terrain;
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, ahead = 0, behind = 0;
        const W = front.p.halfW + 60;
        for (let i = 0; i <= 20; i++) {
            const x = front.x - W + (2 * W * i) / 20;
            const toe = front.toeAt(x);
            for (let k = 0; k < 2; k++) {
                const z = toe + 10 - k * 60;
                const y = hill.heightAt(x, z);
                for (let j = 0; j < 2; j++) {
                    const dx = x - c.x, dy = y - 3 + j * (height * 1.1 + 14) - c.y, dz = z - c.z;
                    const w = v[2] * dx + v[6] * dy + v[10] * dz;
                    if (w < 1) { behind++; continue; }
                    ahead++;
                    const sx = (v[0] * dx + v[4] * dy + v[8] * dz) / (w * th * asp);
                    const sy = (v[1] * dx + v[5] * dy + v[9] * dz) / (w * th);
                    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx);
                    y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
                }
            }
        }
        this.coverage = 0;
        if (!ahead) return false;
        // Part of it is behind the camera: that side runs off the screen.
        if (behind) {
            if (x0 > -1 && x0 + x1 < 0) x0 = -1;
            if (x1 < 1 && x0 + x1 > 0) x1 = 1;
            y0 = -1; y1 = 1;
        }
        const pad = 0.08;
        r.set(Math.max(-1, x0 - pad), Math.max(-1, y0 - pad), Math.min(1, x1 + pad), Math.min(1, y1 + pad));
        if (r.z <= r.x || r.w <= r.y) return false;
        this.coverage = ((r.z - r.x) * (r.w - r.y)) / 4;
        return true;
    }
}

function quad(scene) {
    const mesh = new Mesh("avalancheCloud", scene);
    const vd = new VertexData();
    vd.positions = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0];
    vd.indices = [0, 1, 2, 0, 2, 3];
    vd.applyToMesh(mesh, false);
    return still(mesh);
}

function coreMesh(scene) {
    const pos = new Float32Array((CORE_U + 1) * (CORE_V + 1) * 3);
    const idx = new Uint32Array(CORE_U * CORE_V * 6);
    let o = 0;
    for (let j = 0; j <= CORE_V; j++) {
        for (let i = 0; i <= CORE_U; i++) {
            pos[o++] = (i / CORE_U) * 2 - 1;
            pos[o++] = j / CORE_V;
            pos[o++] = 0;
        }
    }
    o = 0;
    for (let j = 0; j < CORE_V; j++) {
        for (let i = 0; i < CORE_U; i++) {
            const a = j * (CORE_U + 1) + i, b = a + CORE_U + 1;
            idx[o++] = a; idx[o++] = b; idx[o++] = a + 1;
            idx[o++] = a + 1; idx[o++] = b; idx[o++] = b + 1;
        }
    }
    const mesh = new Mesh("avalancheCore", scene);
    const vd = new VertexData();
    vd.positions = pos;
    vd.indices = idx;
    vd.applyToMesh(mesh, false);
    return still(mesh);
}

/** Placed by its shader: Babylon has nothing to cull or sort by. */
function still(mesh) {
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    return mesh;
}

/**
 * Tiling cauliflower noise: rounded bumps (a Worley cell's distance, turned
 * upside down) at 4, 8 and 16 cells a side, and soft value noise in alpha.
 */
function noiseTexture(scene) {
    const n = NOISE_N;
    const data = new Uint8Array(n * n * n * 4);
    [4, 8, 16].forEach((cells, ch) => bumps(data, n, cells, ch));
    soft(data, n, 8, 3);
    const t = new RawTexture3D(
        data, n, n, n, Constants.TEXTUREFORMAT_RGBA, scene, false, false,
        Constants.TEXTURE_BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE
    );
    t.wrapU = t.wrapV = t.wrapR = Constants.TEXTURE_WRAP_ADDRESSMODE;
    return t;
}

const h3 = (i, j, k, s) => {
    let v = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1440662683) + Math.imul(s, 1274126177)) | 0;
    v = Math.imul(v ^ (v >>> 13), 1103515245);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
};

function bumps(out, n, cells, ch) {
    // Points of the cells and their neighbors, so the inner loop only measures.
    const m = cells + 2;
    const px = new Float32Array(m * m * m * 3);
    for (let k = 0; k < m; k++) for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
        const a = (i - 1 + cells) % cells, b = (j - 1 + cells) % cells, c = (k - 1 + cells) % cells;
        const o = (k * m * m + j * m + i) * 3;
        px[o] = i - 1 + h3(a, b, c, 1 + ch * 3);
        px[o + 1] = j - 1 + h3(a, b, c, 2 + ch * 3);
        px[o + 2] = k - 1 + h3(a, b, c, 3 + ch * 3);
    }
    const s = cells / n;
    let q = ch;
    for (let z = 0; z < n; z++) {
        const fz = (z + 0.5) * s, cz = Math.floor(fz);
        for (let y = 0; y < n; y++) {
            const fy = (y + 0.5) * s, cy = Math.floor(fy);
            for (let x = 0; x < n; x++, q += 4) {
                const fx = (x + 0.5) * s, cx = Math.floor(fx);
                let best = 9;
                for (let k = cz; k < cz + 3; k++) {
                    for (let j = cy; j < cy + 3; j++) {
                        let o = (k * m * m + j * m + cx) * 3;
                        for (let i = 0; i < 3; i++, o += 3) {
                            const dx = px[o] - fx, dy = px[o + 1] - fy, dz = px[o + 2] - fz;
                            const d = dx * dx + dy * dy + dz * dz;
                            if (d < best) best = d;
                        }
                    }
                }
                out[q] = 255 * Math.max(0, 1 - Math.sqrt(best) * 0.95);
            }
        }
    }
}

function soft(out, n, cells, ch) {
    const s = cells / n;
    const at = (i, j, k) => h3(i % cells, j % cells, k % cells, 77);
    let q = ch;
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, q += 4) {
        const fx = x * s, fy = y * s, fz = z * s;
        const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
        const e = (t) => t * t * (3 - 2 * t);
        const u = e(fx - i), v = e(fy - j), w = e(fz - k);
        const mix = (a, b, t) => a + (b - a) * t;
        out[q] = 255 * mix(
            mix(mix(at(i, j, k), at(i + 1, j, k), u), mix(at(i, j + 1, k), at(i + 1, j + 1, k), u), v),
            mix(mix(at(i, j, k + 1), at(i + 1, j, k + 1), u), mix(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u), v), w
        );
    }
}
