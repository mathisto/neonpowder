/**
 * The park's hardware: rails, boxes, ramps, light towers, race gates. One model
 * file and one pair of maps (art/park), one shader, and a kit to put merged
 * meshes together from them.
 *
 * The maps hold a trim sheet and a page of pieces. A trim is a strip of steel,
 * sheet, cloth or snow that repeats along u every 4 m: `Kit.sweep` and
 * `Kit.patch` lay it along whatever a rail or a ramp asks for. A piece is
 * modeled whole and stood in place with `Kit.put`.
 *
 * A vertex carries `mat` (roughness, metal, what it is, occlusion) and `tint`
 * (the color of its paint, and how much of a nearby light tube falls on it).
 *
 * A sponsor's print (`BRAND`) is in full color, from the brands' own sheet. Which
 * brand and which of its marks go where `metal` would, and its uv run 0 to 1 over
 * that mark, its cloth going on past the edges: see `Kit.brand` and `Kit.panel`.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Color3, Vector3, Vector4 } from "@babylonjs/core/Maths/math";

import { S } from "../../core/settings.js";
import { weather } from "../../core/weather.js";
import { SPELL_LIGHT_UNIFORMS } from "../../spells/spellLights.js";
import { bindMatrixArray, whenReady } from "../../core/gpuUtil.js";
import { loadMaps, loadModel } from "../../core/model.js";
import { loadBrands } from "../../brands/brands.js";
import vert from "./parkware.vertex.wgsl?raw";
import frag from "./parkware.fragment.wgsl?raw";
import pre from "./parkwarePrepass.vertex.wgsl?raw";
import preFrag from "./parkwarePrepass.fragment.wgsl?raw";
import soft from "./parkwareSoft.wgsl?raw";

/** What a vertex is; the shader reads it as `mat.z`. Of printed cloth, `metal` is how pink its ink is. */
export const PLAIN = 0, CYAN_TUBE = 1, BEACON = 2, PINK_TUBE = 3, CLOTH = 4, LAMP = 5, BRAND = 6, SNOW = 7;
/** Which piece of a brand a vertex of kind BRAND shows. DYED: no mark, but the trim's own cloth with its hem and eyelets, in the brand's color. FEATHER: name and badge up a flag (flags.js), which waves by its occlusion. */
export const WORDMARK = 0, LOCKUP = 1, PATTERN = 2, BADGE = 3, DYED = 4, FEATHER = 5;
/** How many times as wide as high each mark is. */
const WIDE = [6, 3, 2, 1];
/** Added for a trim: its blue channel is how bare it is, not occlusion. */
const TRIM = 16;

/** Brand paint, linear. */
export const PAINT = {
    white: [0.92, 0.92, 0.94], cyan: [0.02, 0.80, 0.96], pink: [0.92, 0.030, 0.40], violet: [0.075, 0.028, 0.200],
    dark: [0.055, 0.050, 0.070], steel: [0.30, 0.31, 0.34],
};

/** The glass of an unlit tube, by its kind. */
export const GLASS = { [CYAN_TUBE]: [0.28, 0.85, 0.95], [PINK_TUBE]: [0.98, 0.30, 0.62] };

/** Every mesh of hardware casts and lies in the prepass with the same few materials. */
const depths = [];
let prepass = null;
const noCull = (m) => { m.backFaceCulling = false; return m; };

const _splits = new Vector4();
/** Seconds the flags have flown, how hard, and the grain of their fade by the camera; one answer for all of a frame's passes. */
const _breeze = new Vector3();
let _frame = -1;
function breeze(scene) {
    const f = scene.getFrameId();
    if (f !== _frame) { _frame = f; _breeze.set((performance.now() / 1000) % 1000, Math.min(1.6, S.windStrength), S.taa ? f % 64 : 0); }
    return _breeze;
}
let ware = null;
let grain = null;

/** The hill's own snow grain (terrain.js `detailTex`), for the snow on the hardware. Before any is made. */
export function snowGrain(texture) {
    grain = texture;
}


let blank = null;
/** What stands in for the brands' sheet until it is loaded: the shader draws bare cloth from it. */
function noBrands(scene) {
    return (blank ||= new RawTexture(new Uint8Array(4), 1, 1, Constants.TEXTUREFORMAT_RGBA, scene, false, false));
}

