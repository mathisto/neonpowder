/**
 * Snow guns: fan guns on poles at the edge of groomed runs, each throwing a
 * plume onto the whale it has built (terrain/groom.js places both).
 *
 * Three parts:
 *   - the guns, a model drawn as thin instances (render/hardware), the barrel
 *     and the fan apart from the stand;
 *   - the plumes, a static grid of quads whose vertex shader flies every grain
 *     from its index and the time (shaders/snowGunPlume.vertex.wgsl), drawn with
 *     the snowfall's fragment shader;
 *   - riding through a plume: a whiteout over the screen and the fan's roar.
 *
 * Real fan guns throw 30 to 50 m and run mostly at night, which is why the
 * whale is already there when the rider arrives (docs/research/17-snow.md).
 * Here every gun runs, harder at night.
 */

import { MILL } from "../core/course.js";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";

import { S } from "../core/settings.js";
import { whenReady } from "../core/gpuUtil.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import { whalesIn } from "../terrain/groom.js";
import { Hardware, nameTag } from "../render/hardware/hardware.js";
import { sponsorOf } from "../brands/brands.js";
import plumeVert from "../shaders/snowGunPlume.vertex.wgsl?raw";

/** Most plumes drawn at once, and grains in each. Matches the shader's arrays. */
const MAX_GUNS = 6;
const PER_GUN = 2600;
/** Guns are built within this reach of the rider, m. */
const REACH = 420;
/** Barrel height above the snow, its elevation and the jet's decay time. */
const MOUTH_H = 4.4;
const ELEV = (15 * Math.PI) / 180;
const JET_TAU = 2.6;
/** Terminal fall speed of a fresh snow pellet, m/s. */
const FALL = 2.2;
const FALL_TAU = 0.3;
/** Wraps the plume clock at a whole number of every gun's cycle, near enough. */
const TIME_WRAP = 3600;

/** A small plate on each side of the barrel, behind the trunnion. */
const GUN_MARKS = [{ on: "x", at: [-0.42, 0], out: 0.2, mark: "badge", tall: 0.40, ground: [0.23, 0.23, 0.05] }];

/** The fan's turn, radians a second. */
const FAN_RATE = 23;
const _aim = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

// Separate vectors: a material keeps a reference to what it is given.
const _r = new Vector3(), _u = new Vector3(), _f = new Vector3(), _w = new Vector3();
const _params = new Vector4();

let registered = false;
function register() {
    if (registered) return;
    registered = true;
    ShaderStore.ShadersStoreWGSL["snowGunPlumeVertexShader"] = plumeVert;
}

export class SnowGuns {
    /**
     * @param {object} o
     * @param {import("@babylonjs/core/scene").Scene} o.scene
     * @param {import("./lifts.js").Lifts} o.lifts its material maker
     * @param {*} o.terrain @param {*} o.shadows @param {*} o.depthPass
     * @param {import("../vfx/particles.js").SprayField} o.spray its shared lighting
     * @param {import("./night.js").Night} o.night
     * @param {*} o.sfx
     */
    constructor(o) {
        register();
        this.scene = o.scene;
        this.terrain = o.terrain;
        this.hf = o.lifts.hf;
        this.spray = o.spray;
        this.night = o.night;
        this.sfx = o.sfx;
        /** @type {Map<string, object>} guns in reach, by cell key */
        this.active = new Map();
        this._cpuVersion = -1;
        this._dirty = true;
        this._t = 0;
        /** 0..1: how deep in a plume the camera is, for tests and the overlay. */
        this.whiteout = 0;
        /** Guns drawn this frame. */
        this.drawn = 0;

        /** The gun itself, a model (art/machines/gun.py): what stands, what tilts, and the fan. */
        const hw = this.hardware = new Hardware("gun", {
            scene: o.scene, sky: o.lifts.sky, shadows: o.shadows, lifts: o.lifts, night: o.night, depthPass: o.depthPass,
        });
        hw.marked({ decals: GUN_MARKS });
        o.night.addConsumers(...hw.materials);
        const still = { moving: false, cascades: 3 };
        this._stand = hw.set([["stand0", 18], ["stand1", 60], ["stand2", REACH * 1.5]], 32, still);
        this._barrel = hw.set([["barrel0", 18], ["barrel1", 60], ["barrel2", REACH * 1.5]], 32, { ...still, marked: true });
        this._fan = hw.set([["fan", 40]], 8, { shadow: false });

        this.plume = buildPlumeMesh(this.scene);
        this.plumeMat = this._makePlumeMaterial(o.spray, o.shadows);
        this.plume.material = this.plumeMat;
        this.plume.renderingGroupId = 2;
        o.night.addConsumers(this.plumeMat);
        this._mouth = new Float32Array(MAX_GUNS * 4);
        this._vel = new Float32Array(MAX_GUNS * 4);

        this.veil = document.createElement("div");
        this.veil.className = "whiteout";
        this.veil.setAttribute("aria-hidden", "true");
        document.body.appendChild(this.veil);
    }

