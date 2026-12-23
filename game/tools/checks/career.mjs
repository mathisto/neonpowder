import assert from "node:assert/strict";
// A fresh browser profile. Do not run this against a real rider's storage.
export default async ({ page, run, log }) => {
    const state = await run(async () => {
        const g = SNOWFLOW;
        const { selectCareer } = await import("/src/core/career.js");
        const old = JSON.stringify([{ score: 5544 }]);
        localStorage.setItem("corduroy.runs.v1", old);
        return [g.combat.mode, selectCareer("new")];
    });
    assert.deepEqual(state, ["fightBack", true]);
    await page.reload();
    await page.waitForFunction(() => window.SNOWFLOW, null, { timeout: 120000 });
    const fresh = await run(async () => {
        const g = SNOWFLOW;
        g.stop();
        const G = g.features.by.goals;
        const first = G.goals[0];
        await g.ride(6);
        g.tricks.records.topSpeed = 55;
        g.runs.lifetime.distance = 99000;
        await g.ride(2);
        return [G.owned.size, g.runs.history.length, G.sets, G.gapsFound, first.id, first.n, G.goals[0].v,
            G.wardrobe.get("jacket").name, G.wardrobe.get("board").name];
    });
    assert.deepEqual(fresh, [3, 0, 0, 0, "grabs", 9, 0, "Loaner shell", "Rental 156"]);
    const completed = await run(async () => {
        const g = SNOWFLOW;
        const G = g.features.by.goals;
        g.runs.start("score");
        g.runs.stats.tricks = 30;
        await g.ride(.1);
        g.runs.finish("Practice");
        await g.ride(.1);
        if (G.owned.size !== 3 || !g.results.dialog.innerText.includes("No goal selected")) throw Error("Incidental award");
        g.results.close();
        g.menu.open();
        g.menu.startRun("score");
        const first = g.menu.confirm.querySelector("button");
        if (!first.textContent.includes("grabs")) throw Error("No grab goal");
        first.click();
        await g.ride(.25);
        if (!G.board.attempt || G.board.attempt.id !== "grabs") throw Error("No selected goal");
        G.board.feed("air", { grabs: 9 }, null, true);
        await g.ride(.2);
        g.runs.stats.tricks = 10;
        g.runs.stats.bails = 1;
        g.runs.finish("Finish");
        await g.ride(.1);
        if (!g.results.dialog.querySelector(".gl-prize canvas")) throw Error("Missing item reveal");
        const receipt = g.results.dialog.innerText;
        g.results.toggle.click();
        const expanded = g.results.dialog.innerText;
        g.results.close();
        await g.ride(.8);
        const banner = document.querySelector(".gl-unlock");
        return [receipt, expanded, JSON.parse(localStorage.getItem("corduroy.runs.v1"))[0].score,
            g.features.by.goals.owned.size === 4, banner.textContent];
    });
    assert.match(completed[0], /Rope Tow 151/);
    assert.match(completed[0], /Goal complete · Land 9 grabs/);
    assert.doesNotMatch(completed[0], /Next to earn|Best trick|Share this run/);
    assert.match(completed[1], /Best trick/);
    assert.deepEqual(completed.slice(2,4), [5544, true]);
    assert.match(completed[4], /unlocked/);
    log("Separate career, free practice, run reward and details passed.");
}
