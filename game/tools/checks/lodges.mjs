// Lodges and billboards on many mountains, on the CPU alone (no GPU, no page):
//   node tools/checks/lodges.mjs [seeds=40]
// For every seed: no lodge or board is on or in the flight of anything, by rules
// written here a second time and not taken from the feature; there are enough of
// them; neighbors have different sponsors; and every tree, lift, gondola, tower,
// slalom, race and park feature is where it was before the feature was asked.
import { createServer } from "vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SEEDS = Number(process.argv[2] || 40);
const LEN = 4800, RUNS = [-1, 0, 1];

const server = await createServer({
    root, configFile: false, logLevel: "error", appType: "custom",
    server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] },
});
const load = (p) => server.ssrLoadModule(p);

async function world(seed, lodges) {
    globalThis.location = { search: seed ? "?seed=" + seed.toString(16) : "" };
    server.moduleGraph.invalidateAll();
    const m = {
        park: await load("/src/terrain/park.js"), groom: await load("/src/terrain/groom.js"), night: await load("/src/world/night.js"),
        slalom: await load("/src/world/slalom.js"), lifts: await load("/src/world/lifts.js"), trees: await load("/src/world/trees.js"),
        reserve: await load("/src/world/reserve.js"), place: await load("/src/features/machines/place.js"),
        race: await load("/src/features/rivals/courses.js"), assign: await load("/src/brands/assign.js"),
        lodges: lodges ? await load("/src/features/lodges/place.js") : null,
    };
    const park = new m.park.Park();
    const trees = Object.create(m.trees.Trees.prototype);
    Object.assign(trees, { park, _pylons: new Map(), _runs: new Map(), _hops: new Map(), chunks: new Map() });
    return { ...m, w: { park, trees } };
}

/** Everything else on the mountain, as text. */
function layout(m) {
    const { park, trees } = m.w, out = [];
    const put = (k, v) => out.push(k + JSON.stringify(v));
    for (const f of park.featuresIn(-450, 0, 450, LEN)) put("f", [f.id, f.x, f.z, f.yaw, f.L, f.W, f.H, f.rail && f.railLen]);
    for (let k = -8; k <= 8; k++) {
        for (let j = 0; j <= LEN / 1000; j++) {
            const L = m.lifts.liftAt(k, j, park), G = m.place.gondolaAt(k, j, park);
            put("l", L && [L.x, L.sites, L.ramps, L.overs]);
            put("g", G && [G.x, G.sites, G.ramps]);
        }
    }
    for (const k of RUNS) for (let j = 0; j < LEN / m.race.BLOCK; j++) put("r", m.race.courseAtBlock(m.w, k, j));
    put("s", m.slalom.coursesIn(-450, 0, 450, LEN));
    put("m", m.reserve.landmarksIn(-450, 0, 450, LEN));
    put("w", m.groom.whalesIn(-450, 0, 450, LEN));
    for (let cj = 0; cj < LEN / 70; cj++) for (let ci = -8; ci <= 8; ci++) put("p", trees.pylon(ci, cj));
    for (let cj = 0; cj < 24; cj++) for (let ci = -5; ci <= 5; ci++) put("t", trees._chunk(ci, cj).trees.map((t) => [t.x, t.z, t.h, t.yaw, t.seed]));
    return out;
}

const dist = (p, x, z) => Math.hypot(p[0] - x, p[1] - z);
/** Points all over a plan, and how far beyond it nothing may be, m. */
function points(s, P) {
    const [x0, x1, z0, z1] = s.kind === "lodge" ? [-P.LODGE.DECK_X, P.LODGE.DECK_X, P.LODGE.DECK_Z, P.LODGE.Z1 + 0.9] : [-P.BOARD.X * s.size, P.BOARD.X * s.size, -0.4, 0.4];
    const out = [], c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
        const x = x0 + ((x1 - x0) * i) / 6, z = z0 + ((z1 - z0) * j) / 6;
        out.push([s.x + x * c + z * n, s.z - x * n + z * c]);
    }
    return out;
}

