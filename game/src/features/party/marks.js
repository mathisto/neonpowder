/**
 * What the party modes put in the world: a beam of light over whoever is it, a
 * ring on the snow under them, the burning snowball and its halo, and the
 * burst. All the light is one mesh and one draw; the ball is a second.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

import { S } from "../../core/settings.js";
import { whenReady } from "../../core/gpuUtil.js";
import glowVert from "./partyGlow.vertex.wgsl?raw";
import glowFrag from "./partyGlow.fragment.wgsl?raw";
import ballVert from "./partyBall.vertex.wgsl?raw";
import ballFrag from "./partyBall.fragment.wgsl?raw";

const STORE = ShaderStore.ShadersStoreWGSL;
STORE.partyGlowVertexShader = glowVert;
STORE.partyGlowPixelShader = glowFrag;
STORE.partyBallVertexShader = ballVert;
STORE.partyBallPixelShader = ballFrag;

const ITEMS = 8;
const BEAM = 0, RING = 1, HALO = 2, SHOCK = 3, FLASH = 4;
/** The colors of the game's palette, linear. */
export const LIME = [0.66, 1.0, 0.04];
export const CYAN = [0.02, 0.88, 1.0];
const AMBER = [1.0, 0.42, 0.06];
const RED = [1.0, 0.07, 0.1];
/** Light against day snow and against the night, in scene units (settings.js `exposure` is 0.105). */
const DAY = 9, NIGHT = 2.6;

const _n = new Vector3();

export function heatColor(h, out) {
    const a = Math.min(1, Math.max(0, (h - 0.15) / 0.4)), b = Math.min(1, Math.max(0, (h - 0.55) / 0.4));
    for (let i = 0; i < 3; i++) {
        const c = CYAN[i] + (AMBER[i] - CYAN[i]) * a;
        out[i] = c + (RED[i] - c) * b;
    }
    return out;
}

export class Marks {
    constructor(game) {
        this.calm = matchMedia("(prefers-reduced-motion: reduce)");
        this.g = game;
        const { scene, shadows, depthPass } = game;
        const glow = new Mesh("partyGlow", scene);
        glow.renderingGroupId = 2;
        glow.alwaysSelectAsActiveMesh = true;
        glow.doNotSyncBoundingInfo = true;
        glow.isPickable = false;
        const vd = new VertexData();
        vd.positions = [];
        vd.indices = [];
        for (let i = 0; i < ITEMS; i++) {
            vd.positions.push(-1, -1, i, 1, -1, i, 1, 1, i, -1, 1, i);
            vd.indices.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
        }
        vd.applyToMesh(glow);
        const m = new ShaderMaterial("partyGlow", scene, { vertex: "partyGlow", fragment: "partyGlow" }, {
            attributes: ["position"],
            uniforms: ["viewProjection", "camRight", "camUp", "cameraPos", "itemPos", "itemShape", "itemColor", "itemUp"],
            shaderLanguage: ShaderLanguage.WGSL, needAlphaBlending: true,
        });
        m.backFaceCulling = false;
        m.disableDepthWrite = true;
        m.alphaMode = Constants.ALPHA_PREMULTIPLIED;
        m.needAlphaBlending = () => true;
        glow.material = m;
        this.glow = glow;
        this.glowMat = m;
        this.pos = new Float32Array(ITEMS * 4);
        this.shape = new Float32Array(ITEMS * 4);
        this.color = new Float32Array(ITEMS * 4);
        this.up = new Float32Array(ITEMS * 4);
        this.right = new Vector3(1, 0, 0);
        this.upv = new Vector3(0, 1, 0);

        const ball = new Mesh("partyBall", scene);
        ball.renderingGroupId = 1;
        ball.isPickable = false;
        ball.alwaysSelectAsActiveMesh = true;
        ball.doNotSyncBoundingInfo = true;
        sphere(20, 28).applyToMesh(ball);
        const b = new ShaderMaterial("partyBall", scene, { vertex: "partyBall", fragment: "partyBall" }, {
            attributes: ["position"],
            uniforms: ["world", "viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR", "ambientIntensity", "heat", "beat", "power"],
            shaderLanguage: ShaderLanguage.WGSL,
        });
        b.backFaceCulling = false;
        ball.material = b;
        this.ball = ball;
        this.ballMat = b;
        shadows.registerCaster(ball, (c) => {
            const d = new ShaderMaterial("partyBallDepth" + c, scene, { vertex: "liftDepth", fragment: "terrainDepth" }, {
                attributes: ["position"], uniforms: ["world", "lightViewProjection"],
                shaderLanguage: ShaderLanguage.WGSL, defines: ["BOARD_CASCADE " + c],
            });
            d.backFaceCulling = false;
            return d;
        }, 2);
        const pre = new ShaderMaterial("partyBallPrepass", scene, { vertex: "liftPrepass", fragment: "prepassMoving" }, {
            attributes: ["position"], uniforms: ["world", "viewProjection"], shaderLanguage: ShaderLanguage.WGSL,
        });
        pre.backFaceCulling = false;
        depthPass.registerCaster(ball, pre);

        this.bursts = [];
        this.time = 0;
        this.roll = 0;
        this._c = [0, 0, 0];
        this.hide();
    }

