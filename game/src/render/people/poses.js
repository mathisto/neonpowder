/**
 * People who sit or stand still: a skeleton put in a pose once, and the
 * wardrobe's clothes bent to it on the CPU. The bones are figure.js's and the
 * bending is charSkin.wgsl's.
 *
 * A pose is written in the person's own frame: x to the right, y up, z the way
 * they face. Angles are [yaw, pitch, roll] with pitch forward, as in figure.js.
 */

import {
    BIND, BONE_COUNT, B_ROOT, B_SPINE, B_CHEST, B_NECK, B_HEAD, B_HOOD, B_UPPER_L, B_UPPER_R, B_THIGH_L, B_THIGH_R, solveTwoBone,
} from "../../character/figure.js";
import { ALONG, SPLAY, BOOT_AHEAD, ANKLE_UP, SOLE, SKI_SOLE } from "../../character/stance.js";
import { invertRigid, mul, setFrameFromDir } from "../../core/mat4.js";

const THIGH = 0.44, SHIN = 0.37, UPPER = 0.28, FORE = 0.26;

const _inv = new Float32Array(BONE_COUNT * 16);
{
    const b = new Float32Array(16);
    for (let i = 0; i < BONE_COUNT; i++) {
        setFrameFromDir(b, 0, ...BIND.subarray(i * 9, i * 9 + 9));
        invertRigid(_inv, i * 16, b, 0);
    }
}

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => add(a, b, -1);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** X, Y and Z of a body turned by yaw, then pitched forward, then rolled. */
export function basis([yaw = 0, pitch = 0, roll = 0]) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    const x = [cy, 0, -sy], y = [sy * sp, cp, cy * sp], z = [sy * cp, -sp, cy * cp];
    return [add([x[0] * cr, x[1] * cr, x[2] * cr], y, -sr), add([y[0] * cr, y[1] * cr, y[2] * cr], x, sr), z];
}

/** `v` carried along as the direction `a` swings the short way to `b`. */
function carry(a, b, v) {
    const k = cross(a, b), c = dot(a, b);
    if (c < -0.999) return [-v[0], -v[1], -v[2]];
    const q = dot(k, v) / (1 + c), w = cross(k, v);
    return [v[0] * c + w[0] + k[0] * q, v[1] * c + w[1] + k[1] * q, v[2] * c + w[2] + k[2] * q];
}

/** A matrix of three axes and an origin. */
const frame = (x, y, z, o) => new Float32Array([...x, 0, ...y, 0, ...z, 0, ...o, 1]);

/**
 * @typedef {object} Pose
 * @property {number[]} hip the pelvis
 * @property {number[]} [pelvis] angles
 * @property {number[]} [chest]
 * @property {number[]} [head]
 * @property {{ at: number[], dir?: number[], thumb?: number[], elbow?: number[] }[]} hands left, right: wrist, fingers' way, thumb's way, elbow's way
 * @property {{ at: number[], turn?: number[] }[]} [feet] left, right: ankle, angles of the foot
 * @property {{ lead: number, turn: number[] }} [board] the foot strapped to it, and how the board lies
 * @property {boolean} [skis] on both feet
 * @property {number[]} [knee] which way the knees bend
 */

/**
 * @param {Pose} s
 * @returns {{ world: Float32Array, skin: Float32Array, gear: { part: string, m: Float32Array }[], knee: number[], neck: number[], up: number[] }}
 */
