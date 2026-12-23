// The goal and gap tables and their counting, without a browser: npm test.
import test from "node:test";
import assert from "node:assert/strict";

import { GOALS, TIERS, BY_ID, amount, drawable } from "./goalData.js";
import { GAPS, GapBook, gapsIn, paidGaps } from "./gaps.js";
import { GoalBoard } from "./goals.js";
import { describe, crossesPipe } from "./air.js";
import { GEAR, HOUSE_GEAR, Wardrobe, called, earned, howTo } from "./gear.js";
import { MEASURES, SAYS, SPONSOR_GEAR, soFar } from "./sponsorGear.js";
import { startGear, runReward, sponsorLine } from "./sponsorLine.js";
import { BRANDS, HOUSE, piecePx } from "../../brands/assign.js";
import { CELL_X, CELL_Z, pipeCell } from "../../terrain/park.js";
import { MODES, registerMode } from "../../game/runs.js";
import { outfitRgb } from "../../net/protocol.js";

const store = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};
const game = {
    features: { by: {} }, combat: { mode: "rowdy" }, hound: { enabled: true }, night: { amount: 0 },
};
const overs = (...w) => w.map((what) => ({ what, points: 1 }));
const air = (r = {}, at = {}) => describe({
    kind: "air", grade: "clean", launch: "jump", airTime: 1.5, distance: 30, height: 5, spin: 0, flips: 0, parts: [], ...r,
}, at);

