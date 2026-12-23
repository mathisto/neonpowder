// Default mountain. Exercise the real pad edge, the delayed chase and a sign grind.
export default async ({ run, log }) => {
    const result = await run(async () => {
        const g = SNOWFLOW, c = g.character, r = g.rig;
        g.npcs.setCount(0);
        g.hound.setMode("off");
        const placed = g.placeRider(0, 0, { speed: 0 });
        const hold = () => { c.velocity.set(0, 0, 0); c.facing = 0; };
        await g.ride(1.6, { drive: hold });
        await placed;
        let down = true;
        Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [{
            id: "Test", mapping: "standard", connected: true, index: 0, axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 11 && down, value: i === 11 && down ? 1 : 0 })),
        }] });
        r.chaseYaw = r.followHeading = Math.PI;
        r.lookYaw = 0.4;
        c._reverseView = true;
        await g.ride(1 / 60, { drive: hold });
        const snap = r.yaw;
        down = false;
        await g.ride(3, { drive: hold });
        const after = r.yaw;
        const rail = g.features.by.lodges.boards[0].coping;
        const x = rail.x0 + 1.2 * rail.hx, z = rail.z0 + 1.2 * rail.hz;
        const move = g.placeRider(x, z, { speed: 0 });
        await g.ride(1.5, { drive: hold });
        await move;
        c.position.set(x, rail.y0 + 0.23, z);
        c.launchFrom("jump", rail.hx * 8, -3, rail.hz * 8);
        await g.ride(0.16);
        const grind = c.rail?.key === rail.key && Math.abs(c.position.y - rail.y0) < 0.02 && !c.bail;
        g.runs.start("score");
        await g.ride(1);
        return { snap, after, grind, restart: g.runs.state === "run" && !c.rail && Math.hypot(c.position.x, c.position.z) < 14 };
    });
    log(result);
    if (!(Math.cos(result.snap) > 0.999 && Math.cos(result.after) > 0.999 && result.grind && result.restart)) {
        throw new Error("Check R3 heading, billboard contact and timed restart");
    }
};
