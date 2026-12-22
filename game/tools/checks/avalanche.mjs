/**
 * Avalanche check: `npm run probe -- tools/checks/avalanche.mjs` (about 40 s).
 *
 * Scripted riders ride the mode and the rest is put back afterward:
 *   - one who brakes is caught at once, one who rides without a plan in about
 *     30 to 45 s (each at its own frame rate);
 *   - the burial ends the run, and closing the results, restarting in the
 *     middle of it or quitting gives back the rider, the figure and the sound;
 *   - a small one in free riding is warned of, comes, and can be outrun.
 * AV_LONG=1 also rides the good rider for 90 s and more, which takes minutes.
 */

/** A rider for `ride({ drive })`: follows the run and steers round what stands in it. */
export function installPilot() {
    globalThis.avPilot = (kind, seed, fps) => {
        const g = SNOWFLOW, ch = g.character, h = 1 / fps;
        let r = seed * 7919 + 13, charge = -1, nextJump = 9, moodT = 0, mood = 0;
        const rnd = () => ((r = (Math.imul(r, 1103515245) + 12345) >>> 0) / 4294967296);
        return (inp, t) => {
            const p = ch.position;
            inp.moveX = inp.moveZ = inp.tuck = inp.brake = 0;
            inp.jumpHeld = inp.jumpPressed = inp.jumpReleased = false;
            // The clearest of 17 headings that also stays near the middle of the run.
            const solids = [];
            const add = (x, z, sr) => solids.push([x, z, sr || 0.5]);
            g.trees.forEachSolidNear(p.x - 45, p.z, p.x + 45, p.z + 65, add);
            g.lifts.forEachSolidNear(p.x - 45, p.z, p.x + 45, p.z + 65, add);
            for (const q of g.night.pylons.values()) add(q.x, q.z, 0.8);
            const mid = globalThis.avCenter(Math.round(p.x / 300), p.z + 60);
            let want = 0, best = -1e9;
            for (let i = -8; i <= 8; i++) {
                const a = i * 0.09, sx = Math.sin(a), cz = Math.cos(a);
                let clear = 60;
                for (const [x, z, sr] of solids) {
                    const dx = x - p.x, dz = z - p.z, f = dx * sx + dz * cz;
                    if (f > 0 && Math.abs(dx * cz - dz * sx) < sr + 1.6) clear = Math.min(clear, f);
                }
                const s = clear * 2 - Math.abs(p.x + sx * 60 - mid) * 0.35 - Math.abs(a - ch.facing) * 8;
                if (s > best) { best = s; want = a; }
            }
            if (kind === "mediocre") want += 0.42 * Math.sin(t * 1.15);
            const steer = Math.max(-1, Math.min(1, (want - ch.facing) * 2.2));
            const down = ch.grounded && !ch.rail;
            if (down && Math.abs(steer) > 0.06) inp.moveX = steer;
            if (kind === "brake") inp.brake = t > 4 ? 1 : 0;
            if (kind === "mediocre") {
                if (t > moodT) { moodT = t + 2 + 3 * rnd(); mood = rnd(); }
                inp.tuck = mood > 0.75 ? 1 : 0;
                inp.brake = mood < 0.12 ? 0.35 : 0;
            }
            if (kind !== "good") return;
            // Tucks all the way, with a charged 180 every few seconds.
            inp.tuck = 1;
            if (charge >= 0) {
                charge += h;
                if (charge < 0.62) inp.jumpHeld = true;
                else { inp.jumpReleased = true; charge = -1; }
            } else if (down && t > nextJump && Math.abs(steer) < 0.25 && ch.bail <= 0) {
                charge = 0;
                inp.jumpHeld = inp.jumpPressed = true;
                nextJump = t + 5 + 3 * rnd();
            }
            if (!down && !ch.rail && ch.launch === "jump") {
                inp.tuck = 0;
                if (Math.abs(ch.spin) < 2.2) inp.moveX = 1;
            }
        };
    };
    /** Ride the mode until caught; what came of it. */
    globalThis.avRide = async (kind, seed, fps, max) => {
        const g = SNOWFLOW, av = g.features.by.avalanche;
        g.runs.start("avalanche");
        const hands = avPilot(kind, seed, fps), trace = [];
        let bails = 0, was = 0, n = 0, t = max;
        await g.ride(max, {
            fps, drive: hands,
            each: (s) => {
                const b = g.character.bail;
                if (b > 0 && was <= 0) bails++;
                was = b;
                if (n++ % (fps * 6) === 0) trace.push(`${Math.round(av.lead)}/${Math.round(g.character.speed)}/${Math.round(av.front.v)}`);
                if (av.phase !== "caught") return false;
                t = s;
                return true;
            },
        });
        return {
            kind, seed, fps, seconds: +t.toFixed(1), meters: Math.round(av.dist), bails, surfs: av.surfs,
            edge: +av.edgeTime.toFixed(1), score: Math.round(g.tricks.score), trace: trace.join(" "),
        };
    };
    /** What must be back to normal when no avalanche has the rider. */
    globalThis.avState = () => {
        const g = SNOWFLOW, av = g.features.by.avalanche, ch = g.character;
        return {
            phase: av.phase, captor: !!ch.captor, hidden: !!av._hidden, white: +av.whiteEl.style.opacity, veil: +av.veilEl.style.opacity,
            muffled: av.sound._muffled, cap: ch.ext.cap, thrust: ch.ext.thrust, bail: ch.bail > 0.95, run: g.runs.state,
            height: +(ch.position.y - g.terrain.heightAt(ch.position.x, ch.position.z)).toFixed(2), line: av.lineEl.classList.contains("on"),
        };
    };
}

