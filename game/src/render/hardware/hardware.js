/**
 * Hard-surface models: the machines, the lifts and the snow guns, made in
 * art/machines and drawn as thin instances with levels of detail.
 *
 * A `Hardware` is one model file and its two maps on one material (and one more
 * for panes of glass). `set(name, levels, cap)` makes something that can be
 * placed: each frame call `begin()` on the hardware, `add(matrix, distance)` on
 * its sets, then `end()`. A level is a part of the file and the distance it is
 * drawn to.
 *
 * The meshes are made empty at once, so shadows and the depth prepass know them
 * from the start, and are filled behind the loading screen by `warmUp`.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color3, Vector4 } from "@babylonjs/core/Maths/math";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import "@babylonjs/core/ShadersWGSL/ShadersInclude/instancesDeclaration";
import "@babylonjs/core/ShadersWGSL/ShadersInclude/instancesVertex";

import { SPELL_LIGHT_UNIFORMS } from "../../spells/spellLights.js";
import { bindMatrixArray, whenReady } from "../../core/gpuUtil.js";
import { loadMaps, loadModel } from "../../core/model.js";
import vert from "./hardware.vertex.wgsl?raw";
import frag from "./hardware.fragment.wgsl?raw";

const _splits = new Vector4();
/** Something nearer than this is drawn though it is behind the camera: its shadow may not be. */
const BEHIND = 45;
/** How far a shadow is thrown across the snow, m. */
const THROW = 22;

function material(name, scene, sky, shadows, glass) {
    ShaderStore.ShadersStoreWGSL.hardwareVertexShader = vert;
    ShaderStore.ShadersStoreWGSL.hardwarePixelShader = frag;
    const m = new ShaderMaterial(name, scene, { vertex: "hardware", fragment: "hardware" }, {
        attributes: ["position", "normal", "uv", "mat"],
        uniforms: [
            "world", "viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR", "ambientIntensity",
            "cascadeMatrices", "cascadeSplits", "cascadeParams", "shadowTexel", "shadowSoftness", "shadowBias",
            "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
            "glow", "glowColor", "beaconColor", ...SPELL_LIGHT_UNIFORMS,
        ],
        samplers: ["skyLUT", "cascade0", "cascade1", "cascade2", ...(glass ? [] : ["formMap", "paintMap"])],
        shaderLanguage: ShaderLanguage.WGSL,
        defines: glass ? ["#define HARD_GLASS"] : [],
        needAlphaBlending: glass,
    });
    // Mirrored instances turn their faces round: draw both sides of everything.
    m.backFaceCulling = false;
    m.setTexture("skyLUT", sky.lut);
    shadows.maps.forEach((t, i) => m.setTexture("cascade" + i, t));
    m.setColor3("glowColor", new Color3(0.1, 0.9, 1.0));
    m.setColor3("beaconColor", new Color3(1.0, 0.1, 0.62));
    m.setFloat("glow", 0);
    m.setFloat("shadowSoftness", 1.2);
    m.setFloat("shadowBias", 0.02);
    if (glass) {
        m.alphaMode = Constants.ALPHA_PREMULTIPLIED;
        m.disableDepthWrite = true;
        m.needAlphaBlending = () => true;
    }
    return m;
}

export class Hardware {
    /**
     * @param {string} name the model file
     * @param {{ scene: any, sky: any, shadows: any, lifts: any, night?: any, depthPass?: any }} game
     *   `lifts` feeds the sun, sky and haze to its `extraMaterials`
     */
    constructor(name, { scene, sky, shadows, lifts, night, depthPass }) {
        this.name = name;
        this.scene = scene;
        this.shadows = shadows;
        this.material = material(name, scene, sky, shadows, false);
        this.glass = material(name + "Glass", scene, sky, shadows, true);
        this.materials = [this.material, this.glass];
        this._lifts = lifts;
        lifts.extraMaterials.push(...this.materials);
        /** @type {InstanceSet[]} */
        this.sets = [];
        this._meshes = [];
        this._pre = [];
        this._depth = depthPass || null;
        this._shade = [];
        /** What the file says about itself (`meta`), once loaded. */
        this.meta = null;
        if (night) this.glowAt(night);
        this._px = this._pz = this._fx = 0;
        this._fz = 1;
    }

    glowAt(night) {
        night.glowMats.push(...this.materials);
    }

