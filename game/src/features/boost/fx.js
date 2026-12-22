/**
 * What boosting and signature tricks look like: light ribbons off the board, a
 * flame at its tail, speed lines in the air around the rider, a ring on the
 * snow, and the light all of it throws on the hill.
 *
 * One mesh of world-space quads, rewritten each frame into buffers made at
 * load. Nothing here allocates while riding.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Constants } from "@babylonjs/core/Engines/constants";
import { whenReady } from "../../core/gpuUtil.js";

/** The HUD's own colors, linear. */
export const MAGENTA = [1.0, 0.024, 0.64];
export const CYAN = [0.016, 0.9, 1.0];
export const ACID = [0.68, 1.0, 0.042];

/** Points kept per ribbon, and how long each lives, s. */
const POINTS = 44;
const LIFE = 0.42;
const LIFE_SIG = 0.5;
const LINES = 34;
const RINGS = 3;
/** Quads: two ribbons, two flames, two glows, the lines and the rings. */
const QUADS = 2 * (POINTS - 1) + 4 + LINES + RINGS;

const RIBBON = 0, FLAME = 1, LINE = 2, GLOW = 3, RING = 4;

/** A strip of light through the last places a pair of points has been. */
class Ribbon {
    constructor() {
        this.p = new Float32Array(POINTS * 6);
        this.t = new Float32Array(POINTS).fill(-9);
        this.a = new Float32Array(POINTS);
        this.n = 0;
    }

    /** Newest point first. */
    push(now, strength, ax, ay, az, bx, by, bz) {
        const { p, t, a } = this;
        p.copyWithin(6, 0, (POINTS - 1) * 6);
        t.copyWithin(1, 0, POINTS - 1);
        a.copyWithin(1, 0, POINTS - 1);
        p[0] = ax; p[1] = ay; p[2] = az; p[3] = bx; p[4] = by; p[5] = bz;
        t[0] = now;
        a[0] = strength;
        this.n = Math.min(POINTS, this.n + 1);
    }

    clear() {
        this.n = 0;
    }
}

export class BoostFx {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        const V = QUADS * 4;
        this.pos = new Float32Array(V * 3);
        this.col = new Float32Array(V * 4);
        this.uv = new Float32Array(V * 2);
        this.shape = new Float32Array(V * 2);
        const idx = new Uint32Array(QUADS * 6);
        for (let i = 0; i < QUADS; i++) idx.set([0, 1, 2, 0, 2, 3].map((k) => k + i * 4), i * 6);

        const mesh = (this.mesh = new Mesh("boostFx", game.scene));
        mesh.setVerticesData("position", this.pos, true, 3);
        mesh.setVerticesData("color", this.col, true, 4);
        mesh.setVerticesData("uv", this.uv, true, 2);
        mesh.setVerticesData("shape", this.shape, true, 2);
        mesh.setIndices(idx);
        mesh.hasVertexAlpha = true;
        mesh.renderingGroupId = 2;
        mesh.alwaysSelectAsActiveMesh = true;
        mesh.doNotSyncBoundingInfo = true;

        const m = (this.material = new ShaderMaterial(
            "boostFx", game.scene, { vertex: "boostFx", fragment: "boostFx" },
            {
                attributes: ["position", "color", "uv", "shape"],
                uniforms: ["viewProjection", "power", "cover"],
                shaderLanguage: ShaderLanguage.WGSL,
                needAlphaBlending: true,
            }
        ));
        m.backFaceCulling = false;
        m.disableDepthWrite = true;
        m.alphaMode = Constants.ALPHA_PREMULTIPLIED;
        m.needAlphaBlending = () => true;
        m.setFloat("power", 1);
        m.setFloat("cover", 0.5);
        mesh.material = m;
        mesh.isVisible = false;