export function solve(s) {
    const world = new Float32Array(BONE_COUNT * 16), skin = new Float32Array(BONE_COUNT * 16), gear = [];
    const set = (b, at, dir, front) => setFrameFromDir(world, b * 16, ...at, ...dir, ...front);
    const P = basis(s.pelvis || [0, 0, 0]), C = basis(s.chest || s.pelvis || [0, 0, 0]), H = basis(s.head || [0, 0, 0]);
    const mid = unit(add(P[1], C[1])), spine = add(s.hip, P[1], 0.11), chest = add(spine, mid, 0.20);
    set(B_ROOT, s.hip, P[1], P[2]);
    set(B_SPINE, spine, mid, unit(add(P[2], C[2])));
    set(B_CHEST, chest, C[1], C[2]);
    const neck = add(chest, C[1], 0.20), head = add(neck, unit(add(C[1], H[1])), 0.09);
    set(B_NECK, neck, unit(add(C[1], H[1])), unit(add(C[2], H[2])));
    set(B_HEAD, head, H[1], H[2]);
    set(B_HOOD, head, unit(add(C[1], H[1])), unit(add(C[2], H[2])));

    const joint = [0, 0, 0];
    for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1, h = s.hands[i], b = i ? B_UPPER_R : B_UPPER_L;
        const from = add(add(chest, C[0], side * 0.185), C[1], 0.14);
        // Out of reach: as far as the arm goes.
        let to = h.at;
        const far = Math.hypot(...sub(to, from));
        if (far > (UPPER + FORE) * 0.985) to = add(from, sub(to, from), (UPPER + FORE) * 0.985 / far);
        solveTwoBone(...from, ...to, ...(h.elbow || [side * 0.6, -0.5, -0.6]), UPPER, FORE, joint);
        const o = b * 9, rest = add(add([0, 0, 0], C[0], BIND[o + 3]), C[1], BIND[o + 4]);
        const d1 = unit(sub(joint, from)), d2 = unit(sub(to, joint));
        const f1 = carry(unit(rest), d1, C[2]), f2 = carry(d1, d2, f1);
        set(b, from, d1, f1);
        set(b + 1, joint, d2, f2);
        const d3 = unit(h.dir || d2);
        set(b + 2, to, d3, h.thumb || carry(d2, d3, f2));
    }

    // Feet: free, or held by what is strapped to them.
    const feet = [0, 1].map((f) => {
        const q = s.feet[f], F = basis(q.turn || [0, 0, 0]);
        return { at: q.at, toe: F[2], up: F[1], x: F[0] };
    });
    if (s.board) {
        const f = s.board.lead, k = f ? -1 : 1, [yaw, ...rest] = s.board.turn;
        // The right foot leads with the board's other end, toes to the other side.
        const B = basis([yaw + (f ? Math.PI : 0), ...rest.map((v) => v * k)]), foot = feet[f];
        const tx = Math.cos(SPLAY), tz = Math.sin(SPLAY) * k;
        foot.toe = add(add([0, 0, 0], B[0], tx), B[2], tz);
        foot.up = B[1];
        const o = add(add(add(foot.at, B[0], tx * BOOT_AHEAD), B[1], -SOLE - ANKLE_UP), B[2], tz * BOOT_AHEAD - ALONG * k);
        gear.push({ part: "board", m: frame(...B, o) });
    }
    if (s.skis) {
        for (const f of feet) gear.push({ part: "ski", m: frame(f.x, f.up, f.toe, add(f.at, f.up, -SKI_SOLE - ANKLE_UP)) });
    }
    const knee = [0, 0, 0];
    for (let f = 0; f < 2; f++) {
        const side = f ? 1 : -1, b = f ? B_THIGH_R : B_THIGH_L, { at, toe, up } = feet[f];
        const from = add(add(s.hip, P[0], side * 0.10), P[1], -0.05), k = s.knee || [side * 0.12, 0.8, 0.6];
        solveTwoBone(...from, ...at, ...k, THIGH, SHIN, joint);
        const d1 = unit(sub(joint, from)), d2 = unit(sub(at, joint)), f1 = carry(P[1].map((v) => -v), d1, P[2]);
        set(b, from, d1, f1);
        set(b + 1, joint, d2, carry(d1, d2, f1));
        set(b + 2, at, toe, up);
        for (let i = 0; i < 3; i++) knee[i] += joint[i] / 2;
    }
    for (let b = 0; b < BONE_COUNT; b++) mul(skin, b * 16, world, b * 16, _inv, b * 16);
    return { world, skin, gear, knee, neck, up: C[1] };
}

/**
 * Bend streams from the wardrobe (npc/wardrobe.js, `assemble`) to a pose, as
 * charSkin.wgsl does: a blend of the bones, squared up, about the joint.
 */
export function bend(st, skin) {
    const n = st.pos.length / 3, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
    const m = new Float64Array(9), c = new Float64Array(9);
    for (let i = 0; i < n; i++) {
        const cx = st.center[i * 3], cy = st.center[i * 3 + 1], cz = st.center[i * 3 + 2];
        let ox = 0, oy = 0, oz = 0, sum = 0;
        m.fill(0);
        for (let k = 0; k < 4; k++) {
            const w = st.bw[i * 4 + k];
            if (w < 0.004) continue;
            const b = st.bi[i * 4 + k] * 16;
            sum += w;
            for (let r = 0; r < 3; r++) { m[r] += skin[b + r] * w; m[3 + r] += skin[b + 4 + r] * w; m[6 + r] += skin[b + 8 + r] * w; }
            ox += w * (skin[b] * cx + skin[b + 4] * cy + skin[b + 8] * cz + skin[b + 12]);
            oy += w * (skin[b + 1] * cx + skin[b + 5] * cy + skin[b + 9] * cz + skin[b + 13]);
            oz += w * (skin[b + 2] * cx + skin[b + 6] * cy + skin[b + 10] * cz + skin[b + 14]);
        }
        for (let k = 0; k < 9; k++) m[k] /= sum;
        if (st.bw[i * 4] < 0.995) {
            for (let j = 0; j < 4; j++) {
                for (let a = 0; a < 3; a++) {
                    const p = ((a + 1) % 3) * 3, q = ((a + 2) % 3) * 3;
                    for (let r = 0; r < 3; r++) c[a * 3 + r] = m[p + (r + 1) % 3] * m[q + (r + 2) % 3] - m[p + (r + 2) % 3] * m[q + (r + 1) % 3];
                }
                const d = 1 / Math.max(m[0] * c[0] + m[1] * c[1] + m[2] * c[2], 0.12);
                for (let k = 0; k < 9; k++) m[k] = 0.5 * (m[k] + c[k] * d);
            }
            const x = unit([m[0], m[1], m[2]]), y = unit(add([m[3], m[4], m[5]], x, -(x[0] * m[3] + x[1] * m[4] + x[2] * m[5]))), z = cross(x, y);
            m.set(x, 0); m.set(y, 3); m.set(z, 6);
        }
        const px = st.pos[i * 3] - cx, py = st.pos[i * 3 + 1] - cy, pz = st.pos[i * 3 + 2] - cz;
        const nx = st.nrm[i * 3], ny = st.nrm[i * 3 + 1], nz = st.nrm[i * 3 + 2];
        const o = [ox / sum, oy / sum, oz / sum];
        for (let r = 0; r < 3; r++) {
            pos[i * 3 + r] = o[r] + m[r] * px + m[3 + r] * py + m[6 + r] * pz;
            nrm[i * 3 + r] = m[r] * nx + m[3 + r] * ny + m[6 + r] * nz;
        }
    }
    return { pos, nrm };
}
