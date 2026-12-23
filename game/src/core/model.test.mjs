import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync, gunzipSync } from "node:zlib";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../../public/models");
const src = readFileSync(new URL("./model.js", import.meta.url), "utf8").replace(/^import .*$/gm, "");
const { parseModel, unpackModel } = await import("data:text/javascript," + encodeURIComponent(src));

test("every model file reads, faces outward and stays in range", async () => {
    for (const f of (existsSync(dir) ? readdirSync(dir) : []).filter((n) => n.endsWith(".npm"))) {
        const b = readFileSync(join(dir, f));
        const m = parseModel(await unpackModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
        for (const [name, p] of Object.entries(m.parts)) {
            const n = p.position.length / 3, at = `${f} ${name}`;
            assert.ok(p.index.length % 3 === 0 && p.index.every((i) => i < n), `${at}: indices`);
            for (const [k, v] of Object.entries(p)) if (k !== "index") assert.ok(v.length % n === 0 && v.every(Number.isFinite), `${at}: ${k}`);
            // Babylon's winding: the face normal as it computes it agrees with the stored ones.
            let agree = 0;
            const P = p.position, N = p.normal;
            for (let i = 0; i < p.index.length; i += 3) {
                const [a, b, c] = [p.index[i] * 3, p.index[i + 1] * 3, p.index[i + 2] * 3];
                const u = [0, 1, 2].map((k) => P[a + k] - P[b + k]), v = [0, 1, 2].map((k) => P[c + k] - P[b + k]);
                const f3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
                agree += f3[0] * N[a] + f3[1] * N[a + 1] + f3[2] * N[a + 2] > 0 ? 1 : 0;
            }
            assert.ok(agree > 0.97 * p.index.length / 3, `${at}: ${agree} of ${p.index.length / 3} triangles face outward`);
        }
    }
});

test("compressed and raw model envelopes preserve every source byte and parsed stream", async () => {
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".npm"))) {
        const stored = readFileSync(join(dir, f));
        const raw = stored.subarray(0, 4).toString() === "NPMZ" ? gunzipSync(stored.subarray(4)) : stored;
        const wrapped = Buffer.concat([Buffer.from("NPMZ"), gzipSync(raw, { mtime: 0 })]);
        const decoded = await unpackModel(wrapped.buffer.slice(wrapped.byteOffset, wrapped.byteOffset + wrapped.length));
        assert.deepEqual(Buffer.from(decoded), raw, f);
        assert.deepEqual(parseModel(decoded), parseModel(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), f);
        const plain = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
        assert.equal(await unpackModel(plain), plain, "raw development exports need no copy");
    }
});

test("truncated compressed models reject rather than silently returning partial geometry", async () => {
    const truncated = Buffer.concat([Buffer.from("NPMZ"), gzipSync(Buffer.from("NPM1"))]).subarray(0, 12);
    await assert.rejects(unpackModel(truncated.buffer.slice(truncated.byteOffset, truncated.byteOffset + truncated.length)));
});
