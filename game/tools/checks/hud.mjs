/** Contextual visibility and coaching state against the real hidden game. */
export default async ({ run, log }) => {
    const result = await run(async () => {
        const g = SNOWFLOW;
        const { hudSettings, HUD_DEFAULTS, setHudSetting, hudAttention } = await import("/src/ui/hudSettings.js");
        const { recordsView, historyView } = await import("/src/ui/hud.js");
        const { Coach } = await import("/src/ui/coach.js");
        const saved = { ...hudSettings }, hound = g.hud.hound;
        const progress = localStorage.getItem("neonpowder.tips.v2");
        const must = (v, why) => { if (!v) throw new Error(why); };
        let coach;
        try {
            for (const [key, value] of Object.entries(HUD_DEFAULTS)) setHudSetting(key, value);
            g.runs.quit();
            g.hud.update(0);
            must(!g.hud.root.hasAttribute("aria-live"), "whole HUD is a live region");
            must(!g.hud.root.querySelector(".hud-records"), "records are attached while riding");
            must(g.hud.scoreValue.hidden && g.hud.speedEl.hidden, "free-ride defaults show score/speed");
            must(recordsView(g.tricks).querySelector("dd"), "on-demand records are unavailable");
            must(historyView(g.hud).querySelector("h2"), "on-demand history is unavailable");
            const goal = g.features.by.goals.board.open[0];
            must(goal, "no goals available to pin");
            g.features.by.goals.board.choose(goal.id);
            await g.ride(0.1);
            must(g.hud.root.querySelector(".gl-row").hidden, "practice is counting the next run’s goal");
            g.runs.start("score");
            await g.ride(0.1);
            must([...g.hud.root.querySelectorAll(".gl-row")].filter((e) => !e.hidden).length === 1, "pin shows more than one goal");
            g.runs.quit();
            setHudSetting("textScale", 2);
            must(g.hud.root.style.getPropertyValue("--hud-scale") === "2", "text scale not applied");
            setHudSetting("preset", "hidden");
            g.hud.hound = { state: "chase", gap: 12 };
            g.hud.update(0);
            must(getComputedStyle(g.hud.houndEl).visibility === "visible", "hidden mode lost opted-in danger");
            setHudSetting("danger", false);
            must(getComputedStyle(g.hud.houndEl).visibility === "hidden", "explicit danger hiding ignored");
            g.hud.hound = hound;
            setHudSetting("preset", "contextual");
            setHudSetting("danger", true);
            g.runs.start("score");
            await g.ride(0.1);
            must(!g.hud.scoreValue.hidden && g.hud.timer.classList.contains("on"), "event lost score or clock");
            g.runs.quit();

            coach = new Coach();
            coach.reset();
            hudAttention.safe = true;
            hudAttention.priority = "riding";
            const ch = { grounded: true, speed: 10, jumped: 0 };
            coach._gap = 0;
            coach._riding = 3;
            coach.update(0.1, ch, [], "free");
            must(coach.progress.jump?.offered && !coach.seen.jump, "offering counts as learning");
            coach.update(6, ch, [], "free");
            must(!coach.seen.jump, "tip timeout counts as learning");
            coach.practice("jump");
            coach.update(0.1, ch, [], "free");
            ch.jumped = 1;
            coach.update(0.1, ch, [], "free");
            must(coach.seen.jump && !coach.selected, "demonstration failed to complete practice");
            const reload = new Coach();
            const persisted = reload.seen.jump;
            reload.dispose();
            must(persisted, "demonstration did not persist");
            return { defaultQuiet: true, onePin: true, hiddenDanger: true, eventClock: true, coaching: true };
        } finally {
            coach?.dispose();
            if (progress === null) localStorage.removeItem("neonpowder.tips.v2");
            else localStorage.setItem("neonpowder.tips.v2", progress);
            g.runs.quit();
            g.hud.hound = hound;
            for (const [key, value] of Object.entries(saved)) setHudSetting(key, value);
            g.hud.update(0);
        }
    });
    log("HUD checks passed");
    return result;
};
