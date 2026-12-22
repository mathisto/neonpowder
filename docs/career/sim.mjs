/**
 * The career economy, ridden by made-up players.
 *
 *   node docs/career/sim.mjs            first draft and tuned rules, side by side
 *   node docs/career/sim.mjs --quick    fewer careers, for trying a number
 *   node docs/career/sim.mjs --scores   only what the made-up riders score
 *   node docs/career/sim.mjs --why      also: each rule changed, and each guess made worse
 *
 * Exits 1 when the tuned rules miss a target, so a build can run it.
 *
 * Two parts. The first rides timed runs through the game's own scoring
 * (game/src/character/tricks.js), so a change to the points moves the money
 * here too. The second plays whole careers with those runs: pay, shop, passes,
 * flights. economy.md explains the rules; the numbers live here in RULES.
 *
 * What is measured in the game: how often scripted riders fall, how often they
 * outlast the Drifthound and how often they win races (docs/features/hunt.md,
 * rivals.md, tools/checks/difficulty.mjs), air times and heights
 * (docs/GAMEPLAY.md). What is guessed: which tricks people pick, how fast they
 * learn, how often goals and gaps come up, and what they choose to buy.
 */

const QUICK = process.argv.includes("--quick");
const CAREERS = QUICK ? 40 : 200;
const HOURS = 40;

// The scoring reads storage as it loads; give it an empty one.
Object.defineProperty(globalThis, "localStorage", {
    configurable: true, value: { getItem: () => null, setItem() {}, removeItem() {} },
});
const { TrickSystem } = await import("../../game/src/character/tricks.js");
const { GAPS } = await import("../../game/src/features/goals/gaps.js");

// ------------------------------------------------------------------- chance

let seed = 1;
const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
Math.random = rnd; // the injuries draw from it
const chance = (p) => rnd() < p;
const between = (a, b) => a + (b - a) * rnd();
const normal = () => rnd() + rnd() + rnd() + rnd() + rnd() + rnd() - 3;
const wait = (mean) => -Math.log(1 - rnd()) * mean;
const pick = (l) => l[(rnd() * l.length) | 0];
/** A value at skill 0 (the casual scripted rider), 0.5 (decent) and 1 (expert). */
const at = (s, [a, b, c]) => (s < 0.5 ? a + (b - a) * s * 2 : b + (c - b) * (s - 0.5) * 2);
const quantile = (l, q) => {
    const v = [...l].sort((a, b) => a - b);
    return v.length ? v[Math.min(v.length - 1, Math.floor(q * v.length))] : NaN;
};
const median = (l) => quantile(l, 0.5);
const mean = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);

// ---------------------------------------------------------- part 1: the runs

/**
 * One timed run. `s` is skill, 0 to 1. `power` is how far the career rider has
 * grown, 0 (day one) to 1 (today's rider). `hunter` rides for tricks.
 */
