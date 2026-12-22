// What boost pushes on the rider is gone after each burn, with every feature in.
//   npm run probe -- tools/checks/ext.mjs
export default async ({ run }) => run(async () => {
    const g = SNOWFLOW, b = g.features.by.boost, out = [];
    g.hound.setEnabled(false);
    for (let i = 0; i < 4; i++) {
        b.tank = 1;
        await g.ride(4, { drive: (inp) => { inp.tuck = 1; inp.boostHeld = true; inp.boost = true; } });
        out.push({ v: +g.character.speed.toFixed(1), cap: g.character.ext.cap, thrust: g.character.ext.thrust, tank: +b.tank.toFixed(2), active: b.active });
    }
    await g.ride(6, { drive: (inp) => { inp.tuck = 1; } });
    out.push({ after: +g.character.speed.toFixed(1), cap: g.character.ext.cap, thrust: g.character.ext.thrust, lights: g.night.extraLights.length });
    if (g.character.ext.thrust !== 0 || g.character.ext.cap !== 36) throw new Error("the push leaked: " + JSON.stringify(out));
    return out;
});
