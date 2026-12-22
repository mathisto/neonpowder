/**
 * Sponsors on clothes: the shader's side of it (worn.wgsl), and the sheet it
 * reads. Which brand someone wears is a number, 0 to 11 or our own 12, and -1
 * for none; npc/sponsored.js picks them for the people of the hill.
 */

import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { loadBrands } from "../brands/brands.js";
import lib from "./worn.wgsl?raw";

/** Have `#include<wornMark>` known before a material asks for it. */
export function registerWorn() {
    ShaderStore.IncludesShadersStoreWGSL.wornMark = lib;
}

const empty = new WeakMap();
/**
 * Bind a sheet to a material: one clear texel, which every shader takes for
 * "no sponsors yet", until the file is here.
 * @param {import("@babylonjs/core/Materials/shaderMaterial").ShaderMaterial} material
 * @param {string} name the sampler @param {"marks"|"decks"} sheet
 */
export function bindSheet(material, name, sheet) {
    const scene = material.getScene();
    if (!empty.has(scene)) empty.set(scene, RawTexture.CreateRGBATexture(new Uint8Array(4), 1, 1, scene, false, false));
    material.setTexture(name, empty.get(scene));
    // A missing sheet costs people their logos and nothing else.
    loadBrands(scene).then((t) => material.setTexture(name, t[sheet]), (e) => console.warn(e.message));
}
