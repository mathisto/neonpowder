import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { rollHeight, ROLLS } from "./rollers.js";

import { line, separation } from "../core/course.js";

// The banks rise gently enough to recover sideways. Steeper shoulders
// and a spine in the forks channel missed turns back onto the trail.
export function bed(x, z, center = line(z), bypass = separation(z)) {
    const dx = x-center, d = Math.min(Math.abs(dx), Math.abs(dx-bypass));
    const side = Math.max(0, d-5);
    const shoulder = side * side / (side+25);
    const valley = 0.19 * shoulder + Math.min(1,side/65) * (2 * Math.sin(0.062*x + 0.029*z) + 4*Math.sin(0.026*x));
    return -0.19*z + 1.2*Math.sin(z*0.034) + 3*Math.cos(z*0.011) + valley;
}

export async function bindMill(bake) {
    const valley = new Float32Array(512 * 2048);
    for (let j = 0; j < 2048; j++) {
        const z = j*2-380, center = line(z), bypass = separation(z);
        for (let i = 0; i < 512; i++) valley[j*512+i] = bed(i*2-512,z,center,bypass);
    }
    const rolls = new Float32Array(384 * 6200);
    for (const r of ROLLS) {
        for (let j = 2 * (r.z - 30); j < 2 * (r.z + 30); j++) {
            for (let i = 0; i < 384; i++) rolls[384 * j + i] = rollHeight(i / 2 - 95.75, j / 2 + 0.25);
        }
    }
    function bind(name, data, w, h) {
        const t = new RawTexture(data, w, h, Constants.TEXTUREFORMAT_R, bake.getScene(), false, false,
            Constants.TEXTURE_BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT);
        t.wrapU = t.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        bake.setTexture(name, t);
        return t;
    }
    const textures = [bind("valley", valley, 512, 2048), bind("rolls", rolls, 384, 6200)];
    // Course furniture is placed once, including parts beyond the first bake.
    return { textures, height(x, z) {
        const u = (x + 512) / 2, v = (z + 380) / 2, i = Math.floor(u), j = Math.floor(v);
        const row = k => valley[k * 512 + i] * (1 - (u - i)) + valley[k * 512 + i + 1] * (u - i);
        return row(j) * (1 - (v - j)) + row(j + 1) * (v - j) + rollHeight(x, z);
    } };
}
