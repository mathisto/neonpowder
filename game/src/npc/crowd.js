/**
 * The crowd: every rider on the mountain who is not the player, in one draw.
 *
 * Each rider is a **puppet**. A puppet owns a Figure (the player's own
 * skeleton and procedural pose solver) and a slot in one shared transform
 * texture; it is driven once a frame by a small plain-number snapshot, the
 * `PuppetState` below. The AI riders (npcs.js) fill that snapshot from their
 * own CharacterController; a future multiplayer mode fills it from the network
 * and draws a remote player through exactly the same path.
 *
 * Rendering is a merged mesh: MAX_RIDERS copies of one rider (the player's
 * skinned body, a rigid shell jacket made from the garment panels' bind
 * shape, a snowboard, two skis and two poles), each vertex tagged with its
 * slot. The vertex shader skins it from the crowd texture; the player's fabric
 * fragment shader (`char` with NPC defined) shades it, with eight palette
 * entries per slot so everyone dresses differently. No garment simulation and
 * no fur: at 10 to 60 m neither reads, and both cost per rider.
 *
 * PuppetState, all numbers (booleans as 0/1), world space:
 *   x, y, z      board contact point on the snow (the controller's `position`)
 *   vx, vz       horizontal velocity, m/s (the pose leans into acceleration)
 *   facing       travel and board-nose yaw, radians (+Z is 0)
 *   sw           1 riding switch
 *   nx, ny, nz   board plane normal
 *   edge         board roll, radians
 *   lean         carve lean, -1..1
 *   crouch       jump-charge crouch, 0..1
 *   air          0 on the snow, 1 in the air (eased)
 *   grab         grab id (core/input.js GRABS), 0 none
 *   spin, flip   trick rotation, radians (spin about the board normal, + flip = backflip)
 *   roll         roll about the travel direction, radians (a snowboarder sitting down)
 *   bail         seconds left in a bail, 0 riding
 *   pivot        height of the trick pivot over the board, meters (0.85; lower to sit down)
 *
 * Interface:
 *   const p = crowd.acquire(outfit, gear)   // gear "board" or "ski"; null if full
 *   p.pose(state, dt)                       // every frame it is shown
 *   crowd.release(p)
 *   crowd.update(cameraPos)                 // once a frame, after the shadow refit
 *   stateFromController(ch, out)            // fills a PuppetState from a controller
 *
 * Allocation per frame: none.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Matrix, Vector2, Vector3, Vector4 } from "@babylonjs/core/Maths/math";

import { Figure, BONE_COUNT, B_ROOT, B_CHEST, B_HAND_L, B_HAND_R } from "../character/figure.js";
import { buildBody, M_LEATHER, M_FUR } from "../character/build.js";
import { makePanels } from "../character/cloth.js";
import { STANCE_YAW } from "../character/controller.js";
import { S } from "../core/settings.js";
import { whenReady, bindMatrixArray } from "../core/gpuUtil.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";

import npcSkinLib from "./npcSkin.wgsl?raw";
import npcVert from "./npc.vertex.wgsl?raw";
import npcDepthVert from "./npcDepth.vertex.wgsl?raw";
import npcPrepassVert from "./npcPrepass.vertex.wgsl?raw";

/** Riders the crowd can draw at once. The fragment shader's palette holds 8 x this. */
export const MAX_RIDERS = 20;
const TEX_W = 24;
const COL_BOARD = 18;
const COL_FLAGS = 19;
/** Ski poles get their own frames: a pole hangs from the mitt but points at the snow. */
const COL_POLE_L = 20;
const COL_POLE_R = 21;
const PART_RIDER = 0;
const PART_BOARD = 1;
const PART_SKI = 2;
/** Palette slot the board and skis use (the fur slot, which the crowd has no fur for). */
const M_GEAR = M_FUR;
const PIVOT_H = 0.85;
/**
 * The drawn snow sits a few centimeters over the physics height (wind ridges
 * and the deformation; the player's own board flattens them, see GAMEPLAY.md),
 * so a crowd rider stands this much higher to keep the board out of it.
 */
const RIDE_LIFT = 0.05;
const POLE_LEN = 1.1;

/**
 * Shared shading parameters per slot: (sheen, anisotropy, transmission, weave
 * depth), as character.js. Slot 6 is the board and skis: no weave, little sheen.
 */
