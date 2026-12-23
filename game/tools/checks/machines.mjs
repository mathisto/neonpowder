// Snowcats, gondolas, the helicopter and hanging from a chair, in the real game.
//   npm run probe -- tools/checks/machines.mjs
// Throws when one of them cannot be landed on, does not carry the rider, or
// does not let go on a restart.
export default async ({ run, log }) => {
    const out = await run(async () => {
        const g = SNOWFLOW, M = g.features.by.machines, ch = g.character, { lifts, terrain } = g;
        const fail = [];
        const { gondolaAt } = await import("/src/features/machines/place.js");
        const need = (ok, what) => { if (!ok) fail.push(what); };
        const steady = () => { ch.railBal = 0; ch._railBalV = 0; };
        const idle = (i) => { i.moveX = 0; i.moveZ = 0; };
        const above = () => ch.position.y - terrain.heightAt(ch.position.x, ch.position.z);
        // The move finishes inside a frame, and frames only run in `ride` here.
        const put = async (x, z, o) => {
            let there = false;
            g.placeRider(x, z, o).then(() => { there = true; });
            await g.ride(12, { each: () => there });
        };
        const report = {};
        if (!M) throw new Error("the machines feature is not loaded");
        if (g.hound) g.hound.enabled = false;
        M.heli.wait = 1e9;

        // A machine's roof: land on it, be carried by it, and be let go by a restart.
        const board = async (kind, body, up, speed) => {
            const m = body.m;
            ch.launchFrom("jump", 0, 0, speed);
            ch.position.set(m[12], m[13] + up, m[14]);
            ch.airTime = 0.4;
            await g.ride(1.2, { drive: idle, each: () => { steady(); return !!ch.rail; } });
            need(M.on?.kind === kind, `did not land on the ${kind}: ${M.on?.kind ?? "nothing"}`);
            await g.ride(0.1, { drive: idle, each: steady });
            return M.on?.kind;
        };
        // A timed run starts at the mountain origin even if the old ride was in motion.
        const restart = async (what) => {
            need(!!M.on, `not on the ${what} before the restart`);
            g.runs.start("score");
            await g.ride(0.3, { drive: idle, each: steady });
            need(g.runs.state === "run" && ch.bail <= 0 && !M.on && !ch.captor && !ch.rail && !lifts.hung,
                `timed restart did not release the ${what}`);
            need(Math.hypot(ch.position.x, ch.position.z) < 8 && above() < 2, `wrong timed start from the ${what}`);
            await put(0, 300, { facing: 0, speed: 5 });
            await g.ride(0.3, { drive: idle });
            need(!M.on && !ch.captor && !ch.rail && !lifts.hung, `being placed did not let go of the ${what}`);
            need(ch.bail <= 0 && Math.hypot(ch.position.x, ch.position.z - 300) < 8 && above() < 2, `the rider is not at the start line after the ${what}`);
        };

        await put(6, 60, { facing: 0, speed: 3 });
        await g.ride(1, { drive: (i) => { i.brake = 1; } });
        need(M.cats.length > 0, "no snowcat near the top of the first run");
        const cat = M.catList.list.find((c) => c.ready);
        if (cat) report.cat = await board("snowcat", cat.body, 3.2, 4);
        await restart("snowcat");

        const G = [2, -2, 3, -3].map((k) => gondolaAt(k, 0, g.park)).find(Boolean);
        need(!!G, "no gondola beside the first run");
        await put(G.x, 640, { facing: 0, speed: 4 });
        await g.ride(0.5, { drive: (i) => { i.brake = 1; } });
        const cab = M.gondolas.cabins.filter((c) => !c.turning).sort((a, b) => Math.abs(a.body.m[14] - 650) - Math.abs(b.body.m[14] - 650))[0];
        need(!!cab, "no gondola cabin near z 640");
        if (cab) report.cabin = await board("cabin", cab.body, 1.4, 6);
        await restart("gondola cabin");

        // The chair: catch, swing, drop, and a restart while hanging.
        let L = null;
        for (const j of [0, 1]) for (const k of [2, 1, -1, -2, 3, -3, -4, 4]) L = L || lifts._def(k, j);
        const catchChair = async () => {
            await put(L.x + L.upSide * L.half, L.sites[2] + 30, { facing: 0, speed: 3 });
            await g.ride(0.4, { drive: (i) => { i.brake = 1; } });
            const at = {};
            let c = -1;
            for (let q = 0; q < 200 && c < 0; q++) if (M.hang._place(L, q, lifts.time, 0, true, at) && at.up && Math.abs(at.z - ch.position.z - 6) < 13) c = q;
            if (c < 0) return false;
            M.hang._place(L, c, lifts.time, 0, true, at);
            ch.launchFrom("jump", 0, 0, 9);
            ch.position.set(at.x + 0.2, at.y - 1.9, at.z - 0.5);
            ch.airTime = 0.4;
            await g.ride(0.5, { drive: (i) => { i.grab = 1; }, each: () => M.hang.on });
            return M.hang.on;
        };
        need(await catchChair(), "a held grab beside a chair did not catch it");
        const z0 = ch.position.z;
        await g.ride(2, { drive: (i) => { i.moveZ = Math.sign(M.hang.rate); } });
        report.hang = { up: +(z0 - ch.position.z).toFixed(1), best: +M.hang.best.toFixed(2), grip: +M.hang.grip.toFixed(2), above: +above().toFixed(1) };
        need(M.hang.best > 0.5 && M.hang.grip < 1, "pumping did not swing the rider");
        await g.ride(0.1, { drive: (i) => { i.jumpPressed = true; i.jumpHeld = true; } });
        need(!M.hang.on, "the jump button did not let go of the chair");
        await g.ride(2, { drive: idle, each: () => ch.grounded });
        need(ch.grounded && ch.bail <= 0, "letting go of a low chair was a bail");
        need(await catchChair(), "the chair was not caught a second time");
        await restart("chair");

        // A flat ollie no longer reaches the skid. Charge up the actual jump
        // at z 1368 on the default seed, then meet the low pass on descent.
        await put(-10.2, 1266, { facing: 0, speed: 12 });
        M.heli.call(null);
        const cruise = (i) => { i.moveX = 0; if (ch.grounded) { ch.facing = 0; ch.velocity.set(0, 0, 14); } };
        let tries = 0;
        for (; tries < 3 && M.on?.kind !== "helicopter"; tries++) {
            await g.ride(tries ? 2 : 7, { drive: cruise });
            await g.ride(2.2, { drive: (i, t) => { cruise(i); i.jumpHeld = t < 0.6; }, each: () => { steady(); return !!ch.rail; } });
        }
        need(M.on?.kind === "helicopter", `no skid after ${tries} full pops: the helicopter was ${M.heli.state}`);
        const from = ch.position.z;
        await g.ride(1.5, { drive: idle, each: steady });
        const c = g.rig.camera.position;
        need(Number.isFinite(c.x + c.y + c.z), "the camera is nowhere on the skid");
        report.heli = { tries, on: M.on?.kind ?? null, carried: +(ch.position.z - from).toFixed(1), above: +above().toFixed(1) };
        need(M.on?.kind === "helicopter" && report.heli.carried > 10, "the helicopter did not carry the rider");
        await restart("helicopter");
        M.heli.dismiss();

        // What a frame of the machines costs.
        const t = {};
        for (const k of ["pre", "step", "draw"]) {
            const f = M[k];
            t[k] = 0;
            M[k] = (dt) => { const a = performance.now(); f.call(M, dt); t[k] += performance.now() - a; };
        }
        await g.ride(2, { fps: 60 });
        report.ms = +((t.pre + t.step) / 120 + t.draw / 20).toFixed(3);
        for (const k of ["pre", "step", "draw"]) delete M[k];
        const errors = g.features.list.filter((e) => e.errors).map((e) => e.name);
        need(!errors.length, "features with errors: " + errors.join(", "));
        return { fail, report };
    });
    log(JSON.stringify(out.report));
    if (out.fail.length) throw new Error(out.fail.join("; "));
    return out.report;
};
