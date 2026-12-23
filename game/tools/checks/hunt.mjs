/**
 * The Drifthound's hunts, end to end: `npm run probe -- tools/checks/hunt.mjs`
 *
 * It comes near the end of a timed run and not before, a catch ends the run
 * mid-manual as on the snow, a jump over the lunge does not, and every way out
 * of the scene (the results screen, a restart in the middle, the menu, free
 * riding) gives back a whole rider and a free camera. Throws on the first
 * thing that is wrong.
 */
export default async ({ run }) => {
    await run(async () => {
        const sfx = SNOWFLOW.sfx;
        sfx._start();
        const start = performance.now();
        while (!sfx.houndCall && performance.now() - start < 10000) await new Promise(resolve => setTimeout(resolve, 50));
        if (!(sfx.houndCall?.duration > 3)) throw Error("Drifthound effect failed to decode");
        sfx.beast("howl", 1);
        sfx.howl();
        if (sfx.lastCall?.source.buffer !== sfx.houndCall) throw Error("Drifthound call was not routed");
    });
    const out = await run(async () => {
        const g = SNOWFLOW, f = g.features.by.hunt, k = f.kill, h = g.hound, c = g.character, log = [];
        const wrong = [];
        const must = (ok, what) => {
            if (!ok) wrong.push(`${what} ${JSON.stringify({ t: k.t, on: k.on, hound: h.state, run: g.runs.state, left: g.runs.left, bail: c.bail })}`);
        };
        const tuck = (i) => { i.tuck = 1; };
        g.npcs.setCount(0);
        h.setMode("timed");
        await g.ride(2, { drive: tuck });

        /** Put it on the rider's heels, mid-lunge. */
        const pounce = (back = 1.6) => {
            h.surface({ pace: () => 1, escape: 0, lead: 1e9, points: 0, note: "" });
            const a = Math.atan2(c.velocity.x, c.velocity.z);
            h.x = c.position.x - Math.sin(a) * back; h.z = c.position.z - Math.cos(a) * back;
            h.heading = a; h.speed = c.speed; h.state = "chase"; h._sink = 0; h.stagger = 0; h.lungeCd = 9; h.lunge = 0.4; h._stateT = 5;
        };
        const whole = (what) => {
            must(!k.on && !c.captor && c.bail <= 0, what + ": still held");
            must(g.figure.bodyMesh.isVisible && g.figure.clothMesh.isVisible && g.board.mesh.isVisible, what + ": rider hidden");
            must((g.timeScale ?? 1) === 1, what + ": still slow");
            const d = Math.hypot(g.rig.camera.position.x - c.position.x, g.rig.camera.position.z - c.position.z);
            must(d < 14, `${what}: camera ${d.toFixed(1)} m off`);
        };

        // Free riding: it stays away unless asked for.
        h.wait = 0;
        await g.ride(1, { drive: tuck });
        must(h.state === "away", "hunted in free riding");
        h.setMode("always");
        h.wait = 0;
        await g.ride(0.5, { drive: tuck });
        must(h.state !== "away", "did not hunt in free riding when asked to");
        h.setMode("off");
        must(h.state === "away", "still there when turned off");
        h.setMode("timed");

        // A timed run: with about 30 s left, not before.
        g.runs.start("score");
        await g.ride(0.2, { drive: tuck });
        g.runs.left = 31.5;
        await g.ride(1, { drive: tuck });
        must(h.state === "away", "came early");
        await g.ride(1, { drive: tuck });
        must(h.state === "rising" || h.state === "chase", "did not come");
        log.push(`came with ${g.runs.left.toFixed(1)} s left`);

        // The same scene at any frame rate.
        const ends = [];
        for (const fps of [30, 60, 144]) {
            pounce();
            const left = g.runs.left;
            await g.ride(0.15, { drive: tuck, fps });
            must(k.on && c.captor, `not caught at ${fps} fps`);
            const far = new Set();
            await g.ride(14, {
                fps, each: () => {
                    for (const b of f.remains.doll.bodies) {
                        const out = Math.hypot(b.x[0] - k.fx, b.x[2] - k.fz), up = b.x[1] - g.terrain.heightAt(b.x[0], b.x[2]);
                        // The board slides a long way; the body does not.
                        if (b.on && !(out < (b === f.remains.board ? 160 : 40) && up > -1 && up < 8)) far.add(`${b.name} ${out.toFixed(0)} m out, ${up.toFixed(1)} m up`);
                    }
                    return g.results.isOpen;
                },
            });
            must(g.results.isOpen, `no results at ${fps} fps`);
            must(!far.size, `got away at ${fps} fps: ${[...far].slice(0, 4).join("; ")}`);
            must(!f.remains.joints.waist.on && !f.remains.joints.neck.on, `still in one piece at ${fps} fps`);
            must(Math.abs(g.runs.left - left) < 0.3, "the clock ran on");
            must(g.runs.history.at(-1).cause === "Eaten by the Drifthound", "wrong cause");
            const p = f.remains.parts.pelvis.x;
            ends.push(Math.hypot(p[0] - k.fx, p[2] - k.fz).toFixed(1));
            g.results.againBtn.click();
            await g.ride(1.2, { drive: tuck, fps });
            whole(`after the results at ${fps} fps`);
            must(g.runs.state === "run", "did not ride again");
            must(f.field.open_, "the stain went");
        }
        log.push(`hips from the middle of the stain at 30, 60, 144 fps: ${ends.join(", ")} m`);

        // A proper jump goes over the lunge.
        pounce(1.2);
        c.launchFrom("test", c.velocity.x, 9, c.velocity.z);
        c.position.y += 1.7;
        await g.ride(0.3);
        must(!k.on, "caught in the air");
        await g.ride(1.5);

        // Mid-manual, then a restart in the middle of it.
        c.pressDir = 1;
        pounce();
        await g.ride(0.1, { drive: (i) => { i.lean = 1; } });
        must(k.on, "a manual saved the rider");
        await g.ride(4, { each: () => k.t > 1.5 });
        await g.ride(0.02, { drive: (i) => { i.runPressed = true; } });
        await g.ride(0.6, { drive: tuck });
        whole("after a restart");
        must(g.runs.state === "run", "restart lost");

        // Left through the menu in the slow motion.
        pounce();
        await g.ride(4, { each: () => k.t > 2.45 });
        must(k.on, "not caught");
        g.runs.quit();
        await g.ride(0.6, { drive: tuck });
        whole("after leaving");

        // Someone else takes the rider.
        pounce();
        await g.ride(4, { each: () => k.t > 1 });
        const x = c.position.x + 30, z = c.position.z + 60;
        g.placeRider(x, z, { facing: 0, speed: 8 });
        await g.ride(0.4, { drive: tuck });
        whole("after being placed");
        must(Math.hypot(c.position.x - x, c.position.z - z) < 15, "dragged back");

        // Free riding: fades, and rides on.
        pounce();
        await g.ride(16, { each: () => !k.on && k.t > 1 });
        await g.ride(1.2, { drive: tuck });
        whole("after a catch in free riding");
        must(Math.hypot(c.position.x - k.fx, c.position.z - k.fz) > 30, "not further down the hill");

        // Blood off: the same ending, nothing to see.
        f.setBlood(false);
        pounce();
        await g.ride(4, { each: () => k.t > 2.6 });
        must(k.on && !f.drops.count && !f.remains.parts.chest.mesh.isEnabled() && !g.figure.bodyMesh.isVisible, "blood shown with blood off");
        f.setBlood(true);
        await g.ride(16, { each: () => !k.on });

        // Its own mode ends one way.
        g.runs.start("hunt");
        await g.ride(12, { drive: tuck, each: () => h.state === "chase" });
        must(h.state === "chase" && f.wave === 1, "the hunt did not start");
        pounce();
        await g.ride(14, { each: () => g.results.isOpen });
        must(g.runs.history.at(-1).mode === "hunt" && g.runs.history.at(-1).value > 5, "no time for the hunt");
        g.results.freeBtn.click();
        await g.ride(1, { drive: tuck });
        whole("after the hunt");

        // Lasting to the buzzer.
        g.runs.start("score");
        await g.ride(0.2, { drive: tuck });
        g.runs.left = 1;
        await g.ride(0.5, { drive: tuck });
        const s0 = g.tricks.score;
        await g.ride(3, { drive: tuck, each: () => g.results.isOpen });
        must(g.results.isOpen, "no results after the buzzer");
        must(g.runs.history.at(-1).score >= s0 + 5000, "no points for lasting");
        g.results.freeBtn.click();
        await g.ride(0.2);
        return { log, wrong };
    });
    for (const l of out.log) console.log(l);
    if (out.wrong.length) throw new Error(out.wrong.join("\n"));
    console.log("hunt: all good");
};