const PARAMS = [
    [0.22, 0.55, 0.05, 1.00],
    [0.28, 0.45, 0.07, 0.90],
    [0.35, 0.30, 0.22, 1.10],
    [0.06, 0.20, 0.01, 0.35],
    [0.05, 0.00, 0.08, 0.00],
    [0.25, 0.60, 0.12, 1.00],
    [0.04, 0.00, 0.00, 0.00],
    [0.20, 0.00, 0.00, 0.50],
];

let registered = false;
function registerShaders() {
    if (registered) return;
    registered = true;
    ShaderStore.IncludesShadersStoreWGSL.npcSkin = npcSkinLib;
    ShaderStore.ShadersStoreWGSL.npcVertexShader = npcVert;
    ShaderStore.ShadersStoreWGSL.npcDepthVertexShader = npcDepthVert;
    ShaderStore.ShadersStoreWGSL.npcPrepassVertexShader = npcPrepassVert;
}

// ------------------------------------------------------------------ geometry

/** Vertex streams for one rider, built once. */
class Streams {
    constructor() {
        this.pos = []; this.nrm = []; this.uv = []; this.aux = [];
        this.bi = []; this.bw = []; this.part = []; this.idx = [];
    }
    get count() { return this.pos.length / 3; }
    vert(x, y, z, nx, ny, nz, u, v, mat, ao, b0, w0, b1, w1, part) {
        this.pos.push(x, y, z);
        this.nrm.push(nx, ny, nz);
        this.uv.push(u, v);
        this.aux.push(mat, ao);
        this.bi.push(b0, b1, 0, 0);
        this.bw.push(w0, w1, 0, 0);
        this.part.push(part);
        return this.count - 1;
    }
}

/** The player's skinned body, copied out of its mesh. */
function addBody(scene, out) {
    const mesh = buildBody(scene);
    const p = mesh.getVerticesData("position");
    const n = mesh.getVerticesData("normal");
    const uv = mesh.getVerticesData("uv");
    const aux = mesh.getVerticesData("aux");
    const bi = mesh.getVerticesData("boneIdx");
    const bw = mesh.getVerticesData("boneWt");
    const idx = mesh.getIndices();
    const base = out.count;
    for (let i = 0; i < p.length / 3; i++) {
        out.vert(
            p[i * 3], p[i * 3 + 1], p[i * 3 + 2], n[i * 3], n[i * 3 + 1], n[i * 3 + 2],
            uv[i * 2], uv[i * 2 + 1], aux[i * 2], aux[i * 2 + 1],
            bi[i * 4], bw[i * 4], bi[i * 4 + 1], bw[i * 4 + 1], PART_RIDER
        );
    }
    for (let i = 0; i < idx.length; i++) out.idx.push(base + idx[i]);
    mesh.dispose();
}

/**
 * The jacket: each garment panel's bind-pose node grid as a rigid shell,
 * skinned to the bones the simulation pins it to. The hip-length shell blends
 * from the pelvis at the hem to the chest at the yoke, so it bends with the
 * spine instead of shearing off it.
 */
function addJacket(out) {
    const panels = makePanels();
    for (const p of panels) {
        const { cols, rows, bindPos: bp } = p;
        const base = out.count;
        const at = (i, j) => ((Math.min(rows - 1, Math.max(0, j)) * cols) + ((i % cols) + cols) % cols) * 3;
        for (let j = 0; j < rows; j++) {
            for (let i = 0; i <= cols; i++) {
                const a = at(i, j);
                const pu0 = at(i - 1, j), pu1 = at(i + 1, j), pv0 = at(i, j - 1), pv1 = at(i, j + 1);
                const ux = bp[pu1] - bp[pu0], uy = bp[pu1 + 1] - bp[pu0 + 1], uz = bp[pu1 + 2] - bp[pu0 + 2];
                const vx = bp[pv1] - bp[pv0], vy = bp[pv1 + 1] - bp[pv0 + 1], vz = bp[pv1 + 2] - bp[pv0 + 2];
                // cross(pv, pu): away from the body (see sampleCloth in charSkin).
                let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
                const l = Math.hypot(nx, ny, nz) || 1;
                nx /= l; ny /= l; nz /= l;
                const x = bp[a], y = bp[a + 1], z = bp[a + 2];
                const v = j / (rows - 1);
                const ao = p.aoTop + (p.aoBottom - p.aoTop) * v;
                const bone = p.bone[(a / 3) | 0];
                let b0 = bone, w0 = 1, b1 = 0, w1 = 0;
                if (bone === B_ROOT) {
                    const t = Math.min(1, Math.max(0, (y - 1.0) / 0.3));
                    const k = t * t * (3 - 2 * t);
                    b0 = B_ROOT; w0 = 1 - k; b1 = B_CHEST; w1 = k;
                }
                out.vert(x, y, z, nx, ny, nz, (i / cols) * p.weaveU, v * p.weaveV, p.matId, ao, b0, w0, b1, w1, PART_RIDER);
            }
        }
        const stride = cols + 1;
        for (let j = 0; j < rows - 1; j++) {
            for (let i = 0; i < cols; i++) {
                const a = base + j * stride + i;
                const b = a + 1, c = a + stride, d = c + 1;
                out.idx.push(a, b, d, a, d, c);
            }
        }
    }
}

