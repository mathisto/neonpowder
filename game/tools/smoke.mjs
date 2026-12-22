// The whole game for a few seconds in every state: run after any change.
//   node tools/probe.mjs tools/smoke.mjs
export default async ({ run, shot, log }) => {
    const out = process.env.SHOTS;
    const ride = await run(async () => {
        const g = SNOWFLOW;
        const t = await g.ride(6, { drive: (i) => { i.tuck = 1; } });
        const p = g.character.position;
        return { t, z: +p.z.toFixed(1), speed: +g.character.speed.toFixed(1), y: +(p.y - g.terrain.heightAt(p.x, p.z)).toFixed(2) };
    });
    if (out) await shot(out + "/ride.png");
    const over = await run(async () => {
        const g = SNOWFLOW;
        g.runs.start("score");
        await g.ride(1.5, { drive: (i, t) => { i.jumpHeld = t < 0.5; i.tuck = 1; } });
        g.runs.finish("Smoke test");
        await g.ride(0.2);
        const r = { open: g.results.isOpen, title: g.results.titleEl.textContent, score: g.results.scoreEl.textContent };
        return r;
    });
    if (out) await shot(out + "/results.png");
    const menu = await run(async () => {
        const g = SNOWFLOW;
        g.results.close();
        g.menu.open();
        const pages = g.menu.pages.map((p) => p.tab.textContent);
        g.menu._page(0);
        await g.ride(0.1);
        return pages;
    });
    if (out) await shot(out + "/menu.png");
    const errors = await run(() => {
        SNOWFLOW.menu.close();
        return SNOWFLOW.features.list.filter((e) => e.errors).map((e) => e.name);
    });
    if (errors.length) throw new Error("features with errors: " + errors.join(", "));
    if (!over.open) throw new Error("the results screen did not open");
    log("smoke passed");
    return { ride, over, menu };
};
