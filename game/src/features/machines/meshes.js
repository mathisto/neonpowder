/**
 * The machines' shapes, and the kit that draws them.
 *
 * Everything is a thin instance of a template on one copy of the lifts'
 * material (world/lifts.js), so painted steel, fog, the light pool and the
 * night glow match the chairlifts. The vertex color's alpha is the lifts' glow
 * mask: 1 cyan (what can be ridden), 2 a bright magenta lamp, 3 a magenta edge.
 *
 * Every template is in its own frame: origin on the snow (a snowcat), at the
 * skids (the helicopter) or on the cable (a cabin), +z the way it travels.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { whenReady } from "../../core/gpuUtil.js";
import { geo, aabb, seg, tube, apply } from "../../world/lifts.js";
import { Hardware } from "../../render/hardware/hardware.js";
import { RotorBlur } from "./rotor.js";

// ------------------------------------------------------------- palette (linear)
const STEEL = [0.16, 0.17, 0.2];
const STEEL_LT = [0.36, 0.38, 0.42];
const RUBBER = [0.035, 0.035, 0.045];
const GLASS = [0.02, 0.03, 0.05];
const VIOLET = [0.26, 0.09, 0.62];
const MAGENTA = [0.95, 0.08, 0.62];
const CYAN = [0.02, 0.8, 0.96];
const INK = [0.05, 0.035, 0.1];
const FROST = [0.8, 0.83, 0.9];
const LAMP = [0.9, 0.85, 0.75];
const CONCRETE = [0.42, 0.42, 0.4];

// ------------------------------------------------------------------- shapes

/** A flat four-sided face, corners in order; normals from the first three. */
function quad(g, a, b, c, d, col, mask = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const base = g.pos.length / 3;
    for (const p of [a, b, c, d]) {
        g.pos.push(p[0], p[1], p[2]);
        g.nrm.push(nx, ny, nz);
        g.col.push(col[0], col[1], col[2], mask);
    }
    g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/**
 * A solid from a side profile: [z, y] points going round it, drawn out to
 * +-half-width, or to a half-width per point. `side` colors the two flanks.
 */
function profile(g, pts, hw, col, side = col) {
    const w = (i) => (Array.isArray(hw) ? hw[i] : hw);
    let area = 0, cz = 0, cy = 0;
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        area += a[0] * b[1] - b[0] * a[1];
        cz += a[0] / pts.length; cy += a[1] / pts.length;
    }
    const order = area > 0 ? 1 : -1;
    for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        const a = pts[i], b = pts[j];
        const A = [-w(i), a[1], a[0]], B = [w(i), a[1], a[0]], C = [w(j), b[1], b[0]], D = [-w(j), b[1], b[0]];
        if (order > 0) quad(g, A, D, C, B, col); else quad(g, A, B, C, D, col);
        for (const s of [-1, 1]) {
            const m = [s * Math.max(w(i), w(j)), cy, cz];
            const p = [s * w(i), a[1], a[0]], q = [s * w(j), b[1], b[0]];
            if ((s > 0) === (order > 0)) quad(g, m, p, q, m, side); else quad(g, m, q, p, m, side);
        }
    }
}

/** The line over a snowcat, [z, y] from its nose to its tail: ramp, cage, roof, cage, ramp. */
export const CAT_LINE = [
    [6.1, 0.05], [5.0, 0.38], [3.9, 0.95], [2.8, 1.62], [1.7, 2.2], [0.7, 2.5],
    [-0.9, 2.5], [-2.0, 2.2], [-3.1, 1.62], [-4.2, 0.95], [-5.3, 0.38], [-6.4, 0.05],
];
/** Half the ramps' width, and the line height below which it is a ramp rather than the cage. */
export const CAT_RAMP = 1.55;
export const CAT_RAMP_TOP = 1.0;
/** A snowcat's solid parts, in its frame. */
export const CAT_BOXES = [
    { x0: -1.95, x1: 1.95, z0: -2.9, z1: 2.9, y0: -1, y1: 1.0 },
    { x0: -1.15, x1: 1.15, z0: -0.9, z1: 1.9, y0: -1, y1: 2.15 },
    { x0: -1.5, x1: 1.5, z0: 2.9, z1: 4.6, y0: -1, y1: 0.55 },
    { x0: -1.5, x1: 1.5, z0: -4.9, z1: -2.9, y0: -1, y1: 0.55 },
];

