import { test } from "node:test";
import assert from "node:assert/strict";
import { warmScenePipelines } from "./prewarm.js";

test("native prewarm draws hidden existing instance buffers then restores every visibility flag", async () => {
    const node = { on: false, isEnabled() { return this.on; }, setEnabled(v) { this.on = v; },
        isVisible: false, visibility: .3, alwaysSelectAsActiveMesh: false, material: {}, geometry: {}, thinInstanceCount: 0,
        _thinInstanceDataStorage: { matrixData: new Float32Array(16) } };
    let frames = 0;
    await warmScenePipelines({ transformNodes: [], meshes: [node], render() {
        frames++;
        assert.equal(node.on, true); assert.equal(node.isVisible, true);
        assert.equal(node.visibility, 1); assert.equal(node.thinInstanceCount, 1);
        assert.equal(node.alwaysSelectAsActiveMesh, true);
    } }, async () => {});
    assert.equal(frames, 3); assert.equal(node.on, false); assert.equal(node.isVisible, false);
    assert.equal(node.visibility, .3); assert.equal(node.thinInstanceCount, 0);
    assert.equal(node.alwaysSelectAsActiveMesh, false);
});

test("native prewarm restores state even if a render fails", async () => {
    const n = { on: false, isEnabled() { return this.on; }, setEnabled(v) { this.on = v; } };
    await assert.rejects(warmScenePipelines({ transformNodes: [n], meshes: [], render() { throw Error("fixture"); } }, async () => {}), /fixture/);
    assert.equal(n.on, false);
});
