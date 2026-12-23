/**
 * What the three landmarks build with: geometry with a glow mask and a running
 * phase, the material that draws it (landmark.*.wgsl), and heights read
 * straight from the baked height texture, which reaches twice as far down the
 * hill as the CPU's copy, so a landmark stands before the rider is near it.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";

import { SPELL_LIGHT_UNIFORMS } from "../../spells/spellLights.js";
import { aabb, geo, tube } from "../../world/lifts.js";
import vert from "./landmark.vertex.wgsl?raw";
import frag from "./landmark.fragment.wgsl?raw";

/** Glow masks, as landmark.fragment.wgsl reads them. */
export const CYAN = 1, MAGENTA = 2, LIME = 3, WHITE = 4;
/** Paint under the glow, linear. */
const PAINT = [null, [0.02, 0.62, 0.8], [0.8, 0.05, 0.5], [0.4, 0.8, 0.05], [0.8, 0.82, 0.86]];
export const STEEL = [0.1, 0.105, 0.13];
export const DARK = [0.03, 0.025, 0.05];

/** Geometry under construction. `at` sets the phase and pulse of what follows. */
export class Build {
    constructor() {
        this.g = geo();
        this.uv = [];
        this.phase = 0;
        this.pulse = 0;
    }

    at(phase, pulse) {
        this.phase = phase;
        this.pulse = pulse;
        return this;
    }

    _pad() {
        for (let n = this.g.pos.length / 3 - this.uv.length / 2; n > 0; n--) this.uv.push(this.phase, this.pulse);
    }

    /** A steel member. */
    bar(a, b, r, color = STEEL, sides = 6) {
        tube(this.g, a[0], a[1], a[2], b[0], b[1], b[2], r, r, sides, color, 0, false);
        this._pad();
    }

    /** A neon tube. */
    neon(a, b, r, glow, sides = 6) {
        tube(this.g, a[0], a[1], a[2], b[0], b[1], b[2], r, r, sides, PAINT[glow], glow, true);
        this._pad();
    }

    box(x, y, z, hx, hy, hz, color = DARK, glow = 0) {
        aabb(this.g, x, y, z, hx, hy, hz, glow ? PAINT[glow] : color, glow);
        this._pad();
    }

    /** A flexible piste wand with a fabric sleeve and two retroreflective bands. */
    wand(x, y, z, side, tall = 1) {
        const pole = [0.065, 0.09, 0.125], dye = [0.025, 0.23, 0.38];
        this.at(0, 0).bar([x, y - 0.32, z], [x, y + 1.12 * tall, z], 0.035, pole);
        this.box(x + side * 0.13, y + 0.82 * tall, z, 0.16, 0.30 * tall, 0.025, dye);
        for (const h of [0.61, 1.02]) this.box(x + side * 0.13, y + h * tall, z, 0.163, 0.031, 0.028, DARK, WHITE);
        this.box(x, y + 0.16, z, 0.055, 0.18, 0.055, pole);
    }

    /** Neon letters or digits facing uphill, `h` tall, centered on (x, y) at depth z. */
    text(text, x, y, z, h, glow, r = h * 0.055) {
        const w = h * 0.52, step = w * 1.45;
        let cx = x - ((text.length - 1) * step) / 2;
        for (const c of text) {
            for (const [x0, y0, x1, y1] of GLYPHS[c] || []) {
                this.neon([cx + (x0 - 0.5) * w, y + (y0 - 0.5) * h, z], [cx + (x1 - 0.5) * w, y + (y1 - 0.5) * h, z], r, glow, 5);
            }
            cx += step;
        }
    }

    apply(mesh) {
        const { pos, nrm, col, idx } = this.g;
        const vd = new VertexData();
        const none = !idx.length;
        vd.positions = none ? [0, -1e4, 0, 0, -1e4, 0, 0, -1e4, 0] : pos;
        vd.normals = none ? [0, 1, 0, 0, 1, 0, 0, 1, 0] : nrm;
        vd.colors = none ? new Array(12).fill(0) : col;
        vd.uvs = none ? [0, 0, 0, 0, 0, 0] : this.uv;
        vd.indices = none ? [0, 1, 2] : idx;
        vd.applyToMesh(mesh, true);
    }
}

