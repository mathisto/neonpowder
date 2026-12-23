import test from "node:test";
import assert from "node:assert/strict";
import { ACTIONS } from "../../core/actions.js";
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

test("every assigned controller action has a target on the diagram", () => {
    for (const action of ACTIONS) {
        for (const label of Object.values(action.pad)) {
            if (label === "—") continue;
            const active = highlightedControls([{ type: "pad", label }]);
            assert.ok(active.size, action.id + " " + label);
        }
    }
    const chord = highlightedControls([{ type: "pad", label: "X + B + Y / Square + Circle + Triangle" }]);
    assert.deepEqual([...chord].sort(), ["B", "X", "Y"]);
});
