import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { SPONSORS } from "../../brands/assign.js";
import { cellFeatures, CELL_X, CELL_Z, pipeCell, PIPE_LIP } from "../../terrain/park.js";

// The groomed runs' module reaches Babylon by paths only a bundler completes, and shaders as text.
registerHooks({
    resolve(spec, context, next) {
        return next(spec.startsWith("@babylonjs/") && !spec.endsWith(".js") ? spec + ".js" : spec.replace(/\?raw$/, ""), context);
    },
    load(url, context, next) {
        return url.endsWith(".wgsl") ? { format: "module", source: "export default \"\";", shortCircuit: true } : next(url, context);
    },
});
const { dressingIn, freeSnow } = await import("./dressing.js");

const all = [...dressingIn(-400, 0, 400, 6000)];

test("flags leave every run-in, ramp, rail, landing and pipe free", () => {
    let kickers = 0, rails = 0;
    for (const c of all) for (const f of c.flags) {
        const ci = Math.floor(f.x / CELL_X), cj = Math.floor(f.z / CELL_Z);
        for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) for (const k of cellFeatures(i, j)) {
            if (k.runout || k.pipe) continue;
            const dx = f.x - k.x, dz = f.z - k.z, u = dx * k.dx + dz * k.dz, v = Math.abs(dx * k.dz - dz * k.dx);
            const long = k.L + (k.rail ? k.railLen : 0) + 20;
            assert.ok(Number.isFinite(u + v + long + k.W), k.key);
            if (u > -45 && u < long) { if (k.rail) rails++; else kickers++; }
            const on = u > -45 && u < long && v < k.W / 2 + 1.2;
            assert.ok(!on, `${c.key}: a flag ${v.toFixed(1)} m off the middle of ${k.key}`);
        }
        if (pipeCell(ci, cj)) assert.ok(Math.abs(f.x - (ci + 0.5) * CELL_X) > PIPE_LIP + 1, `${c.key}: a flag in a pipe`);
        assert.ok(freeSnow(f.x, f.z) || !c.key.startsWith("w"), c.key);
    }
    assert.ok(kickers > 100 && rails > 100, `${kickers} by kickers, ${rails} by rails`);
});

test("banners along a pipe leave its deck free by the coping", () => {
    const pipes = all.filter((c) => c.banners.length);
    assert.ok(pipes.length > 20);
    for (const c of pipes) for (const b of c.banners) for (const x of [b.xa, b.xb]) assert.ok(Math.abs(x - c.x) > PIPE_LIP + 1.1, c.key);
});

test("most flags along a pipe pass 2 m from the middle of its deck", () => {
    let clear = 0, near = 0;
    for (const c of all.filter((c) => c.banners.length)) for (const f of c.flags) {
        // 0.5 m: half the cloth and its turn.
        if (Math.abs(f.x - c.x) - 0.5 - (PIPE_LIP + 1.75) >= 2) clear++; else near++;
    }
    assert.ok(clear > 100 && near < clear * 0.1, `${clear} clear, ${near} near`);
});

test("the same place has the same dressing, whichever rectangle asks", () => {
    const some = new Map([...dressingIn(-60, 700, 60, 1500)].map((c) => [c.key, c]));
    assert.ok(some.size > 5);
    for (const c of all) if (some.has(c.key)) assert.deepEqual(some.get(c.key), c);
});

test("each cluster has one sponsor or ours, and no key comes twice", () => {
    assert.equal(new Set(all.map((c) => c.key)).size, all.length);
    for (const c of all) assert.ok(c.brand >= 0 && c.brand <= SPONSORS && c.flags.length + c.banners.length > 0);
});