function timedRun(s, power, hunter, seconds = 120) {
    const T = new TrickSystem();
    const DT = 0.25;
    const ch = { grounded: true, rail: null, bail: 0, pressDir: 0, speed: 20, carve: 0.4, perfect: false, bailHit: 0, bailSite: "", report: null, pressReport: null, crashReport: null };
    const step = () => {
        T.update(DT, ch);
        ch.report = ch.pressReport = ch.crashReport = null;
        ch.perfect = false;
        for (const e of T.events) if (e.kind === "bail") { bails++; lost = Math.max(lost, e.lost); }
    };
    let bails = 0, lost = 0, t = 0;
    const lasts = chance(at(s, [0, 13 / 24, 21 / 24]));
    const end = lasts ? seconds : seconds - between(1, 12);
    const falls = at(s, [0.9, 0.6, 0.15]) / 60;
    const gap = (hunter ? at(s, [9, 5, 3.2]) : at(s, [14, 9, 6]));
    const roll = (dur, each) => {
        for (const stop = Math.min(end, t + dur); t < stop; t += DT) {
            each?.();
            step();
        }
    };
    const fall = () => {
        ch.crashReport = { what: "Caught an edge", hit: between(0.3, 0.9), site: "" };
        ch.bail = 1.7;
        step();
        ch.speed = 4;
        roll(2.5);
        ch.bail = 0;
        roll(2);
        ch.speed = at(s, [17, 21, 25]) * (0.85 + 0.15 * power);
    };

    while (t < end) {
        ch.speed = at(s, [17, 21, 25]) * (0.85 + 0.15 * power) * between(0.85, 1.15);
        // Riding to the next thing. A manual on the way holds the chain open.
        const ride = 0.6 + wait(gap);
        const press = s > 0.35 && chance(hunter ? 0.45 * s : 0.12 * s) ? Math.min(ride, between(0.8, 1 + 3 * s)) : 0;
        if (chance(1 - Math.exp(-falls * ride))) { roll(ride * rnd()); fall(); continue; }
        if (press) {
            ch.pressDir = 1;
            roll(press);
            ch.pressDir = 0;
            ch.pressReport = { end: chance(0.5) ? "Nose" : "Tail", time: press, switch0: false, washout: chance(0.04) };
        }
        roll(ride - press);
        if (t >= end) break;

        const what = rnd();
        if (what < 0.06) {
            // Slalom gates.
            const n = 5 + ((rnd() * 5) | 0);
            let ok = 0;
            for (let i = 0; i < n; i++) { roll(1); if (chance(at(s, [0.6, 0.85, 0.95]))) { ok++; T.gate(ok, n); } else T.gateStreak = 0; }
            T.slalom(ok, n, n, true);
            continue;
        }
        if (what < 0.06 + at(s, [0.08, 0.16, 0.24])) {
            // A rail, ridden to its end or fallen off.
            const m = between(9, 17);
            ch.grounded = false; ch.rail = {};
            roll(m / 14);
            ch.rail = null; ch.grounded = true;
            if (chance(at(s, [0.35, 0.15, 0.05]))) { fall(); continue; }
            ch.report = { kind: "rail", style: pick(["50-50", "Boardslide", "Box 50-50", "Kink 50-50", "Rainbow 50-50"]), distance: m, switch0: false };
            continue;
        }

        // An air. Height grows with the rider: a full pop is 1.55 m on day one
        // and 3.4 m for today's rider.
        const kicker = chance(at(s, [0.2, 0.4, 0.6]));
        const reach = (1.55 + 1.85 * power) / 3.4;
        const use = Math.min(1, between(0.25, 0.6) + 0.55 * s);
        const boost = kicker && chance(at(s, [0, 0.15, 0.4])) ? 1.35 : 1;
        const air = (kicker ? 1.9 * (0.6 + 0.4 * use) : 1.45 * Math.sqrt(use)) * Math.sqrt(reach) * boost;
        const height = (17 * air * air) / 8;
        const spinRate = 500 + 220 * power;
        const room = Math.max(0, air - 0.35);
        const nerve = Math.min(1, between(0, 0.55) + 0.75 * s) * (hunter ? 1 : 0.7);
        const deg = Math.floor((spinRate * room * nerve) / 180) * 180;
        const flips = s > 0.25 && chance(0.55 * s) ? Math.floor((576 * room) / 360) : 0;
        const grabs = chance(at(s, [0.35, 0.6, 0.9])) && air > 0.6 ? [{ id: 1 + ((rnd() * 9) | 0), t: between(0.1, 0.75) * room, tw: chance(s * 0.4) ? room * 0.3 : 0 }] : [];
        const dir = chance(0.5) ? 1 : -1;
        const over = chance(at(s, [0.04, 0.12, 0.3])) ? pick([["tree", 120, 3], ["lift tower", 400, 1], ["chairlift", 300, 1], ["rider", 250, 1], ["snow gun", 200, 1]]) : null;
        ch.grounded = false;
        roll(air);
        ch.grounded = true;
        const risk = at(s, [0.14, 0.08, 0.035]) * (0.5 + nerve) * (hunter ? 1.15 : 1);
        const grade = chance(risk) ? "bail" : chance(at(s, [0.38, 0.22, 0.1])) ? "sketchy" : "clean";
        const part = { spin: dir * deg, flips: flips * (chance(0.7) ? 1 : -1), switch0: chance(0.25), grabs };
        ch.report = {
            kind: "air", grade, airTime: air, height, distance: ch.speed * air, launch: kicker ? "kicker" : "jump",
            switch0: part.switch0, spin: part.spin, flips: part.flips, parts: deg || flips || grabs.length ? [part] : [],
            perfect: chance(kicker ? 0.35 * s : 0), overs: over ? Array.from({ length: over[2] }, () => ({ what: over[0], points: over[1] })) : [],
        };
        if (grade === "bail") { ch.bailHit = between(0.3, 1); fall(); }
    }
    step();
    if (lasts) { T.award("Outlasted the Drifthound", 5000); T.bankNow(); }
    return { score: Math.round(T.score), bails, lost, minutes: Math.min(end, seconds) / 60, lasts };
}

const SKILLS = 11, POWERS = 5, BANK = QUICK ? 40 : 120;
/** Runs ridden ahead of time: bank[hunter][skill][power]. */
const bank = [0, 1].map((hunter) => Array.from({ length: SKILLS }, (_, i) => Array.from({ length: POWERS }, (_, j) => {
    seed = 7919 * (i + 1) + 104729 * (j + 1) + hunter;
    return Array.from({ length: BANK }, () => timedRun(i / (SKILLS - 1), j / (POWERS - 1), hunter));
})));
const near = (v, n) => Math.min(n - 1, Math.max(0, Math.round(v * (n - 1) + between(-0.5, 0.5))));
const drawRun = (s, power, hunter) => pick(bank[hunter ? 1 : 0][near(s, SKILLS)][near(power, POWERS)]);