/** What a site is in the way of. */
function wrong(m, s) {
    const { park, trees } = m.w, bad = new Set(), pts = points(s, m.lodges);
    const pad = 45, x0 = s.x - pad, x1 = s.x + pad, z0 = s.z - pad, z1 = s.z + pad;
    const near = [...park.featuresIn(s.x - 80, s.z - 230, s.x + 80, s.z + 90)];
    const chunk = [];
    for (let cj = Math.floor(z0 / m.CHUNK); cj <= Math.floor(z1 / m.CHUNK); cj++) {
        for (let ci = Math.floor(x0 / m.CHUNK); ci <= Math.floor(x1 / m.CHUNK); ci++) chunk.push(...trees._chunk(ci, cj).trees);
    }
    for (const [x, z] of pts) {
        for (const t of chunk) if (dist([x, z], t.x, t.z) < 1.6) bad.add("a tree");
        for (const f of near) {
            // The first minute's may come nearer the side of a lane: every mountain has them, however full its start.
            const side = s.k === 0 && s.z < 400 ? 3 : 6;
            const dx = x - f.x, dz = z - f.z, sy = Math.sin(f.yaw), cy = Math.cos(f.yaw);
            const u = dx * sy + dz * cy, v = Math.abs(dx * cy - dz * sy), end = f.L + (f.rail ? f.railLen : 0);
            if (u > -50 && u < end && v < f.W / 2 + side) bad.add("a run-in, kicker or rail");
            if (u >= end && u < end + 40 && v < f.W / 2 + side + 0.12 * (u - end)) bad.add("a landing");
            if (!f.rail && !f.pipe && u > 0 && u < f.L + 180 && v < 5) bad.add("a flight");
            const q = m.night.spotFor(f);
            if (dist([x, z], q.x, q.z) < 2) bad.add("a spotlight");
        }
        if (m.park.pipeCell(Math.floor(x / m.park.CELL_X), Math.floor(z / m.park.CELL_Z))) bad.add("a pipe");
        if (m.reserve.reservedAt(x, z)) bad.add("a landmark");
        // The first minute's lodge and boards may stand on the shoulder of a groomed run. Nothing may stand where a snowcat drives.
        const first = s.k === 0 && (s.kind === "lodge" ? s.j === 0 : s.z < 400);
        if (m.groom.groomSD(x, z) < (first ? -9.5 : 1.5)) bad.add("a groomed run");
        for (let ci = Math.floor(x / 34) - 2; ci <= Math.floor(x / 34) + 2; ci++) for (let cb = Math.floor(z / 480) - 1; cb <= Math.floor(z / 480); cb++) {
            for (const q of m.cats(ci, cb)) if (z > q.z0 - 10 && z < q.z1 + 10 && Math.abs(x - m.place.catLine(ci, z)) < 5.5) bad.add("a snowcat's loop");
        }
        if (m.groom.whaleUnder(x, z)) bad.add("a whale");
        if (m.slalom.coursesIn(x - 1, z - 1, x + 1, z + 1).length) bad.add("a slalom");
        if (trees.runsIn(x, z, x + 0.1, z + 0.1).length) bad.add("a tree run");
        if (trees.hopsIn(x, z, x + 0.1, z + 0.1).length) bad.add("a tree hop");
        for (const k of RUNS) if (Math.abs(x - m.trees.pisteCenter(k, z)) < 20) bad.add("the avalanche's path");
        if (Math.abs(x) < 24 && z > -45 && z < 75) bad.add("the start");
        for (let cj = Math.floor((z - 90) / 70); cj <= Math.floor((z + 50) / 70); cj++) for (let ci = Math.floor(x / 56) - 1; ci <= Math.floor(x / 56) + 1; ci++) {
            const p = trees.pylon(ci, cj);
            if (!p) continue;
            if (dist([x, z], p.x, p.z) < 2) bad.add("a light tower");
            if (p.ramp && Math.abs(x - p.x) < 4.5 && z > p.ramp.z - 12 && z < p.z + 60) bad.add("a tower ramp's line");
        }
        const c = Math.round(x / 56);
        for (let k = c - 1; k <= c + 1; k++) for (let j = Math.floor(z / 1000) - 1; j <= Math.floor(z / 1000) + 1; j++) {
            for (const L of [m.lift(k, j), m.gondola(k, j)]) {
                if (L && Math.abs(x - L.x) < L.half + 4 && z > L.sites[0] - 14 && z < L.sites[L.sites.length - 1] + 14) bad.add(L.quad === undefined ? "a gondola" : "a lift");
                for (const r of [...(L?.ramps || []), ...(L?.overs || [])]) if (Math.abs(x - r.x) < 4.5 && z > r.z - 12 && z < r.z + 55) bad.add("a ramp under or over a lift");
            }
        }
        for (const k of RUNS) for (let j = 0; j < LEN / m.race.BLOCK; j++) {
            const r = m.race.courseAtBlock(m.w, k, j);
            if (!r) continue;
            if (Math.abs(x - r.start.x) < 10 && z > r.start.z - 12 && z < r.start.z + 42) bad.add("a race's start");
            for (const g of r.gates) if (Math.abs(x - g.x) < g.half + 2 && Math.abs(z - g.z) < 14) bad.add("a race gate");
        }
    }
    return bad;
}