/** Cabin frame: origin on top of the cable, which the roof deck runs just under. */
export const CABIN = { hw: 1.3, hl: 2.7, deck: -0.12, floor: -2.75 };
export const CABIN_BOXES = [{ x0: -1.25, x1: 1.25, z0: -2.4, z1: 2.4, y0: CABIN.floor - 0.15, y1: CABIN.deck - 0.45 }];

function cabinGeo(col, riders) {
    const g = geo();
    const { hw, hl, deck, floor } = CABIN;
    // The roof: a deck with a slot for the cable, snow on it, edges lit cyan.
    for (const s of [-1, 1]) {
        aabb(g, s * (hw + 0.09) / 2, deck - 0.05, 0, (hw - 0.09) / 2, 0.05, hl, FROST);
        seg(g, s * hw, deck - 0.03, -hl, s * hw, deck - 0.03, hl, 0.045, 0.05, CYAN, 1);
        // The truck: rollers either side of the cable, under the board.
        for (const z of [-1.6, -0.6, 0.6, 1.6]) tube(g, s * 0.075, deck - 0.02, z, s * 0.075, deck - 0.2, z, 0.06, 0.06, 7, RUBBER, 0, true);
    }
    for (const z of [-hl, hl]) {
        seg(g, -hw, deck - 0.03, z, -0.1, deck - 0.03, z, 0.045, 0.05, CYAN, 1);
        seg(g, 0.1, deck - 0.03, z, hw, deck - 0.03, z, 0.045, 0.05, CYAN, 1);
    }
    aabb(g, 0, deck - 0.22, 0, 1.0, 0.07, hl - 0.35, INK);
    // The body: sill, waist, glass all round, belly tapered in.
    const H = deck - 0.29;
    const shell = (y0, y1, x0, z0, x1, z1, c, mask = 0) => {
        const p = (x, y, z) => [x, y, z];
        quad(g, p(-x0, y0, z0), p(x0, y0, z0), p(x1, y1, z1), p(-x1, y1, z1), c, mask);
        quad(g, p(x0, y0, -z0), p(-x0, y0, -z0), p(-x1, y1, -z1), p(x1, y1, -z1), c, mask);
        quad(g, p(x0, y0, z0), p(x0, y0, -z0), p(x1, y1, -z1), p(x1, y1, z1), c, mask);
        quad(g, p(-x0, y0, -z0), p(-x0, y0, z0), p(-x1, y1, z1), p(-x1, y1, -z1), c, mask);
    };
    shell(H - 0.18, H, 1.22, 2.35, 1.16, 2.2, col);
    shell(H - 1.2, H - 0.18, 1.24, 2.4, 1.22, 2.35, GLASS);
    shell(floor + 0.3, H - 1.2, 1.2, 2.3, 1.24, 2.4, col);
    shell(floor, floor + 0.3, 0.95, 1.9, 1.2, 2.3, INK);
    quad(g, [-0.95, floor, -1.9], [0.95, floor, -1.9], [0.95, floor, 1.9], [-0.95, floor, 1.9], INK);
    // Window posts and the doors.
    for (const s of [-1, 1]) {
        for (const z of [-2.38, -0.75, 0, 0.75, 2.38]) seg(g, s * 1.25, H - 1.2, z, s * 1.22, H - 0.18, z * 0.985, 0.045, 0.045, col);
        for (const x of [-0.5, 0.5]) seg(g, x, H - 1.2, s * 2.41, x, H - 0.18, s * 2.36, 0.035, 0.035, col);
        aabb(g, s * 1.23, H - 1.7, 0, 0.02, 0.02, 0.7, FROST);
        // Ski racks.
        for (const z of [-1.4, 1.4]) aabb(g, s * 1.3, H - 1.5, z, 0.06, 0.05, 0.45, STEEL);
        // Passengers at the windows.
        for (const [z, jacket] of riders) {
            aabb(g, s * 0.78, H - 1.05, z * s, 0.2, 0.36, 0.17, jacket);
            aabb(g, s * 0.8, H - 0.58, z * s, 0.11, 0.12, 0.11, FROST);
        }
    }
    // A lit magenta line round the waist.
    for (const s of [-1, 1]) {
        aabb(g, s * 1.25, H - 1.27, 0, 0.02, 0.03, 2.38, MAGENTA, 3);
        aabb(g, 0, H - 1.27, s * 2.4, 1.2, 0.03, 0.02, MAGENTA, 3);
    }
    return g;
}