    /**
     * @param {[string, number][]} levels parts, near to far, and how far each is drawn, m
     * @param {number} cap most at once
     * @param {{ glass?: boolean, cascades?: number, moving?: boolean, shadow?: boolean, ghost?: boolean }} [o]
     *   `ghost`: only its shadow is seen. `prepass`: false for a skin on something that is in it.
     *   `from`: nearer than this it is something else's turn, m
     */
    set(levels, cap, { glass = false, cascades = 2, moving = true, shadow = true, ghost = false, prepass = true, from = 0 } = {}) {
        const s = new InstanceSet(levels, cap, from, (part, near, far) => {
            const m = new Mesh(`${this.name}_${part}`, this.scene);
            m.renderingGroupId = 1;
            m.alwaysSelectAsActiveMesh = true;
            m.doNotSyncBoundingInfo = true;
            m.isPickable = false;
            m.isVisible = false;
            m.material = ghost ? this._ghost() : glass ? this.glass : this.material;
            fill(m, null);
            this._meshes.push({ m, part });
            if (!glass) {
                // Only the cascades its shadow can reach from between those distances.
                const ends = this.shadows.splits;
                let first = 0, last = cascades;
                while (first < 2 && ends[first] < near - THROW) first++;
                while (last > 1 && ends[last - 2] > far + THROW) last--;
                if (shadow && last > first) this.shadows.registerCaster(m, (c) => this._shadow(c), last, first);
                if (ghost || !prepass) return m;
                this._pre.push({ m, moving });
                if (this._depth) this._register(this._depth, m, moving);
            }
            return m;
        });
        this.sets.push(s);
        return s;
    }

    /** Draws nothing where it stands. */
    _ghost() {
        this._none ||= Object.assign(depthMaterial(this.name + "Ghost", this.scene, "liftPrepass", "prepass", "viewProjection", []), { disableColorWrite: true, disableDepthWrite: true });
        return this._none;
    }

    _shadow(c) {
        return this._shade[c] ||= depthMaterial(`${this.name}Depth${c}`, this.scene, "liftDepth", "terrainDepth", "lightViewProjection", ["BOARD_CASCADE " + c]);
    }

    /** For things made before the depth pass (the lifts). */
    registerPrepass(depthPass) {
        this._depth = depthPass;
        for (const { m, moving } of this._pre) this._register(depthPass, m, moving);
    }

    _register(depthPass, m, moving) {
        const k = moving ? "_moving" : "_still";
        this[k] ||= depthMaterial(this.name + "Prepass", this.scene, "liftPrepass", moving ? "prepassMoving" : "prepass", "viewProjection", []);
        depthPass.registerCaster(m, this[k]);
    }

    /** Load, fill and compile. Behind the loading screen. */
    async warmUp() {
        const [model, form, paint] = await Promise.all([loadModel(this.name), loadMaps(this.name, this.scene), loadMaps(this.name + "-paint", this.scene)]);
        this.meta = model.meta;
        this.parts = model.parts;
        this.material.setTexture("formMap", form);
        this.material.setTexture("paintMap", paint);
        this.push();
        for (const { m, part } of this._meshes) {
            if (!model.parts[part]) throw new Error(`model ${this.name} has no part ${part}`);
            fill(m, model.parts[part]);
        }
        for (const mat of [...this.materials, ...(this._none ? [this._none] : [])]) {
            const q = this._meshes.find((e) => e.m.material === mat);
            if (!q) continue;
            q.m.isVisible = true;
            await whenReady(mat, mat.name, [q.m, true]);
            q.m.isVisible = false;
        }
    }

    /** The shadow maps' place this frame. */
    push() {
        const sh = this.shadows;
        _splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
        for (const m of this.materials) {
            bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
            m.setVector4("cascadeSplits", _splits);
            m.setArray4("cascadeParams", sh.paramData);
            m.setFloat("shadowTexel", sh.texelSize);
        }
    }

    begin(camera) {
        for (const s of this.sets) s.begin();
        if (!camera) return;
        const p = camera.position, v = camera.getViewMatrix().m;
        this._px = p.x; this._pz = p.z;
        // The way it looks, on the flat; looking nearly straight up or down, nothing is behind it.
        const l = Math.hypot(v[2], v[10]);
        this._fx = l > 0.5 ? v[2] / l : 0;
        this._fz = l > 0.5 ? v[10] / l : 0;
    }

