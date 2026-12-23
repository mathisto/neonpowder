import test from "node:test";
import assert from "node:assert/strict";
import { SnowWear } from "./snowWear.js";
import { B_CHEST, B_HAND_R, B_FORE_L } from "./figure.js";

function ride() {
    const snow = new SnowWear();
    const ch = { speed: 22, carve: 1, grounded: true, landImpact: 0, velocity: { x: 0, z: 22 } };
    const fig = { joint: new Float32Array(54), world: new Float32Array(288), crash: { active: false, load: new Float32Array(18) } };
    fig.joint[B_HAND_R * 3 + 1] = 0.5;
    const weather = { windScale: 1, snowfall: 0 };
    const step = (hz, spray) => {
        for (let i = 0; i < hz; i++) snow.update(1 / hz, ch, fig, weather, spray);
        return snow.pos;
    };
    return { snow, ch, fig, weather, step };
}

test("powder reaches cuffs and the low arm, equally at 30, 60 and 144 Hz", () => {
    const a = ride().step(30);
    assert.ok(a[0] > a[2] && a[2] > a[3] && a[3] === 0);
    for (const fps of [60, 144]) {
        const b = ride().step(fps);
        a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-6));
    }
    const packed = ride();
    packed.ch.surface = "track";
    assert.ok(packed.step(60)[0] < a[0] * 0.3);
});

test("a wipeout coats the pressed sleeve and the face of the coat in contact", () => {
    const { ch, fig, step } = ride();
    ch.bail = 1;
    fig.crash.active = true;
    fig.crash.load[B_FORE_L] = fig.crash.load[B_CHEST] = 30;
    fig.world[B_CHEST * 16 + 9] = 1;
    const p = step(60);
    assert.ok(p[2] > 0.8 && p[5] > 0.8);
    assert.equal(p[3] + p[4], 0);
});

test("falling snow settles while stopped, then sheds in flight without new board spray", () => {
    const { ch, weather, step } = ride();
    ch.speed = 0;
    weather.snowfall = 1;
    const dust = step(60)[8];
    ch.speed = 25;
    ch.grounded = false;
    weather.snowfall = 0;
    const p = step(60);
    assert.ok(dust > p[8] && p[8] > 0);
    assert.equal(p[0], 0);
});

test("a landing sheds a capped puff, paused frames leave both pose buffers alone, respawn clears all", () => {
    const { ch, fig, weather, snow } = ride();
    let count = 0;
    const spray = { emit() { count++; } };
    snow.pos.fill(1);
    ch.landImpact = 16;
    snow.update(1 / 60, ch, fig, weather, spray);
    assert.ok(snow.pos.every(x => x < 0.7));
    const held = snow.pos.slice();
    snow.update(0, ch, fig, weather, spray);
    assert.equal(count, 4);
    assert.deepEqual(snow.pos, held);
    assert.ok(snow.prev.every(x => x === 1));
    snow.reset();
    assert.ok([snow.pos, snow.prev, snow.pending].every(a => a.every(x => x === 0)));
});
