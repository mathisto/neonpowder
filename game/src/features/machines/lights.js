/**
 * The machines' lamps at night: beams and glows in the same additive draw as
 * the light towers' (world/night.js), a magenta set for beacons, and a slot in
 * the light pool for the helicopter's searchlight or the nearest snowcat's
 * headlights, so they fall on the snow and the rider.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { whenReady } from "../../core/gpuUtil.js";
import { MAX_SPELL_LIGHTS } from "../../spells/spellLights.js";

const SIDES = 14;
const CAP = 1200;
/** Nearest cats that get beams. */
const CATS = 3;

/** Steady lamps in place of flashes, for people who asked for less motion. */
const calm = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

const _o = { x: 0, y: 0, z: 0 };
const _t = { x: 0, y: 0, z: 0 };
const _right = new Vector3(), _up = new Vector3();

/** A mesh of cones and glow sprites filled anew each frame. */
class Glow {
    constructor(scene, name, mat) {
        this.pos = new Float32Array(CAP * 3); this.nrm = new Float32Array(CAP * 3); this.uv = new Float32Array(CAP * 2);
        this.n = 0;
        this._was = 0;
        const idx = [];
        for (let i = 0; i < CAP; i += 4) idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
        const m = new Mesh(name, scene), vd = new VertexData();
        vd.positions = this.pos; vd.normals = this.nrm; vd.uvs = this.uv; vd.indices = idx;
        vd.applyToMesh(m, true);
        m.renderingGroupId = 2;
        m.alwaysSelectAsActiveMesh = true;
        m.doNotSyncBoundingInfo = true;
        m.isPickable = false;
        m.isVisible = false;
        m.material = mat;
        this.mesh = m;
    }

    _v(x, y, z, nx, ny, nz, u, v) {
        const i = this.n++, a = i * 3;
        this.pos[a] = x; this.pos[a + 1] = y; this.pos[a + 2] = z;
        this.nrm[a] = nx; this.nrm[a + 1] = ny; this.nrm[a + 2] = nz;
        this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
    }

    sprite(p, s) {
        if (this.n + 4 > CAP) return;
        this._v(p.x, p.y, p.z, -s, -s, s, 1, 0); this._v(p.x, p.y, p.z, s, -s, s, 1, 0);
        this._v(p.x, p.y, p.z, s, s, s, 1, 0); this._v(p.x, p.y, p.z, -s, s, s, 1, 0);
    }

    /** From lamp `a` along (dx, dy, dz), `len` long, opening to radius `r`. */
    cone(a, dx, dy, dz, len, r) {
        if (this.n + SIDES * 4 > CAP) return;
        let ex = dz, ez = -dx;
        const l = Math.hypot(ex, ez) || 1;
        ex /= l; ez /= l;
        const fx = dy * ez, fy = dz * ex - dx * ez, fz = -dy * ex;
        const r0 = 0.12;
        for (let i = 0; i < SIDES; i++) {
            for (const [k, t] of [[i, 0], [i, 1], [i + 1, 1], [i + 1, 0]]) {
                const an = (k / SIDES) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an);
                const nx = ex * c + fx * s, ny = fy * s, nz = ez * c + fz * s, R = r0 + (r - r0) * t;
                this._v(a.x + dx * len * t + nx * R, a.y + dy * len * t + ny * R, a.z + dz * len * t + nz * R, nx, ny, nz, 0, t);
            }
        }
    }

    flush() {
        this.mesh.isVisible = this.n > 0;
        if (!this.n) return;
        for (let i = this.n * 3; i < this._was * 3; i++) this.pos[i] = 0;
        for (let i = this.n * 2; i < this._was * 2; i++) this.uv[i] = 0;
        this._was = this.n;
        this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.pos);
        this.mesh.updateVerticesData(VertexBuffer.NormalKind, this.nrm);
        this.mesh.updateVerticesData(VertexBuffer.UVKind, this.uv);
        this.n = 0;
    }
}

export class MachineLights {
    /** @param {*} game */
    constructor(game) {
        this.game = game;
        const { scene, night } = game;
        this.warm = new Glow(scene, "machineBeams", night.fxMat);
        const m = new ShaderMaterial("machineBeacons", scene, { vertex: "floodFx", fragment: "floodFx" }, {
            attributes: ["position", "normal", "uv"],
            uniforms: ["viewProjection", "camRight", "camUp", "cameraPos", "lampColor", "glowStrength", "beamStrength"],
            shaderLanguage: ShaderLanguage.WGSL, needAlphaBlending: true,
        });
        m.backFaceCulling = false;
        m.disableDepthWrite = true;
        m.alphaMode = Constants.ALPHA_ADD;
        m.needAlphaBlending = () => true;
        m.setColor3("lampColor", new Color3(1, 0.12, 0.62));
        this.beaconMat = m;
        this.pink = new Glow(scene, "machineBeacons", m);
        this.time = 0;
    }

