import { test } from "node:test";
import assert from "node:assert/strict";
import { line, separation, clearway, FINISH, FORKS, width, TOWERS, WORKSHOP } from "./course.js";
import { ROLLS, rollHeight } from "../terrain/rollers.js";

test("Mill Creek branches stay in bounds and rejoin at the finish", () => {
    let direct = 0, detour = 0, straight = 0;
    for (let z = 1; z <= FINISH; z++) {
        const x = line(z), alt = x + separation(z);
        assert.equal(clearway(x,z), 0);
        assert.ok(clearway(alt,z) < 1e-6);
        assert.ok(Math.max(Math.abs(x),Math.abs(alt)) < 85);
        direct += Math.hypot(1,x-line(z-1));
        detour += Math.hypot(1,alt-line(z-1)-separation(z-1));
        if (clearway(0,z) > 20) straight++;
    }
    assert.ok(straight > 1000);
    assert.ok(direct > 3200 && detour > 3200);
    assert.equal(line(FINISH), 0);
    assert.equal(separation(FINISH), 0);
});

test("wind lips rise on the riding surface and leave a bypass", () => {
    for (const {x,z,front,tail} of ROLLS) {
        assert.ok(clearway(x,z) < 1e-6);
        assert.equal(rollHeight(x,z-front), 0);
        assert.ok(rollHeight(x,z) > 1.8);
        assert.equal(rollHeight(x,z+tail), 0);
        assert.equal(rollHeight(x+11,z), 0);
    }
});

test("four independent spans and clear approaches to the mill", () => {
    assert.equal(FORKS.length,4);
    for (const {from,to,x} of FORKS) {
        assert.equal(separation(from),0);
        assert.equal(separation(to),0);
        let spread = 0;
        for (let z=from;z<=to;z++) {
            const gap = separation(z)*x;
            assert.ok(gap >= 0 && width(z) >= 8);
            spread = Math.max(spread,gap);
        }
        assert.ok(spread > 85);
    }
    for (const [x,z] of TOWERS) assert.ok(clearway(x,z) > 22);
    for (let j=-10;j<=10;j++) assert.ok(clearway(WORKSHOP.x,WORKSHOP.z+j) > 23);
});
