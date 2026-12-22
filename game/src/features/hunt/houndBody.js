/**
 * The Drifthound's body: a hump of shoulder over a lean back end, forelegs like
 * a bear's, a long skull full of teeth, ice growing out of its spine and brow.
 * Shoulder about 2 m off the snow, nose to rump about 3.6 m.
 *
 * `HoundRig.solve` poses it from a handful of numbers. The feet are placed
 * first and the legs reach for them, so they stay planted on the slope at any
 * speed and any lean of the body.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { apply } from "../../world/lifts.js";
import { geo, tube, loft, blob, spike, coat, rng, ICE, EYE, MEAT, BONE, RAW, IVORY } from "./shapes.js";
import { fleshMaterial, caster } from "./flesh.js";

const FUR = [0.5, 0.52, 0.6], ROOT = [0.11, 0.11, 0.16], SOOT = [0.035, 0.034, 0.055], TIP = [0.84, 0.86, 0.92];
const HIDE = [0.24, 0.245, 0.3], GREY = [0.2, 0.2, 0.28], SKIN = [0.035, 0.022, 0.045], CLAW = [0.03, 0.028, 0.035];
const FROST = [0.55, 0.9, 1.0], EYES = [1.0, 0.1, 0.4];

const MID_Y = 1.34;
/** Neck pivot in the chest, head pivot along the neck, and where the teeth meet. */
const NECK = [0, 0.2, 0.92];
const NECK_LEN = 0.52;
const BITE = [0, -0.1, 0.6];
/** Shoulders in the chest, hips in the rump: x, y, z. Then the bones. */
const SHOULDER = [0.4, -0.05, 0.62], HIP = [0.33, -0.08, -0.72];
const FORE = [0.62, 0.62], HIND = [0.6, 0.64];
const ANKLE = 0.13;
/** Where each foot is in the gallop, and where it stands: front left, front right, hind left, hind right. */
const FEET = [
    { s: 1, z: 0.72, off: 0.0, fore: true }, { s: -1, z: 0.72, off: 0.13, fore: true },
    { s: 1, z: -0.72, off: 0.5, fore: false }, { s: -1, z: -0.72, off: 0.62, fore: false },
];

