/**
 * The Drifthound's body and how it moves.
 *
 * The model is made in Blender (art/beast): one skin with its teeth, claws and
 * ice, in three levels of detail, on 34 bones. The coat is laid over it here,
 * at load time (coat.js). Shoulder about 2 m off the snow, nose to rump 3.4 m.
 *
 * `HoundRig.solve` poses it from a handful of numbers. The feet are placed
 * first and the legs reach for them, so they stay planted on the slope at any
 * speed and any lean of the body. The bones are transform nodes: a replay
 * records and moves `meshes` and gets the whole animal, wind in the coat
 * included. What is drawn follows them just before each frame.
 */

import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { loadMaps, loadModel } from "../../core/model.js";
import { bindMatrixArray, whenReady } from "../../core/gpuUtil.js";
import { beastMaterial, beastCaster } from "./flesh.js";
import { layCoat, packBones } from "./coat.js";

const TAU = Math.PI * 2;
/** Height of the point the trunk turns about; the kill's camera and contacts were set to it. */
const MID_Y = 1.34;
/** The rig's joints, standing, as in art/beast/shape.py: x to the left, y up, z ahead. */
const NECK = [0, 0.2, 0.92], NECK_LEN = 0.52;
/** Where the teeth meet, from the head's pivot. */
const BITE = [0, -0.1, 0.6];
const BLADE = [0.2, 1.93, 0.36], SHOULDER = [0.4, 1.29, 0.62], ELBOW = [0.445, 0.765, 0.47], WRIST = [0.36, 0.13, 0.72], TOE = [0.36, 0.055, 0.845];
const HIP = [0.3, 1.26, -0.72], KNEE = [0.345, 0.8, -0.47], HOCK = [0.29, 0.45, -0.98], BALL = [0.3, 0.09, -0.72];
/** Height of the point `paws` and the gait place, over the snow: the forepaw's wrist. */
const ANKLE = 0.13;
/** Where each foot is in the gallop, and where it stands: front left, front right, hind left, hind right. */
const FEET = [
    { s: 1, z: 0.72, off: 0.0, fore: true }, { s: -1, z: 0.72, off: 0.13, fore: true },
    { s: 1, z: -0.72, off: 0.5, fore: false }, { s: -1, z: -0.72, off: 0.62, fore: false },
];
/** Share of a stride each foot is down, and how far ahead and behind it reaches at full speed, m. */
const STANCE = 0.34, REACH = 0.84;
/** Where in the stride it is stretched out longest: just before a forepaw lands. */
const LONGEST = 0.93 * TAU;
/** Levels of detail: from this far, m; locks of hair, how much wider, the most joints in one. */
const LEVELS = [
    { from: 0, locks: 9400, wide: 0.9, seg: 4 },
    { from: 25, locks: 2500, wide: 1.55, seg: 2 },
    { from: 70, locks: 560, wide: 2.9, seg: 1 },
];
/** Bones that hang off another; the rest are placed from the root. */
const PARENT = { neck: "chest", head: "neck", jaw: "head", tongue: "jaw", drool: "jaw", snarl: "head", earL: "head", earR: "head", tail0: "rump", tail1: "tail0", tail2: "tail1", tail3: "tail2", bladeL: "chest", bladeR: "chest" };

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (v) => { const k = clamp(v); return k * k * (3 - 2 * k); };
const lerp = (a, b, k) => a + (b - a) * k;

const _a = new Vector3(), _b = new Vector3(), _k = new Vector3(), _d = new Vector3(), _x = new Vector3(), _y = new Vector3(), _z = new Vector3(), _v = new Vector3();
const _q = new Quaternion(), _p = new Quaternion(), _m = new Matrix();

/** The frame of a limb along `dir`: -y runs down it, z as near ahead as that allows. */
function frame(dir, out) {
    _y.copyFrom(dir).scaleInPlace(-1).normalize();
    _x.set(1, 0, 0);
    _x.subtractInPlace(_b.copyFrom(_y).scaleInPlace(_y.x)).normalize();
    Vector3.CrossToRef(_x, _y, _z);
    return Quaternion.RotationQuaternionFromAxisToRef(_x, _y, _z, out);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a, b) => Math.hypot(...sub(a, b));

