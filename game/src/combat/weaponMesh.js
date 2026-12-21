/**
 * Weapons in riders' hands, and snowballs in flight: one thin-instanced mesh
 * per kind on the chairlifts' material, so they are lit, fogged and shadowed
 * like the lift steel, and their neon strips glow cyan at night with the
 * cable LEDs (vertex alpha 1 is that glow mask; see lift.fragment.wgsl).
 *
 * Each weapon hangs from the right hand: the grip 7 cm down the hand, the
 * shaft along the hand's direction tipped up a little, as if held like a bat.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import "@babylonjs/core/Meshes/thinInstanceMesh";

import { S } from "../core/settings.js";
import { whenReady } from "../core/gpuUtil.js";
import { B_HAND_R } from "../character/figure.js";
import { geo, aabb, tube, apply } from "../world/lifts.js";

/** Instances per kind. */
const CAP = 24;
const STEEL = [0.55, 0.58, 0.62];
const DARK = [0.06, 0.06, 0.08];
const CYAN = [0.1, 0.9, 1.0];
const ORANGE = [1.0, 0.36, 0.08];
const MAGENTA = [1.0, 0.1, 0.62];
const SNOW = [0.92, 0.94, 0.98];

/** Geometry by weapon id (1 pole, 2 chain, 3 shovel), local +Y up the shaft from the grip. */
const SHAPES = {
    1: () => {
        const g = geo();
        tube(g, 0, -0.1, 0, 0, 0.13, 0, 0.022, 0.022, 6, DARK, 0, true);
        tube(g, 0, 0.13, 0, 0, 1.12, 0, 0.013, 0.01, 6, STEEL, 0, true);
        aabb(g, 0.0125, 0.6, 0, 0.004, 0.42, 0.006, CYAN, 1);
        aabb(g, 0, 1.02, 0, 0.055, 0.006, 0.055, MAGENTA);
        return g;
    },
    2: () => {
        const g = geo();
        tube(g, 0, -0.08, 0, 0, 0.1, 0, 0.024, 0.024, 6, DARK, 0, true);
        for (let i = 0; i < 11; i++) {
            const y = 0.14 + i * 0.075, x = 0.025 * Math.sin(i * 0.55);
            if (i % 2) aabb(g, x, y, 0, 0.007, 0.04, 0.028, CYAN, 1);
            else aabb(g, x, y, 0, 0.028, 0.04, 0.007, STEEL);
        }
        aabb(g, 0.025 * Math.sin(6.05), 0.98, 0, 0.03, 0.03, 0.03, STEEL);
        return g;
    },
    3: () => {
        const g = geo();
        aabb(g, 0, -0.07, 0, 0.07, 0.016, 0.016, DARK);
        tube(g, 0, -0.06, 0, 0, 0.64, 0, 0.016, 0.016, 6, DARK, 0, true);
        aabb(g, 0, 0.79, 0.012, 0.12, 0.16, 0.008, ORANGE);
        aabb(g, 0, 0.952, 0.012, 0.12, 0.006, 0.011, CYAN, 1);
        return g;
    },
};