/** Fur lying back along the body: long and near black over the spine, dirty white below. */
const lie = (long, w, a = 0) => (x, y, z, nx, ny, nz, r) => {
    const top = Math.max(0, ny), k = r(), d = 0.7 + 0.6 * r();
    const saddle = Math.min(1, Math.max(0, (ny - 0.15 + (r() - 0.5) * 0.5) * 1.6));
    return {
        len: long * (0.5 + 0.75 * r()) * (1 + top * 0.4), w: w * (0.4 + 0.45 * r()), lift: 0.4 + 0.45 * top,
        dx: (r() - 0.5) * (0.4 + 0.7 * top), dy: ny < -0.2 ? -0.7 : -0.25 + 0.2 * top, dz: -1,
        root: mix(ROOT, SOOT, saddle).map((c) => c * d), tip: mix(mix(FUR, TIP, 0.2 + 0.8 * k), mix(SOOT, GREY, k), saddle * 0.92),
        a: typeof a === "function" ? a(x, y, z) : a,
    };
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function chestGeo() {
    const g = geo(), r = rng(11);
    const red = (x, y, z) => Math.max(0, Math.min(0.85, (z - 0.45) * 1.5)) * (y < 0.25 ? 1 : 0.45);
    loft(g, [
        [0, -0.04, -0.34, 0.3, 0.32], [0, 0, 0, 0.4, 0.46], [0, 0.08, 0.34, 0.5, 0.6], [0, 0.12, 0.62, 0.52, 0.64],
        [0, 0.12, 0.86, 0.42, 0.52], [0, 0.14, 1.04, 0.26, 0.32],
    ], 16, (t, nx, ny) => [...mix(HIDE, SOOT, 0.5 + 0.5 * ny), 0.2 + 0.4 * t]);
    coat(g, 0, g.idx.length, 2700, r, lie(0.27, 0.05, red));
    // Ice through the hide along the spine: shards leaning back, tallest over the hump.
    for (let i = 0; i < 9; i++) {
        const z = 0.86 - i * 0.14, h = 0.18 + 0.3 * Math.exp(-(((i - 2.5) / 2.4) ** 2)), s = (i % 2 ? -1 : 1) * 0.06;
        const y = 0.62 - Math.max(0, i - 3) * 0.045 - Math.max(0, 1 - i) * 0.12;
        tube(g, s, y, z, s * 2.2, y + h, z - h * 0.75, 0.055, 0.004, 5, FROST, ICE);
        tube(g, s * 0.4, y - 0.03, z - 0.06, s * -1.4, y + h * 0.55, z - 0.06 - h * 0.5, 0.036, 0.003, 4, FROST, ICE);
    }
    return g;
}

function rumpGeo() {
    const g = geo(), r = rng(12);
    loft(g, [
        [0, -0.02, 0.2, 0.32, 0.36], [0, -0.01, -0.15, 0.3, 0.32], [0, -0.03, -0.5, 0.34, 0.38], [0, -0.08, -0.82, 0.31, 0.36], [0, -0.1, -1.02, 0.17, 0.2],
    ], 14, (t, nx, ny) => [...mix(HIDE, SOOT, 0.5 + 0.5 * ny), 0.15]);
    coat(g, 0, g.idx.length, 1700, r, lie(0.24, 0.046, 0.15));
    for (let i = 0; i < 4; i++) {
        const z = -0.2 - i * 0.18, h = 0.16 - i * 0.025, s = (i % 2 ? -1 : 1) * 0.04;
        tube(g, s, 0.3 - i * 0.02, z, s * 2, 0.3 + h, z - h * 0.8, 0.036, 0.003, 5, FROST, ICE);
    }
    return g;
}

function neckGeo() {
    const g = geo(), r = rng(13);
    const red = (x, y, z) => 0.95 * Math.min(1, Math.max(0, (z + 0.1) * 1.6)) * (y < 0.05 ? 1 : 0.35);
    loft(g, [[0, 0, -0.3, 0.38, 0.44], [0, 0, 0.02, 0.34, 0.4], [0, 0.02, 0.32, 0.26, 0.29], [0, 0.03, 0.56, 0.2, 0.21]], 14,
        (t, nx, ny) => [...mix(ROOT, SOOT, 0.5 + 0.5 * ny), 0.3 + 0.6 * t]);
    coat(g, 0, g.idx.length, 1900, r, lie(0.27, 0.055, red));
    return g;
}

function headGeo() {
    const g = geo(), r = rng(14);
    const red = (x, y, z) => Math.max(0, Math.min(0.95, 0.15 + (z - 0.1) * 1.9)) * (y > 0.12 ? 0.45 : 1);
    // Skull, then the bare muzzle, wrinkled back off the teeth.
    loft(g, [
        [0, 0.03, -0.14, 0.17, 0.17], [0, 0.06, 0.04, 0.245, 0.2], [0, 0.07, 0.2, 0.235, 0.18], [0, 0.05, 0.34, 0.165, 0.14],
        [0, 0.02, 0.42, 0.13, 0.115],
    ], 14, (t, nx, ny) => [...mix(ROOT, SOOT, 0.5 + 0.5 * ny), 0.3 + 0.6 * t]);
    const furTo = g.idx.length;
    loft(g, [
        [0, 0.035, 0.33, 0.145, 0.115], [0, 0.03, 0.44, 0.128, 0.1], [0, 0.026, 0.49, 0.134, 0.104], [0, 0.02, 0.55, 0.114, 0.088],
        [0, 0.016, 0.6, 0.12, 0.092], [0, 0.01, 0.67, 0.104, 0.078], [0, 0.006, 0.73, 0.112, 0.082], [0, 0, 0.81, 0.09, 0.066], [0, -0.004, 0.86, 0.05, 0.04],
    ], 14, SKIN, 0.95);
    blob(g, 0, 0.05, 0.855, 0.05, 0.036, 0.04, [0.012, 0.01, 0.014], 0.6, 8);
    // Gums, and the upper teeth hanging out of them.
    for (const s of [1, -1]) {
        tube(g, s * 0.1, -0.05, 0.36, s * 0.085, -0.05, 0.76, 0.026, 0.024, 6, RAW, MEAT);
        spike(g, s * 0.078, -0.045, 0.775, s * 0.086, -0.235, 0.8, 0.027, IVORY, BONE, 6);
        for (let i = 0; i < 6; i++) {
            const z = 0.7 - i * 0.062, l = [0.075, 0.09, 0.105, 0.09, 0.08, 0.06][i] * (0.85 + 0.3 * r());
            spike(g, s * (0.09 + i * 0.004), -0.05, z, s * (0.094 + i * 0.004), -0.055 - l, z - 0.012, 0.02, IVORY, BONE, 5);
        }
        for (let i = 0; i < 2; i++) spike(g, s * (0.018 + i * 0.027), -0.04, 0.83 - i * 0.015, s * (0.018 + i * 0.028), -0.105, 0.835 - i * 0.015, 0.012, IVORY, BONE, 4);
        // The brow: a hard slanted ridge of ice-crusted bone over a sunken eye.
        tube(g, s * 0.055, 0.105, 0.47, s * 0.21, 0.2, 0.25, 0.04, 0.05, 6, GREY, 0.3, true);
        blob(g, s * 0.137, 0.105, 0.37, 0.05, 0.05, 0.06, [0.01, 0.006, 0.012], 0, 8);
        // The eye itself, narrow, slanted down to the nose.
        tube(g, s * 0.118, 0.092, 0.437, s * 0.178, 0.125, 0.385, 0.013, 0.02, 6, EYES, EYE, true);
        // Ears laid flat back, one of them torn.
        spike(g, s * 0.17, 0.17, 0.02, s * 0.29, 0.25, s > 0 ? -0.3 : -0.2, 0.085, GREY, 0.2, 4);
        // Horns of ice, back and out and up again.
        const H = [[0.12, 0.2, 0.1], [0.22, 0.36, -0.06], [0.33, 0.44, -0.27], [0.38, 0.58, -0.45], [0.36, 0.76, -0.54]], R = [0.062, 0.052, 0.038, 0.022, 0.003];
        for (let i = 0; i < 4; i++) tube(g, s * H[i][0], H[i][1], H[i][2], s * H[i + 1][0], H[i + 1][1], H[i + 1][2], R[i], R[i + 1], 7, FROST, ICE);
        // Whisker bristles off the cheek.
        for (let i = 0; i < 9; i++) spike(g, s * 0.17, -0.02 - r() * 0.08, 0.2 + r() * 0.16, s * (0.24 + r() * 0.1), -0.12 - r() * 0.14, 0.05 + r() * 0.1, 0.028, GREY, 0.95, 3);
    }
    coat(g, 0, furTo, 1000, r, (x, y, z, nx, ny, nz, q) => (z > 0.3 && y < 0.12 ? null : { ...lie(0.17, 0.034, red)(x, y, z, nx, ny, nz, q), lift: 0.3 }));
    // The roof of the mouth.
    loft(g, [[0, -0.05, 0.2, 0.1, 0.02], [0, -0.05, 0.5, 0.09, 0.02], [0, -0.045, 0.78, 0.06, 0.016]], 8, RAW, MEAT);
    return snub(g, 0.3);
}

/** A shorter, heavier muzzle than it was drawn with. */
function snub(g, z0) {
    for (let i = 0; i < g.pos.length; i += 3) {
        const d = g.pos[i + 2] - z0;
        if (d <= 0) continue;
        g.pos[i + 2] = z0 + d * 0.8;
        g.pos[i] *= 1 + Math.min(0.14, d * 0.6);
        g.pos[i + 1] *= 1 + Math.min(0.18, d * 0.8);
    }
    return g;
}

function jawGeo() {
    const g = geo(), r = rng(15);
    loft(g, [
        [0, 0, -0.04, 0.13, 0.08], [0, -0.03, 0.12, 0.135, 0.07], [0, -0.045, 0.32, 0.105, 0.05], [0, -0.045, 0.52, 0.085, 0.045], [0, -0.03, 0.62, 0.045, 0.03],
    ], 12, SKIN, 0.95);
    const n = g.idx.length;
    coat(g, 0, n, 160, r, (x, y, z, nx, ny) => (ny > 0.1 || z > 0.42 ? null : {
        len: 0.12 + 0.12 * r(), w: 0.03, dx: 0, dy: -0.8, dz: -0.7, root: ROOT, tip: FUR, a: 0.95,
    }));
    for (const s of [1, -1]) {
        tube(g, s * 0.09, 0.012, 0.1, s * 0.066, 0.0, 0.56, 0.024, 0.02, 6, RAW, MEAT);
        spike(g, s * 0.062, 0.0, 0.565, s * 0.068, 0.165, 0.575, 0.023, IVORY, BONE, 6);
        for (let i = 0; i < 6; i++) {
            const z = 0.49 - i * 0.062;
            spike(g, s * (0.072 + i * 0.004), 0.01, z, s * (0.076 + i * 0.004), 0.075 + 0.03 * r(), z - 0.01, 0.017, IVORY, BONE, 5);
        }
        spike(g, s * 0.02, -0.005, 0.605, s * 0.02, 0.05, 0.615, 0.011, IVORY, BONE, 4);
    }
    // The tongue.
    loft(g, [[0, 0.01, 0.05, 0.05, 0.02], [0, 0.03, 0.25, 0.052, 0.018], [0, 0.03, 0.45, 0.045, 0.013], [0, 0.015, 0.56, 0.022, 0.008]], 8, RAW, MEAT);
    return snub(g, 0.14);
}

function tailGeo() {
    const g = geo(), r = rng(16);
    loft(g, [[0, 0, 0.05, 0.1, 0.1], [0, -0.05, -0.3, 0.09, 0.09], [0, -0.16, -0.65, 0.07, 0.07], [0, -0.22, -0.95, 0.03, 0.03]], 8, ROOT, 0.1);
    coat(g, 0, g.idx.length, 600, r, lie(0.3, 0.05, 0.05));
    return g;
}

/** An upper leg: from the joint down to the elbow or the knee. */
function thighGeo(L, R, seed) {
    const g = geo(), r = rng(seed);
    loft(g, [[0, 0.04, 0, R * 0.2, R * 0.3], [0, -0.06, 0, R * 0.6, R * 0.8], [0, -L * 0.4, 0, R * 0.84, R], [0, -L - 0.03, 0, R * 0.5, R * 0.56]], 10,
        [...HIDE, 0.3]);
    // The shoulder's own fur, long enough to run into the flank's.
    coat(g, 0, 180, 420, r, () => ({
        len: 0.17 + 0.14 * r(), w: 0.034, lift: 0.35, dx: 0, dy: -0.7, dz: -0.8, root: ROOT, tip: mix(FUR, TIP, r()), a: 0.2,
    }));
    coat(g, 0, g.idx.length, 700, r, (x, y, z, nx, ny, nz) => ({
        len: 0.13 + 0.12 * r(), w: 0.026, lift: 0.5, dx: 0, dy: -1, dz: -0.6, root: ROOT, tip: mix(FUR, TIP, r()), a: Math.min(0.8, 0.15 - y),
    }));
    return g;
}

/** A shin and its paw, the ankle ANKLE above the pads. */
function shinGeo(L, R, paw, seed) {
    const g = geo(), r = rng(seed);
    loft(g, [[0, 0.05, 0, R * 0.95, R * 1.05], [0, -L * 0.35, 0, R * 0.78, R * 0.95], [0, -L * 0.8, 0.0, R * 0.62, R * 0.7], [0, -L - 0.02, 0.02, R * 0.8, R * 0.85]], 9,
        (t) => [...mix(ROOT, FUR, 0.4 - 0.2 * t), 0.45 + 0.5 * t]);
    coat(g, 0, g.idx.length, 460, r, (x, y, z, nx, ny, nz) => ({
        len: 0.1 + 0.1 * r(), w: 0.022, lift: 0.3, dx: 0, dy: -1, dz: nz < 0 ? -0.7 : -0.1, root: ROOT, tip: mix(GREY, TIP, r()), a: Math.min(0.95, 0.3 - y * 0.9),
    }));
    const i0 = g.idx.length;
    blob(g, 0, -L - 0.05, 0.08, paw, 0.085, paw * 1.25, mix(ROOT, FUR, 0.4), 0.95, 10);
    coat(g, i0, g.idx.length, 150, r, (x, y, z, nx, ny) => (ny < -0.3 ? null : { len: 0.05, w: 0.016, lift: 0.15, dx: 0, dy: -0.2, dz: 0.6, root: ROOT, tip: FUR, a: 0.95 }));
    for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * paw * 0.52, z = 0.08 + paw * (1.12 - 0.1 * Math.abs(i - 1.5));
        blob(g, x, -L - 0.07, z - 0.02, paw * 0.3, 0.05, 0.07, mix(ROOT, FUR, 0.3), 0.95, 6);
        tube(g, x, -L - 0.055, z + 0.02, x * 1.12, -L - 0.07, z + 0.12, 0.024, 0.017, 6, CLAW, 0.5);
        spike(g, x * 1.12, -L - 0.07, z + 0.12, x * 1.16, -L - 0.135, z + 0.2, 0.017, CLAW, 0.5, 6);
    }
    return g;
}


