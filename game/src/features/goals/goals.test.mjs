// The goal and gap tables and their counting, without a browser: npm test.
import test from "node:test";
import assert from "node:assert/strict";

import { GOALS, TIERS, BY_ID, amount, drawable } from "./goalData.js";
import { GAPS, GapBook, gapsIn, paidGaps } from "./gaps.js";
import { GoalBoard } from "./goals.js";
import { describe, crossesPipe } from "./air.js";
import { GEAR, earned } from "./gear.js";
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
    assert.ok(seen.size > 40, `${seen.size} different goals in 60 sets`);
});
const stub = () => ({
    n: {}, report: {}, grabIds: [], kind: "", style: "", run: {}, mode: {}, time: 0, distance: 0, height: 0, spin: 0, airTime: 0,
    total: 0, grabs: 0, longGrab: 0, tweak: 0, name: "",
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
    assert.equal(GEAR.filter((g) => earned(g, 0, 0)).length, 3);
    assert.ok(GEAR.every((g) => earned(g, 99, GAPS.length)));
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
