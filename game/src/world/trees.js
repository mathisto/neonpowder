/**
 * Pine forest: tree lines along the runs, stands out to the horizon, and tree
 * runs to weave through.
 *
 * The layout. The mountain is endless across as well as down, so the riding
 * area is defined here: wide runs (pistes) about 150 m across, 300 m apart,
 * wandering gently down the fall line, with forest between them. The run the
 * rider drops into is centered on the start. Each run's edge is a dense tree
 * line about 13 m deep; behind it the forest thins into clumped stands with
 * glades, so from any run the horizon is forest on both sides.
 *
 * Trees keep off everything else on the hill: each park feature's lead-in,
 * ramp, rail and landing (a lane cut through the woods where a feature falls
 * in the forest), every slalom course, every light tower and the start.
 *
 * Tree runs. Some of the park's empty cells that hold no slalom course get a
 * corridor through the trees instead: 6 to 8 pairs of trees, 15 m apart down
 * the fall line and offset to alternate sides, each pair a gate, between two
 * walls of pines. The gate trees carry magenta and cyan tape, red and blue in
 * turn as on a race hill, and Christmas decorations. Riding between a pair scores through the slalom's
 * own API (`tricks.gate`, `tricks.slalom`), so a tree run builds the same gate
 * streak and holds the chain the same way.
 *
 * Trees are solid: a trunk hit at 4 m/s or more crashes the rider, as the light
 * towers do; slower contact leans on it. Riding through the outer branches
 * slows the rider, more the deeper and faster, and sheds snow off them.
 *
 * Christmas trees. The gate trees of every tree run are decorated: a strand
 * of multicolor bulbs along the boughs, red, gold and silver baubles,
 * and a gold star on top (`buildDecor` in treeMesh.js). The decorations are a
 * mesh of their own per near band, thin-instanced over the decorated trees
 * only. Bulbs and star light up at night like the lift towers.
 *
 * Drawing. Near the camera a tree is up to ninety bough cards bent in the vertex shader
 * (treeMesh.js, lib/treeInstance.wgsl), farther out sixty bigger ones, and past
 * the second of BANDS one upright picture baked at the start from the same boughs, seen
 * from eight sides (treeFar). Each band is one thin-instanced mesh for all six
 * kinds, bucketed by distance from the camera in 32 m chunks; the last band fades
 * into the next through the temporal resolve. The vertex shader stands each tree
 * on the baked height texture, so placement needs no CPU heights at all.
 * Collision uses a spatial hash of the same chunks.
 */

import { forestLimit } from "../terrain/headwaters.js";
import { MILL, clearway, yardDistance } from "../core/course.js";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Buffer } from "@babylonjs/core/Buffers/buffer";
// Side effect: installs thin instancing on Mesh. Without it the calls below
// are silent stubs and every tree draws once, at the first instance.
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Vector2, Vector4 } from "@babylonjs/core/Maths/math.vector";

import { S } from "../core/settings.js";
import { weather } from "../core/weather.js";
import { TreeShedding } from "./treeShedding.js";
import { rumble } from "../core/input.js";
import { whenReady, bindMatrixArray } from "../core/gpuUtil.js";
import { loadMaps } from "../core/model.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { CELL_X, CELL_Z, cellFeature, hash } from "../terrain/park.js";
import { courseAt, coursesIn } from "./slalom.js";
import { pylonAt } from "./night.js";
import {
    liftAt, overClear, COL as LIFT_COL, BLOCK as LIFT_BLOCK,
    OVER_L, OVER_GAP, OVER_RUNIN, OVER_LANDING,
} from "./lifts.js";
import { groomColumn, groomSD } from "../terrain/groom.js";
import { gondolaAt } from "../features/machines/place.js";
import { landmarkCell, reservedAt, reservedFromTrees } from "./reserve.js";
import {
    buildTree, buildTreeData, buildDecor, crownRadius, CROWN_BASE, TRUNK_R, DATA_W, KINDS,
    FIR, SPRUCE, FLAG, YOUNG, GHOST, SNAG,
} from "./treeMesh.js";

import treeInstanceLib from "../shaders/lib/treeInstance.wgsl?raw";
import treeVert from "../shaders/tree.vertex.wgsl?raw";
import treeFrag from "../shaders/tree.fragment.wgsl?raw";
import treeDepthVert from "../shaders/treeDepth.vertex.wgsl?raw";
import treeCutFrag from "../shaders/treeCut.fragment.wgsl?raw";
import treeFarVert from "../shaders/treeFar.vertex.wgsl?raw";
import treeFarFrag from "../shaders/treeFar.fragment.wgsl?raw";
import treeCoverLib from "../shaders/lib/treeCover.wgsl?raw";
import treeLightLib from "../shaders/lib/treeLight.wgsl?raw";
import treeFarCellLib from "../shaders/lib/treeFarCell.wgsl?raw";
import treePrepassFrag from "../shaders/treePrepass.fragment.wgsl?raw";
import treeDecorLib from "../shaders/lib/treeDecor.wgsl?raw";
import decorVert from "../shaders/treeDecor.vertex.wgsl?raw";
import decorFrag from "../shaders/treeDecor.fragment.wgsl?raw";
import decorPrepassVert from "../shaders/treeDecorPrepass.vertex.wgsl?raw";

// ----------------------------------------------------------------- layout
/** Run spacing across the hill, and their half-width (m). */
const PISTE_P = 300;
const PISTE_HW = 74;
/** Depth of the dense tree line at a run's edge (m). */
const EDGE = 13;
/** Trees per square metre in the tree line, and at most in the stands. */
const D_EDGE = 0.07;
const D_STAND = 0.032;
const D_SPARSE = 0.004;
/** Candidate grid: one jittered candidate per cell this size (m). */
const CAND = 3.2;
const CHUNK = 32;
/** Light-tower grid: must match `PX`, `PZ` in night.js. */
const PYLON_X = 56;
const PYLON_Z = 70;

// -------------------------------------------------------------- tree runs
/** Share of the empty, course-free park cells that hold a tree run. */
const P_TREERUN = 0.7;
const RUN_SPACING = 15;
/** Half the trunk-to-trunk gap of a gate; ride inside GATE_PASS of its center. */
const GATE_HALF = 3.3;
const GATE_PASS = 2.95;

// --------------------------------------------------- ramps over obstacles
/** Share of the light towers that get a ramp before them, where one fits. */
const P_TOWER_RAMP = 0.6;
/** Trees keep off this far past a light tower with a ramp, for fast riders (m). */
const TOWER_LANE = OVER_LANDING + 36;
/** Half the width of the lane kept clear of trees along a ramp's line. */
const LANE = 5;
/**
 * The forest keeps out of a kicker's line this far past its lip, and this far
 * to each side (m). A tuck flies 60 m off one on average and a boosted board
 * 106 m, up to 170; the clearing in `blocked` ends at 34.
 */
const FLIGHT = 185;
const FLIGHT_HALF = 4.5;
/**
 * Tree hops: a ramp in front of a small stand of pines, between two columns of
 * the park, wherever a strip long enough is open. Rows of trees, meters past
 * the ramp's lip; the board passes HOP_OVER above each.
 */
const HOP_ROWS = [13, 17, 21];
const HOP_SIDE = 2.7;
const HOP_OVER = 1.7;
/** Checked clear past the last tree, to land on (m). */
const HOP_LANDING = 34;

// --------------------------------------------------------------- drawing
/**
 * Camera distance (m) where the near cards end and where the picture trees begin,
 * by graphics setting; the two bands overlap by FAR_FADE while one fades into the
 * other. Nothing is drawn past TREE_END.
 */
const BANDS = { ultra: [60, 260], high: [52, 215], balanced: [42, 170] };
const FAR_FADE = 22;
const TREE_END = 820;
/** Decorations: the detailed ones end with the near cards, the simple ones here. */
const DECOR_END = 200;
/** A numeric map key for grid cell (i, j): no string is built per lookup. */
const ckey = (i, j) => (i + 32768) * 65536 + (j + 32768);

/** Which shadow cascades each band of detail draws into. */
const CASTS = [[0, 1], [0, 1, 2], [2]];
const BAND_CAP = [2000, 8000, 48000];
/** Sides each kind is baked from, and the size of one picture (px). */
const FAR_VIEWS = 8;
const FAR_CELL = [128, 256];
/** Trees that remember a rider going through them, at once. */
const BRUSHED = 4;
/** Decorated trees drawn with their decorations, near and middle bands. */
const DECOR_CAP = [600, 1600];
/** Rebuild the buckets when the camera has moved this far (m). */
const REBUILD_MOVE = 6;
/** Streaming window around the camera (m). */
const SPAN_X = 820;
const SPAN_BACK = 380;
const SPAN_AHEAD = 860;
/** Chunk generation budget per frame, ms. */
const GEN_BUDGET = 1.5;

