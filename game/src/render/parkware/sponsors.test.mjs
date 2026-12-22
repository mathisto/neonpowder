import test from "node:test";
import assert from "node:assert/strict";

import { BRANDS, HOUSE, SPONSORS } from "../../brands/assign.js";
import { BARE, courseBrand, fenceBrand, kickerBrand, railBrand } from "./sponsors.js";

const cells = [];
for (let ci = -30; ci < 30; ci++) for (let cj = 0; cj < 60; cj++) cells.push([ci, cj]);

test("about a sixth of the kickers are ours, a sixth bare, and the rest every sponsor's", () => {
    const n = new Map();
    for (const [ci, cj] of cells) { const b = kickerBrand({ ci, cj }); n.set(b, (n.get(b) || 0) + 1); }
    for (const b of [HOUSE, BARE]) assert.ok(Math.abs(n.get(b) / cells.length - 1 / 6) < 0.03, `${b}: ${n.get(b)}`);
    for (let b = 0; b < SPONSORS; b++) assert.ok(n.get(b) > 0, `${BRANDS[b].name} has no kicker`);
});

test("a line has one sponsor, on its kickers and its rails", () => {
    for (const [ci, cj] of cells) {
        const has = new Set();
        for (let n = 0; n < 6; n++) { has.add(kickerBrand({ ci, cj, n })); has.add(railBrand(`${ci},${cj},${n}`)); }
        has.delete(HOUSE); has.delete(BARE);
        assert.ok(has.size < 2, `${ci},${cj}: ${[...has]}`);
    }
});

test("the big jump and every course have a sponsor, and a ramp keeps its own", () => {
    for (const [ci, cj] of cells) {
        for (const b of [kickerBrand({ ci, cj, big: true }), courseBrand(`c${ci},${cj}`)]) assert.ok(b >= 0 && b < SPONSORS);
        if (cj) assert.notEqual(courseBrand(`c${ci},${cj}`), courseBrand(`c${ci},${cj - 1}`));
    }
    const ramp = { built: true, x: 71.73, z: 1467.56 };
    assert.equal(kickerBrand(ramp), kickerBrand({ ...ramp }));
    assert.equal(kickerBrand({ ...ramp, jam: true }), HOUSE);
});

test("no two panels of the jam's fence that touch are the same sponsor's", () => {
    for (const side of [-1, 0, 1]) for (let i = 1; i < 21; i++) assert.notEqual(fenceBrand(i, side), fenceBrand(i - 1, side));
});