/**
 * A plank along +Z centered on (cx, 0, 0), base on y = 0: the snowboard, or
 * one ski. Rounded ends, both ends kicked up, a thin side wall.
 */
function addPlank(out, cx, length, width, waist, thick, kickH, kickL, part, bone) {
    const SU = 16;
    const half = (u) => {
        const a = Math.abs(u);
        const side = waist + (width - waist) * a * a;
        if (a <= 0.92) return side / 2;
        const t = (a - 0.92) / 0.08;
        return (side / 2) * Math.sqrt(Math.max(0.02, 1 - t * t));
    };
    const rise = (u) => {
        const z = Math.abs(u) * (length / 2);
        const s = length / 2 - kickL;
        if (z <= s) return 0;
        const t = (z - s) / kickL;
        return kickH * t * t;
    };
    const pos = [], idx = [];
    for (const top of [true, false]) {
        const b = pos.length / 3;
        for (let i = 0; i <= SU; i++) {
            const u = (i / SU) * 2 - 1;
            const hw = half(u), y = rise(u) + (top ? thick : 0), z = u * length / 2;
            pos.push(cx - hw, y, z, cx, y, z, cx + hw, y, z);
        }
        for (let i = 0; i < SU; i++) {
            for (let j = 0; j < 2; j++) {
                const a = b + i * 3 + j, c = a + 3;
                if (top) idx.push(a, a + 1, c, c, a + 1, c + 1);
                else idx.push(a, c, a + 1, c, c + 1, a + 1);
            }
        }
    }
    const w = pos.length / 3;
    for (let i = 0; i <= SU; i++) {
        const u = (i / SU) * 2 - 1;
        const hw = half(u), y = rise(u), z = u * length / 2;
        pos.push(cx - hw, y, z, cx - hw, y + thick, z, cx + hw, y, z, cx + hw, y + thick, z);
    }
    for (let i = 0; i < SU; i++) {
        const a = w + i * 4, b = a + 4;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
        idx.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
    }
    addRigid(out, pos, idx, M_GEAR, 0.9, bone, part);
}

/** A ski pole: a thin square tube from the grip along `dir`, with a basket near the tip. */
function addPole(out, gx, gy, gz, dx, dy, dz, len, bone) {
    const r = 0.012;
    const pos = [], idx = [];
    // Two axes across the pole.
    let ax = 1, ay = 0, az = 0;
    const d = ax * dx + ay * dy + az * dz;
    ax -= dx * d; ay -= dy * d; az -= dz * d;
    const al = Math.hypot(ax, ay, az); ax /= al; ay /= al; az /= al;
    const bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax;
    for (let e = 0; e < 2; e++) {
        const t = e * len;
        for (let k = 0; k < 4; k++) {
            const a = (k / 4) * Math.PI * 2;
            const c = Math.cos(a) * r, s = Math.sin(a) * r;
            pos.push(gx + dx * t + ax * c + bx * s, gy + dy * t + ay * c + by * s, gz + dz * t + az * c + bz * s);
        }
    }
    for (let k = 0; k < 4; k++) {
        const a = k, b = (k + 1) % 4;
        idx.push(a, b, b + 4, a, b + 4, a + 4);
    }
    // Basket: a flat square 9 cm from the tip.
    const bb = pos.length / 3, t = len - 0.09, R = 0.045;
    for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        const c = Math.cos(a) * R, s = Math.sin(a) * R;
        pos.push(gx + dx * t + ax * c + bx * s, gy + dy * t + ay * c + by * s, gz + dz * t + az * c + bz * s);
    }
    idx.push(bb, bb + 1, bb + 2, bb, bb + 2, bb + 3);
    addRigid(out, pos, idx, M_LEATHER, 0.7, bone, PART_SKI);
}

/**
 * Rigid parts get real UVs (meters): the fabric shader builds its tangent
 * frame from them, and its anisotropic lobe blows up to a glare on a zero frame.
 */
