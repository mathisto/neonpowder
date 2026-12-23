// What a review of the merged features found, so that it stays fixed.
//   node tools/probe.mjs tools/checks/review.mjs
export default async ({ page, run, shot }) => {
    const bad = [];
    const check = (what, ok, got) => { if (!ok) bad.push(`${what}: ${JSON.stringify(got)}`); };
    const press = async (name) => {
        await page.evaluate((n) => {
            const g = SNOWFLOW;
            g.menu.open();
            g.menu.showPage("Events");
            if (n === "Start a timed run") n = "Timed run";
            const list = [...g.menu.dialog.querySelectorAll(".pm-modes .pm-mode")];
            list.find((b) => (b.querySelector(".pm-mode-name") || b).textContent === n).click();
            const dialog = g.menu.confirm;
            if (dialog.open && dialog.querySelector("h1").textContent !== "Choose a goal") dialog.lastElementChild.click();
            if (dialog.open) [...dialog.querySelectorAll("button")].find(b => b.textContent === "Start without a goal").click();
        }, name);
        await run(() => SNOWFLOW.ride(3, { drive: (i) => { i.tuck = 1; } }));
    };
    const now = () => run(() => {
        const g = SNOWFLOW, f = g.features.by;
        return { mode: g.runs.mode.id, state: g.runs.state, jam: g.tricks.gain.all, avalanche: f.avalanche.phase, party: !!f.party.play,
            rivals: g.npcs.riders.filter((r) => r.guest).length, hound: g.hound.mode, night: g.night.enabled };
    });
    // Another mode from the menu, in the middle of each one that holds on to something.
    for (const [id, next, want] of [
        ["avalanche", "Start a timed run", "score"], ["race", "Start a timed run", "score"], ["jam", "Start a timed run", "score"],
        ["tag", "Start a timed run", "score"], ["potato", "Race", "race"], ["jam", "Race", "race"], ["race", "Midnight rail jam", "jam"],
        ["jam", "Avalanche run", "avalanche"],
    ]) {
        await run(async (id) => { SNOWFLOW.runs.start(id); await SNOWFLOW.ride(5, { drive: (i) => { i.tuck = 1; } }); }, id);
        await press(next);
        const s = await now(), what = `${id}, then ${next}`;
        check(what, s.mode === want && s.state === "run", s);
        if (want !== "jam") check(what + ": hype gone, day back", s.jam === 1 && !s.night, s);
        if (want !== "avalanche") check(what + ": avalanche gone", s.avalanche === "off", s);
        check(what + ": party over", !s.party, s);
        check(what + ": rivals", want === "race" ? s.rivals === 3 : s.rivals === 0, s);
        check(what + ": beast", s.hound === (want === "race" || want === "jam" ? "off" : "timed"), s);
        await run(async () => { SNOWFLOW.runs.quit(); await SNOWFLOW.ride(0.5); SNOWFLOW.results.close(); });
    }
    // The music goes under for the kill, and comes back.
    const duck = await run(async () => {
        const g = SNOWFLOW, h = g.features.by.hunt, out = {};
        out.mix = !!g.music.mix;
        g.runs.start("score");
        await g.ride(2);
        g.hound.surface(null); g.hound.state = "chase"; g.hound._catch(0, 1);
        await g.ride(1);
        out.during = g.music.mix?.under;
        g.runs.quit();
        await g.ride(1);
        out.after = g.music.mix?.under;
        out.on = h.kill.on;
        return out;
    });
    check("music under the kill", !duck.mix || (duck.during === true && duck.after === false), duck);
    // Gear picked with boost full leaves the edge as bright as it was.
    const glow = await run(async () => {
        const g = SNOWFLOW, m = g.board.material, b = g.features.by.boost, w = g.features.by.goals;
        const own = m._floats.edgeGlow;
        b.add(2);
        await g.ride(0.5);
        const full = m._floats.edgeGlow;
        const set = w.wear || w.wardrobe?.wear?.bind(w.wardrobe);
        for (let i = 0; i < 3; i++) { set?.("glow-magenta"); await g.ride(0.2); }
        b.tank = 0;
        await g.ride(0.5);
        return { own, full, after: m._floats.edgeGlow, set: !!set };
    });
    check("edge glow", glow.own === glow.after, glow);
    // Buried, then the best moment: the rider and the board are in it, the white is not, and all is back after.
    await run(async () => {
        const g = SNOWFLOW;
        g.runs.start("avalanche");
        for (let i = 0; i < 80 && !g.results.isOpen; i++) await g.ride(0.5, { drive: (inp, t) => { inp.brake = 1; } });
    });
    const look = () => run(() => {
        const g = SNOWFLOW, a = g.features.by.avalanche, c = g.features.by.clips;
        return { distance: Math.hypot(g.character.position.x, g.character.position.z), results: g.results.isOpen, phase: a.phase, stage: c.stage, board: g.board.mesh.isVisible, body: g.figure._visible,
            white: a.whiteEl.style.opacity, muffled: a.sound._muffled, cloud: a.cloud.core.isVisible, best: !!c.best };
    });
    const before = await look();
    await run(() => { SNOWFLOW.resume(); SNOWFLOW.features.by.clips.play(SNOWFLOW.features.by.clips.best); });
    await page.waitForFunction(() => SNOWFLOW.features.by.clips.stage === "film", null, { timeout: 60000 });
    await page.waitForTimeout(1500);
    const film = await look();
    if (process.env.LOOK) await shot(`${process.env.LOOK}/avalanche-replay.png`);
    await run(() => SNOWFLOW.features.by.clips._leave());
    await page.waitForFunction(() => !SNOWFLOW.features.by.clips.stage, null, { timeout: 60000 });
    const after = await look();
    check("buried", before.phase === "buried" && !before.board && !before.body && before.best, before);
    check("the replay shows the rider", film.board && film.body && +film.white === 0 && !film.muffled && film.cloud, film);
    check("and the grave is as it was", after.results && after.phase === "buried" && !after.board && !after.body && after.muffled === before.muffled, { before, after });
    // A run that starts while the replay is on gets the screen.
    await run(() => SNOWFLOW.features.by.clips.play(SNOWFLOW.features.by.clips.best));
    await page.waitForFunction(() => SNOWFLOW.features.by.clips.stage === "film", null, { timeout: 60000 });
    await run(() => SNOWFLOW.runs.start("score"));
    await page.waitForFunction(() => !SNOWFLOW.features.by.clips.stage, null, { timeout: 60000 });
    // Releasing the replay schedules placement, which holds the world until
    // the heightfield catches up. Check cleanup on the first live simulation
    // tick, after the idle hooks have observed the change of captor.
    await page.waitForFunction(() => SNOWFLOW.runs.elapsed > 0, null, { timeout: 10000 });
    const live = await look();
    check("a run started during a replay", !live.results && live.board && live.body && live.distance < 20 && live.phase === "off", live);
    if (bad.length) throw new Error(bad.join("\n"));
    return { duck, glow, before, film, after, live };
};