if (process.argv.includes("--scores")) {
    for (const [name, h] of [["rides for the ride", 0], ["rides for tricks", 1]]) {
        console.log(`\nTwo-minute run, ${name}: median score (10th to 90th percentile)`);
        for (const [label, i] of [["casual", 0], ["", 3], ["decent", 5], ["", 7], ["expert", 10]]) {
            console.log(`  skill ${(i / 10).toFixed(1)} ${label.padEnd(8)}` + [0, 2, 4].map((j) => {
                const v = bank[h][i][j].map((r) => r.score);
                return `power ${(j / 4).toFixed(1)}: ${[median(v), quantile(v, 0.1), quantile(v, 0.9)].map((x) => x.toLocaleString("en-US")).join(" / ")}`.padEnd(46);
            }).join(""));
        }
    }
    process.exit(0);
}

// ------------------------------------------------------ part 2: the economy

/** Things on sale, in the order a sensible rider wants them. Price, and what it adds to `power`. */
const SPINE = {
    first: [
        ["wax", "The Fib, first tin", 40], ["gear", "Spare Pawl, pair", 90, 0.01], ["gear", "Twelve, first own board", 400, 0.05],
        ["pass", "Near Side pass", 500], ["gear", "Loose Tolerance bindings", 250, 0.04], ["gear", "Second Shift Boot", 200, 0.03],
        ["flight", "First flight", 800], ["pass", "Far Side upgrade", 700], ["gear", "Team Photo board", 880, 0.05],
        ["gear", "No. 27 Binding", 550, 0.04], ["gear", "Steel Toe Boot", 440, 0.03], ["flight", "Second flight", 1200], ["heli", "First helicopter day", 500],
        ["pass", "Top Station upgrade", 1300], ["flight", "Third flight", 1600], ["gear", "Forty board", 1920, 0.05],
        ["gear", "No. 9 Press bindings", 1200, 0.05], ["flight", "Fourth flight", 2000], ["flight", "Fifth flight", 2400],
        ["pass", "All the Way About", 3000], ["flight", "Sixth flight", 2800],
    ],
    tuned: [
        ["wax", "The Fib, first tin", 15], ["gear", "Spare Pawl, pair", 35, 0.01], ["gear", "Twelve, first own board", 220, 0.05],
        ["pass", "Near Side pass", 180], ["gear", "Loose Tolerance bindings", 120, 0.04], ["gear", "Second Shift Boot", 140, 0.03],
        ["flight", "First flight", 300], ["pass", "Far Side upgrade", 370], ["gear", "Team Photo board", 480, 0.05],
        ["gear", "No. 27 Binding", 270, 0.04], ["flight", "Second flight", 400], ["gear", "Steel Toe Boot", 310, 0.03], ["heli", "First helicopter day", 150],
        ["flight", "Third flight", 500], ["pass", "Top Station upgrade", 850], ["gear", "Forty board", 1050, 0.05],
        ["gear", "No. 9 Press bindings", 600, 0.05], ["flight", "Fourth flight", 600], ["flight", "Fifth flight", 700],
        ["flight", "Sixth flight", 800], ["pass", "All the Way About", 1800],
    ],
};
/** After that: more boards, coats, goggles and outfits from the twelve brands. */
const SHELF = [90, 90, 90, 110, 110, 120, 120, 140, 140, 150, 160, 160, 180, 180, 180, 200, 220, 220, 240, 260, 260, 280, 300, 320, 480, 480, 480, 480, 520, 600, 650, 700, 900, 1050, 1050, 1050];

const RULES = {
    first: {
        spine: SPINE.first, shelf: SHELF.map((p) => p * 2),
        /** Dollars for a run: what most people would write first. */
        run: (score, minutes) => score / 100,
        variety: () => 1, freshLegs: 0, guideJobs: Infinity, own: 0,
        best: 0, goals: [50, 100, 75], gap: (p) => p / 5, chore: 40, daily: 0,
        race: { easy: 80, even: 150, hard: 300 }, share: [1, 0.5, 0.25, 0], firstWin: 0,
        wax: 40, cover: 60, fall: 0, sponsors: [],
    },
    tuned: {
        spine: SPINE.tuned, shelf: SHELF,
        /** By the minute: a floor for riding, and a step for each doubling of the points per minute. */
        run: (score, minutes) => minutes * (4 + 4.5 * Math.log2(1 + score / minutes / 1000)),
        /** Two rules we tried and cut, because the targets hold without them (--why): a bonus for mixed riding, */
        variety: () => 1,
        /** and double-pay runs waiting after days away (one for every two days, this many at most). */
        freshLegs: 0,
        /** Jobs for the heli guide that earn the license without a 50,000-point run. */
        guideJobs: 6,
        /** A fourth goal set from the rider's own last five runs. */
        own: 12,
        best: 12, goals: [20, 45, 30], gap: (p) => 10 + p / 20, chore: 45, daily: 25,
        race: { easy: 22, even: 32, hard: 52 }, share: [1, 0.7, 0.5, 0.35], firstWin: 1,
        /** Day Cover: eight runs, and what a run with a fall in it brings. Paid singly. */
        wax: 15, cover: 12, fall: 2,
        /** [runs ridden, signing fee, share added to run pay] */
        sponsors: [[40, 150, 0.08], [130, 300, 0.08], [300, 600, 0.08]],
    },
};

