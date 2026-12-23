// The machines in a replay: a helicopter ride, a cabin slide, a snowcat ride
// and a chair hang are recorded and played back. Every frame of each film is
// held against where the machine really was, and the live ride has to come back
// to the last digit and go on.
//   npm run probe -- tools/checks/machines-replay.mjs      (SHOTS=dir for frames)
export default async ({ run, log, page }) => {
    const dir = process.env.SHOTS;
    await run(() => {
        const g = SNOWFLOW, M = g.features.by.machines, C = g.features.by.clips, ch = g.character, { lifts } = g;
        if (!M || !C) throw new Error("needs the machines and the clips");
        g.hound?.setEnabled?.(false);
        M.heli.wait = 1e9;
        // The film alone: clips.mjs checks the file.
        C.video.open = async () => false;
        const T = (window.T = { truth: [], pick: null, saves: 0, saveMs: 0 });
        T.steady = () => { ch.railBal = 0; ch._railBalV = 0; };
        T.idle = (i) => { i.moveX = 0; i.moveZ = 0; };
        T.need = (ok, what) => { if (!ok) throw new Error(what); };
        T.put = async (x, z, o) => {
            let there = false;
            g.placeRider(x, z, o).then(() => { there = true; });
            await g.ride(12, { each: () => there });
            T.truth.length = 0;
        };
        const load = M.replay.load;
        T.loads = T.loadMs = 0;
        M.replay.load = (s) => {
            const a = performance.now();
            load(s);
            if (C.stage === "film") { T.loadMs += performance.now() - a; T.loads++; }
        };
        const save = M.replay.save;
        M.replay.save = (old) => {
            const a = performance.now(), s = save(old);
            T.saveMs += performance.now() - a;
            T.saves++;
            return s;
        };
        // What is watched: the live one while riding, the shown one in the film.
        const bar = {};
        T.watch = {
            helicopter: (film) => (film ? M.film.shown.heli : M.heli).body.m,
            cabin: (film) => (film ? M.film.shown.cabins.cabins : M.gondolas.cabins).find((c) => c.key === T.key)?.body.m,
            snowcat: (film) => (film ? M.film.shown.cats : M.catList).live.get(T.key)?.body.m,
            chair: () => {
                const h = lifts.hung;
                if (!h || h.L.key + ":" + h.c !== T.key) return null;
                M.hang._place(h.L, h.c, lifts.time, 0, true, bar);
                return [0, 0, 0, 0, 0, 0, 0, 0, 0, h.tilt, 1, 0, bar.x, bar.y, bar.z];
            },
        };
        T.note = () => {
            const m = T.watch[T.kind](false), p = ch.position;
            T.truth.push({ t: C.recorder.time, m: m ? Array.from(m) : null, p: [p.x, p.y, p.z] });
            T.steady();
        };
        const nums = (o) => Object.fromEntries(Object.keys(o).filter((k) => ["number", "boolean", "string"].includes(typeof o[k])).map((k) => [k, o[k]]));
        /** Everything of the machines and the rider that a replay must give back. */
        T.state = () => JSON.stringify({
            on: M.on && [M.on.kind, M.on.name], captor: ch.captor === M.hang.hold, rail: ch.rail && [ch.rail.styleTag, ch.rail.off],
            rider: nums(ch), at: [ch.position, ch.velocity].map((v) => [v.x, v.y, v.z]),
            hang: nums(M.hang), chair: M.hang.chair && [M.hang.chair.L.key, M.hang.chair.c, M.hang.chair.x], drop: M.hang.drop,
            hung: lifts.hung && [lifts.hung.L.key, lifts.hung.c, lifts.hung.tilt], lifts: lifts.time,
            heli: { ...nums(M.heli), p: M.heli.p, v: M.heli.v, m: Array.from(M.heli.body.m) },
            cats: [M.catList.time, M.catList.list.map((c) => [c.key, c.till, ...c.body.m])],
            lines: [M.gondolas.time, [...M.gondolas.live.values()].map((G) => [G.key, G.clock, G.pace])],
            cabins: M.gondolas.cabins.map((c) => [c.key, c.pitch, c.ridden, ...c.body.m]),
        });
        T.machine = () => {
            const m = M.on?.machine;
            T.key = T.kind === "chair" ? m.L.key + ":" + m.c : m?.key;
        };
        T.board = async (body, up, speed) => {
            const m = body.m;
            ch.launchFrom("jump", 0, 0, speed);
            ch.position.set(m[12], m[13] + up, m[14]);
            ch.airTime = 0.4;
            await g.ride(1.2, { drive: T.idle, each: () => { T.steady(); return !!ch.rail; } });
        };
        T.setups = {
            async snowcat() {
                await T.put(6, 60, { facing: 0, speed: 3 });
                await g.ride(1, { drive: (i) => { i.brake = 1; } });
                await T.board(M.catList.list.find((c) => c.ready).body, 3.2, 3);
                T.machine();
                // The cage is short: the cat passes through the film, and the rider ends beside it.
                await g.ride(3.2, { drive: (i) => { i.brake = 1; }, each: T.note });
            },
            async cabin() {
                let G = null;
                for (let j = 0; j < 4 && !G; j++) for (const k of [0, 1, 2, 3, -1, -2, -3]) G = G || [...M.gondolas.live.values()].find((q) => q.k === k && q.j === j);
                await T.put(G.x, G.sites[1] + 20, { facing: 0, speed: 4 });
                await g.ride(1, { drive: (i) => { i.brake = 1; } });
                const cab = M.gondolas.cabins.filter((c) => c.G === G && !c.turning && c.side !== G.upSide)
                    .sort((a, b) => Math.abs(a.body.m[14] - ch.position.z) - Math.abs(b.body.m[14] - ch.position.z))[0];
                await T.board(cab.body, 1.4, 5.5);
                T.machine();
                // Held on the roof, so that it is what the live ride comes back to.
                await g.ride(3.6, { drive: T.idle, each: () => { if (ch.rail) ch._railS = Math.min(ch._railS, 4); T.note(); } });
            },
            // The best of a run, played from where the run ended: a kilometer on.
            async far() {
                T.kind = "cabin";
                await T.setups.cabin();
                T.clip = C._latest();
                const truth = T.truth;
                T.truth = [];
                await T.put(ch.position.x + 60, ch.position.z + 1000, { facing: 0, speed: 10 });
                await g.ride(1.5);
                T.truth = truth;
                T.need(!M.gondolas.live.has(T.key.slice(0, T.key.lastIndexOf(":"))), "the line is still in reach: not far enough");
            },
            async helicopter() {
                // Same approach to the authored lip as machines.mjs.
                await T.put(-10.2, 1266, { facing: 0, speed: 12 });
                M.heli.call(null);
                const cruise = (i) => { i.moveX = 0; if (ch.grounded) { ch.facing = 0; ch.velocity.set(0, 0, 14); } };
                for (let n = 0; n < 3 && M.on?.kind !== "helicopter"; n++) {
                    await g.ride(n ? 2 : 7, { drive: cruise, each: T.note });
                    await g.ride(2.2, { drive: (i, t) => { cruise(i); i.jumpHeld = t < 0.6; }, each: () => { T.note(); return !!ch.rail; } });
                }
                await g.ride(2.4, { drive: T.idle, each: T.note });
            },
            async chair() {
                let L = null, c = -1;
                const at = {};
                for (const j of [0, 1]) for (const k of [2, 1, -1, -2, 3, -3, -4, 4]) L = L || lifts._def(k, j);
                await T.put(L.x + L.upSide * L.half, L.sites[2] + 30, { facing: 0, speed: 3 });
                await g.ride(0.4, { drive: (i) => { i.brake = 1; } });
                for (let q = 0; q < 200 && c < 0; q++) if (M.hang._place(L, q, lifts.time, 0, true, at) && at.up && Math.abs(at.z - ch.position.z - 6) < 13) c = q;
                M.hang._place(L, c, lifts.time, 0, true, at);
                ch.launchFrom("jump", 0, 0, 9);
                ch.position.set(at.x + 0.2, at.y - 1.9, at.z - 0.5);
                ch.airTime = 0.4;
                await g.ride(0.5, { drive: (i) => { i.grab = 1; }, each: () => M.hang.on });
                T.machine();
                await g.ride(3.6, { drive: (i) => { i.moveZ = Math.sign(M.hang.rate); }, each: T.note });
            },
        };
    });
    const out = {};
    for (const kind of (process.env.KINDS || "snowcat,cabin,far,helicopter,chair").split(",")) {
        const start = await run(async (kind) => {
            const g = SNOWFLOW, M = g.features.by.machines, C = g.features.by.clips;
            T.kind = kind;
            T.key = T.clip = null;
            await T.setups[kind]();
            const on = M.on?.kind ?? null;
            if (kind !== "snowcat" && kind !== "far") T.need(on === kind, `not on the ${kind} when the replay starts: ${on}`);
            T.before = T.state();
            T.on = on;
            T.need(C.play(T.clip || C._latest()), "no clip of the ride");
            for (let n = 0; C.stage !== "film"; n++) {
                T.need(n < 900, `stuck in "${C.stage}"`);
                await g.ride(1 / 60);
            }
            T.hidden = 0;
            T.max = { place: 0, turn: 0, rider: 0, step: 0, frames: 0, lost: 0 };
            return { on };
        }, kind);
        // The film, in pieces so that pictures can be taken.
        for (let part = 0, going = true; going && part < 60; part++) {
            going = await run(async () => {
                const g = SNOWFLOW, C = g.features.by.clips, M = g.features.by.machines, X = T.max;
                let last = null, lastT = 0;
                await g.ride(0.7, {
                    each: () => {
                        if (C.stage !== "film") return true;
                        const t = C.playback.t, m = T.watch[T.kind](true);
                        let i = T.truth.findIndex((q) => q.t >= t);
                        if (i < 1) return false;
                        const a = T.truth[i - 1], b = T.truth[i], u = (t - a.t) / (b.t - a.t);
                        if (!a.m || !b.m) return false;
                        X.frames++;
                        const cam = g.rig.camera.position, q = C.playback.at;
                        if (M.film.hides(C.playback.clip, t, cam, q.x, q.y + 0.9, q.z)) T.hidden++;
                        if (!m) { X.lost++; return false; }
                        const at = (k) => a.m[k] + (b.m[k] - a.m[k]) * u;
                        X.place = Math.max(X.place, Math.hypot(m[12] - at(12), m[13] - at(13), m[14] - at(14)));
                        X.turn = Math.max(X.turn, Math.hypot(m[8] - at(8), m[9] - at(9), m[10] - at(10)));
                        const p = C.playback.at;
                        X.rider = Math.max(X.rider, Math.hypot(p.x - a.p[0] - (b.p[0] - a.p[0]) * u, p.y - a.p[1] - (b.p[1] - a.p[1]) * u, p.z - a.p[2] - (b.p[2] - a.p[2]) * u));
                        // Even steps: a machine that only moved with the states would jump and rest.
                        if (last && t > lastT + 1e-4) {
                            const v = Math.hypot(m[12] - last[0], m[13] - last[1], m[14] - last[2]) / (t - lastT);
                            const w = Math.hypot(b.m[12] - a.m[12], b.m[13] - a.m[13], b.m[14] - a.m[14]) / (b.t - a.t);
                            X.step = Math.max(X.step, Math.abs(v - w));
                        }
                        last = [m[12], m[13], m[14]];
                        lastT = t;
                        return false;
                    },
                });
                return C.stage === "film";
            });
            if (dir && going && part % 2 === 1) {
                await run(() => SNOWFLOW.ride(1 / 60, { render: true }));
                await page.screenshot({ path: `${dir}/replay-${kind}-${part}.png` });
            }
        }
        out[kind] = await run(async () => {
            const g = SNOWFLOW, C = g.features.by.clips, M = g.features.by.machines, X = T.max;
            const r = { on: T.on, frames: X.frames, lost: X.lost, hidden: T.hidden, cm: +(X.place * 100).toFixed(2), turn: +X.turn.toFixed(4), riderCm: +(X.rider * 100).toFixed(2), jitter: +X.step.toFixed(2) };
            C._leave();
            for (let n = 0; C.stage !== "open"; n++) {
                T.need(n < 900, `stuck in "${C.stage}" on the way back`);
                await g.ride(1 / 60);
            }
            await g.ride(0.2);
            const after = T.state();
            if (after !== T.before) {
                const a = JSON.parse(T.before), b = JSON.parse(after), diff = [];
                const walk = (x, y, path) => {
                    if (x && y && typeof x === "object" && typeof y === "object") for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], path + "." + k);
                    else if (x !== y) diff.push(`${path}: ${x} -> ${y}`);
                };
                walk(a, b, "");
                r.diff = diff.slice(0, 12);
            }
            for (let n = 0; C.stage && n < 200; n++) await g.ride(1 / 60);
            await g.ride(0.5, { drive: T.idle, each: T.steady });
            r.after = M.on?.kind ?? null;
            r.film = M.film.on;
            return r;
        });
        log(kind, JSON.stringify(out[kind]), JSON.stringify(start));
    }
    const cost = await run(() => ({ saves: T.saves, us: +((T.saveMs * 1000) / T.saves).toFixed(1), loadUs: +((T.loadMs * 1000) / T.loads).toFixed(1), lines: SNOWFLOW.features.by.machines.gondolas.live.size, errors: SNOWFLOW.features.list.filter((e) => e.errors).map((e) => e.name) }));
    log(JSON.stringify(cost));
    const fail = [];
    if (cost.errors.length) fail.push("features with errors: " + cost.errors.join(", "));
    for (const [k, r] of Object.entries(out)) {
        if (r.frames < 60) fail.push(`${k}: only ${r.frames} frames compared`);
        if (r.hidden > r.frames * 0.2) fail.push(`${k}: behind the helicopter in ${r.hidden} of ${r.frames} frames`);
        if (r.lost) fail.push(`${k}: not there in ${r.lost} of ${r.frames} frames`);
        if (r.cm > 6) fail.push(`${k}: ${r.cm} cm from where it was`);
        if (r.turn > 0.03) fail.push(`${k}: turned ${r.turn} from how it was`);
        if (r.diff) fail.push(`${k}: not given back: ${r.diff.join("; ")}`);
        if (r.film) fail.push(`${k}: still showing the replay's machines`);
        if (r.on && k !== "snowcat" && k !== "far" && r.after !== r.on && !(k === "cabin" && r.after === "cable")) fail.push(`${k}: the ride did not go on: ${r.after}`);
    }
    if (fail.length) throw new Error(fail.join("\n"));
    return out;
};