/** A limb bone as modeled: how long, and how to undo its slant. */
function bone(from, to, s) {
    const rest = frame(new Vector3((to[0] - from[0]) * s, to[1] - from[1], to[2] - from[2]), new Quaternion());
    return { l: len(from, to), undo: rest.conjugate() };
}

export class HoundRig {
    constructor(scene, lifts, shadows, depth) {
        this.scene = scene;
        this.material = beastMaterial("drifthound", lifts, shadows);
        this.cast = beastCaster("drifthound", scene, shadows, depth);
        this.root = new TransformNode("drifthound", scene);
        this.root.rotationQuaternion = new Quaternion();
        /** The bones, and last the wind: what a replay records. */
        this.meshes = [];
        this.bones = {};
        const node = (name, parent, x, y, z) => {
            const n = new TransformNode("drifthound-" + name, scene);
            n.parent = parent;
            n.position.set(x, y, z);
            n.rotationQuaternion = new Quaternion();
            this.meshes.push(n);
            this.bones[name] = n;
            return n;
        };
        const N = this.bones, root = this.root;
        this.chest = node("chest", root, 0, MID_Y, 0);
        this.rump = node("rump", root, 0, MID_Y, 0);
        this.neck = node("neck", this.chest, ...NECK);
        this.head = node("head", this.neck, 0, 0.02, NECK_LEN);
        this.jaw = node("jaw", this.head, 0, -0.09, 0.16);
        node("tongue", this.jaw, 0, -0.01, 0.12);
        node("drool", this.jaw, 0, -0.03, 0.44);
        node("snarl", this.head, 0, 0, 0.5);
        node("earL", this.head, 0.17, 0.15, 0.055);
        node("earR", this.head, -0.17, 0.15, 0.055);
        node("tail0", this.rump, 0, 0.08, -1.0);
        node("tail1", N.tail0, 0, 0, -0.2);
        node("tail2", N.tail1, 0, -0.13, -0.32);
        node("tail3", N.tail2, 0, -0.19, -0.28);
        this.legs = FEET.map((f) => {
            const S = f.s > 0 ? "L" : "R", s = f.s;
            const leg = { ...f, foot: new Vector3(), end: new Vector3(), down: true, step: false, pitch: 0 };
            if (f.fore) {
                leg.blade = node("blade" + S, this.chest, BLADE[0] * s, BLADE[1] - MID_Y, BLADE[2]);
                leg.upper = node("upperF" + S, root, SHOULDER[0] * s, SHOULDER[1], SHOULDER[2]);
                leg.lower = node("foreF" + S, root, ELBOW[0] * s, ELBOW[1], ELBOW[2]);
                leg.paw = node("wristF" + S, root, WRIST[0] * s, WRIST[1], WRIST[2]);
                leg.toes = node("toesF" + S, leg.paw, 0, TOE[1] - WRIST[1], TOE[2] - WRIST[2]);
                leg.A = bone(SHOULDER, ELBOW, s); leg.B = bone(ELBOW, WRIST, s);
            } else {
                leg.upper = node("thighH" + S, root, HIP[0] * s, HIP[1], HIP[2]);
                leg.lower = node("shankH" + S, root, KNEE[0] * s, KNEE[1], KNEE[2]);
                leg.cannon = node("cannonH" + S, root, HOCK[0] * s, HOCK[1], HOCK[2]);
                leg.paw = node("toesH" + S, root, BALL[0] * s, BALL[1], BALL[2]);
                leg.A = bone(HIP, KNEE, s); leg.B = bone(KNEE, HOCK, s); leg.C = bone(HOCK, BALL, s);
            }
            return leg;
        });
        this.wind = node("wind", root, 0, 0, 0);
        this._out = new Float32Array(40 * 16);
        for (let i = 0; i < 40; i++) this._out[i * 16] = this._out[i * 16 + 5] = this._out[i * 16 + 10] = this._out[i * 16 + 15] = 1;
        /** Springs: tail and ears, tongue, coat. */
        this.soft = { tx: 0, ty: 0, tvx: 0, tvy: 0, ear: 0, earV: 0, tg: 0, tgV: 0, w: new Vector3(), wv: new Vector3(), at: new Vector3(), v: new Vector3(), fresh: true };
        this.levels = [];
        this.level = -1;
        this.triangles = 0;
        this._warm = 0;
        this.root.setEnabled(false);
        scene.onBeforeRenderObservable.add(() => this._draw());
    }