/**
 * The players. `s`: skill at the start, the most they reach, and hours to get
 * two thirds of the way. `mix`: what they ride. `visit`: minutes, and days until the next.
 */
const PLAYERS = {
    beginner: { name: "Beginner who crashes", s: [0, 0.45, 12], mix: { timed: 0.62, race: 0.1, chore: 0.13, free: 0.15 }, visit: [40, 2], wax: 0.5, cover: true },
    steady: { name: "Steady kid", s: [0.15, 0.65, 10], mix: { timed: 0.5, race: 0.2, hunted: 0.08, chore: 0.12, free: 0.1 }, visit: [45, 1], wax: 0.8 },
    hunter: { name: "Trick hunter", s: [0.4, 1, 9], mix: { timed: 0.78, race: 0.05, chore: 0.05, free: 0.12 }, visit: [60, 1], hunter: 1, wax: 0.6 },
    grinder: { name: "One-spot speedrunner", s: [0.5, 1, 7], mix: { race: 1 }, visit: [60, 1], oneSpot: true, wax: 1 },
    twin: { name: "Same skill, rides it all", s: [0.5, 1, 7], mix: { timed: 0.4, race: 0.4, hunted: 0.05, chore: 0.07, free: 0.08 }, visit: [60, 1], wax: 1 },
    weekly: { name: "15 minutes a week", s: [0.1, 0.55, 6], mix: { timed: 0.7, race: 0.15, chore: 0.1, free: 0.05 }, visit: [15, 7], wax: 0.4 },
    worker: { name: "Works every pass", s: [0, 0.45, 12], mix: { chore: 0.6, timed: 0.3, free: 0.1 }, visit: [40, 2], wax: 0, works: true },
};
/** Shifts that earn a pass instead of money, in order. The last pass takes postcards, so it is not here. */
const SHIFTS = [5, 10, 20];

/** Minutes between runs: results, the lift, the shop. */
const BETWEEN = 0.7;
/** The guesses, for making them worse in --why: points, speed of learning, how often goals, gaps and feats come. */
const GUESS = { score: 1, learn: 1, finds: 1, between: 1 };
const DAY_FEATS = 25;
/** Hours of play at which money and meaning are looked at. */
const CHECK_AT = 10;

