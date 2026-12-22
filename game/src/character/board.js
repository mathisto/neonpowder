/**
 * The snowboard and its bindings: a model (art/gear/) placed under the
 * rider's feet each frame.
 *
 * The controller owns the board's attitude (`boardNormal`, `facing`, `edge`);
 * `update` turns that into a world matrix, and features may move the mesh
 * afterwards (a signature trick, a lost board). `fit` runs last: each binding
 * is strapped shut while an ankle stands in it and hangs open when none does.
 *
 * One mesh and one draw. The deck comes from the model's `deck` part and the
 * two bindings from its right one, the left mirrored, set where stance.js says
 * the boots are.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Matrix, Vector2, Vector3, Color3, Quaternion } from "@babylonjs/core/Maths/math";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { whenReady } from "../core/gpuUtil.js";
import { loadModel, loadMaps } from "../core/model.js";
import { gearMaterial, lightGear } from "./gearMaterial.js";
import { ALONG, SPLAY, BOOT_AHEAD, ANKLE_UP, SOLE } from "./stance.js";
import { B_FOOT_L, B_FOOT_R } from "./figure.js";

/** An ankle this close to its place is strapped in; past FAR the straps are fully open, m. */
const NEAR = 0.05, FAR = 0.13;
/** How fast straps open and close, 1/s. */
const STRAP_RATE = 9;
const SHARED = ["position", "slot", "extra", "openPos"];

/** Meters from each print vertex in to the deck's outline, for the light line, chips and snow. */
function insets(deck) {
    const p = deck.position, n = p.length / 3, out = new Float32Array(n), rim = [];
    // The outline, right side: the widest point at each station, nose to tail.
    const at = new Map();
    for (let i = 0; i < n; i++) {
        const z = Math.round(p[i * 3 + 2] * 5e3);
        if (!(at.get(z)?.[0] >= p[i * 3])) at.set(z, [p[i * 3], p[i * 3 + 2]]);
    }
    for (const q of [...at.values()].sort((a, b) => a[1] - b[1])) rim.push(q);
    for (let i = 0; i < n; i++) {
        if (deck.slot[i] > 1.5) continue;
        const x = Math.abs(p[i * 3]), z = p[i * 3 + 2];
        let best = 1;
        for (let k = 1; k < rim.length; k++) {
            const [ax, az] = rim[k - 1], dx = rim[k][0] - ax, dz = rim[k][1] - az;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
            best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
        }
        out[i] = best;
    }
    return out;
}

/** Deck and both bindings in one set of streams. */
function assemble({ deck, binding }) {
    const nd = deck.position.length / 3, nb = binding.position.length / 3, n = nd + nb * 2;
    const out = {
        position: new Float32Array(n * 3), normal: new Float32Array(n * 3), uv: new Float32Array(n * 2), slot: new Float32Array(n),
        extra: new Float32Array(n), openPos: new Float32Array(n * 3), openNrm: new Float32Array(n * 3),
    };
    const index = new Uint32Array(deck.index.length + binding.index.length * 2);
    out.position.set(deck.position); out.openPos.set(deck.position);
    out.normal.set(deck.normal); out.openNrm.set(deck.normal);
    out.uv.set(deck.uv); out.slot.set(deck.slot); out.extra.set(insets(deck));
    index.set(deck.index);
    for (let f = 0; f < 2; f++) {
        const side = f ? -1 : 1, from = nd + f * nb;
        // The boot's axes on the board: toes, and the outer side (toward the near tip).
        const tx = Math.cos(SPLAY), tz = Math.sin(SPLAY) * side, ox = -Math.sin(SPLAY), oz = Math.cos(SPLAY) * side;
        const cx = -tx * BOOT_AHEAD, cz = ALONG * side - tz * BOOT_AHEAD;
        const put = (src, dst, x, y, z) => {
            for (let i = 0; i < nb; i++) {
                const q = i * 3, o = (from + i) * 3;
                dst[o] = x + ox * src[q] + tx * src[q + 2];
                dst[o + 1] = y + src[q + 1];
                dst[o + 2] = z + oz * src[q] + tz * src[q + 2];
            }
        };
        put(binding.position, out.position, cx, SOLE, cz);
        put(binding.openPos, out.openPos, cx, SOLE, cz);
        put(binding.normal, out.normal, 0, 0, 0);
        put(binding.openNrm, out.openNrm, 0, 0, 0);
        out.uv.set(binding.uv, from * 2);
        out.slot.set(binding.slot, from);
        for (let i = 0; i < nb; i++) out.extra[from + i] = binding.strap[i] > 0.5 ? Math.round(binding.strap[i]) + f * 10 : 0;
        // Built as the right boot's: the left is its mirror image, wound the other way.
        for (let i = 0, o = deck.index.length + f * binding.index.length; i < binding.index.length; i += 3) {
            index[o + i] = from + binding.index[i];
            index[o + i + 1] = from + binding.index[i + (f ? 1 : 2)];
            index[o + i + 2] = from + binding.index[i + (f ? 2 : 1)];
        }
    }
    return { out, index };
}

