/**
 * People aboard the machines, on the chairs, in the cabins and at the controls,
 * and the crowd at the rail jam (features/rivals/backRows.js).
 *
 * Each load (loads.js) is posed once behind the loading screen, from the same
 * clothes as the crowd (crowd.npm) and the same boards and skis (gear.npm),
 * and is then a plain model for a `Hardware` set: thin instances at three
 * levels. The third is the second with its vertices gathered on a coarse grid.
 *
 * The instances' `tag` is (whose outfit the first person wears, a phase).
 * Twenty outfits go round, so one load is dressed in twenty ways. In the main
 * pass heads turn, legs swing and paired jam gestures blend on the GPU. The
 * shadow and depth shaders use the identical deformation.
 */

import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";

import { SPELL_LIGHT_UNIFORMS } from "../../spells/spellLights.js";
import { loadMaps, loadModel } from "../../core/model.js";
import { addCenters } from "../../character/build.js";
import { SLOT, SURFACE } from "../../character/palette.js";
import { B_HEAD, B_HOOD, B_THIGH_L, B_THIGH_R, B_UPPER_R } from "../../character/figure.js";
import { assemble, fullOutfit, lookCode, PATTERNS } from "../../npc/wardrobe.js";
import { brandOf, hillOutfit } from "../../npc/sponsored.js";
import { bindSheet, registerWorn } from "../../character/worn.js";
import { basis, bend, solve } from "./poses.js";
import { LOADS } from "./loads.js";
import { gesturePose } from "./gestures.js";
import motion from "./peopleMotion.wgsl?raw";
import depthVert from "./peopleDepth.vertex.wgsl?raw";
import vert from "./people.vertex.wgsl?raw";
import frag from "./people.fragment.wgsl?raw";

/** Outfits going round; the shader has the same number. */
export const OUTFITS = 20;
/** Grid of the far level, m. */
const CELL = 0.16;

/** What a board or a ski is made of (gear.npm's slots), in the clothes' slots. */
const GEAR_SLOT = [SLOT.GEAR, SLOT.GEAR, SLOT.LEATHER, SLOT.METAL, SLOT.LEATHER, SLOT.LEATHER, SLOT.METAL, SLOT.TRIM, SLOT.LEATHER, SLOT.LEATHER, SLOT.LINING];
/** A texel of the clothes' maps with no relief and full light. */
const FLAT = 0.984;
/** `who.z` of a vertex of a board, and of a ski: its bind position is a place on it. */
const IS_BOARD = 2, IS_SKI = 3;

export class People {
    /** @param {{ scene: any, sky: any, shadows: any }} game */
    constructor({ scene, sky, shadows }) {
        ShaderStore.ShadersStoreWGSL.peopleVertexShader = vert;
        ShaderStore.IncludesShadersStoreWGSL.peopleMotion = motion;
        ShaderStore.ShadersStoreWGSL.peopleMotionDepthVertexShader = depthVert;
        ShaderStore.ShadersStoreWGSL.peoplePixelShader = frag;
        registerWorn();
        this.scene = scene;
        this.shadows = shadows;
        this._motionMats = [];
        this._depthMats = new Map();
        this._heldGestures = new Map();
        this.energy = 0;
        this.time = 0;
        const m = this.material = new ShaderMaterial("people", scene, { vertex: "people", fragment: "people" }, {
            attributes: ["position", "normal", "uv", "who", "bind", "idle", "gesture", "gestureNormal", "tag"],
            uniforms: [
                "world", "viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR", "ambientIntensity",
                "cascadeMatrices", "cascadeSplits", "cascadeParams", "shadowTexel", "shadowSoftness", "shadowBias",
                "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                "glow", "time", "gestureEnergy", "pattern", "matAlbedo", "matParams", ...SPELL_LIGHT_UNIFORMS,
            ],
            samplers: ["skyLUT", "cascade0", "cascade1", "cascade2", "detailTex", "brandTex"],
            shaderLanguage: ShaderLanguage.WGSL,
        });
        m.backFaceCulling = false;
        m.setTexture("skyLUT", sky.lut);
        shadows.maps.forEach((t, i) => m.setTexture("cascade" + i, t));
        bindSheet(m, "brandTex", "marks");
        m.setFloat("glow", 0);
        m.setFloat("time", 0);
        m.setFloat("gestureEnergy", 0);
        m.setFloat("shadowSoftness", 1.4);
        m.setFloat("shadowBias", 0.012);
        const albedo = new Float32Array(OUTFITS * 16 * 4), pattern = new Float32Array(OUTFITS * 4);
        for (let i = 0; i < OUTFITS; i++) {
            const o = hillOutfit(7001 + i * 37), ski = hillOutfit(7001 + i * 37, "ski");
            // As the crowd's: everyone's first eight rows, then everyone's other eight.
            fullOutfit(o).forEach((c, k) => albedo.set(c.slice(0, 4), ((k < 8 ? i * 8 + k : (OUTFITS + i) * 8 + k - 8)) * 4));
            // The pattern, then whose name is on the jacket, on a board and on skis: which of those they have, the load says.
            pattern.set([Math.max(0, PATTERNS.indexOf(o.look.pattern)), o.brand ?? -1, brandOf(o.deck), brandOf(ski.deck)], i * 4);
        }
        m.setArray4("matAlbedo", albedo);
        m.setArray4("pattern", pattern);
        m.setArray4("matParams", new Float32Array(SURFACE.flat()));
    }

