// Every placement rule, on many mountains, on the CPU alone (no GPU, no page):
//   node tools/checks/seeds.mjs [days=60]
//   node tools/checks/seeds.mjs --write 400    make features/daily/seeds.js anew
// Checks the seed-0 mountain against the hash the game shipped with, then the
// daily mountains from today on: the start must be clear, groomed snow, and
// every kind of feature must occur in the first 2 km, within 170 m of the line.
// Run it after changing any placement rule. Making the list anew changes every
// day's mountain, so do that only when mountains on it fail.
import { writeFileSync } from "node:fs";
import { createServer } from "vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const WRITE = process.argv[2] === "--write" ? Number(process.argv[3] || 400) : 0;
const DAYS = Number((!WRITE && process.argv[2]) || 60);
const LEN = 2000, HALF = 170;
/** The rider starts at the origin at 10 m/s: nothing solid in this strip. */
const START = { x: 6, z0: -10, z1: 45 };

/** The placement hash as it was before seeds existed. Do not edit. */
function shippedHash(a, b, c) {
    let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

const server = await createServer({
    root, configFile: false, logLevel: "error", appType: "custom",
    server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] },
});
const load = (p) => server.ssrLoadModule(p);

/** The world's placement code, loaded afresh for one seed. */
async function world(seed) {
    globalThis.location = { search: seed ? "?seed=" + seed.toString(16) : "" };
    server.moduleGraph.invalidateAll();
    const m = {
        seed: await load("/src/core/worldSeed.js"), park: await load("/src/terrain/park.js"),
        groom: await load("/src/terrain/groom.js"), night: await load("/src/world/night.js"),
        slalom: await load("/src/world/slalom.js"), lifts: await load("/src/world/lifts.js"),
        trees: await load("/src/world/trees.js"), tracks: await load("/src/character/oldTracks.js"),
        reserve: await load("/src/world/reserve.js"), place: await load("/src/features/machines/place.js"),
    };
    if (m.seed.WORLD_SEED !== seed >>> 0) throw new Error("the seed was not read");
    const park = new m.park.Park();
    const trees = Object.create(m.trees.Trees.prototype);
    Object.assign(trees, { park, _pylons: new Map(), _runs: new Map(), _hops: new Map(), chunks: new Map() });
    return { ...m, P: park, T: trees };
}

