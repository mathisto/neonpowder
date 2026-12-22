import test from "node:test";
import assert from "node:assert/strict";

import {
    RATE, SAMPLES_MAX, LinkError, newRun, packRun, unpackRun, encodeRun, decodeRun, tidyName,
    F_GROUND, F_RAIL, F_BAIL, GRAB_SHIFT,
} from "./codec.js";
import { Playback } from "./playback.js";
import { SLOPE_GRADE } from "../../core/world.js";

/** A made-up run: carves, a spinning air every few seconds, a rail, a bail. */
function ride(seconds = 120, over = 4, seed = 1) {
    let r = seed;
    const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
    const n = RATE * (seconds + over) + 1;
    const run = newRun(n);
    Object.assign(run, { n, seed: 0xdeadbeef, seconds, day: 20808, daily: true, name: "Ana", speed: 10 });
    let x = 0, z = 0, f = 0, pts = 0, air = 0, spin = 0;
    for (let i = 0; i < n; i++) {
        const t = i / RATE;
        f += Math.sin(t * 1.4) * 0.3 + (rnd() - 0.5) * 0.1;
        const v = 15 + 5 * Math.sin(t / 9);
        x += (Math.sin(f) * v) / RATE;
        z += (Math.cos(f) * v) / RATE;
        if (!air && i % 22 === 15) { air = 9; spin = 0; }
        if (air) spin += 0.9;
        run.x[i] = x; run.z[i] = z; run.facing[i] = f;
        // A true arc: up from the snow and back down to it in two seconds.
        const up = (10 - air) / RATE;
        run.relief[i] = air ? 17 * up - 8.5 * up * up : 0;
        run.flags[i] = air ? (air < 7 ? 1 + (i % 9) : 0) << GRAB_SHIFT : F_GROUND | (i % 90 < 5 ? F_BAIL : 0);
        if (i % 130 < 8 && !air) run.flags[i] = F_RAIL;
        run.spin[i] = air ? spin : 0;
        if (air && --air === 0) pts += 100 + Math.floor(rnd() * 3000);
        run.points[i] = pts;
    }
    run.score = pts;
    return run;
}

test("a run survives the trip, to within the rounding", async () => {
    const a = ride(), b = await decodeRun(await encodeRun(a));
    for (const k of ["seed", "seconds", "score", "day", "daily", "name", "n", "speed"]) assert.equal(b[k], a[k], k);
    for (let i = 0; i < a.n; i++) {
        assert.ok(Math.abs(a.x[i] - b.x[i]) <= 0.0501 && Math.abs(a.z[i] - b.z[i]) <= 0.0501);
        assert.equal(b.flags[i], a.flags[i]);
        assert.equal(b.points[i], a.points[i]);
        assert.ok(Math.abs(a.facing[i] - b.facing[i]) < 0.036);
        assert.ok(Math.abs(a.spin[i] - b.spin[i]) < 0.099);
        if (a.flags[i] & F_GROUND) assert.ok(Number.isNaN(b.relief[i]));
        else assert.ok(Math.abs(a.relief[i] - b.relief[i]) <= 0.0501);
    }
});

test("two minutes fit well under 6 KB", async () => {
    for (const seed of [1, 2, 3]) {
        const text = await encodeRun(ride(120, 8, seed));
        assert.match(text, /^[A-Za-z0-9_-]+$/);
        assert.ok(text.length < 4000, `${text.length} characters`);
    }
});

test("damaged text is refused, never a crash or a hang", async () => {
    const good = await encodeRun(ride(30));
    const bad = [
        "", "x", undefined, null, 42, {}, "!".repeat(100), "A".repeat(100), "<img src=x onerror=alert(1)>".repeat(3),
        good.slice(0, good.length / 2), good.slice(0, -4), good.slice(4), good + "\n", good + "%00", "A".repeat(20000),
    ];
    for (const t of bad) await assert.rejects(decodeRun(/** @type {any} */ (t)), LinkError, String(t).slice(0, 30));
});

