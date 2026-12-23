import { test } from "node:test";
import assert from "node:assert/strict";
import { sampleWeather } from "./weather.js";

test("weather is spatial and independent of sampling order or frame rate", () => {
    const reference = sampleWeather({}, 40, 1180, 0.18, 7);
    for (const hz of [30, 60, 144]) {
        const state = {};
        for (let t = 0; t < 5; t += 1 / hz) sampleWeather(state, 40, 400 + t * 156, 0.18, 7);
        sampleWeather(state, 40, 1180, 0.18, 7);
        assert.deepEqual(state, reference);
    }
});

test("heavy snowfall brings overcast, dimmed sun and stronger haze; off stays off", () => {
    const clear = sampleWeather({}, 0, 60, 0.18, 7);
    const heavy = sampleWeather({}, 0, 60, 1, 7);
    const off = sampleWeather({}, 0, 1180, 0, 7);
    assert.equal(clear.storm, 0);
    assert.equal(heavy.storm, 1);
    assert.ok(heavy.sunScale < clear.sunScale && heavy.fogScale > clear.fogScale);
    assert.equal(off.storm, 0);
    assert.equal(off.snowfall, 0);
});

test("storm fronts stay continuous across bands and preserve distinct seeds", () => {
    let previous = sampleWeather({}, 0, -1, .18, 7).storm;
    for (let z = 0; z <= 6500; z++) {
        const now = sampleWeather({}, 0, z, .18, 7).storm;
        assert.ok(Math.abs(now - previous) < .01, `front jumps at ${z}`);
        previous = now;
    }
    assert.notEqual(sampleWeather({}, 0, 900, .18, 7).storm, sampleWeather({}, 0, 900, .18, 8).storm);
});
