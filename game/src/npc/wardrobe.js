/**
 * What other people wear, put together from pieces.
 *
 * `crowd.npm` (art/rider/build.py) holds jackets, pants, hats, boots and the
 * rest at two levels of detail, all fitted to the one skeleton and drawn from
 * one page of maps. A **look** picks one of each; its code is a small integer,
 * so it can sit in the crowd's texture and come back out of a replay.
 *
 * `assemble` gives one rider's streams, `pack` writes them in the crowd's
 * vertex format: 36 bytes, every number normalized, for one shared buffer.
 */

import { Buffer, VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Constants } from "@babylonjs/core/Engines/constants";
import { SLOT, PALETTE } from "../character/palette.js";

export const HATS = ["helmet", "beanie", "hood", "hair"];
export const TOPS = ["shell", "puffer", "vest"];
export const LEGS = ["baggy", "slim"];
export const PATTERNS = ["yoke", "plain", "halves", "sleeves", "band", "diagonal", "stripes", "camo", "plaid", "blocks"];

/** Bytes a vertex. */
export const STRIDE = 36;
/** Where in a vertex its rider's number is. */
export const SLOT_BYTE = 33;
/** Meters at full scale of the packed positions. */
const REACH = 2.2;
/** A texel of the crowd's page with no relief and full light. */
const FLAT = [0.984, 0.984];

/**
 * @typedef {{ hat?: string, top?: string, legs?: string, pack?: number, build?: number, height?: number, pattern?: string }} Look
 * build: -1 slight, 0, 1 broad. height: scale on the whole rider, about 0.93 to 1.06.
 */

/** @param {Look} look @param {"board"|"ski"} gear */
export function lookCode(look, gear) {
    const at = (list, k) => Math.max(0, list.indexOf(k));
    return at(HATS, look.hat) | (at(TOPS, look.top) << 2) | (at(LEGS, look.legs) << 4) | ((look.pack ? 1 : 0) << 5)
        | ((Math.round(look.build || 0) + 1) << 6) | ((gear === "ski" ? 1 : 0) << 8);
}

/** The pieces a code stands for. */
export function piecesOf(code) {
    const hat = HATS[code & 3], top = TOPS[(code >> 2) & 3], ski = (code >> 8) & 1;
    const out = [top === "shell" ? "jacket" : top, "pants", ski ? "skiboot" : "boot", "glove", "gaiter"];
    // Under a helmet nothing of the head shows; the goggles' strap lies on whatever is up there.
    if (hat === "helmet") out.push("goggles");
    else out.push("goggles_soft", "skull");
    if (hat === "hood") out.push("hoodup");
    else out.push(hat, "hood");
    if ((code >> 5) & 1) out.push("pack");
    return out;
}

/**
 * Sixteen rows of [r, g, b, roughness] from the eight an outfit has always had.
 * @param {any} o an outfit; rows past the eighth win over what would be derived
 */
export function fullOutfit(o) {
    const dim = (c, k, r) => [c[0] * k, c[1] * k, c[2] * k, r];
    const lens = [[0.95, 0.13, 0.62], [0.95, 0.36, 0.05], [0.10, 0.75, 0.55], [0.12, 0.35, 0.95], [0.80, 0.62, 0.10], [0.55, 0.56, 0.60]];
    // Any number that differs from outfit to outfit and never changes for one.
    const n = Math.floor((o[0][0] * 71 + o[7][2] * 503 + o[5][1] * 37 + o[4][0] * 211) * 10);
    const base = [
        [...lens[n % lens.length], 0.1], [...o[5].slice(0, 3), 0.6], n % 3 ? PALETTE[SLOT.SOLE] : [0.03, 0.03, 0.032, 0.7], PALETTE[SLOT.TAPE],
        n % 2 ? dim(o[1], 1, 0.3) : [0.025, 0.025, 0.028, 0.3], PALETTE[SLOT.METAL],
        [[0.03, 0.016, 0.01, 0.5], [0.11, 0.05, 0.02, 0.5], [0.3, 0.17, 0.06, 0.5], [0.16, 0.035, 0.012, 0.5]][n % 4], n % 2 ? [0.04, 0.04, 0.045, 0.62] : dim(o[5], 0.5, 0.62),
    ];
    return base.reduce((rows, row, i) => { rows.push(o[8 + i] || row); return rows; }, o.slice(0, 8));
}