    async load() {
        const [crowd, gear, maps] = await Promise.all([loadModel("crowd"), loadModel("gear"), loadMaps("crowd", this.scene)]);
        for (const p of Object.values(crowd.parts)) if (!p.center) addCenters(p);
        this.material.setTexture("detailTex", maps);
        this._models = { crowd, gear };
    }

    /** A load at one level, as streams for a mesh: `q0a.1`. */
    async part(name) {
        await (this._ready ||= this.load());
        const [load, level] = name.split(".");
        return build(this._models, LOADS[load], Number(level), load);
    }

    /** Shared deformation in beauty, shadows and the linear-depth prepass. */
    _motionDepth(key, matrix, fragment, defines) {
        if (!this._depthMats.has(key)) {
            const m = new ShaderMaterial("people_" + key, this.scene, { vertex: "peopleMotionDepth", fragment }, {
                attributes: ["position", "idle", "gesture", "tag", "who"],
                uniforms: ["world", matrix, "time", "gestureEnergy"],
                shaderLanguage: ShaderLanguage.WGSL, defines,
            });
            m.backFaceCulling = false;
            m.setFloat("time", this.time);
            m.setFloat("gestureEnergy", this.energy);
            this._depthMats.set(key, m);
            this._motionMats.push(m);
        }
        return this._depthMats.get(key);
    }

    shadow(c) { return this._motionDepth("shadow" + c, "lightViewProjection", "terrainDepth", ["PEOPLE_SHADOW", "BOARD_CASCADE " + c]); }
    prepass(moving) { return this._motionDepth("pre" + moving, "viewProjection", moving ? "prepassMoving" : "prepass", []); }

    syncMotion(time, energy = this.energy) {
        this.time = time;
        this.energy = Math.min(1, Math.max(0, energy));
        this.material.setFloat("time", time);
        this.material.setFloat("gestureEnergy", this.energy);
        for (const m of this._motionMats) {
            m.setFloat("time", time);
            m.setFloat("gestureEnergy", this.energy);
        }
    }

    heldGesture(name) {
        if (!this._heldGestures.has(name)) {
            const p = LOADS[name][0], g = gesturePose(name, p.pose);
            let value = null;
            if (g) {
                const a = solve(p.pose), b = solve(g.pose), at = (B_UPPER_R + 2) * 16 + 12;
                value = { mode: g.mode, delta: [0, 1, 2].map(i => (b.world[at + i] - a.world[at + i]) * (p.look.height || 1)) };
            }
            this._heldGestures.set(name, value);
        }
        return this._heldGestures.get(name);
    }

    /**
     * A set of a load on some machine's `Hardware`, drawn at each level to these distances.
     * Whoever is indoors stands in the machine's own shadow and casts none.
     * @param {import("../hardware/hardware.js").Hardware} hardware @param {string} load @param {number[]} far @param {number} cap
     */
    on(hardware, load, far, cap, o = {}) {
        return hardware.set(far.map((d, i) => [`${load}.${i}`, d]), cap, { shadow: !LOADS[load][0].indoors, ...o, skin: this });
    }
}