/** The model, its maps and its strips; one load however many ask. */
export function loadParkware(scene) {
    ware ||= Promise.all([loadModel("park"), loadMaps("park", scene), loadMaps("park-paint", scene)])
        .then(([model, form, paint]) => { ware.now = { ...model, form, paint }; return ware.now; });
    return ware;
}

/** The loaded kit, or null before `loadParkware` is through. */
export function parkware() {
    return ware?.now || null;
}

function shaders() {
    const s = ShaderStore.ShadersStoreWGSL;
    s.parkwareVertexShader = vert;
    s.parkwarePixelShader = frag;
    s.parkwarePrepassVertexShader = pre;
    s.parkwarePrepassPixelShader = preFrag;
    ShaderStore.IncludesShadersStoreWGSL.parkwareSoft = soft;
}

/** A mesh of hardware with its material, shadows and depth. Empty until `fill`. */
export class ParkMesh {
    /**
     * @param {string} name
     * @param {{ scene: any, sky: any, shadows: any, depthPass?: any }} game
     * @param {{ cascades?: number, material?: any, room?: { v: number, i: number } }} [o] `material`: share another's;
     *   `room`: vertices and indices `swap` makes room for at the least
     */
    constructor(name, { scene, sky, shadows, depthPass }, { cascades = 3, material = null, room = { v: 0, i: 0 } } = {}) {
        shaders();
        this.room = room;
        this.scene = scene;
        this.sky = sky;
        this.shadows = shadows;
        const m = this.mesh = new Mesh(name, scene);
        m.renderingGroupId = 1;
        m.alwaysSelectAsActiveMesh = true;
        m.doNotSyncBoundingInfo = true;
        m.isPickable = false;
        this.material = material || this._material(name);
        m.material = this.material;
        this.fill(null);
        shadows.registerCaster(m, (c) => (depths[c] ||= noCull(new ShaderMaterial("parkDepth" + c, scene,
            { vertex: "boardDepth", fragment: "terrainDepth" }, {
                attributes: ["position"], uniforms: ["world", "lightViewProjection"],
                shaderLanguage: ShaderLanguage.WGSL, defines: ["BOARD_CASCADE " + c],
            }))), cascades);
        if (depthPass) this.registerPrepass(depthPass);
    }

    _material(name) {
        const m = new ShaderMaterial(name, this.scene, { vertex: "parkware", fragment: "parkware" }, {
            attributes: ["position", "normal", "uv", "mat", "tint"],
            uniforms: [
                "world", "viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR", "ambientIntensity",
                "cascadeMatrices", "cascadeSplits", "cascadeParams", "shadowTexel", "shadowSoftness", "shadowBias",
                "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength", "sssStrength", "sssRadius",
                "glow", "glowColor", "beaconColor", "breeze", ...SPELL_LIGHT_UNIFORMS,
            ],
            samplers: ["skyLUT", "cascade0", "cascade1", "cascade2", "formMap", "paintMap", "detailTex", "brandTex"],
            shaderLanguage: ShaderLanguage.WGSL,
        });
        noCull(m);
        m.setTexture("skyLUT", this.sky.lut);
        m.setTexture("detailTex", grain);
        m.setTexture("brandTex", noBrands(this.scene));
        loadBrands(this.scene).then(({ marks }) => m.setTexture("brandTex", marks)).catch((e) => console.warn("[park] no sponsors:", e.message));
        this.shadows.maps.forEach((t, i) => m.setTexture("cascade" + i, t));
        m.setColor3("glowColor", new Color3(0.1, 0.9, 1.0));
        m.setColor3("beaconColor", new Color3(1.0, 0.1, 0.62));
        m.setFloat("glow", 0);
        m.setFloat("shadowSoftness", 1.2);
        m.setFloat("shadowBias", 0.02);
        return m;
    }

    /** @param {import("../depthPass.js").DepthPass} depthPass */
    registerPrepass(depthPass) {
        prepass ||= noCull(new ShaderMaterial("parkPrepass", this.scene, { vertex: "parkwarePrepass", fragment: "parkwarePrepass" }, {
            attributes: ["position", "normal", "mat"], uniforms: ["world", "viewProjection", "cameraPos", "breeze"], shaderLanguage: ShaderLanguage.WGSL,
        }));
        depthPass.registerCaster(this.mesh, prepass);
    }