export async function install(run) {
    await run(installPilot);
    await run(async () => {
        SNOWFLOW.sfx._start(); // no key press here to start the sound
        globalThis.avCenter = (await import("/src/world/trees.js")).pisteCenter;
    });
}

export default async ({ run, log }) => {
    await install(run);
    const fail = [];
    const ok = (what, pass, got) => {
        log(`${pass ? "ok  " : "FAIL"} ${what}${got === undefined ? "" : ` (${typeof got === "string" ? got : JSON.stringify(got)})`}`);
        if (!pass) fail.push(what);
    };
    const normal = (s) => s.phase === "off" && !s.captor && !s.hidden && s.white === 0 && s.veil === 0
        && s.muffled === 0 && s.cap === 36 && s.thrust === 0 && !s.line;

    // Braking: caught at once, buried, and the run ends with its cause.
    const brake = await run(() => avRide("brake", 1, 60, 30));
    ok("a rider who brakes is caught at once", brake.seconds < 14, `${brake.seconds} s`);
    const end = await run(async () => {
        const g = SNOWFLOW, av = g.features.by.avalanche;
        await g.ride(1, { fps: 60 });
        const mid = { captor: !!g.character.captor };
        await g.ride(1.2, { fps: 60 });
        const buried = av.phase;
        await g.ride(4, { fps: 60, each: () => g.results.isOpen });
        const h = g.runs.history.at(-1);
        return { mid, buried, muffled: av.sound._muffled, open: g.results.isOpen, cause: h?.cause, mode: h?.mode, value: h?.value };
    });
    ok("the burial ends the run", end.mid.captor && end.buried === "buried" && end.muffled === 1 && end.open && end.mode === "avalanche" && /Caught/.test(end.cause || ""), end);
    const after = await run(async () => {
        SNOWFLOW.results.close();
        await SNOWFLOW.ride(1, { fps: 60 });
        return avState();
    });
    ok("closing the results digs the rider out", normal(after) && after.run === "free", after);

    // Restarted in the tumble, and quit from the burial.
    const again = await run(async () => {
        await avRide("brake", 1, 30, 30);
        await SNOWFLOW.ride(0.5, { fps: 30 });
        SNOWFLOW.runs.start("avalanche");
        await SNOWFLOW.ride(0.5, { fps: 30 });
        const s = avState();
        await SNOWFLOW.ride(20, { fps: 30, drive: (i, t) => { i.brake = t > 2 ? 1 : 0; }, each: () => SNOWFLOW.features.by.avalanche.phase === "buried" });
        SNOWFLOW.runs.quit();
        await SNOWFLOW.ride(0.5, { fps: 30 });
        return [s, avState()];
    });
    ok("a restart in the tumble starts clean", again[0].phase === "calm" && !again[0].captor && !again[0].hidden && again[0].white === 0 && again[0].muffled === 0, again[0]);
    ok("quitting from the burial gives everything back", normal(again[1]) && again[1].run === "free", again[1]);

    // A plain rider.
    // (Other riders are not scripted: knocked over by one, a second try counts.)
    let plain;
    for (const seed of [2, 1]) {
        plain = await run((s) => avRide("mediocre", s, 30, 80).then((r) => (SNOWFLOW.runs.quit(), r)), seed);
        if (plain.seconds > 26 || !plain.bails) break;
    }
    ok("a mediocre rider lasts about 30 to 45 s", plain.seconds > 26 && plain.seconds < 52, plain);

    // Free riding: warned, chased, outrun.
    const free = await run(async () => {
        const g = SNOWFLOW, av = g.features.by.avalanche;
        await g.ride(0.5, { fps: 30 });
        av.when = "free";
        av.freeWait = 0.1;
        const seen = new Set(), pts0 = g.tricks.score, hands = avPilot("good", 3, 30);
        const t = await g.ride(70, { fps: 30, drive: hands, each: () => { seen.add(av.phase); return seen.has("chase") && av.phase === "off"; } });
        await g.ride(0.2, { fps: 30 });
        av.when = "run";
        return { t, seen: [...seen], gained: g.tricks.score - pts0, wait: Math.round(av.freeWait), state: avState() };
    });
    ok("a free-riding avalanche warns, comes and can be outrun", free.seen.includes("calm") && free.seen.includes("chase") && !free.seen.includes("caught") && free.gained >= 2500 && normal(free.state) && free.wait >= 300, free);

    const hit = await run(async () => {
        const g = SNOWFLOW, av = g.features.by.avalanche, seen = new Set();
        av.when = "free";
        av.freeWait = 0.1;
        await g.ride(40, { fps: 30, drive: (i, t) => { i.brake = av.phase === "chase" ? 1 : 0; }, each: () => { seen.add(av.phase); return seen.has("out") && av.phase === "off"; } });
        await g.ride(3, { fps: 30 });
        av.when = "run";
        return { seen: [...seen], speed: Math.round(g.character.speed), state: avState() };
    });
    ok("one that catches a free rider lets go of them again", hit.seen.includes("caught") && normal(hit.state) && hit.speed > 5, hit);

    if (process.env.AV_LONG) {
        const good = await run(() => avRide("good", 1, 60, 180).then((r) => (SNOWFLOW.runs.quit(), r)));
        ok("a good rider lasts at least 90 s", good.seconds >= 90, good);
    }
    if (fail.length) throw new Error(`avalanche: ${fail.length} failed: ${fail.join("; ")}`);
};
