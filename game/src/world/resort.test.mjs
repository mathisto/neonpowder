import test from "node:test";
import assert from "node:assert/strict";
import { clearway } from "../core/course.js";
import { barLift, footpath, pairUp, rideTogether, watchers } from "./resort.js";

test("travel companions hold a diagonal gap, regroup and let go on recycle", () => {
    const rider = (x,z) => {
        const r = { alive:true, ch:{position:{x,z}} };
        r.brain = {r, targetSpeed:11, period:4, phase:0};
        return r;
    };
    const lead = rider(4,8), tail = rider(0,0);
    pairUp(lead, tail, 1);
    assert.equal(rideTogether(lead.brain, 0),0);
    assert.equal(lead.brain.pace,11);
    lead.ch.position.z = 24;
    rideTogether(lead.brain, 0);
    rideTogether(tail.brain, 0);
    assert.ok(lead.brain.pace < 11 && tail.brain.pace > 11);
    tail.alive = false;
    assert.equal(rideTogether(lead.brain,.2),.2);
    assert.equal(lead.brain.partner,null);
    assert.equal(tail.brain.partner,null);
});

test("chair bar lift is symmetric at terminals", () => {
    for (let d = 0; d <= 10; d += .25) {
        assert.equal(barLift(d,100),barLift(100-d,100));
    }
    assert.equal(barLift(0,100),1);
    assert.equal(barLift(50,100),0);
});

test("all spectators clear both Mill Creek routes", () => {
    for (const {x,z} of watchers) assert.ok(clearway(x,z) > 14);
});

test("footsteps stop after one trail and rebuild in the same locations", () => {
    const site = {}, points = [], field = {stroke:(...p)=>points.push(p)};
    for (let i=0; i<2; i++) {
        for (let f=0; f<180; f++) footpath(field,site,4,5,.32,true);
        footpath(field,site,4,5,.32,false);
    }
    assert.equal(points.length,32);
    assert.deepEqual(points.slice(0,16),points.slice(16));
});
