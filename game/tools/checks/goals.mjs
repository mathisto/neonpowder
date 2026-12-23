// Named gaps, goals and gear in the real game: flies over a lift tower, across
// a halfpipe, bails one, pauses on a landing, finishes a set,
// wears what it earned, earns each sponsor's piece, and reads the menu and the results.
//   node tools/probe.mjs tools/checks/goals.mjs        SHOTS=dir also saves pictures
export default async ({ run, shot, log }) => {
    const out = process.env.SHOTS;
    const ok = (v, what) => { if (!v) throw new Error("failed: " + what); };
    await run(() => {
        const g = SNOWFLOW, G = g.features.by.goals;
        const T = (globalThis.T = {});
        g.npcs.setCount(0);
        g.hound.setMode("off");
        /** Stand at (x, z), leave at (vx, vy, vz) and fly to the landing. */
        T.fly = async (x, z, vx, vy, vz, { fps = 60, drive = null, stop = null } = {}) => {
            const there = g.placeRider(x, z, { facing: Math.atan2(vx, vz), speed: 10 });
            await g.ride(0.5, { fps });
            await there;
            g.tricks.resetForRun();
            g.character.launchFrom("jump", vx, vy, vz);
            const news = [];
            let land = null, extra = [];
            await g.ride(8, {
                fps, drive,
                each: () => {
                    if (stop?.()) return true;
                    if (g.character.report?.kind !== "air") return false;
                    land = g.character.report;
                    extra = g.tricks.events.filter((e) => e.extra);
                    news.push(...G.events);
                    return true;
                },
            });
            return {
                grade: land?.grade, distance: land?.distance, overs: land?.overs.map((o) => o.what),
                gaps: news.filter((e) => e.kind === "gap").map((e) => e.id),
                paid: extra.map((e) => [e.name, e.points]), chain: g.tricks.chain?.moves.length ?? 0, base: g.tricks.chain?.base ?? 0,
            };
        };
        T.goal = (i, id, n) => { G.board.open[i] = { id, n, v: 0, m: {}, done: false }; };
    });

    // ---- over a tower, at three frame rates
    const towers = [];
    for (const fps of [30, 60, 144]) {
        towers.push(await run(async (fps) => {
            const g = SNOWFLOW;
            let L = null;
            for (const l of g.lifts.active.values()) if (l.k === 2) L = l;
            const i = 2, z = L.sites[i];
            const r = await T.fly(L.x, z - 24, 0, 15, 20, { fps });
            return { fps, ...r };
        }, fps));
    }
    for (const t of towers) ok(t.gaps.includes("toll-free") && t.paid.some((p) => p[0] === "Toll Free" && p[1] === 200), `Toll Free at ${t.fps} fps: ${JSON.stringify(t)}`);

    // ---- a goal over the tower, its card, and the same air lost to a bail
    const flip = await run(async () => {
        const g = SNOWFLOW, G = g.features.by.goals;
        let L = null;
        for (const l of g.lifts.active.values()) if (l.k === 2) L = l;
        T.goal(1, "tower-flip", 1);
        T.goal(0, "grabs", 9);
        // Riding tracks a goal only after an explicit choice; the menu keeps all three.
        G.board.choose("tower-flip");
        g.runs.start("score");
        const z = L.sites[2];
        let turned = 0;
        const flipOnce = (input) => {
            const f = Math.abs(g.character.flip);
            turned = Math.max(turned, f);
            if (!g.character.grounded && turned < 4.4) input.moveZ = -1;
        };
        const r = await T.fly(L.x, z - 24, 0, 15, 20, { drive: flipOnce });
        const goal = G.goals[1], clears = G.goals[0].v;
        const text = document.querySelector(".gl").innerText;
        const tracked = [...document.querySelectorAll(".gl-row")].filter((e) => !e.hidden).length;
        await g.ride(0.3);
        const card = document.querySelector(".hud-card-name").textContent;
        // Half a flip into the snow.
        const n = G.book.found["toll-free"].n;
        turned = 0;
        const bail = await T.fly(L.x, z - 24, 0, 15, 20, { drive: (input) => { if (!g.character.grounded && g.character.position.y - g.character.groundY < 7 && g.character.vy < 0) input.moveZ = -1; } });
        g.runs.quit();
        return { r, goal, clears, text, tracked, card, bail, same: G.book.found["toll-free"].n === n };
    });
    ok(flip.goal.done && flip.clears === 0, "backflip over a tower finishes the goal: " + JSON.stringify(flip));
    ok(flip.tracked === 1 && flip.text.includes(flip.goal.text), "only the explicitly pinned goal is readable while riding: " + flip.text);
    ok(flip.card === "Toll Free", "the gap has the card: " + flip.card);
    ok(flip.bail.grade === "bail" && !flip.bail.gaps.length && flip.same && flip.bail.chain === 0, "a bail loses the gap: " + JSON.stringify(flip.bail));

    // ---- across a halfpipe, deck to deck
    const pipe = await run(async () => {
        const g = SNOWFLOW;
        const { pipeCell, CELL_X, CELL_Z } = await import("/src/terrain/park.js");
        let at = null;
        for (let cj = 2; cj < 12 && !at; cj++) for (let ci = -6; ci < 6 && !at; ci++) if (pipeCell(ci, cj) && pipeCell(ci, cj - 1)) at = [ci, cj];
        const cx = (at[0] + 0.5) * CELL_X, z = at[1] * CELL_Z + 20;
        return T.fly(cx - 11.5, z, 13, 9, 9);
    });
    ok(pipe.gaps.includes("storm-drain"), "Storm Drain: " + JSON.stringify(pipe));

    // ---- a pause on the frame of a landing scores it once
    const pause = await run(async () => {
        const g = SNOWFLOW, G = g.features.by.goals;
        const n0 = G.book.found["storm-drain"].n, m0 = g.tricks.chain?.moves.length;
        g.menu.open();
        await g.ride(0.5);
        const r = { moves: [m0, g.tricks.chain?.moves.length], n: [n0, G.book.found["storm-drain"].n] };
        g.menu.close();
        return r;
    });
    ok(pause.moves[0] === pause.moves[1] && pause.n[0] === pause.n[1], "paused on a landing: " + JSON.stringify(pause));

    // ---- Quitting a successful attempt earns nothing. Finishing earns one item.
    const set = await run(async () => {
        const g = SNOWFLOW, G = g.features.by.goals;
        const before = G.owned.size;
        T.goal(1, "score", 50000);
        G.board.choose("score");
        g.runs.start("score");
        g.tricks.score = 55000;
        await g.ride(.2);
        if (!G.board.attempt.done || G.owned.size !== before) throw Error("Provisional goal mishandled");
        g.runs.quit();
        await g.ride(.1);
        if (G.owned.size !== before || G.board.open[1].done) throw Error("Quit counted");
        g.runs.start("score");
        g.tricks.score = 55000;
        await g.ride(.2);
        g.runs.finish("Check");
        await g.ride(.1);
        if (!g.results.details.hidden) throw Error("Run details must start closed");
        const results = g.results.dialog.innerText;
        return { before, after: G.owned.size, results, selected: G.board.selected, done: G.board.open[1].done };
    });
    ok(set.done && !set.selected && set.after === set.before + 1, "One goal earns one item " + JSON.stringify(set));
    ok(/Goal complete/.test(set.results) && !/Next to earn/.test(set.results), "Compact result " + set.results);
    if (out) await shot(out + "/results.png");

    // ---- wear what was earned; what is not earned stays put
    const gear = await run(async () => {
        const g = SNOWFLOW, G = g.features.by.goals;
        g.results.close();
        g.menu.open();
        g.menu.showPage("Gear");
        const { GEAR, earned } = await import("/src/features/goals/gear.js");
        const actual = GEAR.filter(it => earned(it, G.have));
        if (actual.length !== G.owned.size) throw Error("Gear ledger mismatch");
        G.wear(G.recentGear.id);
        if (G.wardrobe.worn[G.recentGear.slot] !== G.recentGear.id) throw Error("Unable to equip reward");
        // Down the whole page the way a pad goes.
        g.menu.showPage("Gaps");
        for (let i = 0; i < 25; i++) g.menu._move(1);
        const f = document.activeElement, box = document.querySelector(".pm[open] .pm-body").getBoundingClientRect(), r = f.getBoundingClientRect();
        const seen = r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
        const wide = document.querySelector(".pm[open] .pm-body");
        const count = G.owned.size;
        g.menu.close();
        return { seen, focus: f.className, overflow: wide.scrollWidth - wide.clientWidth, count };
    });
    ok(gear.seen && /gl-gap-row/.test(gear.focus) && gear.overflow <= 0, "the book scrolls with the pad: " + JSON.stringify(gear));

    // ---- the sponsors' gear: each piece opens on its own, is announced once, and prints on the board
    const kit = await run(async () => {
        const g = SNOWFLOW, G = g.features.by.goals, { GEAR } = await import("/src/features/goals/gear.js");
        const art = await import("/src/features/goals/sponsorBoards.js");
        const list = GEAR.filter(x => x.brand !== undefined), bad = [];
        const before = G.owned.size;
        g.tricks.records.topSpeed = 99;
        g.runs.lifetime.distance = 999999;
        await g.ride(2.3);
        if (G.owned.size !== before) throw Error("Free ride granted gear");
        await art.loadSheets();
        const prints = new Set();
        for (const it of list.filter((x) => x.slot === "board")) {
            const m = await import("/src/features/goals/boardArt.js");
            for (const side of ["top", "base"]) {
                const c = m.drawBoard(it, side, 64), d = c.getContext("2d").getImageData(0, 0, 64, c.height).data;
                const colors = new Set();
                let sum = 0;
                for (let i = 0; i < d.length; i += 4) { colors.add((d[i] >> 5) * 64 + (d[i + 1] >> 5) * 8 + (d[i + 2] >> 5)); sum = (sum * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) % 1e9; }
                if (colors.size < 3) bad.push(`${it.name}, ${side}: ${colors.size} colors`);
                if (side === "top") prints.add(sum);
            }
        }
        return { bad, prints: prints.size, boards: list.filter(x => x.slot === "board").length };
    });
    ok(!kit.bad.length && kit.prints === kit.boards, "Unique board art " + JSON.stringify(kit));

    // ---- what it costs
    const cost = await run(async () => {
        const f = SNOWFLOW.features.by.goals;
        const t0 = performance.now(), n = 4000;
        for (let i = 0; i < n; i++) { f.pre(0.016); f.step(0.016); f.score(0.016); f.camera(1e-7); }
        return (performance.now() - t0) / n;
    });
    log(`goals passed; ${(cost * 1000).toFixed(1)} microseconds a frame`);
    ok(cost < 0.1, `cost ${cost} ms`);
    return { towers: towers.map((t) => [t.fps, t.distance.toFixed(1), t.paid]), flip: flip.r.paid, hud: flip.text, pipe: pipe.paid, set: set.results, gear: gear.count };
};
