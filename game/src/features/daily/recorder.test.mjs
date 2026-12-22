import test from "node:test";
import assert from "node:assert/strict";

import { Recorder } from "./recorder.js";
import { RATE } from "./codec.js";
import { SLOPE_GRADE } from "../../core/world.js";

/** A rider on a known curve, stepped at `fps`, through the same phases as the game's. */
function record(fps, seconds = 20) {
    const at = (t) => ({ x: 8 * Math.sin(t * 1.1), z: 14 * t + Math.sin(t) });
    const ch = {
        position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, z: 10 }, facing: 0, spin: 0, flip: 0,
        grounded: true, rail: null, switch: false, bail: 0, grab: 0,
    };
    const runs = { state: "run", seconds, stats: {} };
    const game = { runs, character: ch, tricks: { score: 0, events: [] }, net: { prefs: { name: "Ana" } } };
    const r = new Recorder(game), dt = 1 / fps;
    r.pre(0); // the world held while the rider is placed
    for (let i = 1; i <= seconds * fps; i++) {
        r.pre(dt);
        const p = at(i * dt);
        ch.position.x = p.x; ch.position.z = p.z; ch.position.y = -SLOPE_GRADE * p.z;
        ch.facing = i * dt * 0.1;
        game.tricks.score = 100 * Math.floor(i * dt);
        r.sample(dt);
    }
    return { run: r.finish(game.tricks.score, true), at, r, runs };
}

test("samples fall on the same moments at 30, 60 and 144 fps", () => {
    for (const fps of [30, 60, 144]) {
        const { run, at } = record(fps);
        assert.equal(run.n, 20 * RATE + 1, `${fps} fps`);
        for (let i = 0; i < run.n; i++) {
            const p = at(i / RATE);
            assert.ok(Math.hypot(run.x[i] - p.x, run.z[i] - p.z) < 0.01, `${fps} fps, sample ${i}`);
        }
        assert.equal(run.speed, 10);
        assert.equal(run.name, "Ana");
        assert.equal(run.points[run.n - 1], run.score);
    }
});

test("a run that was not recorded leaves nothing behind", () => {
    const { r, runs } = record(60);
    runs.stats = {};
    runs.seconds = 0; // no clock
    r.pre(1 / 60);
    r.sample(1 / 60);
    assert.equal(r.on, false);
    assert.equal(r.finish(500, false), null);
    runs.stats = {}; // ended before a single step
    assert.equal(r.finish(500, false), null);
});
