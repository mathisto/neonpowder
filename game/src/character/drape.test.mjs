import test from "node:test";
import assert from "node:assert/strict";
import { Drape } from "./drape.js";
import { S } from "../core/settings.js";

const skin = () => {
    const m = new Float32Array(18 * 16);
    for (let b = 0; b < 18; b++) for (const i of [0, 5, 10, 15]) m[b * 16 + i] = 1;
    return m;
};
const rider = { velocity: { x: 0, y: 0, z: 0 } };

test("loose garments recover from an impulse alike at 30, 60 and 144 Hz", () => {
    const wind = S.windStrength;
    S.windStrength = 0;
    try {
        const results = [30, 60, 144].map((fps) => {
            const d = new Drape([]), m = skin();
            d.update(1 / fps, m, rider);
            // A short displacement and velocity, as at the end of an impact.
            // Keep it below the collision bounds so this tests free recovery.
            for (let n = 0; n < 5; n++) { d.nodes.pos[n * 3] = 0.012; d._vel[n * 3] = 0.06; }
            for (let i = 0; i < fps; i++) d.update(1 / fps, m, rider);
            return d;
        });
        for (const d of results.slice(1)) for (let i = 0; i < 15; i++) {
            assert.ok(Math.abs(d.nodes.pos[i] - results[0].nodes.pos[i]) < 1e-7);
            assert.ok(Math.abs(d._vel[i] - results[0]._vel[i]) < 1e-6);
        }
        assert.ok(Math.abs(results[0].nodes.pos[0]) < 0.001, "the hem settles after the impulse");
    } finally { S.windStrength = wind; }
});

test("a teleport clears garment inertia and pause preserves the current shape", () => {
    const d = new Drape([]), m = skin();
    d.update(1 / 60, m, rider);
    d.nodes.pos[0] = 0.04; d._vel[0] = 2;
    const before = [...d.nodes.pos];
    d.update(0, m, rider);
    assert.deepEqual([...d.nodes.pos], before);
    for (let b = 0; b < 18; b++) m[b * 16 + 12] = 100;
    d.update(1 / 60, m, rider);
    assert.ok(Math.abs(d.nodes.pos[0]) < 0.001, "teleport must not throw the jacket sideways");
    assert.ok(Math.abs(d._vel[0]) < 0.01);
});
