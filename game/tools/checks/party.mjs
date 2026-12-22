// Tag and Hot potato, alone, start to finish, and everything put back after.
//   npm run probe -- tools/checks/party.mjs
export default async ({ run, log }) => {
    const out = await run(async () => {
        const g = SNOWFLOW, party = g.features.by.party.party;
        const need = (ok, what) => { if (!ok) throw new Error(what); };
        const clean = (when, was) => {
            need(!party.play && !party.bots.length && !party.saved, `${when}: the game was not put away`);
            need(g.npcs.count === was.count, `${when}: ${g.npcs.count} riders asked for, ${was.count} before`);
            need(g.hound.enabled === was.hound, `${when}: the Drifthound's switch changed`);
            need(!party.marks.glow.isVisible && !party.marks.ball.isVisible, `${when}: marks left on the snow`);
            need(!document.querySelector(".pt-top, .pt-list"), `${when}: the readout is still up`);
            need([...document.querySelectorAll(".pt-tag, .pt-arrow")].every((e) => e.style.display !== "block"), `${when}: names or the arrow are still up`);
            need(g.character.ext.cap === was.cap && g.character.ext.thrust === 0, `${when}: top speed is ${g.character.ext.cap}`);
            need(g.features.by.party.state === null, `${when}: state is still set`);
        };
        const tally = { cpu: 0, frames: 0 };
        for (const k of ["idle", "pre", "step", "score", "draw"]) {
            const f = party[k].bind(party);
            party[k] = (dt) => { const t = performance.now(); const r = f(dt); if (party.play) { tally.cpu += performance.now() - t; tally.frames += k === "draw" ? 1 : 0; } return r; };
        }
        const was = { cap: g.character.ext.cap, count: g.npcs.count, hound: g.hound.enabled };
        const report = {};
        for (const kind of ["tag", "potato"]) {
            const seen = {};
            let last = 0, worst = 0;
            const watch = () => {
                const p = party.play;
                if (!p) return true;
                for (const e of p.events) if (e.n > last) { last = e.n; seen[e.kind] = (seen[e.kind] || 0) + 1; }
                for (const b of party.bots) if (p.phase === 1 && b.r) worst = Math.max(worst, Math.abs(b.r.ch.position.z - g.character.position.z));
                return g.results.isOpen;
            };
            const ride = (s) => g.ride(s, { fps: 30, drive: (i, t) => { i.tuck = 0.4; i.moveX = Math.sin(t * 0.8) * 0.5; }, each: watch });
            g.runs.start(kind);
            await ride(1);
            need(party.play?.kind === kind && party.bots.length === party.opts.bots, `${kind}: did not start`);
            // Restarted, quit, then played.
            g.runs.start(kind);
            await g.ride(0.1);
            need(party.bots.length === party.opts.bots, `${kind}: restarting left ${party.bots.length} riders`);
            g.runs.quit();
            await g.ride(0.1);
            clean(`${kind}, quit`, was);
            last = 0;
            g.runs.start(kind);
            await ride(22);
            // Between two balls nobody has it, for a few seconds at most.
            await g.ride(5, { fps: 30, each: () => watch() || !!party.play.held });
            need(party.play.phase === 1 && party.play.held, `${kind}: nobody has it after the count`);
            need(kind === "tag" ? seen.it > 1 : seen.throw > 1, `${kind}: nothing happened in 19 s: ${JSON.stringify(seen)}`);
            need(worst < 140, `${kind}: a rider got ${worst.toFixed(0)} m away`);
            // To the end, sooner.
            const p = party.play;
            if (kind === "tag") p.clock = 0.4;
            else for (const r of p.riders) if (r.id !== party.me) r.lives = Math.min(r.lives, r === p.held ? 1 : 0);
            if (kind === "potato") p.ball.fuse = Math.min(p.ball.fuse, 0.1);
            await ride(20);
            need(g.results.isOpen, `${kind}: no results at the end`);
            report[kind] = { seen, title: g.results.titleEl.textContent, score: g.results.scoreEl.textContent, farthest: Math.round(worst) };
            await g.ride(0.1);
            clean(`${kind}, finished`, was);
            g.results.close();
            g.runs.quit();
        }
        const errors = g.features.list.filter((e) => e.errors).map((e) => e.name);
        need(!errors.length, "features with errors: " + errors.join(", "));
        report.cpuMs = +(tally.cpu / tally.frames).toFixed(3);
        return report;
    });
    log("party check passed");
    return out;
};
