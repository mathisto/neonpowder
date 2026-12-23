/**
 * The material of everything ridden or held (shaders/gear.fragment.wgsl), and
 * the one place that feeds it the light. Three builds of one shader:
 *   GEAR_DECK, GEAR_STRAPS   the player's board and bindings (board.js)
 *   GEAR_CROWD               everyone else's boards, skis and poles (npc/gear.js)
 *   GEAR_MAP                 with the baked map: the player's board and the weapons
 */

import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Color3, Vector4 } from "@babylonjs/core/Maths/math";
import { S } from "../core/settings.js";
import { weather } from "../core/weather.js";
import { bindMatrixArray } from "../core/gpuUtil.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";

/** @param {string[]} defines which build, as above */
export function gearMaterial(name, scene, sky, shadows, defines) {
    const has = (d) => defines.includes(d);
    const m = new ShaderMaterial(name, scene, { vertex: "gear", fragment: "gear" }, {
        attributes: [
            "position", "normal", "uv", "slot",
            ...(has("GEAR_STRAPS") ? ["extra", "openPos", "openNrm"] : []), ...(has("GEAR_CROWD") ? ["gearA", "gearB"] : []),
        ],
        uniforms: [
            "world", "viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR",
            "cascadeMatrices", "cascadeSplits", "cascadeParams", "shadowTexel", "shadowSoftness", "shadowBias",
            "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength", "ambientIntensity",
            "edgeColor", "edgeGlow", "glow", "strapsOpen", ...SPELL_LIGHT_UNIFORMS,
        ],
        samplers: [
            "skyLUT", "cascade0", "cascade1", "cascade2",
            ...(has("GEAR_DECK") ? ["graphicTex"] : []), ...(has("GEAR_CROWD") ? ["designTex", "decksTex"] : []), ...(has("GEAR_MAP") ? ["gearTex"] : []),
        ],
        defines, shaderLanguage: ShaderLanguage.WGSL,
    });
    m.setTexture("skyLUT", sky.lut);
    for (let i = 0; i < CASCADE_COUNT; i++) m.setTexture("cascade" + i, shadows.maps[i]);
    m.setColor3("edgeColor", new Color3(0, 0, 0));
    m.setFloat("edgeGlow", 0);
    m.setFloat("glow", 0);
    return m;
}

/**
 * Draw a texture's smaller levels in a command buffer of their own. The frame's
 * buffer, where Babylon puts them, is refused behind the loading screen, and
 * the levels would stay black (see core/model.js).
 */
export function fillMips(t) {
    const hw = t.getInternalTexture()._hardwareTexture;
    t.getScene().getEngine()._textureHelper?.generateMipmaps(hw, hw.underlyingResource.mipLevelCount);
}

const _splits = new Vector4();

/** This frame's light, shadow and haze, after the shadow refit. */
export function lightGear(m, cameraPos, sky, shadows) {
    m.setVector3("cameraPos", cameraPos);
    m.setVector3("sunDir", sky.sunDir);
    m.setColor3("sunRadiance", sky.sunRadiance);
    m.setArray4("shR", sky.sh);
    bindMatrixArray(m, "cascadeMatrices", shadows.matrixData);
    _splits.set(shadows.splits[0], shadows.splits[1], shadows.splits[2], shadows.splits[3]);
    m.setVector4("cascadeSplits", _splits);
    m.setArray4("cascadeParams", shadows.paramData);
    m.setFloat("shadowTexel", shadows.texelSize);
    m.setFloat("shadowSoftness", 1.4);
    m.setFloat("shadowBias", 0.008);
    m.setFloat("fogDensity", S.fogDensity * weather.fogScale);
    m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
    m.setFloat("fogStart", S.fogStart * weather.fogStartScale);
    m.setFloat("aerialStrength", S.aerialStrength);
    m.setFloat("ambientIntensity", S.ambientIntensity);
}