/** Half the skids' spacing, their half-length, and the main rotor: height over the skids, radius. */
export const SKID = { x: 1.42, z: 2.35 };
export const ROTOR = { y: 3.35, z: 0.1, r: 4.7, rate: 31 };
export const HELI_BOXES = [
    { x0: -0.72, x1: 0.72, z0: -2.0, z1: 2.5, y0: 0.72, y1: 2.6 },
    { x0: -0.2, x1: 0.2, z0: -6.6, z1: -2.0, y0: 1.4, y1: 2.3 },
];

// ------------------------------------------------------------- gondola line

/** A gondola tower: one pole, a beam each side of it, and thin saddles under the cables that the roofs pass below. */
export function gondolaTowerGeo(g, x, z, gy, yr, half) {
    aabb(g, x, gy, z, 1.2, 0.5, 1.2, CONCRETE);
    tube(g, x, gy - 0.6, z, x, yr + 0.5, z, 0.62, 0.36, 10, STEEL);
    for (let y = gy + 2.2; y < yr - 1.5; y += 2.6) tube(g, x, y, z, x, y + 0.16, z, 0.64 - 0.26 * ((y - gy) / (yr - gy)), 0.64 - 0.26 * ((y - gy) / (yr - gy)), 10, VIOLET);
    const inner = half - CABIN.hw - 0.35;
    for (const s of [-1, 1]) {
        // Deep near the pole, then a tongue a hand thick out over the cabins' roofs.
        profileX(g, [[0, yr - 1.35], [inner, yr - 0.5], [inner, yr - 0.03], [0, yr + 0.35]], x, s, z, 0.32, STEEL);
        aabb(g, x + s * (inner + half + 0.2) / 2, yr - 0.045, z, (half + 0.2 - inner) / 2, 0.018, 0.55, STEEL_LT);
        aabb(g, x + s * (half + 0.2), yr - 0.045, z, 0.02, 0.022, 0.55, MAGENTA, 3);
    }
    aabb(g, x, yr + 0.64, z, 0.13, 0.14, 0.13, MAGENTA, 2);
}

/** A slab from a front profile, [x, y] points measured out from the pole, +-hz deep. */
function profileX(g, pts, x, s, z, hz, col) {
    const n = pts.length;
    for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        quad(g, [x + s * a[0], a[1], z - hz], [x + s * b[0], b[1], z - hz], [x + s * b[0], b[1], z + hz], [x + s * a[0], a[1], z + hz], col);
    }
    for (const e of [-1, 1]) {
        const p = pts.map((q) => [x + s * q[0], q[1], z + e * hz]);
        quad(g, p[0], p[1], p[2], p[3], col);
    }
}