    // ---------------------------------------------------------------- build

    /** The model off the network, the coat on it, everything on the GPU. Behind the loading screen. */
    async load() {
        const [model, map, fur] = await Promise.all([loadModel("beast"), loadMaps("beast", this.scene), loadMaps("beast-fur", this.scene)]);
        fur.wrapU = fur.wrapV = Texture.CLAMP_ADDRESSMODE;
        this.material.setTexture("skinTex", map);
        this.material.setTexture("furTex", fur);
        this.cast.fur(fur);
        const { meta, parts } = model;
        // Bones by the model's numbers.
        this._order = meta.bones.map((n) => this.bones[n]);
        Quaternion.FromEulerAnglesToRef(meta.gape, 0, 0, this.jaw.rotationQuaternion);
        this._undo = this._order.map((n) => {
            for (let p = n, up = []; p; p = p.parent) { up.unshift(p); if (!p.parent) for (const q of up) q.computeWorldMatrix(true); }
            return n.getWorldMatrix().multiply(Matrix.Invert(this.root.getWorldMatrix())).invert();
        });
        this.jaw.rotationQuaternion.set(0, 0, 0, 1);
        LEVELS.forEach((L, i) => {
            const p = parts["l" + i], h = parts["h" + i], coat = layCoat(p, L.locks, { wide: L.wide, seg: L.seg });
            const n = p.position.length / 3, k = h.position.length / 3, m = new Mesh("drifthound-l" + i, this.scene);
            // Skin, then what is hard, then the coat, end to end in one mesh.
            const put = (kind, size, skin, hard) => {
                const a = new Float32Array((n + k) * size + coat[kind].length);
                a.set(skin);
                a.set(hard, n * size);
                a.set(coat[kind], (n + k) * size);
                m.setVerticesData(kind, a, false, size);
            };
            const each = (count, size, f) => { const a = new Float32Array(count * size); for (let v = 0; v < count; v++) f(a, v * size, v); return a; };
            // Colors are kept as square roots, so that dark hide has its steps.
            const color = (c) => Float32Array.from(c, (v, q) => (q % 4 < 3 ? (v / 255) ** 2 : v / 255));
            const blank = each(n + k, 2, (a, o) => a.set(meta.blank, o));
            put("position", 3, p.position, h.position);
            put("normal", 3, p.normal.map((v) => v / 127), h.normal.map((v) => v / 127));
            put("uv", 2, p.uv || blank.subarray(0, n * 2), blank.subarray(0, k * 2));
            put("color", 4, color(p.color), color(h.color));
            put("surf", 4, each(n, 4, (a, o, v) => { a[o] = p.surf[v * 2] / 255; a[o + 1] = p.surf[v * 2 + 1] / 255; }), h.surf.map((v) => v / 255));
            put("tangent", 3, new Float32Array(n * 3), new Float32Array(k * 3));
            put("skin", 3, each(n, 3, (a, o, v) => {
                const w = p.skin.subarray(v * 6, v * 6 + 6);
                a[o] = packBones(w[0], w[1], w[2]); a[o + 1] = w[3] / 255; a[o + 2] = w[4] / 255;
            }), each(k, 3, (a, o, v) => { a[o] = packBones(h.bone[v], h.bone[v], h.bone[v]); a[o + 1] = 1; }));
            const idx = new Uint32Array(p.index.length + h.index.length + coat.index.length);
            idx.set(p.index);
            idx.set(h.index.map((v) => v + n), p.index.length);
            idx.set(coat.index.map((v) => v + n + k), p.index.length + h.index.length);
            m.setIndices(idx);
            m.material = this.material;
            m.isPickable = false;
            m.alwaysSelectAsActiveMesh = true;
            m.doNotSyncBoundingInfo = true;
            m.renderingGroupId = 1;
            m.setEnabled(false);
            this.cast(m);
            this.levels.push(m);
        });
        this.triangles = this.levels[0].getTotalIndices() / 3;
    }