const _m = new Matrix();
const _x = new Vector3();
const _y = new Vector3();
const _z = new Vector3();
const _t = new Vector3();

export class Board {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     * @param {import("./controller.js").CharacterController} rider
     */
    constructor(scene, sky, shadows, rider) {
        this.scene = scene;
        this.sky = sky;
        this.shadows = shadows;
        this.rider = rider;

        this.mesh = new Mesh("snowboard", scene);
        this.mesh.renderingGroupId = 1;
        this.mesh.alwaysSelectAsActiveMesh = true;
        this.mesh.doNotSyncBoundingInfo = true;
        this.mesh.rotationQuaternion = new Quaternion();

        this.material = gearMaterial("board", scene, sky, shadows, ["GEAR_DECK", "GEAR_STRAPS", "GEAR_MAP"]);
        this.material.backFaceCulling = true;
        // The light set into the board's outline, bright enough to bloom, and the
        // accent the bindings take their color from (features/goals/ dresses it).
        this.material.setColor3("edgeColor", new Color3(1.0, 0.17, 0.82));
        this.material.setFloat("edgeGlow", 2.8);
        this.material.setTexture("graphicTex", RawTexture.CreateRGBATexture(new Uint8Array(4), 1, 1, scene, false, false));
        this.mesh.material = this.material;

        /** How far each binding's straps hang open: nose, tail. */
        this.straps = new Vector2(0, 0);
        this._masked = [this.material];
        this.material.setVector2("strapsOpen", this.straps);
        shadows.registerCaster(this.mesh, (c) => this._passMaterial("gearDepth" + c, "gearDepth", "terrainDepth", "lightViewProjection", ["BOARD_CASCADE " + c]));
        this._model = Promise.all([loadModel("gear"), loadMaps("gear", scene)]);
        this._model.catch(() => {}); // reported by warmUp, which waits for it
    }

    _passMaterial(name, vertex, fragment, view, defines = []) {
        const m = new ShaderMaterial(name, this.scene, { vertex, fragment }, {
            attributes: SHARED, uniforms: ["world", view, "strapsOpen"], shaderLanguage: ShaderLanguage.WGSL, defines: ["GEAR_STRAPS", ...defines],
        });
        m.setVector2("strapsOpen", this.straps);
        this._masked.push(m);
        return m;
    }

    /** @param {import("../render/depthPass.js").DepthPass} depth */
    registerPrepass(depth) {
        this.prepassMat = this._passMaterial("boardPrepass", "gearPrepass", "prepass", "viewProjection");
        depth.registerCaster(this.mesh, this.prepassMat);
    }

