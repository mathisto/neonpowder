// The park's pieces for tools/studio.mjs: kickers, rails, boxes, slalom flags,
// light towers, the halfpipe's lip, built ramps, the race gates and the rail
// jam's stage.
//
//   ONLY=park node tools/probe.mjs tools/studio.mjs --size 960x720
//   ONLY=park-rail,park-night ...
//
// `-far` pictures are the chase camera 60 m up the hill, which is where a rider
// at 30 m/s has to read a lip or a rail.
export default async ({ run, look, want, log }) => {
    /** Stand up the hill from (x, z), out of the picture, so everything round it is built. */
    const go = (x, z, back = 14, side = 9, night = false) => run(async ({ x, z, back, side, night }) => {
        const g = SNOWFLOW;
        studio.on = false;
        g.night.setEnabled(night, true);
        await put(x + side, z - back);
        await g.ride(1.2, { drive: (i) => { i.brake = 1; } });
    }, { x, z, back, side, night });
    /** The chase camera's view from `d` meters up the hill, `v` to the side: how far off does it read? */
    const far = async (name, k, d = 58, v = 1) => {
        const eye = at(k, -d, v);
        await run(async ([x, z]) => { studio.on = false; await put(x, z); await SNOWFLOW.ride(0.8, { drive: (i) => { i.brake = 1; } }); }, [eye[0], eye[2]]);
        const e = await height(at(k, -d - 6, v), 3), t = await height(at(k, 4, 0), 0.6);
        await look(name, t, [e[0] - t[0], e[1] - t[1], e[2] - t[2]], 1.02);
    };
    const spots = await run(async () => {
        const g = SNOWFLOW, { cellFeatures } = await import("/src/terrain/park.js"), { courseAt } = await import("/src/world/slalom.js");
        const { pylonAt } = await import("/src/world/night.js");
        g.npcs.setCount(0);
        const out = {}, near = (k) => Math.hypot(k.x, k.z - 250);
        const best = (key, ok) => {
            let b = null;
            for (let cj = 1; cj < 12; cj++) for (let ci = -7; ci < 7; ci++) for (const k of cellFeatures(ci, cj)) if (ok(k) && (!b || near(k) < near(b))) b = k;
            if (b) out[key] = { ...b, lead: undefined };
        };
        best("small", (k) => !k.rail && !k.pipe && !k.runout && k.H > 1 && k.H < 1.45);
        best("medium", (k) => !k.rail && !k.pipe && k.H > 1.65 && k.H < 2.05);
        best("large", (k) => !k.rail && !k.pipe && k.H > 2.2 && k.H < 2.7);
        for (const s of ["down", "kink", "rainbow", "box"]) best(s, (k) => k.rail && k.shape === s);
        best("pipe", (k) => k.pipe && k.top);
        for (let cj = 1; cj < 10 && !out.course; cj++) for (let ci = -4; ci < 4 && !out.course; ci++) out.course = courseAt(ci, cj);
        for (let cj = 2; cj < 9 && !out.pylon; cj++) for (let ci = -2; ci < 2 && !out.pylon; ci++) out.pylon = pylonAt(ci, cj, g.park);
        return out;
    });
    log(JSON.stringify(Object.fromEntries(Object.entries(spots).map(([k, v]) => [k, v && [Math.round(v.x ?? v.gates?.[0].x), Math.round(v.z ?? v.gates?.[0].z), v.H]]))));
    /** A point in feature k's own frame, and an offset turned into it. */
    const at = (k, u, v, y = 0) => [k.x + u * k.dx + v * k.dz, y, k.z + u * k.dz - v * k.dx];
    const off = (k, u, v, y) => at({ ...k, x: 0, z: 0 }, u, v, y);
    const height = ([x, , z], up) => run(({ x, z, up }) => [x, SNOWFLOW.terrain.heightAt(x, z) + up, z], { x, z, up });

    for (const night of [false, true]) {
        const N = night ? "park-night-" : "park-";
        for (const size of night ? ["large"] : ["small", "medium", "large"]) {
            const k = spots[size], n = `${N}kicker-${size}`;
            if (!k || !(want(n) || want(n + "-far"))) continue;
            await go(k.x, k.z, 16, 8, night);
            const lip = await height(at(k, k.L, 0), 0);
            await look(n, [lip[0], lip[1] - 0.6, lip[2]], off(k, -4, 8.5, 1.6), 0.7);
            await look(n + "-back", [lip[0], lip[1] - 0.7, lip[2]], off(k, 7, 5, 1.2), 0.7);
            await look(n + "-lip", lip, off(k, -2.6, 0.5, 1.5), 0.8);
            const foot = await height(at(k, -3, 0), 1);
            await look(n + "-chase", foot, off(k, -6, 0.4, 2.2), 1.02);
            await far(n + "-far", k);
        }
        for (const shape of ["down", "kink", "rainbow", "box"]) {
            const k = spots[shape], n = `${N}rail-${shape}`;
            if (!k || !want(n) || (night && shape === "rainbow")) continue;
            await go(k.x, k.z, 12, 9, night);
            await look(n, await height(at(k, k.L + k.railLen * 0.45, 0), 0.3), off(k, -7, 5, 1.8), 0.8);
            await look(n + "-near", await height(at(k, k.L + 1.4, 0), 0.25), off(k, -1.6, 1.9, 0.75), 0.7);
            await look(n + "-chase", await height(at(k, k.L, 0), 0.6), off(k, -7, 0.4, 2.2), 1.02);
            await far(n + "-far", k);
        }
        if (spots.course && want(N + "gate")) {
            const [g0] = spots.course.gates;
            await go(g0.x, g0.z, 18, 12, night);
            const c = await height([g0.x + 2.8, 0, g0.z], 0.95);
            await look(N + "gate", c, [-0.7, 0.3, -2.5], 0.7);
            await look(N + "gate-back", c, [1.2, 0.2, 2.2], 0.7);
            await look(N + "gate-foot", await height([g0.x + 2.3, 0, g0.z], 0.12), [0.3, 0.35, -0.9], 0.6);
            await look(N + "gate-chase", await height([g0.x, 0, g0.z], 0.8), [2.5, 6.4, -9], 1.02);
            await far(N + "gate-far", { ...g0, dx: 0, dz: 1 });
        }
        if (spots.pipe && want(N + "pipe")) {
            const k = spots.pipe;
            await go(k.x, k.z + 30, 12, 0, night);
            const lip = await height([k.x + 9.8, 0, k.z + 32], 0);
            await look(N + "pipe", lip, [-6, 1.4, -8], 0.8);
            await look(N + "pipe-lip", lip, [-1.4, 0.7, -2.6], 0.8);
            await far(N + "pipe-far", k, 44);
        }
        if (night && want(N + "tower")) {
            const p = spots.pylon;
            await go(p.x, p.z, 14, 5, true);
            await look(N + "tower", await height([p.x, 0, p.z], p.h * 0.5), [7, 0, -14], 0.95);
            await look(N + "tower-head", await height([p.x, 0, p.z], p.h), [2.2, -1, -3.6], 0.8);
            await look(N + "tower-foot", await height([p.x, 0, p.z], 0.6), [1.8, 0.8, -3], 0.8);
            const s = await run(async (k) => (await import("/src/world/night.js")).spotFor(k), spots.large || spots.medium);
            await go(s.x, s.z, 8, 5, true);
            await look(N + "tower-spot", await height([s.x, 0, s.z], s.h - 0.2), [2.4, -0.6, -2.6], 0.8);
        }
    }
    if (want("park-ramp")) {
        const b = await run(async () => {
            const g = SNOWFLOW;
            studio.on = false;
            g.night.setEnabled(false, true);
            await put(56, 60);
            await g.ride(1, { drive: (i) => { i.brake = 1; } });
            const pick = (ok) => g.park.built.filter(ok).sort((a, c) => Math.abs(a.z - 160) - Math.abs(c.z - 160))[0];
            const of = (k) => k && { x: k.x, z: k.z, L: k.L, H: k.H, W: k.W, dx: 0, dz: 1 };
            return { cable: of(pick((k) => k.apex)), over: of(pick((k) => k.over)) };
        });
        for (const [n, k] of Object.entries(b)) {
            if (!k) { log("no built ramp: " + n); continue; }
            await go(k.x, k.z, 12, 6);
            const lip = await height(at(k, k.L, 0), 0);
            await look(`park-ramp-${n}`, [lip[0], lip[1] - 0.8, lip[2]], off(k, -4, 6.5, 1.4), 0.75);
            await look(`park-ramp-${n}-back`, [lip[0], lip[1] - 0.9, lip[2]], off(k, 6, 4, 1), 0.75);
            await look(`park-ramp-${n}-chase`, await height(at(k, -3, 0), 1), off(k, -6, 0.4, 2.2), 1.02);
        }
    }
    if (want("park-big")) {
        // The big jump's own kicker, the largest there is, with the neon that runs beside it.
        const k = await run(async () => {
            const { landmarkCell, jumpKicker } = await import("/src/world/reserve.js");
            for (let n = 0; n < 900; n++) {
                const m = landmarkCell((n % 15) - 7, Math.floor(n / 15));
                if (m?.kind === "jump") return { ...jumpKicker(m), dx: 0, dz: 1 };
            }
        });
        await go(k.x, k.z, 16, 6);
        const lip = await height(at(k, k.L, 0), 0);
        await look("park-big", [lip[0], lip[1] - 1.2, lip[2]], off(k, -10, 20, 3), 0.8);
        await look("park-big-chase", await height(at(k, 2, 0), 1), off(k, -7, 0.4, 2.4), 1.02);
    }
    if (want("park-race")) {
        const c = await run(async () => {
            const g = SNOWFLOW;
            studio.on = false;
            g.night.setEnabled(false, true);
            g.runs.start("race");
            await g.ride(0.8);
            const c = g.features.by.rivals.race.course;
            return { s: c.start, g: c.gates[0], e: c.gates.at(-1) };
        });
        await look("park-race-start", await height([c.s.x, 0, c.s.z + 17], 4), [5, 3, -16], 0.9);
        await look("park-race-start-near", await height([c.s.x - 9, 0, c.s.z + 17], 2), [4, 0.6, -5], 0.8);
        {
            const t = await height([c.s.x, 0, c.s.z + 8], 2.4), e = await height([c.s.x + 1.5, 0, c.s.z - 7], 3.2);
            await look("park-race-start-chase", t, [e[0] - t[0], e[1] - t[1], e[2] - t[2]], 1.02);
        }
        const stand = (x, z, back) => run(async ({ x, z, back }) => { studio.on = false; await put(x, z - back); await SNOWFLOW.ride(1, { drive: (i) => { i.brake = 1; } }); }, { x, z, back });
        await stand(c.g.x, c.g.z, 40);
        const post = c.g.x - c.g.half;
        await look("park-race-post", await height([post, 0, c.g.z], 3.4), [6.5, 0, -9], 0.8);
        await look("park-race-post-near", await height([post, 0, c.g.z], 1.2), [2.4, 0.6, -3.4], 0.8);
        await far("park-race-post-far", { ...c.g, dx: 0, dz: 1 });
        await stand(c.e.x, c.e.z, 60);
        await look("park-race-finish", await height([c.e.x, 0, c.e.z], 3.4), [6, 5, -20], 0.9);
        await run(async () => { SNOWFLOW.runs.quit(); await SNOWFLOW.ride(0.2); });
    }
    if (want("park-jam")) {
        const s = await run(async () => {
            const g = SNOWFLOW;
            studio.on = false;
            await put(0, 60);
            g.runs.start("jam");
            await g.ride(6, { each: () => !!g.features.by.rivals.jamMode.stage.site });
            return g.features.by.rivals.jamMode.stage.site;
        });
        await look("park-jam", await height([s.x, 0, s.z + 34], 0.6), [4, 13, -28], 0.95);
        await look("park-jam-deck", await height([s.x, 0, s.z - 3], 1.6), [8, 2, 8], 0.8);
        await look("park-jam-rails", await height([s.x, 0, s.z + 36], 0.4), [4, 4, -7], 0.9);
        // The crowd: down one side from the fence, and the bottom row; the day's light shows them best.
        const heads = await run(() => SNOWFLOW.features.by.rivals.jamMode.stage.crowd.list.map((p) => [p.x, p.y + 1.2, p.z]));
        const side = heads.filter((p) => p[0] > s.x + 10 && p[2] > s.z + 48 && p[2] < s.z + 72), low = heads.filter((p) => p[2] > s.z + 120);
        const mid = (l) => l[l.length >> 1];
        for (const n of ["", "-day"]) {
            if (n) await run(async () => { SNOWFLOW.night.setEnabled(false, true); });
            await look("park-jam-side" + n, mid(side), [-4.2, 2.3, -4], 0.9);
            await look("park-jam-bottom" + n, mid(low), [1.5, 2.0, -5.5], 0.95);
        }
        await run(async () => { SNOWFLOW.night.setEnabled(true, true); });
        await look("park-jam-gap", await height([s.x - 5, 0, s.z + 76], 0.8), [5, 1.6, -8], 0.9);
        await look("park-jam-fence", await height([s.x - 10.5, 0, s.z + 60], 0.4), [6, 1.6, -4], 0.9);
        await run(async () => { SNOWFLOW.runs.quit(); await SNOWFLOW.ride(0.2); });
    }
};
