import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { rollHeight, ROLLS } from "./rollers.js";

// One static elevation grid and a half-meter strip for the sharp wind lips.
// The normal heightfield readback still drives all ground and contact queries.
export async function bindBasin(bake) {
    const response = await fetch("/basin.bin");
    if (!response.ok) throw new Error("Basin elevation data unavailable");
    const raw = new Int16Array(await response.arrayBuffer());
    if (raw.length !== 512 * 1024) throw new Error("Basin grid size mismatch");
    const valley = Float32Array.from(raw, n => n / 40);
    const rolls = new Float32Array(256 * 4608);
    for (const r of ROLLS) {
        for (let j = 2 * (r.z - 30); j < 2 * (r.z + 30); j++) {
            for (let i = 0; i < 256; i++) rolls[256 * j + i] = rollHeight(i / 2 - 63.75, j / 2 + 0.25);
        }
    }
    function bind(name, data, w, h) {
        const t = new RawTexture(data, w, h, Constants.TEXTUREFORMAT_R, bake.getScene(), false, false,
            Constants.TEXTURE_BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT);
        t.wrapU = t.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        bake.setTexture(name, t);
        return t;
    }
    const textures = [bind("valley", valley, 512, 1024), bind("rolls", rolls, 256, 4608)];
    // Course furniture is placed once, including parts beyond the first bake.
    return { textures, height(x, z) {
        const u = (x + 1024) / 4, v = (z + 640) / 4, i = Math.floor(u), j = Math.floor(v);
        const row = k => valley[k * 512 + i] * (1 - (u - i)) + valley[k * 512 + i + 1] * (u - i);
        return row(j) * (1 - (v - j)) + row(j + 1) * (v - j) + rollHeight(x, z);
    } };
}