test("tables are sound", () => {
    assert.ok(GOALS.length >= 45, `${GOALS.length} goals`);
    assert.ok(GAPS.length >= 30, `${GAPS.length} gaps`);
    for (const list of [GOALS, GAPS, GEAR]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
    for (const [t] of TIERS) assert.ok(new Set(GOALS.filter((g) => g.tier === t).map((g) => g.fam)).size >= 8);
    assert.equal(new Set(GAPS.map((g) => g.name)).size, GAPS.length);
    for (const g of GOALS) {
        let last = 0;
        for (let set = 0; set < 60; set++) {
            const n = amount(g, set);
            assert.ok(n >= last && n > 0, `${g.id} set ${set}: ${n}`);
            if (g.n) assert.ok(n <= g.n[2]);
            const text = g.text(n, "score");
            assert.ok(!/undefined|NaN|—/.test(text) && text.length < 62, text);
            last = n;
        }
    }
});

test("every gap can be landed, and only for its own reason", () => {
    const cases = {
        "toll-free": air({ overs: overs("lift tower") }),
        "wrong-way-toll": air({ overs: overs("lift tower"), switch0: true }),
        "tower-twister": air({ overs: overs("lift tower"), parts: [{ spin: -720, flips: 0 }] }),
        "double-toll": air({ overs: overs("lift tower", "lift tower") }),
        "last-stop": air({ overs: overs("lift terminal") }),
        "roof-rack": air({ overs: overs("lift hut") }),
        "station-break": air({ overs: overs("lift hut", "lift terminal") }),
        "cut-the-line": air({ overs: overs("chairlift") }),
        "laundry-day": air({ overs: overs("chairlift"), parts: [{ spin: 0, flips: 2 }] }),
        "lamplighter": air({ overs: overs("light tower") }),
        "long-exposure": air({ overs: overs("light tower"), parts: [{ spin: 0, flips: 0, grabs: [{ id: 1, t: 1.1 }] }] }),
        "two-bulbs": air({ overs: overs("light tower", "light tower") }),
        "power-line": air({ overs: overs("light tower", "chairlift") }),
        "timber": air({ overs: overs("tree", "tree", "tree") }),
        "canopy-flip": air({ overs: overs("tree", "tree", "tree"), parts: [{ spin: 0, flips: -1 }] }),
        "evergreen-express": air({ overs: overs("tree", "tree", "tree", "tree", "tree", "tree") }),
        "fan-mail": air({ overs: overs("snow gun") }),
        "blowhole": air({ overs: overs("snow gun") }, { toWhale: {} }),
        "breach": air({ distance: 41 }, { fromWhale: {} }),
        "heads-up": air({ overs: overs("rider") }),
        "photo-bomb": air({ overs: overs("rider"), parts: [{ spin: 0, flips: 1 }] }),
        "crowd-surf": air({ overs: overs("rider", "rider") }),
        "leash-law": air({}, { hound: true }),
        "loading-dock": air({ launch: "kicker" }, { toRail: { cable: false, x: 1, z: 1 } }),
        "track-change": air({ launch: "rail" }, { fromRail: { x: 0, z: 0 }, toRail: { x: 1, z: 1 } }),
        "high-wire": air({ launch: "kicker" }, { toRail: { cable: true, lift: "1,0", side: 1, span: 1, x: 1, z: 1 } }),
        "rope-swap": air({ launch: "rail" }, {
            fromRail: { cable: true, lift: "1,0", side: 1, span: 1, x: 0, z: 1 }, toRail: { cable: true, lift: "1,0", side: -1, span: 1, x: 5, z: 1 } }),
        "next-stop": air({ launch: "rail" }, {
            fromRail: { cable: true, lift: "1,0", side: 1, span: 1, x: 0, z: 1 }, toRail: { cable: true, lift: "1,0", side: 1, span: 2, x: 0, z: 60 } }),
        "wire-transfer": air({ launch: "rail" }, {
            fromRail: { cable: true, lift: "1,0", side: 1, span: 1, x: 0, z: 1 }, toRail: { cable: false, x: 5, z: 1 } }),
        "off-the-hook": air({ launch: "rail", overs: overs("tree") }, { fromRail: { x: 0, z: 0 } }),
        "storm-drain": air({}, { pipe: true }),
        "off-the-map": air({ overs: overs("tree") }, { midGates: true }),
        "grand-tour": air({ overs: overs("tree", "rider", "snow gun") }),
        "everything-must-go": air({ overs: overs("tree", "rider", "snow gun", "chairlift") }),
        "long-shot": air({ distance: 76 }), "nosebleed": air({ height: 21 }),
        "century": air({ distance: 101 }), "long-haul": air({ distance: 151 }),
    };
    assert.deepEqual(gapsIn(air()), [], "a plain jump is no gap");
    for (const g of GAPS) {
        assert.ok(cases[g.id], "no case for " + g.id);
        assert.ok(gapsIn(cases[g.id]).includes(g), g.id);
        assert.ok(paidGaps(gapsIn(cases[g.id])).includes(g), g.id + " is paid");
    }
});

test("one air pays two gaps at most, the best of each group", () => {
    const c = air({ overs: overs("lift tower", "lift tower", "tree", "tree", "tree", "light tower"), distance: 120, switch0: true });
    const paid = paidGaps(gapsIn(c));
    assert.equal(paid.length, 2);
    assert.equal(new Set(paid.map((g) => g.group)).size, 2);
    assert.equal(paid[0].id, "double-toll");
});

test("the book keeps the count and the best, and survives a reload", () => {
    const s = store();
    const b = new GapBook(s);
    assert.equal(b.land("timber", 500), true);
    assert.equal(b.land("timber", 300), false);
    b.setPin("century");
    const again = new GapBook(s);
    assert.deepEqual([again.found.timber.n, again.found.timber.best, again.count, again.pin], [2, 500, 1, "century"]);
});

test("a finished set starts a harder one, and three goals never share a family", () => {
    const s = store();
    const b = new GoalBoard(game, s);
    b.settle();
    const seen = new Set();
    for (let set = 0; set < 60; set++) {
        assert.equal(b.open.length, 3);
        assert.deepEqual(b.open.map((o) => BY_ID.get(o.id).tier), ["easy", "hard", "odd"]);
        assert.equal(new Set(b.open.map((o) => BY_ID.get(o.id).fam)).size, 3);
        for (const o of b.open) {
            seen.add(o.id);
            const g = BY_ID.get(o.id);
            o.v = o.n;
            // Any handler call sees it is done.
            b.feed(["tick", "air", "rail", "press", "event", "gap", "run"].find((k) => g[k] && k !== "tick") || "tick",
                stub(g), { tricks: { score: 9e9, rank: 5, gateStreak: 99, chain: null }, ch: {}, speed: 0, game, runs: {} }, true);
            if (!o.done) o.done = true;
        }
        if (b.sets !== set + 1) b.sets = set + 1;
        b.next();
    }
    assert.ok(seen.size > 22, `${seen.size} different goals in 60 sets`);
});
const stub = () => ({
    n: {}, report: {}, grabIds: [], kind: "", style: "", run: {}, mode: {}, time: 0, distance: 0, height: 0, spin: 0, airTime: 0,
    total: 0, grabs: 0, longGrab: 0, tweak: 0, name: "",
});

test("a chosen goal counts only this run and only a finish commits it", () => {
    const db = store(), b = new GoalBoard(game, db);
    b.startAttempt();
    assert.equal(b.attempt, null);
    assert.equal(b.choose("not-an-option"), false);
    assert.ok(b.choose("grabs"));
    b.startAttempt();
    b.feed("air", { grabs: 9 }, null, true);
    assert.ok(b.attempt.done);
    assert.ok(!b.open.some(o => o.done));
    const again = new GoalBoard(game, db);
    again.startAttempt();
    assert.equal(again.attempt.v, 0);
    again.feed("air", { grabs: 2 }, null, true);
    assert.equal(again.finishAttempt().done, false);
    again.startAttempt();
    again.feed("air", { grabs: 9 }, null, true);
    assert.equal(again.finishAttempt().done, true);
    assert.equal(again.finishAttempt(), null);
    assert.equal(again.selected, "");
    assert.equal(again.open.filter(o => o.done).length, 1);
    assert.equal(again.choose("grabs"), false);
});

test("the award ledger supersedes lifetime thresholds after migration", () => {
    const g = GEAR.find(item => item.sets === 2);
    const have = { sets: 20, awards: new Set() };
    assert.equal(earned(g, have), false);
    have.awards.add(g.id);
    assert.equal(earned(g, have), true);
});

test("goals count what they say", () => {
    const b = new GoalBoard(game, store());
    const open = (id, n) => { b.open = [{ id, n, v: 0, m: {}, done: false }]; return b.open[0]; };
    let o = open("trees", 3);
    b.feed("air", air({ overs: overs("tree", "tree") }));
    assert.equal(b.progress(o), "2 of 3");
    b.feed("air", air({ overs: overs("tree") }));
    assert.ok(o.done);
    assert.equal(b.take()[0], o);

    o = open("tower-flip", 1);
    b.feed("air", air({ overs: overs("lift tower"), parts: [{ spin: 0, flips: -1 }] }));
    assert.ok(!o.done, "a frontflip is no backflip");
    b.feed("air", air({ overs: overs("lift tower"), parts: [{ spin: 0, flips: 1 }] }));
    assert.ok(o.done);

    o = open("cables", 2);
    b.feed("rail", { style: "Cable 50-50", distance: 20 });
    b.reset("chain");
    b.feed("rail", { style: "Cable 50-50", distance: 20 });
    assert.ok(!o.done, "the chain broke in between");
    b.feed("rail", { style: "Cable Boardslide", distance: 20 });
    assert.ok(o.done);

    o = open("no-bail", 3);
    const land = (name) => ({ kind: "land", name });
    b.feed("event", land("BS 180 Indy + Over a tree"));
    b.feed("event", land("Straight Air"));
    assert.equal(o.v, 1);
    b.feed("event", { kind: "bail" });
    assert.equal(o.v, 0);

    o = open("knock-run", 1);
    b.feed("event", { kind: "knockdown" }, null, false);
    assert.ok(!o.done, "only in a run");
    b.feed("event", { kind: "knockdown" }, null, true);
    assert.ok(o.done);
});

test("goals that need something missing are not drawn", () => {
    const quiet = { ...game, combat: { mode: "off" }, hound: { enabled: false } };
    const b = new GoalBoard(quiet, store());
    for (let i = 0; i < 80; i++) {
        b.next();
        for (const o of b.open) assert.ok(!["fight", "hound", "arms", "boost", "avalanche", "mode", "chair"].includes(BY_ID.get(o.id).fam), o.id);
    }
});

test("progress carries over a reload", () => {
    const s = store();
    const b = new GoalBoard(game, s);
    b.settle();
    b.open[0].v = 0.5;
    b.save();
    const c = new GoalBoard(game, s);
    c.settle();
    assert.deepEqual(c.open.map((o) => o.id), b.open.map((o) => o.id));
    assert.equal(c.open[0].v, 0.5);
});

test("gear is earned, never handed out, and every step gives something", () => {
    assert.ok(GEAR.filter((g) => g.slot === "jacket").length >= 9);
    assert.ok(GEAR.filter((g) => g.slot === "board").length >= 9);
    assert.ok(GEAR.filter((g) => g.slot === "glow").length >= 4);
    assert.equal(HOUSE_GEAR.filter((g) => earned(g, have())).length, 3);
    assert.ok(GEAR.every((g) => earned(g, have(99, GAPS.length, ALL_FOUND, 1e9))));
});

const ALL_FOUND = GAPS.map((g) => g.id);
/** What a rider has done: sets, gaps found, which, and every total and best at `v`. */
const have = (sets = 0, gaps = 0, found = [], v = undefined) => ({
    sets, gaps, found: Object.fromEntries(found.map((id) => [id, { n: 1 }])),
    records: v === undefined ? {} : { gateStreak: v, topSpeed: v / 3.6, distance: v, height: v, hangTime: v, chain: v },
    lifetime: { runs: v || 0, tricks: 0, bails: v || 0, gates: v || 0, distance: v || 0, bestRun: 0 },
});

test("our own gear asks for what it always asked for", () => {
    // Every piece from before the sponsors, with its price. A saved rider owns exactly what they owned.
    const was = { magenta: 0, cathode: "1s", lime: "6g", taillight: "3s", ultraviolet: "5s", sodium: "7s", aurora: "14g", blackout: "10s", "first-tracks": "26g",
        chevron: 0, equalizer: "2s", contour: "3g", grid: "4s", "last-light": "10g", bolt: "6s", checkpoint: "9s", constellation: "22g", teeth: "12s",
        "glow-magenta": 0, "glow-ice": "8s", "glow-acid": "18g", "glow-ember": "14s" };
    assert.deepEqual(Object.fromEntries(HOUSE_GEAR.map((g) => [g.id, g.sets ? g.sets + "s" : g.gaps ? g.gaps + "g" : 0])), was);
    assert.ok(HOUSE_GEAR.every((g) => g.brand === undefined && !g.need));
});

test("an old save loads as it was, and is not written to until something is put on", () => {
    const s = store(), saved = '{"jacket":"taillight","board":"contour","glow":"glow-magenta"}';
    s.setItem("neonpowder.gear.v1", saved);
    const w = new Wardrobe(s);
    w.check(have(3, 3));
    assert.deepEqual(w.worn, JSON.parse(saved));
    assert.equal(s.getItem("neonpowder.gear.v1"), saved);
    // A sponsor's board survives a reload, and comes off if it was never earned.
    w.wear("yowl-board");
    assert.equal(new Wardrobe(s).worn.board, "yowl-board");
    const again = new Wardrobe(s);
    again.check(have(3, 3));
    assert.deepEqual([again.worn.board, again.worn.jacket], ["chevron", "taillight"]);
});

test("each sponsor's piece opens at its own number and not before", () => {
    for (const g of SPONSOR_GEAR) {
        if (!g.need) { assert.ok(earned(g, have()), g.id); continue; }
        const [what, n] = g.need;
        assert.ok(!earned(g, have(99, GAPS.length)), `${g.id} asks for something of its own`);
        if (what === "gap") {
            assert.ok(GAPS.some((x) => x.id === n), `${g.id}: no gap ${n}`);
            assert.ok(!earned(g, have(0, 37, ALL_FOUND.filter((id) => id !== n), 1e9)), g.id);
            assert.ok(earned(g, have(0, 1, [n])), g.id);
            continue;
        }
        assert.ok(!earned(g, have(0, 0, [], n * 0.99)), `${g.id} below ${n}`);
        assert.ok(earned(g, have(0, 0, [], n * 1.0001)), `${g.id} at ${n}`);
        // No other number opens it: everything else as high as can be, and this one just short.
        const h = have(0, 0, [], 1e9), short = have(0, 0, [], n * 0.99);
        const [kind, key] = Object.entries({ records: h.records, lifetime: h.lifetime }).flatMap(([k, o]) => Object.keys(o).map((x) => [k, x]))
            .find(([k, x]) => { const t = have(0, 0, [], 1e9); t[k][x] = 0; return !(MEASURES[what].of(t) > 0); });
        h[kind][key] = short[kind][key];
        assert.ok(!earned(g, h), `${g.id} looks at ${key} only`);
    }
    const early = SPONSOR_GEAR.filter((g) => !g.need || ["halflight-board3", "halflight-board2", "obergrat-board", "yowl-board", "thirdthermos-jacket", "slicks-board", "lastrun-board"].includes(g.id));
    assert.ok(early.length / SPONSOR_GEAR.length > 0.3, `${early.length} of ${SPONSOR_GEAR.length} in the first session`);
});

test("sponsors' gear has art, words and a brand that says something real", () => {
    for (const b of BRANDS) if (b.index !== HOUSE) assert.ok(SPONSOR_GEAR.some((g) => g.brand === b.index && g.slot === "board"), b.name + " has a board");
    // Every top sheet on the sheet can be ridden, once.
    const decks = SPONSOR_GEAR.filter((g) => g.slot === "board").map((g) => BRANDS[g.brand].decks[g.deck]);
    assert.deepEqual([...decks].sort((a, b) => a - b), BRANDS.flatMap((b) => b.decks).sort((a, b) => a - b));
    for (const g of SPONSOR_GEAR) {
        assert.ok(g.brand >= 0 && g.brand < HOUSE, g.id);
        const b = BRANDS[g.brand];
        assert.ok(b.tagline === SAYS[b.id] || b.ads.includes(SAYS[b.id]), `${b.name} never said: ${SAYS[b.id]}`);
        if (g.slot === "board") {
            assert.ok(piecePx.deck(g.brand, g.deck));
            assert.equal(b.gear.filter(x => x.kind === "board")[g.deck].name, g.name);
        }
        else {
            assert.ok(b.gear.some((x) => x.kind === "jacket" && x.name === g.name), `${b.name} makes no ${g.name}`);
            for (const c of [g.shell, g.yoke, g.trim, g.pants]) assert.ok(c.length === 3 && c.every((v) => v >= 0 && v <= 0.561), g.id);
            assert.match(g.net, /^#[0-9a-f]{6}$/);
        }
        const text = howTo(g) + (g.need ? soFar(g.need, have(0, 0, [], 3)) : "");
        assert.ok(!/undefined|NaN|—/.test(text) && text.length < 100 && (!g.need || howTo(g)), `${g.id}: ${text}`);
    }
    assert.equal(called(GEAR.find((g) => g.id === "longway-jacket")), "the Silver Print Shell jacket");
    assert.equal(called(GEAR.find((g) => g.id === "yowl-board")), "the Rope Tow 151 board");
    assert.equal(called(GEAR.find((g) => g.id === "taillight")), "the Taillight jacket");
});

test("the results thank the sponsor the run was made for, and nobody twice running", () => {
    const run = { cause: "", bails: 0, topSpeed: 20, gates: 0, bestPts: 300, longestChain: 2, tricks: 4, distance: 900, elapsed: 60 };
    const by = (r, at) => sponsorLine({ ...run, ...r }, at).name;
    assert.equal(by({ bails: 5 }), "Heel House");
    assert.equal(by({ cause: "Caught by the Drifthound", topSpeed: 40 }), "Heel House");
    assert.equal(by({ topSpeed: 36 }), "Rime Room");
    assert.equal(by({ gates: 20 }), "Headwall Press");
    assert.equal(by({ bestPts: 4000 }), "Palm Seam");
    assert.equal(by({ longestChain: 9 }), "Selvedge Snow");
    assert.equal(by({ tricks: 0 }), "Tarn Works");
    assert.equal(by({}, { night: true }), "Late Glass");
    let last = -1;
    const seen = new Set();
    for (let nth = 1; nth < 80; nth++) {
        const s = sponsorLine(nth % 3 ? run : { ...run, gates: 20 }, { nth, last });
        assert.notEqual(s.brand, last);
        assert.ok(s.says && !/undefined|NaN/.test(s.says));
        seen.add((last = s.brand));
    }
    assert.ok(seen.size >= 9, `${seen.size} sponsors in 80 runs`);
});

test("a halfpipe is crossed from deck to deck only", () => {
    let ci = 1, cj = 2;
    while (!pipeCell(ci, cj) || !pipeCell(ci, cj + 1)) { cj++; if (cj > 60) { cj = 2; ci++; } }
    const cx = (ci + 0.5) * CELL_X, z = (cj + 0.9) * CELL_Z;
    assert.ok(crossesPipe(cx - 11, z - 5, cx + 11, z + 5));
    assert.ok(!crossesPipe(cx - 11, z - 5, cx + 2, z + 5), "into the pipe");
    assert.ok(!crossesPipe(cx + 11, z - 5, cx + 14, z + 5), "along the deck");
});

test("a jacket's color travels as text, and anything odd falls back", () => {
    for (const g of GEAR) if (g.net) assert.ok(outfitRgb(g.net).every((v) => v >= 0 && v <= 1), g.id);
    assert.deepEqual(outfitRgb("#ff0000"), [1, 0, 0]);
    for (const bad of [undefined, null, 7, {}, "#ff00", "#ff0000;", "nope"]) assert.deepEqual(outfitRgb(bad), outfitRgb("neon"));
});

test("goals about other features count with stand-ins for them", () => {
    const boost = { active: true, burning: false };
    const g = { ...game, features: { by: { boost, machines: { hang: {} } } } };
    registerMode({ id: "avalanche", name: "Avalanche run", order: 30 });
    try {
        for (const id of ["boost", "avalanche", "chair", "try-mode"]) assert.ok(drawable(BY_ID.get(id), 9, g), id);
        const b = new GoalBoard(g, store());
        const open = (id, n, p) => { b.open = [{ id, n, p, v: 0, m: {}, done: false }]; return b.open[0]; };
        const runs = { state: "running", mode: MODES.get("avalanche"), elapsed: 31 };

        let o = open("boost", 3);
        b.feed("tick", 2, { game: g, runs });
        assert.equal(o.v, 0, "lit but not burning");
        boost.burning = true;
        b.feed("tick", 2, { game: g, runs });
        assert.equal(o.v, 2);

        o = open("avalanche", 30);
        b.feed("tick", 0.1, { game: g, runs: { ...runs, mode: MODES.get("score") } }, true);
        assert.ok(!o.done, "another mode");
        b.feed("tick", 0.1, { game: g, runs }, true);
        assert.ok(o.done);

        o = open("chair", 1);
        b.feed("air", air({ launch: "jump", parts: [{ spin: 360, flips: 0 }] }));
        assert.ok(!o.done, "an ordinary jump");
        b.feed("air", air({ launch: "lift", parts: [{ spin: 360, flips: 0 }] }));
        assert.ok(o.done);

        o = open("try-mode", 1, "avalanche");
        b.feed("run", { mode: MODES.get("avalanche") }, null, true);
        assert.ok(o.done);
    } finally {
        MODES.delete("avalanche");
    }
});

test("first finish owns the receipt, free ride discoveries stay out", () => {
    const h = have();
    h.lifetime.distance = 1200;
    const before = startGear(h, "heads-up");
    assert.equal(runReward(before, h), null);
    h.lifetime.runs++;
    h.records.height = 17;
    h.found["heads-up"] = { n: 1 };
    const result = runReward(before, h);
    assert.equal(result.item.id, "thirdthermos-jacket");
    assert.equal(result.more, 2);
    assert.equal(result.says, "A long back panel keeps snow out on wet chairs.");
    assert.equal(runReward(startGear(h, ""), h), null);
});

test("a tracked gap beats another new gap and a banked chain, records report actuals", () => {
    const h = have();
    const before = startGear(h, "heads-up");
    h.records.height = 17;
    assert.equal(runReward(before, h).feat, "17 m above the snow");
    h.records.chain = 6500;
    h.found["track-change"] = { n: 1 };
    assert.equal(runReward(before, h).item.name, "Shop Twin 149");
    h.found["heads-up"] = { n: 1 };
    assert.equal(runReward(before, h).item.name, "Dusk 155");
});

test("the twelve sponsor notes each belong to a real unlock", () => {
    for (const b of BRANDS.filter(b => b.index !== HOUSE)) {
        const item = SPONSOR_GEAR.find(g => g.id === b.reward.item);
        assert.equal(item.brand, b.index);
        assert.ok(item.need && b.reward.note && SAYS[b.id] === b.tagline);
    }
});

test("blocked storage leaves gear and tracking functional for the session", () => {
    const blocked = {
        getItem() { throw Error("private"); },
        setItem() { throw Error("private"); },
    };
    const wardrobe = new Wardrobe(blocked);
    wardrobe.wear("wrongfoot-board");
    assert.equal(wardrobe.get("board").name, "Shop Twin 152");
    const book = new GapBook(blocked);
    book.setPin("heads-up");
    assert.equal(book.pinned.id, "heads-up");
});
