import { strict as assert } from "node:assert";
import test from "node:test";
import { MountainWind } from "./wind.js";

const origin = { x: 0, z: 0 };
const grove = {
    forEachSolidNear(a,b,c,d,visit) {
        for (let i = 1; i <= 10; i++) visit(i % 2, -i * 2);
    },
};
const hill = { covers: () => true, baseAt: (x,z) => -z * 0.25 };

test("upwind trees shelter a rider, downhill grade alone does not", () => {
    const wind = new MountainWind();
    const shelter = wind.update(1, origin, 0, grove, hill);
    assert.ok(shelter < 0.5);
    assert.equal(wind.update(0, origin, 180, grove, hill), shelter);
    const first = wind.update(0.13, origin, 180, grove, hill);
    assert.ok(first > shelter && first < 1);
    assert.ok(wind.update(3, origin, 180, grove, hill) > 0.99);
});

test("a convex ridge accelerates wind and a teleport immediately drops old exposure", () => {
    const wind = new MountainWind();
    const ridge = { covers: () => true, baseAt: (x,z) => -Math.abs(z) / 6 };
    assert.ok(wind.update(1, origin, 180, grove, ridge) > 1.3);
    assert.equal(wind.update(0.01, {x: 100,z: 0}, 0, grove, hill), 1);
});