/** Growing arrays for one rider. */
export class Streams {
    constructor() {
        this.pos = []; this.nrm = []; this.uv = []; this.center = []; this.slot = [];
        this.bi = []; this.bw = []; this.sway = []; this.idx = [];
    }
    get count() { return this.pos.length / 3; }
    /** A vertex of something rigid: one bone, no relief. */
    vert(x, y, z, nx, ny, nz, mat, bone) {
        this.pos.push(x, y, z);
        this.nrm.push(nx, ny, nz);
        this.uv.push(FLAT[0], FLAT[1]);
        this.center.push(0, 0, 0);
        this.slot.push(mat);
        this.bi.push(bone, 0, 0, 0);
        this.bw.push(1, 0, 0, 0);
        this.sway.push(0, 0);
        return this.count - 1;
    }
}

/**
 * One rider's clothes and body in the bind pose.
 * @param {{ parts: Record<string, any> }} model crowd.npm
 * @param {number} code
 * @param {number} lod 0 near, 1 far
 */
export function assemble(model, code, lod, out = new Streams(), names = piecesOf(code)) {
    const slim = (code >> 4) & 1, build = ((code >> 6) & 3) - 1;
    for (const name of names) {
        const p = model.parts[name + lod];
        if (!p) continue;
        const base = out.count, n = p.position.length / 3;
        const cloth = name === "jacket" || name === "puffer" || name === "vest" || name === "pants";
        for (let i = 0; i < n; i++) {
            let x = p.position[i * 3], y = p.position[i * 3 + 1], z = p.position[i * 3 + 2];
            if (cloth && build) {
                x += p.normal[i * 3] * 0.011 * build;
                z += p.normal[i * 3 + 2] * 0.013 * build;
            }
            if (slim && name === "pants") {
                // Toward the leg's own axis, from the hip down.
                const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
                // The last of the leg has a boot in it.
                const k = 1 - 0.23 * ease((0.86 - y) / 0.2) + 0.14 * ease((0.38 - y) / 0.14), c = Math.sign(x) * 0.1;
                x = c + (x - c) * k;
                z *= k;
            }
            out.pos.push(x, y, z);
        }
        for (const [k, s] of [["nrm", "normal"], ["uv", "uv"], ["center", "center"], ["slot", "slot"], ["bi", "boneIdx"], ["bw", "boneWt"], ["sway", "sway"]]) {
            const a = p[s], o = out[k];
            for (let i = 0; i < a.length; i++) o.push(a[i]);
        }
        for (let i = 0; i < p.index.length; i++) out.idx.push(base + p.index[i]);
    }
    return out;
}

/** Write streams at vertex `at` of a buffer, for rider `slot`. */
export function pack(s, view, at, slot) {
    const S = (v) => Math.max(-32767, Math.min(32767, Math.round(v * 32767)));
    const n = s.count;
    for (let i = 0; i < n; i++) {
        const o = (at + i) * STRIDE;
        for (let k = 0; k < 3; k++) {
            view.setInt16(o + k * 2, S(s.pos[i * 3 + k] / REACH), true);
            view.setInt16(o + 8 + k * 2, S(s.center[i * 3 + k] / REACH), true);
            view.setInt8(o + 16 + k, Math.round(Math.max(-1, Math.min(1, s.nrm[i * 3 + k])) * 127));
        }
        let arm = 0;
        for (let k = 0; k < 4; k++) {
            const b = s.bi[i * 4 + k], w = s.bw[i * 4 + k];
            view.setUint8(o + 24 + k, b);
            view.setUint8(o + 28 + k, Math.round(w * 255));
            if (b >= 6 && b <= 11) arm += w;
        }
        view.setInt16(o + 14, S(s.sway[i * 2 + 1]), true);
        view.setUint16(o + 20, Math.round(s.uv[i * 2] * 65535), true);
        view.setUint16(o + 22, Math.round(s.uv[i * 2 + 1] * 65535), true);
        view.setUint8(o + 32, s.slot[i]);
        view.setUint8(o + SLOT_BYTE, slot);
        view.setUint8(o + 34, Math.round(Math.min(1, arm) * 255));
        view.setUint8(o + 35, 0);
    }
}