    /** @param {Kit|null} kit its arrays go to the GPU and may be used again after */
    fill(kit) {
        const k = kit && kit.ni ? kit : NOTHING;
        const m = this.mesh, e = this.scene.getEngine(), n = k.nv;
        m.setVerticesBuffer(new VertexBuffer(e, k.pos.subarray(0, n * 3), VertexBuffer.PositionKind, { size: 3 }));
        m.setVerticesBuffer(new VertexBuffer(e, k.nrm.subarray(0, n * 3), VertexBuffer.NormalKind, { size: 3 }));
        m.setVerticesBuffer(new VertexBuffer(e, k.uv.subarray(0, n * 2), VertexBuffer.UVKind, { size: 2 }));
        const bytes = (data, kind) => m.setVerticesBuffer(new VertexBuffer(e, data.subarray(0, n * 4), kind, {
            size: 4, type: VertexBuffer.UNSIGNED_BYTE, normalized: true, stride: 4, useBytes: true,
        }));
        bytes(k.mat, "mat");
        bytes(k.tint, "tint");
        m.setIndices(k.idx.subarray(0, k.ni), n);
        this.triangles = kit ? k.ni / 3 : 0;
    }

    /**
     * Show these kits and no others. Each keeps a place of its own in buffers
     * with room to spare, so only what is new is sent: use this and not `fill`
     * where pieces come and go one at a time.
     * @param {Iterable<Kit>} kits
     */
    swap(kits) {
        const want = new Set(kits), at = (this._at ||= new Map()), gone = [];
        for (const [k, p] of at) if (!want.has(k)) { at.delete(k); gone.push(p); }
        const fresh = [...want].filter((k) => k.ni && !at.has(k));
        if (!gone.length && !fresh.length) return;
        const e = this.scene.getEngine(), g = this.mesh.geometry;
        const zero = (i, n) => e.updateDynamicIndexBuffer(g.getIndexBuffer(), new Uint32Array(n), i * 4);
        // What was drawn there is now triangles of one point.
        if (this._space) for (const p of gone) zero(p.i, p.ni);
        for (const k of fresh) {
            const v = this._space ? gap(at, "v", "nv", k.nv, this._space.v) : -1, i = v < 0 ? -1 : gap(at, "i", "ni", k.ni, this._space.i);
            if (i < 0) { this._respace(want); break; }
            const p = { v, i, nv: k.nv, ni: k.ni };
            at.set(k, p);
            this._send(k, p);
        }
        let end = 3, tris = 0;
        for (const p of at.values()) { end = Math.max(end, p.i + p.ni); tris += p.ni / 3; }
        const sub = this.mesh.subMeshes[0];
        sub.indexStart = 0;
        sub.indexCount = end;
        this.triangles = tris;
    }

    /** Reserve streaming buffers behind the loading screen, before warmUp(). */
    reserve() {
        if (this._space) return;
        this._at ||= new Map();
        this._respace(new Set());
        // One degenerate triangle keeps the same draw layout during warmup.
        this.mesh.subMeshes[0].indexCount = 3;
    }

    /** One kit into its place. */
    _send(k, p) {
        for (const [kind, from, size, bytes] of [["position", k.pos, 3, 4], ["normal", k.nrm, 3, 4], ["uv", k.uv, 2, 4], ["mat", k.mat, 4, 1], ["tint", k.tint, 4, 1]]) {
            this.mesh.getVertexBuffer(kind).updateDirectly(from.subarray(0, p.nv * size), p.v * size * bytes, true);
        }
        const idx = new Uint32Array(p.ni);
        for (let j = 0; j < p.ni; j++) idx[j] = k.idx[j] + p.v;
        this.scene.getEngine().updateDynamicIndexBuffer(this.mesh.geometry.getIndexBuffer(), idx, p.i * 4);
    }

