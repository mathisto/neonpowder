import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Only the CPU model is needed here. Babylon imports normally resolve in Vite.
registerHooks({
    resolve(s, context, next) {
        return next(s.startsWith("@babylonjs/") && !s.endsWith(".js") ? s + ".js" : s, context);
    },
    load(url, context, next) {
        return url.includes(".wgsl") ? { format: "module", shortCircuit: true, source: 'export default ""' } : next(url, context);
    },
});
const { CharacterController } = await import("./controller.js");
const { Park, CELL_X, PIPE_LIP, pipeHeight, pipeCell, pipeEnvelope } = await import("../terrain/park.js");
const { input, endFrame, pollInput, setInputContext, flushInput } = await import("../core/input.js");
const { setTransferControl } = await import("../core/bindings.js");

const pad = { index: 0, id: "test", connected: true, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
Object.defineProperty(globalThis, "navigator", { value: { getGamepads: () => [pad] }, configurable: true });
const button = (id, value) => { pad.buttons[id] = { pressed: value > 0.5, value }; };
let i = 0;
while (!pipeCell(i, 0) || pipeCell(i, 1)) i++;
const center = (i + 0.5) * CELL_X;
const rig = { chaseYaw: 0, addTrauma() {} };
const park = new Park();
function rider(x = 0, speed = 0, z = 45, grade = 0.27) {
    const terrain = {
        heightAt: (x, z) => pipeHeight(x, z) - grade * z,
        normalAt: (x, z, n) => n.set(0, 1, 0),
    };
    const c = new CharacterController(terrain);
    c.park = park;
    c.facing = Math.sign(speed || 1) * Math.PI / 2;
    c.velocity.x = speed;
    c.position.set(center + x, terrain.heightAt(center + x, z), z);
    pad.axes.fill(0);
    pad.buttons.forEach((_, i) => button(i, 0));
    flushInput();
    step(c, 0);
    return c;
}
function step(c, h) {
    setInputContext(c.grounded ? "ground" : "air");
    pollInput(c.pipeRide.climbing);
    c.update(h, rig);
    endFrame();
}
for (const hz of [30, 60, 144]) {
    const h = 1 / hz;
    test("pipe run-out at " + hz + " Hz", () => {
        for (const z of [78, 92, 98]) for (const grade of [0.27, 0.18]) for (const yaw of [0, Math.PI / 2]) {
            const c = rider(0, 0, z, grade);
            c.facing = yaw;
            for (let k = 0; k < 22 * hz; k++) {
                c.update(h, rig);
                if (!c.pipeRide.active) break;
            }
            assert.ok(!c.pipeRide.active && c.position.z > 110, JSON.stringify({ z, grade, yaw, at: c.position.z }));
        }
    });

    test("one hold gives one release on pipe, rail and open snow at " + hz + " Hz", () => {
        for (const type of ["pipe", "rail", "snow"]) {
            const c = rider();
            if (type !== "pipe") c.park = null;
            if (type === "rail") {
                c.grounded = false;
                c.rail = { dx: 0, dy: 0, dz: 1, length: 500, pointAt: (s, out) => Object.assign(out, { x: center, y: 2, z: s }) };
                c._railDir = 1;
                c._railSpeed = 6;
                c._railTime = c._railStart = c._railS = c.railBal = c._railBalV = 0;
            }
            button(0, 1);
            for (let k = 0; k < hz; k++) {
                step(c, h);
                assert.equal(c.jumped, 0);
            }
            assert.equal(c.charge01, 1);
            button(0, 0);
            step(c, h);
            assert.equal(c.jumped, 1);
            assert.equal(c.pop, 1);
            step(c, h);
            assert.equal(c.jumped, 0);
        }
    });

    test("both walls return, transfer and reject slow exits at " + hz + " Hz", () => {
        for (const sign of [-1, 1]) for (const control of ["down", "up", "shift"]) {
            setTransferControl(control);
            for (const [speed, request, exit] of [[12, false, false], [12, true, true], [3, true, false]]) {
                const c = rider(sign * (PIPE_LIP - (speed > 4 ? 0.6 : 0.05)), sign * speed);
                step(c, h);
                if (request) {
                    if (control === "shift") { button(6, 1); button(7, 1); }
                    else button(control === "down" ? 13 : 12, 1);
                }
                for (let k = 0; k < hz && c.grounded; k++) step(c, h);
                assert.equal(c.launch, exit ? "transfer" : "pipe", JSON.stringify({ sign, speed, request, control }));
                for (let k = 0; k < hz * 3 && !c.grounded; k++) step(c, h);
                assert.equal(c.grounded, true);
                assert.equal(c.pipeRide.active, !exit);
                if (exit) assert.ok(sign * (c.position.x - center) > PIPE_LIP + 1);
                assert.equal(c.bail, 0);
            }
        }
        setTransferControl("down");
    });

    test("tuck release on lower transition pays one controlled pump at " + hz + " Hz", () => {
        const c = rider(8, -6);
        button(7, 0.7);
        while (c.position.x - center > 6.1) step(c, h);
        assert.ok(c.pipeRide.pumpReady);
        const before = Math.abs(c.pipeRide.vs);
        button(7, 0);
        step(c, h);
        assert.ok(Math.abs(c.pipeRide.vs) - before > 0.8);
        assert.equal(c.pipeRide.pumpReady, false);
        button(7, 1);
        step(c, h);
        assert.equal(c.pipeRide.pumpReady, false);
    });
}
test("held opposing controls and a partial squeeze do not start a flip", () => {
    for (const v of [0.34, 1]) {
        const c = rider(PIPE_LIP - 0.02, 12);
        button(7, v);
        pad.axes[1] = v === 1 ? 1 : 0;
        step(c, 1 / 60);
        assert.equal(c.launch, "pipe");
        button(7, 1);
        pad.axes[1] = 0;
        for (let i = 0; i < 15; i++) step(c, 1 / 60);
        assert.equal(c.flip, 0);
        button(7, 0);
        step(c, 1 / 60);
        button(7, 1);
        step(c, 1 / 60);
        assert.ok(c.flip < 0);
    }
});
test("a pause cancels an armed charge and transfer", () => {
    const c = rider(6, 12);
    step(c, 1 / 60);
    button(0, 1);
    button(13, 1);
    step(c, 1 / 60);
    assert.equal(c.pipeRide.transferSide, 1);
    assert.ok(c._armed);
    flushInput();
    step(c, 0);
    step(c, 1 / 60);
    assert.equal(c.pipeRide.transferSide, 0);
    assert.equal(c._armed, false);
    assert.equal(c.jumped, 0);
});
test("a hop from rest follows the nose and opposes rollback, never brake", () => {
    const c = rider();
    c.pushHop(0.95);
    assert.equal(c.velocity.x, 0.95);
    c.velocity.x = -1;
    c.pushHop(0.95);
    assert.ok(c.velocity.x > -0.1);
    input.brake = 1;
    const x = c.velocity.x;
    c.pushHop(0.95);
    assert.equal(c.velocity.x, x);
    input.brake = 0;
});
test("joined cells keep full depth and exit peak rise stays below .153", () => {
    let j = 0;
    while (!pipeCell(j, 0) || !pipeCell(j, 1)) j++;
    assert.equal(pipeEnvelope(j, 0, 119.99), 1);
    assert.equal(pipeEnvelope(j, 1, 120.01), 1);
    for (let z = 80; z < 114; z += 0.1) {
        const grade = (pipeHeight(center, z + 0.01) - pipeHeight(center, z)) / 0.01;
        assert.ok(grade >= 0 && grade < 0.153);
    }
});

test("backward camera follows motion through switch and holds through a stop", () => {
    const c = rider();
    c.park = null;
    c.facing = Math.PI;
    c.switch = true;
    c.velocity.set(0, 0, 5);
    step(c, 1 / 60);
    assert.ok(Math.cos(rig.followHeading) > 0.99);
    c.velocity.z = 0;
    step(c, 1 / 60);
    assert.ok(Math.cos(rig.followHeading) > 0.99);
    c.velocity.z = -4;
    step(c, 1 / 60);
    assert.ok(Math.cos(rig.followHeading) < -0.99);
});

test("release of a charged lip hold on the next wall does not pop twice", () => {
    const c = rider(8.6, 12);
    button(0, 1);
    let jumps = 0;
    for (let n = 0; n < 180; n++) {
        step(c, 1 / 60);
        jumps += c.jumped;
        if (c.pipeRide.airs && c.grounded) break;
    }
    assert.equal(c.grounded, true);
    assert.equal(jumps, 1);
    step(c, 1 / 60);
    button(0, 0);
    step(c, 1 / 60);
    assert.equal(c.jumped, 0);
    assert.equal(c._armed, false);
});

test("stalled rider recovers by turning downhill then across at each step rate", () => {
    for (const hz of [30, 60, 144]) {
        const c = rider(0, 0, 26);
        const a = c.pipeRide;
        for (let k = 0; k < hz * 6; k++) step(c, 1 / hz);
        assert.ok(a.slowTime > 0.4 && a.airs === 0);
        for (let k = 0; k < hz * 6 && a.airs === 0; k++) {
            pad.axes[0] = c.facing > 0.4 || (c.velocity.z > 10 && c.facing > -1.12) ? -1 : 0;
            step(c, 1 / hz);
        }
        assert.ok(a.airs > 0, String(hz));
    }
});