function career(P, R, n) {
    seed = 15485863 + n * 32452843;
    let t = 0, cash = 0, earned = 0, spent = 0, runs = 0, day = 0, inVisit = 0, legs = 0, tin = 0, cover = 0;
    let gearPower = 0, feats = 0, meaningful = 0, counted = 0, wins = 0, shelf = 0, shifts = 0, passes = 0, places = 1, dry = 0, longest = 0;
    const spine = R.spine.filter((i) => !P.oneSpot || i[0] === "gear" || i[0] === "wax").map((i) => [...i]);
    const upkeep = { wax: 0, food: 0, cover: 0, back: 0 };
    const when = {}, bests = new Map(), last = [], gaps = new Set(), goals = [false, false, false], wonOn = new Set();
    const idle = [], hourly = [];
    let license = false, guided = 0, visitDaily = false, passHours = [];
    const mark = (k) => { when[k] ??= t / 60; };
    const luck = between(-0.05, 0.05);
    const from = {};
    const note = (what, v) => { if (t < CHECK_AT * 60) from[what] = (from[what] || 0) + v; return v; };
    const earn = (what, v) => { cash += v; earned += v; note(what, v); };

    while (t < HOURS * 60) {
        if (inVisit >= P.visit[0]) {
            inVisit = 0; day += P.visit[1]; visitDaily = false;
            legs = Math.min(R.freshLegs, legs + P.visit[1] / 2);
        }
        const s = Math.max(0, Math.min(1, P.s[0] + luck + (P.s[1] - P.s[0]) * (1 - Math.exp((-t / 60 / P.s[2]) * GUESS.learn))));
        const power = Math.min(1, 0.6 * (feats / DAY_FEATS) + gearPower);
        // What to ride. The first two runs are always timed ones on the home hill.
        let kind = "timed";
        if (runs >= 2 || P.oneSpot) {
            let r = rnd();
            for (const k in P.mix) { r -= P.mix[k]; if (r < 0) { kind = k; break; } }
        }
        let minutes = 2, pay = 0, news = false, restart = false;
        const zone = P.oneSpot ? 0 : (rnd() * places) | 0;

        if (kind === "timed" || kind === "hunted") {
            const run = drawRun(s, power, P.hunter);
            minutes = run.minutes;
            let score = run.score * GUESS.score;
            if (kind === "hunted") { minutes = at(s, [0.6, 1.8, 2.4]) * between(0.6, 1.4); score *= minutes / 2.2; }
            
            pay = note("runs", R.run(score, minutes));
            if (cover > 0) { pay += note("cover", Math.min(1, run.bails) * R.fall); cover--; }
            const spot = kind + zone, b = bests.get(spot);
            if (!b || score > b) {
                if (b && R.best) pay += note("own bests", R.best * Math.min(3, Math.log2(score / b)));
                if (b || runs < 1) news = true;
                bests.set(spot, Math.max(1, score));
            }
            if (score >= 50000) license = true;
            // The first daily run of a visit, for some.
            if (R.daily && !visitDaily && chance(0.3)) { visitDaily = true; earn("daily run", R.daily); }
        } else if (kind === "race") {
            const level = P.oneSpot ? (s > 0.7 ? "hard" : "even") : s < 0.35 ? "easy" : s < 0.75 ? "even" : "hard";
            const course = P.oneSpot ? 0 : (rnd() * 8 * places) | 0;
            const spot = level + course, seen = bests.get(spot);
            const known = 0.2 * (1 - Math.exp(-(seen?.n || 0) / 30));
            const win = Math.min(0.95, { easy: at(s, [0.38, 0.9, 1]), even: at(s, [0.05, 0.62, 0.9]), hard: at(s, [0, 0.17, 0.62]) }[level] + 1.5 * known);
            const place = chance(win) ? 0 : 1 + ((rnd() * 3) | 0);
            minutes = at(s, [1.7, 1.4, 1.2]);
            // A speedrunner gives up on a bad start, and is paid nothing for it.
            if (P.oneSpot && chance(0.3)) { restart = true; minutes *= between(0.1, 0.6); } else {
                pay = note("races", R.race[level] * R.share[place]);
                if (place === 0) {
                    wins++;
                    if (!wonOn.has(spot)) { wonOn.add(spot); pay += note("races", pay * R.firstWin); news = true; }
                }
                const time = (1 - known) * (1 + 0.02 * normal()), best = seen?.time ?? 9;
                if (seen && time < best) { news = true; pay += note("own bests", R.best ? Math.min(15, (1 - time / best) * 500) : 0); }
                bests.set(spot, { n: (seen?.n || 0) + 1, time: Math.min(best, time) });
            }
        } else if (kind === "chore") {
            minutes = 3;
            if (when["First flight"] !== undefined && ++guided >= R.guideJobs) license = true;
            if (P.works && passes < SHIFTS.length) {
                news = true;
                if (++shifts >= SHIFTS[passes]) { shifts = 0; passes++; passHours.push((t + minutes) / 60); }
            } else { pay = note("jobs", R.chore); }
        } else minutes = between(2, 5);

        // Sponsors, and the two rules that were cut.
        if (!restart && pay > 0 && kind !== "chore") {
            last.push(kind + (kind === "race" ? "" : zone));
            if (last.length > 5) last.shift();
            pay *= R.variety(new Set(last).size);
            pay += note("sponsors", pay * R.sponsors.reduce((a, [need, , share], i) => a + (runs >= need && (i === 0 || !P.oneSpot) ? share : 0), 0));
            if (legs >= 1) { legs--; pay *= 2; }
        }
        for (const [i, [need, fee]] of R.sponsors.entries()) if (runs === need && !restart && (i === 0 || !P.oneSpot)) { earn("sponsors", fee); news = true; mark("sponsor" + i); }

        // Goals, gaps and feats.
        if (!restart) {
            const k = P.oneSpot ? 0.12 : kind === "race" ? 0.35 : kind === "chore" ? 0.25 : 1;
            [0.3 + 0.35 * s, 0.05 + 0.2 * s, 0.14 + 0.18 * s].forEach((p, i) => {
                if (!goals[i] && chance(p * k * GUESS.finds)) { goals[i] = true; pay += note("goals", R.goals[i]); news = true; }
            });
            if (goals.every(Boolean)) goals.fill(false);
            if (R.own && kind !== "free" && chance((P.oneSpot ? 0.15 : 0.35) * GUESS.finds)) { pay += note("goals", R.own); news = true; }
            if (kind !== "race" || !P.oneSpot) for (const g of GAPS) {
                if (!gaps.has(g.id) && chance(GUESS.finds * k * (0.015 + 0.09 * s * (0.4 + 0.6 * power)) * Math.min(1.5, 250 / g.points))) { gaps.add(g.id); pay += note("gaps", R.gap(g.points)); news = true; }
            }
            if (feats < DAY_FEATS && chance(GUESS.finds * (P.oneSpot ? 0.03 : 0.16) * (1 - feats / DAY_FEATS * 0.7) * (0.5 + s))) { feats++; news = true; }
        }

        pay = Math.round(pay);
        cash += pay; earned += pay;
        minutes += restart ? 0.1 : BETWEEN * GUESS.between;
        t += minutes; inVisit += minutes;
        if (!restart) runs++;

        // The shop. Upkeep first, then the next thing wanted, then anything small.
        let bought = false;
        const spend = (v) => { cash -= v; spent += v; };
        if (when.buy !== undefined && kind !== "chore" && kind !== "free" && !restart) {
            if (tin > 0) tin--;
            else if (cash > R.wax * 2 && chance(P.wax)) { spend(R.wax); upkeep.wax += R.wax; tin = 4; }
            if (P.cover && cover <= 0 && cash > R.cover * 3 && chance(0.4)) { spend(R.cover); upkeep.cover += R.cover; cover = 8; }
            if (cash > 40 && chance(0.12)) { spend(6); upkeep.food += 6; }
        }
        const next = () => spine.find((i) => (i[0] !== "heli" || license) && !(P.works && i[0] === "pass"));
        for (let i = next(); i && cash >= i[2]; i = next()) {
            spend(i[2]);
            spine.splice(spine.indexOf(i), 1);
            bought = true;
            mark("buy");
            if (i[0] === "gear") { gearPower += i[3]; if (/Twelve/.test(i[1])) mark("board"); if (/Forty/.test(i[1])) mark("top board"); }
            if (i[0] === "pass") { places++; mark(i[1]); }
            if (i[0] === "flight") { places++; mark(i[1]); }
            if (i[0] === "heli") mark("helicopter");
            if (!spine.length) mark("spine");
        }
        // Coats and more boards: all that is left for the grinder is gear, so he skips them.
        while (!spine.length && !P.oneSpot && shelf < R.shelf.length && cash >= R.shelf[shelf]) { spend(R.shelf[shelf++]); bought = true; if (shelf === R.shelf.length) mark("shelf"); }

        const want = next()?.[2] ?? (P.oneSpot ? 0 : R.shelf[shelf] ?? 0);
        if (cash > want) idle.push(cash - want); else idle.push(0);
        const hour = Math.floor(t / 60);
        if (hour > hourly.length) hourly.push({ earned, cash, over: Math.max(0, cash - want), runs: counted, meaningful });
        // A run means something when it brought a first, or bought something, or paid a tenth of the next thing wanted.
        if (!restart && kind !== "free") {
            counted++;
            if (news || bought || (want > 0 && pay >= want * 0.1)) meaningful++;
        }
        if (bought) dry = 0; else { dry += minutes; if (spine.length) longest = Math.max(longest, dry); }
        if (cash < 0) throw new Error("a wallet went below zero");
    }
    return { when, from, earned, hourly, upkeep, longest, passHours };
}

