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
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Buffer } from "@babylonjs/core/Buffers/buffer";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import "@babylonjs/core/ShadersWGSL/ShadersInclude/instancesDeclaration";
import "@babylonjs/core/ShadersWGSL/ShadersInclude/instancesVertex";

import { SPELL_LIGHT_UNIFORMS } from "../../spells/spellLights.js";
import { bindMatrixArray, whenReady } from "../../core/gpuUtil.js";
import { loadMaps, loadModel } from "../../core/model.js";
import { KINDS, loadBrands } from "../../brands/brands.js";
import { fillMips } from "../../character/gearMaterial.js";
import { countEvent } from "../../core/perf.js";
import { DirtyInstances } from "./dirtyInstances.js";
import vert from "./hardware.vertex.wgsl?raw";
import frag from "./hardware.fragment.wgsl?raw";

const _splits = new Vector4();
/** Something nearer than this is drawn though it is behind the camera: its shadow may not be. */
const BEHIND = 45;
/** How far a shadow is thrown across the snow, m. */
const THROW = 22;

/** Most decals on a model. Matches the shader's array. */
const DECALS = 8;
const FACES = ["x", "z", "-z", "post", "deck", "round"];
const FLEET = ["magenta", "violet"];

/** Decals as `Hardware.marked` takes them, as the shader does. */
function packDecals(list) {
    if (list.length > DECALS) throw new Error("too many decals");
    const out = new Float32Array(DECALS * 12);
    list.forEach((d, i) => {
        const h = d.tall || 1, [gw, gh, r = 0.03, up = 0] = d.ground || [0, 0];
        out.set([...d.at, h, d.out, gw, gh, r, up, FACES.indexOf(d.on) + 1, KINDS.indexOf(d.mark), d.style || 0, d.run || 1], i * 12);
    });
    return out;
}

let _bare = null;