/** Stroke digits, and the letters the signs use, in a unit box: [x0, y0, x1, y1]. */
const GLYPHS = {
    0: [[0.2, 0, 0.8, 0], [1, 0.15, 1, 0.85], [0.8, 1, 0.2, 1], [0, 0.85, 0, 0.15], [0.8, 0, 1, 0.15], [1, 0.85, 0.8, 1], [0.2, 1, 0, 0.85], [0, 0.15, 0.2, 0]],
    1: [[0.55, 0, 0.55, 1], [0.55, 1, 0.15, 0.74]],
    2: [[0, 0.82, 0.2, 1], [0.2, 1, 0.8, 1], [0.8, 1, 1, 0.82], [1, 0.82, 1, 0.6], [1, 0.6, 0, 0], [0, 0, 1, 0]],
    3: [[0, 1, 1, 1], [1, 1, 0.45, 0.58], [0.45, 0.58, 0.8, 0.58], [0.8, 0.58, 1, 0.4], [1, 0.4, 1, 0.16], [1, 0.16, 0.8, 0], [0.8, 0, 0.1, 0]],
    4: [[0.75, 0, 0.75, 1], [0.75, 1, 0, 0.32], [0, 0.32, 1, 0.32]],
    5: [[1, 1, 0.05, 1], [0.05, 1, 0, 0.58], [0, 0.58, 0.8, 0.58], [0.8, 0.58, 1, 0.42], [1, 0.42, 1, 0.16], [1, 0.16, 0.8, 0], [0.8, 0, 0, 0]],
    6: [[0.9, 1, 0.3, 1], [0.3, 1, 0, 0.7], [0, 0.7, 0, 0.15], [0, 0.15, 0.2, 0], [0.2, 0, 0.8, 0], [0.8, 0, 1, 0.16], [1, 0.16, 1, 0.4], [1, 0.4, 0.8, 0.56], [0.8, 0.56, 0, 0.56]],
    7: [[0, 1, 1, 1], [1, 1, 0.35, 0]],
    8: [[0.2, 0.54, 0.8, 0.54], [0.8, 0.54, 1, 0.75], [1, 0.75, 0.8, 1], [0.8, 1, 0.2, 1], [0.2, 1, 0, 0.75], [0, 0.75, 0.2, 0.54], [0.2, 0.54, 0, 0.3], [0, 0.3, 0.2, 0], [0.2, 0, 0.8, 0], [0.8, 0, 1, 0.3], [1, 0.3, 0.8, 0.54]],
    9: [[0.1, 0, 0.7, 0], [0.7, 0, 1, 0.3], [1, 0.3, 1, 0.85], [1, 0.85, 0.8, 1], [0.8, 1, 0.2, 1], [0.2, 1, 0, 0.84], [0, 0.84, 0, 0.6], [0, 0.6, 0.2, 0.44], [0.2, 0.44, 1, 0.44]],
    O: [[0.2, 0, 0.8, 0], [1, 0.15, 1, 0.85], [0.8, 1, 0.2, 1], [0, 0.85, 0, 0.15], [0.8, 0, 1, 0.15], [1, 0.85, 0.8, 1], [0.2, 1, 0, 0.85], [0, 0.15, 0.2, 0]],
    V: [[0, 1, 0.5, 0], [0.5, 0, 1, 1]],
    E: [[1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0.52, 0.8, 0.52]],
    R: [[0, 0, 0, 1], [0, 1, 0.8, 1], [0.8, 1, 1, 0.85], [1, 0.85, 1, 0.6], [1, 0.6, 0.8, 0.46], [0.8, 0.46, 0, 0.46], [0.5, 0.46, 1, 0]],
    S: [[1, 0.85, 0.8, 1], [0.8, 1, 0.2, 1], [0.2, 1, 0, 0.85], [0, 0.85, 0, 0.65], [0, 0.65, 1, 0.38], [1, 0.38, 1, 0.15], [1, 0.15, 0.8, 0], [0.8, 0, 0.2, 0], [0.2, 0, 0, 0.15]],
    H: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 0.5, 1, 0.5]],
    T: [[0, 1, 1, 1], [0.5, 1, 0.5, 0]],
    K: [[0, 0, 0, 1], [1, 1, 0, 0.42], [0.35, 0.6, 1, 0]],
    M: [[0, 0, 0, 1], [0, 1, 0.5, 0.4], [0.5, 0.4, 1, 1], [1, 1, 1, 0]],
    "/": [[0.1, -0.05, 0.9, 1.05]],
    ">": [[0.1, 1, 0.8, 0.5], [0.8, 0.5, 0.1, 0]],
};

/** A mesh in the opaque pass whose vertices are already in the world. */
export function worldMesh(name, scene, material, group = 1) {
    const m = new Mesh(name, scene);
    m.renderingGroupId = group;
    m.alwaysSelectAsActiveMesh = true;
    m.doNotSyncBoundingInfo = true;
    m.isPickable = false;
    m.material = material;
    return m;
}

let registered = false;