/** Station: a hall on posts, open where the cables run through, a core with the drive wheel between them. */
export const STATION = { hx: 6.4, hz: 6.2, core: 1.5, coreZ: 3.6, cable: 5.6, roof: 9.1 };
export function stationGeo(g, x, z, gy, half) {
    const { hx, hz, core, coreZ, cable, roof } = STATION;
    aabb(g, x, gy + 1.6, z, core, 2.4, coreZ, VIOLET);
    aabb(g, x, gy + 2.7, z, core + 0.02, 0.55, coreZ - 0.5, GLASS);
    aabb(g, x, gy + 2.7, z, core - 0.4, 0.45, coreZ + 0.02, GLASS);
    aabb(g, x, gy + 4.06, z, core + 0.12, 0.07, coreZ + 0.12, MAGENTA, 3);
    const wy = gy + cable;
    tube(g, x, gy + 3.9, z, x, wy + 0.1, z, 0.5, 0.42, 12, STEEL);
    const N = 28;
    for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
        seg(g, x + Math.cos(a0) * half, wy - 0.05, z + Math.sin(a0) * half, x + Math.cos(a1) * half, wy - 0.05, z + Math.sin(a1) * half, 0.06, 0.07, STEEL_LT);
    }
    for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        seg(g, x, wy - 0.05, z, x + Math.cos(a) * half, wy - 0.05, z + Math.sin(a) * half, 0.07, 0.05, STEEL);
    }
    // The hall's roof: high enough over the cable for a rider to slide out under it.
    profile3(g, x, z, gy + roof, hx, hz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        seg(g, x + sx * (hx - 0.3), gy - 0.4, z + sz * (hz - 0.5), x + sx * (hx - 0.3), gy + roof, z + sz * (hz - 0.5), 0.16, 0.16, STEEL);
        seg(g, x + sx * (hx - 0.3), gy + roof - 1.6, z + sz * (hz - 0.5), x + sx * (hx - 1.9), gy + roof, z + sz * (hz - 0.5), 0.08, 0.08, STEEL);
    }
}

function profile3(g, x, z, y, hx, hz) {
    aabb(g, x, y + 0.2, z, hx, 0.2, hz, INK);
    aabb(g, x, y + 0.47, z, hx - 0.1, 0.09, hz - 0.1, FROST);
    for (const s of [-1, 1]) {
        aabb(g, x, y + 0.18, z + s * (hz + 0.02), hx, 0.05, 0.03, CYAN, 1);
        aabb(g, x + s * (hx + 0.02), y + 0.18, z, 0.03, 0.05, hz, MAGENTA, 3);
    }
}

// --------------------------------------------------------------------- kit

const JACKETS = [MAGENTA, CYAN, [0.45, 0.92, 0.08], [1.0, 0.36, 0.04], [0.9, 0.9, 0.92]];

/** The materials and instanced templates. */
export class Kit {
    /** @param {*} game */
    constructor(game) {
        const { scene, lifts, shadows, depthPass, night } = game;
        this.scene = scene;
        this.material = lifts._makeMaterial("machines", true);
        this.lineMaterial = lifts._makeMaterial("gondolaLines", false);
        lifts.extraMaterials.push(this.material, this.lineMaterial);
        night.glowMats.push(this.material, this.lineMaterial);
        /** Modeled machines (art/machines), each on its own maps. */
        this.cat = new Hardware("cat", game);
        this.heli = new Hardware("heli", game);
        this.models = [this.cat, this.heli];
        this.materials = [this.material, this.lineMaterial, ...this.models.flatMap((m) => m.materials)];
        const cat = this.cat;
        this.catBody = cat.set([["body0", 17], ["body1", 60], ["body2", 700]], 8);
        this.catGlass = cat.set([["glass", 60]], 8, { glass: true });
        this.catWheels = cat.set([["wheel0", 17], ["wheel1", 60]], 96);
        this.catIdlers = cat.set([["idler", 60]], 16);
        this.catSprockets = cat.set([["sprocket", 60]], 16);
        this.catCleats = cat.set([["cleat", 60]], 512, { shadow: false });
        this.catCleatsSnowy = cat.set([["cleatSnow", 32], ["cleat", 60]], 256, { shadow: false });
        const heli = this.heli;
        this.heliBody = heli.set([["body0", 45], ["body1", 1500]], 1);
        this.heliGlass = heli.set([["glass", 45]], 1, { glass: true });
        this.heliHub = heli.set([["hub", 300]], 1);
        this.heliBlades = heli.set([["blades", 300]], 1, { ghost: true });
        const f = 1 / 60;
        this.rotor = new RotorBlur(game, { name: "rotor", r: ROTOR.r, root: 1.2, chord: 0.26, blades: 4, cone: 0.045, smear: ROTOR.rate * f });
        this.tail = new RotorBlur(game, { name: "tailRotor", r: 0.76, root: 0.08, chord: 0.15, blades: 4, cone: 0, smear: ROTOR.rate * 3 * f });

        const depth = [];
        this._depthMat = (c) => depth[c] || (depth[c] = noCull(new ShaderMaterial(
            "machinesDepth" + c, scene, { vertex: "liftDepth", fragment: "terrainDepth" },
            {
                attributes: ["position"], uniforms: ["world", "lightViewProjection"],
                shaderLanguage: ShaderLanguage.WGSL, defines: ["BOARD_CASCADE " + c],
            }
        )));
        const lineDepth = (c) => noCull(new ShaderMaterial(
            "gondolaLinesDepth" + c, scene, { vertex: "liftDepth", fragment: "terrainDepth" },
            {
                attributes: ["position"], uniforms: ["world", "lightViewProjection"],
                shaderLanguage: ShaderLanguage.WGSL, defines: ["BOARD_CASCADE " + c],
            }
        ));
        const pre = (name, fragment) => noCull(new ShaderMaterial(
            name, scene, { vertex: "liftPrepass", fragment },
            { attributes: ["position"], uniforms: ["world", "viewProjection"], shaderLanguage: ShaderLanguage.WGSL }
        ));
        this._pre = pre("machinesPrepass", "prepassMoving");
        this._shadows = shadows;
        this._depth = depthPass;
        /** @type {Record<string, InstSet>} */
        this.sets = {};
        const add = (name, g, cap) => { this.sets[name] = new InstSet(this, name, g, cap); };
        add("cabinA", cabinGeo(MAGENTA, [[-1.5, JACKETS[1]], [0.4, JACKETS[2]], [1.7, JACKETS[3]]]), 96);
        add("cabinB", cabinGeo(VIOLET, [[-0.4, JACKETS[0]], [1.4, JACKETS[4]]]), 96);

        // Gondola towers, stations and cables: one still mesh, rebuilt when the set in range changes.
        this.line = still(new Mesh("gondolaLines", scene));
        this.line.material = this.lineMaterial;
        apply(this.line, geo());
        shadows.registerCaster(this.line, lineDepth);
        depthPass.registerCaster(this.line, pre("gondolaLinesPrepass", "prepass"));
    }