        this.left = new Ribbon();
        this.right = new Ribbon();
        this.now = 0;
        /** Eased strengths: burning, and a signature trick in the air. */
        this.burn = 0;
        this.sig = 0;
        this.sigColor = CYAN;
        this.rings = Array.from({ length: RINGS }, () => ({ t: 9, life: 0.5, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, r: 5, c: CYAN }));
        this._ring = 0;
        // Speed lines: a place in the tube around the rider, and where along it.
        this.lines = new Float32Array(LINES * 4);
        for (let i = 0; i < LINES; i++) this._seedLine(i, Math.random());
        this._q = 0;
        this._was = false;
    }

    async warmUp() {
        this.mesh.isVisible = true;
        await whenReady(this.material, "boostFx", [this.mesh, false]);
        this.mesh.isVisible = false;
    }

    /** Forget the trails (the rider was moved). */
    clear() {
        this.left.clear();
        this.right.clear();
    }

    _seedLine(i, along) {
        const o = i * 4, a = Math.random() * Math.PI * 2;
        this.lines[o] = a;
        this.lines[o + 1] = 2.2 + Math.random() * 4.2;
        this.lines[o + 2] = along;
        this.lines[o + 3] = 0.6 + Math.random() * 0.8;
    }

    /** A ring of light running out over the snow from here. */
    ring(x, y, z, n, radius, color, life = 0.5) {
        const r = this.rings[this._ring++ % RINGS];
        r.t = 0; r.life = life; r.r = radius; r.c = color;
        r.x = x; r.y = y; r.z = z; r.nx = n.x; r.ny = n.y; r.nz = n.z;
    }

    _quad(kind, c, alpha, x0, y0, z0, u0, v0, x1, y1, z1, u1, v1, x2, y2, z2, u2, v2, x3, y3, z3, u3, v3, a2 = alpha, c2 = c) {
        const q = this._q++;
        const p = this.pos, k = this.col, uv = this.uv, s = this.shape;
        let o = q * 12;
        p[o] = x0; p[o + 1] = y0; p[o + 2] = z0; p[o + 3] = x1; p[o + 4] = y1; p[o + 5] = z1;
        p[o + 6] = x2; p[o + 7] = y2; p[o + 8] = z2; p[o + 9] = x3; p[o + 10] = y3; p[o + 11] = z3;
        o = q * 8;
        uv[o] = u0; uv[o + 1] = v0; uv[o + 2] = u1; uv[o + 3] = v1;
        uv[o + 4] = u2; uv[o + 5] = v2; uv[o + 6] = u3; uv[o + 7] = v3;
        for (let i = 0; i < 4; i++) {
            s[o + i * 2] = kind;
            const far = i > 1, cc = far ? c2 : c, j = q * 16 + i * 4;
            k[j] = cc[0]; k[j + 1] = cc[1]; k[j + 2] = cc[2]; k[j + 3] = far ? a2 : alpha;
        }
    }

    _drawRibbon(r, life, c0, c1) {
        const { p, t, a } = r;
        for (let i = 0; i + 1 < r.n; i++) {
            const g0 = (this.now - t[i]) / life, g1 = (this.now - t[i + 1]) / life;
            if (g0 >= 1) break;
            // A gap (the strength fell to nothing between two points) stays open.
            const k0 = a[i] * (1 - g0) ** 1.5, k1 = a[i + 1] * Math.max(0, 1 - g1) ** 1.5;
            const o = i * 6;
            for (let j = 0; j < 3; j++) {
                _c0[j] = c0[j] + (c1[j] - c0[j]) * g0;
                _c1[j] = c0[j] + (c1[j] - c0[j]) * Math.min(1, g1);
            }
            this._quad(RIBBON, _c0, k0,
                p[o], p[o + 1], p[o + 2], -1, 0, p[o + 3], p[o + 4], p[o + 5], 1, 0,
                p[o + 9], p[o + 10], p[o + 11], 1, 1, p[o + 6], p[o + 7], p[o + 8], -1, 1, k1, _c1);
        }
    }

    /** A quad along A to B, turned to face the camera, `w` half wide. */
    _beam(kind, c, alpha, ax, ay, az, bx, by, bz, w) {
        const e = this.game.rig.camera.position;
        const dx = bx - ax, dy = by - ay, dz = bz - az;
        const ex = e.x - ax, ey = e.y - ay, ez = e.z - az;
        let sx = dy * ez - dz * ey, sy = dz * ex - dx * ez, sz = dx * ey - dy * ex;
        const l = w / (Math.hypot(sx, sy, sz) || 1);
        sx *= l; sy *= l; sz *= l;
        this._quad(kind, c, alpha,
            ax - sx, ay - sy, az - sz, -1, 0, ax + sx, ay + sy, az + sz, 1, 0,
            bx + sx, by + sy, bz + sz, 1, 1, bx - sx, by - sy, bz - sz, -1, 1);
    }

    _glow(c, alpha, x, y, z, r) {
        const { right: R, up: U } = this.game.rig;
        this._quad(GLOW, c, alpha,
            x - (R.x + U.x) * r, y - (R.y + U.y) * r, z - (R.z + U.z) * r, -1, -1,
            x + (R.x - U.x) * r, y + (R.y - U.y) * r, z + (R.z - U.z) * r, 1, -1,
            x + (R.x + U.x) * r, y + (R.y + U.y) * r, z + (R.z + U.z) * r, 1, 1,
            x - (R.x - U.x) * r, y - (R.y - U.y) * r, z - (R.z - U.z) * r, -1, 1);
    }

    /**
     * @param {number} dt
     * @param {number} burn 0..1 how hard the boost burns
     * @param {number} sig 0..1 how far into a signature trick
     */
    draw(dt, burn, sig) {
        const g = this.game, ch = g.character;
        this.burn += (burn - this.burn) * (1 - Math.exp(-(burn > this.burn ? 14 : 7) * dt));
        this.sig += (sig - this.sig) * (1 - Math.exp(-12 * dt));
        if (this.burn < 0.004) this.burn = 0;
        if (this.sig < 0.004) this.sig = 0;
        this.now += dt;
        let ringing = false;
        for (const r of this.rings) {
            r.t += dt;
            if (r.t < r.life) ringing = true;
        }
        const live = this.burn > 0 || this.sig > 0;
        const trail = this.left.n > 0 && this.now - this.left.t[0] < LIFE_SIG;
        this.mesh.isVisible = live || ringing || trail;
        if (!live && !trail) {
            this.left.clear();
            this.right.clear();
        }
        if (!this.mesh.isVisible) return;
        this._q = 0;

        const w = g.board.mesh.getWorldMatrix().m;
        // The board's own axes: x across, y up, z along it.
        const px = w[12], py = w[13], pz = w[14];
        const at = (x, z, o) => {
            _pt[o] = px + w[0] * x + w[4] * 0.02 + w[8] * z;
            _pt[o + 1] = py + w[1] * x + w[5] * 0.02 + w[9] * z;
            _pt[o + 2] = pz + w[2] * x + w[6] * 0.02 + w[10] * z;
        };
        if (dt > 0) {
            if (this.sig > this.burn * 0.5) {
                // Off the feet: a band of light from each end of the board.
                at(0, 0.8, 0); at(0, 0.42, 3); at(0, -0.8, 6); at(0, -0.42, 9);
            } else {
                // On the snow: one from each edge, trailing behind the tail.
                const back = Math.cos(ch.spin || 0) >= 0 === !ch.switch ? -0.74 : 0.74;
                at(-0.3, back, 0); at(-0.05, back, 3); at(0.3, back, 6); at(0.05, back, 9);
                // Clear of the snow the board throws, so the trail reads from behind.
                for (let j = 1; j < 12; j += 3) _pt[j] += 0.16;
            }
            const k = Math.max(this.burn, this.sig);
            this.left.push(this.now, k, _pt[0], _pt[1], _pt[2], _pt[3], _pt[4], _pt[5]);
            this.right.push(this.now, k, _pt[6], _pt[7], _pt[8], _pt[9], _pt[10], _pt[11]);
        }
        const life = this.sig > 0.05 ? LIFE_SIG : LIFE;
        this._drawRibbon(this.left, life, this.sig > 0.05 ? this.sigColor : MAGENTA, MAGENTA);
        this._drawRibbon(this.right, life, CYAN, this.sig > 0.05 ? this.sigColor : CYAN);

        if (this.burn > 0.01) {
            const b = this.burn;
            const vx = ch.velocity.x, vz = ch.velocity.z, sp = Math.hypot(vx, vz) || 1;
            const vy = ch.grounded ? ch._groundVy : ch.vy;
            const tail = Math.cos(ch.spin || 0) >= 0 ? -0.72 : 0.72;
            at(0, tail, 0);
            const fl = (0.75 + 0.35 * Math.random()) * (0.6 + 0.4 * b);
            const L = 3.4 * fl, up = 0.2;
            const bx = _pt[0] - (vx / sp) * L, by = _pt[1] + up - (vy / sp) * L, bz = _pt[2] - (vz / sp) * L;
            this._beam(FLAME, MAGENTA, 0.9 * b, _pt[0], _pt[1] + up * 0.6, _pt[2], bx, by, bz, 0.5);
            this._beam(FLAME, CYAN, b, _pt[0], _pt[1] + up * 0.6, _pt[2],
                _pt[0] + (bx - _pt[0]) * 0.55, _pt[1] + (by - _pt[1]) * 0.55, _pt[2] + (bz - _pt[2]) * 0.55, 0.26);
            this._glow(CYAN, 0.7 * b * fl, _pt[0], _pt[1] + up, _pt[2], 1.0);
            this._speedLines(dt, vx / sp, vy / sp, vz / sp, sp, b);
        }
        if (this.sig > 0.01) this._glow(this.sigColor, 0.12 * this.sig, px, py, pz, 1.5);
        for (const r of this.rings) if (r.t < r.life) this._drawRing(r);

        // Quads not used this frame collapse to a point.
        this.pos.fill(0, this._q * 12);
        this.mesh.updateVerticesData("position", this.pos, false, false);
        this.mesh.updateVerticesData("color", this.col, false, false);
        this.mesh.updateVerticesData("uv", this.uv, false, false);
        this.mesh.updateVerticesData("shape", this.shape, false, false);
        const night = g.night.amount;
        // Day exposure needs far more light to glow, and some shade behind it.
        this.material.setFloat("power", POWER_DAY + (POWER_NIGHT - POWER_DAY) * night);
        this.material.setFloat("cover", 0.85 - 0.6 * night);
    }

    /** Lines of light standing in the air, rushed past. */
    _speedLines(dt, dx, dy, dz, sp, b) {
        const p = this.game.character.position, e = this.game.rig.camera.position;
        const SPAN = 46;
        for (let i = 0; i < LINES; i++) {
            const o = i * 4;
            this.lines[o + 2] -= (sp * dt) / SPAN;
            if (this.lines[o + 2] < 0) this._seedLine(i, 1);
            const a = this.lines[o], r = this.lines[o + 1], s = this.lines[o + 2];
            const along = s * SPAN - 9;
            // Across the path: right (dz, 0, -dx) and up.
            const x = p.x + dx * along + dz * Math.cos(a) * r;
            const y = p.y + dy * along + 1.4 + Math.abs(Math.sin(a)) * r * 0.9 - 0.8;
            const z = p.z + dz * along - dx * Math.cos(a) * r;
            const len = 1.4 + sp * 0.07 * this.lines[o + 3];
            // Never across the lens: lines close to the eye fade out.
            const near = Math.hypot(x - e.x, y - e.y, z - e.z);
            const k = b * Math.min(1, s * 5) * Math.min(1, Math.max(0, near - 2) / 3) * 0.95;
            if (k <= 0.01) continue;
            this._beam(LINE, i % 3 ? CYAN : MAGENTA, k, x, y, z, x + dx * len, y + dy * len, z + dz * len, 0.016 + 0.0026 * near);
        }
    }

    _drawRing(r) {
        const k = r.t / r.life, e = 1 - (1 - k) ** 3, R = r.r * (0.12 + 0.88 * e);
        // Two axes in the snow's plane.
        let ax = r.ny, ay = -r.nx, az = 0;
        const l = Math.hypot(ax, ay) || 1;
        ax /= l; ay /= l;
        const bx = r.ny * az - r.nz * ay, by = r.nz * ax - r.nx * az, bz = r.nx * ay - r.ny * ax;
        const x = r.x + r.nx * 0.25, y = r.y + r.ny * 0.25, z = r.z + r.nz * 0.25;
        this._quad(RING, r.c, (1 - k) * 1.1,
            x - (ax + bx) * R, y - (ay + by) * R, z - (az + bz) * R, -1, -1,
            x + (ax - bx) * R, y + (ay - by) * R, z + (az - bz) * R, 1, -1,
            x + (ax + bx) * R, y + (ay + by) * R, z + (az + bz) * R, 1, 1,
            x - (ax - bx) * R, y - (ay - by) * R, z - (az - bz) * R, -1, 1);
    }

    /** The light it throws on the snow and the rider (world/night.js pool). */
    light(lights) {
        const g = this.game, sun = g.night._daySun || 3;
        const dim = 1 - 0.75 * g.night.amount;
        const p = g.board.mesh.position;
        if (this.burn > 0.02) {
            const ch = g.character, sp = Math.max(1, ch.speed);
            const f = 0.85 + 0.3 * Math.random();
            lights.add(p.x - (ch.velocity.x / sp) * 1.1, p.y + 0.55, p.z - (ch.velocity.z / sp) * 1.1, 7,
                MAGENTA[0], MAGENTA[1], MAGENTA[2], sun * LIGHT * this.burn * f * dim);
        }
        if (this.sig > 0.02) {
            const c = this.sigColor;
            // From the camera's side of the board, so it lights the pose.
            const e = g.rig.camera.position, q = g.character.position;
            const dx = e.x - q.x, dz = e.z - q.z, d = Math.hypot(dx, dz) || 1;
            lights.add((p.x + q.x) / 2 + (dx / d) * 1.4, (p.y + q.y) / 2 + 0.9, (p.z + q.z) / 2 + (dz / d) * 1.4, 11,
                c[0] * 0.6 + 0.4, c[1] * 0.6 + 0.4, c[2] * 0.6 + 0.4, sun * LIGHT * 2.2 * this.sig * (1 - 0.25 * g.night.amount));
        }
    }
}

/** Brightness of the light sprites in day and night exposure, and of the pool light. */
const POWER_DAY = 9;
const POWER_NIGHT = 5;
const LIGHT = 1.6;

const _c0 = new Float32Array(3), _c1 = new Float32Array(3), _pt = new Float32Array(12);