    async warmUp() {
        const [model, map] = await this._model;
        const { out, index } = assemble(model.parts);
        for (const [k, v] of Object.entries(out)) this.mesh.setVerticesData(k, v, false, v.length / (out.position.length / 3));
        this.mesh.setIndices(index);
        this.material.setTexture("gearTex", map);
        for (const m of this._masked) await whenReady(m, m.name, [this.mesh, false]);
    }

    /**
     * Place the board under the rider and push lighting uniforms.
     * @param {Vector3} cameraPos
     */
    update(cameraPos) {
        const r = this.rider;
        const n = r.boardNormal;

        // Along-board axis: the travel facing, projected into the board plane.
        _z.set(Math.sin(r.facing), 0, Math.cos(r.facing));
        const d = Vector3.Dot(_z, n);
        _z.subtractInPlace(n.scale(d)).normalize();
        Vector3.CrossToRef(n, _z, _x).normalize();

        // Edge angle: roll the board about its long axis.
        const c = Math.cos(r.edge), s = Math.sin(r.edge);
        _y.set(n.x * c + _x.x * s, n.y * c + _x.y * s, n.z * c + _x.z * s);
        Vector3.CrossToRef(_y, _z, _x).normalize();
        // Riding switch the tail leads: rider and board have turned round together.
        if (r.switch) { _x.scaleInPlace(-1); _z.scaleInPlace(-1); }

        const p = r.position;
        const lift = r.boardLift;
        let bx = p.x + n.x * lift, by = p.y + n.y * lift, bz = p.z + n.z * lift;
        // Spins and flips: the same rigid rotation the figure gets.
        if (r.trickActive) {
            const m = r.trickMatrix, q = r.trickPivot;
            Vector3.TransformNormalToRef(_x, m, _x);
            Vector3.TransformNormalToRef(_y, m, _y);
            Vector3.TransformNormalToRef(_z, m, _z);
            Vector3.TransformNormalFromFloatsToRef(bx - q.x, by - q.y, bz - q.z, m, _t);
            bx = q.x + _t.x; by = q.y + _t.y; bz = q.z + _t.z;
        }
        Matrix.FromValuesToRef(
            _x.x, _x.y, _x.z, 0,
            _y.x, _y.y, _y.z, 0,
            _z.x, _z.y, _z.z, 0,
            0, 0, 0, 1,
            _m
        );
        Quaternion.FromRotationMatrixToRef(_m, this.mesh.rotationQuaternion);
        this.mesh.position.set(bx, by, bz);
        lightGear(this.material, cameraPos, this.sky, this.shadows);
    }

    /**
     * Straps, once the board and the bones are where they will be drawn.
     * @param {ArrayLike<number>} bones the figure's world matrices
     * @param {number} dt
     */
    fit(bones, dt) {
        const w = this.mesh.computeWorldMatrix(true).m, k = 1 - Math.exp(-STRAP_RATE * dt), y = SOLE + ANKLE_UP;
        for (let b = 0; b < 2; b++) {
            const side = b ? -1 : 1, x = -Math.cos(SPLAY) * BOOT_AHEAD, z = (ALONG - Math.sin(SPLAY) * BOOT_AHEAD) * side;
            const px = w[12] + w[0] * x + w[4] * y + w[8] * z, py = w[13] + w[1] * x + w[5] * y + w[9] * z, pz = w[14] + w[2] * x + w[6] * y + w[10] * z;
            let gap = 1;
            for (const o of [B_FOOT_L * 16, B_FOOT_R * 16]) gap = Math.min(gap, Math.hypot(bones[o + 12] - px, bones[o + 13] - py, bones[o + 14] - pz));
            const open = Math.max(0, Math.min(1, (gap - NEAR) / (FAR - NEAR))), key = b ? "y" : "x";
            this.straps[key] += (open - this.straps[key]) * k;
        }
        for (const m of this._masked) m.setVector2("strapsOpen", this.straps);
    }

    setVisible(v) {
        this.mesh.isVisible = v;
    }
}