    async warmUp() {
        await this.load();
        this.root.setEnabled(true);
        this.solve({ phase: 0, run: 0 });
        for (const m of this.levels) {
            m.setEnabled(true);
            await whenReady(this.material, "drifthound", [m, false]);
            for (const c of this.cast.materials) await whenReady(c, c.name, [m, false]);
            m.setEnabled(false);
        }
        // It stays for the three frames drawn behind the loading screen, a level in each, so that
        // no pipeline is left to build when it first comes up out of the snow.
        this._warm = LEVELS.length;
        const drawn = this.scene.onAfterRenderObservable.add(() => {
            if (--this._warm > 0) return;
            this.scene.onAfterRenderObservable.remove(drawn);
            this.root.setEnabled(false);
        });
    }

    /** Before each frame: the skin to where the bones are, at the level the distance asks for. */
    _draw() {
        const on = this.root.isEnabled(), cam = this.scene.activeCamera;
        let want = -1;
        if (on && this.levels.length) {
            const c = cam.globalPosition, p = this.root.position;
            const d = Math.hypot(c.x - p.x, c.y - p.y - 1, c.z - p.z) * Math.min(1, cam.fov / 0.8);
            want = this._warm > 0 ? this._warm - 1 : d < LEVELS[1].from ? 0 : d < LEVELS[2].from ? 1 : 2;
        }
        if (want !== this.level) {
            this.levels[this.level]?.setEnabled(false);
            this.levels[want]?.setEnabled(true);
            this.level = want;
        }
        if (want < 0) return;
        this.root.computeWorldMatrix(true);
        // Parents come before what hangs on them.
        for (const n of this.meshes) n.computeWorldMatrix(true);
        for (let i = 0; i < this._order.length; i++) {
            this._undo[i].multiplyToRef(this._order[i].getWorldMatrix(), _m);
            _m.copyToArray(this._out, i * 16);
        }
        this.cast.bones(this._out, this.wind.position);
        bindMatrixArray(this.material, "bones", this._out);
        this.material.setVector3("sway", this.wind.position);
    }

    // ----------------------------------------------------------------- pose