    async warmUp() {
        await whenReady(this.beaconMat, "machine beacons", [this.pink.mesh, false]);
    }

    draw(dt, cats, heli) {
        const { night, rig, terrain, character } = this.game;
        this.time += dt;
        const on = night.amount;
        this.warm.mesh.isVisible = this.pink.mesh.isVisible = false;
        if (on < 0.02) return;
        const cam = rig.camera;
        const v = cam.getViewMatrix().m, m = this.beaconMat;
        _right.set(v[0], v[4], v[8]); _up.set(v[1], v[5], v[9]);
        m.setVector3("camRight", _right);
        m.setVector3("camUp", _up);
        m.setVector3("cameraPos", cam.position);
        m.setFloat("glowStrength", night._daySun * 1.6 * on);
        m.setFloat("beamStrength", night._daySun * 0.02 * on);

        let lamp = null, near = 60;
        let n = 0;
        for (const c of cats.list) {
            if (!c.ready) continue;
            const d = Math.hypot(c.x - cam.position.x, c.z - cam.position.z);
            if (d > 240) continue;
            const b = c.body.m;
            // The beacon turns: a flash each time it faces the camera, and a short beam sweeping round.
            const a = this.time * 4.2 + c.start * 6;
            const p = c.body.out(-0.72, 2.31, -0.6, _o);
            const face = Math.cos(a - Math.atan2(cam.position.x - p.x, cam.position.z - p.z));
            this.pink.sprite(p, calm?.matches ? 1.2 : 0.7 + 1.6 * Math.max(0, face) ** 6);
            if (d < 120 && !calm?.matches) this.pink.cone(p, Math.sin(a), 0, Math.cos(a), 5, 1.1);
            for (const x of [-0.71, 0.71]) this.warm.sprite(c.body.out(x, 1.215, 1.9, _o), 0.6);
            for (const x of [-0.5, 0.5]) this.warm.sprite(c.body.out(x, 2.2, 1.22, _o), 0.6);
            if (n++ >= CATS) continue;
            const dx = b[8] - b[4] * 0.22, dy = b[9] - b[5] * 0.22, dz = b[10] - b[6] * 0.22, l = Math.hypot(dx, dy, dz);
            for (const x of [-0.71, 0.71]) this.warm.cone(c.body.out(x, 1.215, 1.9, _o), dx / l, dy / l, dz / l, 11, 2.3);
            if (d < near) {
                near = d;
                const q = c.body.out(0, 1.6, 2.1, _t);
                lamp = { x: q.x, y: q.y, z: q.z, r: 30, dx: dx / l, dy: dy / l, dz: dz / l, k: 45 };
            }
        }
        if (heli.here && !heli.body.fresh) {
            const p = heli.lamp(_o);
            const at = character.position, f = heli.kicker;
            // On the kicker while it waits there, else on the rider.
            let tx = at.x, ty = at.y + 0.5, tz = at.z;
            if ((heli.state === "in" || heli.state === "hover") && f) {
                tx = f.x + Math.sin(f.yaw) * f.L * 0.8; tz = f.z + Math.cos(f.yaw) * f.L * 0.8;
                ty = terrain.heightAt(tx, tz);
            } else if (heli.state === "carry" || heli.state === "leave" || tz < p.z - 25) {
                tx = p.x + heli.v.x; tz = p.z + 14; ty = terrain.heightAt(tx, tz);
            }
            const dx = tx - p.x, dy = ty - p.y, dz = tz - p.z, l = Math.hypot(dx, dy, dz) || 1;
            this.warm.sprite(p, 2.2);
            this.warm.cone(p, dx / l, dy / l, dz / l, Math.min(l * 1.1, 46), Math.min(l, 42) * 0.13);
            this.pink.sprite(heli.body.out(0, 0.6, -0.6, _t), calm?.matches ? 1.2 : this.time % 1 < 0.2 ? 2.6 : 0.5);
            this.pink.sprite(heli.body.out(0, 3.1, -6.8, _t), calm?.matches ? 1 : this.time % 1 > 0.5 && this.time % 1 < 0.7 ? 2.2 : 0.4);
            lamp = { x: p.x, y: p.y, z: p.z, r: Math.min(80, l + 30), dx: (2 * dx) / l, dy: (2 * dy) / l, dz: (2 * dz) / l, k: Math.min(320, 40 + l * l * 0.3) };
        }
        this.warm.flush();
        this.pink.flush();
        if (lamp) this._pool(night, lamp, on);
    }

    /** One lamp into the light pool: a free slot, or the farthest lamp's, which is faded anyway. */
    _pool(night, q, on) {
        const L = night.lights;
        const grew = L.count < MAX_SPELL_LIGHTS;
        if (!grew) L.count--;
        L.add(q.x, q.y, q.z, q.r, q.dx, q.dy, q.dz, -night._daySun * q.k * on);
        if (grew) for (const m of night.consumers) L.apply(m);
    }
}