// ---------------------------------------------------------------- the report

const SOURCES = ["runs", "races", "goals", "jobs", "gaps", "own bests", "sponsors", "daily run", "cover"];
const MARKS = [["buy", "first purchase"], ["board", "own board"], ["Near Side pass", "Near Side pass"], ["First flight", "first flight"], ["Far Side upgrade", "Far Side pass"], ["helicopter", "helicopter day"], ["Top Station upgrade", "Top Station pass"], ["top board", "top board"], ["spine", "everything that opens or improves"], ["shelf", "the whole shop"]];
const h = (v) => (Number.isFinite(v) ? (v < 1 ? `${Math.round(v * 60)} min` : `${v.toFixed(1)} h`) : `${HOURS} h+`);
const usd = (v) => "$" + Math.round(v).toLocaleString("en-US");
const table = (rows) => {
    const w = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
    for (const r of rows) console.log("  " + r.map((c, i) => (i ? String(c).padStart(w[i]) : String(c).padEnd(w[i]))).join("  "));
};

function report(name, R = RULES[name], quiet = false) {
    const out = {}, careers = quiet ? 30 : CAREERS;
    for (const k in PLAYERS) {
        if (k === "worker" && name === "first") continue;
        const all = Array.from({ length: careers }, (_, n) => career(PLAYERS[k], R, n));
        const hour = (n, f) => median(all.map((c) => f(c.hourly[Math.min(n, c.hourly.length) - 1])));
        const reach = (m) => { const v = all.map((c) => c.when[m] ?? Infinity); return [median(v), quantile(v, 0.9)]; };
        out[k] = {
            name: PLAYERS[k].name, marks: Object.fromEntries(MARKS.map(([m]) => [m, reach(m)])), first90: reach("buy")[1] * 60, board90: reach("board")[1] * 60,
            perHour: hour(CHECK_AT, (x) => x.earned) / CHECK_AT, idle: hour(CHECK_AT, (x) => x.over / x.earned), idle20: hour(20, (x) => x.over / x.earned),
                        share: median(all.map((c) => c.hourly[CHECK_AT - 1].meaningful / c.hourly[CHECK_AT - 1].runs)),
            longest: median(all.map((c) => c.longest)), upkeep: median(all.map((c) => (c.upkeep.wax + c.upkeep.food + c.upkeep.cover) / c.earned)),
            from: SOURCES.map((x) => mean(all.map((c) => (c.from[x] || 0) / SOURCES.reduce((a, y) => a + (c.from[y] || 0), 0)))),
            passHours: SHIFTS.map((_, i) => median(all.map((c) => c.passHours[i] ?? Infinity))),
        };
    }
    if (quiet) return out;
    console.log(`\n${name === "first" ? "BEFORE: the first draft" : "AFTER: the tuned rules"} (${CAREERS} careers each, median)\n`);
    const ks = Object.keys(out);
    table([["Hours of play to", ...ks.map((k) => out[k].name)], ...MARKS.map(([m, label]) => [label, ...ks.map((k) => h(out[k].marks[m][0]))])]);
    console.log("");
    table([[`After ${CHECK_AT} hours`, ...ks.map((k) => out[k].name)],
        ["earned an hour", ...ks.map((k) => usd(out[k].perHour))],
        ["against the beginner", ...ks.map((k) => (out[k].perHour / out.beginner.perHour).toFixed(2) + "x")],
        ["idle money, share of all earned", ...ks.map((k) => Math.round(out[k].idle * 100) + "%")],
        ["idle money at 20 hours", ...ks.map((k) => Math.round(out[k].idle20 * 100) + "%")],
        ["runs with a meaningful reward", ...ks.map((k) => Math.round(out[k].share * 100) + "%")],
        ["longest stretch without buying", ...ks.map((k) => Math.round(out[k].longest) + " min")],
        ["wax, food and cover, share of income", ...ks.map((k) => Math.round(out[k].upkeep * 100) + "%")]]);
    if (name === "tuned") {
        console.log("");
        table([[`Where the first ${CHECK_AT} hours' money comes from`, ...ks.map((k) => out[k].name)], ...SOURCES.map((x, i) => [x, ...ks.map((k) => Math.round(out[k].from[i] * 100) + "%")])]);
    }
    const g = out.grinder.perHour;
    console.log(`\n  The one-spot speedrunner earns ${(g / out.twin.perHour).toFixed(2)}x the same skill riding everything, ${(g / out.hunter.perHour).toFixed(2)}x the trick hunter, ${(g / out.steady.perHour).toFixed(2)}x the steady kid.`);
    if (out.worker) console.log(`  Working for passes: ${["Near Side", "Far Side", "Top Station"].map((p, i) => `${p} after ${h(out.worker.passHours[i])}`).join(", ")}.`);
    return out;
}