    /**
     * Pose it. Everything is optional but `phase` and `run`.
     * @param {object} o
     * @param {number} o.phase the gallop, radians
     * @param {number} o.run 0 standing .. 1 flat out
     * @param {number} [o.dt] s since the last pose, for what swings
     * @param {number} [o.crouch] m the body drops
     * @param {number} [o.lean] radians the chest pitches down (up when negative)
     * @param {number} [o.neck] neck pitch, down positive
     * @param {number} [o.nod] head pitch on the neck
     * @param {number} [o.yaw] the neck's sweep to the side
     * @param {number} [o.tilt] head roll
     * @param {number} [o.jaw] radians open
     * @param {number} [o.twist] the chest's roll
     * @param {number} [o.leap] the lunge: -1 gathered to spring .. 1 flung out full length
     * @param {(x: number, z: number) => number} [o.ground] height of the snow, root space
     * @param {(Vector3 | null)[]} [o.paws] root-space places for the forepaws
     */
    solve(o) {
        const { phase: ph, run, crouch = 0, lean = 0, neck = 0, nod = 0, yaw = 0, tilt = 0, jaw = 0, twist = 0, leap = 0 } = o;
        const N = this.bones, dt = Math.min(0.05, o.dt || 0);
        const air = ease(Math.abs(leap));
        // Stretched out 1, bunched up -1.
        const ext = lerp(Math.cos(ph - LONGEST) * run, leap, air);
        const arch = Math.max(0, -ext), sag = Math.max(0, ext);
        // Up in the two flights of a stride, highest in the gathered one.
        const bob = (0.055 * Math.cos(ph - 0.42 * TAU) + 0.045 * Math.cos(2 * (ph - 0.42 * TAU)) - 0.05) * run * (1 - air) + 0.10 * Math.max(0, leap) - 0.13 * Math.max(0, -leap);
        // Nose down onto the forelegs, up as the hind legs drive.
        const pitch = 0.095 * Math.cos(ph - 0.17 * TAU) * run * (1 - air) - 0.10 * leap;
        const y = MID_Y - crouch + bob;
        const cp = pitch + 0.17 * arch - 0.07 * sag, rp = pitch * 0.6 - 0.25 * arch + 0.10 * sag;
        this.chest.position.set(0, y + 0.05 * arch, 0.075 * ext);
        // Its hindquarters ride higher than its chest sinks: it stalks, it does not squat.
        this.rump.position.set(0, y + 0.05 * arch + 0.05 + 0.55 * crouch, -0.085 * ext);
        const roll = 0.05 * Math.sin(ph + 0.6) * run * (1 - air);
        Quaternion.FromEulerAnglesToRef(lean + cp, yaw * 0.25, twist + roll, this.chest.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(-lean * 0.2 + rp + 0.09 * (1 - run), -yaw * 0.12, -twist * 0.3 - roll, this.rump.rotationQuaternion);
        // The head stays on what it is after while the body pumps behind it, thrust out as it stretches.
        Quaternion.FromEulerAnglesToRef(neck - cp * 0.9 + 0.07 * arch, yaw * 0.6, -roll * 0.5, this.neck.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(nod - cp * 0.1 - 0.05 * arch, yaw * 0.4, tilt - roll * 0.5, this.head.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(jaw, 0.04 * Math.sin(ph * 0.5) * run, 0, this.jaw.rotationQuaternion);
        // The lips draw back as it opens.
        const open = clamp(jaw / 0.9);
        N.snarl.position.set(0, 0.014 * open + 0.004, 0.5 - 0.016 * open);
        this._swing(dt, o, open);

        for (let i = 0; i < 4; i++) this._leg(this.legs[i], o, i, ph, run, leap, air);
    }

    /** What is not muscle: tail, ears, tongue, spit and coat, half a beat behind the rest. */
    _swing(dt, o, open) {
        const s = this.soft, N = this.bones, { run, phase: ph, yaw = 0, neck = 0, nod = 0, tilt = 0 } = o;
        this.root.computeWorldMatrix(true);
        // How the head moves over the ground, felt by the coat a moment later.
        this.neck.computeWorldMatrix(true);
        this.chest.computeWorldMatrix(true);
        this.head.computeWorldMatrix(true);
        const at = _v.copyFrom(this.head.getAbsolutePosition());
        if (s.fresh || !dt || Vector3.DistanceSquared(at, s.at) > 9) {
            s.fresh = false;
            s.at.copyFrom(at);
            s.v.setAll(0); s.w.setAll(0); s.wv.setAll(0);
        }
        if (dt > 0) {
            const vx = (at.x - s.at.x) / dt, vy = (at.y - s.at.y) / dt, vz = (at.z - s.at.z) / dt;
            s.at.copyFrom(at);
            // Pressed back by the wind of its own running, flung by every change of it.
            const push = (v) => -Math.sign(v) * Math.min(0.55, Math.abs(v) * 0.021);
            const k = 95, c = 9;
            for (const [a, v] of [["x", vx], ["y", vy * 1.6], ["z", vz]]) {
                const goal = push(v) - clamp((v - s.v[a]) * 0.05, -0.35, 0.35);
                s.v[a] += (v - s.v[a]) * Math.min(1, dt * 12);
                s.wv[a] += ((goal - s.w[a]) * k - s.wv[a] * c) * dt;
                s.w[a] = clamp(s.w[a] + s.wv[a] * dt, -0.9, 0.9);
            }
        }
        this.wind.position.copyFrom(s.w);
        const gx = 0.20 - 0.42 * run + 0.30 * Math.sin(ph - 1) * run, gy = 0.10 * Math.sin(ph * 0.5) * (0.4 + run) - yaw * 0.45;
        const ge = 0.25 * run + 0.5 * open, gt = 0.10 * open - 0.35 * run * open + 0.12 * Math.sin(ph + 1.2) * run;
        for (const [k, v, g, stiff, damp] of [["tx", "tvx", gx, 60, 7], ["ty", "tvy", gy, 45, 6], ["ear", "earV", ge, 160, 12], ["tg", "tgV", gt, 110, 9]]) {
            if (!dt) { s[k] = g; s[v] = 0; continue; }
            s[v] += ((g - s[k]) * stiff - s[v] * damp) * dt;
            s[k] += s[v] * dt;
        }
        const up = -s.w.y * 0.5;
        Quaternion.FromEulerAnglesToRef(s.tx * 0.6, s.ty * 0.7, 0, N.tail0.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(s.tx * 0.5 + 0.02 * s.tvx, s.ty * 0.8 - 0.03 * s.tvy, 0, N.tail1.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(s.tx * 0.35 + 0.05 * s.tvx, s.ty * 0.7 - 0.07 * s.tvy, 0, N.tail2.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(s.tx * 0.2 + 0.07 * s.tvx, s.ty * 0.5 - 0.09 * s.tvy, 0, N.tail3.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(-s.ear * 0.25 - up * 0.3, s.ear * 0.35, 0, N.earL.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(-s.ear * 0.25 - up * 0.3, -s.ear * 0.35, 0, N.earR.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(-s.tg * 0.8 + 0.12 * open, clamp(yaw * 0.25 - s.ty * 0.2, -0.3, 0.3), 0.12 * open, N.tongue.rotationQuaternion);
        // Spit hangs down whatever the jaw does, and trails.
        const hang = -(neck + nod + (o.jaw || 0) + (o.lean || 0)) + 0.62 + 0.55 * run + s.w.y * 0.6;
        Quaternion.FromEulerAnglesToRef(hang, 0, -tilt * 0.8, N.drool.rotationQuaternion);
    }

    _leg(L, o, i, ph, run, leap, air) {
        const { s, fore } = L;
        // Where in its stride the foot is: planted for a third of it, thrown ahead for the rest.
        let u = ph / TAU + L.off;
        u -= Math.floor(u);
        const reach = REACH * run;
        let fz, fy = 0, pitch = 0, flex = 0, load = 0;
        if (u < STANCE) {
            const k = u / STANCE;
            fz = reach * (1 - 2 * k);
            // Off the heel, then off the toes.
            const roll = ease((k - 0.55) / 0.45);
            pitch = (fore ? 0.95 : 0.85) * roll;
            fy = (fore ? 0.115 : 0.085) * roll;
            flex = -pitch;
            load = Math.sin(k * Math.PI);
        } else {
            const k = (u - STANCE) / (1 - STANCE), e = ease(k);
            fz = reach * (-Math.cos(k * Math.PI));
            fy = (Math.sin(k * Math.PI) ** 0.9 * (fore ? 0.52 : 0.44) + (fore ? 0.115 : 0.085) * (1 - e));
            // Tucked under as it comes through, spread and toes up to land.
            pitch = lerp(lerp(fore ? 0.95 : 0.85, fore ? 1.5 : 1.15, clamp(k * 3)), -0.30, ease((k - 0.25) / 0.65));
            flex = 0.45 * Math.sin(k * Math.PI) - 0.25 * ease((k - 0.7) / 0.3);
        }
        fy *= run; pitch *= run; flex *= run; load *= run;
        // Flung out in the lunge: claws first in front, off the hind toes behind.
        if (air > 0) {
            const out = leap > 0;
            fz = lerp(fz, fore ? (out ? 0.92 - 0.1 * s : -0.16) : (out ? -0.98 : 0.52), air);
            fy = lerp(fy, fore ? (out ? 0.62 + 0.08 * s : 0) : (out ? 0.12 : 0), air);
            pitch = lerp(pitch, fore ? (out ? -0.75 : 0.1) : (out ? 1.0 : 0), air);
            flex = lerp(flex, fore && out ? -0.35 : 0, air);
        }
        const down = u < STANCE || run < 0.05;
        L.step = down && !L.down;
        L.down = down;
        const f = L.foot, paw = fore && o.paws ? o.paws[i] : null;
        if (paw) {
            f.copyFrom(paw);
            pitch = 0.18; flex = 0.30; load = 1; fz = f.z - L.z;
        } else {
            const wide = (fore ? 0.36 : 0.3) * s * (1 - 0.32 * run * (1 - 0.6 * air));
            f.set(wide, ANKLE + fy, L.z + fz - (fore ? 0 : 0.19 * (1 - run)));
            f.y += o.ground ? o.ground(f.x, f.z) : 0;
        }

        // The joint, carried by its half of the body. The shoulder blade slides and turns on the ribs.
        if (fore) {
            const swing = clamp((fz - 0.05) / 0.85, -1.2, 1.2), a = -0.30 * swing;
            const by = 0.075 * load + 0.03 * Math.abs(swing) * run, bz = 0.085 * swing;
            L.blade.position.set(BLADE[0] * s, BLADE[1] - MID_Y + by, BLADE[2] + bz * 0.4);
            Quaternion.FromEulerAnglesToRef(a, 0, -0.10 * load * s, L.blade.rotationQuaternion);
            _a.set((SHOULDER[0] - BLADE[0]) * s, SHOULDER[1] - BLADE[1], SHOULDER[2] - BLADE[2]).rotateByQuaternionToRef(L.blade.rotationQuaternion, _a);
            _a.addInPlace(L.blade.position);
            _a.rotateByQuaternionToRef(this.chest.rotationQuaternion, _a).addInPlace(this.chest.position);
        } else {
            _a.set(HIP[0] * s, HIP[1] - MID_Y, HIP[2]).rotateByQuaternionToRef(this.rump.rotationQuaternion, _a).addInPlace(this.rump.position);
        }
        L.upper.position.copyFrom(_a);

        // What the two long bones reach for: the wrist, or the hock over the ball of the foot.
        const end = _d;
        if (fore) end.copyFrom(f);
        else {
            f.y -= ANKLE - BALL[1];
            const t = Math.atan2(f.z - _a.z, _a.y - f.y), k = 0.62 + 0.28 * (1 - run) + 0.42 * t + 0.35 * pitch * (u < STANCE ? -0.7 : 0.6);
            end.set(f.x - 0.01 * s, f.y + Math.cos(k) * L.C.l, f.z - Math.sin(k) * L.C.l);
        }
        const S0 = L.A.l, S1 = L.B.l, max = S0 + S1 - 0.015;
        end.subtractInPlace(_a);
        let l = end.length();
        if (l > max) { end.scaleInPlace(max / l); l = max; }
        const min = Math.abs(S0 - S1) + 0.06;
        if (l < min) { end.scaleInPlace(min / l); l = min; }
        const c = (S0 * S0 + l * l - S1 * S1) / (2 * S0 * l), h = Math.sqrt(Math.max(0, 1 - c * c)) * S0;
        // Across the limb in its own plane, the way the joint bends: elbows back, knees ahead.
        _k.set((-end.z * end.x) / (l * l), (-end.z * end.y) / (l * l), 1 - (end.z * end.z) / (l * l));
        if (_k.lengthSquared() < 1e-4) _k.set(0, 1, 0);
        _k.normalize().scaleInPlace(fore ? -h : h);
        _k.x += (fore ? 0.055 : 0.045) * s * clamp(h / 0.2);
        const mid = L.lower.position;
        mid.copyFrom(end).scaleInPlace((c * S0) / l).addInPlace(_a).addInPlace(_k);
        L.end.copyFrom(_a).addInPlace(end);
        this._point(L.upper, _v.copyFrom(mid).subtractInPlace(_a), L.A);
        this._point(L.lower, _v.copyFrom(L.end).subtractInPlace(mid), L.B);
        if (fore) {
            L.paw.position.copyFrom(L.end);
            Quaternion.FromEulerAnglesToRef(pitch, 0.07 * s * (1 - run), 0, L.paw.rotationQuaternion);
            Quaternion.FromEulerAnglesToRef(flex, 0, 0, L.toes.rotationQuaternion);
        } else {
            // If the leg could not reach, the foot comes with it.
            L.cannon.position.copyFrom(L.end);
            _v.copyFrom(f).subtractInPlace(L.end);
            this._point(L.cannon, _v, L.C);
            _v.normalize().scaleInPlace(L.C.l);
            L.end.addInPlace(_v);
            L.paw.position.copyFrom(L.end);
            Quaternion.FromEulerAnglesToRef(pitch, 0.10 * s * (1 - run), 0, L.paw.rotationQuaternion);
        }
        L.pitch = pitch;
    }

    /** Turn a limb's bone to run along `dir`. */
    _point(node, dir, B) {
        frame(dir, _q).multiplyToRef(B.undo, _p);
        node.rotationQuaternion.copyFrom(_p);
    }

    /** World position of the bite, between the canines, and the head's rotation. */
    mouth(out, rot = null) {
        this.root.computeWorldMatrix(true);
        this.chest.computeWorldMatrix(true);
        this.neck.computeWorldMatrix(true);
        this.head.computeWorldMatrix(true);
        Vector3.TransformCoordinatesFromFloatsToRef(BITE[0], BITE[1], BITE[2], this.head.getWorldMatrix(), out);
        if (rot) this.head.getWorldMatrix().decompose(undefined, rot, undefined);
        return out;
    }

    /** World position of foot `i`'s pads. */
    foot(i, out) {
        return Vector3.TransformCoordinatesToRef(this.legs[i].end, this.root.computeWorldMatrix(true), out);
    }
}
