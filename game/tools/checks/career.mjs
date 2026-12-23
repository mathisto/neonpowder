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
    await page.goto(new URL("?career=start", page.url()).href);
    await page.waitForFunction(() => window.SNOWFLOW, null, { timeout: 120000 });
    const fresh = await run(async () => {
        const g = SNOWFLOW;
        g.stop();
        g.music.enabled = false;
        g.music.next = () => {};
        await g.ride(.1);
        if (!g.menu.isOpen || !g.menu.dialog.innerText.includes("First day at the rope tow")) throw Error("Missing introduction");
        g.menu.close();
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
        if (G.owned.size !== 3 || G.season.cash || !g.results.dialog.innerText.includes("Practice only")) throw Error("Incidental award");
        g.results.close();
        g.menu.open();
        g.menu.showPage("Career");
        g.menu.dialog.querySelector(".career button").click();
        await g.ride(.5);
        if (g.runs.mode.id !== "lesson") throw Error("Lesson did not start");
        // Place three known positions to isolate the menu and payout from rider physics.
        for (const [x,z] of [[-3,20],[3,55],[0,111]]) {
            g.character.position.set(x, g.terrain.heightAt(x,z), z);
            g.character.grounded = true;
            g.runs.mode.update(1/60, g.runs);
        }
        await g.ride(.15);
        if (!G.season.passed || G.season.cash !== 35) throw Error("Lesson not credited");
        g.results.careerBtn.click();
        g.menu.startRun("score");
        const first = g.menu.confirm.querySelector("button");
        if (!first.textContent.includes("grabs")) throw Error("No grab goal");
        first.click();
        await g.ride(.25);
        if (!G.board.attempt || G.board.attempt.id !== "grabs") throw Error("No selected goal");
        G.board.feed("air", { grabs: 9 }, null, true);
        await g.ride(.2);
        g.runs.stats.bestPts = 0;
        g.runs.stats.longestChain = 0;
        g.runs.stats.tricks = 10;
        g.runs.stats.bails = 1;
        g.runs.finish("Finish");
        await g.ride(.1);
        if (G.owned.size !== 3 || G.season.cash < 80) throw Error("Goal should fund the first board");
        const receipt = g.results.dialog.innerText;
        g.results.toggle.click();
        const expanded = g.results.dialog.innerText;
        g.results.careerBtn.click();
        const buy = g.menu.dialog.querySelector(".season-stock:enabled");
        if (!buy?.querySelector("canvas")) throw Error("Missing board art");
        buy.click();
        const confirm = g.menu.confirm.querySelectorAll("button");
        confirm[confirm.length - 1].click();
        if (G.wardrobe.get("board").id !== "contour" || G.season.cash !== 22) throw Error("Purchase failed");
        g.menu.close();
        await g.ride(.8);
        const banner = document.querySelector(".gl-unlock");
        return [receipt, expanded, JSON.parse(localStorage.getItem("corduroy.runs.v1"))[0].score,
            g.features.by.goals.owned.size === 4, banner.textContent];
    });
    assert.match(completed[0], /Clip earned \$67/);
    assert.match(completed[0], /Goal complete · Land 9 grabs/);
    assert.doesNotMatch(completed[0], /Next to earn|Best trick|Share this run/);
    assert.match(completed[1], /Best trick/);
    assert.deepEqual(completed.slice(2,4), [5544, true]);
    assert.match(completed[4], /unlocked/);
    log("Separate career, practice, lesson, earnings, details and purchase passed.");
}