/** @param {boolean} glass @param {any} [marks] numbers and sponsors: see `Hardware.marked` */
function material(name, scene, sky, shadows, glass, marks) {
    ShaderStore.ShadersStoreWGSL.hardwareVertexShader = vert;
    ShaderStore.ShadersStoreWGSL.hardwarePixelShader = frag;
    const m = new ShaderMaterial(name, scene, { vertex: "hardware", fragment: "hardware" }, {
        attributes: ["position", "normal", "uv", "mat", ...(marks ? ["tag"] : [])],
        uniforms: [
            "world", "viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR", "ambientIntensity",
            "cascadeMatrices", "cascadeSplits", "cascadeParams", "shadowTexel", "shadowSoftness", "shadowBias",
            "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
            "glow", "glowColor", "beaconColor", ...(marks ? ["plates", "decals", "repaint", "branded"] : []), ...SPELL_LIGHT_UNIFORMS,
        ],
        samplers: ["skyLUT", "cascade0", "cascade1", "cascade2", ...(glass ? [] : ["formMap", "paintMap"]), ...(marks ? ["numerals", "brandTex"] : [])],
        shaderLanguage: ShaderLanguage.WGSL,
        defines: glass ? ["#define HARD_GLASS"] : marks ? ["#define HARD_MARKED"] : [],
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
    if (marks) {
        const { numbers = [[0, 0, 0, 0], [0, 0, 0, 0]], decals = [], repaint = {} } = marks;
        m.setArray4("plates", numbers.flat());
        m.setTexture("numerals", numerals(scene));
        m.setArray4("decals", packDecals(decals));
        m.setArray4("repaint", FLEET.flatMap((c) => (repaint[c] === "cloth" ? [0, 0, 0, 2] : repaint[c] ? [...repaint[c], 1] : [0, 0, 0, 0])));
        // The machines are Neon Powder's own until the sheet is here, and stay so if it never comes.
        m.setFloat("branded", 0);
        m.setTexture("brandTex", _bare ||= RawTexture.CreateRGBATexture(new Uint8Array(4), 1, 1, scene, false, false));
        loadBrands(scene).then((t) => {
            m.setTexture("brandTex", t.marks);
            m.setFloat("branded", 1);
        }).catch((e) => console.warn("machines without sponsors:", e.message));
    }
    if (glass) {
        m.alphaMode = Constants.ALPHA_PREMULTIPLIED;
        m.disableDepthWrite = true;
        m.needAlphaBlending = () => true;
    }
    return m;
}

/** The second half of a marked body's tag. @param {number} brand 0..12, or -1 for none @param {number} [style] whose decals */
export const nameTag = (brand, style = 0) => (brand < 0 ? -1 : brand + 16 * style);

export class Hardware {
    /**
     * @param {string} name the model file
     * @param {{ scene: any, sky: any, shadows: any, lifts: any, night?: any, depthPass?: any }} game
     *   `lifts` feeds the sun, sky and haze to its `extraMaterials`
     */
    constructor(name, { scene, sky, shadows, lifts, night, depthPass }) {
        this.name = name;
        this.scene = scene;
        this._sky = sky;
        this._night = night;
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
        /** Materials other than these that sets here are drawn with, and who fills their parts. */
        this._skins = new Set();
        this._px = this._pz = this._fx = 0;
        this._fz = 1;
    }

    glowAt(night) {
        this._night = night;
        night.glowMats.push(...this.materials);
    }

    /**
     * The body's material, with paint that every copy has its own of: two
     * figures, and a sponsor's name. What each copy gets is in its tag: see
     * `InstanceSet.mark`. Call before the sets that use it (`marked: true`) are made.
     *
     * `numbers`: places on the model for the figures, `[along, up, height,
     * edge]`, seen from outside on the walls that face x, or z in the second,
     * and farther out than `edge`. Height 0 is none.
     *
     * `decals`: at most eight, the one on top first. Meters on the model:
     *   `on`    "x" or "z", both walls that way; "-z"; "post", round it, to be read from +z and from -z;
     *           "deck", up a ramp at each end; "round", all four walls and the corners between
     *   `at`    [along, up] of the mark's middle; a deck's is [0, z]
     *   `out`   only what is farther out than this
     *   `mark`  one of KINDS, or null for bare cloth. `tall`: its height; a pattern's is that of a tile
     *   `ground` cloth under it: [half width, half height, corner radius, how far up from the mark]. Without it
     *           the mark is painted straight on the machine, and has to be the last
     *   `style` copies of this style alone have it. `run`: a post's radius; a deck's length over its shadow's; from one wall to the next, "round"
     *
     * `repaint`: what the fleet's `magenta` and `violet` turn into, "cloth" for the sponsor's or a linear color.
     * @param {{ numbers?: number[][], decals?: any[], repaint?: { magenta?: any, violet?: any } }} marks
     */
    marked(marks) {
        this.body = material(this.name + "Marked", this.scene, this._sky, this.shadows, false, marks);
        this.materials.push(this.body);
        this._lifts.extraMaterials.push(this.body);
        this._night?.glowMats.push(this.body);
    }

    /**
     * @param {[string, number][]} levels parts, near to far, and how far each is drawn, m
     * @param {number} cap most at once
     * @param {{ glass?: boolean, cascades?: number, moving?: boolean, shadow?: boolean, ghost?: boolean }} [o]
     *   `ghost`: only its shadow is seen. `prepass`: false for a skin on something that is in it.
     *   `from`: nearer than this it is something else's turn, m
     *   `marked`: painted as its tag says. `skin`: `{ material, part(name) }`, whose parts these are
     *   when they are not the file's (render/people). Both give every copy a `tag` of two numbers: see `mark`.
     */
    set(levels, cap, { glass = false, cascades = 2, moving = true, shadow = true, ghost = false, prepass = true, from = 0, marked = false, skin = null } = {}) {
        if (skin) this._skins.add(skin);
        const s = new InstanceSet(levels, cap, from, marked || !!skin, (part, near, far) => {
            const m = new Mesh(`${this.name}_${part}`, this.scene);
            m.renderingGroupId = 1;
            m.alwaysSelectAsActiveMesh = true;
            m.doNotSyncBoundingInfo = true;
            m.isPickable = false;
            m.isVisible = false;
            m.material = ghost ? this._ghost() : skin ? skin.material : glass ? this.glass : marked ? this.body : this.material;
            fill(m, null);
            this._meshes.push({ m, part, skin });
            if (!glass) {
                // Only the cascades its shadow can reach from between those distances.
                const ends = this.shadows.splits;
                let first = 0, last = cascades;
                while (first < 2 && ends[first] < near - THROW) first++;
                while (last > 1 && ends[last - 2] > far + THROW) last--;
                if (shadow && last > first) this.shadows.registerCaster(m, (c) => skin?.shadow ? skin.shadow(c) : this._shadow(c), last, first);
                if (ghost || !prepass) return m;
                this._pre.push({ m, moving, skin });
                if (this._depth) this._register(this._depth, m, moving, skin);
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
        for (const { m, moving, skin } of this._pre) this._register(depthPass, m, moving, skin);
    }

    _register(depthPass, m, moving, skin) {
        if (skin?.prepass) {
            depthPass.registerCaster(m, skin.prepass(moving));
            return;
        }
        const k = moving ? "_moving" : "_still";
        this[k] ||= depthMaterial(this.name + "Prepass", this.scene, "liftPrepass", moving ? "prepassMoving" : "prepass", "viewProjection", []);
        depthPass.registerCaster(m, this[k]);
    }

    /** Load, fill and compile. Behind the loading screen. */
    async warmUp() {
        const [model, form, paint] = await Promise.all([loadModel(this.name), loadMaps(this.name, this.scene), loadMaps(this.name + "-paint", this.scene)]);
        this.meta = model.meta;
        this.parts = model.parts;
        for (const m of this.body ? [this.material, this.body] : [this.material]) {
            m.setTexture("formMap", form);
            m.setTexture("paintMap", paint);
        }
        this.push();
        for (const { m, part, skin } of this._meshes) {
            if (skin) { fill(m, await skin.part(part)); continue; }
            if (!model.parts[part]) throw new Error(`model ${this.name} has no part ${part}`);
            fill(m, model.parts[part], model.meta.mats);
        }
        for (const mat of new Set([...this.materials, ...[...this._skins].map((k) => k.material), ...(this._none ? [this._none] : [])])) {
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

/**
 * Put a part's streams in a mesh, or next to nothing until it is loaded.
 * @param {number[][]} [mats] roughness, metal and emission code of what `kind` counts, if the file has no `mat`
 */
function fill(m, part, mats) {
    const p = part || NOTHING, n = p.position.length / 3;
    for (const [k, v] of Object.entries(p)) {
        if (k === "index") continue;
        if (k === "motion") {
            const buffer = new Buffer(m.getEngine(), v, false, 11);
            m.setVerticesBuffer(buffer.createVertexBuffer("idle", 0, 4));
            m.setVerticesBuffer(buffer.createVertexBuffer("gesture", 4, 4));
            m.setVerticesBuffer(buffer.createVertexBuffer("gestureNormal", 8, 3));
            continue;
        }
        if (k !== "kind") { m.setVerticesData(k === "uv" ? VertexBuffer.UVKind : k, v, false, v.length / n); continue; }
        const mat = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
            mat.set(mats[v[i * 2]], i * 4);
            mat[i * 4 + 3] = v[i * 2 + 1] / 255;
        }
        m.setVerticesData("mat", mat, false, 4);
    }
    m.setIndices(p.index);
}

/** The lettering's strokes (art/machines/hard.py), on a grid of 4 by 7: x and y of each point. */
const STROKES = [
    "03 05 16 26 35 31 20 10 01 03", "05 16 10", "05 16 26 35 34 00 30", "05 16 26 35 34 23 13;23 32 31 20 10 01", "26 02 32;24 20",
    "36 06 04 24 33 31 20 10 01", "35 26 16 05 01 10 20 31 32 23 03", "06 36 35 10", "13 04 05 16 26 35 34 23 13 02 01 10 20 31 32 23", "33 13 04 05 16 26 35 31 20 10 01",
];
let _numerals = null;
/** The ten figures side by side. The shader has their size: 5 by 8 units each, the grid in the middle. */
function numerals(scene) {
    if (_numerals) return _numerals;
    const U = 16, c = document.createElement("canvas");
    c.width = 50 * U;
    c.height = 8 * U;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = "#fff";
    x.lineWidth = 6 * 0.17 * U;
    x.lineCap = x.lineJoin = "round";
    STROKES.forEach((s, i) => s.split(";").forEach((run) => {
        x.beginPath();
        // Rows of a raw texture run up.
        for (const p of run.split(" ")) x.lineTo((i * 5 + 1 + Number(p[0])) * U, (1 + Number(p[1])) * U);
        x.stroke();
    }));
    const t = RawTexture.CreateRGBATexture(new Uint8Array(x.getImageData(0, 0, c.width, c.height).data.buffer), c.width, c.height, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    fillMips(t);
    return (_numerals = t);
}

/** One thing drawn many times, each copy at the level of detail its distance asks for. */
export class InstanceSet {
    constructor(levels, cap, from, tagged, make) {
        this.cap = cap;
        this.from = from;
        this.levels = levels.map(([part, far], i) => {
            const mesh = make(part, i ? levels[i - 1][1] : from, far);
            const buf = new Float32Array(16 * cap);
            buf[15] = 1; buf[13] = -1e4;
            mesh.thinInstanceSetBuffer("matrix", buf, 16, false);
            const tag = tagged ? new Float32Array(2 * cap) : null;
            if (tag) mesh.thinInstanceSetBuffer("tag", tag, 2, false);
            mesh.thinInstanceCount = 1;
            return { part, far, mesh, buf, tag, n: 0,
                matrices: new DirtyInstances(buf, 16), tags: tag ? new DirtyInstances(tag, 2) : null };
        });
        this._last = null;
    }

    begin() {
        for (const l of this.levels) l.n = 0;
    }

    /** Room for one more at this distance: `{ buf, o }` to write its matrix at, or null. */
    next(distance = 0) {
        this._last = null;
        if (distance <= this.from && this.from) return null;
        for (const l of this.levels) {
            if (distance > l.far) continue;
            if (l.n >= this.cap) return null;
            _slot.buf = l.buf;
            _slot.o = 16 * l.n++;
            this._last = l;
            return _slot;
        }
        return null;
    }

    /**
     * The tag of the copy placed last, if it was near enough to be placed. Of a marked body: its number,
     * and `nameTag(brand, style)`. Of a skin: its outfit and phase.
     */
    mark(a, b) {
        const l = this._last;
        if (!l) return;
        l.tag[2 * l.n - 2] = a;
        l.tag[2 * l.n - 1] = b;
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
        for (const { mesh, n, buf, tag, matrices, tags } of this.levels) {
            mesh.isVisible = n > 0;
            if (!n) continue;
            mesh.thinInstanceCount = n;
            uploadDirty(mesh, "matrix", buf, matrices, n);
            if (tag) uploadDirty(mesh, "tag", tag, tags, n);
        }
    }
}

function uploadDirty(mesh, kind, data, dirty, n) {
    if (!dirty.scan(data, n)) { countEvent("hardware unchanged buffers"); return; }
    // Babylon's numeric overload takes a count/offset in instances, for both
    // matrices and custom attributes. Keep the original CPU storage intact.
    mesh.thinInstancePartialBufferUpdate(kind, dirty.count, dirty.first);
    dirty.acknowledge(data);
    countEvent("hardware uploads");
    countEvent("hardware upload bytes", dirty.count * dirty.stride * 4);
}

const _slot = { buf: null, o: 0 };