    async warmUp() {
        this._uniforms();
        this.glow.isVisible = this.ball.isVisible = true;
        await whenReady(this.glowMat, "party glow", [this.glow, false]);
        await whenReady(this.ballMat, "party ball", [this.ball, false]);
        this.hide();
    }

    hide() {
        this.glow.isVisible = false;
        this.ball.isVisible = false;
        this.bursts.length = 0;
        this.n = 0;
    }

    /** Start a frame: forget last frame's marks, keep the bursts going. */
    begin(dt) {
        this.n = 0;
        this.time += dt;
        const k = this.g.night.amount || 0;
        this.power = DAY + (NIGHT - DAY) * k;
        this.ball.isVisible = false;
        for (let i = this.bursts.length - 1; i >= 0; i--) {
            const b = this.bursts[i];
            b.t += dt / b.life;
            if (b.t >= 1) { this.bursts.splice(i, 1); continue; }
            b.x += b.vx * dt;
            b.z += b.vz * dt;
            const y = this.g.terrain.heightAt(b.x, b.z) + (b.kind === SHOCK ? 0 : 1.1);
            this._item(b.kind, b.x, y, b.z, b.r0 + (b.r1 - b.r0) * (1 - (1 - b.t) ** 3), 0, b.t, b.power * this.power, b.c, 0.5);
        }
    }

    _item(kind, x, y, z, w, h, t, strength, c, cover) {
        if (this.n >= ITEMS) return;
        const o = this.n++ * 4;
        this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z; this.pos[o + 3] = kind;
        this.shape[o] = w; this.shape[o + 1] = h; this.shape[o + 2] = t; this.shape[o + 3] = strength;
        this.color[o] = c[0]; this.color[o + 1] = c[1]; this.color[o + 2] = c[2]; this.color[o + 3] = cover;
        this.g.terrain.normalAt(x, z, _n);
        this.up[o] = _n.x; this.up[o + 1] = _n.y; this.up[o + 2] = _n.z;
    }

    /** The beam and ring over a rider. `mine`: over the player it is a ring alone. */
    over(b, c, mine, k = 1) {
        const y = Math.min(b.y, this.g.terrain.heightAt(b.x, b.z));
        const cam = this.g.rig.camera.position;
        const d = Math.hypot(b.x - cam.x, b.z - cam.z);
        // Never thinner than a few pixels, however far away.
        if (!mine) this._item(BEAM, b.x, y, b.z, Math.max(1.5, d * 0.02), 70 + d * 0.3, this.time, 1.1 * k * this.power, c, 0.75);
        this._item(RING, b.x, y, b.z, mine ? 1.5 : 1.9, 0, this.time, 0.75 * k * this.power, c, 0.7);
    }

    /** The ball at (x, y, z), radius r, how hot, and where it is in its beat (0..1). */
    drawBall(x, y, z, r, heat, beat, spin) {
        this.roll += spin;
        const m = this.ball;
        m.position.set(x, y, z);
        m.scaling.setAll(r * (1 + 0.1 * beat * (0.4 + heat)));
        m.rotation.set(this.roll, 0.7, 0);
        m.computeWorldMatrix(true);
        m.isVisible = true;
        this.heat = heat;
        this.beat = beat;
        const col = heatColor(heat, this._c);
        this._item(HALO, x, y, z, r * (3.4 + 1.6 * beat + heat), 0, this.time, (0.35 + 0.65 * beat * (0.4 + 0.6 * heat)) * this.power, col, 0.25);
    }

