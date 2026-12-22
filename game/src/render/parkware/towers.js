/**
 * Light towers: a tapered steel mast in a laced pad, step bolts up one side and
 * a cable up the other, and at the top either a bar with two heads shining down
 * (a pylon) or a single head in a fork, turned to a feature (a spot). Where
 * they stand, how high, and where the light comes from are world/night.js's.
 */

import { HOUSE } from "../../brands/assign.js";
import { brandPad } from "./flags.js";
import { neonTube } from "./race.js";
import { aim, bar, Kit, PAINT, round, seat } from "./parkware.js";
import { towerBrand } from "./sponsors.js";

/**
 * @param {Kit} kit
 * @param {{ x: number, z: number, g: number, ly: number, spot?: boolean, dir?: number[], len?: number }} p
 *   `g` the ground, `ly` the lamps' height
 * @param {(x: number, z: number) => number} y the ground
 * @param {number} far 0 for every bolt; 1, simpler pieces; 2, a mast, a pad and a lamp
 */
export function towerKit(kit, p, y, far = 0) {
    const { x, z, g } = p, top = p.ly, F = far ? "Far" : "";
    const d = p.spot ? p.dir : [0, -1, 0];
    // A spot's fork faces its feature; a pylon's bar runs across the hill.
    const yaw = p.spot ? Math.atan2(d[0], d[2]) : 0;
    const joint = top - (p.spot ? 0.42 : 0.10), r0 = p.spot ? 0.100 : 0.125, r1 = p.spot ? 0.062 : 0.098;
    kit.look({ tint: [0.66, 0.68, 0.74], rough: 0.5, metal: 0.3, lit: 0.10 });
    const path = [], scale = [], n = far ? 1 : 3;
    for (let i = 0; i <= n; i++) {
        path.push([x, g - 0.5 + ((joint - g + 0.5) * i) / n, z]);
        scale.push(1 + ((r1 - r0) / r0) * (i / n));
    }
    kit.sweep("galv", path, round(r0, far ? 7 - far : 12), { up: [0, 0, 1], caps: false, scale });
    const brand = towerBrand(x, z);
    if (brand < HOUSE) brandPad(kit, x, g, z, brand, 0.19, -0.15, 1.92);
    else if (far < 2) kit.put("sleeve" + F, x, g, z, seat(y, x, z, yaw + 0.3));
    else {
        kit.look({ tint: PAINT.pink, rough: 0.7, lit: 0.1 });
        kit.sweep("painted", [[x, g - 0.2, z], [x, g + 1.9, z]], bar(0.17, 0.17), { up: [0, 0, 1] });
    }
    if (!far) {
        // Step bolts from above the pad, left and right in turn; the cable behind.
        kit.look({ tint: PAINT.steel, rough: 0.5, metal: 0.6 });
        const at = (y) => r0 + (r1 - r0) * ((y - g) / (joint - g));
        for (let y = g + 2.5, i = 0; y < joint - 0.4; y += 0.42, i++) {
            const s = i & 1 ? 1 : -1, r = at(y), a = yaw + s * 1.25;
            kit.sweep("galv", [[x + Math.sin(a) * r * 0.8, y, z + Math.cos(a) * r * 0.8], [x + Math.sin(a) * (r + 0.15), y + 0.01, z + Math.cos(a) * (r + 0.15)]], round(0.011, 5));
        }
        kit.look({ tint: [0.16, 0.16, 0.19], rough: 0.8 });
        const b = yaw + Math.PI, cable = [];
        for (const y of [g + 1.7, g + 2.2, joint - 0.1]) cable.push([x + Math.sin(b) * (at(y) + 0.014), y, z + Math.cos(b) * (at(y) + 0.014)]);
        kit.sweep("painted", cable, round(0.013, 5), { up: [1, 0, 0] });
    }
    // A line of light down the side that is ridden at: a mast is to be missed.
    const n0 = [0, 0, -1], q = r0 + 0.022, a = g + 2.1, b = joint - (p.spot ? 0.7 : 1.1);
    neonTube(kit, [[x, a, z - q], [x, b, z - (r1 + (r0 - r1) * 0.1) - 0.022]], "cyan", { r: far ? 0.055 : 0.032, out: n0, far: !!far });
    if (far > 1) {
        if (p.spot) return kit.put("headFar", x, top, z, aim(d));
        kit.look({ tint: [0.66, 0.68, 0.74], rough: 0.5, metal: 0.3 });
        kit.sweep("galv", [[x - 1.1, top + 0.3, z], [x + 1.1, top + 0.3, z]], bar(0.07, 0.07));
    }
    if (p.spot) {
        kit.put("yoke" + F, x, top, z, yaw);
        kit.put("head" + F, x, top, z, aim(d));
        return kit;
    }
    if (far < 2) kit.put("crossarm" + F, x, top, z, 0);
    for (const s of [-1, 1]) {
        // Hung from the bar with its back to the plate: +z of the head is down, its top downhill.
        kit.put("head" + F, x + s * 0.85, top - 0.075, z, [1, 0, 0, 0, 0, 1, 0, -1, 0]);
    }
    return kit;
}
