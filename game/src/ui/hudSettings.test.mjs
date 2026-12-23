import test from "node:test";
import assert from "node:assert/strict";
import { HUD_DEFAULTS, hudSettings, setHudSetting, onHudSettings, validHudValue, attentionPriority } from "./hudSettings.js";

test("quiet defaults require an explicit goal pin and preserve hidden-mode danger", () => {
    assert.equal(HUD_DEFAULTS.preset, "contextual");
    assert.equal(HUD_DEFAULTS.pinnedGoal, "");
    assert.equal(HUD_DEFAULTS.speed, false);
    assert.equal(HUD_DEFAULTS.map, "courses");
    assert.equal(validHudValue("map","always"), "always");
    assert.equal(validHudValue("map",null), "courses");
    assert.equal(HUD_DEFAULTS.danger, true);
});
test("HUD preferences reject malformed data and bound text enlargement", () => {
    assert.equal(validHudValue("preset", "anything"), "contextual");
    assert.equal(validHudValue("textScale", 500), 2);
    assert.equal(validHudValue("textScale", NaN), 1);
    assert.equal(validHudValue("danger", "false"), true);
    assert.equal(validHudValue("pinnedGoal", {}), "");
});
test("preference subscribers unsubscribe and unchanged values do not notify", () => {
    let calls = 0;
    const stop = onHudSettings(() => calls++);
    setHudSetting("preset", "detailed");
    setHudSetting("preset", "detailed");
    assert.equal(calls, 1);
    stop();
    setHudSetting("preset", "contextual");
    assert.equal(calls, 1);
    assert.equal(hudSettings.preset, "contextual");
    assert.equal(setHudSetting("notASetting", true), false);
    assert.equal(setHudSetting("__proto__", {}), false);
});
test("danger and immediate control win simultaneous attention requests", () => {
    assert.equal(attentionPriority({ danger: true, control: true, celebration: true }), "danger");
    assert.equal(attentionPriority({ airborne: true, celebration: true }), "control");
    assert.equal(attentionPriority({ celebration: true }), "celebration");
    assert.equal(attentionPriority(), "riding");
});
