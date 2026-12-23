// Compare cues at the same board speed and lean. No sounds or assets needed.
// node tools/snowSignals.mjs
import assert from "node:assert/strict";
import { scrub } from "../src/audio/edgeMix.js";
import { FieldAudio } from "../src/audio/field.js";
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
    const ch = { grounded:true, velocity:{x:dx/dt,z:dz/dt}, facing:0, speed, carve:lean,
        position:{x,y:0,z}, edgeLoad:lean, landImpact:load*12, powder:packed ? 0 : .65 };
    const meters = {};
    const stub = { ctx:{currentTime:0}, boost:0, scan:0, bed(name,value){meters[name]=value;} };
    FieldAudio.prototype.update.call(stub,ch,{x,z:z-4},[],0,0,packed,edge,scrub(ch),0,dt);
    return { gain, base:meters.base, cut:meters.edge, skid:meters.slide, lateralMps:Math.abs(dx)/dt, radius, depth };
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
assert.ok(samples.skid.skid > samples.edge.skid);
assert.ok(samples.skid.cut < samples.edge.cut);
assert.equal(samples.switch.cut, samples.edge.cut);
console.table(samples);