/** The four targets. */
function judge(o) {
    const normal = ["beginner", "steady", "hunter", "twin", "weekly"];
    const riders = [...normal, "grinder"];
    const pays = normal.map((k) => o[k].perHour);
    const visits = Math.ceil((o.weekly.marks["First flight"][0] * 60) / PLAYERS.weekly.visit[0]);
    return [
        ["1. Nine careers in ten buy something inside 10 minutes and own a board inside the hour", Math.max(...riders.map((k) => o[k].first90)) <= 10 && Math.max(...riders.map((k) => o[k].board90)) <= 60,
            `${Math.round(Math.max(...riders.map((k) => o[k].first90)))} min, ${Math.round(Math.max(...riders.map((k) => o[k].board90)))} min`],
        ["2. The 15-minutes-a-week player flies somewhere new by the eighth visit", visits <= 8, `visit ${Number.isFinite(visits) ? visits : "never"}`],
        [`3. Two runs in three mean something in the first ${CHECK_AT} hours, and under 10% of money lies idle`, Math.min(...normal.map((k) => o[k].share)) >= 2 / 3 && Math.max(...normal.map((k) => o[k].idle)) <= 0.1,
            `lowest ${Math.round(Math.min(...normal.map((k) => o[k].share)) * 100)}%, idle ${Math.round(Math.max(...normal.map((k) => o[k].idle)) * 100)}%`],
        ["4. One spot pays no better than riding it all, and the best-paid earn at most 2.5x the beginner", o.grinder.perHour <= o.twin.perHour && Math.max(...pays) / o.beginner.perHour <= 2.5,
            `${(o.grinder.perHour / o.twin.perHour).toFixed(2)}x, ${(Math.max(...pays) / o.beginner.perHour).toFixed(1)}x`],
    ];
}