// ----------------------------------------------------------- collision
const REACH = 0.32;
const CRASH_SPEED = 4;
/**
 * Brushing the outer branches, between the crown's edge (depth 0) and the
 * trunk's crash reach (depth 1). Entering a tree takes a share of the speed at
 * once, from BRUSH_HIT at the edge to BRUSH_HIT_DEEP at the trunk; staying in
 * the branches drags at BRUSH_DRAG to BRUSH_DRAG_DEEP of the speed a second.
 * Below BRUSH_MIN m/s the branches only bend.
 */
const BRUSH_HIT = 0.02;
const BRUSH_HIT_DEEP = 0.07;
const BRUSH_DRAG = 0.1;
const BRUSH_DRAG_DEEP = 0.45;
const BRUSH_MIN = 2.5;

const F = 12; // floats per instance: three vec4 attributes

/** The card of a far tree: (across, up, 0). */
const QUAD = { positions: [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], indices: [0, 1, 2, 0, 2, 3], triangles: 2 };

let registered = false;
function registerTreeShaders() {
    if (registered) return;
    registered = true;
    ShaderStore.IncludesShadersStoreWGSL.treeInstance = treeInstanceLib;
    ShaderStore.ShadersStoreWGSL.treeVertexShader = treeVert;
    ShaderStore.ShadersStoreWGSL.treePixelShader = treeFrag;
    ShaderStore.ShadersStoreWGSL.treeDepthVertexShader = treeDepthVert;
    ShaderStore.IncludesShadersStoreWGSL.treeCover = treeCoverLib;
    ShaderStore.IncludesShadersStoreWGSL.treeLight = treeLightLib;
    ShaderStore.IncludesShadersStoreWGSL.treeFarCell = treeFarCellLib;
    ShaderStore.ShadersStoreWGSL.treeCutPixelShader = treeCutFrag;
    ShaderStore.ShadersStoreWGSL.treeFarVertexShader = treeFarVert;
    ShaderStore.ShadersStoreWGSL.treeFarPixelShader = treeFarFrag;
    ShaderStore.ShadersStoreWGSL.treePrepassPixelShader = treePrepassFrag;
    ShaderStore.IncludesShadersStoreWGSL.treeDecor = treeDecorLib;
    ShaderStore.ShadersStoreWGSL.treeDecorVertexShader = decorVert;
    ShaderStore.ShadersStoreWGSL.treeDecorPixelShader = decorFrag;
    ShaderStore.ShadersStoreWGSL.treeDecorPrepassVertexShader = decorPrepassVert;
}

// ------------------------------------------------------------------ noise
function smooth(t) { return t * t * (3 - 2 * t); }