function survey(w) {
    const { cellFeatures, lineCell, pipeCell, CELL_X, CELL_Z } = w.park;
    const bad = [], n = {};
    const add = (k, c = 1) => { n[k] = (n[k] || 0) + c; };
    const inStart = (x, z, r = 0) => Math.abs(x) < START.x + r && z > START.z0 - r && z < START.z1 + r;

    for (let z = START.z0; z <= START.z1; z += 2.5) {
        for (let x = -START.x; x <= START.x; x += 2) {
            if (w.groom.groomSD(x, z) >= 0) bad.push(`not groomed at ${x},${z}`);
            if (w.P.featureHeight(x, z) !== 0) bad.push(`a feature at ${x},${z}`);
            if (w.groom.whaleUnder(x, z)) bad.push(`a whale at ${x},${z}`);
        }
    }
    const i0 = Math.floor(-HALF / CELL_X), i1 = Math.floor(HALF / CELL_X);
    for (let cj = 0; cj < LEN / CELL_Z; cj++) {
        for (let ci = i0; ci <= i1; ci++) {
            if (w.reserve.landmarkCell(ci, cj)) continue;
            if (lineCell(ci, cj)) add(cellFeatures(ci, cj)[0].line);
            else if (pipeCell(ci, cj)) add("halfpipe cell");
            else for (const f of cellFeatures(ci, cj)) if (!f.line) add(f.rail ? "single rail" : "single kicker");
            if (w.slalom.courseAt(ci, cj)) add("slalom");
            if (w.T.runAt(ci, cj)) add("tree run");
            if (w.T.hopAt(ci, cj)) add("tree hop");
            if (w.groom.whaleAt(ci, cj)) add("whale and gun");
        }
    }
    for (const l of w.reserve.landmarksIn(-HALF, 0, HALF, LEN)) add(l.kind);
    for (let k = -3; k <= 3; k++) {
        for (let j = 0; j < LEN / w.lifts.BLOCK; j++) {
            const G = w.place.gondolaAt(k, j, w.P);
            if (!G) continue;
            add("gondola");
            for (const z of G.sites) {
                if (inStart(G.x, z, G.half + 3)) bad.push(`a gondola tower at ${G.x.toFixed(1)},${z.toFixed(1)}`);
                if (w.reserve.reservedAt(G.x, z)) bad.push(`a gondola tower on a landmark at ${G.x.toFixed(1)},${z.toFixed(1)}`);
            }
        }
    }
    for (let k = -3; k <= 3; k++) {
        for (let j = -1; j < LEN / w.lifts.BLOCK; j++) {
            const L = w.lifts.liftAt(k, j, w.P);
            if (!L) continue;
            if (j >= 0) {
                add("lift"); add("cable kicker", L.ramps.length); add("ramp over a lift tower", L.overs.length);
            }
            for (const z of L.sites) if (inStart(L.x, z, L.half + 3)) bad.push(`a lift tower at ${L.x.toFixed(1)},${z.toFixed(1)}`);
        }
    }
    for (let cj = -2; cj < LEN / 70; cj++) {
        for (let ci = -3; ci <= 3; ci++) {
            const p = w.T.pylon(ci, cj);
            if (!p) continue;
            add("light tower");
            if (p.ramp) add("ramp over a light tower");
            if (inStart(p.x, p.z, 1)) bad.push(`a light tower at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
        }
    }
    for (const f of w.P.featuresIn(-60, -120, 60, 120)) {
        const s = w.night.spotFor(f);
        if (inStart(s.x, s.z, 1)) bad.push(`a spotlight tower at ${s.x.toFixed(1)},${s.z.toFixed(1)}`);
    }
    for (const [ci, cj] of [[-1, -1], [0, -1], [-1, 0], [0, 0], [-1, 1], [0, 1]]) {
        const c = w.T._chunk(ci, cj);
        add("tree near the start", c.trees.length);
        for (const t of c.trees) if (inStart(t.x, t.z, 1.5)) bad.push(`a tree at ${t.x.toFixed(1)},${t.z.toFixed(1)}`);
    }
    for (const ci of [-4, -3, 3, 4]) for (let cj = 0; cj < 8; cj++) add("forest tree", w.T._chunk(ci, cj).trees.length);
    return { bad, n };
}

let failed = 0;
try {
    // Seed 0: every value of the hash, on both CPU copies, and the GPU text.
    const z = await world(0);
    for (let i = 0; i < 300000; i++) {
        const a = (Math.imul(i, 7919) % 5000) - 2500, b = (Math.imul(i, 104729) % 9000) - 1000, c = i % 180;
        if (z.park.hash(a, b, c) !== shippedHash(a, b, c)) throw new Error(`seed 0 differs at ${a},${b},${c}`);
        if (z.seed.seededHash(0, a, b, c) !== shippedHash(a, b, c)) throw new Error("seededHash(0) differs");
    }
    if (!z.park.PARK_WGSL.includes("0x9e3779b1u) ^ 0u;") || !z.groom.GROOM_WGSL.includes("0x9e3779b1u) ^ 0u;")) {
        throw new Error("seed 0 is not a no-op on the GPU");
    }
    const base = survey(z);
    console.log("seed 0: hash identical over 300,000 cells;", JSON.stringify(base.n), base.bad.join("; ") || "start clear");

    const kinds = Object.keys(base.n).filter((k) => k !== "tree near the start");
    if (WRITE) {
        const list = [];
        let tried = 0;
        for (; list.length < WRITE; tried++) {
            const seed = z.seed.mixSeed(0x5d41e + tried) >>> 0;
            if (!seed || list.includes(seed)) continue;
            const { bad, n } = survey(await world(seed));
            if (!bad.length && kinds.every((k) => n[k])) list.push(seed);
        }
        const rows = [];
        for (let i = 0; i < list.length; i += 8) rows.push("    " + list.slice(i, i + 8).map((v) => "0x" + v.toString(16).padStart(8, "0")).join(", ") + ",");
        writeFileSync(resolve(root, "src/features/daily/seeds.js"), "/**\n * The daily mountains, one a day in turn (see dates.js). Written and checked by\n"
            + " * tools/checks/seeds.mjs; do not edit by hand.\n */\nexport const SEEDS = [\n" + rows.join("\n") + "\n];\n");
        console.log(`${list.length} mountains written, of ${tried} tried`);
    }
    server.moduleGraph.invalidateAll();
    const { dailySeed, dayOf, dateKey } = await load("/src/features/daily/dates.js");
    const seeds = [];
    for (let d = 0; d < DAYS; d++) seeds.push([dateKey(dayOf() + d), dailySeed(dayOf() + d)]);
    if (new Set(seeds.map((s) => s[1])).size !== seeds.length) throw new Error("two days share a seed");
    const range = Object.fromEntries(kinds.map((k) => [k, [Infinity, 0]]));
    for (const [date, seed] of seeds) {
        const w = await world(seed);
        if (!w.park.PARK_WGSL.includes(w.seed.SEED_WGSL) || !w.groom.GROOM_WGSL.includes(w.seed.SEED_WGSL)) throw new Error("GPU copy lacks the seed");
        if (w.park.hash(3, 4, 5) !== w.seed.seededHash(seed, 3, 4, 5)) throw new Error("the CPU copies disagree");
        const { bad, n } = survey(w);
        const none = kinds.filter((k) => !n[k]);
        for (const k of kinds) range[k] = [Math.min(range[k][0], n[k] || 0), Math.max(range[k][1], n[k] || 0)];
        if (bad.length || none.length) {
            failed++;
            console.log(`${date} ${seed.toString(16)}: ${[...new Set(bad)].slice(0, 4).join("; ")}${none.length ? " none of: " + none.join(", ") : ""}`);
        }
    }
    console.log(`${DAYS} days, least and most of each in ${LEN} m by ${2 * HALF} m:`, JSON.stringify(range));
    console.log(failed ? `${failed} mountains failed` : "every mountain passed");
} finally {
    await server.close();
}
process.exit(failed ? 1 : 0);
