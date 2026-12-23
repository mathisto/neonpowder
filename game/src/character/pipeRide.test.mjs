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

    test("the floor gives the same small ollie as open snow at " + hz, () => {
        const c = rider(0,0,45,0);
        c.facing=0;
        button(0,1);
        for (let k=0; k<hz; k++) step(c,h);
        button(0,0);
        step(c,h);
        assert.equal(c.airGravity,9.81);
        for (let k=0; k<hz && !c.grounded; k++) step(c,h);
        assert.ok(c.report.height > .54 && c.report.height < .57);
        assert.equal(c.pipeRide.active,true);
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
    for (const hz of [30, 60, 144]) for (const glide of [false, true]) {
        const c = rider(0, 0, 26);
        c.realGlide = glide;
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

for (const hz of [30, 60, 144]) {
    test("release from a pipe hollow, shallow exit or reversed tuck at " + hz + " Hz", () => {
        for (const [z, grade, yaw, tuck] of [
            [92, 0.12, Math.PI / 2, false], // run-out rises faster than the local grade
            [45, 0, Math.PI / 2, false],   // straight across a flat hollow
            [45, 0.27, Math.PI, true],     // looking uphill, held trigger cancels gravity
            [45, 0.04, Math.PI, false],    // cruise cancels the remaining pull
        ]) {
            const c = rider(0, 0, z, grade);
            c.facing = yaw;
            if (tuck) button(7, 1);
            for (let k = 0; k < hz * 3; k++) step(c, 1 / hz);
            assert.ok(c.position.z - z > 3, JSON.stringify({ z, grade, yaw, tuck, at: c.position.z }));
            assert.ok(c.velocity.z > 1);
            assert.equal(c.pipeRide.airs, 0);
        }
    });
    test("a held brake keeps the rider stopped on a flat floor at " + hz + " Hz", () => {
        const c = rider(0, 0, 45, 0);
        c.facing = 0;
        button(6, 1);
        for (let k = 0; k < hz * 3; k++) step(c, 1 / hz);
        assert.equal(c.position.z, 45);
    });
}

test("the board and boots share the loaded edge across a sloping pipe", async () => {
    const { Figure, B_FOOT_L, B_FOOT_R } = await import("./figure.js");
    const { boardAxes } = await import("./stance.js");
    const { Vector3 } = await import("@babylonjs/core/Maths/math.vector");
    for (const x of [0, -6.5, 6.5, 8.5]) for (const yaw of [0, 0.45, Math.PI / 2]) {
        const c = rider(x);
        c.facing = yaw;
        const height = c.terrain.heightAt;
        c.terrain.normalAt = (x, z, n) => n.set((height(x - 0.01, z) - height(x + 0.01, z)) / 0.02, 1, 0.27).normalize();
        step(c, 1 / 60);
        c.edge = x < 0 ? -0.27 : 0.27;
        c.trackSink = 0.055;
        const fig = new Figure(c.terrain);
        const pos = c.position.clone();
        for (let i = 0; i < 20; i++) fig.update(1 / 60, c);
        assert.ok(c.position.equals(pos));
        const lift = -fig.sink - 0.06, a = boardAxes(c);
        const at = (u, v, w) => {
            const point = c.position.add(c.boardNormal.scale(lift));
            point.addInPlace(Vector3.FromArray(a).scale(u));
            point.addInPlace(Vector3.FromArray(a, 3).scale(v));
            point.addInPlace(Vector3.FromArray(a, 6).scale(w));
            return c.trickActive ? Vector3.TransformNormal(point.subtract(c.trickPivot), c.trickMatrix).add(c.trickPivot) : point;
        };
        let closest = Infinity;
        for (let i = -12; i <= 12; i++) for (const sign of [-1, 1]) {
            const p = at(sign * (0.127 + 0.024 * (i / 12) ** 2), 0, i * 0.05);
            closest = Math.min(closest, p.y - height(p.x, p.z));
        }
        assert.ok(closest > -0.002 && closest < 0.06, JSON.stringify({ x, yaw, lift, closest }));
        for (const [bone, sign] of [[B_FOOT_L, 1], [B_FOOT_R, -1]]) {
            const boot = Vector3.FromArray(fig.world, bone * 16 + 12);
            const pad = at(-0.035 * Math.cos(0.21), 0.1385, sign * (0.25 - 0.035 * Math.sin(0.21)));
            assert.ok(Vector3.Distance(boot, pad) < 0.0001);
        }
    }
});
