import { test } from "node:test";
import assert from "node:assert/strict";
import { gesturePose, gestureWeight } from "./gestures.js";

const pose = () => ({ hip: [0, .9, 0], feet: [{at:[-.1,.1,0]}, {at:[.1,.1,0]}],
    hands: [{at:[-.045,1.33,.33]}, {at:[.045,1.33,.33]}] });

test("paired clap keeps planted feet and pelvis, without mutating the held pose", () => {
    const p = pose(), before = structuredClone(p), g = gesturePose("jamClap", p);
    assert.equal(g.pose.feet, p.feet);
    assert.equal(g.pose.hip, p.hip);
    assert.ok(g.pose.hands[0].at[0] < p.hands[0].at[0]);
    assert.ok(g.pose.hands[1].at[0] > p.hands[1].at[0]);
    assert.deepEqual(p, before);
    assert.equal(gesturePose("jamFilm", p), null);
    assert.equal(gesturePose("jamLean", p), null);
});

test("one-handed bell gesture leaves the pocket hand still; energy and phase vary the response", () => {
    const p = pose(), g = gesturePose("jamBell", p);
    assert.equal(g.pose.hands[0], p.hands[0]);
    assert.notDeepEqual(g.pose.hands[1].at, p.hands[1].at);
    assert.ok(gestureWeight(.5, .7, 2, 1) > gestureWeight(.5, .7, 2, 0));
    assert.notEqual(gestureWeight(.5, .7, 2, 1), gestureWeight(.5, 1.7, 2, 1));
});
