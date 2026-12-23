// Compare cues at the same board speed and lean. No sounds or assets needed.
// node tools/snowSignals.mjs
import assert from "node:assert/strict";
import { scrub, edgeGain } from "../src/audio/edgeMix.js";
import { cutTrack } from "../src/terrain/contact.js";

function pass(angle, packed, load = 0) {
    const speed = 18, lean = .5, dt = 1 / 60, stride = speed * dt;
    const x = 30, z = 420;
    const dx = stride * Math.sin(angle), dz = stride * Math.cos(angle);
    let radius;
    const field = { texel: .03, stroke(...args) { radius = args[4]; } };
    const depth = cutTrack(field, x - dx, z - dz, x, z, 0, lean, load, packed, 1);
    // Baseline continuous carve channel before the edge mix. Impacts have
    // independent one-shots. Hold its inputs constant to isolate the blind spot.
    const edge = .35 + .65 * Math.min(1, Math.abs(lean) * 1.4);
    const gain = Math.min(1, speed / 18) * edge * (packed ? .7 : .6);
    const slide = scrub({ grounded: true, velocity: { x: dx / dt, z: dz / dt }, facing: 0 });
    return { gain, current: edgeGain(speed, edge, packed, slide), lateralMps: Math.abs(dx) / dt, radius, depth };
}
const samples = {
    edge: pass(0, true),
    skid: pass(Math.PI / 6, true),
    switch: pass(Math.PI, true),
    landing: pass(0, true, .9),
    soft: pass(0, false),
};
assert.ok(samples.skid.radius > 2 * samples.edge.radius);
assert.ok(samples.switch.lateralMps < 1e-6);
assert.ok(samples.landing.depth > samples.edge.depth);
assert.ok(samples.skid.current > samples.edge.current);
assert.equal(samples.switch.current, samples.edge.current);
console.table(samples);
