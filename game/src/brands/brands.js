/**
 * The companies that pay for the mountain: who they are, where their art is on
 * the shared sheets, and which of them has its name on what. This is the file to
 * import; art/brands/WIRING.md shows how to use it, and the WGSL side is
 * brandMark.wgsl, included by the name brandMark.
 *
 * What needs no browser is in assign.js, layout.js and data.js.
 */

import { Texture } from "@babylonjs/core/Materials/Textures/texture";

export * from "./assign.js";

/** Address of a sheet, "marks", "ads" or "decks", for CSS and canvas; pixels of a piece come from `piecePx`. */
export const sheetUrl = (name) => `${import.meta.env.BASE_URL}brands/${name}.webp`;

let sheets = null;
/**
 * The three sheets, mipmapped; one load however many ask. They are sRGB
 * textures: what a shader samples is linear already.
 * @returns {Promise<{ marks: Texture, ads: Texture, decks: Texture }>}
 */
export function loadBrands(scene) {
    sheets ||= Promise.all(["marks", "ads", "decks"].map((name) => new Promise((ok, fail) => {
        const t = new Texture(sheetUrl(name), scene, {
            samplingMode: Texture.TRILINEAR_SAMPLINGMODE, useSRGBBuffer: true,
            // The smaller mips again, once it is loaded: see loadMaps in core/model.js.
            onLoad: () => {
                const e = scene.getEngine();
                e.generateMipmaps(t.getInternalTexture());
                e.flushFramebuffer();
                ok(t);
            },
            onError: (m) => fail(new Error(`brands ${name}: ${m}`)),
        });
        t.name = "brands-" + name;
        t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
        t.anisotropicFilteringLevel = 8;
    }))).then(([marks, ads, decks]) => ({ marks, ads, decks }));
    return sheets;
}