/** The structures' material, fed by the lifts and the night like the lifts' own. */
export function structureMaterial(game) {
    if (!registered) {
        registered = true;
        ShaderStore.ShadersStoreWGSL.landmarkVertexShader = vert;
        ShaderStore.ShadersStoreWGSL.landmarkPixelShader = frag;
    }
    const m = new ShaderMaterial("landmarks", game.scene, { vertex: "landmark", fragment: "landmark" }, {
        attributes: ["position", "normal", "color", "uv"],
        uniforms: [
            "viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR", "ambientIntensity",
            "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength", "glow", "dayGlow", "clock",
            ...SPELL_LIGHT_UNIFORMS,
        ],
        samplers: ["skyLUT"],
        shaderLanguage: ShaderLanguage.WGSL,
    });
    m.backFaceCulling = false;
    m.setTexture("skyLUT", game.sky.lut);
    m.setFloat("glow", 0);
    m.setFloat("dayGlow", 0);
    m.setFloat("clock", 0);
    game.lifts.extraMaterials.push(m);
    game.night.glowMats.push(m);
    return m;
}

/** Uniforms and textures of a material lit by the sun with its shadows, the sky, fog and the light pool. */
export const LIT_UNIFORMS = [
    "viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR",
    "cascadeMatrices", "cascadeSplits", "cascadeParams", "shadowTexel", "shadowSoftness", "shadowBias",
    "ambientIntensity", "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength", ...SPELL_LIGHT_UNIFORMS,
];

/** One of this folder's own lit materials. `game.spray._pushShared` keeps it lit. */
export function litMaterial(game, name, vertex, fragment, attributes, uniforms, options = {}) {
    ShaderStore.ShadersStoreWGSL[name + "VertexShader"] = vertex;
    ShaderStore.ShadersStoreWGSL[name + "PixelShader"] = fragment;
    const m = new ShaderMaterial(name, game.scene, { vertex: name, fragment: name }, {
        attributes, uniforms: [...LIT_UNIFORMS, ...uniforms],
        samplers: ["skyLUT", "cascade0", "cascade1", "cascade2", ...(options.samplers || [])],
        shaderLanguage: ShaderLanguage.WGSL, needAlphaBlending: !!options.blend,
    });
    m.backFaceCulling = false;
    m.setTexture("skyLUT", game.sky.lut);
    for (let i = 0; i < 3; i++) m.setTexture("cascade" + i, game.shadows.maps[i]);
    if (options.blend) {
        m.disableDepthWrite = true;
        m.alphaMode = Constants.ALPHA_COMBINE;
        m.needAlphaBlending = () => true;
    }
    game.night.addConsumers(m);
    return m;
}

/** Cast shadows from a world-space mesh and draw it in the depth prepass. */
export function registerSolid(game, mesh, name, shadow = true) {
    const make = (n, vertex, fragment, uniforms, defines) => {
        const m = new ShaderMaterial(n, game.scene, { vertex, fragment }, {
            attributes: ["position"], uniforms: ["world", ...uniforms], shaderLanguage: ShaderLanguage.WGSL, defines,
        });
        m.backFaceCulling = false;
        return m;
    };
    if (shadow) game.shadows.registerCaster(mesh, (c) => make(name + "Depth" + c, "liftDepth", "terrainDepth", ["lightViewProjection"], ["BOARD_CASCADE " + c]));
    game.depthPass.registerCaster(mesh, make(name + "Prepass", "liftPrepass", "prepass", ["viewProjection"], []));
}

/** Heights down one line of the hill, read once from the height texture. */
export class GroundLine {
    constructor(hf, x, z0, len) {
        this.hf = hf;
        this.x = x;
        this.z0 = z0 - 8;
        this.n = Math.ceil((len + 16) / hf.texelWorld);
        this.data = null;
        this.busy = false;
    }

    /** Read it if the bake reaches. True once there are heights. */
    ready() {
        if (this.data) return true;
        const { hf } = this, t = hf.texelWorld, res = Math.round(hf.size / t);
        const tx = Math.round((this.x - hf.origin.x) / t - 0.5), tz = Math.round((this.z0 - hf.origin.y) / t);
        if (this.busy || tx < 0 || tx >= res - 1 || tz < 0 || tz + this.n >= res) return false;
        this.busy = true;
        const at = hf.origin.y + (tz + 0.5) * t;
        hf.heightTex.readPixels(0, 0, null, true, false, tx, tz, 1, this.n).then((raw) => {
            const s = Math.max(1, Math.round(raw.length / this.n));
            this.first = at;
            this.data = Float32Array.from({ length: this.n }, (_, i) => raw[i * s]);
        }).catch((e) => console.warn("[landmarks] ground read failed", e)).finally(() => { this.busy = false; });
        return false;
    }

    /** Height at world z. */
    y(z) {
        const f = Math.min(this.n - 1.001, Math.max(0, (z - this.first) / this.hf.texelWorld)), i = Math.floor(f);
        return this.data[i] + (this.data[i + 1] - this.data[i]) * (f - i);
    }
}
