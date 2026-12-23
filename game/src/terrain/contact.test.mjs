import assert from "node:assert/strict";
import test from "node:test";
import { powderDepth } from "./drifts.js";
import { cutTrack, ImpactBowls } from "./contact.js";

function section({ yaw = 0, lean = 0, load = 0, packed = false, scale = 1, dx = 0, dz = 1, body = false } = {}) {
    let result;
    const field = { texel: 80 / 2048, stroke: (...values) => { result = values; } };
    cutTrack(field, 0, 0, dx, dz, yaw, lean, load, packed, scale, 1, false, body);
    return result;
}

test("straight passes share endpoints and pressure across headings and cadences", () => {
    for (const yaw of [0, Math.PI / 4, Math.PI / 2]) {
        for (const hz of [30, 60, 144]) {
            const dx = Math.sin(yaw) * 30 / hz, dz = Math.cos(yaw) * 30 / hz;
            const [, , x, z, width, depth] = section({ yaw, dx, dz });
            assert.equal(x, dx);
            assert.equal(z, dz);
            assert.ok(Math.abs(width - 0.205) < 1e-6);
            assert.ok(Math.abs(depth - (0.073 + 0.031 * powderDepth(x, z)) * 0.52) < 1e-6);
        }
    }
});

test("the wind deposit varies across a slope without seams or changes to packed tracks", () => {
    let min = 1, max = 0, peakStep = 0;
    for (let z = -160; z <= 160; z += 2) {
        for (let x = -80; x <= 80; x += 2) {
            const powder = powderDepth(x, z);
            assert.ok(powder >= 0 && powder <= 1);
            min = Math.min(min, powder);
            max = Math.max(max, powder);
            peakStep = Math.max(peakStep, Math.abs(powder - powderDepth(x + 0.01, z)));
            if (x % 20 || z % 32) continue;
            const sample = packed => cutTrack({ texel: 0.04, stroke() {} },
                x, z - 1, x, z, 0, 0, 0, packed, 1);
            assert.equal(sample(true), 0.024 * 0.52);
            assert.equal(sample(false), (0.073 + 0.031 * powder) * 0.52);
        }
    }
    assert.ok(min < 0.05 && max > 0.95);
    assert.ok(peakStep < 0.004);
});

test("loaded edge, skid, landing and body leave different sections", () => {
    const flat = section(), edge = section({ lean: 1 }), skid = section({ dx: 1 });
    assert.ok(edge[4] < flat[4] && edge[5] > flat[5]);
    assert.ok(edge[8] < 0 && skid[8] > 0 && skid[4] > flat[4]);
    assert.ok(section({ load: 1 })[5] > edge[5]);
    assert.ok(section({ body: true })[4] > flat[4]);
    assert.equal(section({ dz: 0 }), undefined);
    assert.equal(section({ dz: 7 }), undefined);
});

test("hardpack displaces less than powder, the unrolled wall preserves width", () => {
    const hard = section({ packed: true });
    assert.ok(hard[5] < section()[5] && hard[6] < section()[6]);
    const wall = section({ packed: true, scale: 5, dx: 0.2, dz: 0, yaw: Math.PI / 2 });
    assert.ok(Math.abs(wall[4] - hard[4]) < 1e-6);
    assert.equal(wall[9], 5);
});

test("bowls have a raised rim, a smooth boundary, bounded overlap and timed refill", () => {
    const b = new ImpactBowls();
    assert.ok(b.add(3, 4, 2, 0.25));
    assert.equal(b.height(3, 4), -0.25);
    assert.ok(b.height(4.5, 4) > 0);
    assert.equal(b.height(5, 4), 0);
    assert.ok(b.height(4.9999, 4) < 1e-7);
    assert.equal(b.add(4, 4), false);
    b.update(22);
    assert.equal(b.height(3, 4), -0.125);
    for (let i = 1; i < 8; i++) assert.ok(b.add(3 + i * 6, 4));
    assert.equal(b.add(200, 4), false);
    b.update(2);
    assert.equal(b.count, 7);
    assert.equal(b.height(3, 4), 0);
    assert.ok(b.height(45, 4) < 0);
    b.update(23);
    assert.equal(b.count, 0);
});