const _a = new Vector3(), _b = new Vector3(), _k = new Vector3(), _d = new Vector3(), _x = new Vector3(), _y = new Vector3(), _z = new Vector3();

/** Turn a limb mesh so its -y runs along `dir`, its z as near forward as that allows. */
function aim(mesh, at, dir) {
    _y.copyFrom(dir).scaleInPlace(-1).normalize();
    _x.set(1, 0, 0);
    _x.subtractInPlace(_b.copyFrom(_y).scaleInPlace(_y.x)).normalize();
    Vector3.CrossToRef(_x, _y, _z);
    mesh.position.copyFrom(at);
    Quaternion.RotationQuaternionFromAxisToRef(_x, _y, _z, mesh.rotationQuaternion);
}

export class HoundRig {
    constructor(scene, lifts, shadows, depth) {
        this.material = fleshMaterial("drifthound", lifts, shadows, 1);
        const cast = caster("drifthound", scene, shadows, depth);
        this.root = new TransformNode("drifthound", scene);
        this.root.rotationQuaternion = new Quaternion();
        this.meshes = [];
        const part = (name, g, parent, p = [0, 0, 0]) => {
            const m = new Mesh("drifthound-" + name, scene);
            apply(m, g);
            m.material = this.material;
            m.isPickable = false;
            m.alwaysSelectAsActiveMesh = true;
            m.renderingGroupId = 1;
            m.parent = parent;
            m.position.set(...p);
            m.rotationQuaternion = new Quaternion();
            cast(m);
            this.meshes.push(m);
            return m;
        };
        this.chest = part("chest", chestGeo(), this.root, [0, MID_Y, 0]);
        this.rump = part("rump", rumpGeo(), this.root, [0, MID_Y, 0]);
        this.neck = part("neck", neckGeo(), this.chest, NECK);
        this.head = part("head", headGeo(), this.neck, [0, 0.02, NECK_LEN]);
        this.jaw = part("jaw", jawGeo(), this.head, [0, -0.09, 0.16]);
        this.tail = part("tail", tailGeo(), this.rump, [0, 0, -0.98]);
        const fu = thighGeo(FORE[0], 0.2, 21), fl = shinGeo(FORE[1], 0.115, 0.135, 22);
        const hu = thighGeo(HIND[0], 0.21, 23), hl = shinGeo(HIND[1], 0.095, 0.115, 24);
        this.legs = FEET.map((f, i) => ({
            ...f, u: part("thigh" + i, f.fore ? fu : hu, this.root), l: part("shin" + i, f.fore ? fl : hl, this.root),
            foot: new Vector3(), down: true, step: false,
        }));
        this.triangles = this.meshes.reduce((n, m) => n + m.getTotalIndices() / 3, 0);
        this.root.setEnabled(false);
    }