/** Can a rider at (x, z), looking `way` to the side of straight down the hill, read this board? */
function reads(s, x, z, way) {
    const dx = s.x - x, dz = s.z - z, d = Math.hypot(dx, dz);
    // 6 m of board from 60 m; well inside the picture, which is some 90 degrees wide; and not seen edge on.
    return dz > 8 && d < 60 * s.size && Math.abs(Math.atan2(dx, dz) - way) < 0.62 && (dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw)) / d > 0.75;
}

let failed = 0;
const fail = (seed, text) => { failed++; if (failed < 30) console.log(`${seed.toString(16)}: ${text}`); };
const counts = { met: [], soon: [], first: [], signs: [], kinds: { one: 0, pair: 0, big: 0, low: 0 }, lodges: [], boards: [], ms: 0, worst: 0, asked: 0 };
const brands = new Array(12).fill(0);
try {
    const { mixSeed } = await load("/src/core/worldSeed.js");
    const { SEEDS: DAILY } = await load("/src/features/daily/seeds.js");
    const list = [0, ...DAILY.slice(0, Math.floor(SEEDS / 2))];
    for (let i = 0; list.length < SEEDS; i++) list.push(mixSeed(0x10d6e + i) >>> 0);
    for (const seed of list) {
        const plain = layout(await world(seed, false));
        const m = await world(seed, true);
        m.CHUNK = 32;
        const memo = (f) => { const c = new Map(); return (k, j) => { const q = k * 4096 + j; if (!c.has(q)) c.set(q, f(k, j)); return c.get(q); }; };
        m.lift = memo((k, j) => m.lifts.liftAt(k, j, m.w.park));
        m.gondola = memo((k, j) => m.place.gondolaAt(k, j, m.w.park));
        m.cats = memo((ci, cb) => m.place.catRuns(ci, cb, m.w.park));
        // The feature first, then everything else: it must not have moved.
        const P = m.lodges, lodges = [], boards = [];
        for (const k of RUNS) {
            for (let j = 0; j < LEN / P.LODGE_BLOCK; j++) {
                const t0 = performance.now(), s = P.lodgeAt(m.w, k, j), ms = performance.now() - t0;
                counts.ms += ms; counts.worst = Math.max(counts.worst, ms); counts.asked++;
                if (s) lodges.push(s);
            }
            for (let i = 0; i < LEN / P.BOARD_BLOCK; i++) {
                const t0 = performance.now(), s = P.boardsAt(m.w, k, i), ms = performance.now() - t0;
                counts.ms += ms; counts.worst = Math.max(counts.worst, ms); counts.asked++;
                boards.push(...s);
            }
        }
        const after = layout(m);
        if (after.length !== plain.length) fail(seed, "a different number of things with the feature on");
        else for (let i = 0; i < plain.length; i++) if (plain[i] !== after[i]) { fail(seed, "moved: " + plain[i].slice(0, 120)); break; }
        for (const s of [...lodges, ...boards]) for (const b of wrong(m, s)) fail(seed, `${s.key} at ${s.x.toFixed(1)},${s.z.toFixed(1)} is on ${b}`);
        for (let i = 0; i < boards.length; i++) {
            brands[boards[i].brand]++;
            for (let q = i + 1; q < boards.length; q++) {
                const d = Math.hypot(boards[i].x - boards[q].x, boards[i].z - boards[q].z);
                const pair = boards[i].k === boards[q].k && boards[i].i === boards[q].i;
                if (d < 30 && !pair) fail(seed, `boards ${boards[i].key} and ${boards[q].key} are ${d.toFixed(0)} m apart`);
                if (d < (boards[i].k === boards[q].k ? P.SAME : P.IN_SIGHT) && boards[i].brand === boards[q].brand) fail(seed, `${boards[i].key} and ${boards[q].key} are both ${m.assign.BRANDS[boards[i].brand].name}`);
            }
        }
        for (const s of lodges) {
            if (new Set(s.signs).size !== s.signs.length) fail(seed, `${s.key} has a sponsor twice`);
            for (const q of lodges) if (q !== s && Math.hypot(q.x - s.x, q.z - s.z) < 160) fail(seed, `lodges ${s.key} and ${q.key} are close together`);
        }
        const km = (LEN / 1000) * RUNS.length;
        counts.lodges.push(lodges.length / km); counts.boards.push(boards.length / km);
        // The first minute: a lodge within 400 m of the start, and three boards of three sponsors within 500 m.
        const early = lodges.filter((s) => s.k === 0 && s.z <= 400), signs = new Set(boards.filter((s) => s.k === 0 && s.z <= 500).map((s) => s.brand));
        if (!early.length) fail(seed, "no lodge in the first 400 m");
        else counts.first.push(Math.min(...early.map((s) => s.z)));
        if (signs.size < 3) fail(seed, `${signs.size} sponsors on boards in the first 500 m`);
        counts.signs.push(signs.size);
        // Rides straight down from the start, and three down the whole of its run: the middle, and 26 m to either side.
        for (const [x0, off] of [[0], [40], [-40], [null, 0], [null, 26], [null, -26]]) {
            const met = new Set(), soon = new Set();
            for (let z = 30; z < (x0 === null ? LEN - 60 : 700); z += 5) {
                const x = x0 ?? m.trees.pisteCenter(0, z) + off, way = x0 === null ? Math.atan2(m.trees.pisteCenter(0, z + 20) + off - x, 20) : 0;
                for (const s of boards) if (reads(s, x, z, way)) { met.add(s.key); if (z < 500) soon.add(s.brand); }
            }
            if (x0 === null) counts.met.push(met.size / (LEN / 1000)); else counts.soon.push(soon.size);
        }
        for (const s of boards) counts.kinds[s.size < 1 ? "low" : s.size > 1 ? "big" : boards.some((q) => q !== s && q.k === s.k && q.i === s.i) ? "pair" : "one"]++;
    }
    const say = (a) => `${Math.min(...a).toFixed(2)} to ${Math.max(...a).toFixed(2)}, mean ${(a.reduce((p, c) => p + c, 0) / a.length).toFixed(2)}`;
    console.log(`${list.length} mountains, per km of run: lodges ${say(counts.lodges)}; boards ${say(counts.boards)}`);
    console.log(`a site takes ${(counts.ms / counts.asked).toFixed(2)} ms, the slowest ${counts.worst.toFixed(1)} ms; boards by brand ${brands.join(" ")}`);
    console.log(`first lodge at ${say(counts.first)} m; sponsors on boards in the first 500 m ${say(counts.signs)}; boards single, in pairs, big and low: ${Object.values(counts.kinds).join(", ")}`);
    console.log(`readable on the way: ${say(counts.met)} boards per km down the run; ${say(counts.soon)} sponsors in the first 500 m straight down from x = 0, 40 and -40`);
    console.log(failed ? `${failed} failed` : "every mountain passed");
} finally {
    await server.close();
}
process.exit(failed ? 1 : 0);
