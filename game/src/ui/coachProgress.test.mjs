import test from "node:test";
import assert from "node:assert/strict";
import { demonstratedLessons } from "./coachProgress.js";

test("exposure, falling and ordinary non-air points never demonstrate aerial control", () => {
    assert.deepEqual(demonstratedLessons({ grounded: false, airTime: 3 }, [], "free"), []);
    assert.deepEqual(demonstratedLessons({}, [{ kind: "land", name: "Slalom", points: 600 }], "free"), []);
    assert.deepEqual(demonstratedLessons({ report: { kind: "air", spin: 0, flips: 0, grabs: [] } }, [], "free"), []);
});
test("successful action reports demonstrate lessons without requiring a tip", () => {
    const done = demonstratedLessons({ jumped: 1, perfect: true, report: { kind: "air", grade: "clean", spin: 180 } },
        [{ kind: "bank", count: 2 }, { kind: "land", signature: "Orbit" }], "run", true, true);
    assert.deepEqual(done, ["jump", "perfect", "air", "rail", "chain", "boost", "signature", "run"]);
});
test("failed rotation and a single bank do not complete lessons", () => {
    assert.deepEqual(demonstratedLessons({ report: { kind: "air", grade: "bail", spin: 360 } },
        [{ kind: "bank", count: 1 }], "free"), []);
});