function addRigid(out, pos, idx, mat, ao, bone, part) {
    const nrm = [];
    VertexData.ComputeNormals(pos, idx, nrm);
    const base = out.count;
    for (let i = 0; i < pos.length / 3; i++) {
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        out.vert(x, y, z, nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2],
            x + 0.7 * y, z + 0.7 * y, mat, ao, bone, 1, 0, 0, part);
    }
    for (let i = 0; i < idx.length; i++) out.idx.push(base + idx[i]);
}

/** One rider's streams. */
function buildRider(scene) {
    const s = new Streams();
    addBody(scene, s);
    addJacket(s);
    // Snowboard in the board frame: origin on the base, +Z to the nose.
    addPlank(s, 0, 1.56, 0.27, 0.245, 0.018, 0.06, 0.17, PART_BOARD, COL_BOARD);
    // Skis in the same frame, one under each boot (see the figure's `ch.ski`).
    for (const cx of [-0.13, 0.13]) addPlank(s, cx, 1.66, 0.09, 0.075, 0.016, 0.07, 0.2, PART_SKI, COL_BOARD);
    // Poles in their own frames: grip at the origin, shaft down -Y.
    addPole(s, 0, 0.05, 0, 0, -1, 0, POLE_LEN, COL_POLE_L);
    addPole(s, 0, 0.05, 0, 0, -1, 0, POLE_LEN, COL_POLE_R);
    return s;
}

/** MAX_RIDERS copies of one rider, each vertex tagged (slot, part). */
function buildCrowdMesh(scene) {
    const one = buildRider(scene);
    const n = one.count, ni = one.idx.length;
    const pos = new Float32Array(n * 3 * MAX_RIDERS);
    const nrm = new Float32Array(n * 3 * MAX_RIDERS);
    const uv = new Float32Array(n * 2 * MAX_RIDERS);
    const aux = new Float32Array(n * 2 * MAX_RIDERS);
    const bi = new Float32Array(n * 4 * MAX_RIDERS);
    const bw = new Float32Array(n * 4 * MAX_RIDERS);
    const tag = new Float32Array(n * 2 * MAX_RIDERS);
    const idx = new Uint32Array(ni * MAX_RIDERS);
    for (let r = 0; r < MAX_RIDERS; r++) {
        pos.set(one.pos, r * n * 3);
        nrm.set(one.nrm, r * n * 3);
        uv.set(one.uv, r * n * 2);
        aux.set(one.aux, r * n * 2);
        bi.set(one.bi, r * n * 4);
        bw.set(one.bw, r * n * 4);
        for (let i = 0; i < n; i++) {
            tag[(r * n + i) * 2] = r;
            tag[(r * n + i) * 2 + 1] = one.part[i];
        }
        for (let i = 0; i < ni; i++) idx[r * ni + i] = one.idx[i] + r * n;
    }
    const mesh = new Mesh("npcCrowd", scene);
    const vd = new VertexData();
    vd.positions = pos;
    vd.normals = nrm;
    vd.uvs = uv;
    vd.indices = idx;
    vd.applyToMesh(mesh, false);
    mesh.setVerticesData("aux", aux, false, 2);
    mesh.setVerticesData("boneIdx", bi, false, 4);
    mesh.setVerticesData("boneWt", bw, false, 4);
    mesh.setVerticesData("npc", tag, false, 2);
    // Placed entirely by the vertex shader: identity world, bounds meaningless.
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    mesh.renderingGroupId = 1;
    mesh.metadata = { trianglesPerRider: ni / 3, verticesPerRider: n };
    return mesh;
}

// ------------------------------------------------------------------- puppets

const _ms = new Matrix();
const _mf = new Matrix();
const _mr = new Matrix();
const _mt = new Matrix();
const _r = new Vector3();
const _x = new Vector3();
const _y = new Vector3();
const _z = new Vector3();
const _t = new Vector3();

/** A blank PuppetState. */
export function newPuppetState() {
    return {
        x: 0, y: 0, z: 0, vx: 0, vz: 0, facing: 0, sw: 0,
        nx: 0, ny: 1, nz: 0, edge: 0, lean: 0, crouch: 0, air: 0,
        grab: 0, spin: 0, flip: 0, roll: 0, bail: 0, pivot: PIVOT_H,
        atk: 0, atkPhase: 0, atkKind: 0, atkDirX: 0, atkDirZ: 1, atkSide: 0, weapon: 0,
    };
}

