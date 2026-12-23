import { strict as assert } from "node:assert";
import test from "node:test";
import { FieldAudio } from "./field.js";

function sample({ rail = false, airborne = false, speed = 12, angle = 0, camera = -3, slide = 0, carve = 0, edge = 1, sink = 0 } = {}) {
    const beds = {};
    const fake = {
        boost: 0, ctx: { currentTime: 1 }, scan: 0,
        bed(name, level, rate, pan) { beds[name] = { level, rate, pan }; },
    };
    const ch = { speed, velocity: { x: 0, z: speed }, position: {x:0,y:0,z:0},
        grounded: !airborne, rail, carve, trackSink: sink };
    FieldAudio.prototype.update.call(fake, ch, {x:0,z:camera},
        [{c:true,x:5,z:0,y1:6}], 6, angle, false, edge, slide, airborne);
    return beds;
}

test("carves load the cutting edge, with spray opposite the turn and softer pitch in powder", () => {
    const a = sample({carve:1,sink:.08}), b = sample({carve:-1}), flat = sample({edge:.35});
    assert.ok(a.edge.level > flat.edge.level && b.base.level < flat.base.level);
    assert.ok(a.edge.rate < b.edge.rate && a.slide.level > b.slide.level);
    assert.equal(a.edge.pan, -b.edge.pan);
    assert.ok(a.edge.pan * a.slide.pan < 0);
});

test("wind follows relative speed, camera orientation and the upwind ear", () => {
    assert.ok(sample().alpine.level < sample({angle: Math.PI}).alpine.level);
    const cross = sample({angle: Math.PI / 2});
    assert.ok(cross.alpine.pan < 0 && cross.lift.pan > 0);
    assert.equal(cross.alpine.pan, -sample({angle: Math.PI / 2, camera: 3}).alpine.pan);
});

test("a skid shifts weight off the edge, board beds drop out on air, rail and rest", () => {
    assert.ok(sample({slide: 1}).edge.level < sample().edge.level);
    assert.ok(sample({slide: 1}).slide.level > 0);
    for (const opts of [{rail:true}, {airborne:true}, {speed:0}]) {
        const { base, edge, slide } = sample({ ...opts, slide: 1 });
        assert.equal(base.level + edge.level + slide.level, 0);
    }
});
