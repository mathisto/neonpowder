/**
 * The material the Drifthound and the rider's remains are drawn with, and what
 * a mesh needs to stand in the world on it: shadows, the depth prepass.
 */

import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Color3, Vector4 } from "@babylonjs/core/Maths/math";
import { SPELL_LIGHT_UNIFORMS } from "../../spells/spellLights.js";
import { bindMatrixArray } from "../../core/gpuUtil.js";
import vert from "./flesh.vertex.wgsl?raw";
import frag from "./flesh.fragment.wgsl?raw";

const _splits = new Vector4();

/**
 * A copy of the flesh material. The lifts feed it the sun, the sky and the haze
 * with their own (`extraMaterials`); `pushShadows` adds the cascades.
 * @param {string} name
 * @param {any} lifts
 * @param {any} shadows
 * @param {number} fuzz 1 for fur, 0 for cloth and meat
 */
export function fleshMaterial(name, lifts, shadows, fuzz) {
    ShaderStore.ShadersStoreWGSL.fleshVertexShader = vert;
    ShaderStore.ShadersStoreWGSL.fleshPixelShader = frag;
    const m = new ShaderMaterial(name, lifts.scene, { vertex: "flesh", fragment: "flesh" }, {
        attributes: ["position", "normal", "color"],
        uniforms: [
            "world", "viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR", "ambientIntensity",
            "cascadeMatrices", "cascadeSplits", "cascadeParams", "shadowTexel", "shadowSoftness", "shadowBias",
            "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
            "glow", "glowColor", "eyeColor", "stain", "fuzz", ...SPELL_LIGHT_UNIFORMS,
        ],
        samplers: ["skyLUT", "cascade0", "cascade1", "cascade2"],
        shaderLanguage: ShaderLanguage.WGSL,
    });
    m.backFaceCulling = false;
    m.setTexture("skyLUT", lifts.sky.lut);
    shadows.maps.forEach((t, i) => m.setTexture("cascade" + i, t));
    m.setColor3("glowColor", new Color3(0.1, 0.8, 1.0));
    m.setColor3("eyeColor", new Color3(1.0, 0.05, 0.45));
    m.setFloat("glow", 0);
    m.setFloat("stain", 0);
    m.setFloat("fuzz", fuzz);
    m.setFloat("shadowSoftness", 1.4);
    m.setFloat("shadowBias", 0.02);
    lifts.extraMaterials.push(m);
    return m;
}

export function pushShadows(m, sh) {
    bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
    _splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
    m.setVector4("cascadeSplits", _splits);
    m.setArray4("cascadeParams", sh.paramData);
    m.setFloat("shadowTexel", sh.texelSize);
}

/** Depth materials for shadows and the prepass, shared by every mesh handed to the function it returns. */
export function caster(name, scene, shadows, depth) {
    const make = (n, vertex, fragment, uniforms, defines) => {
        const m = new ShaderMaterial(n, scene, { vertex, fragment }, {
            attributes: ["position"], uniforms: ["world", ...uniforms], shaderLanguage: ShaderLanguage.WGSL, defines,
        });
        m.backFaceCulling = false;
        return m;
    };
    const cascades = [0, 1].map((c) => make(`${name}Depth${c}`, "liftDepth", "terrainDepth", ["lightViewProjection"], ["BOARD_CASCADE " + c]));
    const pre = make(`${name}Prepass`, "liftPrepass", "prepassMoving", ["viewProjection"], []);
    return (mesh) => {
        shadows.registerCaster(mesh, (c) => cascades[c], 2);
        depth.registerCaster(mesh, pre);
    };
}
