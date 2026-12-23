import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";

registerHooks({
    resolve(spec, context, next) {
        return next(spec.startsWith("@babylonjs/") && !spec.endsWith(".js") ? spec + ".js" : spec, context);
    },
});
const { parseModel, unpackModel } = await import("../../core/model.js");
const file = await readFile(new URL("../../../public/models/cat.npm", import.meta.url));
const { parts } = parseModel(await unpackModel(file));

// At the widest middle of each deck a vertical ray must pass through
// two faces of a plate, never a single folded sheet or a vanishing sliver.
function deckHits({ position: p, index, kind }, x, z) {
    const heights = [];
    for (let i = 0; i < index.length; i += 3) {
        // The grip plates are the only kind 18 faces in this export.
        if (kind[index[i] * 2] !== 18) continue;
        const a = 3 * index[i], b = 3 * index[i + 1], c = 3 * index[i + 2];
        const abx = p[b] - p[a], abz = p[b+2] - p[a+2], acx = p[c] - p[a], acz = p[c+2] - p[a+2];
        const det = abx * acz - abz * acx;
        if (Math.abs(det) < 1e-8) continue;
        const dx = x - p[a], dz = z - p[a+2];
        const u = (dx * acz - dz * acx) / det, v = (dz * abx - dx * abz) / det;
        if (u >= 0 && v >= 0 && u+v <= 1) heights.push(p[a+1] * (1-u-v) + p[b+1] * u + p[c+1] * v);
    }
    return heights.sort((a,b) => a-b);
}
test("both snowcat ramps retain plate thickness and tread height across detail levels", () => {
    for (const x of [-1.2,-0.27,0.41,1.1]) for (const sign of [-1,1]) for (const d of [3.2,3.7,4.2,4.7,5.2,5.7]) {
        const z = sign > 0 ? d : -d-0.3;
        const near = deckHits(parts.body0,x,z);
        for (const part of [parts.body0,parts.body1,parts.body2]) {
            const h = deckHits(part,x,z);
            assert.equal(h.length,2);
            assert.ok(h[1] - h[0] > 0.03);
            assert.ok(Math.abs(h[1] - near[1]) < 0.001);
        }
    }
});
