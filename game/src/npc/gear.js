/**
 * What the crowd rides and holds: snowboards with bindings, skis and poles.
 *
 * One thin-instanced mesh per kind, near and far (art/gear/), on the gear
 * material. Each frame the crowd's transform texture says where every rider's
 * board and poles are, so a replay that writes that texture moves these too.
 * Colors come from the rider's palette (gear, trim, jacket) and a hash of it
 * picks one of eight designs, drawn here as masks: the same rider always rides
 * the same board.
 */

import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { whenReady } from "../core/gpuUtil.js";
import { loadModel, modelMesh } from "../core/model.js";
import { gearMaterial, lightGear, fillMips } from "../character/gearMaterial.js";
import { SKI_HALF, SKI_LEAD } from "../character/stance.js";

/** Past this the light meshes are drawn, m. */
const FAR = 15;
const KINDS = ["board", "ski", "pole"];
/** Boards lent to people outside the crowd (net/crowdKit.js), at most: a full room. */
const LOANS = 8;
const DESIGNS = 8, TILE_W = 64, TILE_H = 512;

/**
 * The eight designs, side by side, nose up. Red is the share of the second
 * color, green of the light or dark one, blue of ink.
 */
function drawDesigns() {
    const c = document.createElement("canvas");
    c.width = TILE_W * DESIGNS;
    c.height = TILE_H;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.fillStyle = "#000";
    x.fillRect(0, 0, c.width, c.height);
    const A = "#000", B = "#f00", L = "#0f0", K = "#00f";
    const W = 64, H = 512;
    const poly = (col, ...p) => { x.fillStyle = col; x.beginPath(); for (let i = 0; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.closePath(); x.fill(); };
    const bar = (col, y, h) => { x.fillStyle = col; x.fillRect(0, y, W, h); };
    const disc = (col, u, v, r) => { x.fillStyle = col; x.beginPath(); x.arc(u, v, r, 0, 7); x.fill(); };
    const vee = (col, y, h, d) => poly(col, 0, y + d, W / 2, y, W, y + d, W, y + d + h, W / 2, y + h, 0, y + d + h);
    const draw = [
        // Fades and chevrons at both ends.
        () => { for (let i = 0; i < 4; i++) { vee(i % 2 ? L : B, 30 + i * 38, 24 - i * 4, 34); vee(i % 2 ? L : B, 330 + i * 38, 8 + i * 5, 34); } },
        // Two tone on a long slant with a light seam.
        () => { poly(B, 0, 300, W, 190, W, H, 0, H); poly(L, 0, 286, W, 176, W, 194, 0, 304); poly(K, 0, 316, W, 206, W, 212, 0, 322); },
        // Racing stripes off center.
        () => { x.fillStyle = L; x.fillRect(12, 0, 6, H); x.fillStyle = B; x.fillRect(22, 0, 16, H); x.fillStyle = K; x.fillRect(42, 0, 4, H); bar(A, 210, 92); },
        // A sun over ranges.
        () => { bar(B, 0, 300); disc(L, 32, 170, 25); poly(A, 0, 260, 18, 205, 30, 236, 46, 190, W, 250, W, H, 0, H); poly(K, 0, 330, 22, 276, 38, 312, 54, 282, W, 306, W, H, 0, H); poly(L, 46, 190, 52, 206, 46, 203, 42, 210, 40, 206); },
        // Blocks.
        () => { bar(B, 0, 120); bar(L, 120, 16); bar(K, 136, 90); bar(L, 300, 10); bar(B, 310, 80); bar(K, 420, 92); x.fillStyle = L; x.fillRect(0, 440, 32, 40); },
        // A bolt.
        () => { bar(K, 0, H); poly(B, 40, 0, 4, 236, 28, 224, 6, 512, 58, 200, 34, 212, W, 0); poly(L, 48, 0, 18, 214, 40, 202, 24, 400, 50, 212, 26, 224, 58, 0); },
        // Swells, each crest edged in light.
        () => { [[70, B, 16], [130, L, 12], [330, B, 20], [400, K, 14], [450, B, 14]].forEach(([v, col, amp], n) => { for (const [d, c] of [[-7, L], [0, col]]) { x.fillStyle = c; x.beginPath(); x.moveTo(0, v + d + 70); for (let u = 0; u <= W; u += 4) x.lineTo(u, v + d + amp * Math.sin(u * 0.098 + n * 1.7)); for (let u = W; u >= 0; u -= 4) x.lineTo(u, v + 34 + amp * Math.sin(u * 0.098 + n * 1.7 + 0.9)); x.closePath(); x.fill(); } }); },
        // Checkers fading to plain.
        () => { for (let j = 0; j < 32; j++) for (let i = 0; i < 4; i++) { const f = Math.abs(j - 15.5) / 15.5; if ((i + j) & 1 && f > 0.3) { x.fillStyle = f > 0.62 ? L : B; const q = 16 * Math.min(1, (f - 0.2) * 1.6); x.fillRect(i * 16 + 8 - q / 2, j * 16 + 8 - q / 2, q, q); } } },
    ];
    draw.forEach((f, i) => { x.save(); x.beginPath(); x.rect(i * W, 0, W, H); x.clip(); x.translate(i * W, 0); f(); x.restore(); });
    return new Uint8Array(x.getImageData(0, 0, c.width, c.height).data.buffer);
}

export class CrowdGear {
    /**
     * @param {import("./crowd.js").Crowd} crowd
     * @param {{ max: number, width: number, board: number, flags: number, pole: number }} at where the crowd's texture keeps things
     */
    constructor(crowd, at) {
        this.crowd = crowd;
        this.at = at;
        const { scene, sky, shadows } = crowd;
        this.material = gearMaterial("npcGear", scene, sky, shadows, ["GEAR_CROWD"]);
        this.material.backFaceCulling = false;
        const t = RawTexture.CreateRGBATexture(drawDesigns(), TILE_W * DESIGNS, TILE_H, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
        t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
        t.anisotropicFilteringLevel = 4;
        fillMips(t);
        this.material.setTexture("designTex", t);
        /** kind, "board" or "boardFar" and so on -> { mesh, m, a, b, n } */
        this.kinds = {};
        /** Boards carried by someone the crowd has no slot for. */
        this.loans = new Set();
        /** Triangles drawn this frame. */
        this.triangles = 0;
        this._model = loadModel("gear");
        this._model.catch(() => {}); // reported by warmUp, which waits for it
        this._passes = [];
    }

    /** @param {import("../render/depthPass.js").DepthPass} depth */
    registerPrepass(depth) { this.depth = depth; }

    async warmUp() {
        const { parts } = await this._model, scene = this.crowd.scene, passes = [];
        const pass = (name, vertex, fragment, view, defines = []) => {
            const m = new ShaderMaterial(name, scene, { vertex, fragment }, {
                attributes: ["position"], uniforms: ["world", view], shaderLanguage: ShaderLanguage.WGSL, defines,
            });
            m.backFaceCulling = false;
            passes.push(m);
            return m;
        };
        const pre = this.depth && pass("npcGearPrepass", "liftPrepass", "prepassMoving", "viewProjection");
        const dark = [0, 1].map((c) => pass("npcGearDepth" + c, "liftDepth", "terrainDepth", "lightViewProjection", ["BOARD_CASCADE " + c]));
        for (const kind of KINDS) {
            for (const far of ["", "Far"]) {
                const mesh = modelMesh("npcGear_" + kind + far, parts[kind + far], scene);
                const cap = kind === "board" ? this.at.max + LOANS : this.at.max * 2;
                const k = { mesh, m: new Float32Array(16 * cap), a: new Float32Array(4 * cap), b: new Float32Array(4 * cap), n: 0 };
                mesh.renderingGroupId = 1;
                mesh.alwaysSelectAsActiveMesh = true;
                mesh.doNotSyncBoundingInfo = true;
                mesh.isPickable = false;
                mesh.material = this.material;
                mesh.thinInstanceSetBuffer("matrix", k.m, 16, false);
                mesh.thinInstanceSetBuffer("gearA", k.a, 4, false);
                mesh.thinInstanceSetBuffer("gearB", k.b, 4, false);
                mesh.thinInstanceCount = 1;
                this.crowd.shadows.registerCaster(mesh, (c) => dark[c], 2);
                this.depth?.registerCaster(mesh, pre);
                this.kinds[kind + far] = k;
            }
        }
        const { mesh } = this.kinds.board;
        for (const m of [this.material, ...passes]) await whenReady(m, m.name, [mesh, true]);
        for (const k of Object.values(this.kinds)) k.mesh.isVisible = false;
    }

    _add(kind, far, w, from, stride, x, z, color, flip) {
        const k = this.kinds[kind + far], o = k.n * 16, q = k.n++ * 4, m = k.m;
        for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) m[o + c * 4 + i] = w[from + c * stride + i];
        for (let i = 0; i < 3; i++) {
            m[o + 12 + i] += m[o + i] * x + m[o + 8 + i] * z;
            if (flip) m[o + i] = -m[o + i];
        }
        k.a.set(color[0], q); k.b.set(color[1], q);
        k.b[q + 3] = KINDS.indexOf(kind);
    }

    /**
     * A board for a figure of its own, colored from `outfit` as a crowd rider's
     * would be. The borrower writes its world matrix to `m` and `visible`, and
     * calls `dispose`.
     * @param {number[][]} outfit npc/outfits.js
     */
    lend(outfit) {
        const l = { m: new Float32Array(16), visible: false, palette: null, dress: null, dispose: () => this.loans.delete(l) };
        l.dress = (o) => { l.palette = o.flatMap((c) => c.slice(0, 4)); };
        l.dress(outfit);
        if (this.loans.size < LOANS) this.loans.add(l);
        return l;
    }

    /** This frame's boards, skis and poles, from the crowd's texture. */
    update(cameraPos) {
        const { board, flags, pole, width, max } = this.at, w = this.crowd._tex, stride = width * 4;
        for (const n in this.kinds) this.kinds[n].n = 0;
        for (let s = 0; s < max; s++) {
            const row = s * 4 * stride;
            if (!(w[row + flags * 4 + 1] > 0.5)) continue;
            const b = row + board * 4, p = b + stride * 3;
            const far = Math.hypot(w[p] - cameraPos.x, w[p + 1] - cameraPos.y, w[p + 2] - cameraPos.z) > FAR ? "Far" : "";
            const c = this._colors(s);
            if (w[row + flags * 4] < 0.5) { this._add("board", far, w, b, stride, 0, 0, c, false); continue; }
            for (const e of [-1, 1]) {
                this._add("ski", far, w, b, stride, e * SKI_HALF, -e * SKI_LEAD, c, e < 0);
                this._add("pole", far, w, row + (pole + (e < 0 ? 0 : 1)) * 4, stride, 0, 0, c, false);
            }
        }
        for (const l of this.loans) {
            if (!l.visible) continue;
            const far = Math.hypot(l.m[12] - cameraPos.x, l.m[13] - cameraPos.y, l.m[14] - cameraPos.z) > FAR ? "Far" : "";
            this._add("board", far, l.m, 0, 4, 0, 0, this._colors(0, l.palette), false);
        }
        this.triangles = 0;
        for (const n in this.kinds) {
            const k = this.kinds[n];
            k.mesh.isVisible = this.crowd.visible && k.n > 0;
            if (!k.mesh.isVisible) continue;
            k.mesh.thinInstanceCount = k.n;
            for (const a of ["matrix", "gearA", "gearB"]) k.mesh.thinInstanceBufferUpdated(a);
            this.triangles += (k.n * k.mesh.getTotalIndices()) / 3;
        }
        lightGear(this.material, cameraPos, this.crowd.sky, this.crowd.shadows);
    }

    /** Slot `s`: [first color and design, second color], from its palette rows. */
    _colors(s, p = this.crowd._albedo) {
        const o = s * 32, at = (r) => [p[o + r * 4], p[o + r * 4 + 1], p[o + r * 4 + 2]];
        const a = at(6);
        // The second color: whichever of the trim and the jacket stands off the first the most.
        const off = (c) => Math.abs(c[0] - a[0]) + Math.abs(c[1] - a[1]) + Math.abs(c[2] - a[2]);
        const t = at(5), j = at(0), b = off(t) > off(j) ? t : j;
        const h = Math.abs(Math.sin(a[0] * 127.1 + a[2] * 311.7 + j[0] * 74.7 + j[1] * 269.5 + t[2] * 183.3 + at(7)[1] * 97.3) * 43758.5453);
        _pair[0][0] = a[0]; _pair[0][1] = a[1]; _pair[0][2] = a[2]; _pair[0][3] = Math.floor((h % 1) * DESIGNS);
        _pair[1][0] = b[0]; _pair[1][1] = b[1]; _pair[1][2] = b[2];
        return _pair;
    }
}
const _pair = [[0, 0, 0, 0], [0, 0, 0, 0]];
