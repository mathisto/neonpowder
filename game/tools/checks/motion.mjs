// How a rider's body moves, measured: the figure and the real controller on a
// plain slope of numbers, one move after another, no picture needed.
//   node tools/probe.mjs tools/checks/motion.mjs        VERBOSE=1 prints every number
//
//   feet       ankle against its binding, and the shin against its ankle
//   hands      the held hand against the board's edge, in every grab
//   joints     knees and elbows inside human range, no bone turning too far in a frame
//   head       how much of a bump field reaches it
//   stance     arms down and bent, back folded, toe side and heel side apart
//   time       30 and 144 frames a second end up in the same place
export default async ({ run, log }) => {
    const ok = (v, what) => { if (!v) throw new Error("failed: " + what); };
    const R = await run(async () => {
        const { CharacterController, STANCE_YAW } = await import("/src/character/controller.js");
        const { boardAxes, plantFoot } = await import("/src/character/stance.js");
        const { newControls } = await import("/src/npc/brain.js");
        const F = await import("/src/character/figure.js");
        const RIG = { chaseYaw: 0, addTrauma() {}, fovKick() {} }, DEG = 180 / Math.PI;
        let bump = 0, kick = null;
        const H = (x, z) => -0.25 * z + bump * Math.sin(z * 2 * Math.PI / 9) + (kick && z > kick && z < kick + 9 ? (z - kick) ** 2 / 81 * 3.2 : 0);
        const terrain = {
            heightAt: H,
            normalAt(x, z, o) {
                const e = 0.05, dx = (H(x + e, z) - H(x - e, z)) / (2 * e), dz = (H(x, z + e) - H(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz);
                return o.set(-dx / l, 1 / l, -dz / l);
            },
        };
        const between = (a, b) => (t) => t >= a && t < b, held = between(0.95, 1.55);
        const jump = (more) => (i, t, ch) => { i.jumpHeld = held(t); more?.(i, t, ch); };
        const MOVES = {
            stand: { v: 0, set: (i) => { i.brake = 1; } },
            cruise: { v: 12, set() {} },
            tuck: { v: 24, set: (i) => { i.tuck = 1; } },
            brake: { v: 18, set: (i, t) => { i.brake = t > 1.5 ? 1 : 0; } },
            toe: { v: 16, set: (i, t) => { i.moveX = between(1, 2.4)(t) ? 1 : 0; } },
            heel: { v: 16, set: (i, t) => { i.moveX = between(1, 2.4)(t) ? -1 : 0; } },
            link: { v: 16, set: (i, t) => { i.moveX = Math.sin(t * 2.6) > 0 ? 1 : -1; } },
            "switch link": { v: 16, sw: true, set: (i, t) => { i.moveX = Math.sin(t * 2.6) > 0 ? 1 : -1; } },
            jump: { v: 14, set: jump() },
            drop: { v: 18, kick: 22, set: jump() },
            bumps: { v: 11, bump: 0.35, set() {} },
            spin: { v: 16, kick: 22, set: jump((i, t) => { i.moveX = between(1.4, 2.3)(t) ? 1 : 0; }) },
            backflip: { v: 16, kick: 22, set: jump((i, t) => { i.moveZ = between(1.7, 2.2)(t) ? -1 : 0; }) },
            "nose press": { v: 14, set: (i, t) => { i.lean = t > 1 ? 1 : 0; } },
            crash: { v: 16, set: (i, t, ch) => { if (t > 1 && !ch._done) { ch._done = true; ch.crash("tree", 0, -1, RIG); } } },
            ski: { v: 13, ski: true, set: (i, t) => { i.moveX = Math.sin(t * 2.6) > 0 ? 1 : -1; } },
            "ski jump": { v: 14, ski: true, set: jump() },
            swing: { v: 12, set: (i, t, ch) => { ch.weapon = 3; ch.atkKind = 1; ch.atkSide = 1; ch.atkPhase = Math.min(1, Math.max(0, (t - 1) / 0.65)); ch.atk01 = Math.min(1, ch.atkPhase * 8, (1 - ch.atkPhase) * 5); } },
        };
        ["Indy", "Melon", "Method", "Nose", "Tail", "Stalefish", "Mute", "Japan", "Rocket"].forEach((n, k) => {
            for (const sw of [false, true]) MOVES[n + (sw ? " switch" : "")] = { v: 16, sw, kick: 22, grab: k + 1, set: jump((i, t) => { i.grab = between(1.8, 2.75)(t) ? k + 1 : 0; }) };
        });

        const at = (w, b, y = 0) => [0, 1, 2].map((i) => w[b * 16 + 12 + i] + w[b * 16 + 4 + i] * y);
        const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        const bend = (a, b, c) => {
            const u = [0, 1, 2].map((i) => a[i] - b[i]), v = [0, 1, 2].map((i) => c[i] - b[i]);
            return DEG * Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (dist(a, b) * dist(b, c)))));
        };
        /** Each bone turned back into the pelvis's own frame. */
        const local = (w) => {
            const o = new Float64Array(18 * 9);
            for (let b = 0; b < 18; b++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[b * 9 + i * 3 + j] = w[b * 16 + i * 4] * w[j * 4] + w[b * 16 + i * 4 + 1] * w[j * 4 + 1] + w[b * 16 + i * 4 + 2] * w[j * 4 + 2];
            return o;
        };
        /** A point of the unturned rider, carried by the trick. */
        const carried = (ch, p) => {
            if (!ch.trickActive) return p;
            const m = ch.trickMatrix.m, q = ch.trickPivot, d = [p[0] - q.x, p[1] - q.y, p[2] - q.z];
            return [q.x + d[0] * m[0] + d[1] * m[4] + d[2] * m[8], q.y + d[0] * m[1] + d[1] * m[5] + d[2] * m[9], q.z + d[0] * m[2] + d[1] * m[6] + d[2] * m[10]];
        };

        const ride = (M, fps = 60, secs = 4.2, style = null) => {
            bump = M.bump || 0; kick = M.kick || null;
            const ch = new CharacterController(terrain), fig = new F.Figure(terrain), I = (ch.input = newControls());
            ch.velocity.set(0, 0, M.v); ch.speed = M.v; ch.switch = !!M.sw; ch.ski = !!M.ski; ch.position.y = H(0, 0);
            ch.bodyYaw = M.ski ? 0 : STANCE_YAW + (M.sw ? Math.PI : 0);
            if (style) fig.style = style;
            const m = { foot: 0, shin: 0, knee: [180, 0], elbow: [180, 0], turn: 0, grab: 0, grabs: 0, bad: 0, grip: 0, basket: 9 }, trace = [], foot = new Float64Array(9);
            let was = null, down = false;
            for (let t = 0; t < secs - 1e-6; t += 1 / fps) {
                Object.assign(I, newControls()); M.set(I, t, ch);
                I.jumpPressed = I.jumpHeld && !down; I.jumpReleased = !I.jumpHeld && down; down = I.jumpHeld;
                ch.update(1 / fps, RIG);
                if (M.ski) ch.bodyYaw = ch.facing;
                fig.update(1 / fps, ch);
                const w = fig.world, lift = (ch.boardLift = -fig.sink - 0.06);
                for (const v of w) if (!Number.isFinite(v)) m.bad++;
                for (let f = 0; f < 2; f++) {
                    const T = 12 + f * 3, U = 6 + f * 3, a = at(w, T + 2), p = plantFoot(ch, f, lift, foot);
                    m.foot = Math.max(m.foot, dist(a, carried(ch, [p[0], p[1], p[2]])));
                    m.shin = Math.max(m.shin, dist(a, at(w, T + 1, 0.37)));
                    const k = bend(at(w, T), at(w, T + 1), a), e = bend(at(w, U), at(w, U + 1), at(w, U + 2));
                    m.knee = [Math.min(m.knee[0], k), Math.max(m.knee[1], k)];
                    m.elbow = [Math.min(m.elbow[0], e), Math.max(m.elbow[1], e)];
                }
                // A pole runs through the fist, 1.05 m down to its basket.
                if (M.ski && ch.grounded && t > 0.5) for (const b of [8, 11]) {
                    const p = at(w, b, 0.09), z = [0, 1, 2].map((i) => p[i] - 1.05 * w[b * 16 + 8 + i]);
                    m.basket = Math.min(m.basket, z[1] - H(z[0], z[2]));
                }
                const l = local(w);
                if (was && t > 0.5) for (let b = 1; b < 18; b++) {
                    let tr = 0;
                    for (let i = 0; i < 9; i++) tr += l[b * 9 + i] * was[b * 9 + i];
                    const a = DEG * Math.acos(Math.min(1, Math.max(-1, (tr - 1) / 2)));
                    if (a > m.turn) { m.turn = a; m.at = `bone ${b} at ${t.toFixed(2)} s`; }
                }
                was = l;
                if (M.grab && ch.grab && ch.grab01 > 0.995) {
                    // The middle of the fist against the nearest point of the board's outline.
                    const fist = (b) => at(w, b, 0.088).map((v, i) => v + w[b * 16 + i] * (b === 11 ? 0.036 : -0.036)), fists = [fist(8), fist(11)];
                    const A = boardAxes(ch), n = ch.boardNormal, o = [ch.position.x + n.x * lift, ch.position.y + n.y * lift, ch.position.z + n.z * lift];
                    let near = [9, 9];
                    for (let k = 0; k < 160; k++) {
                        const z = -0.63 + 1.26 * ((k % 80) / 79), s = k < 80 ? 1 : -1, end = Math.abs(z) > 0.62;
                        for (let c = 0; c < (end ? 12 : 1); c++) {
                            const g = c / 12 * Math.PI / 2, x = end ? 0.15 * Math.cos(g) * s : (0.127 + 0.024 * (z / 0.6) ** 2) * s, zz = end ? Math.sign(z) * (0.63 + 0.15 * Math.sin(g)) : z, y = end ? 0.055 : 0.012;
                            const p = carried(ch, [0, 1, 2].map((i) => o[i] + A[i] * x + A[3 + i] * y + A[6 + i] * zz));
                            near = near.map((v, a) => Math.min(v, dist(p, fists[a])));
                        }
                    }
                    m.grabs++;
                    m.grab = Math.max(m.grab, M.grab === 9 ? Math.max(...near) : Math.min(...near));
                    m.grip = Math.max(m.grip, ...(fig.grip || [0]));
                }
                const sh = [at(w, 6), at(w, 9)], c = at(w, 2);
                trace.push({
                    t, y: ch.position.y, head: at(w, 4)[1], chest: c, hand: [at(w, 8), at(w, 11)], hip: at(w, 0)[1] - ch.position.y,
                    // Hands under the shoulders, and the trunk off upright.
                    arm: Math.min(sh[0][1] - at(w, 8)[1], sh[1][1] - at(w, 11)[1]), fold: DEG * Math.acos(w[2 * 16 + 5]),
                });
            }
            return { m, trace };
        };

        const random = Math.random;
        let seed = 7;
        Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const out = { moves: {} };
        try {
            for (const n in MOVES) out.moves[n] = { ...ride(MOVES[n]).m};
            const rough = (l) => { const v = l.slice(1).map((x, i) => x - l[i]), a = v.reduce((s, x) => s + x, 0) / v.length; return Math.sqrt(v.reduce((s, x) => s + (x - a) ** 2, 0) / v.length); };
            const b = ride(MOVES.bumps).trace.filter((q) => q.t > 1.5);
            out.head = rough(b.map((q) => q.head)) / rough(b.map((q) => q.y));
            const mean = (n, f, a = 2, z = 4) => { const l = ride(MOVES[n]).trace.filter((q) => q.t > a && q.t < z); return l.reduce((s, q) => s + f(q), 0) / l.length; };
            out.arm = mean("cruise", (q) => q.arm);
            out.fold = mean("cruise", (q) => q.fold);
            out.hip = { stand: mean("stand", (q) => q.hip), cruise: mean("cruise", (q) => q.hip), tuck: mean("tuck", (q) => q.hip), toe: mean("toe", (q) => q.hip, 1.5, 2.3), heel: mean("heel", (q) => q.hip, 1.5, 2.3) };
            out.side = { toe: mean("toe", (q) => q.fold, 1.5, 2.3), heel: mean("heel", (q) => q.fold, 1.5, 2.3) };
            const J = ride(MOVES.jump).trace, land = J.findIndex((q, i) => i && q.t > 1.8 && q.hip < J[i - 1].hip - 0.012);
            out.land = { load: Math.min(...J.filter((q) => q.t < 1.56).map((q) => q.hip)), low: Math.min(...J.slice(land).map((q) => q.hip)), up: Math.max(...J.filter((q) => q.t > 1.5 && q.t < 1.9).map((q) => q.hip)) };
            const [p, q] = [30, 144].map((fps) => ride(MOVES.link, fps, 3).trace.at(-1)), off = (a) => a.hand.map((h) => h.map((v, i) => v - a.chest[i]));
            out.rate = Math.max(dist(off(p)[0], off(q)[0]), dist(off(p)[1], off(q)[1]), Math.abs(p.hip - q.hip));
            if (F.riderStyle) {
                const S = [1, 2, 3, 4].map((s) => ride(MOVES.cruise, 60, 3, F.riderStyle(s * 9973)).trace.at(-1));
                out.crowd = Math.min(...S.flatMap((a, i) => S.slice(i + 1).map((b) => Math.max(...off(a).map((h, k) => dist(h, off(b)[k]))))));
            }
        } finally { Math.random = random; }
        return out;
    });

    if (process.env.VERBOSE) for (const n in R.moves) { const m = R.moves[n]; log(n.padEnd(17), `knee ${m.knee.map(Math.round)} elbow ${m.elbow.map(Math.round)} turn ${m.turn.toFixed(1)} (${m.at}) foot ${(m.foot * 1000).toFixed(1)} mm shin ${(m.shin * 1000).toFixed(1)} mm${m.grabs ? ` grab ${(m.grab * 100).toFixed(1)} cm grip ${m.grip.toFixed(2)}` : ""}${m.basket < 9 ? ` basket ${(m.basket * 100).toFixed(0)} cm` : ""}`); }
    const n = (o) => JSON.stringify(o, (k, v) => (typeof v === "number" ? +v.toFixed(3) : v));
    log("motion", n({ ...R, moves: undefined }));
    if (process.env.MEASURE) return;
    for (const [name, m] of Object.entries(R.moves)) {
        ok(!m.bad, `${name}: a bone is not a number`);
        ok(m.foot < 0.002, `${name}: a boot is ${(m.foot * 1000).toFixed(1)} mm off its binding`);
        ok(m.shin < 0.004, `${name}: a leg is ${(m.shin * 1000).toFixed(1)} mm short of its boot`);
        ok(m.knee[0] > 35 && m.knee[1] < 176, `${name}: knee ${m.knee}`);
        ok(m.elbow[0] > 30 && m.elbow[1] < 176, `${name}: elbow ${m.elbow}`);
        ok(m.turn < (m.grabs || name === "swing" ? 33 : 20), `${name}: ${m.at} turned ${m.turn.toFixed(1)} degrees in one frame`);
        ok(m.basket > -0.12, `${name}: a pole is ${(-m.basket * 100).toFixed(0)} cm into the snow`);
        if (m.grabs || /^(Indy|Melon|Method|Nose|Tail|Stale|Mute|Japan|Rocket)/.test(name)) {
            ok(m.grabs > 10, `${name}: no grab was held`);
            ok(m.grab < 0.035, `${name}: the hand is ${(m.grab * 100).toFixed(1)} cm from the edge`);
            ok(m.grip > 0.9, `${name}: an open hand on the board (${m.grip})`);
        }
    }
    ok(R.head < 0.6, `the head takes ${(R.head * 100).toFixed(0)}% of the bumps`);
    ok(R.arm > 0.25, `cruising with a hand ${(R.arm * 100).toFixed(0)} cm under its shoulder`);
    ok(R.fold > 20, `cruising bolt upright (${R.fold.toFixed(0)} degrees)`);
    ok(R.hip.tuck < R.hip.cruise - 0.06 && R.hip.cruise < R.hip.stand, "tuck under cruise under stand: " + n(R.hip));
    ok(R.side.heel > R.side.toe + 5 && R.hip.heel < R.hip.toe - 0.05, "heel side sits and folds, toe side stands: " + n([R.side, R.hip]));
    ok(R.land.up > R.land.load + 0.12 && R.land.low < R.land.up - 0.15, "a jump loads, extends and is absorbed: " + n(R.land));
    ok(R.rate < 0.05, `30 and 144 fps end ${(R.rate * 100).toFixed(1)} cm apart`);
    ok(R.crowd > 0.012, "riders move in lockstep");
};