/** Fill a PuppetState from a CharacterController (an AI rider, or the player for a replay). */
export function stateFromController(ch, out) {
    out.x = ch.position.x; out.y = ch.position.y; out.z = ch.position.z;
    out.vx = ch.velocity.x; out.vz = ch.velocity.z;
    out.facing = ch.facing; out.sw = ch.switch ? 1 : 0;
    out.nx = ch.boardNormal.x; out.ny = ch.boardNormal.y; out.nz = ch.boardNormal.z;
    out.edge = ch.edge; out.lean = ch.lean;
    out.crouch = ch.crouch01; out.air = ch.air01;
    out.grab = ch.grab; out.spin = ch.spin; out.flip = ch.flip; out.roll = 0;
    out.bail = ch.bail; out.pivot = PIVOT_H;
    out.atk = ch.atk01 || 0; out.atkPhase = ch.atkPhase || 0; out.atkKind = ch.atkKind | 0;
    out.atkDirX = ch.atkDirX || 0; out.atkDirZ = ch.atkDirZ ?? 1; out.atkSide = ch.atkSide | 0; out.weapon = ch.weapon | 0;
    return out;
}

/**
 * The motion state the Figure reads, rebuilt from a PuppetState. It has the
 * field names of a CharacterController, so the player's pose solver runs on
 * it unchanged.
 */
class PuppetMotion {
    constructor() {
        this.position = new Vector3();
        this.velocity = new Vector3();
        this.acceleration = new Vector3();
        this.boardNormal = new Vector3(0, 1, 0);
        this.trickMatrix = Matrix.Identity();
        this.trickPivot = new Vector3();
        this.trickActive = false;
        this.facing = 0; this.bodyYaw = STANCE_YAW;
        this.speed = 0; this.speed01 = 0;
        this.surf = 1; this.cast = 0; this.castAimX = 0; this.castAimY = 0; this.castAimZ = 1;
        this.lean = 0; this.carve = 0; this.edge = 0;
        this.gaitPhase = 0; this.stepping = false;
        this.air01 = 0; this.grab = 0; this.grab01 = 0; this.crouch01 = 0;
        this.bail = 0; this.switch = false; this.ski = false;
        this.atk01 = 0; this.atkPhase = 0; this.atkKind = 0; this.atkDirX = 0; this.atkDirZ = 1; this.atkSide = 0; this.weapon = 0;
    }
}

export class Puppet {
    constructor(crowd, slot, terrain) {
        this.crowd = crowd;
        this.slot = slot;
        this.figure = new Figure(terrain);
        this.motion = new PuppetMotion();
        this.gear = "board";
        /** Weapon in the right hand (combat/weapons.js id), for the weapon renderer. */
        this.weapon = 0;
        this.active = false;
        this._fresh = true;
        /** Board and pole world matrices, column-major like the bone matrices. */
        this.boardMat = new Float32Array(16);
        this.poleMat = new Float32Array(32);
    }

    /**
     * Pose the rider for this frame from a PuppetState and write it into the
     * crowd texture.
     * @param {ReturnType<typeof newPuppetState>} s
     * @param {number} dt
     */
    pose(s, dt) {
        const m = this.motion;
        const h = Math.max(1e-4, Math.min(dt, 1 / 20));
        if (this._fresh) {
            m.velocity.set(s.vx, 0, s.vz);
            m.acceleration.set(0, 0, 0);
            m.grab01 = s.grab ? 1 : 0;
        }
        const ax = (s.vx - m.velocity.x) / h, az = (s.vz - m.velocity.z) / h;
        const ka = 1 - Math.exp(-12 * h);
        m.acceleration.x += (ax - m.acceleration.x) * ka;
        m.acceleration.z += (az - m.acceleration.z) * ka;
        m.velocity.set(s.vx, 0, s.vz);
        m.position.set(s.x, s.y + RIDE_LIFT, s.z);
        m.facing = s.facing;
        m.switch = !!s.sw;
        m.ski = this.gear === "ski";
        m.bodyYaw = m.ski ? s.facing : s.facing + STANCE_YAW + (m.switch ? Math.PI : 0);
        m.speed = Math.hypot(s.vx, s.vz);
        m.speed01 = Math.min(1, m.speed / 19.5);
        m.lean = s.lean; m.carve = s.lean; m.edge = s.edge;
        m.boardNormal.set(s.nx, s.ny, s.nz);
        m.air01 = s.air; m.crouch01 = s.crouch; m.grab = s.grab;
        m.grab01 += ((s.grab ? 1 : 0) - m.grab01) * (1 - Math.exp(-(s.grab ? 14 : 8) * h));
        m.bail = s.bail;
        m.atk01 = s.atk || 0; m.atkPhase = s.atkPhase || 0; m.atkKind = s.atkKind | 0;
        m.atkDirX = s.atkDirX || 0; m.atkDirZ = s.atkDirZ ?? 1; m.atkSide = s.atkSide | 0; m.weapon = s.weapon | 0;
        this.weapon = m.weapon;

        // The rigid trick rotation, as the controller builds it.
        const roll = s.roll || 0;
        m.trickActive = s.spin !== 0 || s.flip !== 0 || roll !== 0;
        if (m.trickActive) {
            const n = m.boardNormal;
            _r.set(Math.cos(s.facing), 0, -Math.sin(s.facing));
            Matrix.RotationAxisToRef(n, s.spin, _ms);
            Matrix.RotationAxisToRef(_r, -s.flip, _mf);
            if (roll !== 0) {
                _ms.multiplyToRef(_mf, _mt);
                _r.set(Math.sin(s.facing), 0, Math.cos(s.facing));
                Matrix.RotationAxisToRef(_r, roll, _mr);
                _mt.multiplyToRef(_mr, m.trickMatrix);
            } else {
                _ms.multiplyToRef(_mf, m.trickMatrix);
            }
            const ph = s.pivot || PIVOT_H;
            m.trickPivot.set(s.x + n.x * ph, s.y + RIDE_LIFT + n.y * ph, s.z + n.z * ph);
        }

        this.figure.update(this._fresh ? 1 / 30 : dt, m);
        if (this._fresh) {
            // Settle the eased pose state straight onto its targets.
            for (let i = 0; i < 6; i++) this.figure.update(1 / 30, m);
            this._fresh = false;
        }
        this._placeBoard(-this.figure.sink - 0.06);
        if (m.ski) {
            this._placePole(0, B_HAND_L, -1);
            this._placePole(1, B_HAND_R, 1);
        }
        this.crowd._write(this);
    }

