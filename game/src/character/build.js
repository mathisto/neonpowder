/**
 * The people's model, from Blender (art/rider, docs/models/rider.md): what
 * the player, the crowd, the ghost and the Drifthound's leavings are cut from.
 */

import { loadModel, loadMaps, modelMesh } from "../core/model.js";
import {
    BIND, B_ROOT, B_SPINE, B_CHEST, B_NECK, B_HEAD, B_HOOD, B_UPPER_L, B_UPPER_R, B_THIGH_L, B_THIGH_R,
} from "./figure.js";
import { SLOT } from "./palette.js";

/** Streams the pose shaders read (shaders/lib/charSkin.wgsl), for a material's attribute list. */
export const POSE_STREAMS = ["position", "normal", "center", "boneIdx", "boneWt", "sway"];

// Pairs of bones that meet at a joint, and the bone that starts there (pose.py has the same list).
const JOINTS = [
    [B_ROOT, B_SPINE, B_SPINE], [B_SPINE, B_CHEST, B_CHEST], [B_CHEST, B_NECK, B_NECK], [B_NECK, B_HEAD, B_HEAD], [B_CHEST, B_HEAD, B_NECK],
    [B_CHEST, B_HOOD, B_NECK], [B_NECK, B_HOOD, B_HEAD], [B_ROOT, B_CHEST, B_SPINE], [B_HEAD, B_HOOD, B_HEAD],
];
for (const a of [B_UPPER_L, B_UPPER_R]) JOINTS.push([B_CHEST, a, a], [B_SPINE, a, a], [B_NECK, a, a], [a, a + 1, a + 1], [a + 1, a + 2, a + 2]);
for (const t of [B_THIGH_L, B_THIGH_R]) JOINTS.push([B_ROOT, t, t], [B_SPINE, t, t], [t, t + 1, t + 1], [t + 1, t + 2, t + 2]);

/**
 * The point each vertex turns about, bind pose: the joints it bends at, by how
 * much each matters. On the lens, which turns with one bone, the same stream
 * says where on the glass a vertex is, -1 to 1 across and up.
 */
export function addCenters(part) {
    const n = part.position.length / 3, c = (part.center = new Float32Array(n * 3)), w = new Float64Array(18);
    const lo = [9, 9], hi = [-9, -9];
    for (let i = 0; i < n; i++) {
        if (part.slot[i] === SLOT.LENS) {
            for (let k = 0; k < 2; k++) { const v = part.position[i * 3 + k]; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }
            continue;
        }
        w.fill(0);
        let top = 0, sum = 0;
        for (let k = 0; k < 4; k++) {
            w[part.boneIdx[i * 4 + k]] += part.boneWt[i * 4 + k];
            if (part.boneWt[i * 4 + k] > part.boneWt[i * 4 + top]) top = k;
        }
        const add = (q, x, y, z) => { c[i * 3] += q * x; c[i * 3 + 1] += q * y; c[i * 3 + 2] += q * z; sum += q; };
        for (const [a, b, j] of JOINTS) if (w[a] && w[b]) add(w[a] * w[b], BIND[j * 9], BIND[j * 9 + 1], BIND[j * 9 + 2]);
        // Two thighs meet at the crotch: turn about the middle of the hips.
        if (w[B_THIGH_L] && w[B_THIGH_R]) add(w[B_THIGH_L] * w[B_THIGH_R], 0, 0.9, 0);
        if (sum < 1e-6) { c.fill(0, i * 3, i * 3 + 3); sum = 0; const j = part.boneIdx[i * 4 + top] * 9; add(1, BIND[j], BIND[j + 1], BIND[j + 2]); }
        for (let k = 0; k < 3; k++) c[i * 3 + k] /= sum;
    }
    for (let i = 0; i < n; i++) {
        if (part.slot[i] === SLOT.LENS) for (let k = 0; k < 2; k++) c[i * 3 + k] = (part.position[i * 3 + k] - lo[k]) / (hi[k] - lo[k]) * 2 - 1;
    }
    return part;
}

/**
 * The player's model and the crowd's wardrobe, each with its maps.
 * @param {import("@babylonjs/core/scene").Scene} scene
 */
export async function loadPeople(scene) {
    const [rider, crowd] = await Promise.all(["rider", "crowd"].map(async (name) => {
        const [model, maps] = await Promise.all([loadModel(name), loadMaps(name, scene)]);
        for (const p of Object.values(model.parts)) if (!p.center) addCenters(p);
        return { ...model, maps };
    }));
    // The ghost is one mesh, board and all (npc/crowd.js, riderMesh).
    crowd.board = (await loadModel("gear")).parts.board;
    return { rider, crowd };
}

/** The player's mesh. The skeleton moves it, so it is never culled by its bind-pose box. */
export function buildBody(scene, rider) {
    const m = modelMesh("charBody", rider.parts.lod0, scene);
    m.alwaysSelectAsActiveMesh = true;
    m.isPickable = false;
    m.metadata = { triangles: rider.parts.lod0.index.length / 3 };
    return m;
}
