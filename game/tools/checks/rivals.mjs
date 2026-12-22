// Races and the rail jam: npm run probe -- tools/checks/rivals.mjs
//
// Starts, restarts, quits and finishes both modes and throws if either leaves
// anything of itself behind, if a rival gets nowhere, or if the jam's rails
// cannot be ridden.

export default async ({ run }) => run(async () => {
    const g = globalThis.SNOWFLOW, by = g.features.by.rivals;
    const must = (ok, what) => { if (!ok) throw new Error("rivals: " + what); };
    /** Everything the modes borrow, as one string. */
    const world = () => JSON.stringify({
        count: g.npcs.count, guests: g.npcs.riders.filter((r) => r.guest).length, hound: g.hound.enabled,
        captor: !!g.character.captor, gain: g.tricks.gain.all, rails: g.character.railSources.length,
        built: g.park.built.filter((k) => k.jam).length, wrapped: Object.hasOwn(g.park, "setBuilt"),
        night: g.night.enabled, only: g.night.only, saved: localStorage.getItem("corduroy.night.v1"), music: g.music.level,
        hud: [...document.querySelectorAll(".rv-jam, .rv-race, .rv-tag")].filter((e) => e.getClientRects().length).length,
        meshes: g.scene.meshes.filter((m) => /^(jam|race)/i.test(m.name) && m.isEnabled()).map((m) => m.name),
        figures: g.npcs.crowd.puppets.filter((p) => p.active).length === g.npcs.riders.length,
    });
    const tuck = (i) => { i.tuck = 1; };
    g.night.setEnabled(false, true);
    await g.ride(0.3);
    const before = world();
    const same = (when) => { const w = world(); must(w === before, `${when} left the world changed\n${before}\n${w}`); };

    // ---------------------------------------------------------------- races
    g.runs.start("race");
    await g.ride(0.6);
    const id = by.race.course.id;
    must(by.race.phase === "gate" && by.race.of === 4, "no grid of four");
    g.runs.start();
    await g.ride(0.6);
    must(by.race.course.id === id && by.race.of === 4 && g.npcs.riders.filter((r) => r.guest).length === 3, "a restart is not the same race");
    g.runs.quit();
    await g.ride(0.1);
    same("quitting at the gate");

    g.runs.start("race");
    await g.ride(5, { each: () => by.race?.phase === "race" });
    must(by.race.phase === "race", "the count never ended");
    await g.ride(9, { drive: tuck });
    const out = { course: by.race.course.name, rivals: by.race.entries.filter((e) => e.c).map((e) => [e.c.name, Math.round(e.s)]) };
    for (const [name, s] of out.rivals) must(s > 60, `${name} is only ${s} m down after 9 s`);     // room for a fall
    // To the last gate, and over the line.
    const race = by.raceMode.race, you = race.you, end = race.course.gates.at(-1);
    you.next = race.course.gates.length - 1;
    await Promise.all([g.placeRider(end.x, end.z - 40, { speed: 25 }), g.ride(0.2)]);
    await g.ride(9, { drive: tuck, each: () => g.results.isOpen });
    must(g.results.isOpen && by.last, "no results after the finish");
    out.place = by.last.place;
    same("finishing a race");
    g.results.close();

    // ------------------------------------------------------------------ jam
    g.runs.start("jam");
    await g.ride(0.3);
    must(by.jam && g.night.enabled && g.night.pylons.size === 8, "the lights are not on the jam alone");
    // Straight down the middle is the box, hands off.
    await g.ride(6, { each: () => by.jam.hit > 0 && !g.character.rail });
    must(by.jam.hit === 1 && by.jam.tricks > 0 && by.jam.mult > 1, "the box could not be ridden");
    await g.ride(9, { each: () => by.jam.passes === 2 });
    must(by.jam.passes === 2, "no second drop-in");
    g.runs.start();
    await g.ride(0.3);
    must(by.jam.passes === 1 && by.jam.hit === 0, "a restart keeps the last jam");
    g.runs.quit();
    await g.ride(0.3);
    same("quitting the jam");
    g.runs.start("jam");
    await g.ride(1);
    g.runs.finish("Test");
    await g.ride(0.3);
    must(g.results.isOpen, "no results after the jam");
    same("finishing the jam");
    g.results.close();
    const bad = g.features.list.filter((e) => e.errors).map((e) => e.name);
    must(!bad.length, "errors in " + bad);
    return out;
});
