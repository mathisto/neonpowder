// Boost: the tank, the burn, near misses, crashes at speed and signature tricks.
//   npm run probe -- tools/checks/boost.mjs
export default async ({ run }) => {
    const r = await run(async () => {
        const g = SNOWFLOW, ch = g.character, b = g.features.by.boost, out = {};
        g.npcs.setCount(0);
        g.hound.setEnabled?.(false);
        // The clock stands still between rides, and moving the rider takes a frame.
        const go = async (...a) => {
            const p = g.placeRider(...a);
            await g.ride(0.05, { fps: 20 });
            await p;
        };
        const x0 = ch.position.x;
        let z = ch.position.z + 40;
        const fill = (v) => { b.tank = 0; b.full = false; b.add(v); };
        const release = () => g.ride(0.1);
        for (const fps of [30, 60, 144]) {
            const o = (out[fps] = {});

            // The burn: how long a full tank lasts, how fast it goes, and that it leaves the rider as it found him.
            await go(0, 100, { speed: 25 }); // the same stretch each time
            fill(1);
            let lit = 0, top = 0, got = 0;
            const add = b.add.bind(b);
            b.add = (n, why) => { const d = add(n, why); got += d; return d; };
            await g.ride(9, { fps, drive: (i) => { i.boostHeld = true; }, each: () => {
                if (b.burning) lit += 1 / fps;
                top = Math.max(top, ch.speed);
                return b.tank === 0;
            } });
            delete b.add;
            // Whatever landed or was passed on the way topped it up.
            o.burn = +(lit / (1 + got)).toFixed(2);
            o.top = +top.toFixed(1);
            await release();
            o.ext = [ch.ext.thrust, ch.ext.cap];

            // Near misses: past a trunk close by, past it wide.
            await go(x0, (z += 60), { speed: 5 });
            await g.ride(0.3);
            const trees = [...g.trees.near(ch.position.x, ch.position.z + 40, 150)];
            const lone = trees.filter((t) => trees.every((u) => u === t || Math.hypot(u.x - t.x, u.z - t.z) > 6)
                && g.park.kickerHeight(t.x, t.z - 6) < 0.01);
            o.lone = lone.length;
            o.near = [];
            o.nearCrash = [];
            for (const [i, gap] of [0.3, 0.9, 2.2].entries()) {
                const t = lone[i % lone.length];
                fill(0.1);
                b._recent.length = 0;
                await go(t.x + t.trunk + 0.35 + gap, t.z - 9, { speed: 24 });
                const x = ch.position.x;
                let n = 0;
                await g.ride(0.8, { fps, each: () => {
                    // On a straight line, whatever the slope does.
                    ch.position.x = x;
                    ch.velocity.x = 0;
                    if (ch.crashReport) o.nearCrash.push([gap, ch.crashReport.what]);
                    n += b.nearMisses.filter((m) => m.x === t.x && m.z === t.z).length;
                } });
                o.near.push([gap, n]);
            }

            // Straight at trunks at full boost: none may let the rider through.
            let hits = 0, tries = 0;
            for (const t of lone.slice(0, 5)) {
                await go(t.x + 0.1 * tries, t.z - 8.3 - 0.31 * tries, { speed: 44 });
                b._cap = 44;
                tries++;
                const x = ch.position.x, was = hits;
                let near = [99];
                await g.ride(0.6, { fps, each: () => {
                    const p = ch.position, d = Math.hypot(p.x - t.x, p.z - t.z);
                    if (d < near[0]) near = [d, p.x - t.x, p.y - ch.groundY, ch.speed].map((v) => +v.toFixed(2));
                    if (ch.crashReport) hits++;
                    else if (p.z < t.z) {
                        p.x = x;
                        ch.velocity.x = 0;
                    }
                    return !!ch.crashReport || p.z > t.z + 3;
                } });
                if (hits === was) o.past = [...(o.past || []), near];
                ch.bail = 0;
            }
            o.solid = [hits, tries];

            // A signature trick landed, and one still going when the snow arrives.
            // Clear of trees: these are about the landing.
            const collide = g.trees.collide;
            g.trees.collide = () => {};
            for (const [name, vy] of [["landed", 14], ["short", 8]]) {
                await go(x0, (z += 60), { speed: 20 });
                fill(1);
                g.tricks.resetForRun();
                ch.launchFrom("jump", 0, vy, 20);
                let ev = null;
                await g.ride(8, { fps, drive: (i, t) => { i.moveX = -1; i.signaturePressed = t > 0.1 && !b.signature;
                    // Held on far too long.
                    i.signatureHeld = name === "short";
                }, each: () => {
                    ev = g.tricks.events.find((e) => e.kind === "land" || e.kind === "bail") || ev;
                    return !!ev;
                } });
                o[name] = { kind: ev?.kind, name: ev?.name, points: ev?.points, tank: +b.tank.toFixed(2) };
                await g.ride(1);
                ch.bail = 0;
            }
            g.trees.collide = collide;
            o.free = [ch.unfinished, ch.pose, g.timeScale];
        }
        out.errors = g.features.list.filter((e) => e.errors).map((e) => e.name);
        return out;
    });
    const bad = [];
    const want = (ok, what) => { if (!ok) bad.push(what); };
    for (const fps of [30, 60, 144]) {
        const o = r[fps];
        want(Math.abs(o.burn - 4) < 0.2, `${fps} fps: a full tank burned ${o.burn} s`);
        want(o.top > 41 && o.top < 44.5, `${fps} fps: top speed ${o.top}`);
        want(o.ext[0] === 0 && o.ext[1] === 36, `${fps} fps: the rider kept ${o.ext}`);
        want(o.near[0][1] >= 1 && o.near[1][1] >= 1 && o.near[2][1] === 0, `${fps} fps: near misses ${JSON.stringify([o.near, o.nearCrash])}`);
        want(o.solid[0] === o.solid[1] && o.solid[1] > 2, `${fps} fps: trunks stopped ${o.solid}, past ${JSON.stringify(o.past)}`);
        want(o.landed.kind === "land" && /Pocket Watch/.test(o.landed.name) && o.landed.points > 5000, `${fps} fps: landed ${JSON.stringify(o.landed)}`);
        want(o.short.kind === "bail" && /Pocket Watch/.test(o.short.name) && o.short.tank === 0, `${fps} fps: short ${JSON.stringify(o.short)}`);
        want(!o.free[0] && !o.free[1] && o.free[2] === 1, `${fps} fps: left over ${o.free}`);
    }
    want(!r.errors.length, "features with errors: " + r.errors);
    if (bad.length) throw new Error(bad.join("\n") + "\n" + JSON.stringify(r));
    return r;
};
