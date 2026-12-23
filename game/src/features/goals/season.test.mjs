import test from "node:test";
import assert from "node:assert/strict";
import { Season, lessonMode, OFFERS, USED } from "./season.js";
import { GEAR_BY_ID } from "./gear.js";

function store() {
    const m = new Map();
    return { getItem: k => m.get(k), setItem: (k,v) => m.set(k,v) };
}
const own = () => new Set(["magenta", "chevron", "glow-magenta"]);

test("rental, lesson, clip, purchase and signed work survive a reload", () => {
    const db = store(), s = new Season(db), owned = own();
    assert.equal(s.settle({ at: 1, bestPts: 8000 }, { owned }), null);
    assert.equal(s.settle({ at: 2, mode: "lesson" }, { owned }), null);
    assert.equal(new Season(db, true).passed, false);
    assert.equal(s.settle({ at: 3, mode: "lesson" }, { passed: true, owned }).cash, 35);
    assert.equal(s.settle({ at: 4, mode: "lesson" }, { passed: true, owned }), null);
    assert.equal(s.buy("contour", owned), false);
    assert.equal(s.settle({ at: 5, mode: "score" }, { owned }), null);
    assert.equal(s.settle({ at: 6, mode: "score" }, { goal: "Land grabs", owned }).cash, 67);
    assert.equal(s.buy("contour", owned), true);
    assert.equal(s.buy("contour", owned), false);
    assert.equal(s.buy("unknown", owned), false);
    const t = new Season(db);
    assert.equal(t.cash, 22);
    assert.ok(t.items.has("contour"));
    owned.add("contour");
    assert.equal(t.sign("wrongfoot", owned), false);
    const run = { at: 7, mode: "mill", bestPts: 9000, best: "Method", longestChain: 7 };
    t.settle(run, { owned });
    assert.equal(t.sign("wrongfoot", owned), true);
    assert.equal(t.settle(run, { owned }), null);
    const u = new Season(db);
    assert.equal(u.signed.id, "wrongfoot");
    assert.equal(u.settle({ ...run, at: 8 }, { owned }).item.id, "wrongfoot-board");
    assert.equal(u.sign("wrongfoot", owned), false);
    assert.ok(new Season(db).teams.has("wrongfoot"));
    assert.ok(new Season(db).items.has("wrongfoot-board"));
    assert.equal(u.clips[0].title, "Method");
});

test("each team is reachable, stock exists and the clip feed stays bounded", () => {
    const s = new Season(store(), true), owned = own();
    owned.add("grid");
    assert.equal(OFFERS.length, 12);
    for (const q of USED) assert.ok(GEAR_BY_ID.has(q.id));
    s.fans = 3000;
    for (const [i,b] of OFFERS.entries()) {
        assert.ok(s.sign(b.id, owned));
        const c = s.settle({ at: i+1, mode: "score", tricks: 40, longestChain: 20, gates: 18, perfects: 10,
            score: 100000, bestChain: 50000, distance: 3000, bails: 0, topSpeed: 42, bestPts: 5000, best: "Indy" }, { owned });
        assert.ok(c.item.id.startsWith(b.id + "-"));
        owned.add(c.item.id);
    }
    assert.equal(s.teams.size, 12);
    assert.equal(s.clips.length, 6);
});

test("rider must turn in both directions and stay up through the lesson", () => {
    for (const fps of [30,60,144]) for (const path of ["straight","single","bail","turns"]) {
        const mode = lessonMode(), ch = { grounded: true, position: {} };
        const r = { game: { character: ch, placeRider() {} }, stats: {}, finish(cause) { this.result = cause; } };
        mode.start(r);
        for (let i=0; i<=10*fps && !r.result; i++) {
            const t = i / fps;
            ch.position.z = t * 11;
            ch.position.x = path === "straight" ? 0 : path === "single" ? t : 4 * Math.sin(t);
            if (path === "bail" && t > 7) ch.bail = 1;
            mode.update(1/fps, r);
        }
        assert.equal(r.stats.lesson.passed, path === "turns");
    }
});

test("community reel trades base pay for followers without changing objective bonuses", () => {
    const shop = new Season(store(), true), db = store(), first = new Season(db, true);
    first.community = true;
    first.save();
    const reel = new Season(db);
    const run = { at: 22, mode: "score", bestPts: 1600, best: "Mute" };
    const attempt = { owned: own(), goal: "Land grabs" };
    const a = shop.settle(run, attempt), b = reel.settle(run, attempt);
    assert.equal(b.cash - 55, (a.cash - 55) / 2);
    assert.equal(b.fans - 55, (a.fans - 55) * 2);
    assert.equal(b.community, true);
});
