/**
 * The machines' measures, and the kit that draws them.
 *
 * The machines are models made in art/machines, drawn as thin instances with
 * levels of detail (render/hardware). Only the gondolas' cables are built here,
 * on a copy of the lifts' material. What the board can ride is measured below,
 * and the models are made to fit it.
 *
 * Every template is in its own frame: origin on the snow (a snowcat), at the
 * skids (the helicopter) or on the cable (a cabin), +z the way it travels.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { whenReady } from "../../core/gpuUtil.js";
import { geo, apply } from "../../world/lifts.js";
import { Hardware } from "../../render/hardware/hardware.js";
import { RotorBlur } from "./rotor.js";

// ------------------------------------------------------------------- shapes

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

/** Half the skids' spacing, their half-length, and the main rotor: height over the skids, radius. */
export const SKID = { x: 1.42, z: 2.35 };
export const ROTOR = { y: 3.35, z: 0.1, r: 4.7, rate: 31 };
/**
 * What the game paints on them (render/hardware, `marked`): each snowcat's and
 * each cabin's own number, on its sides and on its ends, and the sponsors.
 */
const CAT_MARKS = {
    numbers: [[-2.10, 1.255, 0.235, 0.4], [0, 0, 0, 0]],
    decals: [
        // Up the ramps, for whoever is about to ride over it, and under the doors.
        { on: "deck", at: [0, 3.95], out: 3.0, run: 1.17, mark: "lockup", tall: 0.62, ground: [1.05, 0.39, 0.06] },
        { on: "x", at: [0.40, 1.11], out: 0.8, mark: "wordmark", tall: 0.145, ground: [0.50, 0.082, 0.02] },
    ],
};
/** A cabin's sponsor has its waist, or on some lines all of it. */
export const WAIST = 0, WRAP = 1;
const CABIN_MARKS = {
    numbers: [[0, -0.60, 0.17, 0.9], [0, -2.17, 0.30, 2.0]],
    repaint: { magenta: "cloth" },
    decals: [
        { style: WAIST, on: "z", at: [0, -1.80], out: 1.9, mark: "wordmark", tall: 0.24, ground: [0.95, 0.42, 0.08, -0.27] },
        { style: WAIST, on: "x", at: [1.42, -2.08], out: 0.8, mark: "lockup", tall: 0.36, ground: [0.56, 0.19] },
        { style: WAIST, on: "x", at: [-1.42, -2.08], out: 0.8, mark: "lockup", tall: 0.36, ground: [0.56, 0.19] },
        { style: WRAP, on: "z", at: [0, -1.80], out: 1.9, mark: "wordmark", tall: 0.24, ground: [0.86, 0.40, 0.10, -0.24] },
        { style: WRAP, on: "x", at: [0, -0.60], out: 0.8, mark: null, ground: [0.26, 0.115, 0.05] },
        { style: WRAP, on: "round", at: [0, -1.52], out: 0, run: 3.375, mark: "pattern", tall: 1.125, ground: [9, 1.125] },
    ],
};
const PYLON_MARKS = [{ on: "post", at: [0, 1.95], out: 0.66, run: 0.80, mark: "lockup", tall: 0.50, ground: [3, 1.1, 0.01] }];
/** The helicopter is Longabout's, in its navy and its coral. */
const HELI_MARKS = {
    repaint: { magenta: [1.0, 0.159, 0.084], violet: [0.010, 0.036, 0.120] },
    decals: [
        { on: "x", at: [-1.58, 2.11], out: 0.1, mark: "wordmark", tall: 0.22 },
    ],
};
export const HELI_BOXES = [
    { x0: -0.72, x1: 0.72, z0: -2.0, z1: 2.5, y0: 0.72, y1: 2.6 },
    { x0: -0.2, x1: 0.2, z0: -6.6, z1: -2.0, y0: 1.4, y1: 2.3 },
];

/** Gondola station: a hall on posts, open where the cables run through, a core with the drive wheel between them. */
export const STATION = { hx: 6.4, hz: 6.2, core: 1.5, coreZ: 3.6, cable: 5.6, roof: 9.1 };

// --------------------------------------------------------------------- kit

/** A gondola tower is its parts within NEAR and one piece past MID, m. */
const NEAR = 34;
const MID = 105;

