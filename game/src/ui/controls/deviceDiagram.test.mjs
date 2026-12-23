import test from "node:test";
import assert from "node:assert/strict";
import { highlightedControls } from "./deviceDiagram.js";

test("device highlight follows remapped primary, alternate and chords", () => {
    const keys = highlightedControls([{ type: "key", codes: ["ControlLeft", "KeyH"] }, { type: "mouse", button: 4 }]);
    assert.deepEqual([...keys].sort(), ["ControlLeft", "KeyH", "mouse4"]);
    assert.equal(keys.has("KeyA"), false);
});
test("controller stick clicks, chords and trigger manuals identify physical controls", () => {
    assert.deepEqual([...highlightedControls([{ type: "pad", label: "L3 + R3" }])].sort(), ["LS", "RS"]);
    assert.deepEqual([...highlightedControls([{ type: "pad", label: "RT fully squeezed + left stick" }])].sort(), ["LS", "RT"]);
    assert.deepEqual([...highlightedControls([{ type: "pad", label: "LB + RB" }])].sort(), ["LB", "RB"]);
});