    /** The ball goes off, on the snow at (x, y, z), carried along with the rider it was with. */
    burst(x, y, z, b) {
        const vx = (b ? b.vx : 0) * 0.6, vz = (b ? b.vz : 0) * 0.6;
        const add = (kind, r0, r1, life, power, c) => this.bursts.push({ kind, x, y: kind === SHOCK ? y : y + 1.1, z, vx, vz, r0, r1, life, power, c, t: 0 });
        // With reduced motion the light swells softly instead of flashing.
        add(FLASH, 2.5, 7, 0.26, this.calm.matches ? 0.4 : 1.9, [1, 0.8, 0.5]);
        add(HALO, 1.5, 4.5, 0.4, 0.8, RED);
        add(SHOCK, 1, 9, 0.5, 1.1, AMBER);
    }

    /** A tag or a hit: a small ring of light that goes with the rider. On the player it stays out of the way. */
    spark(b, c, mine) {
        const k = mine ? 0.45 : 1, vx = b.vx, vz = b.vz;
        this.bursts.push({ kind: HALO, x: b.x, y: b.y + 1, z: b.z, vx, vz, r0: 0.5, r1: mine ? 1.4 : 2.4, life: 0.3, power: 1.3 * k, c, t: 0 });
        this.bursts.push({ kind: SHOCK, x: b.x, y: b.y, z: b.z, vx, vz, r0: 0.5, r1: mine ? 2.6 : 5, life: 0.4, power: 0.9 * k, c, t: 0 });
    }

    end() {
        this.glow.isVisible = this.n > 0;
        for (let i = this.n; i < ITEMS; i++) this.shape[i * 4 + 3] = 0;
        if (this.n || this.ball.isVisible) this._uniforms();
    }

    _uniforms() {
        const { rig, sky } = this.g, cam = rig.camera, v = cam.getViewMatrix().m;
        this.right.set(v[0], v[4], v[8]);
        this.upv.set(v[1], v[5], v[9]);
        const m = this.glowMat;
        m.setVector3("camRight", this.right);
        m.setVector3("camUp", this.upv);
        m.setVector3("cameraPos", cam.position);
        m.setArray4("itemPos", this.pos);
        m.setArray4("itemShape", this.shape);
        m.setArray4("itemColor", this.color);
        m.setArray4("itemUp", this.up);
        const b = this.ballMat;
        b.setVector3("cameraPos", cam.position);
        b.setVector3("sunDir", sky.sunDir);
        b.setColor3("sunRadiance", sky.sunRadiance);
        b.setArray4("shR", sky.sh);
        b.setFloat("ambientIntensity", S.ambientIntensity);
        b.setFloat("heat", this.heat || 0);
        b.setFloat("beat", this.beat || 0);
        b.setFloat("power", this.power || DAY);
    }
}

function sphere(lat, lon) {
    const vd = new VertexData();
    const p = [], idx = [];
    for (let i = 0; i <= lat; i++) {
        const th = (i / lat) * Math.PI, y = Math.cos(th), r = Math.sin(th);
        for (let j = 0; j <= lon; j++) {
            const ph = (j / lon) * Math.PI * 2;
            const x = r * Math.cos(ph), z = r * Math.sin(ph);
            // A thrown-together lumpiness, the same all the way round the seam.
            const k = 1 + 0.05 * Math.sin(x * 5 + y * 3) + 0.04 * Math.sin(z * 7 - y * 4) + 0.03 * Math.sin(x * 9 + z * 8);
            p.push(x * k, y * k, z * k);
        }
    }
    for (let i = 0; i < lat; i++) {
        for (let j = 0; j < lon; j++) {
            const a = i * (lon + 1) + j, b = a + lon + 1;
            idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    }
    vd.positions = p;
    vd.indices = idx;
    return vd;
}
