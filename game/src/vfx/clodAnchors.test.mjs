import test from "node:test";
import assert from "node:assert/strict";
import { ClodAnchors, CLOD_ANCHORS, CLOD_LIFETIME } from "./clodAnchors.js";

const rider = () => ({ position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, z: 20 },
    boardNormal: { x: 0, y: 1, z: 0 }, speed: 20, lean: 0.6, grounded: true, vy: 0 });

test("GPU clod records stay bounded through a long carve and expire without more uploads", () => {
    const a = new ClodAnchors(), ch = rider(), storage = a.data;
    for (let i = 0; i < 60 * 120; i++) {
        ch.position.z = i / 3;
        a.update(1 / 60, ch);
    }
    assert.equal(a.data, storage);
    assert.equal(a.data.length, CLOD_ANCHORS * 12);
    assert.ok(a.emitted > 1900 && a.emitted < 1930);
    assert.ok([...a.data].every(Number.isFinite));
    ch.lean = 0;
    assert.equal(a.update(CLOD_LIFETIME + 0.01, ch), false);
    assert.ok(a.time > a.activeUntil);
});

test("clods pause, land once, and clear after a teleport", () => {
    const a = new ClodAnchors(), ch = rider();
    ch.lean = 0;
    a.update(1 / 60, ch);
    ch.grounded = false; ch.vy = -8;
    a.update(1 / 60, ch);
    const time = a.time;
    assert.equal(a.update(0, ch), false);
    assert.equal(a.time, time);
    ch.grounded = true; ch.landImpact = 8;
    assert.equal(a.update(1 / 60, ch), true);
    assert.equal(a.emitted, 1);
    a.update(1 / 60, ch);
    assert.equal(a.emitted, 1, "a persistent impact field must not repeat the burst");
    ch.position.x = 1000;
    assert.equal(a.update(1 / 60, ch), true);
    assert.equal(a.activeUntil, 0);
    for (let i = 0; i < CLOD_ANCHORS; i++) assert.equal(a.data[i * 4 + 3], -100);
});

test("a steady carve has the same event rate and path at 30, 60 and 144 Hz", () => {
    const results = [30, 60, 144].map((fps) => {
        const a = new ClodAnchors(), ch = rider();
        // Establish an initial sample, just as the first stationary frame does.
        a.update(0.001, ch);
        for (let i = 1; i <= fps * 2; i++) { ch.position.z = i / fps * 20; a.update(1 / fps, ch); }
        const rows = [];
        for (let i = 0; i < CLOD_ANCHORS; i++) {
            const p = i * 4;
            if (a.data[p + 3] > a.time - 0.8) rows.push([a.data[p + 2], a.data[p + 3]]);
        }
        return { count: a.emitted, rows: rows.sort((a, b) => a[1] - b[1]) };
    });
    for (const r of results.slice(1)) {
        assert.equal(r.count, results[0].count);
        assert.equal(r.rows.length, results[0].rows.length);
        for (let i = 0; i < r.rows.length; i++) {
            assert.ok(Math.abs(r.rows[i][0] - results[0].rows[i][0]) < 1e-5);
            assert.ok(Math.abs(r.rows[i][1] - results[0].rows[i][1]) < 1e-6);
        }
    }
});

test("a branch packet retains its ground height and outlives a board spray", () => {
    const a = new ClodAnchors(), ch = rider();
    ch.lean = 0;
    a.update(1 / 60, ch);
    a.burst(1, 5, 2, 0.2, 0.1, 0.8, 1, 0, 1, 0);
    assert.equal(a.emitted, 1);
    assert.equal(a.data[1], 5);
    assert.equal(a.data[CLOD_ANCHORS * 8 + 3], 4, "collision plane belongs on the ground below the branch");
    a.update(1.1, ch);
    assert.ok(a.activeUntil > a.time, "falling branch snow must not expire at a board spray's lifetime");
    assert.equal(a.emitted, 1, "the caller owns contact cooldown, not a repeating emitter");
});
