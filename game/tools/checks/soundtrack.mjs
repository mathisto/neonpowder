// The music's triggers and the aurora hour, in the game. The sound itself is
// measured by tools/checks/music.mjs, without the GPU.
//   npm run probe -- tools/checks/soundtrack.mjs --size 640x360
export default async ({ run, log }) => {
    // ------------------------------------------------ what counts as an air
    const music = await run(async () => {
        const g = SNOWFLOW, ch = g.character, st = g.features.by.soundtrack;
        g.hound.setEnabled(false);
        g.npcs.setCount(0);
        g.sfx._start();
        // The clock is stopped, so the move only happens while time is ridden.
        const place = async (x, z, o) => { let there = false; g.placeRider(x, z, o).then(() => (there = true)); while (!there) await g.ride(0.02); };
        const lands = [], ups = [];
        let up = false, at = 0;
        const land = g.music.land.bind(g.music);
        g.music.land = (k) => { lands.push(+k.toFixed(2)); land(k); };
        const fly = async (hold, launch) => {
            const n0 = lands.length;
            ups.length = 0;
            await place(-9, 30, { speed: 16 });
            if (launch) ch.launchFrom("kicker", 0, launch, 16);
            let air = 0;
            await g.ride(5, {
                drive: (i, t) => { i.jumpHeld = hold > 0 && t > 0.1 && t < 0.1 + hold; },
                each: (t) => {
                    if (st.music.up && !up) { at = ch.airTime; ups.push(+at.toFixed(2)); }
                    up = st.music.up;
                    if (ch.report?.kind === "air" && ch.report.airTime > 0.25) { air = ch.report.airTime; return true; }
                    return t > 4.5;
                },
            });
            await g.ride(0.1);
            return { air: +air.toFixed(2), letGoAt: ups[0] ?? null, landed: lands.length - n0 };
        };
        const out = { tap: await fly(0.05), half: await fly(0.4), full: await fly(1.2), kicker: await fly(0, 13) };
        st.music.on = false;
        out.off = await fly(0, 13);
        st.music.on = true;
        const mix = g.music.mix;
        for (let i = 0; i < 100 && !g.music.src; i++) await new Promise((r) => setTimeout(r, 50));
        out.track = g.music.track?.title;
        out.playing = !!g.music.src && mix.beat > 0;
        return out;
    });
    log(JSON.stringify(music));
    const need = (ok, what) => { if (!ok) throw new Error(what); };
    need(music.tap.letGoAt === null && music.tap.landed === 0, "a tap of the jump let the music go");
    need(music.kicker.letGoAt !== null && music.kicker.letGoAt < 0.2 && music.kicker.landed === 1, "a kicker's air did not drop and land the music");
    need(music.off.landed === 0, "the music reacts with the option off");
    need(music.playing, "no track is playing");

    // ------------------------------------------------------- the aurora hour
    const aurora = await run(async () => {
        const g = SNOWFLOW, ch = g.character, A = g.features.by.soundtrack.aurora, T = g.tricks;
                const place = async (x, z, o) => { let there = false; g.placeRider(x, z, o).then(() => (there = true)); while (!there) await g.ride(0.02); };
        const out = {}, tuck = (i) => { i.tuck = 0.4; };
        g.night.setEnabled(false, true);
        out.byDay = A.start();
        g.night.setEnabled(true, true);
        // A mode with its own rules keeps it away, and ends one that is on.
        const mode = g.runs.mode;
        g.runs.mode = { ...mode, fair: true };
        g.runs.state = "run";
        g.runs.left = 100;
        out.inFairMode = A.start();
        g.runs.state = "free";
        g.runs.mode = mode;

        await place(-9, 30, { speed: 14 });
        A.wait = 0.5;
        // Gravity may change only between flights.
        let inAir = null, broke = 0, t0 = 0;
        const watch = () => {
            if (ch.grounded || ch.rail) inAir = null;
            else if (inAir === null) inAir = ch.ext.gravity;
            else if (ch.ext.gravity !== inAir) broke++;
        };
        const hop = (i, t) => { i.tuck = 0.4; i.jumpHeld = t % 2.5 < 1.1; };
        t0 = await g.ride(20, { drive: hop, each: () => { watch(); return A.active; } });
        out.startedAfter = +t0.toFixed(1);
        out.at = { gravity: ch.ext.gravity, clears: T.gain.over, swell: A.swell };
        out.clock = null;
        await g.ride(4, { drive: hop, each: watch });
        out.clock = g.hud.region("top").textContent;
        // Run the clock out in the middle of a flight.
        A.left = 0.6;
        await g.ride(3, { drive: tuck, each: () => { watch(); return ch.grounded; } });
        A.left = 0.6;
        A.phase = "on";
        await g.ride(0.02); // it takes hold on the snow
        ch.launchFrom("jump", 0, 16, 16);
        await g.ride(1.2, { each: watch });
        out.held = { phase: A.phase, gravity: ch.ext.gravity, clears: T.gain.over, says: g.hud.region("top").textContent };
        await g.ride(6, { each: () => { watch(); return ch.grounded; } });
        await g.ride(0.1);
        out.after = { phase: A.phase, gravity: ch.ext.gravity, clears: T.gain.over };
        await g.ride(7, { drive: tuck, each: watch });
        out.gone = { phase: A.phase, swell: A.swell, next: Math.round(A.wait), hud: g.hud.region("top").textContent };
        out.broke = broke;
        return out;
    });
    log(JSON.stringify(aurora));
    need(aurora.byDay === false && aurora.inFairMode === false, "the aurora began by day or in a fair mode");
    need(aurora.startedAfter > 10 && aurora.startedAfter < 16, `the aurora peaked after ${aurora.startedAfter} s`);
    need(aurora.at.gravity === 0.6 && aurora.at.clears === 2, "no eased gravity or double clears in the aurora hour");
    need(aurora.held.phase === "hold" && aurora.held.gravity === 0.6 && aurora.held.clears === 2, "the aurora dropped the rider in mid-air");
    need(aurora.after.gravity === 1 && aurora.after.clears === 1, "gravity or points did not go back");
    need(aurora.gone.swell === 0 && !/aurora/i.test(aurora.gone.hud), "the aurora did not clear up after itself");
    need(aurora.broke === 0, `gravity changed ${aurora.broke} times in mid-air`);

    const errors = await run(() => SNOWFLOW.features.list.filter((e) => e.errors).map((e) => e.name));
    need(!errors.length, "features with errors: " + errors.join(", "));
    log("soundtrack check passed");
};