    /** New buffers with room for half as much again or `room`, and everything into them. */
    _respace(want) {
        let v = 0, i = 0;
        for (const k of want) { v += k.nv; i += k.ni; }
        const s = this._space = { v: Math.max(this.room.v, Math.ceil(v * 1.5) + 4096), i: Math.max(this.room.i, Math.ceil(i * 1.5) + 12288) };
        const m = this.mesh, e = this.scene.getEngine();
        for (const [kind, size] of [["position", 3], ["normal", 3], ["uv", 2]]) {
            m.setVerticesBuffer(new VertexBuffer(e, new Float32Array(s.v * size), kind, { size, updatable: true }));
        }
        for (const kind of ["mat", "tint"]) {
            m.setVerticesBuffer(new VertexBuffer(e, new Uint8Array(s.v * 4), kind, {
                size: 4, type: VertexBuffer.UNSIGNED_BYTE, normalized: true, stride: 4, useBytes: true, updatable: true,
            }));
        }
        m.setIndices(new Uint32Array(s.i), s.v, true);
        this._at.clear();
        v = i = 0;
        for (const k of want) {
            if (!k.ni) continue;
            const p = { v, i, nv: k.nv, ni: k.ni };
            this._at.set(k, p);
            this._send(k, p);
            v += k.nv; i += k.ni;
        }
    }

    /** Sun, sky, haze and shadow maps for this frame. */
    push(cameraPos, m = this.material) {
        const { sky, shadows: sh } = this;
        prepass?.setVector3("cameraPos", cameraPos);
        prepass?.setVector3("breeze", breeze(this.scene));
        m.setVector3("breeze", _breeze);
        m.setVector3("cameraPos", cameraPos);
        m.setVector3("sunDir", sky.sunDir);
        m.setColor3("sunRadiance", sky.sunRadiance);
        m.setArray4("shR", sky.sh);
        m.setFloat("ambientIntensity", S.ambientIntensity);
        m.setFloat("fogDensity", S.fogDensity * weather.fogScale);
        m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        m.setFloat("fogStart", S.fogStart * weather.fogStartScale);
        m.setFloat("aerialStrength", S.aerialStrength);
        m.setFloat("sssStrength", S.sssStrength);
        m.setFloat("sssRadius", S.sssRadius);
        bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
        _splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
        m.setVector4("cascadeSplits", _splits);
        m.setArray4("cascadeParams", sh.paramData);
        m.setFloat("shadowTexel", sh.texelSize);
    }

    /** Load the kit and compile. Behind the loading screen. */
    async warmUp() {
        const w = await loadParkware(this.scene);
        this.material.setTexture("formMap", w.form);
        this.material.setTexture("paintMap", w.paint);
        this.push(this.scene.activeCamera?.position || this.mesh.position);
        const on = this.mesh.isEnabled(), seen = this.mesh.isVisible;
        this.mesh.setEnabled(true);
        this.mesh.isVisible = true;
        await whenReady(this.material, this.mesh.name, [this.mesh, false]);
        this.mesh.setEnabled(on);
        this.mesh.isVisible = seen;
    }
}

/** The first run of `need` free places between the ones taken, or -1. */
function gap(at, from, len, need, room) {
    let free = 0;
    for (const p of [...at.values()].sort((a, b) => a[from] - b[from])) {
        if (p[from] - free >= need) return free;
        free = p[from] + p[len];
    }
    return room - free >= need ? free : -1;
}

// ------------------------------------------------------------------- the kit

const grow = (a, n) => {
    if (a.length >= n) return a;
    const b = new a.constructor(Math.max(n, a.length * 2));
    b.set(a);
    return b;
};
const byte = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));

/**
 * A section to sweep: points [side, up] round its outside, closed. Corners
 * sharper than `hard` degrees are split. Returns a list of runs of
 * { x, y, nx, ny, t } with t from 0 to 1 round the whole.
 */
export function section(pts, { closed = true, hard = 50, start = 0 } = {}) {
    const n = pts.length, m = closed ? n : n - 1, faces = [];
    let area = 0;
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const way = closed && area < 0 ? -1 : 1;
    let len = 0;
    for (let i = 0; i < m; i++) {
        const a = pts[(i + start) % n], b = pts[(i + 1 + start) % n];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-9;
        faces.push({ a, b, nx: (dy / l) * way, ny: (-dx / l) * way, t0: len, t1: (len += l) });
    }
    const cos = Math.cos((hard * Math.PI) / 180), quads = [];
    for (let i = 0; i < m; i++) {
        const f = faces[i], p = closed ? faces[(i + m - 1) % m] : faces[i - 1], q = closed ? faces[(i + 1) % m] : faces[i + 1];
        const at = (o, pt, t) => {
            let nx = f.nx, ny = f.ny;
            if (o && o.nx * nx + o.ny * ny > cos) { nx += o.nx; ny += o.ny; }
            const l = Math.hypot(nx, ny);
            return { x: pt[0], y: pt[1], nx: nx / l, ny: ny / l, t: t / len };
        };
        quads.push([at(p, f.a, f.t0), at(q, f.b, f.t1)]);
    }
    quads.length_ = len;
    return quads;
}