const t0 = Date.now();
const before = report("first"), after = report("tuned");
console.log("\nTARGETS\n");
const a = judge(before), b = judge(after);
table([["", "before", "", "after", ""], ...b.map(([label, ok, got], i) => [label, a[i][1] ? "met" : "MISSED", a[i][2], ok ? "met" : "MISSED", got])]);

const typical = (s, power, hunter, f) => median(bank[hunter][Math.round(s * 10)][Math.round(power * 4)].map(f));
console.log("\nWhat a two-minute run pays before bonuses (tuned): " + [["casual, day one", 0, 0, 0], ["decent", 0.5, 0.5, 0], ["expert", 1, 1, 0], ["expert, tricks", 1, 1, 1]].map(([n, s, p, k]) =>
    `${n} ${typical(s, p, k, (r) => r.score).toLocaleString("en-US")} points = ${usd(typical(s, p, k, (r) => RULES.tuned.run(r.score, r.minutes)))}`).join("; "));
const coverPays = (s, p, k) => 8 * RULES.tuned.fall * mean(bank[k][Math.round(s * 10)][Math.round(p * 4)].map((r) => Math.min(1, r.bails)));
console.log(`Day Cover at ${usd(RULES.tuned.cover)} pays back, over its eight runs: casual ${usd(coverPays(0, 0.25, 0))}, decent ${usd(coverPays(0.5, 0.5, 0))}, expert ${usd(coverPays(1, 1, 0))}`);
const sum = (l) => l.reduce((a, i) => a + (i[2] ?? i), 0);
console.log(`Everything that opens or improves costs ${usd(sum(SPINE.tuned))} (gear ${usd(sum(SPINE.tuned.filter((i) => i[0] === "gear")))}, passes ${usd(sum(SPINE.tuned.filter((i) => i[0] === "pass")))}, flights ${usd(sum(SPINE.tuned.filter((i) => i[0] === "flight")))}); the rest of the shop ${usd(sum(SHELF))}`);
const small = { ...RULES.tuned, shelf: [], spine: SPINE.tuned.filter((i) => ["Near Side pass", "Far Side upgrade"].includes(i[1]) || ((i[0] === "gear" || i[0] === "wax") && i[2] < 500 && !/Steel/.test(i[1]))) };
const lasts = report("", small, true);
console.log(`The one-mountain version (${usd(sum(small.spine))} of things) is bought out after: ${["beginner", "steady", "hunter", "twin", "weekly"].map((k) => `${lasts[k].name.toLowerCase()} ${h(lasts[k].marks.spine[0])}`).join(", ")}`);
console.log("Pay by run length, same riding (tuned): " + [60, 120, 180, 300].map((sec) => `${sec / 60} min ${usd(RULES.tuned.run(10000 * sec / 60, sec / 60) / (sec / 60 + BETWEEN))}/min`).join(", "));

if (process.argv.includes("--why")) {
    const T = RULES.tuned;
    const row = (label, R) => {
        const o = report("", R, true), j = judge(o);
        return [label, j.map((x) => (x[1] ? "ok" : "NO")).join(" "), Math.round(Math.min(...["beginner", "steady", "hunter", "twin", "weekly"].map((k) => o[k].share)) * 100) + "%",
            usd(o.beginner.perHour), (Math.max(o.hunter.perHour, o.twin.perHour, o.weekly.perHour) / o.beginner.perHour).toFixed(1) + "x", (o.grinder.perHour / o.twin.perHour).toFixed(2) + "x", h(o.weekly.marks["First flight"][0]), h(o.beginner.marks.helicopter[0]), h(o.steady.marks.spine[0])];
    };
    const guess = (label, g) => { const was = { ...GUESS }; Object.assign(GUESS, g); const x = row(label, T); Object.assign(GUESS, was); return x; };
    console.log("\nEACH RULE CHANGED, AND EACH GUESS MADE WORSE (30 careers each)\n");
    table([["", "targets", "meaning, lowest", "beginner an hour", "best paid", "one spot", "weekly flies", "beginner's helicopter", "steady has it all"],
        row("tuned", T),
        row("pay straight by points", { ...T, run: (score) => score / 400 }),
        row("no goal of your own", { ...T, own: 0 }),
        row("license by score only", { ...T, guideJobs: Infinity }),
        row("no sponsors", { ...T, sponsors: [] }),
        row("add 10% for each other kind of run", { ...T, variety: (kinds) => 1 + 0.1 * Math.min(4, kinds - 1) }),
        row("add double pay after days away", { ...T, freshLegs: 3 }),
        guess("people score half as much", { score: 0.5 }),
        guess("people score three times as much", { score: 3 }),
        guess("people learn half as fast", { learn: 0.5 }),
        guess("goals, gaps and feats 40% rarer", { finds: 0.6 }),
        guess("twice the time between runs", { between: 2 })]);
}
console.log(`\n${((Date.now() - t0) / 1000).toFixed(1)} s for the careers`);
if (b.some((x) => !x[1])) process.exitCode = 1;
