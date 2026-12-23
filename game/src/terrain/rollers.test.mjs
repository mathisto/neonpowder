import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { ROLLS, rollHeight } from "./rollers.js";

registerHooks({
    resolve(s, context, next) {
        return next(s.startsWith("@babylonjs/") && !s.endsWith(".js") ? s + ".js" : s, context);
    },
    load(url, context, next) {
        return url.includes(".wgsl") ? { format: "module", shortCircuit: true, source: 'export default ""' } : next(url, context);
    },
});
const { CharacterController } = await import("../character/controller.js");
const { Heightfield } = await import("./heightfield.js");

// Run the real CPU height lookup with a sampled grid around each test lip.
function terrainFor(r, grade, texel) {
    const cpuSize = 136, cpuRes = cpuSize / texel;
    const hf = Object.assign(Object.create(Heightfield.prototype), {
        cpuSize, cpuRes, cpuTexel: texel, cpuOrigin: { x: r.x - 68, y: r.z - 30 },
        heightCPU: new Float32Array(cpuRes ** 2),
    });
    for (let j = 0; j < cpuRes; j++) {
        const z = hf.cpuOrigin.y + (j + 0.5) * texel;
        for (let i = 0; i < cpuRes; i++) {
            const x = hf.cpuOrigin.x + (i + 0.5) * texel;
            hf.heightCPU[j * cpuRes + i] = rollHeight(x, z) - grade * z;
        }
    }
    return hf;
}
function coast(r, terrain, speed, hz, offset) {
    const c = new CharacterController(terrain), rig = { chaseYaw: 0, addTrauma() {} };
    const x = r.x + offset, z = r.z - 24;
    c.basin = true;
    c.position.set(x, terrain.heightAt(x, z), z);
    c.velocity.z = c.speed = speed;
    c.facing = 0;
    c.grounded = true;
    let launches = 0, seconds = 0, peak = 0, lip = null;
    for (let i = 0; i < 12 * hz && c.position.z < r.z + 84; i++) {
        const snow = c.grounded;
        c.update(1 / hz, rig);
        if (!c.grounded) {
            if (snow) { launches++; lip = c.position.z - r.z; }
            seconds += 1 / hz;
            peak = Math.max(peak, c.position.y - c.groundY);
        }
    }
    const out = { z: r.z, hz, offset, launches, seconds, peak, lip, landed: c.grounded && c.bail === 0 && c.position.z >= r.z + 84 };
    if (process.env.VERBOSE) console.log(JSON.stringify(out));
    return out;
}
for (const [i, r] of ROLLS.entries()) {
    const grade = [0.4, 0.11, 0.28][i], speed = [26, 15, 20][i];
    for (const step of [0.5, 1]) test("natural crest " + r.z + " has one air and two clear shoulders at " + step + " m", () => {
        const terrain = terrainFor(r, grade, step);
        const airs = [30, 60, 144].map(hz => coast(r, terrain, speed, hz, 0));
        for (const a of airs) {
            assert.equal(a.launches, 1);
            assert.ok(a.landed && a.peak > 0.45 && Math.abs(a.lip) < 1.8);
            assert.ok(Math.abs(a.seconds - airs[2].seconds) < 0.10);
            for (const side of [-12, 12]) {
                const pass = coast(r, terrain, speed, a.hz, side);
                assert.ok(pass.landed && pass.launches === 0);
            }
        }
    });
}