    /** The board frame, exactly as Board.update builds the player's. */
    _placeBoard(lift) {
        const m = this.motion;
        const n = m.boardNormal;
        _z.set(Math.sin(m.facing), 0, Math.cos(m.facing));
        const d = Vector3.Dot(_z, n);
        _z.set(_z.x - n.x * d, _z.y - n.y * d, _z.z - n.z * d).normalize();
        Vector3.CrossToRef(n, _z, _x).normalize();
        const c = Math.cos(m.edge), s = Math.sin(m.edge);
        _y.set(n.x * c + _x.x * s, n.y * c + _x.y * s, n.z * c + _x.z * s);
        Vector3.CrossToRef(_y, _z, _x).normalize();
        const p = m.position;
        let bx = p.x + n.x * lift, by = p.y + n.y * lift, bz = p.z + n.z * lift;
        if (m.trickActive) {
            const tm = m.trickMatrix, q = m.trickPivot;
            Vector3.TransformNormalToRef(_x, tm, _x);
            Vector3.TransformNormalToRef(_y, tm, _y);
            Vector3.TransformNormalToRef(_z, tm, _z);
            Vector3.TransformNormalFromFloatsToRef(bx - q.x, by - q.y, bz - q.z, tm, _t);
            bx = q.x + _t.x; by = q.y + _t.y; bz = q.z + _t.z;
        }
        const b = this.boardMat;
        b[0] = _x.x; b[1] = _x.y; b[2] = _x.z; b[3] = 0;
        b[4] = _y.x; b[5] = _y.y; b[6] = _y.z; b[7] = 0;
        b[8] = _z.x; b[9] = _z.y; b[10] = _z.z; b[11] = 0;
        b[12] = bx; b[13] = by; b[14] = bz; b[15] = 1;
    }
}