// Bake the small set of distinct garment shapes once at load time. Combining
// a new rider then costs byte copies and index offsets, even on the first
// encounter. A slot is only read by the GPU after updateDirectly copies it.
export function prepareWardrobe(model, capacity) {
    const cache = new Map();
    const layouts = Array.from({length:512}, (_,code) => [0,1].map(lod=>{
        let length = 0;
        const parts = [];
        for (const name of piecesOf(code)) {
            const mesh = model.parts[name+lod];
            if (!mesh) continue;
            const cloth = ["pants","jacket","vest","puffer"].includes(name);
            const shape = code & (name === "pants" ? 208 : cloth ? 192 : 0);
            const key = name+lod+":"+shape;
            if (!cache.has(key)) {
                const s = assemble(model,code,lod,undefined,[name]);
                const bytes = new Uint8Array(s.count*STRIDE);
                pack(s,new DataView(bytes.buffer),0,0);
                cache.set(key,{bytes,idx:mesh.index,count:s.count});
            }
            parts.push(cache.get(key));
            length += mesh.index.length;
        }
        return {parts,length};
    }));
    return {
        bytes:new Uint8Array(capacity*STRIDE),
        packedBytes:[...cache.values()].reduce((n,p)=>n+p.bytes.length,0),
        write(code,slot,base,lists) {
            let count=0;
            for (let lod=0;lod<2;lod++) {
                const {parts,length}=layouts[code & 511][lod];
                if (lists[lod]?.length!==length) lists[lod]=new Uint32Array(length);
                const list=lists[lod];
                let at=0;
                for (const part of parts) {
                    this.bytes.set(part.bytes,count*STRIDE);
                    for(let i=0;i<part.idx.length;i++) list[at++]=base+count+part.idx[i];
                    count+=part.count;
                }
            }
            for (let i=SLOT_BYTE;i<count*STRIDE;i+=STRIDE) this.bytes[i]=slot;
            this.count=count;
            return this;
        },
    };
}

/** Streams of the packed format, for a material's attribute list. */
export const CROWD_STREAMS = ["position", "center", "normal", "uv", "boneIdx", "boneWt", "npc"];

/** Hang the packed format on a mesh. Returns the buffer, for later writes. */
export function bindPacked(mesh, bytes, vertices) {
    const C = Constants, eng = mesh.getScene().getEngine();
    const buf = new Buffer(eng, bytes, true, STRIDE, false, false, true);
    const kinds = {
        position: [0, 4, C.SHORT, true], center: [8, 4, C.SHORT, true], normal: [16, 4, C.BYTE, true], uv: [20, 2, C.UNSIGNED_SHORT, true],
        boneIdx: [24, 4, C.UNSIGNED_BYTE, true], boneWt: [28, 4, C.UNSIGNED_BYTE, true], npc: [32, 4, C.UNSIGNED_BYTE, true],
    };
    for (const [kind, [at, size, type, norm]] of Object.entries(kinds)) {
        mesh.setVerticesBuffer(new VertexBuffer(eng, buf, kind === "uv" ? VertexBuffer.UVKind : kind, true, false, STRIDE, false, at, size, type, norm, true), false, vertices);
    }
    return buf;
}
