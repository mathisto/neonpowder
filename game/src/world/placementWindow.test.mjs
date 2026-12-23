import test from "node:test";
import assert from "node:assert/strict";
import { PlacementWindow } from "./placementWindow.js";

test("cell crossings retain shared identities and cache empty cells", () => {
    const cache = new PlacementWindow(), source = {};
    let calls = 0;
    const make = (x, z) => { calls++; return x === 0 ? null : { x, z }; };
    assert.equal(cache.update(-1, 0, 1, 1, source, make), true);
    assert.equal(calls, 6);
    const shared = cache.cells.get("1,0");
    assert.equal(cache.update(-1, 0, 1, 1, source, make), false);
    assert.equal(calls, 6);
    cache.update(0, 0, 2, 1, source, make);
    assert.equal(calls, 8);
    assert.equal(cache.cells.get("1,0"), shared);
    assert.equal(cache.cells.get("0,0"), null);
    assert.equal(cache.cells.size, 6);
    assert.equal(cache.cells.has("-1,0"), false);
});

test("teleports bound memory; a different placement source invalidates the window", () => {
    const cache = new PlacementWindow(), source = {}, make = (x, z) => ({ x, z });
    cache.update(-2, -2, 2, 2, source, make);
    cache.update(1000, -2000, 1002, -1998, source, make);
    assert.equal(cache.cells.size, 9);
    const before = cache.cells.get("1000,-2000");
    cache.update(1000, -2000, 1002, -1998, {}, make);
    assert.notEqual(cache.cells.get("1000,-2000"), before);
    assert.deepEqual([...cache.cells.values()], Array.from({ length: 9 }, (_, i) => ({ x: 1000 + i % 3, z: -2000 + Math.floor(i / 3) })));
});