/** Streams of everyone in a load. */
export function build({ crowd, gear }, people, level, loadName = "") {
    const out = { position: [], normal: [], uv: [], who: [], bind: [], idle: [], gesture: [], gestureNormal: [], index: [] };
    people.forEach((p, i) => {
        // Things without anyone on them: boards and skis in a rack.
        if (p.things) {
            for (const g of p.things) addGear(out, gear.parts[g.part + (level ? "Far" : "")], g.m, i, null, g.part === "ski");
            return;
        }
        const k = solve(p.pose), st = assemble(crowd, lookCode(p.look, p.gear === "ski" ? "ski" : "board"), level ? 1 : 0);
        const { pos, nrm } = bend(st, k.skin), base = out.position.length / 3, n = st.count;
        const g = gesturePose(loadName, p.pose), alternate = g ? bend(st, solve(g.pose).skin) : null;
        for (let v = 0; v < n; v++) {
            let head = 0, leg = 0, arm = 0;
            for (let b = 0; b < 4; b++) {
                const j = st.bi[v * 4 + b], w = st.bw[v * 4 + b];
                if (j === B_HEAD || j === B_HOOD) head += w;
                if (j === B_THIGH_L + 1 || j === B_THIGH_L + 2 || j === B_THIGH_R + 1 || j === B_THIGH_R + 2) leg += w;
                if (j >= 6 && j <= 11) arm += w;
            }
            out.uv.push(st.uv[v * 2], st.uv[v * 2 + 1]);
            out.who.push(st.slot[v], i, Math.min(1, arm), p.indoors ? 1 : 0);
            const lens = st.slot[v] === SLOT.LENS ? st.center : st.pos;
            out.bind.push(lens[v * 3], lens[v * 3 + 1], lens[v * 3 + 2]);
            idle(out.idle, pos, v, k, head, p.gear === "none" ? 0 : leg);
            for (let a = 0; a < 3; a++) {
                out.gesture.push(alternate ? alternate.pos[v * 3 + a] - pos[v * 3 + a] : 0);
                out.gestureNormal.push(alternate ? alternate.nrm[v * 3 + a] - nrm[v * 3 + a] : 0);
            }
            out.gesture.push(g?.mode || 0);
        }
        for (const v of pos) out.position.push(v);
        for (const v of nrm) out.normal.push(v);
        for (const v of st.idx) out.index.push(base + v);
        if (level === 2) gather(out, base);
        for (const g of k.gear) addGear(out, gear.parts[g.part + (level ? "Far" : "")], g.m, i, k, g.part === "ski");
        place(out, base, p, k);
    });
    const streams = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, k === "index" ? new Uint32Array(v) : new Float32Array(v)]));
    // WebGPU guarantees only eight vertex buffers, independently of its higher
    // attribute limit. Keep all three motion attributes in one physical buffer.
    const count = streams.position.length / 3, packed = new Float32Array(count * 11);
    for (let i = 0; i < count; i++) {
        packed.set(streams.idle.subarray(i * 4, i * 4 + 4), i * 11);
        packed.set(streams.gesture.subarray(i * 4, i * 4 + 4), i * 11 + 4);
        packed.set(streams.gestureNormal.subarray(i * 3, i * 3 + 3), i * 11 + 8);
    }
    delete streams.idle;
    delete streams.gesture;
    delete streams.gestureNormal;
    streams.motion = packed;
    return streams;
}

/** How a vertex moves as the head turns about the neck, or as the legs swing about the knees. */
function idle(out, pos, v, k, head, leg) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    if (leg > head) out.push(0, -(z - k.knee[2]) * leg, (y - k.knee[1]) * leg, 1);
    else out.push((z - k.neck[2]) * head, 0, -(x - k.neck[0]) * head, 0);
}

