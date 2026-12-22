// Close-up pictures of the game's models, in the game's own light.
//
//   node tools/probe.mjs tools/studio.mjs --size 960x720
//
// OUT   folder for the pictures (default .scratch/studio)
// ONLY  comma-separated names, e.g. ONLY=rider-front,npc,hound
//
// `stand` holds the rider still on flat snow; `look` puts the camera at an
// offset from a point and draws. The HUD is hidden.
const OUT = process.env.OUT || ".scratch/studio";
const ONLY = (process.env.ONLY || "").split(",").filter(Boolean);

export default async ({ page, run, log }) => {
    const want = (n) => !ONLY.length || ONLY.some((o) => n.startsWith(o));
    await run(async () => {
        const g = SNOWFLOW;
        const cam = { on: false, p: [0, 0, 0], t: [0, 0, 0], fov: 0.5 };
        window.studio = cam;
        g.features.list.push({ name: "studio", errors: 0, f: { camera() {
            if (!cam.on) return;
            const c = g.rig.camera, dx = cam.t[0] - cam.p[0], dy = cam.t[1] - cam.p[1], dz = cam.t[2] - cam.p[2];
            c.position.set(...cam.p);
            c.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
            c.fov = cam.fov;
        } } });
        document.head.insertAdjacentHTML("beforeend", "<style>body > *:not(canvas):not(script) { visibility: hidden !important }</style>");
        g.hound.setMode("off");
        window.put = async (x, z, o = {}) => {
            let there = false;
            g.placeRider(x, z, { facing: 0, speed: 0, ...o }).then(() => { there = true; });
            await g.ride(12, { each: () => there });
        };
    });
    /** Camera at `off` from `at`; both world meters. */
    const look = async (name, at, off, fov = 0.5, sec = 0.25) => {
        if (!want(name)) return;
        await run(async ({ at, off, fov, sec }) => {
            Object.assign(studio, { on: true, t: at, p: at.map((v, i) => v + off[i]), fov });
            await SNOWFLOW.ride(sec, { render: true, drive: (i) => { i.brake = 1; } });
        }, { at, off, fov, sec });
        await page.screenshot({ path: `${OUT}/${name}.png` });
        log(name);
    };
    const rider = () => run(() => { const p = SNOWFLOW.character.position; return [p.x, p.y, p.z]; });

    if (want("rider") || want("board")) {
        await run(async () => { SNOWFLOW.npcs.setCount(0); await put(0, 60); await SNOWFLOW.ride(1.5, { drive: (i) => { i.brake = 1; } }); });
        const [x, y, z] = await rider();
        await look("rider-front", [x, y + 0.95, z], [3.2, 0.4, 1.2]);
        await look("rider-back", [x, y + 0.95, z], [-3.2, 0.6, -1.4]);
        await look("rider-head", [x, y + 1.55, z], [1.15, 0.1, 0.45]);
        await look("rider-feet", [x, y + 0.15, z], [1.3, 0.7, 0.6]);
        await look("rider-play", [x, y + 1.1, z], [0.4, 1.4, -5], 1.02);
        await look("board-top", [x, y, z], [0.6, 2.4, 0.2]);
    }
    if (want("npc")) {
        const at = await run(async () => {
            const g = SNOWFLOW;
            await put(0, 60);
            g.npcs.setCount(12);
            for (let i = 0; i < 40 && g.npcs.riders.length < 8; i++) await g.ride(0.5, { drive: (i) => { i.tuck = 0; } });
            await g.ride(2);
            const ski = g.npcs.riders.find((r) => r.gear === "ski"), board = g.npcs.riders.find((r) => r.gear === "board");
            window.npcSki = ski; window.npcBoard = board;
            return !!ski && !!board;
        });
        for (const [k, v] of [["npc-ski", "npcSki"], ["npc-board", "npcBoard"]]) {
            if (!at || !want(k)) continue;
            for (const [s, off] of [["", [2.6, 0.6, 1.6]], ["-back", [-2.4, 0.8, -1.8]]]) {
                await run(async ({ v, off }) => {
                    const r = window[v], p = () => r.ch.position;
                    studio.on = true; studio.fov = 0.55;
                    await SNOWFLOW.ride(0.4, { render: true, each: () => {
                        studio.t = [p().x, p().y + 0.9, p().z]; studio.p = studio.t.map((q, i) => q + off[i]);
                    } });
                }, { v, off });
                await page.screenshot({ path: `${OUT}/${k}${s}.png` });
                log(k + s);
            }
        }
    }
    if (want("hound")) {
        const [x, y, z] = await run(async () => {
            const g = SNOWFLOW;
            studio.on = false;
            g.npcs.setCount(0);
            await put(0, 60);
            g.hound.setMode("always");
            g.hound.surface();
            await g.ride(3.2, { drive: (i) => { i.tuck = 1; } });
            return [g.hound.x, 0, g.hound.z].map((v, i) => (i === 1 ? g.terrain.heightAt(g.hound.x, g.hound.z) : v));
        });
        for (const [s, off] of [["", [4.6, 0.6, 4.2]], ["-side", [6.2, 0.4, 0]]]) {
            if (!want("hound" + s)) continue;
            await run(async ({ off }) => {
                const g = SNOWFLOW, h = g.hound;
                studio.on = true; studio.fov = 0.6;
                await g.ride(0.3, { render: true, drive: (i) => { i.tuck = 1; }, each: () => {
                    studio.t = [h.x, g.terrain.heightAt(h.x, h.z) + 1.1, h.z]; studio.p = studio.t.map((q, i) => q + off[i]);
                } });
            }, { off });
            await page.screenshot({ path: `${OUT}/hound${s}.png` });
            log("hound" + s);
        }
        await run(async () => { SNOWFLOW.hound.setMode("off"); studio.on = false; await SNOWFLOW.ride(0.3); });
    }
    const spots = await run(async () => {
        const g = SNOWFLOW, out = {}, H = (x, z) => g.terrain.heightAt(x, z);
        g.npcs.setCount(0);
        await put(0, 60);
        await g.ride(1.5, { drive: (i) => { i.brake = 1; } });
        const p = g.character.position;
        // The nearest tall tree with room round it.
        let best = 1e9;
        g.trees.forEachSolidNear(p.x - 120, p.z - 60, p.x + 120, p.z + 160, (x, z, r) => {
            const d = Math.hypot(x - p.x, z - p.z);
            if (r > 0.12 && d < best && d > 6) { best = d; out.tree = [x, H(x, z), z]; }
        });
        let L = null;
        for (const j of [0, 1]) for (const k of [1, -1, 2, -2, 3, -3]) L = L || g.lifts._def(k, j);
        if (L) { out.liftX = L.x; out.half = L.half; out.sites = [...L.sites]; }
        const r = [...g.park.rails.values()].flat().filter(Boolean)[0];
        out.r = r && Object.fromEntries(Object.entries(r).filter(([, v]) => typeof v === "number"));
        const M = g.features.by.machines;
        out.cat = M.cats?.length;
        return out;
    });
    log(JSON.stringify(spots));
    if (spots.tree) {
        await look("tree", [spots.tree[0], spots.tree[1] + 3.5, spots.tree[2]], [9, 1.5, -8], 0.8, 0.5);
        await look("tree-near", [spots.tree[0], spots.tree[1] + 2, spots.tree[2]], [3.2, 0.2, -2.6], 0.8, 0.5);
    }
    if (spots.liftX !== undefined && (want("lift") || want("chair"))) {
        const z = spots.sites[2];
        const y = await run(async ({ x, z }) => { studio.on = false; await put(x + 14, z - 10); await SNOWFLOW.ride(1, { drive: (i) => { i.brake = 1; } }); return SNOWFLOW.terrain.heightAt(x, z); }, { x: spots.liftX, z });
        await look("lift-tower", [spots.liftX, y + 6, z], [13, 0, -12], 0.8, 0.5);
        const c = await run(() => { const { _quads: q, _doubles: d } = SNOWFLOW.lifts, m = [q, d].flatMap((s) => s.loads.flat()).flatMap((s) => s.levels).find((l) => l.n > 0)?.buf; return m ? [m[12], m[13], m[14]] : null; });
        if (c) await look("chair", [c[0], c[1] - 1.2, c[2]], [3.6, 0.2, 3.2], 0.7);
    }
    if (want("cat")) {
        const c = await run(async () => {
            const g = SNOWFLOW, M = g.features.by.machines;
            studio.on = false;
            await put(6, 60); await g.ride(1, { drive: (i) => { i.brake = 1; } });
            const c = M.catList.list.find((c) => c.ready); return c ? [...c.body.m].slice(12, 15) : null;
        });
        if (c) await look("cat", [c[0], c[1] + 1.4, c[2]], [7, 1.5, 6], 0.7);
    }
    if (want("cabin")) {
        // Square to its doors, for the racks: one side, then the other.
        for (const [name, k] of [["cabin-right", 1], ["cabin-left", -1]]) {
            const m = await run(async () => {
                const g = SNOWFLOW, { gondolas } = g.features.by.machines, { gondolaAt } = await import("/src/features/machines/place.js");
                const G = [2, -2, 3, -3].map((n) => gondolaAt(n, 0, g.park)).find(Boolean);
                studio.on = false;
                await put(G.x + 12, 640); await g.ride(0.5, { drive: (i) => { i.brake = 1; } });
                const c = gondolas.cabins.filter((c) => !c.turning).sort((a, b) => Math.abs(a.body.m[14] - 650) - Math.abs(b.body.m[14] - 650))[0];
                return [...c.body.m];
            });
            const of = (x, y, z) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z);
            const at = of(1.3 * k, -1.7, 0).map((v, r) => v + m[12 + r]);
            await look(name, at, of(3.4 * k, 0.4, 1.6), 0.8, 0.05);
        }
    }
    // The park's pieces: ONLY=park, or park-rail, park-night and so on.
    if (ONLY.some((o) => o.startsWith("park"))) await (await import("./studio-park.mjs")).default({ run, look, want, log });
    return "done";
};
