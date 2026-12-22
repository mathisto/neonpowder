/**
 * Things built out of the lifts' neon steel: a copy of their material, with a
 * glow of its own that also shows by day, and meshes that cast shadows and sit
 * in the depth prepass. The rail jam's far crowd uses it; the gates and the stage
 * are the park's hardware (render/parkware) and take only `glowOf`.
 *
 * Vertex color alpha picks the glow (shaders/lift.fragment): 0 none, 1 cyan
 * strip, 2 magenta beacon, 3 magenta edge.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { S } from "../../core/settings.js";
import { whenReady } from "../../core/gpuUtil.js";
import { apply, geo } from "../../world/lifts.js";

export const STRIP = 1, BEACON = 2;
export const CYAN = [0.1, 0.9, 1.0], PINK = [1.0, 0.2, 0.6];

/** A light's strength: k is 1 for a strip that reads at a distance, day or night. */
export function glowOf(night, k) {
    // The night switch turns S.sunIntensity down; the strips keep the day's level.
    return (night._daySun || S.sunIntensity) * (0.035 + 0.02 * night.amount) * k;
}

export class Neon {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        this.materials = [];
        this._depth = [];
        this._pre = null;
    }

    /** @param {string} name */
    material(name) {
        const m = this.game.lifts._makeMaterial(name, false);
        this.game.lifts.extraMaterials.push(m);
        this.materials.push(m);
        return m;
    }

    /** A mesh in world coordinates, empty until `apply` fills it. */
    mesh(name, material, cascades = 2) {
        const { scene, shadows, depthPass } = this.game;
        const m = new Mesh(name, scene);
        m.renderingGroupId = 1;
        m.alwaysSelectAsActiveMesh = true;
        m.doNotSyncBoundingInfo = true;
        m.isPickable = false;
        m.material = material;
        apply(m, geo());
        shadows.registerCaster(m, (c) => (this._depth[c] ||= noCull(new ShaderMaterial(
            "neonDepth" + c, scene, { vertex: "liftDepth", fragment: "terrainDepth" },
            {
                attributes: ["position"], uniforms: ["world", "lightViewProjection"],
                shaderLanguage: ShaderLanguage.WGSL, defines: ["BOARD_CASCADE " + c],
            }
        ))), cascades);
        this._pre ||= noCull(new ShaderMaterial(
            "neonPre", scene, { vertex: "liftPrepass", fragment: "prepass" },
            { attributes: ["position"], uniforms: ["world", "viewProjection"], shaderLanguage: ShaderLanguage.WGSL }
        ));
        depthPass.registerCaster(m, this._pre);
        m.setEnabled(false);
        return m;
    }

    /** Light a material: k is 1 for a strip that reads at a distance, day or night. */
    glow(m, k) {
        m.setFloat("glow", glowOf(this.game.night, k));
    }

    async warmUp(name, mesh) {
        const on = mesh.isEnabled();
        mesh.setEnabled(true);
        await whenReady(mesh.material, name, [mesh, false]);
        mesh.setEnabled(on);
    }
}

function noCull(m) {
    m.backFaceCulling = false;
    return m;
}
