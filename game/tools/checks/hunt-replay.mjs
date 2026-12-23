/**
 * The kill in a replay: `npm run probe -- tools/checks/hunt-replay.mjs`
 *
 * A catch remains watchable when a timed run has no saved trick. Played again, the rider is
 * whole until the catch and in pieces after it, the blood is thrown again, and
 * when it is over every piece, the stain, the board and the camera are back as
 * they were behind the results. Needs the clips feature; passes without it.
 */
export default async ({ run }) => {
    const out = await run(async () => {
        const g = SNOWFLOW, { clips: v, hunt: f } = g.features.by, k = f.kill, h = g.hound, c = g.character;
        if (!v?.mark) return { log: ["no clips feature: nothing to check"], wrong: [] };
        const log = [], wrong = [];
        const must = (ok, what) => { if (!ok) wrong.push(what); };
        const tuck = (i) => { i.tuck = 1; };
        /** Everything of the scene a replay moves, as text. */
        const scene = () => {
            const o = {};
            const at = (m) => [m.position, m.rotationQuaternion].map((p) => p && [p.x, p.y, p.z, p.w].map((n) => n === undefined ? 0 : +n.toFixed(4))).join();
            for (const m of [...f.remains.meshes, ...h.meshes, h.root, g.board.mesh]) o[m.name] = m.isEnabled(false) + "," + at(m);
            Object.assign(o, {
                rope: f.remains.ropeMesh.isEnabled(false), figure: g.figure.bodyMesh.isVisible, drops: f.drops.count, t: k.t, on: k.on,
                stain: [f.field.center.x, f.field.center.y, f.field.open_],
                snow: f.field._targets.includes(g.terrain.material._textures.bloodTex), camera: at(g.rig.camera), rider: at(c),
            });
            return o;
        };
        g.npcs.setCount(0);
        await g.ride(3, { drive: tuck });
        for (const blood of [true, false]) {
            const say = blood ? "with blood" : "blood off";
            f.setBlood(blood);
            g.runs.start("score");
            await g.ride(2.5, { drive: tuck });
            h.surface({ pace: () => 1, escape: 0, lead: 1e9, points: 0, note: "" });
            const a = Math.atan2(c.velocity.x, c.velocity.z);
            h.x = c.position.x - Math.sin(a) * 1.6; h.z = c.position.z - Math.cos(a) * 1.6;
            h.heading = a; h.speed = c.speed; h.state = "chase"; h._sink = 0; h.stagger = 0; h.lungeCd = 9; h.lunge = 0.4; h._stateT = 5;
            await g.ride(16, { drive: tuck, each: () => g.results.isOpen });
            await g.ride(0.3);
            must(v.best?.info.title === "Eaten by the Drifthound" && v.bestBtn.textContent === "Watch the Drifthound catch", `${say}: no Drifthound fallback`);
            const before = scene();
            v.bestBtn.click();
            for (let n = 0; v.stage !== "film" && n < 700; n++) await g.ride(1 / 60, { render: true });
            must(v.stage === "film", `${say}: stuck in "${v.stage}"`);
            const shown = () => f.remains.meshes.filter((m) => m.isEnabled(false)).length;
            await g.ride(0.05);
            must(f.film.on && f.film.t < 0 && g.figure.bodyMesh.isVisible && !shown() && !f.film.field.open_, `${say}: not whole before the catch`);
            let most = 0;
            await g.ride(20, { each: () => { most = Math.max(most, f.drops.count); return f.film.t > 2.9 || v.stage !== "film"; } });
            must(!g.figure.bodyMesh.isVisible, `${say}: whole after the catch`);
            must(blood ? shown() > 14 && most > 100 && f.film.field.open_ : !shown() && !most && !f.film.field.open_, `${say}: ${shown()} pieces, ${most} drops`);
            log.push(`${say}: at ${f.film.t.toFixed(1)} s ${shown()} pieces, at most ${most} drops; tape ${f.film.reel.events.length} events, ${f.film.reel.n} moments`);
            for (let n = 0; v.stage && n < 1500; n++) {
                if (v.stage === "panel") v.backBtn.click();
                await g.ride(1 / 60);
            }
            must(g.results.isOpen && !f.film.on, `${say}: the results did not come back`);
            // The live scene waited, but for the frames on either side of the replay.
            const after = scene(), dt = after.t - before.t;
            must(dt < 0.1, `${say}: the live scene ran on ${dt.toFixed(2)} s`);
            for (const n of Object.keys(before)) {
                const [x, y] = [before[n], after[n]].map((s) => JSON.stringify(s));
                const same = n === "t" || n === "drops" || x.split(/[",[\]]+/).every((s, i) => {
                    const p = parseFloat(s), q = parseFloat(y.split(/[",[\]]+/)[i]);
                    return Number.isNaN(p) ? s === y.split(/[",[\]]+/)[i] : Math.abs(p - q) < 0.35;
                });
                must(same, `${say}: ${n} was ${x}, is ${y}`);
            }
            g.results.freeBtn.click();
            await g.ride(1.5, { drive: tuck });
            must(!k.on && !c.captor && g.figure.bodyMesh.isVisible, `${say}: still held after the results`);
        }
        f.setBlood(true);
        for (const e of g.features.list) if (e.errors) wrong.push(`errors in ${e.name}`);
        return { log, wrong };
    });
    for (const l of out.log) console.log(l);
    if (out.wrong.length) throw new Error(out.wrong.slice(0, 12).join("\n"));
    console.log("hunt replay: all good");
};