/** A round section. */
export function round(r, sides = 8, x = 0, y = 0) {
    const pts = [];
    for (let i = 0; i < sides; i++) {
        const a = ((i + 0.5) / sides) * 2 * Math.PI - Math.PI / 2;
        pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
    return section(pts, { hard: 80 });
}

/** A rounded rectangle, half sizes w and h, corner r; its middle at (x, y). Starts at the bottom's middle. */
export function bar(w, h, r = 0, x = 0, y = 0, seg = 2) {
    if (!r) return section([[x, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h], [x - w, y - h]].map((p) => p), { hard: 20 });
    const pts = [[x, y - h]];
    for (const [cx, cy, a0] of [[w - r, r - h, -1], [w - r, h - r, 0], [r - w, h - r, 1], [r - w, r - h, 2]]) {
        for (let i = 0; i <= seg; i++) {
            const a = (a0 + i / seg) * Math.PI / 2;
            pts.push([x + cx + Math.cos(a) * r, y + cy + Math.sin(a) * r]);
        }
    }
    return section(pts, { hard: 50 });
}

/** Vertices and triangles of hardware, growing as pieces are added. */
export class Kit {
    constructor(n = 2048) {
        this.ware = parkware();
        this.nv = this.ni = 0;
        this.pos = new Float32Array(n * 3);
        this.nrm = new Float32Array(n * 3);
        this.uv = new Float32Array(n * 2);
        this.mat = new Uint8Array(n * 4);
        this.tint = new Uint8Array(n * 4);
        this.idx = new Uint32Array(n * 6);
        this.look();
    }

    /** Start over in the same arrays. */
    clear() {
        this.nv = this.ni = 0;
        return this;
    }

    _room(v, i) {
        const n = this.nv + v;
        if (this.pos.length < n * 3) {
            this.pos = grow(this.pos, n * 3); this.nrm = grow(this.nrm, n * 3); this.uv = grow(this.uv, n * 2);
            this.mat = grow(this.mat, n * 4); this.tint = grow(this.tint, n * 4);
        }
        this.idx = grow(this.idx, this.ni + i);
    }

    /**
     * What the next trims are: paint, roughness, metal, kind, occlusion, and
     * `lit`, how much light a tube beside it throws on it at night.
     */
    look({ tint = PAINT.white, rough = 0.42, metal = 0, kind = PLAIN, ao = 1, lit = 0 } = {}) {
        this._tint = [byte(Math.sqrt(tint[0])), byte(Math.sqrt(tint[1])), byte(Math.sqrt(tint[2])), byte(lit)];
        this._mat = [byte(rough), byte(metal), (kind + TRIM) * 8 + (this.soft ? 1 : 0), byte(ao)];
        return this;
    }

    /** While true, `look` and `brand` make what fades out close to the camera. */
    soft = false;

    /** The next vertices are a sponsor's print: `brand` 0 to 12, `piece` one of WORDMARK, LOCKUP, PATTERN, BADGE, DYED, FEATHER; `onSnow`: it lies on a sheet of SNOW. */
    brand(brand, piece = WORDMARK, { rough = 0.65, lit = 0, onSnow = false } = {}) {
        this._tint = [255, 255, 255, byte(lit)];
        this._mat = [byte(rough), brand + piece * 16 + (onSnow ? 128 : 0), (BRAND + TRIM) * 8 + (this.soft ? 1 : 0), 255];
        return this;
    }

    v(x, y, z, nx, ny, nz, u, w) {
        const i = this.nv++;
        const p = i * 3, q = i * 4;
        this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
        this.nrm[p] = nx; this.nrm[p + 1] = ny; this.nrm[p + 2] = nz;
        this.uv[i * 2] = u; this.uv[i * 2 + 1] = w;
        const m = this._mat, t = this._tint;
        this.mat[q] = m[0]; this.mat[q + 1] = m[1]; this.mat[q + 2] = m[2]; this.mat[q + 3] = m[3];
        this.tint[q] = t[0]; this.tint[q + 1] = t[1]; this.tint[q + 2] = t[2]; this.tint[q + 3] = t[3];
        return i;
    }

    tri(a, b, c) {
        this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
    }

    /** A strip's rows in the maps: [v0, v1, meters high]. */
    row(name) {
        return this.ware.meta.rows[name];
    }

    /**
     * Carry a section along a path [[x, y, z], ...], the strip `row` wrapped
     * round it: t = 0 of the section at the strip's foot. Its up stays as near
     * +y as it can, or `up`. Corners are mitered.
     */
    sweep(row, path, sec, { up = UP, u0 = 0, caps = true, v0 = 0, v1 = 1, long = this.ware.meta.long, scale = null } = {}) {
        const [r0, r1] = this.row(row), n = path.length;
        this._room(n * sec.length * 2 + (caps ? sec.length * 6 : 0), (n - 1) * sec.length * 6 + (caps ? sec.length * 6 : 0));
        const base = this.nv, w0 = r0 + (r1 - r0) * v0, dw = (r1 - r0) * (v1 - v0);
        let u = u0;
        for (let i = 0; i < n; i++) {
            const p = path[i], a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
            dir(D0, i ? a : p, i ? p : b);
            dir(D1, i < n - 1 ? p : a, i < n - 1 ? b : p);
            if (i) u += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) / long;
            const tx = D0[0] + D1[0], ty = D0[1] + D1[1], tz = D0[2] + D1[2], tl = Math.hypot(tx, ty, tz) || 1;
            const t = [tx / tl, ty / tl, tz / tl];
            // Side = up x along: to the right of the way it runs, seen from above.
            let sx = up[1] * t[2] - up[2] * t[1], sy = up[2] * t[0] - up[0] * t[2], sz = up[0] * t[1] - up[1] * t[0];
            const sl = Math.hypot(sx, sy, sz);
            if (sl < 1e-4) { sx = 1; sy = sz = 0; } else { sx /= sl; sy /= sl; sz /= sl; }
            const wx = t[1] * sz - t[2] * sy, wy = t[2] * sx - t[0] * sz, wz = t[0] * sy - t[1] * sx;
            // A bend stretches the section across it.
            const c = Math.sqrt(Math.max(0.2, (1 + D0[0] * D1[0] + D0[1] * D1[1] + D0[2] * D1[2]) / 2));
            let bx = D1[0] - D0[0], by = D1[1] - D0[1], bz = D1[2] - D0[2];
            const bl = Math.hypot(bx, by, bz), k = scale ? scale[i] : 1;
            const f = bl > 1e-6 ? 1 / c - 1 : 0;
            if (f) { bx /= bl; by /= bl; bz /= bl; }
            for (const q of sec) {
                for (const e of q) {
                    let x = (sx * e.x + wx * e.y) * k, y = (sy * e.x + wy * e.y) * k, z = (sz * e.x + wz * e.y) * k;
                    if (f) { const g = (x * bx + y * by + z * bz) * f; x += bx * g; y += by * g; z += bz * g; }
                    this.v(p[0] + x, p[1] + y, p[2] + z, sx * e.nx + wx * e.ny, sy * e.nx + wy * e.ny, sz * e.nx + wz * e.ny, u, w0 + dw * e.t);
                }
            }
        }
        const m = sec.length * 2;
        for (let i = 0; i < n - 1; i++) {
            for (let j = 0; j < m; j += 2) {
                const a = base + i * m + j, b = a + m;
                this.tri(a, a + 1, b); this.tri(b, a + 1, b + 1);
            }
        }
        if (caps) {
            for (const end of [0, n - 1]) {
                const s = end ? 1 : -1, first = base + end * m;
                dir(D0, path[end ? n - 2 : 0], path[end ? n - 1 : 1]);
                let cx = 0, cy = 0, cz = 0;
                for (let j = 0; j < m; j++) { const o = (first + j) * 3; cx += this.pos[o]; cy += this.pos[o + 1]; cz += this.pos[o + 2]; }
                const mid = this.v(cx / m, cy / m, cz / m, D0[0] * s, D0[1] * s, D0[2] * s, u, w0 + dw * 0.12);
                for (let j = 0; j < m; j += 2) {
                    const o = (first + j) * 3, q = o + 3;
                    const a = this.v(this.pos[o], this.pos[o + 1], this.pos[o + 2], D0[0] * s, D0[1] * s, D0[2] * s, u, w0 + dw * 0.12);
                    const b = this.v(this.pos[q], this.pos[q + 1], this.pos[q + 2], D0[0] * s, D0[1] * s, D0[2] * s, u + 0.01, w0 + dw * 0.12);
                    this.tri(mid, a, b);
                }
            }
        }
        return this;
    }

    /**
     * A sheet over a grid: `at(i, j, out)` writes x, y, z, nx, ny, nz, u, v for
     * column i of `nu` and row j of `nv`, with u, v already in the maps.
     */
    sheet(nu, nv, at) {
        this._room((nu + 1) * (nv + 1), nu * nv * 6);
        const base = this.nv, o = OUT;
        for (let j = 0; j <= nv; j++) {
            for (let i = 0; i <= nu; i++) {
                at(i, j, o);
                this.v(o[0], o[1], o[2], o[3], o[4], o[5], o[6], o[7]);
            }
        }
        for (let j = 0; j < nv; j++) {
            for (let i = 0; i < nu; i++) {
                const a = base + j * (nu + 1) + i, b = a + nu + 1;
                this.tri(a, a + 1, b); this.tri(b, a + 1, b + 1);
            }
        }
        return this;
    }

    /** A flat print from its corner `o` along `a` (its width) and `b` (its height, up), facing a x b. */
    print(name, o, a, b, { mirror = false, part = [0, 1] } = {}) {
        const [u0, v0, u1, v1] = this.ware.meta.prints[name];
        const n = cross(b, a), l = Math.hypot(...n);
        const U0 = u0 + (u1 - u0) * part[0], U1 = u0 + (u1 - u0) * part[1];
        this.sheet(1, 1, (i, j, q) => {
            for (let k = 0; k < 3; k++) { q[k] = o[k] + a[k] * i + b[k] * j; q[3 + k] = n[k] / l; }
            q[6] = (mirror ? 1 - i : i) ? U1 : U0; q[7] = j ? v1 : v0;
        });
        return this;
    }

    /**
     * A flat panel of a sponsor's cloth from its corner `o` along `a` (its width,
     * left to right as it is read) and `b` (its height, up), with a mark in its
     * middle as large as leaves `room` of the panel's height above and below.
     */
    panel(brand, piece, o, a, b, { room = 0.1, rough = 0.65, lit = 0, shift = 0 } = {}) {
        const n = cross(b, a), l = Math.hypot(...n), W = Math.hypot(...a), H = Math.hypot(...b);
        const h = Math.min(H * (1 - 2 * room), (W - 2 * room * H) / WIDE[piece]), w = h * WIDE[piece];
        this.brand(brand, piece, { rough, lit });
        return this.sheet(1, 1, (i, j, q) => {
            for (let k = 0; k < 3; k++) { q[k] = o[k] + a[k] * i + b[k] * j; q[3 + k] = n[k] / l; }
            q[6] = ((i - 0.5) * W) / w + 0.5; q[7] = ((j - 0.5) * H - shift) / h + 0.5;
        });
    }

    /**
     * Stand a piece at (x, y, z). `m`: nine numbers, its x, y and z axes in the
     * world (they may be stretched); none, or an angle about +y, for upright.
     * `kind`: make every lamp in it this kind.
     */
    put(name, x, y, z, m = 0, { tint = [1, 1, 1], kind = -1, lit = 0 } = {}) {
        const p = this.ware.parts[name];
        if (!p) throw new Error("no park piece " + name);
        const a = Array.isArray(m) ? m : spin(m);
        const n = p.position.length / 3, base = this.nv;
        this._room(n, p.index.length);
        // Normals go by the inverse of the stretch.
        const s0 = a[0] * a[0] + a[1] * a[1] + a[2] * a[2], s1 = a[3] * a[3] + a[4] * a[4] + a[5] * a[5], s2 = a[6] * a[6] + a[7] * a[7] + a[8] * a[8];
        const P = p.position, N = p.normal, U = p.uv, M = p.mat;
        this._tint = [byte(Math.sqrt(tint[0])), byte(Math.sqrt(tint[1])), byte(Math.sqrt(tint[2])), byte(lit)];
        for (let i = 0; i < n; i++) {
            const i3 = i * 3, i4 = i * 4;
            const px = P[i3], py = P[i3 + 1], pz = P[i3 + 2];
            const nx = N[i3] / s0, ny = N[i3 + 1] / s1, nz = N[i3 + 2] / s2;
            const X = a[0] * nx + a[3] * ny + a[6] * nz, Y = a[1] * nx + a[4] * ny + a[7] * nz, Z = a[2] * nx + a[5] * ny + a[8] * nz;
            const l = Math.hypot(X, Y, Z) || 1;
            const mm = this._mat;
            mm[0] = byte(M[i4]); mm[1] = byte(M[i4 + 1]); mm[2] = (kind >= 0 && M[i4 + 2] > 0.5 ? kind : Math.round(M[i4 + 2])) * 8; mm[3] = byte(M[i4 + 3]);
            this.v(x + a[0] * px + a[3] * py + a[6] * pz, y + a[1] * px + a[4] * py + a[7] * pz, z + a[2] * px + a[5] * py + a[8] * pz,
                X / l, Y / l, Z / l, U[i * 2], U[i * 2 + 1]);
        }
        for (let i = 0; i < p.index.length; i++) this.idx[this.ni++] = p.index[i] + base;
        return this.look();
    }

    /** Everything in another kit. */
    add(k) {
        this._room(k.nv, k.ni);
        const b = this.nv;
        this.pos.set(k.pos.subarray(0, k.nv * 3), b * 3);
        this.nrm.set(k.nrm.subarray(0, k.nv * 3), b * 3);
        this.uv.set(k.uv.subarray(0, k.nv * 2), b * 2);
        this.mat.set(k.mat.subarray(0, k.nv * 4), b * 4);
        this.tint.set(k.tint.subarray(0, k.nv * 4), b * 4);
        for (let i = 0; i < k.ni; i++) this.idx[this.ni + i] = k.idx[i] + b;
        this.nv += k.nv;
        this.ni += k.ni;
        return this;
    }

    /** Drop what is not used of the arrays, before keeping it. */
    trim() {
        const n = this.nv;
        this.pos = this.pos.slice(0, n * 3); this.nrm = this.nrm.slice(0, n * 3); this.uv = this.uv.slice(0, n * 2);
        this.mat = this.mat.slice(0, n * 4); this.tint = this.tint.slice(0, n * 4); this.idx = this.idx.slice(0, this.ni);
        return this;
    }
}