    begin(camera) {
        for (const k in this.sets) this.sets[k].n = 0;
        for (const m of this.models) m.begin(camera);
        this.rotor.mesh.isVisible = this.tail.mesh.isVisible = false;
    }

    end() {
        for (const k in this.sets) this.sets[k].flush();
        for (const m of this.models) m.end();
    }

    async warmUp() {
        const m = this.sets.cabinA.mesh;
        m.isVisible = true;
        await whenReady(this.material, "machines", [m, true]);
        m.isVisible = false;
        await whenReady(this.lineMaterial, "gondola lines", [this.line, false]);
        for (const h of [...this.models, this.rotor, this.tail]) await h.warmUp();
    }
}

class InstSet {
    constructor(kit, name, g, cap) {
        const m = still(new Mesh("machine_" + name, kit.scene));
        m.material = kit.material;
        apply(m, g);
        this.buf = new Float32Array(16 * cap);
        this.buf[15] = 1; this.buf[13] = -1e4;
        this.cap = cap;
        this.n = 0;
        m.thinInstanceSetBuffer("matrix", this.buf, 16, false);
        m.thinInstanceCount = 1;
        m.isVisible = false;
        this.mesh = m;
        kit._shadows.registerCaster(m, kit._depthMat, 2);
        kit._depth.registerCaster(m, kit._pre);
    }

    /** Room for one more: the index of its matrix in `buf`, or -1. */
    next() {
        return this.n < this.cap ? 16 * this.n++ : -1;
    }

    add(m) {
        const o = this.next();
        if (o >= 0) this.buf.set(m, o);
    }

    flush() {
        this.mesh.isVisible = this.n > 0;
        if (!this.n) return;
        this.mesh.thinInstanceCount = this.n;
        this.mesh.thinInstanceBufferUpdated("matrix");
    }
}

function still(m) {
    m.renderingGroupId = 1;
    m.alwaysSelectAsActiveMesh = true;
    m.doNotSyncBoundingInfo = true;
    m.isPickable = false;
    return m;
}

function noCull(m) {
    m.backFaceCulling = false;
    return m;
}
