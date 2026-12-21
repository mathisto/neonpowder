// node --test game/src/net/   (pure module: no browser, no Babylon)
import { test } from "node:test";
import assert from "node:assert/strict";
import { SnapshotBuffer, blankState, angleDelta, EXTRAP_MAX } from "./interp.js";

function snap(ts, x, z, vx, vz, extra = {}) {
    return { ...blankState(), ts, x, y: 0, z, vx, vy: 0, vz, ...extra };
}

test("angleDelta takes the short way round", () => {
    assert.ok(Math.abs(angleDelta(3.0, -3.0) - (2 * Math.PI - 6)) < 1e-9);
    assert.ok(Math.abs(angleDelta(-3.0, 3.0) + (2 * Math.PI - 6)) < 1e-9);
});

test("a 20 Hz circle plays back within a few centimetres, 100 ms late", () => {
    // A rider carving a 30 m radius circle at 15 m/s, sampled at 20 Hz, sent
    // over a link with 30 ms base latency and up to 20 ms of jitter.
    const R = 30, w = 15 / R;
    const pos = (t) => [R * Math.sin(w * t / 1000), R - R * Math.cos(w * t / 1000)];
    const vel = (t) => [15 * Math.cos(w * t / 1000), 15 * Math.sin(w * t / 1000)];
    const buf = new SnapshotBuffer();
    const arrivals = [];
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let ts = 0; ts <= 5000; ts += 50) {
        const [x, z] = pos(ts), [vx, vz] = vel(ts);
        arrivals.push({ at: ts + 1000 + 30 + rnd() * 20, s: snap(ts, x, z, vx, vz) });
    }
    arrivals.sort((a, b) => a.at - b.at);
    const out = blankState();
    let worst = 0, k = 0, extrap = 0;
    for (let now = 1100; now < 6000; now += 16.7) {
        while (k < arrivals.length && arrivals[k].at <= now) buf.push(arrivals[k].s, arrivals[k++].at);
        const rt = buf.renderTime(now);
        assert.ok(buf.sample(rt, out));
        if (now < 1300) continue; // the first arrivals: the buffer is still filling
        if (out.extrapolated) extrap++;
        const [x, z] = pos(rt);
        worst = Math.max(worst, Math.hypot(out.x - x, out.z - z));
    }
    console.log(`circle playback: worst error ${(worst * 100).toFixed(2)} cm`);
    assert.ok(worst < 0.05, `worst error ${worst.toFixed(3)} m`);
    assert.equal(extrap, 0);
});

test("extrapolation runs on for at most EXTRAP_MAX, then holds", () => {
    const buf = new SnapshotBuffer();
    buf.push(snap(0, 0, 0, 0, 10), 0);
    buf.push(snap(50, 0, 0.5, 0, 10), 50);
    const out = blankState();
    buf.sample(50 + 100, out);
    assert.ok(out.extrapolated);
    assert.ok(Math.abs(out.z - 1.5) < 1e-9);
    buf.sample(50 + 5000, out);
    assert.ok(Math.abs(out.z - (0.5 + EXTRAP_MAX / 100)) < 1e-9);
});

test("a teleport snaps instead of sweeping across the map", () => {
    const buf = new SnapshotBuffer();
    buf.push(snap(0, 0, 0, 0, 10), 0);
    buf.push(snap(50, 0, 400, 0, 10), 50);
    const out = blankState();
    buf.sample(20, out);
    assert.equal(out.z, 0);
    buf.sample(30, out);
    assert.equal(out.z, 400);
});

test("out-of-order and duplicate snapshots are put in order", () => {
    const buf = new SnapshotBuffer();
    buf.push(snap(0, 0, 0, 0, 0), 0);
    buf.push(snap(100, 0, 2, 0, 0), 100);
    buf.push(snap(50, 0, 1, 0, 0), 101);
    buf.push(snap(50, 0, 1, 0, 0), 102);
    assert.deepEqual(buf.snaps.map((s) => s.ts), [0, 50, 100]);
});

test("spin resets at landing are not swept through", () => {
    const buf = new SnapshotBuffer();
    buf.push(snap(0, 0, 0, 0, 0, { spin: 3 * Math.PI }), 0);
    buf.push(snap(50, 0, 0, 0, 0, { spin: 0 }), 50);
    const out = blankState();
    buf.sample(10, out);
    assert.equal(out.spin, 3 * Math.PI);
    buf.sample(40, out);
    assert.equal(out.spin, 0);
});
