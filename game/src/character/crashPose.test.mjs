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

function run(hz, crowd, enabled) {
    const ch = new CharacterController(terrain);
    ch.input = newControls();
    ch.velocity.z = ch.speed = 18;
    const npc = crowd ? new Puppet({ _write() {} }, 0, terrain) : null;
    const snapshot = newPuppetState();
    const fig = npc?.figure || new Figure(terrain);
    if (!enabled) fig.crash.step = () => {};
    const pose = () => npc ? npc.pose(stateFromController(ch, snapshot), 1 / hz) : fig.update(1 / hz, ch);
    for (let k = 0; k < hz / 2; k++) {
        ch.update(1 / hz, rig);
        pose();
    }
    const random = Math.random;
    let peakDepth = 0, closest = Infinity, peakAngle = 0, jointError = 0, peakLift = 0;
    try {
        Math.random = () => 0.68;
        ch.crash("tree", 0, -1, rig);
        for (let k = 0; k < hz * 2; k++) {
            ch.update(1 / hz, rig);
            const before = [ch.position.x, ch.position.y, ch.position.z, ch.bail, ch.flip, ch.spin];
            pose();
            assert.deepEqual([ch.position.x, ch.position.y, ch.position.z, ch.bail, ch.flip, ch.spin], before);
            const w = fig.world;
            assert.ok(w.every(Number.isFinite));
            if (ch.bail > 0.38) {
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
    return { peakDepth, closest, peakAngle, peakLift, jointError };
}

for (const crowd of [false, true]) for (const hz of [30, 60, 144]) {
    test((crowd ? "crowd" : "player") + " collision at " + hz + " Hz keeps the rig intact and releases control", () => {
        const base = run(hz, crowd, false), actual = run(hz, crowd, true);
        if (process.env.VERBOSE) console.log({ crowd, hz, base, actual });
        assert.ok(actual.peakAngle > 0.12);
        assert.ok(actual.jointError < 0.004);
        assert.ok(actual.peakDepth < 0.002);
        assert.ok(actual.closest < base.closest);
    });
}