/** Value noise in [0, 1] on a lattice of `scale` metres. */
function vnoise(x, z, scale, salt) {
    const fx = x / scale, fz = z / scale;
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const tx = smooth(fx - ix), tz = smooth(fz - iz);
    const a = hash(ix, iz, salt), b = hash(ix + 1, iz, salt);
    const c = hash(ix, iz + 1, salt), d = hash(ix + 1, iz + 1, salt);
    return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

// ------------------------------------------------------------------ runs
/** Center line of run k at down-hill distance z. Run 0 passes through the start. */
export function pisteCenter(k, z) {
    const a = k === 0 ? 0 : hash(k, 0, 91) * Math.PI * 2;
    const b = k === 0 ? 0 : hash(k, 0, 92) * Math.PI * 2;
    return k * PISTE_P + 34 * Math.sin((z / 760) * Math.PI * 2 + a) + 12 * Math.sin((z / 290) * Math.PI * 2 + b);
}

export function pisteHalfWidth(k, z) {
    const c = k === 0 ? Math.PI / 2 : hash(k, 0, 93) * Math.PI * 2;
    return PISTE_HW + 16 * Math.sin((z / 530) * Math.PI * 2 + c);
}

/** Metres into the forest from the nearest run's edge; negative on a run. */
export function forestDepth(x, z) {
    if (MILL) return Math.min(yardDistance(x,z), clearway(x,z) - 16 - forestLimit(x,z) - 6 * vnoise(x,z,31,112));
    const k0 = Math.round(x / PISTE_P);
    let e = Infinity;
    for (let k = k0 - 1; k <= k0 + 1; k++) {
        e = Math.min(e, Math.abs(x - pisteCenter(k, z)) - pisteHalfWidth(k, z));
    }
    return e;
}

/** Expected trees per square metre at (x, z), before anything is kept clear. */
function density(x, z) {
    const e = forestDepth(x, z);
    if (e < 0) return 0;
    if (e < EDGE) {
        // The tree line: dense, ragged, with the odd gap.
        const gap = vnoise(x, z, 11, 101);
        const feather = Math.min(1, e / 2.5);
        return D_EDGE * feather * (gap < 0.18 ? 0.25 : 0.7 + 0.5 * gap);
    }
    // Stands: clumps and glades on a 50 m scale, thicker further in.
    const clump = vnoise(x, z, 52, 102) * 0.7 + vnoise(x, z, 17, 103) * 0.3;
    const deep = Math.min(1, (e - EDGE) / 40);
    return D_SPARSE + D_STAND * smooth(Math.min(1, Math.max(0, (clump - 0.38) / 0.3))) * (0.6 + 0.4 * deep);
}

// ------------------------------------------------------------ clearances
/**
 * Everything trees must keep off, near a rectangle: park features, slalom
 * courses, light towers, chairlift lines and tree runs.
 */
const _lifts = new Map();
function liftCached(k, j, park) {
    const key = k * 4096 + j;
    if (!_lifts.has(key)) _lifts.set(key, liftAt(k, j, park));
    return _lifts.get(key);
}

function clearances(park, x0, z0, x1, z1, runs) {
    const features = [...park.featuresIn(x0 - 30, z0 - 70, x1 + 30, z1 + 70)];
    const courses = coursesIn(x0 - 8, z0 - 8, x1 + 8, z1 + 8);
    const pylons = [];
    for (let cj = Math.floor((z0 - TOWER_LANE) / PYLON_Z); cj <= Math.floor((z1 + 40) / PYLON_Z); cj++) {
        for (let ci = Math.floor((x0 - 6) / PYLON_X); ci <= Math.floor((x1 + 6) / PYLON_X); ci++) {
            const p = runs.pylon(ci, cj);
            if (p) pylons.push(p);
        }
    }
    // Chairlift lines: a corridor under the ropes and round the terminals.
    const lifts = [];
    for (let k = Math.round((x0 - 12) / LIFT_COL); k <= Math.round((x1 + 12) / LIFT_COL); k++) {
        for (let j = Math.floor((z0 - 40) / LIFT_BLOCK); j <= Math.floor((z1 + 40) / LIFT_BLOCK); j++) {
            const L = liftCached(k, j, park);
            const G = L ? null : gondolaAt(k, j, park);
            if (G) lifts.push({ x: G.x, w: G.half + 6, z0: G.sites[0] - 16, z1: G.sites[G.sites.length - 1] + 16 });
            if (!L) continue;
            // Longer at an end that has a ramp over its terminal.
            const last = L.sites.length - 1;
            const top = L.overs.some((o) => o.site === 0), end = L.overs.some((o) => o.site === last);
            lifts.push({
                x: L.x, w: L.half + 7,
                z0: L.sites[0] - (top ? OVER_GAP + OVER_L + OVER_RUNIN : 14), z1: L.sites[last] + (end ? OVER_LANDING : 14),
            });
        }
    }
    return { features, courses, pylons, lifts };
}

/** True if a tree at (x, z) would stand somewhere it must not. */
function blocked(x, z, c) {
    if (Math.abs(x) < 24 && z > -45 && z < 75) return true; // the start
    if (groomSD(x, z) < 2.5) return true; // groomed runs are cut through the trees
    if (reservedFromTrees(x, z)) return true; // so are landmarks
    for (const k of c.features) {
        const dx = x - k.x, dz = z - k.z;
        const sy = Math.sin(k.yaw), cy = Math.cos(k.yaw);
        const u = dx * sy + dz * cy, v = dx * cy - dz * sy;
        const end = k.L + (k.rail ? k.railLen : 0);
        // Lead-in paint and run-in, the ramp or rail, and a landing that
        // widens as it goes.
        if (u > -54 && u < end + 34 && Math.abs(v) < k.W * 0.5 + 7.5 + 0.14 * Math.max(0, u - end)) return true;
    }
    for (const r of c.courses) {
        if (x > r.x0 - 3 && x < r.x1 + 3 && z > r.z0 - 6 && z < r.z1 + 6) return true;
    }
    for (const p of c.pylons) {
        const dx = x - p.x, dz = z - p.z;
        if (dx * dx + dz * dz < 4.5 * 4.5) return true;
        if (p.ramp && Math.abs(dx) < LANE && dz > -(OVER_GAP + OVER_L + OVER_RUNIN) && dz < TOWER_LANE) return true;
    }
    for (const l of c.lifts) {
        if (Math.abs(x - l.x) < l.w && z > l.z0 && z < l.z1) return true;
    }
    return false;
}

/**
 * Which kind of tree grows at (x, z): firs and spruces, young ones among the
 * short, and here and there an exposed shoulder where the wind has the forest,
 * with flagged trees and snow ghosts. Its own hash, so nothing else about the
 * tree changes with it.
 */
function kindAt(x, z, h) {
    const p = hash(Math.round(x * 16), Math.round(z * 16), 120);
    const bare = smooth(Math.min(1, Math.max(0, (vnoise(x, z, 95, 121) - 0.56) / 0.16)));
    if (p < 0.03 + 0.05 * bare) return SNAG;
    const q = (p * 37.7) % 1;
    if (q < 0.72 * bare) return (p * 91.3) % 1 < 0.55 ? GHOST : FLAG;
    if (h < 8.4 && (p * 57.1) % 1 < 0.6) return YOUNG;
    return (p * 73.9) % 1 < 0.58 ? FIR : SPRUCE;
}

/** Kickers whose flight lane may cross the rectangle. */
function flights(park, x0, z0, x1, z1) {
    const out = [];
    for (const k of park.featuresIn(x0 - 62, z0 - FLIGHT - 10, x1 + 62, z1)) if (!k.rail && !k.pipe && !k.runout) out.push(k);
    return out;
}

/** Is (x, z) where a rider who goes straight off one of these kickers flies or lands? */
function inFlight(x, z, kickers) {
    for (const k of kickers) {
        const dx = x - k.x, dz = z - k.z, sy = Math.sin(k.yaw), cy = Math.cos(k.yaw);
        const u = dx * sy + dz * cy - k.L;
        if (u > 0 && u < FLIGHT && Math.abs(dx * cy - dz * sy) < FLIGHT_HALF) return true;
    }
    return false;
}

/** One tree's instance record. */
function tree(x, z, h, w, r, ribbon = 0, decor = ribbon > 0 ? 1 : 0) {
    const kind = decor ? SPRUCE : kindAt(x, z, h);
    const turn = r() * Math.PI * 2;
    const lean = r() < 0.25 ? 0.02 + 0.03 * r() : 0.012 * r();
    const la = r() * Math.PI * 2;
    // A flagged tree points its boughs downwind.
    const wind = (S.windDirection * Math.PI) / 180;
    const yaw = kind === FLAG ? Math.atan2(-Math.cos(wind), Math.sin(wind)) + (turn - Math.PI) * 0.12 : turn;
    return {
        x, z, h, w, yaw, kind,
        lx: Math.cos(la) * lean, lz: Math.sin(la) * lean,
        seed: r(), tint: r() * 2 - 1,
        snow: Math.min(1, Math.max(0, 0.45 + 0.5 * vnoise(x, z, 140, 104) + (r() - 0.5) * 0.3)) + (kind === GHOST ? 0.5 : 0),
        ribbon,
        decor,
        trunk: TRUNK_R * h * w + 0.03,
        g: undefined,
    };
}

/** A small deterministic generator, seeded per cell. */
function rng(a, b, c) {
    let i = 0;
    return () => hash(a, b, c * 977 + i++);
}

function pack(trees) {
    const d = new Float32Array(trees.length * F);
    trees.forEach((t, i) => {
        const o = i * F;
        d[o] = t.x; d[o + 1] = t.z; d[o + 2] = t.yaw; d[o + 3] = t.h;
        d[o + 4] = t.w; d[o + 5] = t.lx; d[o + 6] = t.lz; d[o + 7] = t.seed;
        d[o + 8] = t.tint; d[o + 9] = t.snow; d[o + 10] = t.ribbon; d[o + 11] = t.decor + 2 * t.kind;
    });
    return d;
}

export class Trees {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../terrain/terrain.js").Terrain} terrain
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     * @param {import("../vfx/particles.js").SprayField} spray
     */
    constructor(scene, terrain, sky, shadows, spray) {
        registerTreeShaders();
        this.scene = scene;
        this.terrain = terrain;
        this.hf = terrain.heightfield;
        this.park = this.hf.park;
        this.sky = sky;
        this.shadows = shadows;
        this.spray = spray;
        /** Generated chunks by key: { ci, cj, trees, data }. */
        this.chunks = new Map();
        this._runs = new Map();
        /** Tree hops by place, null where there is none. */
        this._hops = new Map();
        this._pylons = new Map();
        /** Tree runs being judged, by key. */
        this.active = new Map();
        this._prev = null;
        this._lastBuild = null;
        this._dirty = true;
        this._sinceBuild = 0;
        this._time = 0;
        this._brush = new Map();
        this._shedding = new TreeShedding();
        /** Shared GPU clod emitter, set by main; fine fallout still uses spray. */
        this.clods = null;
        /** Night glow on the gate tape, 0..1; main.js leaves it to night. */
        this.night = null;
        /** Sound for brushing the branches, and the camera rig to jolt; main.js sets them. */
        this.sfx = null;
        this._rig = null;
        this.brushDepth = 0;
        /** The last ride into a tree's branches, for tests: { depth, speed, lost, t }. */
        this.lastBrush = null;
        this.counts = [0, 0, 0];
        this.triangles = 0;

        this._wind = new Vector4();
        this._farEnd = new Vector2();
        /** Tests set their own [near, far] here; see BANDS. */
        this.bands = null;

        this._dropData = new Float32Array(BRUSHED * 4);
        this._brushData = new Float32Array(BRUSHED * 4);
        this._faces = new Float32Array(BRUSHED);
        this._faceVector = new Vector4();
        this._splits = new Vector4();

        this.meshes = [];
        this.materials = [];
        this.allMats = [];
        this.buffers = [];
        this.gpuBuffers = [];
        this._data = RawTexture.CreateRGBATexture(
            buildTreeData(), DATA_W, KINDS * 2, scene, false, false, Texture.NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT
        );
        // The bough maps, on their way while the rest is built; see `warmUp`.
        this._maps = Promise.all([loadMaps("trees-form", scene), loadMaps("trees-stuff", scene)]);
        this._maps.catch(() => {});
        this._bakeSetup();
        for (let lod = 0; lod < 3; lod++) {
            const far = lod === 2;
            const m = this._mesh("trees" + lod, far ? QUAD : buildTree(lod));
            const buf = new Float32Array(BAND_CAP[lod] * F);
            const gpu = new Buffer(scene.getEngine(), buf, true, F, false, true);
            this._instances(m, gpu, BAND_CAP[lod]);
            this.meshes.push(m);
            this.buffers.push(buf);
            this.gpuBuffers.push(gpu);

            const mat = this._makeMaterial("trees" + lod, far);
            m.material = mat;
            this.materials.push(mat);

            // A near tree's shadow is cast by fewer, wider boughs, on the same
            // instances. They are drawn by the shadow maps alone.
            let caster = m;
            if (lod === 0) {
                caster = this.shadowMesh = this._mesh("treesShadow", buildTree(2));
                this._instances(caster, gpu, BAND_CAP[lod]);
                caster.material = mat;
                scene.removeMesh(caster);
            }
            shadows.registerCaster(caster, (c) => this._makeDepth("treesDepth" + lod + "_" + c, far, true));
            // Each band only feeds the cascades its distances fall in (the
            // splits are about 26, 95 and 330 m).
            shadows.maps.forEach((map, c) => {
                if (CASTS[lod].includes(c)) return;
                const at = map.renderList.indexOf(caster);
                if (at >= 0) map.renderList.splice(at, 1);
            });
        }
        // Christmas decorations: one mesh per near band, thin-instanced over
        // the decorated trees only, so an undecorated pine pays nothing.
        this.decorMeshes = [];
        this.decorMaterials = [];
        this.decorBuffers = [];
        this.decorGpu = [];
        this.decorCounts = [0, 0];
        this._decorTris = [];
        for (let lod = 0; lod < 2; lod++) {
            const geo = buildDecor(lod);
            this._decorTris.push(geo.triangles);
            const m = new Mesh("treeDecor" + lod, scene);
            m.renderingGroupId = 1;
            m.alwaysSelectAsActiveMesh = true;
            m.doNotSyncBoundingInfo = true;
            const vd = new VertexData();
            vd.positions = geo.positions;
            vd.normals = geo.normals;
            vd.indices = geo.indices;
            vd.applyToMesh(m, false);
            m.setVerticesData("anchor", geo.anchor, false, 3);
            m.setVerticesData("aux", geo.aux, false, 4);
            const buf = new Float32Array(DECOR_CAP[lod] * F);
            const gpu = new Buffer(scene.getEngine(), buf, true, F, false, true);
            m.setVerticesBuffer(gpu.createVertexBuffer("treeA", 0, 4));
            m.setVerticesBuffer(gpu.createVertexBuffer("treeB", 4, 4));
            m.setVerticesBuffer(gpu.createVertexBuffer("treeC", 8, 4));
            m.thinInstanceSetBuffer("matrix", new Float32Array(DECOR_CAP[lod] * 16), 16, true);
            m.thinInstanceCount = 1;
            m.isVisible = false;
            const mat = this._makeDecorMaterial("treeDecor" + lod);
            m.material = mat;
            this.decorMeshes.push(m);
            this.decorMaterials.push(mat);
            this.decorBuffers.push(buf);
            this.decorGpu.push(gpu);
        }
        // Prepass materials come from `registerPrepass`.
        this._generateAll(0, 0);
    }

    /** A mesh for one band, with room for no bounds: the shader places it. */
    _mesh(name, geo) {
        const m = new Mesh(name, this.scene);
        m.renderingGroupId = 1;
        m.alwaysSelectAsActiveMesh = true;
        m.doNotSyncBoundingInfo = true;
        const vd = new VertexData();
        vd.positions = geo.positions;
        vd.indices = geo.indices;
        vd.applyToMesh(m, false);
        if (geo.part) m.setVerticesData("part", geo.part, false, 1);
        m.metadata = { triangles: geo.triangles };
        return m;
    }

    /**
     * The instance data is three instanced vec4s in one buffer. They are named
     * attributes of our own, listed on every material, because a shader that reads
     * Babylon's world0..3 fails pipeline validation whenever an effect is built
     * without instancing (the prepass warm-up builds one). Babylon's matrix buffer
     * stays, zeroed and unread, because the thin-instance count lives on it.
     */
    _instances(m, gpu, cap) {
        m.setVerticesBuffer(gpu.createVertexBuffer("treeA", 0, 4));
        m.setVerticesBuffer(gpu.createVertexBuffer("treeB", 4, 4));
        m.setVerticesBuffer(gpu.createVertexBuffer("treeC", 8, 4));
        m.thinInstanceSetBuffer("matrix", new Float32Array(cap * 16), 16, true);
        m.thinInstanceCount = 1; // never zero while visible: see `_bucket`
        m.isVisible = false;
    }

    /**
     * The far trees' maps: every kind from FAR_VIEWS sides, drawn once at the
     * start by the near trees' own shader. One holds normals, one materials; the
     * light is added when a far tree is drawn, so it is the same light.
     */
    _bakeSetup() {
        const scene = this.scene, n = FAR_VIEWS * KINDS;
        this._bakeMesh = this._mesh("treesBake", buildTree(0));
        const buf = new Float32Array(n * F);
        for (let i = 0; i < n; i++) {
            const view = i % FAR_VIEWS, kind = Math.floor(i / FAR_VIEWS);
            buf.set([view, kind, (view / FAR_VIEWS) * Math.PI * 2, 1, 1, 0, 0, 0.37, 0, 0.5, 0, kind * 2], i * F);
        }
        this._instances(this._bakeMesh, new Buffer(scene.getEngine(), buf, false, F, false, true), n);
        this._bakeMesh.thinInstanceCount = n;
        this._bakeMesh.isVisible = true;
        scene.removeMesh(this._bakeMesh);
        this.farMaps = ["Form", "Stuff"].map((what) => {
            const rt = new RenderTargetTexture(
                "treeFar" + what, { width: FAR_VIEWS * FAR_CELL[0], height: KINDS * FAR_CELL[1] }, scene,
                { generateMipMaps: true, generateDepthBuffer: true, samplingMode: Constants.TEXTURE_TRILINEAR_SAMPLINGMODE }
            );
            rt.clearColor = new Color4(0, 0, 0, 0);
            rt.wrapU = rt.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
            rt.anisotropicFilteringLevel = 1;
            rt.renderList = [this._bakeMesh];
            const mat = this._shader("treeBake" + what, "tree", "tree", {
                defines: ["TREE_BAKE", ...(what === "Stuff" ? ["TREE_BAKE_STUFF"] : [])], samplers: ["treeData", "treeForm", "treeStuff"],
            });
            this._bakeMesh.material = mat;
            rt.setMaterialForRendering(this._bakeMesh, mat);
            rt.bakeMaterial = mat;
            return rt;
        });
    }

    /** A material on the trees' own attributes and placement uniforms. */
    _shader(name, vertex, fragment, { uniforms = [], samplers = [], defines = [] }) {
        const mat = new ShaderMaterial(
            name, this.scene, { vertex, fragment },
            {
                attributes: ["position", "part", "treeA", "treeB", "treeC"],
                uniforms: [
                    "viewProjection", "cameraPos", "worldOrigin", "worldSize", "heightRes", "treeWind", "treeBrush", "treeFace", "treeFarEnd",
                    ...uniforms,
                ],
                samplers: ["heightTex", ...samplers],
                shaderLanguage: ShaderLanguage.WGSL,
                defines,
            }
        );
        mat.backFaceCulling = false;
        mat.setTexture("heightTex", this.hf.heightTex);
        if (samplers.includes("treeData")) mat.setTexture("treeData", this._data);
        if (samplers.includes("farForm")) mat.setTexture("farForm", this.farMaps[0]);
        if (samplers.includes("farStuff")) mat.setTexture("farStuff", this.farMaps[1]);
        this.allMats.push(mat);
        return mat;
    }

    _makeMaterial(name, far) {
        const mat = this._shader(name, far ? "treeFar" : "tree", far ? "treeFar" : "tree", {
            uniforms: [
                "sunDir", "sunRadiance", "shR",
                "cascadeMatrices", "cascadeSplits", "cascadeParams",
                "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                "ambientIntensity", "glintIntensity", "glintGrazing", "ribbonGlow", "decorGlow",
                ...SPELL_LIGHT_UNIFORMS,
            ],
            samplers: ["treeData", "skyLUT", "cascade0", "cascade1", "cascade2", ...(far ? ["farForm", "farStuff"] : ["treeForm", "treeStuff"])],
        });
        mat.setTexture("skyLUT", this.sky.lut);
        for (let i = 0; i < CASCADE_COUNT; i++) mat.setTexture("cascade" + i, this.shadows.maps[i]);
        mat.setFloat("ribbonGlow", 0);
        mat.setFloat("decorGlow", 0);
        return mat;
    }

    _makeDecorMaterial(name) {
        const mat = new ShaderMaterial(
            name, this.scene, { vertex: "treeDecor", fragment: "treeDecor" },
            {
                attributes: ["position", "normal", "anchor", "aux", "treeA", "treeB", "treeC"],
                uniforms: [
                    "viewProjection", "cameraPos", "worldOrigin", "worldSize", "heightRes", "treeWind", "treeBrush", "treeFace", "treeDrops",
                    "sunDir", "sunRadiance", "shR",
                    "cascadeMatrices", "cascadeSplits", "cascadeParams",
                    "shadowTexel", "shadowSoftness", "shadowBias",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                    "ambientIntensity", "decorGlow",
                ],
                samplers: ["heightTex", "treeData", "skyLUT", "cascade0", "cascade1", "cascade2"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.setTexture("heightTex", this.hf.heightTex);
        mat.setTexture("treeData", this._data);
        mat.setTexture("skyLUT", this.sky.lut);
        for (let i = 0; i < CASCADE_COUNT; i++) mat.setTexture("cascade" + i, this.shadows.maps[i]);
        mat.setFloat("decorGlow", 0);
        this.allMats.push(mat);
        return mat;
    }

    /** A depth material: one shadow cascade's, or the camera prepass's. */
    _makeDepth(name, far, light) {
        return this._shader(name, far ? "treeFar" : "treeDepth", "treeCut", {
            uniforms: ["lightViewProjection", "sunDir"],
            samplers: ["treeData", far ? "farForm" : "treeStuff"],
            defines: [...(far ? ["TREE_FAR"] : []), ...(light ? ["TREE_LIGHT"] : [])],
        });
    }

    /** @param {import("../render/depthPass.js").DepthPass} depth */
    registerPrepass(depth) {
        this.prepassMats = this.meshes.map((m, lod) => {
            const mat = this._makeDepth("treesPrepass" + lod, lod === 2, false);
            depth.registerCaster(m, mat);
            return mat;
        });
        this.decorPrepassMats = this.decorMeshes.map((m, lod) => {
            const mat = new ShaderMaterial(
                "treeDecorPrepass" + lod, this.scene, { vertex: "treeDecorPrepass", fragment: "treePrepass" },
                {
                    attributes: ["position", "normal", "anchor", "aux", "treeA", "treeB", "treeC"],
                    uniforms: ["viewProjection", "worldOrigin", "worldSize", "heightRes", "treeWind", "treeBrush", "treeFace", "treeDrops", "cameraPos"],
                    samplers: ["heightTex", "treeData"],
                    shaderLanguage: ShaderLanguage.WGSL,
                }
            );
            mat.backFaceCulling = false;
            mat.setTexture("heightTex", this.hf.heightTex);
            mat.setTexture("treeData", this._data);
            this.allMats.push(mat);
            depth.registerCaster(m, mat);
            return mat;
        });
    }

    /** Light-pool consumers, for night.addConsumers. */
    get lightMaterials() { return this.materials; }

    async warmUp() {
        const [form, stuff] = await this._maps;
        for (const m of this.allMats) {
            if (m.options.samplers.includes("treeForm")) m.setTexture("treeForm", form);
            if (m.options.samplers.includes("treeStuff")) m.setTexture("treeStuff", stuff);
        }
        this._uniforms(this.scene.activeCamera.position);
        for (const rt of this.farMaps) {
            await whenReady(rt.bakeMaterial, rt.name, [this._bakeMesh, true]);
            rt.render();
            this.scene.getEngine().flushFramebuffer();
        }
        for (let i = 0; i < 3; i++) {
            const m = this.meshes[i];
            await whenReady(this.materials[i], "trees" + i, [m, true]);
            if (this.prepassMats) await whenReady(this.prepassMats[i], "treesPrepass" + i, [m, true]);
        }
        for (let i = 0; i < 2; i++) {
            const m = this.decorMeshes[i];
            await whenReady(this.decorMaterials[i], "treeDecor" + i, [m, true]);
            if (this.decorPrepassMats) await whenReady(this.decorPrepassMats[i], "treeDecorPrepass" + i, [m, true]);
        }
    }

    // ------------------------------------------------------------ placement
    pylon(ci, cj) {
        const key = ckey(ci, cj);
        let p = this._pylons.get(key);
        if (p === undefined) {
            p = pylonAt(ci, cj, this.park);
            if (p) p.ramp = this._towerRamp(ci, cj, p);
            this._pylons.set(key, p);
        }
        return p;
    }

    /** The ramp over a light tower: { z } where it starts, or null. */
    _towerRamp(ci, cj, p) {
        if (hash(ci, cj, 87) >= P_TOWER_RAMP) return null;
        const z = p.z - OVER_GAP - OVER_L, z0 = z - OVER_RUNIN, z1 = p.z + OVER_LANDING;
        if (Math.abs(p.x) < 24 && z0 < 75 && z1 > -45) return null; // the start
        if (reservedAt(p.x, z0, 6) || reservedAt(p.x, z1, 6)) return null;
        for (let s = z0; s <= z1; s += 4) if (groomSD(p.x, s) < 4) return null;
        // The next towers up and down the hill must not stand in its line.
        for (const dj of [-1, 1]) {
            const q = pylonAt(ci, cj + dj, this.park);
            if (q && Math.abs(q.x - p.x) < 4 && q.z > z0 && q.z < z1) return null;
        }
        return overClear(this.park, p.x, z0, z1) ? { z } : null;
    }

    /**
     * Ramps over light towers and stands of pines whose start lies in the
     * rectangle, for the lifts to build (`Lifts.rampSources`).
     */
    overRamps(x0, z0, x1, z1) {
        if (MILL) return [];
        const out = [];
        for (let cj = Math.floor(z0 / PYLON_Z); cj <= Math.floor((z1 + 40) / PYLON_Z); cj++) {
            for (let ci = Math.floor(x0 / PYLON_X); ci <= Math.floor(x1 / PYLON_X); ci++) {
                const p = this.pylon(ci, cj);
                if (p?.ramp) out.push({ key: "p" + ci + "," + cj, x: p.x, z: p.ramp.z, over: [{ x: p.x, z: p.z, h: p.h + HOP_OVER }] });
            }
        }
        for (const hop of this.hopsIn(x0, z0, x1, z1)) out.push(hop.ramp);
        return out;
    }

    /** The tree run in park cell (ci, cj), or null. Cached. */
    runAt(ci, cj) {
        if (MILL) return null;
        const key = ckey(ci, cj);
        let run = this._runs.get(key);
        if (run !== undefined) return run;
        run = this._buildRun(ci, cj);
        this._runs.set(key, run);
        return run;
    }

    _buildRun(ci, cj) {
        if (cj === 0 && (ci === 0 || ci === -1)) return null;
        if (cellFeature(ci, cj) || courseAt(ci, cj) || groomColumn(ci) || landmarkCell(ci, cj)) return null;
        if (hash(ci, cj, 81) >= P_TREERUN) return null;
        const cx = (ci + 0.5 + (hash(ci, cj, 83) - 0.5) * 0.16) * CELL_X;
        const swing = 3.0 + 1.4 * hash(ci, cj, 84);
        const first = hash(ci, cj, 85) < 0.5 ? -1 : 1;
        const halfW = swing + GATE_HALF + 7;
        // Eight gate slots down the cell. The park is dense, and a neighbor's
        // lead-in or landing often crosses part of the cell, so the run takes
        // the longest unbroken stretch of clear slots, if it is five or more.
        const zs = (cj + 0.05) * CELL_Z;
        const clear = clearances(this.park, cx - halfW, zs - 14, cx + halfW, zs + 7 * RUN_SPACING + 14, this);
        const r = rng(ci, cj, 86);
        const slots = [];
        for (let i = 0; i < 8; i++) {
            const gx = cx + swing * (i % 2 === 0 ? first : -first);
            const gz = zs + i * RUN_SPACING;
            const pair = [-1, 1].map((s) => [gx + s * GATE_HALF, gz + (r() - 0.5) * 0.6]);
            slots.push({ gx, gz, pair, ok: !pair.some(([x, z]) => blocked(x, z, clear)) });
        }
        let best = [0, 0];
        for (let i = 0, start = 0; i <= 8; i++) {
            if (i === 8 || !slots[i].ok) {
                if (i - start > best[1] - best[0]) best = [start, i];
                start = i + 1;
            }
        }
        if (best[1] - best[0] < 5) return null;
        const use = slots.slice(best[0], best[1]);
        const box = { x0: cx - halfW, x1: cx + halfW, z0: use[0].gz - 14, z1: use[use.length - 1].gz + 14 };
        // A tower in the corridor would sit in the line: no run here.
        for (const p of clear.pylons) {
            if (p.x > box.x0 - 3 && p.x < box.x1 + 3 && p.z > box.z0 - 3 && p.z < box.z1 + 3) return null;
        }
        const gates = [];
        const trees = [];
        use.forEach((g, i) => {
            for (const [x, z] of g.pair) trees.push(tree(x, z, 6.5 + 2.5 * r(), 0.74 + 0.08 * r(), r, 1 + (i % 2)));
            gates.push({ x: g.gx, z: g.gz });
        });
        const z1 = gates[gates.length - 1].z;
        // The walls: a pine every 8 to 12 m down both sides, clear of the line.
        for (const s of [-1, 1]) {
            for (let z = box.z0 + 3; z < box.z1 - 2; z += 8 + 4 * r()) {
                const x = cx + s * (swing + GATE_HALF + 4.5 + 2.5 * r());
                if (blocked(x, z, clear)) continue;
                trees.push(tree(x, z, 7 + 5 * r(), 0.85 + 0.2 * r(), r));
            }
        }
        return { key: "t" + ci + "," + cj, ci, cj, gates, trees, box, z0: gates[0].z, z1 };
    }

    /**
     * The tree hop at column boundary hi (between two park columns, where the
     * snow is open) in block hj: a ramp, a gap and three rows of pines to fly
     * over, or null where no strip long enough is clear. Cached.
     */
    hopAt(hi, hj) {
        if (MILL) return null;
        const key = ckey(hi, hj);
        let hop = this._hops.get(key);
        if (hop === undefined) {
            hop = this._buildHop(hi, hj);
            this._hops.set(key, hop);
        }
        return hop;
    }

    _buildHop(hi, hj) {
        const cx = hi * CELL_X + (hash(hi, hj, 88) - 0.5) * 3;
        for (const dj of [0, 1]) if (reservedAt(cx, (hj + dj + 0.05) * CELL_Z, 8)) return null;
        const last = OVER_L + HOP_ROWS[HOP_ROWS.length - 1];
        const zs = hj * CELL_Z, span = OVER_RUNIN + last + HOP_LANDING;
        const clear = clearances(this.park, cx - 8, zs, cx + 8, zs + CELL_Z + 12, this);
        const runs = this.runsIn(cx - LANE - 1, zs, cx + LANE + 1, zs + CELL_Z + 12);
        const free = (z0, z1) => {
            if (runs.some((t) => t.box.z1 > z0 && t.box.z0 < z1)) return false;
            for (let z = z0; z <= z1; z += 3) for (const v of [-4.5, 0, 4.5]) if (blocked(cx + v, z, clear)) return false;
            return true;
        };
        let z0 = null;
        for (let z = zs; z0 === null && z + span < zs + CELL_Z + 8; z += 6) if (free(z, z + span)) z0 = z;
        if (z0 === null) return null;
        const r = rng(hi, hj, 89);
        const rz = z0 + OVER_RUNIN, lip = rz + OVER_L;
        const trees = [], over = [];
        HOP_ROWS.forEach((d, i) => {
            const z = lip + d;
            const h = 7 + 2.5 * r();
            trees.push(tree(cx + (r() - 0.5) * 0.8, z, h, 0.8 + 0.12 * r(), r));
            // Shorter ones either side of the middle row fill the stand out.
            if (i === 1) for (const s of [-1, 1]) trees.push(tree(cx + s * HOP_SIDE, z + r() - 0.5, 0.8 * h, 0.85, r));
            over.push({ x: cx, z, h: h + HOP_OVER });
        });
        // The forest keeps out for a while past the checked landing too, for fast riders.
        const box = { x0: cx - LANE - 1, x1: cx + LANE + 1, z0, z1: z0 + span + 20 };
        const key = "h" + hi + "," + hj;
        return { key, trees, box, ramp: { key, x: cx, z: rz, over } };
    }

    /** Tree hops whose box overlaps the rectangle. */
    hopsIn(x0, z0, x1, z1) {
        const out = [];
        for (let hj = Math.floor(z0 / CELL_Z) - 1; hj <= Math.floor(z1 / CELL_Z); hj++) {
            for (let hi = Math.floor(x0 / CELL_X); hi <= Math.ceil(x1 / CELL_X); hi++) {
                const t = this.hopAt(hi, hj);
                if (t && t.box.x1 > x0 && t.box.x0 < x1 && t.box.z1 > z0 && t.box.z0 < z1) out.push(t);
            }
        }
        return out;
    }

    /** Tree runs whose box overlaps the rectangle. */
    runsIn(x0, z0, x1, z1) {
        const out = [];
        for (let cj = Math.floor(z0 / CELL_Z) - 1; cj <= Math.floor(z1 / CELL_Z); cj++) {
            for (let ci = Math.floor(x0 / CELL_X) - 1; ci <= Math.floor(x1 / CELL_X) + 1; ci++) {
                const t = this.runAt(ci, cj);
                if (t && t.box.x1 > x0 && t.box.x0 < x1 && t.box.z1 > z0 && t.box.z0 < z1) out.push(t);
            }
        }
        return out;
    }

    /** Generate one chunk's trees: the forest, and any tree-run trees standing in it. */
    _chunk(ci, cj) {
        const x0 = ci * CHUNK, z0 = cj * CHUNK, x1 = x0 + CHUNK, z1 = z0 + CHUNK;
        const clear = MILL ? null : clearances(this.park, x0, z0, x1, z1, this);
        const kickers = MILL ? null : flights(this.park, x0, z0, x1, z1);
        const runs = MILL ? [] : [...this.runsIn(x0, z0, x1, z1), ...this.hopsIn(x0, z0, x1, z1)];
        const trees = [];
        const n = CHUNK / CAND;
        for (let j = 0; j < n; j++) {
            for (let i = 0; i < n; i++) {
                const gi = ci * n + i, gj = cj * n + j;
                const x = (gi + 0.15 + 0.7 * hash(gi, gj, 111)) * CAND;
                const z = (gj + 0.15 + 0.7 * hash(gi, gj, 112)) * CAND;
                const d = density(x, z);
                if (d <= 0 || hash(gi, gj, 113) >= d * CAND * CAND) continue;
                if (!MILL && (blocked(x, z, clear) || inFlight(x, z, kickers))) continue;
                let inRun = false;
                for (const t of runs) {
                    if (x > t.box.x0 && x < t.box.x1 && z > t.box.z0 && z < t.box.z1) { inRun = true; break; }
                }
                if (inRun) continue;
                const r = rng(gi, gj, 114);
                const e = forestDepth(x, z);
                // Younger, shorter trees at the edge of the run.
                const h = e < EDGE ? 6 + 7 * Math.pow(r(), 1.2) : 7.5 + 6.5 * r();
                trees.push(tree(x, z, h, 0.82 + 0.32 * r(), r));
            }
        }
        // A run's own trees live in whichever chunks they stand in, so the
        // collision hash finds them.
        for (const t of runs) {
            for (const tr of t.trees) {
                if (tr.x >= x0 && tr.x < x1 && tr.z >= z0 && tr.z < z1) trees.push(tr);
            }
        }
        const decor = trees.filter((t) => t.decor);
        return {
            ci, cj, cx: x0 + CHUNK / 2, cz: z0 + CHUNK / 2, trees, data: pack(trees),
            nDecor: decor.length, decorData: decor.length ? pack(decor) : null,
        };
    }

    _range(cx, cz) {
        return {
            i0: Math.floor((cx - SPAN_X) / CHUNK), i1: Math.floor((cx + SPAN_X) / CHUNK),
            j0: Math.floor((cz - SPAN_BACK) / CHUNK), j1: Math.floor((cz + SPAN_AHEAD) / CHUNK),
        };
    }

    /** Everything in range at once: behind the loading screen. */
    _generateAll(cx, cz) {
        const r = this._range(cx, cz);
        for (let cj = r.j0; cj <= r.j1; cj++) {
            for (let ci = r.i0; ci <= r.i1; ci++) {
                const key = ckey(ci, cj);
                if (!this.chunks.has(key)) this.chunks.set(key, this._chunk(ci, cj));
            }
        }
        this._dirty = true;
    }

    /** Stream chunks round the camera, nearest first, within a time budget. */
    _stream(cx, cz) {
        const r = this._range(cx, cz);
        const key0 = r.i0 + "," + r.j0 + "," + r.i1 + "," + r.j1;
        if (key0 === this._rangeKey && !this._missing?.length) return;
        if (key0 !== this._rangeKey) {
            this._rangeKey = key0;
            const missing = [];
            for (let cj = r.j0; cj <= r.j1; cj++) {
                for (let ci = r.i0; ci <= r.i1; ci++) {
                    if (!this.chunks.has(ckey(ci, cj))) {
                        const dx = (ci + 0.5) * CHUNK - cx, dz = (cj + 0.5) * CHUNK - cz;
                        missing.push([dx * dx + dz * dz, ci, cj]);
                    }
                }
            }
            missing.sort((a, b) => b[0] - a[0]); // nearest last, popped first
            this._missing = missing;
            // Drop chunks well outside the window.
            for (const [k, c] of this.chunks) {
                if (c.ci < r.i0 - 2 || c.ci > r.i1 + 2 || c.cj < r.j0 - 2 || c.cj > r.j1 + 2) {
                    this.chunks.delete(k);
                    this._dirty = true;
                }
            }
            // Caches of runs and towers only grow while riding; trim them.
            if (this._runs.size > 6000) this._runs.clear();
            if (this._hops.size > 6000) this._hops.clear();
            if (this._pylons.size > 6000) this._pylons.clear();
        }
        const t0 = performance.now();
        while (this._missing.length && performance.now() - t0 < GEN_BUDGET) {
            const [, ci, cj] = this._missing.pop();
            const key = ckey(ci, cj);
            if (this.chunks.has(key)) continue;
            this.chunks.set(key, this._chunk(ci, cj));
            this._dirty = true;
        }
    }

    /** Sort every chunk's trees into the three bands, nearest chunks first. */
    _bucket(cx, cz) {
        const [near, end] = this.bands || BANDS[S.preset] || BANDS.ultra;
        this._farEnd.set(end - FAR_FADE, end);
        // Buckets hold until the camera has moved REBUILD_MOVE, so the two that
        // overlap reach that much farther.
        const lo = [0, near, end - FAR_FADE - REBUILD_MOVE], hi = [near, end + REBUILD_MOVE, TREE_END];
        const lo2 = lo.map((d) => d * d), hi2 = hi.map((d) => d * d);
        const counts = [0, 0, 0], bufs = this.buffers;
        const dc = [0, 0], dbufs = this.decorBuffers;
        const half = CHUNK * 0.7072;
        // Front to back near the camera, so what is hidden is never shaded.
        const close = [], rest = [];
        for (const c of this.chunks.values()) {
            if (!c.trees.length) continue;
            const d = Math.hypot(c.cx - cx, c.cz - cz);
            if (d - half > TREE_END) continue;
            c.d = d;
            (d - half < hi[1] ? close : rest).push(c);
        }
        close.sort((a, b) => a.d - b.d);
        for (const list of [close, rest]) for (const c of list) {
            const c0 = Math.max(0, c.d - half), c1 = c.d + half;
            for (let l = 0; l < 3; l++) {
                if (c1 < lo[l] || c0 >= hi[l]) continue;
                const n = c.trees.length;
                // Whole chunk inside the band: copy it in one go.
                if (c0 >= lo[l] && c1 < hi[l]) {
                    if (counts[l] + n > BAND_CAP[l]) continue;
                    bufs[l].set(c.data, counts[l] * F);
                    counts[l] += n;
                    continue;
                }
                for (let i = 0; i < n && counts[l] < BAND_CAP[l]; i++) {
                    const t = c.trees[i];
                    const dx = t.x - cx, dz = t.z - cz, d2 = dx * dx + dz * dz;
                    if (d2 < lo2[l] || d2 >= hi2[l]) continue;
                    bufs[l].set(c.data.subarray(i * F, i * F + F), counts[l] * F);
                    counts[l]++;
                }
            }
            if (!c.nDecor || c0 > DECOR_END) continue;
            for (let i = 0; i < c.trees.length; i++) {
                const t = c.trees[i];
                if (!t.decor) continue;
                const d = Math.hypot(t.x - cx, t.z - cz), l = d < near ? 0 : 1;
                if (d > DECOR_END || dc[l] >= DECOR_CAP[l]) continue;
                dbufs[l].set(c.data.subarray(i * F, i * F + F), dc[l] * F);
                dc[l]++;
            }
        }
        this.counts = counts;
        this.triangles = 0;
        const show = (m, n) => {
            // A thin-instanced mesh with no instances draws itself once, as a
            // plain mesh: hide it instead.
            m.isVisible = n > 0 && S.showTerrain !== false;
            if (n > 0) m.thinInstanceCount = n;
        };
        for (let l = 0; l < 3; l++) {
            const m = this.meshes[l];
            show(m, counts[l]);
            if (l === 0) show(this.shadowMesh, counts[0]);
            if (counts[l] > 0) this.gpuBuffers[l].updateDirectly(this.buffers[l], 0, counts[l]);
            this.triangles += counts[l] * m.metadata.triangles;
        }
        this.decorCounts = dc;
        for (let l = 0; l < 2; l++) {
            show(this.decorMeshes[l], dc[l]);
            if (dc[l] > 0) this.decorGpu[l].updateDirectly(this.decorBuffers[l], 0, dc[l]);
            this.triangles += dc[l] * this._decorTris[l];
        }
    }

    _uniforms(cameraPos) {
        const hf = this.hf;
        const wa = (S.windDirection * Math.PI) / 180;
        this._shedding.write(this._brushData, cameraPos, this._faces);
        this._shedding.write(this._dropData, cameraPos, null, this._shedding.drops);
        for (let i=0; i<2; i++) {
            this.decorMaterials[i].setArray4("treeDrops", this._dropData);
            this.decorPrepassMats?.[i].setArray4("treeDrops", this._dropData);
        }
        this._faceVector.copyFromFloats(this._faces[0], this._faces[1], this._faces[2], this._faces[3]);
        this._wind.set(Math.sin(wa), Math.cos(wa), 0.0035 * S.windStrength * weather.windScale, this._time);
        for (const m of this.allMats) {
            // By reference: a re-bake later this frame moves it in place.
            m.setVector2("worldOrigin", hf.origin);
            m.setFloat("worldSize", hf.size);
            m.setFloat("heightRes", 4096);
            m.setVector4("treeWind", this._wind);
            m.setArray4("treeBrush", this._brushData);
            m.setVector4("treeFace", this._faceVector);
            m.setVector2("treeFarEnd", this._farEnd);
            m.setVector3("cameraPos", cameraPos);
            m.setVector3("sunDir", this.sky.sunDir);
        }
        const sky = this.sky, sh = this.shadows;
        this._splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
        // Gate garlands glow a little by day and like the rail LEDs at night.
        const day = this.night ? this.night._daySun : 20;
        const glow = day * (0.02 + 0.05 * (this.night ? this.night.amount : 0));
        // Christmas lights: dark by day, lit at dusk like the lift towers.
        const decorGlow = day * 0.05 * (this.night ? this.night.amount : 0);
        for (const m of this.decorMaterials) {
            m.setVector3("cameraPos", cameraPos);
            m.setVector3("sunDir", sky.sunDir);
            m.setColor3("sunRadiance", sky.sunRadiance);
            m.setArray4("shR", sky.sh);
            bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
            m.setVector4("cascadeSplits", this._splits);
            m.setArray4("cascadeParams", sh.paramData);
            m.setFloat("shadowTexel", sh.texelSize);
            m.setFloat("shadowSoftness", 1.2);
            m.setFloat("shadowBias", 0.03);
            m.setFloat("fogDensity", S.fogDensity * weather.fogScale);
            m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
            m.setFloat("fogStart", S.fogStart * weather.fogStartScale);
            m.setFloat("aerialStrength", S.aerialStrength);
            m.setFloat("ambientIntensity", S.ambientIntensity);
            m.setFloat("decorGlow", decorGlow);
        }
        for (const m of this.materials) {
            m.setColor3("sunRadiance", sky.sunRadiance);
            m.setArray4("shR", sky.sh);
            bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
            m.setVector4("cascadeSplits", this._splits);
            m.setArray4("cascadeParams", sh.paramData);
            m.setFloat("fogDensity", S.fogDensity * weather.fogScale);
            m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
            m.setFloat("fogStart", S.fogStart * weather.fogStartScale);
            m.setFloat("aerialStrength", S.aerialStrength);
            m.setFloat("ambientIntensity", S.ambientIntensity);
            m.setFloat("glintIntensity", S.glintIntensity);
            m.setFloat("glintGrazing", S.glintGrazing);
            m.setFloat("ribbonGlow", glow);
            m.setFloat("decorGlow", decorGlow);
        }
    }

    /**
     * Stream, bucket and light the forest; judge tree runs and shed snow.
     * Call after the trick system's update, like the slalom.
     * @param {number} dt
     * @param {import("../character/controller.js").CharacterController} ch
     * @param {import("../character/tricks.js").TrickSystem} tricks
     * @param {import("@babylonjs/core/Cameras/camera").Camera} camera
     */
    update(dt, ch, tricks, camera) {
        this._time += dt;
        const cam = camera.position;
        this._sinceBuild += dt;
        const lb = this._lastBuild;
        const moved = !lb || Math.hypot(cam.x - lb.x, cam.z - lb.z) > REBUILD_MOVE;
        const rebuild = moved || (this._dirty && this._sinceBuild > 0.25);
        // Generation and re-sorting never share a frame, so neither adds to
        // the other's spike.
        if (!rebuild) this._stream(cam.x, cam.z);
        if (rebuild) {
            this._bucket(cam.x, cam.z);
            this._lastBuild = { x: cam.x, z: cam.z };
            this._dirty = false;
            this._sinceBuild = 0;
        }
        this._judge(dt, ch, tricks);
        this._branches(dt, ch);
        this._shedding.update(dt, weather.snowfall);
        this._uniforms(cam);
    }

    // --------------------------------------------------------------- runs
    _judge(dt, ch, tricks) {
        const x = ch.position.x, z = ch.position.z;
        const prev = this._prev;
        this._prev = { x, z };
        for (const a of this.active.values()) a.t += dt;
        if (!prev || Math.hypot(x - prev.x, z - prev.z) > 20) return;
        // Pick up runs with a gate still ahead of the rider, at that gate (a
        // run can be joined partway, or again after a miss); forget the rest.
        for (const run of this.runsIn(x - 20, z - 10, x + 20, z + 40)) {
            if (this.active.has(run.key) || z >= run.z1) continue;
            const next = run.gates.findIndex((g) => g.z > z);
            if (next >= 0) this.active.set(run.key, { run, next, start: next, passed: 0, t: 0, done: false });
        }
        for (const [k, a] of this.active) {
            if (a.done || z > a.run.z1 + 30) { this.active.delete(k); continue; }
            const g = a.run.gates[a.next];
            if (!(prev.z < g.z && z >= g.z)) continue;
            const t = (g.z - prev.z) / (z - prev.z);
            const gx = prev.x + (x - prev.x) * t;
            const inside = Math.abs(gx - g.x) <= GATE_PASS && ch.bail <= 0;
            a.next++;
            if (inside) {
                if (a.passed === 0) {
                    a.start = a.next - 1;
                    a.t = 0;
                }
                a.passed++;
                tricks.gate(a.passed, a.run.gates.length - a.start);
                if (a.next >= a.run.gates.length) this._finish(a, tricks);
            } else if (a.passed > 0) {
                // A miss ends this run of gates; the next gate can start another.
                this._finish(a, tricks);
                a.passed = 0;
                a.done = false;
            }
            if (a.next >= a.run.gates.length) a.done = true;
        }
    }

    _finish(a, tricks) {
        a.done = true;
        tricks.slalom(a.passed, a.run.gates.length - a.start, a.t, a.start === 0);
    }

    // ------------------------------------------------------------ contact
    /** Trees whose trunk might be within `r` metres of (x, z). */
    *near(x, z, r) {
        const i0 = Math.floor((x - r - 2) / CHUNK), i1 = Math.floor((x + r + 2) / CHUNK);
        const j0 = Math.floor((z - r - 2) / CHUNK), j1 = Math.floor((z + r + 2) / CHUNK);
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const c = this.chunks.get(ckey(i, j));
                if (!c) continue;
                for (const t of c.trees) {
                    if (Math.abs(t.x - x) < r + 3 && Math.abs(t.z - z) < r + 3) yield t;
                }
            }
        }
    }

    /**
     * Calls `cb(x, z, radius)` for every trunk standing inside the XZ box.
     * Allocation-free, for AI riders steering round obstacles.
     * @param {(x: number, z: number, radius: number) => void} cb
     */
    forEachSolidNear(x0, z0, x1, z1, cb) {
        const i0 = Math.floor(x0 / CHUNK), i1 = Math.floor(x1 / CHUNK);
        const j0 = Math.floor(z0 / CHUNK), j1 = Math.floor(z1 / CHUNK);
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const c = this.chunks.get(ckey(i, j));
                if (!c) continue;
                const trees = c.trees;
                for (let k = 0; k < trees.length; k++) {
                    const t = trees[k];
                    if (t.x >= x0 && t.x <= x1 && t.z >= z0 && t.z <= z1) cb(t.x, t.z, t.trunk);
                }
            }
        }
    }

    _ground(t) {
        if (t.g === undefined && this.hf.covers(t.x, t.z)) t.g = this.terrain.heightAt(t.x, t.z);
        return t.g === undefined ? null : t.g;
    }

    /**
     * Trunks are solid. A real hit, 4 m/s or more into the trunk, crashes the
     * rider; slower contact leans on it.
     * @param {import("../character/controller.js").CharacterController} ch
     */
    collide(ch, rig) {
        this._rig = rig;
        if (ch.rail) return;
        const p = ch.position;
        for (const t of this.near(p.x, p.z, 1)) {
            const dx = p.x - t.x, dz = p.z - t.z;
            const reach = t.trunk + REACH;
            const d2 = dx * dx + dz * dz;
            if (d2 > reach * reach) continue;
            const g = this._ground(t);
            if (g === null || p.y > g + t.h * 0.8) continue; // over the top
            const d = Math.sqrt(d2) || 1e-3;
            const nx = dx / d, nz = dz / d;
            p.x = t.x + nx * reach;
            p.z = t.z + nz * reach;
            const into = ch.velocity.x * nx + ch.velocity.z * nz;
            if (-into < CRASH_SPEED || ch.bail > 0) {
                if (into < 0) {
                    ch.velocity.x -= nx * into;
                    ch.velocity.z -= nz * into;
                }
                return;
            }
            ch.crash("Hit a tree", nx, nz, rig);
            this._shed(t, p, ch, 70, true);
            const side = (Math.sin(ch.facing) * nz - Math.cos(ch.facing) * nx) >= 0 ? 1 : -1;
            ch.facing += side * 0.9;
            p.x = t.x + nx * (reach + 0.5);
            p.z = t.z + nz * (reach + 0.5);
            return;
        }
    }

    /**
     * Riding through a tree's outer branches: they slow the rider, more the
     * deeper and faster, with a swish, a puff of snow off the boughs, a buzz in
     * the pad and a jolt of the camera. The trunk itself is `collide`'s.
     */
    _branches(dt, ch) {
        const p = ch.position;
        const v = ch.velocity;
        const sp = Math.hypot(v.x, v.z);
        const seen = this._seen || (this._seen = new Set());
        seen.clear();
        /** How deep the rider is in any tree's branches this frame, 0..1, for tests. */
        this.brushDepth = 0;
        if (ch.rail) return;
        for (const t of this.near(p.x, p.z, 3.5)) {
            const g = this._ground(t);
            if (g === null) continue;
            // The lowest tier's skirt droops to the snow, so anywhere below the
            // crown base counts as the bottom of the crown.
            const rel = Math.max(CROWN_BASE, (p.y + 0.9 - g) / t.h);
            const R = crownRadius(rel) * t.h * t.w;
            if (R <= 0) continue;
            const d = Math.hypot(p.x - t.x, p.z - t.z);
            const edge = R * 0.92;
            if (d > edge || d < t.trunk) continue;
            seen.add(t);
            const inner = t.trunk + REACH;
            const depth = Math.min(1, Math.max(0, (edge - d) / Math.max(0.3, edge - inner)));
            this.brushDepth = Math.max(this.brushDepth, depth);
            if (sp < BRUSH_MIN || !(dt > 0)) continue;
            const was = this._brush.get(t) || 0;
            this._brush.set(t, was + dt);
            if (!was) {
                // The first touch is always at the edge, so the hit is sized
                // by how deep the rider's line will take them: the closest
                // the current heading passes the trunk.
                const toward = v.x * (t.x - p.x) + v.z * (t.z - p.z) > 0;
                const miss = toward ? Math.abs((v.x * (t.z - p.z) - v.z * (t.x - p.x)) / sp) : d;
                const line = Math.min(1, Math.max(0, (edge - miss) / Math.max(0.3, edge - inner)));
                this._hitBranches(t, p, ch, Math.max(depth, line), sp);
            } else {
                // A long push through the boughs keeps rustling.
                if (Math.floor(was / 0.28) !== Math.floor((was + dt) / 0.28)) {
                    this.sfx?.brush(0.55 * Math.min(1, sp / 20) * (0.4 + 0.6 * depth), depth);
                }
            }
            const k = Math.max(0, 1 - (BRUSH_DRAG + (BRUSH_DRAG_DEEP - BRUSH_DRAG) * depth) * dt);
            v.x *= k;
            v.z *= k;
        }
        for (const t of this._brush.keys()) if (!seen.has(t)) this._brush.delete(t);
    }

    /** The moment the rider rides into a tree's branches. */
    _hitBranches(t, p, ch, depth, sp) {
        const v = ch.velocity;
        const k = 1 - (BRUSH_HIT + (BRUSH_HIT_DEEP - BRUSH_HIT) * depth);
        v.x *= k;
        v.z *= k;
        const lvl = Math.min(1, sp / 20) * (0.4 + 0.6 * depth);
        this.lastBrush = { depth, speed: sp, lost: sp * (1 - k), t: this._time };
        if (this._shed(t, p, ch, 14 + 30 * depth + Math.min(24, sp))) this._puff(t, p, ch, depth);
        this.sfx?.brush(lvl, depth);
        rumble(0.06 + 0.3 * lvl, 0.2 + 0.4 * lvl, 80 + 80 * depth);
        this._rig?.addTrauma?.(0.05 + 0.2 * lvl);
    }

    /** Snow thrown sideways off the boughs the rider pushed aside. */
    _puff(t, p, ch, depth) {
        const sp = this.spray;
        if (!sp) return;
        const v = ch.velocity;
        let nx = p.x - t.x, nz = p.z - t.z;
        const nl = Math.hypot(nx, nz) || 1;
        nx /= nl;
        nz /= nl;
        const n = 14 + Math.round(26 * depth);
        for (let i = 0; i < n; i++) {
            const out = 1.5 + Math.random() * 2.5;
            sp.emit(
                p.x + (Math.random() - 0.5) * 0.8, p.y + 0.5 + Math.random() * 1.6, p.z + (Math.random() - 0.5) * 0.8,
                v.x * 0.5 + nx * out + (Math.random() - 0.5), 0.6 + Math.random() * 1.6, v.z * 0.5 + nz * out + (Math.random() - 0.5),
                0.18 + Math.random() * 0.24, 0.8 + Math.random() * 0.8, 0, 2.2, 1
            );
        }
    }

    /** A falling load from the contacted bough, followed by fine powder. */
    _shed(t, p, ch, count, trunk = false) {
        if (t.kind === SNAG) return;
        const sp = this.spray;
        const v = ch.velocity;
        const ground = this._ground(t);
        const dx = p.x - t.x, dz = p.z - t.z;
        const angle = Math.atan2(dz, dx);
        const available = this._shedding.take(t, trunk ? 1 : Math.min(0.72, count / 90), angle, trunk);
        if (!available) return;
        const r = t.h * t.w * (trunk ? 0.138 : 0.175);
        const load = available * Math.min(1, 0.2 + 0.8 * t.snow);
        this.sfx?.field?.hit("fall", 0.24 + load * 0.7, 1.1 - load * 0.21, 0.55);
        // Spread heavier releases across adjacent branches without changing
        // the total mass. A trunk hit takes whatever the initial brush left.
        const sideShare = 0.25 * Math.min(1, Math.max(0, (count - 36) / 24));
        const packets = sideShare > 0 ? 3 : 1;
        const piles = this.terrain.deform.piles;
        for (let j = 0; j < packets; j++) {
            const a = angle + (j === 0 ? 0 : j === 1 ? -1.18 : 1.18);
            const nx = Math.cos(a), nz = Math.sin(a);
            const x = t.x + nx * r, z = t.z + nz * r;
            const y = Math.max(this.terrain.heightAt(x, z) + 1.2,
                Math.min(ground + t.h * 0.8, Math.max(p.y + 1.65, ground + t.h * (0.21 + j * 0.1))));
            const vx = nx * 0.85 + v.x * 0.025, vz = nz * 0.85 + v.z * 0.025;
            const mass = load * (j === 0 ? 1 - 2 * sideShare : sideShare);
            piles.drop(x, y, z, vx, vz, mass, (px, pz) => this.terrain.heightAt(px, pz));
            this.clods?.burst(x, y, z, vx, vz, Math.sqrt(mass));
            if (sp) this._dust(sp, x, y, z, vx, vz, Math.ceil(56 * mass));
        }
        return available;
    }

    _dust(sp, xBough, yBough, zBough, vx, vz, n) {
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2;
            const r = 0.3 + Math.random() * 1.1;
            const high = Math.random() < 0.35;
            sp.emit(
                xBough + Math.cos(a) * r, high ? yBough : yBough - Math.random() * 1.1, zBough + Math.sin(a) * r,
                vx + Math.cos(a) * 0.6, -0.5 - Math.random(), vz + Math.sin(a) * 0.6,
                0.05 + Math.random() * 0.1, 0.9 + Math.random() * 1.1, 0, 2.6
            );
        }
    }
}
