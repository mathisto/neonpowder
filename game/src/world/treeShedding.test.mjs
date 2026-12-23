import { test } from "node:test";
import assert from "node:assert/strict";
import { TreeShedding } from "./treeShedding.js";

test("a tree sheds once per contact, independently of frame rate, then recovers", () => {
    for (const hz of [30, 60, 144]) {
        const gate = new TreeShedding(), tree = {}, other = {};
        assert.equal(gate.take(tree, 0, 70), 1);
        for (let i = 1; i < hz * 2; i++) assert.equal(gate.take(tree, i / hz, 4), 0);
        assert.equal(gate.take(tree, 2, 70), 0);
        assert.equal(gate.take(other, 2, 40), 1);
        assert.equal(gate.take(tree, 15, 70), .5);
        assert.equal(gate.take(tree, 45, 70), 1);
    }
});
