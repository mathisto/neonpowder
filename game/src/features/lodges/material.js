/**
 * What lodges and billboards are drawn with: one lit material for everything
 * solid, the two depth materials its shadows and the prepass use, and one for
 * the smoke.
 */

import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Constants } from "@babylonjs/core/Engines/constants";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Vector4 } from "@babylonjs/core/Maths/math.vector";

import { SPELL_LIGHT_UNIFORMS } from "../../spells/spellLights.js";
import { bindMatrixArray } from "../../core/gpuUtil.js";
import { ADS } from "../../brands/layout.js";
import { RENTALS, SHEET } from "./signs.js";
import vert from "./lodge.vertex.wgsl?raw";
import frag from "./lodge.fragment.wgsl?raw";
import depthVert from "./lodgeDepth.vertex.wgsl?raw";
import smokeVert from "./smoke.vertex.wgsl?raw";
import smokeFrag from "./smoke.fragment.wgsl?raw";

const f = (v) => v.toFixed(6);
/** Where the sponsors' pictures are, from the sheet's own layout. */
const SHEET_WGSL = `
const RENTAL_STEP: vec2f = vec2f(${f(RENTALS.dx / SHEET.w)}, ${f(RENTALS.dy / SHEET.h)});
/// Left, bottom, right and top of a sponsor's picture on the sheet, v up.
fn adRect(brand: i32, piece: i32) -> vec4f {
    let i = brand * 2 + piece;
    let poster = piece == 2;
    let cell = select(vec2f(${f(ADS.board[0])}, ${f(ADS.board[1])}), vec2f(${f(ADS.poster[0])}, ${f(ADS.poster[1])}), poster);
    let at = select(vec2f(f32(i % 4), f32(i / 4)) * cell, vec2f(f32(brand % 6) * cell.x, ${f(ADS.posters)} + f32(brand / 6) * cell.y), poster);
    let sheet = vec2f(${f(ADS.w)}, ${f(ADS.h)});
    let a = at + ${f(ADS.gutter)};
    let b = at + cell - ${f(ADS.gutter)};
    return vec4f(a.x / sheet.x, 1.0 - b.y / sheet.y, b.x / sheet.x, 1.0 - a.y / sheet.y);
}
`;

const LIGHT = ["cameraPos", "sunDir", "sunRadiance", "shR", "ambientIntensity"];
const HAZE = ["fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength"];
const _splits = new Vector4();

function shader(name, scene, vertex, fragment, options) {
    const m = new ShaderMaterial(name, scene, { vertex, fragment }, { shaderLanguage: ShaderLanguage.WGSL, ...options });
    m.backFaceCulling = false;
    return m;
}

/** @param {any} game */
export function lodgeMaterial({ scene, sky, shadows, lifts, night }) {
    ShaderStore.ShadersStoreWGSL.lodgeVertexShader = vert;
    ShaderStore.ShadersStoreWGSL.lodgePixelShader = frag.replace("// <sheet>", () => SHEET_WGSL);
    const m = shader("lodge", scene, "lodge", "lodge", {
        attributes: ["position", "normal", "uv", "kind", "ao", "pick", "tag"],
        uniforms: [
            "world", "viewProjection", ...LIGHT, ...HAZE, "glow",
            "cascadeMatrices", "cascadeSplits", "cascadeParams", "shadowTexel", "shadowSoftness", "shadowBias", ...SPELL_LIGHT_UNIFORMS,
        ],
        samplers: ["skyLUT", "cascade0", "cascade1", "cascade2", "adTex", "signTex"],
    });
    m.setTexture("skyLUT", sky.lut);
    shadows.maps.forEach((t, i) => m.setTexture("cascade" + i, t));
    // Bare paper until the sheets are here.
    const paper = RawTexture.CreateRGBATexture(new Uint8Array([120, 110, 95, 255]), 1, 1, scene, false);
    m.setTexture("adTex", paper);
    m.setTexture("signTex", paper);
    m.setFloat("glow", 0);
    m.setFloat("shadowSoftness", 1.2);
    m.setFloat("shadowBias", 0.02);
    lifts.extraMaterials.push(m); // sun, sky and haze
    night.glowMats.push(m);
    return m;
}

/** The shadow maps' place this frame. */
export function pushShadows(m, sh) {
    _splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
    bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
    m.setVector4("cascadeSplits", _splits);
    m.setArray4("cascadeParams", sh.paramData);
    m.setFloat("shadowTexel", sh.texelSize);
}

/** For one shadow cascade, or with `null` for the depth prepass. */
export function depthMaterial(scene, cascade) {
    ShaderStore.ShadersStoreWGSL.lodgeDepthVertexShader = depthVert;
    const options = { attributes: ["position", "pick", "tag"], uniforms: ["world", "viewProjection", "lightViewProjection"] };
    return cascade === null
        ? shader("lodgePrepass", scene, "lodgeDepth", "prepass", { ...options, defines: ["LODGE_PREPASS"] })
        : shader("lodgeDepth" + cascade, scene, "lodgeDepth", "terrainDepth", { ...options, defines: ["BOARD_CASCADE " + cascade] });
}

export function smokeMaterial({ scene, lifts, night }) {
    ShaderStore.ShadersStoreWGSL.lodgeSmokeVertexShader = smokeVert;
    ShaderStore.ShadersStoreWGSL.lodgeSmokePixelShader = smokeFrag;
    const m = shader("lodgeSmoke", scene, "lodgeSmoke", "lodgeSmoke", {
        attributes: ["position"], uniforms: ["world", "viewProjection", ...LIGHT, ...HAZE, "glow", "wind"], needAlphaBlending: true,
    });
    m.disableDepthWrite = true;
    m.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    m.needAlphaBlending = () => true;
    m.setFloat("glow", 0);
    lifts.extraMaterials.push(m);
    night.glowMats.push(m);
    return m;
}
