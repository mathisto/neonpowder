import test from "node:test";
import assert from "node:assert/strict";
import { DirtyInstances } from "./dirtyInstances.js";

test("partial updates cover whole changed instances and settle after upload", () => {
    const data = new Float32Array(64), dirty = new DirtyInstances(data, 16);
    assert.equal(dirty.scan(data, 4), false);
    data[19] = 4; data[46] = 7;
    assert.equal(dirty.scan(data, 4), true);
    assert.equal(dirty.first, 1);
    assert.equal(dirty.count, 2);
    // A failed or delayed upload must still be dirty.
    assert.equal(dirty.scan(data, 4), true);
    dirty.acknowledge(data);
    assert.equal(dirty.scan(data, 4), false);
});

test("hidden edits upload when visible again and tag stride is independent", () => {
    const data = new Float32Array(8), dirty = new DirtyInstances(data, 2);
    data[7] = 42;
    assert.equal(dirty.scan(data, 2), false);
    assert.equal(dirty.scan(data, 4), true);
    assert.equal(dirty.first, 3);
    assert.equal(dirty.count, 1);
    dirty.acknowledge(data);
    assert.equal(dirty.scan(data, 0), false);
    assert.equal(dirty.scan(data, 4), false);
    data[0] = 0.1;
    dirty.scan(data, 4); dirty.acknowledge(data);
    assert.equal(dirty.scan(data, 4), false, "comparison uses Float32 rounded values");
});