    /** Distance from the camera, or Infinity for what is well behind it. */
    distance(x, z, reach = 12) {
        const dx = x - this._px, dz = z - this._pz, d = Math.hypot(dx, dz);
        return d > BEHIND && dx * this._fx + dz * this._fz < -reach ? Infinity : d;
    }

    end() {
        this.push();
        for (const s of this.sets) s.flush();
    }
}

function depthMaterial(name, scene, vertex, fragment, matrix, defines) {
    const m = new ShaderMaterial(name, scene, { vertex, fragment }, {
        attributes: ["position"], uniforms: ["world", matrix], shaderLanguage: ShaderLanguage.WGSL, defines,
    });
    m.backFaceCulling = false;
    return m;
}

const NOTHING = {
    position: new Float32Array([0, -1e4, 0, 0, -1e4, 0, 0, -1e4, 0]), normal: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
    uv: new Float32Array(6), mat: new Float32Array(12), index: new Uint32Array([0, 1, 2]),
};

/** Put a part's streams in a mesh, or next to nothing until it is loaded. */
function fill(m, part) {
    const p = part || NOTHING;
    m.setVerticesData(VertexBuffer.PositionKind, p.position, false, 3);
    m.setVerticesData(VertexBuffer.NormalKind, p.normal, false, 3);
    m.setVerticesData(VertexBuffer.UVKind, p.uv, false, 2);
    m.setVerticesData("mat", p.mat, false, 4);
    m.setIndices(p.index);
}

/** One thing drawn many times, each copy at the level of detail its distance asks for. */
export class InstanceSet {
    constructor(levels, cap, from, make) {
        this.cap = cap;
        this.from = from;
        this.levels = levels.map(([part, far], i) => {
            const mesh = make(part, i ? levels[i - 1][1] : from, far);
            const buf = new Float32Array(16 * cap);
            buf[15] = 1; buf[13] = -1e4;
            mesh.thinInstanceSetBuffer("matrix", buf, 16, false);
            mesh.thinInstanceCount = 1;
            return { part, far, mesh, buf, n: 0 };
        });
    }

    begin() {
        for (const l of this.levels) l.n = 0;
    }

    /** Room for one more at this distance: `{ buf, o }` to write its matrix at, or null. */
    next(distance = 0) {
        if (distance <= this.from && this.from) return null;
        for (const l of this.levels) {
            if (distance > l.far) continue;
            if (l.n >= this.cap) return null;
            _slot.buf = l.buf;
            _slot.o = 16 * l.n++;
            return _slot;
        }
        return null;
    }

    add(m, distance = 0) {
        const s = this.next(distance);
        if (s) s.buf.set(m, s.o);
    }

    /** Stood at a place, sized along each axis and turned about +y by an angle of cosine `c` and sine `n`. */
    stand(distance, x, y, z, sx = 1, sy = 1, sz = 1, c = 1, n = 0) {
        const s = this.next(distance);
        if (!s) return;
        const { buf: b, o } = s;
        b[o] = c * sx; b[o + 1] = 0; b[o + 2] = n * sx; b[o + 3] = 0;
        b[o + 4] = 0; b[o + 5] = sy; b[o + 6] = 0; b[o + 7] = 0;
        b[o + 8] = -n * sz; b[o + 9] = 0; b[o + 10] = c * sz; b[o + 11] = 0;
        b[o + 12] = x; b[o + 13] = y; b[o + 14] = z; b[o + 15] = 1;
    }

    /** Moved, turned about +x by `a` and mirrored if `side` < 0, inside the frame `m`. */
    addTurned(m, x, y, z, a, side, distance = 0) {
        const s = this.next(distance);
        if (!s) return;
        const { buf: b, o } = s, c = Math.cos(a), n = Math.sin(a);
        for (let i = 0; i < 3; i++) {
            const X = m[i], Y = m[4 + i], Z = m[8 + i];
            b[o + i] = X * side;
            b[o + 4 + i] = Y * c - Z * n;
            b[o + 8 + i] = Y * n + Z * c;
            b[o + 12 + i] = X * x + Y * y + Z * z + m[12 + i];
        }
        b[o + 3] = b[o + 7] = b[o + 11] = 0;
        b[o + 15] = 1;
    }

    flush() {
        for (const { mesh, n } of this.levels) {
            mesh.isVisible = n > 0;
            if (!n) continue;
            mesh.thinInstanceCount = n;
            mesh.thinInstanceBufferUpdated("matrix");
        }
    }
}

const _slot = { buf: null, o: 0 };
