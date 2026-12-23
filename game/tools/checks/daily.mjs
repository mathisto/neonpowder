// The daily run and challenge links, end to end, under a minute:
//   node tools/probe.mjs tools/checks/daily.mjs --url "?go=daily" --size 640x360
// Throws on the first thing that is wrong. The mountains themselves are
// checked on the CPU, by tools/checks/seeds.mjs.
export default async ({ run, page, log }) => {
    const must = (ok, what, seen) => {
        if (!ok) throw new Error(`${what}${seen === undefined ? "" : ": " + JSON.stringify(seen)}`);
        log("ok  " + what);
    };
    // Pasting a link into a tab that is already on its mountain only changes
    // the part after "#": the game has to notice and load again by itself.
    const follow = async (link) => {
        await run((l) => { globalThis.before = true; location.hash = "run=" + l; }, link);
        await page.waitForFunction(() => !globalThis.before && globalThis.SNOWFLOW, null, { timeout: 60000 });
    };

    // ---- the daily run, twice: the first counts, the second is practice
    const day = await run(async () => {
        const g = SNOWFLOW, d = g.features.by.daily, out = { runs: [] };
        g.hound.setMode("off");
        out.url = location.search;
        await g.ride(0.1);
        out.brief = d.briefing.isOpen;
        // The bake on the GPU and the CPU's own copy of the hash must put the
        // same kickers in the same places.
        const hf = g.terrain.heightfield, t = hf.texelWorld;
        out.gpu = [];
        for (const k of g.park.featuresIn(-150, 40, 150, 400)) {
            if (k.pipe || k.runout || k.rail || out.gpu.length >= 12) continue;
            const x = k.x + k.dx * (k.L - 0.6), z = k.z + k.dz * (k.L - 0.6);
            const i = Math.floor((x - hf.origin.x) / t), j = Math.floor((z - hf.origin.y) / t);
            const px = await hf.heightTex.readPixels(0, 0, null, true, false, i, j, 1, 1);
            const cx = hf.origin.x + (i + 0.5) * t, cz = hf.origin.y + (j + 0.5) * t;
            out.gpu.push([g.park.featureHeight(cx, cz), Math.abs(px[0] - g.terrain.heightAt(cx, cz))]);
        }
        const once = async (seconds, fps) => {
            let start = null;
            await g.ride(seconds, {
                fps,
                drive: (i, s) => {
                    i.tuck = 1;
                    i.jumpHeld = s % 3 > 1.6 && s % 3 < 2.1;
                    // Short ollies no longer guarantee enough rotation to score.
                    // Bank a deliberate grab so a personal-best line is saved.
                    i.grab = g.character.grounded ? 0 : 1;
                    i.moveX = g.character.grounded ? Math.sin(s) * 0.5 : 0;
                },
                each: () => {
                    // The first live step is one frame past the start.
                    if (!start && d.recorder.on) {
                        start = g.npcs.riders.map((r) => [r.kind, r.gear, r.ch.position.x, r.ch.position.z]);
                    }
                },
            });
            const n = d.recorder.buf.n, b = d.recorder.buf;
            g.runs.finish("", { bank: true });
            await g.ride(0.1);
            await new Promise((r) => setTimeout(r, 100));
            out.runs.push({
                fps, n, score:d.recorder.last.score, t: d.recorder.t, x: b.x[0], z: b.z[0], speed: b.speed, npcs: start,
                board: g.runs.history.at(-1).board, title: g.results.titleEl.textContent,
                card: document.querySelector(".daily-card-text")?.textContent, cards: document.querySelectorAll(".daily-card").length,
                scored: localStorage.getItem("neonpowder.daily.v1"),
            });
        };
        d.briefing.buttons[0].click();
        await once(12, 60);
        g.results.close();
        await g.ride(0.05);
        g.runs.start("daily");
        await once(9, 30);
        out.date = d.date;
        const { encodeRun } = await import("/src/features/daily/codec.js");
        d.recorder.last.name = "<img src=x>Ana";
        out.link = await encodeRun(d.recorder.last);
        out.last = { score: d.recorder.last.score, n: d.recorder.last.n };
        out.errors = g.features.by && g.features.list.find((e) => e.name === "daily").errors;
        return out;
    });
    must(day.brief && /^\?seed=[0-9a-f]{8}$/.test(day.url), "?go=daily opens today's mountain and says so", day.url);
    must(day.gpu.length > 3 && day.gpu.every(([h, e]) => h > 0.3 && e < 0.35), "the GPU and the CPU put the same kickers in the same places", day.gpu);
    const [a, b] = day.runs;
    must(Math.hypot(a.x, a.z) < 1e-6 && a.speed === 10 && b.x === a.x && b.z === a.z && b.speed === a.speed, "both runs start on the same spot at 10 m/s", [a.x, a.z, a.speed, b.speed]);
    const same = (p, i) => p[0] === b.npcs[i]?.[0] && p[1] === b.npcs[i][1] && Math.hypot(p[2] - b.npcs[i][2], p[3] - b.npcs[i][3]) < 1.5;
    must(a.npcs.length > 10 && a.npcs.length === b.npcs.length && a.npcs.every(same), "with the same other riders in the same places", [a.npcs, b.npcs]);
    must(a.board === day.date && b.board === day.date + " practice" && /practice/i.test(b.title), "the first counts, the second is practice", [a.board, b.board, b.title]);
    must(a.scored === b.scored && JSON.parse(a.scored)[day.date], "and does not touch the scored run", b.scored);
    must(Math.abs(a.n / 5 - a.t) < 0.41 && Math.abs(b.n / 5 - b.t) < 0.41, "the recorder keeps time at 60 and at 30 fps", [a.n, a.t, b.n, b.t]);
    must(b.cards === 1 && b.card.includes("practice") && a.card.includes("?go=daily"), "one card, with the link to the daily", b.card);
    must(day.link.length < 1200, "nine seconds make a short link", day.link.length);
    must(!day.errors, "no errors in the feature");

    must(day.runs.some(r => r.score > 0), "the rider banked a scored line", day.runs.map(r=>r.score));

    // ---- the link, opened fresh
    await follow(day.link);
    const c = await run(async () => {
        const g = SNOWFLOW, d = g.features.by.daily, out = {};
        g.stop();
        g.menu.setQuality("balanced");
        g.hound.setMode("off");
        await g.ride(0.1);
        out.text = d.briefing.dialog.innerText;
        out.injected = document.querySelectorAll(".daily-brief img, .daily-tags img").length;
        out.lines = [...g.tracks.lines.keys()].sort();
        d.briefing.buttons[0].click();
        const f = d.friend, off = [];
        let shown = 0;
        const cost = [];
        for (const phase of ["pre", "score", "draw"]) {
            const f = d[phase];
            d[phase] = (dt) => {
                const t = performance.now();
                f.call(d, dt);
                cost.push(performance.now() - t);
            };
        }
        await g.ride(7, {
            drive: (i) => { i.tuck = 1; },
            each: () => {
                if (!d.ghost.visible) return;
                shown++;
                const t = d.recorder.t, i = Math.round(t * 5);
                if (Math.abs(t * 5 - i) < 0.02 && i < f.n) off.push(Math.hypot(d.ghost._state.x - f.x[i], d.ghost._state.z - f.z[i]));
            },
        });
        out.mode = g.runs.mode.id;
        cost.sort((x, y) => x - y);
        out.cost = { msPerFrame: +(cost.reduce((q, v) => q + v, 0) * 3 / cost.length).toFixed(2), worst: +cost.slice(-4)[0].toFixed(1), one: +cost.at(-1).toFixed(1) };
        out.shown = shown;
        out.off = Math.max(...off);
        out.checked = off.length;
        out.hud = d._hud.textContent;
        g.runs.finish("", { bank: true });
        await g.ride(0.1);
        out.rows = g.results.dialog.querySelector(".pr-stats").textContent;
        g.results.close();
        // The same race again: the ghost starts over with the rider.
        g.runs.start();
        let again = 0, apart = 0;
        await g.ride(4, {
            drive: (i) => { i.tuck = 1; },
            each: () => {
                if (!d.ghost.visible) return;
                again++;
                const i = Math.min(f.n - 1, Math.round(d.recorder.t * 5));
                apart = Math.max(apart, Math.hypot(d.ghost._state.x - f.x[i], d.ghost._state.z - f.z[i]));
            },
        });
        out.again = [again, apart];
        g.runs.quit();
        await g.ride(0.1);
        // Riding along the carved line is riding in a track.
        const l = g.tracks.lines.get("friend"), k = Math.floor(l.x.length / 2);
        const ch = g.character, p = ch.position.clone(), face = ch.facing;
        ch.position.x = l.x[k]; ch.position.z = l.z[k]; ch.facing = l.yaw[k];
        g.tracks.sense(ch);
        out.inTrack = g.tracks.inTrack;
        ch.position.copyFrom(p);
        ch.facing = face;
        out.errors = g.features.list.find((e) => e.name === "daily").errors;
        return out;
    });
    log("cost " + JSON.stringify(c.cost));
    must(c.text.includes("Ana") && !c.text.includes("<") && !c.injected, "a link says who rode it, as text", c.text);
    must(c.shown > 300 && c.checked > 10 && c.off < 0.1, "the ghost rides the recorded line", [c.shown, c.checked, c.off]);
    must(c.again[0] > 180 && c.again[1] < 6, "and again on the next try", c.again);
    must(c.lines.join() === "best,friend" && c.inTrack, "both lines are carved, and fast to ride in", c.lines);
    must(/Ana/.test(c.hud) && /You (win|lose)|A tie/.test(c.rows), "the race reads on the HUD and in the results", [c.hud, c.rows]);
    must(!c.errors, "no errors in the feature");

    // ---- a damaged link
    await follow(day.link.slice(0, 200));
    const bad = await run(async () => {
        SNOWFLOW.stop();
        await SNOWFLOW.ride(0.05);
        return SNOWFLOW.features.by.daily.briefing.dialog.innerText;
    });
    must(/damaged/.test(bad), "a damaged link says so", bad);
    return "daily check passed";
};
