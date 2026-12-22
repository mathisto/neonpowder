// How hard races, timed runs and Hunted are, ridden by scripted people.
//   npm run probe -- tools/checks/difficulty.mjs --size 480x270                 quick, about 40 s; throws when a target is badly missed
//   npm run probe -- tools/checks/difficulty.mjs --size 480x270 --part race --rider decent --level even --from 0 --n 6
// Parts: race (needs --level), run (--seconds 120), hunt, kicker. --fps 30, 60 or 144; --rider casual, decent, expert.
// --levels '{"hard":{"speed":34}}' tries other numbers for the rivals without editing raceCore.js.
// --full rides every part 24 times (--n to change that) and throws when a target is missed. It takes most of an hour with
// one GPU slot (give the probe --timeout 5400), so for numbers while tuning ask for one part and a few seeds at a time: --rows prints each ride, and
// runs with different --from add up.
//
// The riders work the player's own controls. They choose a line the way the rivals do (features/rivals/planner.js),
// but see it late, steer unevenly, carve, and fall now and then:
//   casual  carves and glides, tucks a fifth of the time, small hops, never boosts, about one fall a minute
//   decent  tucks two thirds of the time, a trick every 9 s or so, burns half of the boost it earns, a fair start
//   expert  tucks between tricks, a trick every 6 s while the tank wants it, burns whatever it has, a good start,
//           jumps the Drifthound's lunge most times
//   tuck    holds a tuck and steers; no boost, jumps or falls of its own, for comparing the Drifthound's pace

const arg = (n, d) => {
    const i = process.argv.indexOf("--" + n);
    return i < 0 ? d : process.argv[i + 1];
};

