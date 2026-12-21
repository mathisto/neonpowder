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

test("an attack and a weapon survive the wire, clamped", async () => {
    const { packState, unpackState } = await import("./protocol.js");
    const ch = {
        position: { x: 1, y: 2, z: 3 }, velocity: { x: 0, z: 5 }, boardNormal: { x: 0, y: 1, z: 0 },
        grounded: true, _groundVy: 0, vy: 0, facing: 0, bodyYaw: 0, air01: 0, spin: 0, flip: 0,
        grab: 0, grab01: 0, crouch01: 0, lean: 0, edge: 0, press01: 0, bail: 0, rail: null, switch: false,
        atk01: 0.8, atkPhase: 0.4, atkKind: 1, atkDirX: 0.6, atkDirZ: 0.8, weapon: 3,
    };
    const s = unpackState(JSON.parse(JSON.stringify(packState(ch, "ab12", 1, 10))));
    assert.equal(s.atkKind, 1);
    assert.equal(s.weapon, 3);
    assert.equal(s.atkPhase, 0.4);
    // Idle riders send no attack field; a hostile one cannot send a weapon id past 3.
    const idle = unpackState(packState({ ...ch, atk01: 0, weapon: 0 }, "ab12", 2, 20));
    assert.equal(idle.atk01, 0);
    assert.equal(idle.atkDirZ, 1);
    assert.equal(unpackState({ w: 99, ak: [5, -2, 9] }).weapon, 3);
    assert.equal(unpackState({ ak: [5, -2, 9] }).atkKind, 3);
});

test("an attack's phase restarts cleanly between snapshots", () => {
    const b = new SnapshotBuffer();
    b.push(snap(0, 0, 0, 0, 5, { atk01: 1, atkPhase: 0.9, atkKind: 1 }));
    b.push(snap(50, 0, 0.25, 0, 5, { atk01: 1, atkPhase: 0.1, atkKind: 3 }));
    const o = blankState();
    b.sample(25, o);
    // A new attack: take the new phase, never a lerp back through the old swing.
    assert.equal(o.atkPhase, 0.1);
    assert.equal(o.atkKind, 3);
});

test("a swing's side survives the wire and the interpolation, as -1, 0 or 1", async () => {
    const { packState, unpackState } = await import("./protocol.js");
    const ch = {
        position: { x: 1, y: 2, z: 3 }, velocity: { x: 0, z: 5 }, boardNormal: { x: 0, y: 1, z: 0 },
        grounded: true, _groundVy: 0, vy: 0, facing: 0, bodyYaw: 0, air01: 0, spin: 0, flip: 0,
        grab: 0, grab01: 0, crouch01: 0, lean: 0, edge: 0, press01: 0, bail: 0, rail: null, switch: false,
        atk01: 0.8, atkPhase: 0.3, atkKind: 1, atkDirX: -0.6, atkDirZ: 0.8, atkSide: -1, weapon: 2,
    };
    assert.equal(unpackState(JSON.parse(JSON.stringify(packState(ch, "ab12", 1, 10)))).atkSide, -1);
    assert.equal(unpackState(packState({ ...ch, atkSide: 1 }, "ab12", 2, 20)).atkSide, 1);
    // An older sender's five-entry array, or none: no side, and the pose falls back to the aim's.
    assert.equal(unpackState({ ak: [1, 0.3, 1, 0, 1] }).atkSide, 0);
    assert.equal(unpackState({}).atkSide, 0);
    // A hostile value is only ever a sign.
    assert.equal(unpackState({ ak: [1, 0.3, 1, 0, 1, 40] }).atkSide, 1);
    const b = new SnapshotBuffer();
    b.push(snap(0, 0, 0, 0, 5, { atk01: 1, atkPhase: 0.2, atkKind: 1, atkSide: -1 }));
    b.push(snap(50, 0, 0.25, 0, 5, { atk01: 1, atkPhase: 0.4, atkKind: 1, atkSide: -1 }));
    const o = blankState();
    b.sample(25, o);
    assert.equal(o.atkSide, -1);
});
