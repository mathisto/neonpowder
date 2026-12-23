import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
    resolve(spec, context, next) {
        return next(spec.startsWith("@babylonjs/") && !spec.endsWith(".js") ? spec + ".js" : spec.replace(/\?raw$/, ""), context);
    },
    load(url, context, next) {
        return url.endsWith(".wgsl") ? { format: "module", source: "export default \"\";", shortCircuit: true } : next(url, context);
    },
});
const { InstanceSet } = await import("./hardware.js");

test("hardware transfers only changed live intervals and restores hidden instances", () => {
    const writes = [], meshes = [];
    const set = new InstanceSet([["near", 10], ["far", 50]], 4, 0, true, (part) => {
        const mesh = { thinInstanceSetBuffer() {}, thinInstancePartialBufferUpdate(kind, count, first) { writes.push({ part, kind, count, first }); } };
        meshes.push(mesh); return mesh;
    });
    const fill = (tag = 2) => {
        set.begin();
        set.stand(5, 10, 20, 30, 1, 1, 1); set.mark(tag, 3);
        set.stand(5, 40, 50, 60, 1, 1, 1); set.mark(4, 5);
        set.flush();
    };
    fill();
    assert.deepEqual(writes, [
        { part: "near", kind: "matrix", count: 2, first: 0 },
        { part: "near", kind: "tag", count: 2, first: 0 },
    ]);
    writes.length = 0;
    fill();
    assert.deepEqual(writes, [], "static transforms and tags do not upload");
    fill(8);
    assert.deepEqual(writes, [{ part: "near", kind: "tag", count: 1, first: 0 }]);
    writes.length = 0;
    set.begin(); set.flush();
    assert.equal(meshes[0].isVisible, false);
    fill(8);
    assert.equal(meshes[0].isVisible, true);
    assert.deepEqual(writes, [], "hidden intervals keep their GPU content");
    set.begin(); set.stand(25, 10, 20, 30, 1, 1, 1); set.mark(8, 3); set.flush();
    assert.equal(meshes[1].isVisible, true);
    assert.equal(meshes[1].thinInstanceCount, 1);
    assert.deepEqual(writes, [
        { part: "far", kind: "matrix", count: 1, first: 0 },
        { part: "far", kind: "tag", count: 1, first: 0 },
    ]);
});
