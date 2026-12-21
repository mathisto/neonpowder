/**
 * Weapons in riders' hands, and snowballs in flight: one thin-instanced mesh
 * per kind on the chairlifts' material, so they are lit, fogged and shadowed
 * like the lift steel, and their neon strips glow cyan at night with the
 * cable LEDs (vertex alpha 1 is that glow mask; see lift.fragment.wgsl).
 *
 * Each weapon hangs from the right hand: the grip 7 cm down the hand, the
 * shaft along the hand's direction tipped up a little, as if held like a bat.
 * Through a swing the shaft turns to point out from the chest through the
 * hand, nearly level, so the weapon trails behind at the wind-up and sweeps
 * flat through the target like a bat.
 *
 * Weapons lying in the snow (pickups.js) are drawn flat on it, one end
 * propped up, with a glint over each: a small magenta diamond that turns,
 * bobs and flares every couple of seconds, drawn larger with distance so it
 * reads from far up the hill, and lit as a beacon at night.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import "@babylonjs/core/Meshes/thinInstanceMesh";

import { S } from "../core/settings.js";
import { whenReady } from "../core/gpuUtil.js";
import { B_HAND_R, B_CHEST } from "../character/figure.js";
import { geo, aabb, tube, apply } from "../world/lifts.js";

/** Instances per kind. */
const CAP = 48;
/** Weapons in the snow are drawn this far from the camera, their glints further, m. */
const GROUND_FAR = 110;
const GLINT_FAR = 170;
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

/** The glint: an octahedron, flat-shaded, magenta, the beacon mask (2). */
function glintGeo() {
    const g = geo(), R = 0.1, H = 0.16;
    const C = [1.0, 0.2, 0.72];
    const ring = [[R, 0, 0], [0, 0, R], [-R, 0, 0], [0, 0, -R]];
    for (const tip of [[0, H, 0], [0, -H, 0]]) {
        for (let i = 0; i < 4; i++) {
            const a = ring[i], b = ring[(i + 1) % 4];
            const tri = tip[1] > 0 ? [tip, b, a] : [tip, a, b];
            const ux = tri[1][0] - tri[0][0], uy = tri[1][1] - tri[0][1], uz = tri[1][2] - tri[0][2];
            const vx = tri[2][0] - tri[0][0], vy = tri[2][1] - tri[0][1], vz = tri[2][2] - tri[0][2];
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            const l = Math.hypot(nx, ny, nz) || 1;
            nx /= l; ny /= l; nz /= l;
            const base = g.pos.length / 3;
            for (const v of tri) {
                g.pos.push(v[0], v[1], v[2]);
                g.nrm.push(nx, ny, nz);
                g.col.push(C[0], C[1], C[2], 2);
            }
            g.idx.push(base, base + 1, base + 2);
        }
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
        for (const [id, make] of [[1, SHAPES[1]], [2, SHAPES[2]], [3, SHAPES[3]], [4, snowballGeo], [5, glintGeo]]) {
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
        const pl = combat.player;
        if (playerWorld && playerWeapon && S.showCharacter) this._hand(playerWorld, playerWeapon, pl.atkKind === 1 ? pl.atk01 || 0 : 0);
        if (crowd.visible) {
            for (const p of crowd.puppets) {
                if (p.active && p.weapon) this._hand(p.figure.world, p.weapon, p.motion.atkKind === 1 ? p.motion.atk01 : 0);
            }
        }
        this._ground(combat.pickups, combat.rig.camera.position);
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
        const t = pk.time, gl = this.kinds[5];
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
            if (gl.n >= CAP) continue;
            // Turning, bobbing, and a flare every 2.2 s, out of step spot to spot.
            const ph = (s.x * 0.37 + s.z * 0.21) % 6.28;
            const flare = Math.pow(Math.max(0, Math.sin(t * 2.85 + ph)), 12);
            const sc = (1 + 0.6 * flare) * (1 + Math.max(0, d - 10) / 25);
            const a = t * 1.8 + ph, ca = Math.cos(a) * sc, sa = Math.sin(a) * sc;
            const b = gl.buf, q = gl.n++ * 16;
            b[q] = ca; b[q + 1] = 0; b[q + 2] = -sa; b[q + 3] = 0;
            b[q + 4] = 0; b[q + 5] = sc; b[q + 6] = 0; b[q + 7] = 0;
            b[q + 8] = sa; b[q + 9] = 0; b[q + 10] = ca; b[q + 11] = 0;
            b[q + 12] = s.x; b[q + 13] = s.y + 0.95 + 0.08 * Math.sin(t * 2.1 + ph) + 0.25 * (sc - 1); b[q + 14] = s.z;
            b[q + 15] = 1;
        }
    }

    _hand(w, id, atk = 0) {
        const k = this.kinds[id];
        if (!k || k.n >= CAP) return;
        const o = B_HAND_R * 16;
        const hyx = w[o + 4], hyy = w[o + 5], hyz = w[o + 6];
        const hzx = w[o + 8], hzy = w[o + 9], hzz = w[o + 10];
        // Up the shaft: along the hand, tipped toward the sky. Through a
        // swing, out from the chest through the hand, tipped up a little.
        let yx = hyx, yy = hyy + 0.45, yz = hyz;
        if (atk > 0.001) {
            const c = B_CHEST * 16;
            let rx = w[o + 12] - w[c + 12], rz = w[o + 14] - w[c + 14];
            const rl = Math.hypot(rx, rz) || 1;
            rx /= rl; rz /= rl;
            const yl0 = Math.hypot(yx, yy, yz) || 1;
            yx /= yl0; yy /= yl0; yz /= yl0;
            yx += (rx - yx) * atk; yy += (0.15 - yy) * atk; yz += (rz - yz) * atk;
        }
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