    /**
     * Pose it. Everything is optional but `phase` and `run`.
     * @param {object} o
     * @param {number} o.phase the gallop, radians
     * @param {number} o.run 0 standing .. 1 flat out
     * @param {number} [o.crouch] m the body drops
     * @param {number} [o.lean] radians the chest pitches down (up when negative)
     * @param {number} [o.neck] neck pitch, down positive
     * @param {number} [o.nod] head pitch on the neck
     * @param {number} [o.yaw] the neck's sweep to the side
     * @param {number} [o.tilt] head roll
     * @param {number} [o.jaw] radians open
     * @param {number} [o.twist] the chest's roll
     * @param {(x: number, z: number) => number} [o.ground] height of the snow, root space
     * @param {(Vector3 | null)[]} [o.paws] root-space places for the forepaws
     */
    solve(o) {
        const { phase, run, crouch = 0, lean = 0, neck = 0, nod = 0, yaw = 0, tilt = 0, jaw = 0, twist = 0 } = o;
        const ph = phase, flex = Math.sin(ph) * run;
        const bob = (0.11 * Math.sin(ph + 0.9) - 0.05) * run;
        const y = MID_Y - crouch + bob;
        this.chest.position.set(0, y, 0);
        this.rump.position.set(0, y, 0);
        Quaternion.FromEulerAnglesToRef(lean + 0.17 * flex, yaw * 0.25, twist, this.chest.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(-lean * 0.2 - 0.2 * flex, -yaw * 0.12, -twist * 0.3, this.rump.rotationQuaternion);
        // The head stays level while the body pumps under it.
        Quaternion.FromEulerAnglesToRef(neck - 0.13 * flex, yaw * 0.6, 0, this.neck.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(nod - 0.05 * flex, yaw * 0.4, tilt, this.head.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(jaw, 0, 0, this.jaw.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(0.25 - 0.35 * run + 0.22 * Math.sin(ph - 1), 0.3 * Math.sin(ph * 0.5) - yaw * 0.4, 0, this.tail.rotationQuaternion);

        for (let i = 0; i < 4; i++) {
            const L = this.legs[i];
            const rest = L.fore ? SHOULDER : HIP, S = L.fore ? FORE : HIND, body = L.fore ? this.chest : this.rump;
            // The joint, carried by its half of the body.
            _a.set(rest[0] * L.s, rest[1], rest[2]);
            _a.rotateByQuaternionToRef(body.rotationQuaternion, _a);
            _a.addInPlace(body.position);
            // The foot: planted for a third of the stride, thrown forward for the rest.
            let u = ph / (Math.PI * 2) + L.off;
            u -= Math.floor(u);
            const reach = 0.78 * run, st = 0.34;
            let fz, fy = 0;
            if (u < st) fz = reach * (1 - (2 * u) / st);
            else {
                const k = (u - st) / (1 - st);
                fz = reach * (-Math.cos(k * Math.PI));
                fy = Math.sin(k * Math.PI) * (L.fore ? 0.5 : 0.42) * run;
            }
            const down = u < st || run < 0.05;
            L.step = down && !L.down;
            L.down = down;
            const f = L.foot;
            const paw = L.fore && o.paws ? o.paws[i] : null;
            if (paw) f.copyFrom(paw);
            else {
                f.set((L.fore ? 0.36 : 0.3) * L.s * (1 - 0.35 * run), ANKLE + fy, L.z + fz);
                f.y += o.ground ? o.ground(f.x, f.z) : 0;
            }
            // Two bones to it; elbows bend back, knees forward.
            _d.copyFrom(f).subtractInPlace(_a);
            const max = S[0] + S[1] - 0.02;
            let l = _d.length();
            if (l > max) { _d.scaleInPlace(max / l); l = max; }
            l = Math.max(l, 0.25);
            const c = (S[0] * S[0] + l * l - S[1] * S[1]) / (2 * S[0] * l);
            const h = Math.sqrt(Math.max(0, 1 - c * c)) * S[0];
            const bend = L.fore ? -1 : 1;
            // Across the limb in its own plane, pointing the way the joint bends.
            _k.set(0, -_d.z * _d.y / (l * l), 1 - (_d.z * _d.z) / (l * l));
            _k.x = -_d.z * _d.x / (l * l);
            if (_k.lengthSquared() < 1e-4) _k.set(0, 1, 0);
            _k.normalize().scaleInPlace(h * bend);
            _k.x += 0.05 * L.s;
            _x.copyFrom(_d).scaleInPlace((c * S[0]) / l);
            const knee = L.knee || (L.knee = new Vector3());
            knee.copyFrom(_a).addInPlace(_x).addInPlace(_k);
            const end = L.end || (L.end = new Vector3());
            end.copyFrom(_a).addInPlace(_d);
            const v = L.v || (L.v = new Vector3());
            aim(L.u, _a, v.copyFrom(knee).subtractInPlace(_a));
            aim(L.l, knee, v.copyFrom(end).subtractInPlace(knee));
        }
    }

    /** World position of the bite, between the canines, and the head's rotation. */
    mouth(out, rot = null) {
        this.head.computeWorldMatrix(true);
        Vector3.TransformCoordinatesFromFloatsToRef(BITE[0], BITE[1], BITE[2], this.head.getWorldMatrix(), out);
        if (rot) this.head.getWorldMatrix().decompose(undefined, rot, undefined);
        return out;
    }

    /** World position of foot `i`'s pads. */
    foot(i, out) {
        const L = this.legs[i];
        return Vector3.TransformCoordinatesToRef(L.end, this.root.computeWorldMatrix(true), out);
    }
}