/** In the page: the riders, and one function per part. */
async function install() {
    const g = globalThis.SNOWFLOW, ch = g.character;
    const by = g.features.by;
    const { planLine, along, ROWS } = await import("/src/features/rivals/planner.js");
    const { pisteCenter } = await import("/src/world/trees.js");
    const { LEVELS } = await import("/src/features/rivals/raceCore.js");
    const { nearestCourses } = await import("/src/features/rivals/courses.js");
    // Every chance in the game and in the riders from one seed.
    const seedRandom = (s) => {
        let a = (s * 2654435761) >>> 0;
        Math.random = () => {
            a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    };

    const SKILL = {
        casual: { tuck: 0.2, carve: 0.32, period: 3.4, replan: 0.35, gain: 2.2, noise: 0.09, trick: 14, charge: 0.25, spin: 0, boost: null, falls: 0.9,
            start: [0.7, 0.3, 0], dodge: 0, style: { groom: 0.8, trees: 1.3, ramps: -0.3 } },
        decent: { tuck: 0.66, carve: 0.17, period: 3, replan: 0.28, gain: 2.7, noise: 0.06, trick: 9, charge: 0.6, spin: 1, boost: [0.5, 0.2], falls: 0.6,
            start: [0.3, 0.6, 0.1], dodge: 0.35, style: { groom: 0.6, trees: 0.9, ramps: -0.2 } },
        expert: { tuck: 1, carve: 0, period: 3, replan: 0.2, gain: 3.2, noise: 0.025, trick: 6, charge: 0.6, spin: 2, boost: [0.05, 0], falls: 0.15,
            start: [0, 0.4, 0.6], dodge: 0.85, style: { groom: 0.5, trees: 0.7, ramps: -0.1 } },
        tuck: { tuck: 1, carve: 0, period: 3, replan: 0.2, gain: 3.2, noise: 0.025, trick: 1e9, charge: 0.6, spin: 0, boost: null, falls: 0,
            start: [0, 1, 0], dodge: 0, style: { groom: 0.5, trees: 0.7, ramps: -0.1 } },
    };

    class Rider {
        constructor(name, fps) {
            this.S = SKILL[name];
            this.dt = 1 / fps;
            this.line = new Float32Array(ROWS + 1);
            this.z0 = null;
            this.t = 0;
            this.plan = 0; this.noise = 0; this.steer = 0;
            this.tucking = true; this.tuckFor = 0;
            this.held = 0; this.nextTrick = 3 + Math.random() * this.S.trick;
            this.air = null; this.burning = false; this.leap = null;
            /** What to ride for: () => [gate, the one after]. */
            this.goal = () => [{ x: pisteCenter(Math.round(ch.position.x / 300), ch.position.z + 130), z: ch.position.z + 130, half: 45 }, null];
            this.tally = { bails: 0, tricks: 0, boost: 0, burn: 0, speed: 0, n: 0, hits: {} };
            this.others = () => g.npcs.riders.map((r) => r.ch);
        }

        /** Clear snow for a jump: nothing solid on the line it will fly, and no checkpoint post to miss. */
        clear(len) {
            const p = ch.position, v = ch.velocity, s = Math.max(1, ch.speed), dx = v.x / s, dz = v.z / s;
            let ok = this.tight < 1.2;
            const test = (x, z, r) => {
                const ex = x - p.x, ez = z - p.z, a = ex * dx + ez * dz;
                if (a > 0 && a < len && Math.abs(ex * dz - ez * dx) < r + 2) ok = false;
            };
            const x1 = p.x + dx * len, z1 = p.z + dz * len;
            const box = [Math.min(p.x, x1) - 4, Math.min(p.z, z1) - 4, Math.max(p.x, x1) + 4, Math.max(p.z, z1) + 4];
            for (const o of g.npcs.obstacles) o.forEachSolidNear(...box, test);
            // Through any checkpoint on the way, and down with room to turn to the next.
            for (const a of this.goal()) {
                if (!a || a.z < p.z) continue;
                const off = Math.abs(p.x + (dx / dz) * (Math.min(a.z, z1) - p.z) - a.x) - a.half + 3;
                if (off > 0.25 * Math.max(0, a.z - z1)) ok = false;
            }
            return ok;
        }

        drive(I) {
            const { S, dt } = this, p = ch.position, H = g.hound;
            this.t += dt;
            I.jumpPressed = I.jumpReleased = false;
            I.boostHeld = false;
            this.tally.n++;
            this.tally.speed += ch.speed;
            if (ch.captor || ch.bail > 0) {
                // Hanging from a chair, or sat on something: let go.
                if (ch.captor && Math.random() < dt) I.jumpPressed = I.jumpReleased = true;
                this.held = 0; this.air = null; this.z0 = null; return; }
            if (ch.rail) {
                I.moveX = Math.max(-1, Math.min(1, -(ch.railBal * 2.4 + ch._railBalV * 0.7)));
                // A lift cable goes its own way: off it again after a moment.
                this.railT = (this.railT || 0) + dt;
                this.held = 0;
                if (this.railT > 1.5) { I.jumpHeld = !(I.jumpReleased = this.railT > 1.7); if (I.jumpReleased) { this.railT = 1; this.wantSpin = 0; } }
                return;
            }
            this.railT = 0;
            if (!ch.grounded) {
                this.z0 = null;
                if (!this.air && (ch.launch === "jump" || ch.launch === "kicker")) this.air = { t: 0, spin: this.wantSpin || 0, dir: Math.random() < 0.5 ? -1 : 1 };
                const A = this.air;
                if (!A) return;
                A.t += dt;
                const left = by.boost.airLeft();
                // Spins only as far as the air allows, and lets go of the grab in time.
                const turns = Math.min(A.spin, Math.floor((left + A.t - 0.35) * 2));
                if (Math.abs(ch.spin) < turns * Math.PI * 2 - 0.55 && left > 0.15) I.moveX = A.dir;
                if (A.spin && A.t > 0.15 && left > 0.4) I.grab = 1;
                return;
            }
            this.air = null;

            // The line, seen a moment late.
            this.plan -= dt;
            if (this.plan <= 0 || this.z0 === null) {
                this.plan = S.replan;
                const [goal, after] = this.goal();
                const others = [];
                for (const o of this.others()) {
                    const q = o.position;
                    if (q.z > p.z - 3 && q.z - p.z < 70 && Math.abs(q.x - p.x) < 40) others.push({ x: q.x, z: q.z, vx: o.velocity.x, vz: o.velocity.z });
                }
                this.tight = planLine({ x: p.x, z: p.z, dir: ch.facing, speed: ch.speed, style: S.style, goal, after, npcs: g.npcs, park: ch.park, others, pull: null }, this.line);
                this.z0 = p.z;
            }
            const q = { x: 0, z: 0 };
            along(this.line, this.z0, p.z, Math.max(6, ch.speed * 0.55), q);
            this.noise += (-this.noise * 1.5 * dt) + S.noise * 1.8 * Math.sqrt(dt) * (Math.random() + Math.random() + Math.random() - 1.5) * 2;
            let want = Math.atan2(q.x - p.x, q.z - p.z) + this.noise;
            if (this.tight < 1 && !(this.goal()[0].z - p.z < 45 && this.mode === "race")) want += S.carve * Math.sin((this.t * Math.PI * 2) / S.period);
            // Round a trunk that is nearly on the line.
            const fx = Math.sin(ch.facing), fz = Math.cos(ch.facing), far = Math.max(8, ch.speed * 0.8);
            const dodge = (x, z, r) => {
                const ex = x - p.x, ez = z - p.z, a = ex * fx + ez * fz, l = ex * fz - ez * fx, need = r + 1.2;
                if (a > 0 && a < far && Math.abs(l) < need) want -= (l >= 0 ? 1 : -1) * (1 - (a / far) * 0.6) * (1 - Math.abs(l) / need) * 1.1;
            };
            for (const o of g.npcs.obstacles) o.forEachSolidNear(p.x - far, p.z - far, p.x + far, p.z + far, dodge);
            if (g.night.amount > 0.5) for (const t of g.night.pylons.values()) dodge(t.x, t.z, 0.5);
            let err = Math.max(-1.3, Math.min(1.3, want)) - ch.facing;
            while (err > Math.PI) err -= Math.PI * 2;
            while (err < -Math.PI) err += Math.PI * 2;
            const st = Math.max(-1, Math.min(1, err * S.gain));
            this.steer += (st - this.steer) * Math.min(1, dt * 14);
            I.moveX = this.steer;

            // Speed: a tuck held for a while, then let up.
            this.tuckFor -= dt;
            if (this.tuckFor <= 0) {
                this.tucking = Math.random() < S.tuck;
                this.tuckFor = 0.8 + Math.random() * 1.6;
            }
            const chased = H.state === "chase" || H.state === "rising";
            // Hearing it come, people tuck more.
            I.tuck = (this.tucking || (chased && S.tuck > 0.5 && Math.random() < 0.985 && this.scared)) && Math.abs(err) < 0.7 ? 1 : 0;
            this.scared = chased && H.gap < 30;
            if (this.tight > 4 && ch.speed > 22) { I.tuck = 0; I.brake = 0.3; }
            // A checkpoint off to the side: slow enough to make the turn.
            const [gate] = this.goal(), left = gate.z - p.z, off = Math.abs(p.x + Math.tan(Math.max(-1, Math.min(1, ch.facing))) * left - gate.x) - gate.half + 2;
            const swing = left > 4 && left < 130 && off > 0.3 * left;
            if (swing) { I.tuck = 0; I.brake = Math.max(I.brake, off > 0.6 * left ? 0.4 : 0); }
            // Nobody stands still on purpose.
            if (ch.speed < 9) { I.brake = 0; I.tuck = 1; }
            if (S.boost) {
                const b = by.boost, [from, to] = chased && H.gap < 25 ? [0.08, 0] : S.boost;
                if (this.burning ? b.tank <= to || swing : b.tank > from && !swing && this.tight < 1.5 && Math.abs(err) < 0.3) this.burning = !this.burning;
                I.boostHeld = this.burning;
                if (b.burning) this.tally.burn += dt;
            }

            // The lunge: crouch when it is close, jump at the snap of its jaws.
            if (chased && S.dodge && H.gap < 9 && H.state === "chase") {
                if (!this.leap) this.leap = { on: Math.random() < S.dodge, react: 0.12 + Math.random() * 0.14, t: 0 };
                const L = this.leap;
                if (L.on) {
                    I.jumpHeld = true;
                    this.held += dt;
                    if (H.lunge > 0) L.t += dt;
                    if (L.t > L.react) {
                        I.jumpHeld = false; I.jumpReleased = true;
                        this.held = 0; this.leap = null; this.wantSpin = 0;
                    }
                    return;
                }
                if (H.lunge > 0) L.t += dt;
                else if (L.t > 0) this.leap = null;
            } else if (this.leap) {
                this.leap = null;
                if (this.held) { this.held = 0; I.jumpReleased = true; return; }
            }

            // Tricks: on open snow, or off the ramp the line runs over.
            this.nextTrick -= dt;
            const wants = this.mode !== "race" || by.boost.tank < 0.9;
            if (this.held > 0) {
                this.held += dt;
                const go = this.held >= S.charge;
                I.jumpHeld = !go;
                if (go) {
                    I.jumpReleased = true;
                    this.held = 0;
                    this.tally.tricks++;
                    this.nextTrick = S.trick * (0.6 + 0.8 * Math.random());
                    this.wantSpin = S.spin;
                }
            } else if (this.nextTrick <= 0 && wants && Math.abs(err) < 0.2 && this.clear(ch.speed * 2.3)) {
                this.held = dt;
                I.jumpHeld = I.jumpPressed = true;
            }

            // An edge caught, now and then.
            if (Math.random() < (S.falls / 60) * dt && ch.speed > 8) ch.crash("Caught an edge", -fx * 0.2, -fz * 0.2, g.rig);
        }

        sinceBail() { return this.t - (this.bailAt ?? -9); }

        note() {
            // Going nowhere for 4 s is worth a look.
            this.still = ch.speed < 2 && by.rivals.raceMode.phase !== "gate" ? (this.still || 0) + this.dt : 0;
            if (this.still > 4 && !this.stuck) {
                const p = ch.position, near = [];
                for (const o of g.npcs.obstacles) o.forEachSolidNear(p.x - 6, p.z - 6, p.x + 6, p.z + 6, (x, z, r) => near.push([o.constructor.name, +(x - p.x).toFixed(1), +(z - p.z).toFixed(1), +r.toFixed(1)].join(" ")));
                this.stuck = { at: [Math.round(p.x), Math.round(p.z)], up: +(p.y - ch.groundY).toFixed(1), facing: +ch.facing.toFixed(2), grounded: ch.grounded, rail: !!ch.rail, captor: ch.captor?.constructor.name, bail: ch.bail, near, steer: +this.steer.toFixed(2), tight: +(this.tight || 0).toFixed(1), tuck: g.input.tuck, brake: g.input.brake };
            }
            if (ch.bailHit > 0) {
                this.bailAt = this.t;
                this.tally.bails++;
                const w = ch.crashReport?.what || "landing";
                this.tally.hits[w] = (this.tally.hits[w] || 0) + 1;
            }
        }

        sum() {
            const T = this.tally;
            return { v: +(T.speed / T.n).toFixed(1), bails: T.bails, burn: +T.burn.toFixed(1), tricks: T.tricks, hits: T.hits, stuck: this.stuck };
        }
    }

    const settle = async () => {
        if (g.results.isOpen) g.results.close();
        g.runs.quit();
        await g.ride(0.1);
        ch.bail = 0;
    };
    const place = async (x, z, o) => {
        const p = g.placeRider(x, z, o);
        await g.ride(0.05);
        await p;
    };

    const courses = [];
    for (const k of [0, -1, 1, 2, -2]) {
        for (const z of [100, 1700, 3300]) {
            for (const c of nearestCourses(by.rivals.raceMode.world, k * 300, z, 2).map((o) => o.course)) if (!courses.includes(c)) courses.push(c);
        }
    }

    globalThis.DIFFICULTY = {
        courses: courses.length,

        async race({ rider, level, seed, fps, levels }) {
            await settle();
            seedRandom(seed * 97 + 11);
            const M = by.rivals.raceMode;
            for (const k in levels) Object.assign(LEVELS[k], levels[k]);
            M.memory.clear();
            M.prefs.level = level;
            M.prefs.turn = seed;
            M.pick = courses[(seed * 5) % courses.length];
            const c = M.pick;
            g.runs.start("race");
            await g.ride(0.3, { fps });
            const R = new Rider(rider, fps), race = M.race, you = race.you;
            R.mode = "race";
            // Nobody aims at the post.
            const inside = (q) => q && { x: q.x, z: q.z, half: q.half - 4 };
            R.goal = () => [inside(race.gate(you, 0)), inside(race.gate(you, 1))];
            const roll = Math.random(), how = roll < R.S.start[0] ? 0 : roll < R.S.start[0] + R.S.start[1] ? 1 : 2;
            const off = [9, -0.2, -0.06][how];
            let lead = 0, near = 0, places = [], wide = [];
            await g.ride(200, {
                fps, drive: (I) => {
                    if (M.phase === "gate") {
                        I.jumpHeld = M.t > off - 0.7 && M.t < off;
                        I.jumpReleased = !I.jumpHeld && R.held > 0;
                        R.held = I.jumpHeld ? 1 : 0;
                        return;
                    }
                    R.drive(I);
                }, each: () => {
                    R.note();
                    if (race.started) {
                        for (const e of race.events) if (e.e === you && !e.ok) wide.push(`${Math.round(Math.abs(e.x - race.course.gates[e.gate].x) - race.course.gates[e.gate].half)} m ${ch.grounded ? "ground" : ch.launch + " " + ch.airTime.toFixed(1)} ${R.sinceBail().toFixed(1)}`);
                        if (you.place === 1) lead++;
                        if (race.entries.some((e) => e.c && Math.abs(e.s - you.s) < 25)) near++;
                        const q = Math.floor(race.clock / 15);
                        if (places.length <= q) places.push(you.place + ":" + race.entries.filter((e) => e.c).map((e) => Math.round(e.s - you.s)).join("/"));
                    }
                    return you.done !== null || M.phase === "off";
                },
            });
            const t = you.done, gaps = race.entries.filter((e) => e.c).map((e) => +(race.time(e) - t).toFixed(1)).sort((a, b) => a - b);
            const riv = race.entries.filter((e) => e.c).map((e) => `${e.c.name} ${race.time(e).toFixed(1)} f${e.falls} m${e.missed} r${e.r.brain.rescues}`);
            const place = race.order().indexOf(you) + 1, len = race.length;
            const out = {
                seed, course: c.name, len: Math.round(len), place, start: how, time: t === null ? null : +t.toFixed(1), avg: t ? +(len / (t - you.penalty)).toFixed(1) : 0,
                missed: you.missed, wide, gaps, lead: +(lead / fps / (t || 1)).toFixed(2), near: +(near / fps / (t || 1)).toFixed(2), riv, places, ...R.sum(),
            };
            g.runs.quit();
            return out;
        },

        async run({ rider, seed, fps, seconds = 120, from = 45 }) {
            await settle();
            seedRandom(seed * 131 + 7);
            const k = (seed % 5) - 2, z = 200 + (seed % 7) * 420;
            await place(pisteCenter(k, z), z, { speed: 12 });
            globalThis.SNOWFLOW.S.runSeconds = seconds;
            g.hound.setMode("timed");
            g.runs.start("score");
            const R = new Rider(rider, fps);
            await g.ride(0.1, { fps });
            // The last stretch, with a little riding before it to fill the tank.
            g.runs.left = Math.min(g.runs.left, from);
            let caught = null, minGap = 1e9, close = 0, trace = [], dodges = 0;
            await g.ride(from + 12, {
                fps, drive: (I) => R.drive(I), each: () => {
                    R.note();
                    const H = g.hound;
                    if (H.state === "chase") {
                        minGap = Math.min(minGap, H.gap);
                        if (H.gap < 15) close += 1 / fps;
                        const s = Math.floor(g.runs.left / 5);
                        if (trace[s] === undefined) trace[s] = Math.round(H.gap);
                    }
                    for (const e of g.tricks.events) if (/Dodged/.test(e.text || e.name || "")) dodges++;
                    if (by.hunt.kill.on) { caught = +g.runs.left.toFixed(1); return true; }
                    return g.runs.state !== "run";
                },
            });
            const out = { seed, caught, gap: caught === null ? +g.hound.gap.toFixed(1) : 0, minGap: +minGap.toFixed(1), close: +close.toFixed(1), dodges, trace: trace.reverse().filter((x) => x !== undefined).join(" "), ...R.sum() };
            g.runs.quit();
            await g.ride(0.3);
            return out;
        },

        async hunt({ rider, seed, fps }) {
            await settle();
            seedRandom(seed * 173 + 5);
            const k = (seed % 5) - 2, z = 200 + (seed % 7) * 420;
            await place(pisteCenter(k, z), z, { speed: 12 });
            g.runs.start("hunt");
            const R = new Rider(rider, fps);
            let t = 0;
            await g.ride(240, { fps, drive: (I) => R.drive(I), each: (s) => { R.note(); t = s; return by.hunt.kill.on; } });
            const out = { seed, hunts: by.hunt.wave, lasted: +t.toFixed(0), ...R.sum() };
            g.runs.quit();
            await g.ride(0.3);
            return out;
        },

        /** Straight off park kickers, no steering, tucked (`boost` 0) or burning (1). */
        async kicker({ seed, fps, boost }) {
            await settle();
            const list = [...g.park.featuresIn(-330, 150, 330, 1500)].filter((k) => !k.rail && !k.pipe && !k.runout);
            const k = list[(seed * 7) % list.length], dx = Math.sin(k.yaw), dz = Math.cos(k.yaw), b = by.boost;
            await place(k.x - dx * 30, k.z - dz * 30, { facing: k.yaw, speed: boost ? 36 : 29 });
            b.tank = 0; b.full = false;
            if (boost) b.add(0.99);
            const out = { seed, boost };
            let land = 0;
            await g.ride(7, {
                fps, drive: (I) => { I.tuck = 1; I.boostHeld = !!boost; }, each: (t) => {
                    const u = (ch.position.x - k.x) * dx + (ch.position.z - k.z) * dz - k.L;
                    if (ch.bailHit > 0) { out.crash = ch.crashReport?.what || "landing"; out.at = Math.round(u); return true; }
                    if (ch.report?.kind === "air" && ch.report.launch === "kicker") { out.flew = Math.round(ch.report.distance); land = t; }
                    return !!ch.rail || (land && t > land + 1) || (!land && u < 0 && t > 4);
                },
            });
            return out;
        },
    };
    // Posing, sound, readouts and pictures cost most of the time and change nothing the riding reads.
    const off = () => {};
    for (const [o, ...names] of [
        [g.figure, "update", "sync"], [g.spray, "emit", "update"], [g.npcs, "sync"], [g.hud, "update"], [g.sfx, "update", "crowd"], [g.music, "update"], [g.coach, "update"],
        [g.rails, "update"], [g.wake, "update"], [g.contact, "update"], [g.sky, "render"], [g.shadows, "update"], [g.weapons, "update"],
        [g.board, "update"], [by.rivals.raceMode, "draw"], [by.boost, "draw"], [g.trees, "_bucket"],
    ]) for (const n of names) if (typeof o[n] === "function") o[n] = off;
    for (const q of g.npcs.crowd.puppets) q.pose = off;
    for (const m of g.scene.meshes) m.setEnabled(false);
    // The riders of the hill stay away: only the race's own, and nothing drawn that the riding does not read.
    g.npcs.setCount(0);
    if (g.menu.opts) g.menu.opts.riders = 0;
    return courses.length;
}

const pct = (n, of) => `${n} of ${of}`;
const mean = (l, f) => +(l.reduce((a, r) => a + f(r), 0) / Math.max(1, l.length)).toFixed(1);

/** One line about a set of rides. */
function sum(part, rows) {
    if (part === "race") {
        const near = rows.filter((r) => Math.min(...r.gaps.map(Math.abs)) <= 3).length;
        return {
            won: pct(rows.filter((r) => r.place === 1).length, rows.length), places: [1, 2, 3, 4].map((p) => rows.filter((r) => r.place === p).length).join("/"),
            within3: pct(near, rows.length), nearest: mean(rows, (r) => Math.min(...r.gaps.map(Math.abs))), behindWinner: mean(rows, (r) => Math.max(0, -r.gaps[0])),
            worst: Math.max(...rows.map((r) => -r.gaps[0])), avg: mean(rows, (r) => r.avg), bails: mean(rows, (r) => r.bails), burn: mean(rows, (r) => r.burn),
            near: mean(rows, (r) => r.near * 100), rivalSpeed: mean(rows, (r) => { const t = r.riv.map((x) => +x.split(" ")[1]); return r.len / (t.reduce((a, b) => a + b, 0) / t.length); }),
        };
    }
    if (part === "run") {
        const ok = rows.filter((r) => r.caught === null);
        return { lasted: pct(ok.length, rows.length), gapAtBuzzer: mean(ok, (r) => r.gap), leftWhenCaught: mean(rows.filter((r) => r.caught !== null), (r) => r.caught), v: mean(rows, (r) => r.v), burn: mean(rows, (r) => r.burn), tricks: mean(rows, (r) => r.tricks), bails: mean(rows, (r) => r.bails), dodges: mean(rows, (r) => r.dodges) };
    }
    if (part === "hunt") return { hunts: rows.map((r) => r.hunts).sort((a, b) => a - b).join(" "), mean: mean(rows, (r) => r.hunts), lasted: mean(rows, (r) => r.lasted), bails: mean(rows, (r) => r.bails) };
    return { crashed: pct(rows.filter((r) => r.crash).length, rows.length), flew: mean(rows.filter((r) => r.flew), (r) => r.flew), what: rows.filter((r) => r.crash).map((r) => `${r.seed}: ${r.crash} at ${r.at}`) };
}

export default async ({ run, log }) => {
    await run(install);
    const part = arg("part", ""), fps = Number(arg("fps", 60));
    const go = async (part, o, from, n) => {
        const rows = [];
        for (let seed = from; seed < from + n; seed++) {
            const r = await run(([p, q]) => globalThis.DIFFICULTY[p](q), [part, { ...o, seed, fps: o.fps || fps }]);
            rows.push(r);
            if (process.argv.includes("--rows")) log(JSON.stringify(r));
        }
        return rows;
    };
    const line = (part, name, rows, ms, f = fps) => log(`${part} ${name} ${f} fps, ${Math.round(ms / 1000)} s: ${JSON.stringify(sum(part, rows))}`);
    if (part) {
        const o = { rider: arg("rider", "decent"), level: arg("level", "even"), seconds: Number(arg("seconds", 120)), boost: Number(arg("boost", 1)), levels: JSON.parse(arg("levels", "{}")) };
        const t0 = Date.now(), rows = await go(part, o, Number(arg("from", 0)), Number(arg("n", 6)));
        line(part, part === "race" ? `${o.level} ${o.rider}` : part === "kicker" ? `boost ${o.boost}` : part === "run" ? `${o.seconds} s ${o.rider}` : o.rider, rows, Date.now() - t0);
        return;
    }
    // [part, its options, first seed, rides, what must hold, what it means when it does not]
    const full = process.argv.includes("--full");
    const won = (l) => l.filter((r) => r.place === 1).length, lasted = (l) => l.filter((r) => r.caught === null).length;
    const crashed = (l) => l.filter((r) => r.crash).length, hunts = (l) => mean(l, (r) => r.hunts);
    const close = (l) => l.filter((r) => Math.min(...r.gaps.map(Math.abs)) <= 3).length;
    const N = Number(arg("n", 24));
    const cells = full ? [
        ["race", { rider: "casual", level: "easy" }, N, (l) => won(l) >= N * 0.25 && won(l) <= N * 0.75 && close(l) >= N * 0.5, "a casual rider should win about half of the Easy races"],
        ["race", { rider: "decent", level: "even" }, N, (l) => won(l) >= N * 0.25 && won(l) <= N * 0.75 && close(l) >= N * 0.4, "a decent rider should win about half of the Even races"],
        ["race", { rider: "decent", level: "hard" }, N, (l) => won(l) <= N * 0.4, "a decent rider should win about one Hard race in six"],
        ["race", { rider: "expert", level: "hard" }, N, (l) => won(l) >= N * 0.35 && won(l) <= N * 0.85, "an expert should win about 60% of the Hard races"],
        ["kicker", { boost: 0 }, N, (l) => crashed(l) <= N * 0.2, "a straight kicker should be safe"],
        ["kicker", { boost: 1 }, N, (l) => crashed(l) <= N * 0.2, "a straight boosted kicker should be safe"],
        ["run", { rider: "casual" }, N, (l) => lasted(l) <= N * 0.25, "a rider who glides should be caught"],
        ["run", { rider: "decent" }, N, (l) => lasted(l) >= N * 0.25 && lasted(l) <= N * 0.75, "a decent rider should last about half the time"],
        ["run", { rider: "expert" }, N, (l) => lasted(l) >= N * 0.65, "a rider who tucks and boosts should last about 85% of the time"],
        ["hunt", { rider: "decent" }, N, (l) => hunts(l) >= 2.5 && hunts(l) <= 5.5, "a decent rider should see three to five hunts"],
    ] : [
        ["kicker", { boost: 1 }, 8, (l) => crashed(l) <= 2, "straight boosted kickers crash"],
        ["race", { rider: "casual", level: "easy" }, 1, (l) => l[0].time && l[0].gaps[0] > -25, "a casual rider is far behind on Easy"],
        ["race", { rider: "expert", level: "hard" }, 1, (l) => l[0].time && Math.abs(l[0].gaps[0]) < 15, "an expert and the Hard rivals are far apart"],
        ["run", { rider: "casual" }, 2, (l) => lasted(l) < 2, "a rider who glides outlasts the Drifthound"],
        ["run", { rider: "expert" }, 2, (l) => lasted(l) > 0 && l.every((r) => r.minGap < 35), "a rider who tucks and boosts is caught, or never sees it close"],
    ];
    const bad = [];
    for (const [p, o, n, holds, why] of cells) {
        const t0 = Date.now(), rows = await go(p, { seconds: 120, ...o, fps: full ? fps : 30 }, 0, n);
        line(p, Object.values(o).join(" "), rows, Date.now() - t0, full ? fps : 30);
        if (!holds(rows)) bad.push(why);
    }
    if (bad.length) throw new Error("difficulty: " + bad.join("; "));
};