/** The materials and instanced templates. */
export class Kit {
    /** @param {*} game */
    constructor(game) {
        const { scene, lifts, shadows, depthPass, night } = game;
        this.scene = scene;
        this.lineMaterial = lifts._makeMaterial("gondolaLines", false);
        lifts.extraMaterials.push(this.lineMaterial);
        night.glowMats.push(this.lineMaterial);
        /** Modeled machines (art/machines), each on its own maps. */
        this.cat = new Hardware("cat", game);
        this.heli = new Hardware("heli", game);
        this.cabin = new Hardware("cabin", game);
        /** The gondola line's towers and stations. */
        this.towers = new Hardware("line", game);
        this.models = [this.cat, this.heli, this.cabin, this.towers];
        const cat = this.cat, people = lifts.people;
        cat.marked(CAT_MARKS);
        this.catBody = cat.set([["body0", 17], ["body1", 60], ["body2", 700]], 8, { marked: true });
        this.catDriver = people.on(cat, "driver", [8, 60], 8);
        this.catGlass = cat.set([["glass", 60]], 8, { glass: true });
        this.catWheels = cat.set([["wheel0", 17], ["wheel1", 60]], 96);
        this.catIdlers = cat.set([["idler", 60]], 16);
        this.catSprockets = cat.set([["sprocket", 60]], 16);
        this.catCleats = cat.set([["cleat", 60]], 512, { shadow: false });
        this.catCleatsSnowy = cat.set([["cleatSnow", 32], ["cleat", 60]], 256, { shadow: false });
        const heli = this.heli;
        heli.marked(HELI_MARKS);
        this.heliBody = heli.set([["body0", 45], ["body1", 1500]], 1, { marked: true });
        this.heliGlass = heli.set([["glass", 45]], 1, { glass: true });
        this.heliPilot = people.on(heli, "pilot", [10, 45, 140], 1);
        this.heliHub = heli.set([["hub", 300]], 1);
        this.heliBlades = heli.set([["blades", 300]], 1, { ghost: true });
        const cabin = this.cabin;
        cabin.marked(CABIN_MARKS);
        this.towers.marked({ decals: PYLON_MARKS });
        this.materials = [this.lineMaterial, ...this.models.flatMap((m) => m.materials)];
        this.cabinBody = cabin.set([["body0", 16], ["body1", 60], ["body2", 700]], 96, { marked: true });
        this.cabinGlass = cabin.set([["glass", 60]], 24, { glass: true });
        /** Two loads of passengers. */
        this.cabinRacks = people.on(cabin, "racks", [14, 60], 24);
        this.cabinRiders = ["cabin0", "cabin1"].map((r) => people.on(cabin, r, [9, 30, 90], 24));
        const line = this.towers, still = { moving: false, cascades: 3 }, padded = { ...still, marked: true };
        this.towerBase = line.set([["base0", NEAR]], 16, padded);
        this.towerPole = line.set([["pole0", NEAR]], 16, still);
        this.towerHead = line.set([["head0", NEAR], ["head1", MID]], 32, still);
        this.towerMast = line.set([["mast1", MID]], 32, { ...padded, from: NEAR });
        this.tower = line.set([["tower2", 900]], 64, { ...padded, from: MID });
        this.station = line.set([["station0", 30], ["station1", MID], ["station2", 900]], 16, still);
        this.stationGlass = line.set([["sglass", MID]], 8, { glass: true });
        this.stationCrew = people.on(line, "station", [9, 50], 8, still);
        this.bullWheel = line.set([["bull0", 34], ["bull1", MID]], 8, { cascades: 3 });
        const f = 1 / 60;
        this.rotor = new RotorBlur(game, { name: "rotor", r: ROTOR.r, root: 1.2, chord: 0.26, blades: 4, cone: 0.045, smear: ROTOR.rate * f });
        this.tail = new RotorBlur(game, { name: "tailRotor", r: 0.76, root: 0.08, chord: 0.15, blades: 4, cone: 0, smear: ROTOR.rate * 3 * f });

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
        // The gondolas' cables: one still mesh, rebuilt when the set in range changes.
        this.line = anchor(new Mesh("gondolaLines", scene));
        this.line.material = this.lineMaterial;
        apply(this.line, geo());
        shadows.registerCaster(this.line, lineDepth);
        depthPass.registerCaster(this.line, pre("gondolaLinesPrepass", "prepass"));
    }

    begin(camera) {
        for (const m of this.models) m.begin(camera);
        this.rotor.mesh.isVisible = this.tail.mesh.isVisible = false;
    }

    end() {
        for (const m of this.models) m.end();
    }

    async warmUp() {
        await whenReady(this.lineMaterial, "gondola lines", [this.line, false]);
        for (const h of [...this.models, this.rotor, this.tail]) await h.warmUp();
    }
}

function anchor(m) {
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