    _makePlumeMaterial(spray, shadows) {
        const m = new ShaderMaterial(
            "snowGunPlume", this.scene, { vertex: "snowGunPlume", fragment: "snowfall" },
            {
                attributes: ["position"],
                uniforms: [
                    "viewProjection", "cameraPos", "camRight", "camUp", "camFwd",
                    "snowTime", "gunMouth", "gunVel", "windVec", "plumeParams",
                    "sunDir", "sunRadiance", "shR",
                    "cascadeMatrices", "cascadeSplits", "cascadeParams",
                    "shadowTexel", "shadowSoftness", "shadowBias",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                    "ambientIntensity",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                samplers: ["skyLUT", "cascade0", "cascade1", "cascade2"],
                shaderLanguage: ShaderLanguage.WGSL,
                needAlphaBlending: true,
            }
        );
        m.backFaceCulling = false;
        m.disableDepthWrite = true;
        m.alphaMode = Constants.ALPHA_COMBINE;
        m.needAlphaBlending = () => true;
        m.setTexture("skyLUT", spray.sky.lut);
        for (let i = 0; i < CASCADE_COUNT; i++) m.setTexture("cascade" + i, shadows.maps[i]);
        return m;
    }

    async warmUp() {
        await this.hardware.warmUp();
        await whenReady(this.plumeMat, "snow-gun plumes", [this.plume, false]);
    }

    /**
     * @param {number} dt
     * @param {import("@babylonjs/core/Cameras/camera").Camera} camera
     * @param {*} ch the rider
     */
    update(dt, camera, ch) {
        if (dt > 0) this._t = (this._t + dt) % TIME_WRAP;
        const p = ch.position;
        if (this.hf.cpuVersion !== this._cpuVersion) {
            this._cpuVersion = this.hf.cpuVersion;
            for (const g of this.active.values()) g.ok = false;
            this._dirty = true;
        }
        const keep = new Set();
        for (const w of MILL ? [] : whalesIn(p.x - REACH, p.z - REACH, p.x + REACH, p.z + REACH)) {
            const key = w.ci + "," + w.cj;
            keep.add(key);
            if (!this.active.has(key)) {
                this.active.set(key, { w, key, ok: false, name: nameTag(sponsorOf("snow-gun", [w.ci, w.cj])) });
                this._dirty = true;
            }
        }
        for (const key of this.active.keys()) {
            if (!keep.has(key)) { this.active.delete(key); this._dirty = true; }
        }
        if (this._dirty) {
            this._dirty = false;
            for (const g of this.active.values()) if (!g.ok) this._solve(g);
        }
        this._draw(camera);
        this._plumes(dt, camera, p);
    }

    /** Ground heights, the aim, and the launch speed that lands on the whale. */
    _solve(g) {
        const { w } = g;
        const t = this.terrain;
        if (!this.hf.covers(w.gx, w.gz, 4) || !this.hf.covers(w.x, w.z, 4)) { g.ok = false; g.ready = false; return; }
        // A gun owns one immutable site. Most heightfield swaps move the
        // window without moving either endpoint of its ballistic arc.
        const gy = t.heightAt(w.gx, w.gz);
        const top = t.heightAt(w.x, w.z) + 0.3;
        g.ok = true;
        if (g.ready && g.gy === gy && g.top === top) return;
        g.ready = true;
        g.gy = gy;
        g.top = top;
        const dx = w.x - w.gx, dz = w.z - w.gz;
        const D = Math.hypot(dx, dz);
        g.dx = dx / D; g.dz = dz / D;
        g.mouth = [w.gx + g.dx * 0.9 * Math.cos(ELEV), g.gy + MOUTH_H + 0.9 * Math.sin(ELEV), w.gz + g.dz * 0.9 * Math.cos(ELEV)];
        // Bisect the speed: landing short or long of the whale's center.
        let lo = 4, hi = 40;
        for (let i = 0; i < 24; i++) {
            const s = (lo + hi) / 2;
            const r = flight(s, g.mouth[1], top);
            if (r.x < D - 0.9 * Math.cos(ELEV)) lo = s; else hi = s;
        }
        g.speed = (lo + hi) / 2;
        g.tLand = Math.min(7, Math.max(1.5, flight(g.speed, g.mouth[1], top).t));
    }

    _draw(camera) {
        const hw = this.hardware, ce = Math.cos(ELEV), se = Math.sin(ELEV);
        hw.begin(camera);
        for (const g of this.active.values()) {
            if (!g.ready) continue;
            const { dx, dz } = g, x = g.w.gx, z = g.w.gz, d = hw.distance(x, z);
            this._stand.stand(d, x, g.gy, z, 1, 1, 1, dz, -dx);
            // The barrel's own axes: across the throw, up from it, and along it.
            _aim[0] = dz; _aim[2] = -dx;
            _aim[4] = -dx * se; _aim[5] = ce; _aim[6] = -dz * se;
            _aim[8] = dx * ce; _aim[9] = se; _aim[10] = dz * ce;
            _aim[12] = x; _aim[13] = g.gy + MOUTH_H; _aim[14] = z;
            this._barrel.add(_aim, d);
            this._barrel.mark(0, g.name);
            const fan = this._fan.next(d);
            if (!fan) continue;
            const { buf: b, o } = fan, a = (this._t * FAN_RATE) % (2 * Math.PI), c = Math.cos(a), n = Math.sin(a), back = hw.meta.fan;
            for (let i = 0; i < 3; i++) {
                b[o + i] = _aim[i] * c + _aim[4 + i] * n;
                b[o + 4 + i] = _aim[4 + i] * c - _aim[i] * n;
                b[o + 8 + i] = _aim[8 + i];
                b[o + 12 + i] = _aim[12 + i] + _aim[8 + i] * back;
            }
            b[o + 3] = b[o + 7] = b[o + 11] = 0;
            b[o + 15] = 1;
        }
        hw.end();
    }

    _plumes(dt, camera, rider) {
        const nightAmt = this.night ? this.night.amount : 0;
        const cam = camera.position;
        // The nearest guns ahead win the plume slots.
        const list = [];
        for (const g of this.active.values()) {
            if (!g.ready) continue;
            const d = Math.hypot(g.w.x - cam.x, g.w.z - cam.z);
            list.push([d - Math.max(0, g.w.z - rider.z) * 0.3, g, d]);
        }
        list.sort((a, b) => a[0] - b[0]);
        this._mouth.fill(0);
        this._vel.fill(0);
        let white = 0, roar = 0;
        const n = Math.min(MAX_GUNS, list.length);
        for (let i = 0; i < n; i++) {
            const g = list[i][1];
            const o = i * 4;
            this._mouth[o] = g.mouth[0]; this._mouth[o + 1] = g.mouth[1]; this._mouth[o + 2] = g.mouth[2];
            this._mouth[o + 3] = g.tLand;
            const c = Math.cos(ELEV) * g.speed;
            this._vel[o] = g.dx * c; this._vel[o + 1] = Math.sin(ELEV) * g.speed; this._vel[o + 2] = g.dz * c;
            this._vel[o + 3] = 0.7 + 0.3 * nightAmt;
            white = Math.max(white, inPlume(g, cam));
            const dg = Math.hypot(g.mouth[0] - cam.x, g.mouth[1] - cam.y, g.mouth[2] - cam.z);
            roar += 1 / (1 + (dg / 14) * (dg / 14));
        }
        this.drawn = n;
        this.plume.isVisible = n > 0;

        // Ease in fast, out slower: you burst into the cloud and come out of it.
        const k = Math.min(1, dt * (white > this.whiteout ? 6 : 2.5));
        this.whiteout += (white - this.whiteout) * k;
        this.veil.style.opacity = (0.72 * this.whiteout).toFixed(3);
        this.sfx?.snowGun?.(Math.min(1, roar), this.whiteout);

        if (!this.plume.isVisible) return;
        const m = this.plumeMat;
        const v = camera.getViewMatrix();
        m.setVector3("cameraPos", cam);
        m.setVector3("camRight", _r.set(v.m[0], v.m[4], v.m[8]));
        m.setVector3("camUp", _u.set(v.m[1], v.m[5], v.m[9]));
        m.setVector3("camFwd", _f.set(v.m[2], v.m[6], v.m[10]));
        m.setFloat("snowTime", this._t);
        m.setArray4("gunMouth", this._mouth);
        m.setArray4("gunVel", this._vel);
        const wa = (S.windDirection * Math.PI) / 180;
        const ws = 1.3 * S.windStrength;
        m.setVector3("windVec", _w.set(Math.sin(wa) * ws, 0, Math.cos(wa) * ws));
        const engine = this.scene.getEngine();
        const pxPerRad = engine.getRenderHeight() / (2 * Math.tan(camera.fov * 0.5));
        _params.set(PER_GUN, pxPerRad, JET_TAU, FALL);
        m.setVector4("plumeParams", _params);
        this.spray._pushShared(m);
    }

    dispose() {
        this.plume.dispose();
        this.plumeMat.dispose();
        this.veil.remove();
    }
}

/**
 * Where a grain launched at speed s (at ELEV, no wind) crosses height `top` on
 * the way down: horizontal distance x and time t. The shader's own formulas.
 */
function flight(s, y0, top) {
    const vx = s * Math.cos(ELEV), vy = s * Math.sin(ELEV);
    let apex = false, py = y0;
    for (let t = 0.02; t < 14; t += 0.02) {
        const f = JET_TAU * (1 - Math.exp(-t / JET_TAU));
        const y = y0 + vy * f - FALL * (t - FALL_TAU * (1 - Math.exp(-t / FALL_TAU)));
        if (y < py) apex = true;
        if (apex && y <= top) return { x: vx * f, t };
        py = y;
    }
    return { x: vx * JET_TAU, t: 14 };
}

/** 0..1: how deep inside gun g's plume the point is. */
function inPlume(g, c) {
    let best = 0;
    const vx = Math.cos(ELEV) * g.speed, vy = Math.sin(ELEV) * g.speed;
    for (let i = 1; i <= 10; i++) {
        const u = i / 10, t = u * g.tLand;
        const f = JET_TAU * (1 - Math.exp(-t / JET_TAU));
        const x = g.mouth[0] + g.dx * vx * f;
        const z = g.mouth[2] + g.dz * vx * f;
        const y = g.mouth[1] + vy * f - FALL * (t - FALL_TAU * (1 - Math.exp(-t / FALL_TAU)));
        const R = 0.6 + 0.14 * g.speed * f + 1.2 * u;
        const d = Math.hypot(c.x - x, c.y - y, c.z - z);
        const k = 1 - Math.min(1, Math.max(0, (d - 0.5 * R) / (0.9 * R)));
        best = Math.max(best, k * (0.4 + 0.6 * u));
    }
    return best;
}

/** Static quads for every plume grain: `position` = (index, cornerX, cornerY). */
function buildPlumeMesh(scene) {
    const n = MAX_GUNS * PER_GUN;
    const pos = new Float32Array(n * 12);
    const idx = new Uint32Array(n * 6);
    const C = [-1, -1, 1, -1, 1, 1, -1, 1];
    for (let i = 0; i < n; i++) {
        for (let c = 0; c < 4; c++) {
            const o = (i * 4 + c) * 3;
            pos[o] = i; pos[o + 1] = C[c * 2]; pos[o + 2] = C[c * 2 + 1];
        }
        const b = i * 4, q = i * 6;
        idx[q] = b; idx[q + 1] = b + 1; idx[q + 2] = b + 2;
        idx[q + 3] = b; idx[q + 4] = b + 2; idx[q + 5] = b + 3;
    }
    const mesh = new Mesh("snowGunPlume", scene);
    const vd = new VertexData();
    vd.positions = pos;
    vd.indices = idx;
    vd.applyToMesh(mesh, false);
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    mesh.metadata = { triangles: n * 2, vertices: n * 4 };
    return mesh;
}
