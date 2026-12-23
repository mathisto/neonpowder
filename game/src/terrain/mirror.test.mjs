import { registerHooks } from "node:module";
import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";

registerHooks({
    resolve(spec, context, next) {
        return next(spec.startsWith("@babylonjs/") && !spec.endsWith(".js") ? spec + ".js" : spec.replace(/\?raw$/, ""), context);
    },
    load(url, context, next) {
        return url.endsWith(".wgsl") ? { format: "module", source: "export default '';", shortCircuit: true } : next(url, context);
    },
});
const { Heightfield } = await import("./heightfield.js");
const { Park, kickerHeight, CELL_X, CELL_Z, cellFeatures } = await import("./park.js");

function fixture(x, z, stride) {
    const hf = Object.create(Heightfield.prototype);
    Object.assign(hf, {
        park: new Park(), texelWorld: 0.5, origin: { x: x - 1024, y: z - 704 },
        cpuVersion: 0, cpuOrigin: { set(a,b) { this.x = a; this.y = b; } },
        heightTex: {
            async readPixels(face, mip, buffer, flush, convert, tx, tz, width, height) {
                const raw = new Float32Array(width * height * stride);
                for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
                    raw[(j * width + i) * stride] = ((tx+i) * 17 % 131 - (tz+j) * 11 % 257) / 13;
                }
                return raw;
            },
        },
    });
    return hf;
}
const digest = hf => createHash("sha256").update(hf.heightCPU)
    .update(JSON.stringify([hf.minHeight, hf.maxHeight, hf.minRelief, hf.maxRelief])).digest("hex");

// Golden outputs of ce12fda's whole-window routine, including its
// inclusive pipe-cell edges and relief bounds. No approximate tolerance.
for (const [x,z,stride,expected] of [
    [0,0,2,"74ebb6e2ec1af6bf0604557f647328961646862f4fa97e3f6d280d3116649063"],
    [43.5,480,1,"672a23f76f79263946ac4cd78a933c302b18962c00a9e6545cdbb10175f5a594"],
    [-124.5,-187.5,4,"6a59ff38bafcb7a72d2ef120d5aebf548ae13bdcd6996351db687b02b62e7f0f"],
]) test("whole and striped mirror match prior grounding at " + [x,z], async () => {
    const hf = fixture(x,z,stride);
    await hf._readback(x,z);
    assert.equal(digest(hf), expected);
    const old = hf.heightCPU;
    hf._busy = true;
    const done = hf._readback(x,z,true);
    for (let strip = 1; strip < 32; strip++) {
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(hf.heightCPU, old);
        assert.equal(hf.cpuVersion, 1);
        hf.follow(x,z);
    }
    await done;
    assert.equal(hf.cpuVersion, 2);
    assert.equal(digest(hf), expected);
});

test("shrinking landing preview accelerates the pending read without partial publication", async () => {
    const hf = fixture(0,0,2);
    await hf._readback(0,0);
    const old = hf.heightCPU, expected = digest(hf), rows = [];
    const read = hf.heightTex.readPixels;
    hf.heightTex.readPixels = (...args) => {
        rows.push(args.at(-1));
        return read(...args);
    };
    hf._busy = true;
    const done = hf._readback(0,0,true);
    for (const z of [170,225,260]) {
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(hf.heightCPU, old);
        assert.equal(hf.cpuVersion, 1);
        hf.follow(0,z);
    }
    await done;
    assert.deepEqual(rows, [64,64,512,1408]);
    assert.equal(hf.cpuVersion, 2);
    assert.equal(digest(hf), expected);
});

test("cached kicker bounds preserve rotated ramps and live replacements", () => {
    const park = new Park();
    for (let z = -530; z < 1200; z += 3.75) for (let x = -170; x < 170; x += 1.25) {
        const a = Math.floor(x/CELL_X), b = Math.floor(z/CELL_Z);
        let h = 0;
        for (let j = b-1; j <= b+1; j++) for (let i = a-1; i <= a+1; i++)
            for (const k of cellFeatures(i,j)) h = Math.max(h, kickerHeight(k,x,z));
        assert.equal(park.kickerHeight(x,z), h);
    }
    const k = {x:0,z:0,yaw:0,L:4,W:4,H:2};
    const before = park.kickerHeight(0,4);
    park.setBuilt([k]);
    assert.equal(park.kickerHeight(0,4), 2);
    park.setBuilt([]);
    assert.equal(park.kickerHeight(0,4), before);
});
