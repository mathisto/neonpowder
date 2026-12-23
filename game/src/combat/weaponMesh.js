/**
 * Weapons in riders' hands, and snowballs in flight: one thin-instanced mesh
 * per kind. The weapons are models (art/gear/weapons.py) on the gear material,
 * and their neon strips glow cyan at night with the lifts' cable LEDs. The
 * snowball and the glint are drawn here, on the chairlifts' material (vertex
 * alpha is its glow mask; see lift.fragment.wgsl).
 *
 * Each weapon runs through the right fist and out on the thumb's side. The
 * pose (character/figure.js, _along) turns the wrist for it: carried forward
 * and up, and through a swing out from the chest, so it trails behind at the
 * wind-up and sweeps through the target like a bat.
 *
 * Weapons lying in the snow (pickups.js) are drawn flat on it, one end
 * propped up, with a tool marker over each that
 * bobs and flares every couple of seconds, drawn larger with distance so it
 * reads from far up the hill, and lit as a beacon at night.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import "@babylonjs/core/Meshes/thinInstanceMesh";

import { S } from "../core/settings.js";
import { whenReady } from "../core/gpuUtil.js";
import { gripPoint } from "../npc/crowd.js";
import { B_HAND_R } from "../character/figure.js";
import { geo, apply, tube } from "../world/lifts.js";
import { loadModel, loadMaps } from "../core/model.js";
import { gearMaterial, lightGear } from "../character/gearMaterial.js";

/** Instances per kind. */
const CAP = 48;
/** Weapons in the snow are drawn this far from the camera, their markers closer, m. */
const GROUND_FAR = 110;
const GLINT_FAR = 85;
const SNOW = [0.92, 0.94, 0.98];

/** Camera-facing equipment silhouettes on dark enamel. One mesh per tool,
 * all using the existing lift material. Raised strokes stay visible on snow. */
