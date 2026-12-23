import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";

registerHooks({
    resolve(spec, context, next) {
        return next(spec.startsWith("@babylonjs/") && !spec.endsWith(".js") ? spec + ".js" : spec.replace(/\?raw$/, ""), context);
    },
    load(url, context, next) {
        return url.endsWith(".wgsl") ? { format: "module", source: "export default \"\";", shortCircuit: true } : next(url, context);
    },
});
globalThis.location = { search: "?track=basin" };
const { BASIN, clearway, FINISH } = await import("../core/course.js");
const { Trees } = await import("./trees.js");
const { pylonAt } = await import("./night.js");
const { liftAt } = await import("./lifts.js");
const { coursesIn } = await import("./slalom.js");
const { landmarksIn } = await import("./reserve.js");

test("Basin keeps clear traverses through the trees without importing infinite park features", () => {
    assert.equal(BASIN, true);
    const world = Object.create(Trees.prototype);
    const area = [-300, 0, 300, FINISH];
    assert.deepEqual(landmarksIn(...area), []);
    assert.deepEqual(coursesIn(...area), []);
    assert.deepEqual(world.overRamps(...area), []);
    assert.deepEqual(world.runsIn(...area), []);
    assert.deepEqual(world.hopsIn(...area), []);
    let alpine = 0, glades = 0;
    for (let i = -5; i <= 4; i++) {
        for (let j = 0; j < 3; j++) assert.equal(liftAt(i, j), null);
        for (let j = 0; j * 32 < FINISH; j++) {
            for (const t of world._chunk(i, j).trees) {
                const inner = (t.x < 0 && t.x > -42 && t.z > 810 && t.z < 1270)
                    || (t.x > 0 && t.x < 54 && t.z > 1420 && t.z < 1880);
                assert.ok(clearway(t.x, t.z) >= (inner ? 16 : 29));
                if (t.z < 640) alpine++;
                if (t.z >= 1400 && t.z < 2040) glades++;
            }
        }
    }
    assert.ok(alpine > 0 && glades > alpine * 3);
});

test("Basin night lamps alternate outside the forks and aim down the line", () => {
    const lamps = [];
    for (let j = -2; j <= 34; j++) for (let i = -3; i <= 2; i++) {
        const p = pylonAt(i, j);
        if (!p) continue;
        lamps.push(p);
        assert.equal(Math.floor(p.x / 56), i);
        assert.equal(Math.floor(p.z / 70), j);
        assert.ok(clearway(p.x, p.z) >= 22);
        assert.ok(clearway(p.tx, p.tz) <= 2.01 && p.tz > p.z);
        assert.ok(Math.hypot(p.x - p.tx, p.z - p.tz, p.h + 7) < 42);
    }
    lamps.sort((a, b) => a.z - b.z);
    assert.ok(lamps[0].z < 0 && lamps.at(-1).z >= FINISH - 40);
    assert.equal(lamps.length, new Set(lamps.map((p) => p.key)).size);
    for (let i = 1; i < lamps.length; i++) {
        assert.ok(lamps[i].x * lamps[i - 1].x < 0);
        assert.ok(lamps[i].z - lamps[i - 1].z < 45);
    }
});
