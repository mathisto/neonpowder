import { headwaters } from "./headwaters.js";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { millDeposit } from "./drifts.js";
import { rollHeight, ROLLS } from "./rollers.js";

import { line, separation, width } from "../core/course.js";

const clamp = t => Math.min(1, Math.max(0, t));
const smooth = t => clamp(t)**2 * (3 - 2*clamp(t));

// Baked once, then sampled by both the GPU and the rider. The far side
// of a fork can climb above the creek before it drops back into the bowl.
// Keep each takeoff and runout on its own bench at full separation.
export function bed(x, z, center = line(z), bypass = separation(z), half = width(z)) {
    const dx = x-center, d = Math.min(Math.abs(dx), Math.abs(dx-bypass));
    const side = Math.max(0, d - half * .46);
    const shoulder = side * side / (side+21);
    const face = .34 + .14*Math.cos(z*.016) + .08*Math.sin(z*.023);
    const bank = face * shoulder + smooth(side/58) * (4*Math.sin(.062*x + .029*z) + 6*Math.sin(.026*x));
    const high = smooth((Math.abs(bypass)-23)/55) * smooth((Math.abs(dx)-10)/(Math.abs(bypass)+1)*1.45);
    // A high shelf above the creek and a dipping chute on the home stretch.
    const relief = high * (z < 1080 ? 4 : z < 1550 ? 7 : z < 2230 ? 3 : -4);
    // Steeper pitches between bowls. The range stays downhill on the main line.
    const pitch = -0.19*z + 1.55*Math.sin(z*.034) + 4*Math.cos(z*.011) + 5.5*Math.sin(.007*z);
    const land = headwaters(x,z,center,bypass,half);
    return pitch + bank * land.release + relief + land.height + millDeposit(x, z, d - half);
}

export async function bindMill(bake) {
    const valley = new Float32Array(512 * 2048);
    for (let j = 0; j < 2048; j++) {
        const z = j*2-380, center = line(z), bypass = separation(z), half = width(z);
        for (let i = 0; i < 512; i++) valley[j*512+i] = bed(i*2-512,z,center,bypass,half);
    }
    const rolls = new Float32Array(384 * 6200);
    for (const r of ROLLS) {
        for (let j = 2 * (r.z - 30); j < 2 * (r.z + r.tail + 3); j++) {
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