function markerGeo(id) {
    const g = geo(), ink = [0.022, 0.029, 0.055], enamel = [0.86, 0.92, 0.98];
    tube(g, 0, 0, -0.012, 0, 0, 0.012, 0.305, 0.305, 20, ink, 0, true);
    const line = (a, b, r = 0.018) => {
        tube(g, a[0], a[1], -0.034, b[0], b[1], -0.034, r, r, 6, enamel, 1, true);
    };
    const path = (pts, r) => {
        for (let i = 1; i < pts.length; i++) line(pts[i - 1], pts[i], r);
    };
    if (id === 1) {
        line([-0.14, -0.19], [0.14, 0.19]);
        line([0.071, 0.096], [0.14, 0.19], 0.033);
        line([-0.167, -0.089], [-0.043, -0.185]);
        path([[0.14, 0.19], [0.20, 0.12], [0.15, 0.06], [0.084, 0.105]], 0.012);
    } else if (id === 2) {
        for (const m of [-1, 1]) {
            path([[0.063, -0.022], [0.16, 0.075], [0.167, 0.137], [0.137, 0.167],
                [0.075, 0.16], [-0.022, 0.063], [-0.025, 0.019]].map(([x, y]) => [x * m, y * m]), 0.021);
        }
        line([-0.077, -0.077], [0.077, 0.077], 0.022);
    } else {
        path([[-0.072, 0.19], [0.072, 0.19], [0.044, 0.108], [-0.044, 0.108], [-0.072, 0.19]]);
        line([0, 0.105], [0, -0.16], 0.023);
        path([[-0.112, -0.055], [0.112, -0.055], [0.094, -0.164], [0, -0.214], [-0.094, -0.164], [-0.112, -0.055]]);
    }
    return g;
}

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
        this.sky = lifts.sky;
        this.shadows = shadows;
        this.gear = gearMaterial("weapons", scene, lifts.sky, shadows, ["GEAR_MAP"]);
        this.gear.backFaceCulling = false;
        this._model = Promise.all([loadModel("gear"), loadMaps("gear", scene)]);
        this._model.catch(() => {}); // reported by warmUp, which waits for it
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
        for (const [id, make] of [[1, null], [2, null], [3, null], [4, snowballGeo], [5, () => markerGeo(1)], [6, () => markerGeo(2)], [7, () => markerGeo(3)]]) {
            const m = new Mesh("weapon" + id, scene);
            m.renderingGroupId = 1;
            m.alwaysSelectAsActiveMesh = true;
            m.doNotSyncBoundingInfo = true;
            m.isPickable = false;
            m.material = make ? this.material : this.gear;
            if (make) apply(m, make());
            const buf = new Float32Array(16 * CAP);
            buf[0] = buf[5] = buf[10] = buf[15] = 1;
            buf[13] = -1e4;
            m.thinInstanceSetBuffer("matrix", buf, 16, false);
            m.thinInstanceCount = 1;
            m.isVisible = false;
            if (id < 5) shadows.registerCaster(m, depthMat, 2);
            depth.registerCaster(m, pre);
            this.kinds[id] = { mesh: m, buf, n: 0 };
        }
    }

    async warmUp() {
        const [{ parts }, map] = await this._model;
        this.gear.setTexture("gearTex", map);
        for (const id of [1, 2, 3]) {
            const p = parts["weapon" + id], m = this.kinds[id].mesh;
            for (const k of ["position", "normal", "uv", "slot"]) m.setVerticesData(k, p[k], false, p[k].length / (p.position.length / 3));
            m.setIndices(p.index);
        }
        for (const [id, mat] of [[1, this.gear], [4, this.material]]) {
            const m = this.kinds[id].mesh;
            m.isVisible = true;
            await whenReady(mat, "weapons", [m, true]);
            m.isVisible = false;
        }
    }

    /**
     * @param {Float32Array|null} playerWorld the player figure's bone matrices
     * @param {number} playerWeapon
     * @param {import("../npc/crowd.js").Crowd} crowd
     * @param {import("./combat.js").Combat} combat
     * @param {number} [playerGrip] how far the right hand is closed, 0 to 1
     */
    update(playerWorld, playerWeapon, crowd, combat, playerGrip = 0) {
        for (const id in this.kinds) this.kinds[id].n = 0;
        if (playerWorld && playerWeapon && S.showCharacter) this._hand(playerWorld, playerWeapon, playerGrip);
        if (crowd.visible) {
            for (const p of crowd.puppets) {
                if (p.active && p.weapon) this._hand(p.figure.world, p.weapon, p.grip[1]);
            }
        }
        this._ground(combat.pickups, combat.rig.camera.position);
        lightGear(this.gear, combat.rig.camera.position, this.sky, this.shadows);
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

    /** Weapons lying in the snow, and their glints. */
    _ground(pk, cam) {
        const t = pk.time;
        for (const s of pk.near) {
            if (!(s.y === s.y)) continue;
            const dx = s.x - cam.x, dz = s.z - cam.z, d = Math.hypot(dx, s.y - cam.y, dz);
            if (d > GLINT_FAR) continue;
            const k = this.kinds[s.w];
            if (d < GROUND_FAR && k && k.n < CAP) {
                // Flat on the snow along its yaw, one end propped 10 degrees up,
                // centred on the spot. The drawn snow sits about 10 cm over the
                // physics height (figure.js `sink`), so it lies on that.
                const c = Math.cos(s.yaw), sn = Math.sin(s.yaw), ct = Math.cos(0.17), st = Math.sin(0.17);
                const yx = sn * ct, yy = st, yz = c * ct;
                // x across the shaft, level; z = x cross y, about up.
                const xx = -c, xy = 0, xz = sn;
                const zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx;
                const b = k.buf, q = k.n++ * 16, half = s.w === 3 ? 0.45 : 0.5;
                b[q] = xx; b[q + 1] = xy; b[q + 2] = xz; b[q + 3] = 0;
                b[q + 4] = yx; b[q + 5] = yy; b[q + 6] = yz; b[q + 7] = 0;
                b[q + 8] = zx; b[q + 9] = zy; b[q + 10] = zz; b[q + 11] = 0;
                b[q + 12] = s.x - yx * half; b[q + 13] = s.y + 0.13 - yy * half; b[q + 14] = s.z - yz * half;
                b[q + 15] = 1;
            }
            const gl = this.kinds[4 + s.w];
            if (!gl || gl.n >= CAP) continue;
            // Preserve the silhouette as the camera orbits. Limit angular size
            // and avoid covering the next obstacle on a crowded run.
            const ph = (s.x * 0.37 + s.z * 0.21) % 6.28;
            const sc = Math.min(3.1, 0.82 + Math.max(0, d - 8) * 0.035);
            const a = Math.atan2(dx, dz), ca = Math.cos(a) * sc, sa = Math.sin(a) * sc;
            const b = gl.buf, q = gl.n++ * 16;
            b[q] = ca; b[q + 1] = 0; b[q + 2] = -sa; b[q + 3] = 0;
            b[q + 4] = 0; b[q + 5] = sc; b[q + 6] = 0; b[q + 7] = 0;
            b[q + 8] = sa; b[q + 9] = 0; b[q + 10] = ca; b[q + 11] = 0;
            b[q + 12] = s.x; b[q + 13] = s.y + 0.95 + 0.08 * Math.sin(t * 2.1 + ph) + 0.25 * (sc - 1); b[q + 14] = s.z;
            b[q + 15] = 1;
        }
    }

    _hand(w, id, grip) {
        const k = this.kinds[id];
        if (!k || k.n >= CAP) return;
        // Through the fist, out on the thumb's side: figure.js points the thumb
        // where the shaft should go. The flat side faces with the palm.
        const o = B_HAND_R * 16, hzx = w[o], hzy = w[o + 1], hzz = w[o + 2];
        let yx = w[o + 8], yy = w[o + 9], yz = w[o + 10];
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
        gripPoint(w, B_HAND_R, grip, b, q + 12);
        b[q + 15] = 1;
    }
}