const UP = [0, 1, 0];
const D0 = [0, 0, 0], D1 = [0, 0, 0], OUT = new Float64Array(8);

function dir(o, a, b) {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.hypot(x, y, z) || 1;
    o[0] = x / l; o[1] = y / l; o[2] = z / l;
}

export function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Axes turned about +y by `a`: +z goes toward +x. */
export function spin(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [c, 0, -s, 0, 1, 0, s, 0, c];
}

/** Axes turned by `a` that lie along the snow at (x, z), with +y still plumb: for what is dug in. */
export function seat(y, x, z, a = 0, size = 1) {
    const m = spin(a), e = 0.4;
    const gx = (y(x + e, z) - y(x - e, z)) / (2 * e), gz = (y(x, z + e) - y(x, z - e)) / (2 * e);
    m[1] = m[0] * gx + m[2] * gz;
    m[7] = m[6] * gx + m[8] * gz;
    return size === 1 ? m : m.map((v) => v * size);
}

/** Axes with +z along `d` and +x level. */
export function aim(d) {
    let x = [d[2], 0, -d[0]], l = Math.hypot(x[0], x[2]);
    if (l < 1e-4) { x = [1, 0, 0]; l = 1; }
    x = [x[0] / l, 0, x[2] / l];
    const y = cross(d, x);
    return [...x, ...y, ...d];
}

const NOTHING = {
    nv: 3, ni: 3, pos: new Float32Array([0, -1e4, 0, 0, -1e4, 0, 0, -1e4, 0]), nrm: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
    uv: new Float32Array(6), mat: new Uint8Array(12), tint: new Uint8Array(12), idx: new Uint32Array([0, 1, 2]),
};