Puppet.prototype._placePole = function (i, hand, side) {
    // Down, back and a little out from the body, in the board's frame (which
    // carries the trick rotation); hung from the mitt's grip.
    const b = this.boardMat, w = this.figure.world, o = hand * 16;
    let dx = -b[4] * 0.86 - b[8] * 0.42 + b[0] * side * 0.12;
    let dy = -b[5] * 0.86 - b[9] * 0.42 + b[1] * side * 0.12;
    let dz = -b[6] * 0.86 - b[10] * 0.42 + b[2] * side * 0.12;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
    // Local +Y runs up the shaft, so it is minus the pointing direction.
    const yx = -dx, yy = -dy, yz = -dz;
    // X: the board's forward crossed into the shaft's plane.
    let xx = b[8], xy = b[9], xz = b[10];
    const d = xx * yx + xy * yy + xz * yz;
    xx -= yx * d; xy -= yy * d; xz -= yz * d;
    const xl = Math.hypot(xx, xy, xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    const zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx;
    const m = this.poleMat, k = i * 16;
    m[k] = xx; m[k + 1] = xy; m[k + 2] = xz; m[k + 3] = 0;
    m[k + 4] = yx; m[k + 5] = yy; m[k + 6] = yz; m[k + 7] = 0;
    m[k + 8] = zx; m[k + 9] = zy; m[k + 10] = zz; m[k + 11] = 0;
    // The grip: 7 cm down the hand from the wrist.
    m[k + 12] = w[o + 12] + w[o + 4] * 0.07;
    m[k + 13] = w[o + 13] + w[o + 5] * 0.07;
    m[k + 14] = w[o + 14] + w[o + 6] * 0.07;
    m[k + 15] = 1;
};

// --------------------------------------------------------------------- crowd

export class Crowd {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../terrain/terrain.js").Terrain} terrain
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     */
    constructor(scene, terrain, sky, shadows) {
        registerShaders();
        this.scene = scene;
        this.sky = sky;
        this.shadows = shadows;

        this._tex = new Float32Array(TEX_W * MAX_RIDERS * 4 * 4);
        this.tex = RawTexture.CreateRGBATexture(
            this._tex, TEX_W, MAX_RIDERS * 4, scene, false, false,
            Constants.TEXTURE_NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT
        );
        this.tex.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.tex.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;

        this._albedo = new Float32Array(MAX_RIDERS * 8 * 4);
        this._params = new Float32Array(32);
        for (let i = 0; i < 8; i++) for (let k = 0; k < 4; k++) this._params[i * 4 + k] = PARAMS[i][k];

        this.mesh = buildCrowdMesh(scene);
        this.trianglesPerRider = this.mesh.metadata.trianglesPerRider;
        this.material = new ShaderMaterial(
            "npcCrowd", scene, { vertex: "npc", fragment: "char" },
            {
                attributes: ["position", "normal", "uv", "aux", "boneIdx", "boneWt", "npc"],
                uniforms: [
                    "viewProjection", "cameraPos",
                    "sunDir", "sunRadiance", "shR",
                    "cascadeMatrices", "cascadeSplits", "cascadeParams",
                    "shadowTexel", "shadowSoftness", "shadowBias",
                    "matAlbedo", "matParams",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                    "ambientIntensity", "sssStrength", "weaveDensity",
                    "screenSize",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                samplers: ["npcTex", "skyLUT", "cascade0", "cascade1", "cascade2"],
                defines: ["NPC"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        this.material.backFaceCulling = false;
        this.material.setTexture("npcTex", this.tex);
        this.material.setTexture("skyLUT", sky.lut);
        for (let i = 0; i < CASCADE_COUNT; i++) this.material.setTexture("cascade" + i, shadows.maps[i]);
        this.mesh.material = this.material;

        this._depthMats = [];
        shadows.registerCaster(this.mesh, (c) => {
            const mat = new ShaderMaterial(
                "npcDepth" + c, scene, { vertex: "npcDepth", fragment: "terrainDepth" },
                {
                    attributes: ["position", "boneIdx", "boneWt", "npc"],
                    uniforms: ["lightViewProjection"],
                    samplers: ["npcTex"],
                    defines: ["NPC_CASCADE " + c],
                    shaderLanguage: ShaderLanguage.WGSL,
                }
            );
            mat.backFaceCulling = false;
            mat.setTexture("npcTex", this.tex);
            this._depthMats.push(mat);
            return mat;
        }, 2);

        /** @type {Puppet[]} */
        this.puppets = [];
        for (let i = 0; i < MAX_RIDERS; i++) this.puppets.push(new Puppet(this, i, terrain));
        this._cameraPos = new Vector3();
        this._splits = new Vector4();
        this._screen = new Vector2();
        this.visible = true;
    }

    /** @param {import("../render/depthPass.js").DepthPass} depth */
    registerPrepass(depth) {
        this.prepassMat = new ShaderMaterial(
            "npcPrepass", this.scene, { vertex: "npcPrepass", fragment: "prepassMoving" },
            {
                attributes: ["position", "boneIdx", "boneWt", "npc"],
                uniforms: ["viewProjection"],
                samplers: ["npcTex"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        this.prepassMat.backFaceCulling = false;
        this.prepassMat.setTexture("npcTex", this.tex);
        depth.registerCaster(this.mesh, this.prepassMat);
    }

    /**
     * Take a free slot and dress it.
     * @param {ReturnType<import("./outfits.js").randomOutfit>} outfit
     * @param {"board"|"ski"} gear
     * @returns {Puppet|null}
     */
    acquire(outfit, gear = "board") {
        for (const p of this.puppets) {
            if (p.active) continue;
            p.active = true;
            p.gear = gear;
            p._fresh = true;
            this.dress(p, outfit);
            return p;
        }
        return null;
    }

    /** Change a puppet's clothes: eight [r, g, b, roughness] rows in the palette's slot order. */
    dress(p, outfit) {
        const o = p.slot * 32;
        for (let i = 0; i < 8; i++) {
            const c = outfit[i];
            this._albedo[o + i * 4] = c[0];
            this._albedo[o + i * 4 + 1] = c[1];
            this._albedo[o + i * 4 + 2] = c[2];
            this._albedo[o + i * 4 + 3] = c[3];
        }
    }

    release(p) {
        if (!p || !p.active) return;
        p.active = false;
        p.weapon = 0;
        this._tex[(p.slot * 4 * TEX_W + COL_FLAGS) * 4 + 1] = 0;
    }

    _write(p) {
        const d = this._tex;
        const skin = p.figure.skin;
        const row0 = p.slot * 4;
        for (let b = 0; b < BONE_COUNT; b++) {
            const s = b * 16;
            for (let c = 0; c < 4; c++) {
                const o = ((row0 + c) * TEX_W + b) * 4;
                d[o] = skin[s + c * 4];
                d[o + 1] = skin[s + c * 4 + 1];
                d[o + 2] = skin[s + c * 4 + 2];
                d[o + 3] = skin[s + c * 4 + 3];
            }
        }
        const bm = p.boardMat;
        for (let c = 0; c < 4; c++) {
            const o = ((row0 + c) * TEX_W + COL_BOARD) * 4;
            d[o] = bm[c * 4]; d[o + 1] = bm[c * 4 + 1]; d[o + 2] = bm[c * 4 + 2]; d[o + 3] = bm[c * 4 + 3];
        }
        if (p.gear === "ski") {
            const pm = p.poleMat;
            for (let i = 0; i < 2; i++) {
                for (let c = 0; c < 4; c++) {
                    const o = ((row0 + c) * TEX_W + COL_POLE_L + i) * 4;
                    const q = i * 16 + c * 4;
                    d[o] = pm[q]; d[o + 1] = pm[q + 1]; d[o + 2] = pm[q + 2]; d[o + 3] = pm[q + 3];
                }
            }
        }
        const f = (row0 * TEX_W + COL_FLAGS) * 4;
        d[f] = p.gear === "ski" ? 1 : 0;
        d[f + 1] = 1;
    }

    setVisible(v) {
        this.visible = !!v;
        this.mesh.isVisible = this.visible;
    }

    /**
     * Upload this frame's poses and push the lighting uniforms. After the
     * shadow refit, like the player's figure, so the cascades are this frame's.
     * @param {Vector3} cameraPos
     */
    update(cameraPos) {
        this.tex.update(this._tex);
        this._cameraPos.copyFrom(cameraPos);
        const sky = this.sky, sh = this.shadows, m = this.material;
        this._splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
        m.setVector3("cameraPos", this._cameraPos);
        m.setVector3("sunDir", sky.sunDir);
        m.setColor3("sunRadiance", sky.sunRadiance);
        m.setArray4("shR", sky.sh);
        bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
        m.setVector4("cascadeSplits", this._splits);
        m.setArray4("cascadeParams", sh.paramData);
        m.setFloat("shadowTexel", sh.texelSize);
        m.setFloat("shadowSoftness", 1.4);
        m.setFloat("shadowBias", 0.012);
        m.setFloat("fogDensity", S.fogDensity);
        m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        m.setFloat("fogStart", S.fogStart);
        m.setFloat("aerialStrength", S.aerialStrength);
        m.setFloat("ambientIntensity", S.ambientIntensity);
        m.setArray4("matAlbedo", this._albedo);
        m.setArray4("matParams", this._params);
        m.setFloat("sssStrength", S.sssStrength);
        const eng = this.scene.getEngine();
        this._screen.set(eng.getRenderWidth(), eng.getRenderHeight());
        m.setVector2("screenSize", this._screen);
        m.setFloat("weaveDensity", 210);
    }

    async warmUp() {
        await whenReady(this.material, "npc crowd material", [this.mesh, false]);
        for (const m of this._depthMats) await whenReady(m, m.name, [this.mesh, false]);
        if (this.prepassMat) await whenReady(this.prepassMat, "npc prepass", [this.mesh, false]);
    }
}
