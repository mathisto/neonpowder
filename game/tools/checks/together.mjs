// The places where one feature's hands are on another's things.
//   node tools/probe.mjs tools/checks/together.mjs
export default async ({ run }) => {
    const bad = [];
    const check = (what, ok, got) => { if (!ok) bad.push(`${what}: ${JSON.stringify(got)}`); };
    const r = await run(async () => {
        const g = SNOWFLOW, { hound, runs, night, menu } = g, out = { hound: {} };
        const f = g.features.by;
        // Race, jam and tag borrow the hill and give the beast back as the menu has it.
        for (const mode of ["timed", "always", "off"]) {
            menu.opts.hound = mode;
            hound.setMode(mode);
            for (const id of ["race", "jam", "tag", "potato"]) {
                runs.start(id);
                await g.ride(1);
                const during = hound.mode;
                runs.quit();
                await g.ride(0.5);
                g.results.close();
                await g.ride(0.3);
                out.hound[`${mode} ${id}`] = `${during} then ${hound.mode}`;
            }
        }
        menu.opts.hound = "timed";
        hound.setMode("timed");
        out.enabled = hound.enabled;
        out.towers = Array.isArray(night.extra);
        // Boost's slow motion lasts while the hunt has nothing on.
        const slow = [];
        f.boost._slowTo(0.3, 0.4, 0.2);
        for (let i = 0; i < 12; i++) { slow.push(g.timeScale); await g.ride(1 / 60); }
        out.slow = Math.max(...slow);
        await g.ride(4);
        out.back = g.timeScale;
        // Caught in the middle of slow motion, at night, in a timed run.
        night.setEnabled(true);
        runs.start("score");
        await g.ride(4, { drive: (i) => { i.tuck = 1; } });
        const ch = g.character;
        f.boost._slowTo(0.3, 0.3, 0.3);
        hound.surface(null);
        hound.state = "chase";
        hound.onCatch && (hound._catch(0, 1));
        await g.ride(2);
        out.kill = { on: f.hunt.kill.on, state: hound.state, captor: !!ch.captor };
        out.lights = night.lights.count ?? night.lights.n ?? -1;
        for (let i = 0; i < 40 && !g.results.isOpen; i++) await g.ride(0.5);
        out.over = { open: g.results.isOpen, title: g.results.titleEl.textContent, state: runs.state };
        g.results.close();
        await g.ride(1.5);
        out.after = { on: f.hunt.kill.on, scale: g.timeScale, captor: !!ch.captor, state: runs.state, hound: hound.state };
        // And straight into another mode from the scene.
        runs.start("score");
        await g.ride(2);
        hound.surface(null); hound.state = "chase"; hound._catch(0, 1);
        await g.ride(1);
        runs.start("race");
        await g.ride(2);
        out.switched = { on: f.hunt.kill.on, mode: runs.mode.id, scale: g.timeScale, hound: hound.mode };
        runs.quit();
        await g.ride(1);
        // A friend who joins when the crowd has no slot left still rides one of its boards.
        const { crowd } = g.npcs, kit = g.net._makeKit(g.scene, g.net._kitDeps), held = [], ch0 = g.character.position;
        g.npcs.setCount(0);
        for (let s; (s = crowd.acquire(Array.from({ length: 8 }, () => [0.5, 0.5, 0.5, 0.5]), "board")); ) held.push(s);
        const boards = () => crowd.gear.kinds.board.n + crowd.gear.kinds.boardFar.n;
        await g.ride(0.1);
        const none = boards(), pal = kit.create({ name: "Pal", color: [0.1, 0.8, 0.9] });
        pal.setState({ position: { x: ch0.x + 2, y: ch0.y, z: ch0.z }, facing: 0, normal: { x: 0, y: 1, z: 0 } });
        await g.ride(0.1);
        out.friend = { with: boards() - none };
        pal.dispose();
        await g.ride(0.1);
        out.friend.after = boards() - none;
        for (const s of held) crowd.release(s);
        out.errors = g.features.list.filter((e) => e.errors).map((e) => e.name);
        return out;
    });
    for (const [k, v] of Object.entries(r.hound)) check(`the beast after: ${k}`, v === `off then ${k.split(" ")[0]}`, v);
    check("goals can see it is on", r.enabled === true);
    check("landmark light towers are still a list", r.towers);
    check("boost's slow motion holds", r.slow < 0.5, r.slow);
    check("and ends", r.back === 1, r.back);
    check("the kill runs", r.kill.on && r.kill.captor, r.kill);
    check("it ends the run", r.over.open, r.over);
    check("the rider is whole after", !r.after.on && !r.after.captor && r.after.scale === 1, r.after);
    check("a race started from the scene is a race", !r.switched.on && r.switched.mode === "race" && r.switched.scale === 1, r.switched);
    check("a friend on a full hill has a board", r.friend.with === 1 && r.friend.after === 0, r.friend);
    check("no feature threw", !r.errors.length, r.errors);
    if (bad.length) throw new Error(bad.join("\n"));
    return r;
};