test("random bytes and flipped bits give a LinkError or a run in range", async () => {
    const base = packRun(ride(20));
    let sound = 0;
    for (let k = 0; k < 3000; k++) {
        const b = Uint8Array.from(base);
        for (let j = 0; j <= k % 3; j++) b[(k * 7919 + j * 104729) % b.length] = (k * 31 + j * 17) & 255;
        if (k % 5 === 0) b.set(Uint8Array.from({ length: 40 }, (_, i) => (k * i * 37) & 255), k % (b.length - 40));
        let run;
        try {
            run = unpackRun(b);
        } catch (err) {
            assert.ok(err instanceof LinkError, err.stack);
            continue;
        }
        sound++;
        assert.ok(run.n >= 2 && run.n <= SAMPLES_MAX);
        assert.ok(run.score <= 1e9 && run.points[run.n - 1] <= run.score);
        for (let i = 0; i < run.n; i++) {
            assert.ok(Math.abs(run.x[i]) <= 100000 && Math.abs(run.z[i]) <= 1000000);
            assert.ok(Number.isFinite(run.facing[i] + run.spin[i] + run.flip[i]));
            assert.ok(run.flags[i] >> GRAB_SHIFT <= 9);
        }
    }
    assert.ok(sound > 0);
});

test("a deflate bomb stops at the cap", async () => {
    const zeros = new Blob([new Uint8Array(12_000_000)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    const packed = Buffer.from(await new Response(zeros).arrayBuffer());
    assert.ok(packed.length < 12000);
    await assert.rejects(decodeRun(packed.toString("base64url")), /unpacks to too much/);
});

test("counts and claims that cannot be true are refused", () => {
    const edit = (f) => { const r = ride(20); f(r); return packRun(r); };
    const refused = (f, why) => assert.throws(() => unpackRun(edit(f)), LinkError, why);
    refused((r) => { r.seconds = 3; }, "too short a clock");
    refused((r) => { r.seconds = 5000; }, "too long a clock");
    refused((r) => { r.seconds = 10; }, "more samples than the clock allows");
    refused((r) => { r.score = 10; }, "points past the score");
    refused((r) => { r.x[5] = 1e7; }, "off the map");
    refused((r) => { r.flags[5] = 15 << GRAB_SHIFT; }, "a grab that does not exist");
    refused((r) => { r.spin.fill(1e6); }, "an endless spin");
    const ok = packRun(ride(20));
    assert.throws(() => unpackRun(Uint8Array.from([...ok, 0])), /extra data/);
    assert.throws(() => unpackRun(Uint8Array.from([9, ...ok.slice(1)])), /another version/);
});

test("names are cleaned", () => {
    assert.equal(tidyName("<b>Sam</b>"), "bSam/b");
    assert.equal(tidyName("Sam\u202egnp.exe\u0000\u200b"), "Samgnp.exe");
    assert.equal(tidyName("e\u0301\u0301\u0301\u0301\u0301x"), "\u00e9\u0301x");
    assert.equal(tidyName("   \n\t "), "Rider");
    assert.equal(tidyName(undefined), "Rider");
    assert.ok(tidyName("x".repeat(500)).length <= 16);
});

test("playback follows the line and the ground, and ends where the run did", async () => {
    const a = ride(30), b = await decodeRun(await encodeRun(a));
    const ground = (x, z) => -SLOPE_GRADE * z;
    const p = new Playback(b);
    for (let i = 0; i < a.n; i++) {
        const s = p.at(i / RATE, ground);
        assert.ok(Math.hypot(s.x - a.x[i], s.z - a.z[i]) < 0.1, `sample ${i}`);
        assert.ok(s.y >= ground(s.x, s.z) - 1e-9);
        assert.ok(Math.abs(s.y - ground(s.x, s.z) - (a.flags[i] & F_GROUND ? 0 : a.relief[i])) < 0.5, `height at ${i}`);
    }
    const end = p.at(1e9, ground);
    assert.ok(Number.isFinite(end.x + end.y + end.z));
    assert.equal(p.pointsAt(1e9), b.score);
    p.reset();
    assert.ok(Math.abs(p.at(0, ground).x - a.x[0]) < 0.1);
});

test("ground that is not known yet leaves no height, and an air keeps its own", async () => {
    const b = await decodeRun(await encodeRun(ride(30)));
    const p = new Playback(b);
    assert.ok(Number.isNaN(p.at(2, () => NaN).y));
    const i = b.flags.findIndex((f, k) => !(f & F_GROUND) && !(b.flags[k + 1] & F_GROUND));
    assert.ok(Number.isFinite(p.at((i + 0.5) / RATE, () => NaN).y));
});
