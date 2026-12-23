import { test } from "node:test";
import assert from "node:assert/strict";
import { beats, judge } from "./moments.js";

const catchMark = { kind: "kill", weight: 2.5 };
const fall = { kind: "bail", weight: 1.3 };
const gap = { kind: "gap", weight: 1.1 };

test("a recorded ride achievement outranks the catch and crash, even below prompt weight", () => {
    for (const kind of ["land", "gap", "rail"]) {
        const achievement = { kind, weight: 0.45 };
        assert.ok(beats(achievement, catchMark));
        assert.ok(!beats(catchMark, achievement));
        assert.ok(!beats(fall, achievement));
        assert.ok(beats(gap, achievement));
    }
    assert.ok(beats(catchMark, fall));
    assert.ok(!beats(gap, gap));
    assert.ok(!beats({kind:"land", weight:0.15}, catchMark));
});

test("the Drifthound wins only as fallback within one frame", () => {
    const land = { kind: "land", grade: "clean", points: 1300, name: "Backflip" };
    const hit = { kind: "bail", crash: true, name: "Drifthound" };
    for (const events of [[land,hit], [hit,land]]) {
        assert.equal(judge(events, {}, {}, true).title, "Backflip");
    }
    assert.equal(judge([hit], {}, {}, true).kind, "kill");
    assert.equal(judge([hit,{ ...land, points:10 }], {}, {}, true).kind, "kill");
});
