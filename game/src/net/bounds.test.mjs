import assert from "node:assert/strict";
import { test } from "node:test";
import { outfitRgb, unpackState } from "./protocol.js";

test("a snapshot's numbers stay where a rider can be", () => {
    const s = unpackState({ p: [0, 1e300, 1e300], v: [-1e9, 0, 5], f: 1e300, sp: -1e300, b: 1e12, g1: 9 });
    assert.deepEqual([s.y, s.z, s.vx, s.vz, s.facing, s.spin, s.bail, s.grab01], [1e6, 1e6, -200, 5, 1000, -1000, 60, 1]);
    const ok = unpackState({ p: [12.5, -80, 4000], v: [1, 2, 33], f: 3.1 });
    assert.deepEqual([ok.x, ok.y, ok.z, ok.vz, ok.facing, ok.ny], [12.5, -80, 4000, 33, 3.1, 1]);
});

test("a color must be text", () => {
    for (const c of [["#abcdef"], { toString: () => "#abcdef" }, "#abcdef", 7, null]) {
        assert.ok(outfitRgb(c).every((v) => v >= 0 && v <= 1), String(c));
    }
});
