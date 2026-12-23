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
        T.goal(0, "clears", 9);
        // Riding tracks a goal only after an explicit choice; the menu keeps all three.
        const { setHudSetting } = await import("/src/ui/hudSettings.js");
        setHudSetting("pinnedGoal", "tower-flip");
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
        setHudSetting("pinnedGoal", "");
        return { r, goal, clears, text, tracked, card, bail, same: G.book.found["toll-free"].n === n };
    });
    ok(flip.goal.done && flip.clears >= 1, "backflip over a tower finishes the goal: " + JSON.stringify(flip));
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

    // ---- a set finished in a run: next set, gear, results
    const set = await run(async () => {
        const g = SNOWFLOW, G = g.features.by.goals;
        g.runs.start("score");
        await g.ride(0.1);
        const sets = G.sets;
        for (const o of G.board.open) o.done = false;
        T.goal(0, "ride", 5);
        T.goal(1, "score", 50);
        T.goal(2, "grounded", 5);
        g.tricks.score = 60;
        const news = [];
        await g.ride(1.2, { each: () => { news.push(...G.events.map((e) => e.kind)); } });
        const cards = new Set();
        const done = G.goals.map((x) => x.done);
        await g.ride(7, { each: () => { cards.add(document.querySelector(".hud-card.on .hud-card-name")?.textContent); cards.add(document.querySelector(".gl-unlock:not([hidden]) span")?.textContent); } });
        const fresh = G.goals.map((x) => x.done);
        g.runs.finish("Check");
        await g.ride(0.1);
        if (!g.results.details.hidden || /Next to earn/.test(g.results.dialog.innerText)) throw new Error("Run details must start closed");
        g.results.toggle.click();
        const results = g.results.dialog.innerText;
        return { sets: [sets, G.sets], news, done, fresh, results, cards: [...cards] };
    });
    ok(set.sets[1] === set.sets[0] + 1 && set.done.every(Boolean) && !set.fresh.some(Boolean), "a set is finished and replaced: " + JSON.stringify(set));
    ok(set.news.includes("set") && set.news.includes("gear"), "the news of it");
    ok(set.cards.includes("All three goals done") && set.cards.some((c) => /^New /.test(c)), "a card for the set and one for the gear: " + set.cards);
    ok(/Ride 5 m/.test(set.results) && /Next to earn/.test(set.results), "results: " + set.results);
    ok(/Ferry 3L/.test(set.results) && !/Spare Mug:|I put your coat/.test(set.results), "compact first finish: " + set.results);
    if (out) await shot(out + "/results.png");

    // ---- wear what was earned; what is not earned stays put
    const gear = await run(async () => {
        const g = SNOWFLOW, G = g.features.by.goals;
        g.results.close();
        g.menu.open();
        g.menu.showPage("Gear");
        const tile = (name) => [...document.querySelectorAll(".gl-tile")].find((b) => b.querySelector(".gl-tile-name").textContent === name);
        const shell = () => [...g.figure._matAlbedo.slice(0, 3)];
        const a = shell();
        if (tile("Blackout")) throw new Error("Locked jacket visible");
        const b = shell();
        tile("Cold Cathode").click();
        const c = shell();
        const jacket = g.net.jacket;
        // Down the whole page the way a pad goes.
        g.menu.showPage("Gaps");
        for (let i = 0; i < 25; i++) g.menu._move(1);
        const f = document.activeElement, box = document.querySelector(".pm[open] .pm-body").getBoundingClientRect(), r = f.getBoundingClientRect();
        const seen = r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
        const wide = document.querySelector(".pm[open] .pm-body");
        const count = document.querySelector(".gl-count").textContent;
        g.menu.close();
        return { a, b, c, jacket, seen, focus: f.className, overflow: wide.scrollWidth - wide.clientWidth, count };
    });
    ok(gear.a.join() === gear.b.join(), "a locked jacket stays off");
    ok(gear.a.join() !== gear.c.join() && gear.jacket === "#22f3ff", "an earned jacket goes on");
    ok(gear.seen && /gl-gap-row/.test(gear.focus) && gear.overflow <= 0, "the book scrolls with the pad: " + JSON.stringify(gear));

    // ---- the sponsors' gear: each piece opens on its own, is announced once, and prints on the board
    const kit = await run(async () => {
        const g = SNOWFLOW, G = g.features.by.goals, { GEAR } = await import("/src/features/goals/gear.js");
        const art = await import("/src/features/goals/sponsorBoards.js");
        const tile = (it) => [...document.querySelectorAll(".gl-tile")].find((b) => b.querySelector(".gl-tile-name").textContent === it.name);
        const list = GEAR.filter((x) => x.brand !== undefined), bad = [], seen = new Map();
        // Nobody yet: a rider with nothing behind them.
        const keep = [g.tricks.records, { ...g.runs.lifetime }, G.book.found];
        const reset = () => {
            g.tricks.records = {};
            for (const k of Object.keys(g.runs.lifetime)) g.runs.lifetime[k] = 0;
            G.book.found = {};
        };
        const WHERE = { ride: ["lifetime", "distance"], gates: ["lifetime", "gates"], bails: ["lifetime", "bails"], runs: ["lifetime", "runs"], streak: ["records", "gateStreak"],
            speed: ["records", "topSpeed"], fly: ["records", "distance"], high: ["records", "height"], hang: ["records", "hangTime"], chain: ["records", "chain"] };
        G.owned.clear();
        reset();
        await g.ride(1.2);
        const start = list.filter((x) => G.owned.has(x.id)).map((x) => x.name);
        for (const it of list) {
            if (!it.need) continue;
            reset();
            const [what, n] = it.need;
            // The rider may have earned it by accident in an earlier piece's turn (one fall is enough),
            // so take it away and count from here.
            G.owned.delete(it.id);
            seen.delete(it.id);
            if (what === "gap") G.book.found[n] = { n: 1, best: 0, at: 0 };
            else (WHERE[what][0] === "records" ? g.tricks.records : g.runs.lifetime)[WHERE[what][1]] = (what === "speed" ? n / 3.6 : n) + 1e-3;
            await g.ride(2.3, { each: () => { for (const e of G.events) if (e.kind === "gear") seen.set(e.id, (seen.get(e.id) || 0) + 1); } });
            g.menu.open();
            const b = tile(it), text = b.querySelector(".gl-tile-state").textContent;
            if (text !== "" && text !== "Equipped") bad.push(`${it.name} is not open: ${text}`);
            b.click();
            if (G.wardrobe.worn[it.slot] !== it.id) bad.push(it.name + " did not go on");
            g.menu.close();
        }
        const twice = list.filter((x) => x.need && seen.get(x.id) !== 1).map((x) => `${x.name} announced ${seen.get(x.id) || 0} times`);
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
        // Back to the rider we had.
        g.tricks.records = keep[0];
        Object.assign(g.runs.lifetime, keep[1]);
        G.book.found = keep[2];
        G.wear("chevron");
        G.wear("magenta");
        return { start, bad, twice, prints: prints.size, boards: list.filter((x) => x.slot === "board").length };
    });
    ok(!kit.bad.length && !kit.twice.length, "sponsors' gear: " + JSON.stringify(kit));
    ok(kit.start.length === 2 && kit.prints === kit.boards, "two open from the start, every board its own: " + JSON.stringify(kit));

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
