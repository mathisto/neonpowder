import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
    resolve(s, context, next) {
        return next(s.startsWith("@babylonjs/") && !s.endsWith(".js") ? s + ".js" : s, context);
    },
    load(url, context, next) {
        return url.includes(".wgsl") ? { format: "module", shortCircuit: true, source: 'export default ""' } : next(url, context);
    },
});
const { Figure } = await import("./figure.js");
const { CharacterController } = await import("./controller.js");
const { newControls } = await import("../npc/brain.js");
const { Puppet, stateFromController, newPuppetState } = await import("../npc/crowd.js");
const terrain = {
    heightAt: (x, z) => -0.27 * z + 0.035 * Math.sin(x * 2),
    normalAt: (x, z, n) => n.set(-0.07 * Math.cos(x * 2), 1, 0.27).normalize(),
};
const rig = { chaseYaw: 0, addTrauma() {} };

function run(hz, crowd, enabled, side = 0) {
    const ch = new CharacterController(terrain);
    ch.input = newControls();
    ch.velocity.z = ch.speed = 18;
    const npc = crowd ? new Puppet({ _write() {} }, 0, terrain) : null;
    const snapshot = newPuppetState();
    const fig = npc?.figure || new Figure(terrain);
    if (!enabled) fig.crash.begin = () => {};
    const pose = () => npc ? npc.pose(stateFromController(ch, snapshot), 1 / hz) : fig.update(1 / hz, ch);
    for (let k = 0; k < hz / 2; k++) {
        ch.update(1 / hz, rig);
        pose();
    }
    let asymmetry = 0, hipTravel = 0, deepest = Infinity, highest = 0, kick = 0, impulse = 0;
    let rotation = 0, roll = 0;
    const random = Math.random;
    let peakDepth = 0, closest = Infinity, peakAngle = 0, jointError = 0, peakLift = 0;
    try {
        Math.random = () => 0.68;
        ch.crash("tree", side, -Math.sqrt(1 - side * side), rig);
        for (let k = 0; k < hz * 2; k++) {
            ch.update(1 / hz, rig);
            if (!ch.bail) assert.ok(Math.abs(ch.flip) + Math.abs(ch.spin) < 0.001);
            const before = [ch.position.x, ch.position.y, ch.position.z, ch.bail, ch.flip, ch.spin];
            pose();
            assert.deepEqual([ch.position.x, ch.position.y, ch.position.z, ch.bail, ch.flip, ch.spin], before);
            const w = fig.world;
            assert.ok(w.every(Number.isFinite));
            if (ch.bail > 0.38) {
                rotation = Math.max(rotation, Math.abs(ch.flip));
                if (Math.abs(ch.crashRoll) > Math.abs(roll)) roll = ch.crashRoll;
                kick = Math.max(kick, Math.abs(fig.crash.kickZ || 0));
                impulse = Math.max(impulse, Math.abs(fig.crash.jolt || 0));
                const distance = (a, b) => Math.hypot(...[12, 13, 14].map(i => w[16 * a + i] - w[16 * b + i]));
                asymmetry = Math.max(asymmetry, Math.abs(distance(6, 8) - distance(9, 11)));
                const height = Math.hypot(...[12, 13, 14].map(i => w[i] - (w[16 * 14 + i] + w[16 * 17 + i]) / 2));
                deepest = Math.min(deepest, height);
                highest = Math.max(highest, height);
                hipTravel = highest - deepest;
                for (const [bone, t, r] of [[6, 0, 0.1], [9, 0, 0.1], [0, 0, 0.15], [13, 0, 0.089], [16, 0, 0.089], [7, 0, 0.081], [10, 0, 0.081], [4, 0.105, 0.145], [2, 0.06, 0.17], [8, 0.075, 0.075], [11, 0.075, 0.075]]) {
                    const b = bone * 16;
                    const height = terrain.heightAt(w[b + 12] + t * w[b + 4], w[b + 14] + t * w[b + 6]);
                    const gap = w[b + 13] + t * w[b + 5] - height - r;
                    peakDepth = Math.max(peakDepth, -gap);
                    if (ch.bail < 0.85) closest = Math.min(closest, gap);
                }
                peakAngle = Math.max(peakAngle, ...fig.crash.angle.map(Math.abs));
                peakLift = Math.max(peakLift, Math.abs((npc?.motion || ch).crashLift));
            }
            for (const [bone, length] of [[6, 0.28], [7, 0.26], [9, 0.28], [10, 0.26], [12, 0.44], [13, 0.37], [15, 0.44], [16, 0.37]]) {
                const p = bone * 16 + 12;
                const d = Math.hypot(w[p + 16] - w[p], w[p + 17] - w[p + 1], w[p + 18] - w[p + 2]);
                jointError = Math.max(jointError, Math.abs(length - d));
            }
        }
    } finally { Math.random = random; }
    assert.equal(fig.crash.active, false);
    assert.equal((npc?.motion || ch).crashLift, 0);
    return { peakDepth, closest, peakAngle, peakLift, jointError, asymmetry, hipTravel, kick, impulse, rotation, roll };
}

for (const crowd of [false, true]) for (const hz of [30, 60, 144]) {
    test((crowd ? "crowd" : "player") + " collision at " + hz + " Hz keeps the rig intact and releases control", () => {
        const base = run(hz, crowd, false), actual = run(hz, crowd, true);
        if (process.env.VERBOSE) console.log({ crowd, hz, base, actual });
        assert.ok(actual.peakAngle > 0.12);
        assert.ok(Math.abs(actual.rotation - 5.75) < 0.04);
        assert.ok(actual.jointError < 0.004);
        assert.ok(actual.peakDepth < 0.002);
        assert.ok(actual.kick > 3 && actual.impulse > 1);
        assert.ok(actual.asymmetry > base.asymmetry + 0.1);
        assert.ok(actual.hipTravel > 0.2);
        assert.ok(Math.abs(actual.closest) < Math.abs(base.closest));
        assert.ok(Math.abs(actual.closest) < 0.002);
    });
}

for (const crowd of [false, true]) {
    test((crowd ? "crowd" : "player") + " glancing blows roll onto opposite hips without a forward somersault", () => {
        const rotations = [];
        for (const side of [-1, 1]) for (const hz of [30, 60, 144]) {
            const fall = run(hz, crowd, true, side);
            if (process.env.VERBOSE) console.log({ crowd, side, hz, fall });
            assert.ok(side * fall.roll < -1);
            assert.ok(fall.rotation < Math.PI / 2);
            assert.ok(fall.peakDepth < 0.002);
            assert.ok(fall.jointError < 0.004);
            rotations.push(fall.rotation);
        }
        assert.ok(Math.max(...rotations) - Math.min(...rotations) < 0.08);
    });
}