function addGear(out, part, m, i, k, ski) {
    const base = out.position.length / 3, { position: p, normal: n, slot, index } = part;
    // One of a pair may be the other's mirror image: across is then the other way, or a name on it would read backward.
    const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
    for (let v = 0; v < p.length / 3; v++) {
        const at = [0, 1, 2].map((r) => m[r] * p[v * 3] + m[4 + r] * p[v * 3 + 1] + m[8 + r] * p[v * 3 + 2] + m[12 + r]);
        out.position.push(...at);
        for (let r = 0; r < 3; r++) out.normal.push(m[r] * n[v * 3] + m[4 + r] * n[v * 3 + 1] + m[8 + r] * n[v * 3 + 2]);
        out.uv.push(FLAT, FLAT);
        out.who.push(GEAR_SLOT[slot[v]] ?? SLOT.LEATHER, i, ski ? IS_SKI : IS_BOARD, 0);
        // Along and across for the design; the base is told from the top by its height.
        out.bind.push(det < 0 ? -p[v * 3] : p[v * 3], slot[v] === 1 ? 1 : 0, p[v * 3 + 2]);
        out.gesture.push(0, 0, 0, 0);
        out.gestureNormal.push(0, 0, 0);
        if (k) idle(out.idle, at, 0, k, 0, 1);
        else out.idle.push(0, 0, 0, 0);
    }
    for (const v of index) out.index.push(base + v);
}

/** Gather the vertices from `base` on to a coarse grid: one place a cell, one vertex a cell and slot. */
function gather(out, base) {
    const n = out.position.length / 3, cells = new Map(), made = new Map(), of = new Int32Array(n - base), got = [];
    for (let v = base; v < n; v++) {
        const key = [0, 1, 2].map((r) => Math.round(out.position[v * 3 + r] / CELL)).join();
        if (!cells.has(key)) cells.set(key, { p: [0, 0, 0], n: 0 });
        const c = cells.get(key);
        for (let r = 0; r < 3; r++) c.p[r] += out.position[v * 3 + r];
        c.n++;
        const id = key + ":" + out.who[v * 4];
        if (!made.has(id)) { made.set(id, got.length); got.push({ c, v, nrm: [0, 0, 0] }); }
        const g = (of[v - base] = made.get(id));
        for (let r = 0; r < 3; r++) got[g].nrm[r] += out.normal[v * 3 + r];
    }
    const keep = {};
    for (const [k, size] of [["uv", 2], ["who", 4], ["bind", 3], ["idle", 4], ["gesture", 4], ["gestureNormal", 3]]) {
        keep[k] = got.flatMap(({ v }) => out[k].slice(v * size, v * size + size));
        out[k].length = base * size;
    }
    out.position.length = out.normal.length = base * 3;
    for (const { c, nrm } of got) {
        const l = Math.hypot(...nrm) || 1;
        out.position.push(...c.p.map((q) => q / c.n));
        out.normal.push(...nrm.map((q) => q / l));
    }
    for (const k in keep) for (const q of keep[k]) out[k].push(q);
    const from = out.index.findIndex((q) => q >= base), tri = out.index.splice(from), seen = new Set();
    for (let t = 0; t < tri.length; t += 3) {
        const g = [0, 1, 2].map((r) => of[tri[t + r] - base]);
        const c = g.map((q) => got[q].c);
        if (c[0] === c[1] || c[1] === c[2] || c[0] === c[2]) continue;
        const id = [...g].sort((a, b) => a - b).join();
        if (seen.has(id)) continue;
        seen.add(id);
        out.index.push(...g.map((q) => q + base));
    }
}

/** From the person's own frame to the machine's, at their size. */
function place(out, base, p, k) {
    const [X, , Z] = basis([p.yaw || 0]), s = p.look.height || 1;
    // Sized about the seat, or the soles of someone standing.
    const o = p.yaw === undefined ? [k.world[12], k.world[13], k.world[14]] : [0, 0, 0];
    for (let v = base; v < out.position.length / 3; v++) {
        const q = [0, 1, 2].map((r) => o[r] + (out.position[v * 3 + r] - o[r]) * s), e = v * 4;
        for (let r = 0; r < 3; r++) out.position[v * 3 + r] = X[r] * q[0] + (r === 1 ? q[1] : 0) + Z[r] * q[2] + p.at[r];
        for (const [a, at] of [[out.normal, v * 3], [out.idle, e], [out.gesture, e], [out.gestureNormal, v * 3]]) {
            const [x, y, z] = [a[at], a[at + 1], a[at + 2]];
            const scale = a === out.gesture ? s : 1;
            for (let r = 0; r < 3; r++) a[at + r] = (X[r] * x + (r === 1 ? y : 0) + Z[r] * z) * scale;
        }
    }
}