function snowballGeo() {
    const g = geo(), R = 0.09, LAT = 6, LON = 8;
    for (let i = 0; i <= LAT; i++) {
        const th = (i / LAT) * Math.PI, y = Math.cos(th), r = Math.sin(th);
        for (let j = 0; j <= LON; j++) {
            const ph = (j / LON) * Math.PI * 2, x = r * Math.cos(ph), z = r * Math.sin(ph);
            g.pos.push(x * R, y * R, z * R);
            g.nrm.push(x, y, z);
            g.col.push(SNOW[0], SNOW[1], SNOW[2], 0);
        }
    }
    for (let i = 0; i < LAT; i++) {
        for (let j = 0; j < LON; j++) {
            const a = i * (LON + 1) + j, b = a + LON + 1;
            g.idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    }
    return g;
}

export class WeaponMeshes {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../world/lifts.js").Lifts} lifts its chair material is shared
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     * @param {import("../render/depthPass.js").DepthPass} depth
     */
    constructor(scene, lifts, shadows, depth) {
        this.material = lifts.chairMaterial;
        const depthMat = (c) => {
            const m = new ShaderMaterial(
                "weaponDepth" + c, scene, { vertex: "liftDepth", fragment: "terrainDepth" },
                {
                    attributes: ["position"], uniforms: ["world", "lightViewProjection"],
                    shaderLanguage: ShaderLanguage.WGSL, defines: ["BOARD_CASCADE " + c],
                }
            );
            m.backFaceCulling = false;
            return m;
        };
        const pre = new ShaderMaterial(
            "weaponPrepass", scene, { vertex: "liftPrepass", fragment: "prepassMoving" },
            { attributes: ["position"], uniforms: ["world", "viewProjection"], shaderLanguage: ShaderLanguage.WGSL }
        );
        pre.backFaceCulling = false;
        /** Kind (weapon id, 4 the snowball) -> { mesh, buf, n }. */
        this.kinds = {};
        for (const [id, make] of [[1, SHAPES[1]], [2, SHAPES[2]], [3, SHAPES[3]], [4, snowballGeo]]) {
            const m = new Mesh("weapon" + id, scene);
            m.renderingGroupId = 1;
            m.alwaysSelectAsActiveMesh = true;
            m.doNotSyncBoundingInfo = true;
            m.isPickable = false;
            m.material = this.material;
            apply(m, make());
            const buf = new Float32Array(16 * CAP);
            buf[0] = buf[5] = buf[10] = buf[15] = 1;
            buf[13] = -1e4;
            m.thinInstanceSetBuffer("matrix", buf, 16, false);
            m.thinInstanceCount = 1;
            m.isVisible = false;
            shadows.registerCaster(m, depthMat, 2);
            depth.registerCaster(m, pre);
            this.kinds[id] = { mesh: m, buf, n: 0 };
        }
    }

    async warmUp() {
        const m = this.kinds[1].mesh;
        m.isVisible = true;
        await whenReady(this.material, "weapons", [m, true]);
        m.isVisible = false;
    }

    /**
     * @param {Float32Array|null} playerWorld the player figure's bone matrices
     * @param {number} playerWeapon
     * @param {import("../npc/crowd.js").Crowd} crowd
     * @param {import("./combat.js").Combat} combat
     */
    update(playerWorld, playerWeapon, crowd, combat) {
        for (const id in this.kinds) this.kinds[id].n = 0;
        if (playerWorld && playerWeapon && S.showCharacter) this._hand(playerWorld, playerWeapon);
        if (crowd.visible) {
            for (const p of crowd.puppets) if (p.active && p.weapon) this._hand(p.figure.world, p.weapon);
        }
        const sb = this.kinds[4];
        for (const s of combat.shots) {
            if (sb.n >= CAP) break;
            const o = sb.n++ * 16, b = sb.buf;
            b[o] = 1; b[o + 1] = 0; b[o + 2] = 0; b[o + 3] = 0;
            b[o + 4] = 0; b[o + 5] = 1; b[o + 6] = 0; b[o + 7] = 0;
            b[o + 8] = 0; b[o + 9] = 0; b[o + 10] = 1; b[o + 11] = 0;
            b[o + 12] = s.x; b[o + 13] = s.y; b[o + 14] = s.z; b[o + 15] = 1;
        }
        for (const id in this.kinds) {
            const k = this.kinds[id];
            k.mesh.isVisible = k.n > 0;
            if (k.n > 0) {
                k.mesh.thinInstanceCount = k.n;
                k.mesh.thinInstanceBufferUpdated("matrix");
            }
        }
    }

    _hand(w, id) {
        const k = this.kinds[id];
        if (!k || k.n >= CAP) return;
        const o = B_HAND_R * 16;
        const hyx = w[o + 4], hyy = w[o + 5], hyz = w[o + 6];
        const hzx = w[o + 8], hzy = w[o + 9], hzz = w[o + 10];
        // Up the shaft: along the hand, tipped toward the sky.
        let yx = hyx, yy = hyy + 0.45, yz = hyz;
        const yl = Math.hypot(yx, yy, yz) || 1;
        yx /= yl; yy /= yl; yz /= yl;
        let xx = yy * hzz - yz * hzy, xy = yz * hzx - yx * hzz, xz = yx * hzy - yy * hzx;
        const xl = Math.hypot(xx, xy, xz);
        if (xl < 1e-3) { xx = w[o]; xy = w[o + 1]; xz = w[o + 2]; } else { xx /= xl; xy /= xl; xz /= xl; }
        const zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx;
        const b = k.buf, q = k.n++ * 16;
        b[q] = xx; b[q + 1] = xy; b[q + 2] = xz; b[q + 3] = 0;
        b[q + 4] = yx; b[q + 5] = yy; b[q + 6] = yz; b[q + 7] = 0;
        b[q + 8] = zx; b[q + 9] = zy; b[q + 10] = zz; b[q + 11] = 0;
        b[q + 12] = w[o + 12] + hyx * 0.07;
        b[q + 13] = w[o + 13] + hyy * 0.07;
        b[q + 14] = w[o + 14] + hyz * 0.07;
        b[q + 15] = 1;
    }
}
