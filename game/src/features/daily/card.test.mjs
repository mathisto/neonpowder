import test from "node:test";
import assert from "node:assert/strict";

import { Picture, cardText } from "./card.js";
import { dayOf, dateKey, dateName, dailySeed } from "./dates.js";

const ch = { rail: null };

test("the picture has a mark per slice ridden, worst news first", () => {
    const p = new Picture(120);
    p.add(0, [], ch);
    p.add(6, [{ kind: "land", points: 160 }], ch);
    p.add(11, [{ kind: "land", points: 90000 }], ch);
    p.add(16, [{ kind: "land", points: 90000 }, { kind: "bail" }], ch);
    p.add(21, [], { rail: {} });
    p.add(26, [{ kind: "gate" }, { kind: "gate" }], ch);
    assert.equal(String(p), "▁▂█×═¦");
    p.add(127, [{ kind: "land", points: 700 }], ch);
    assert.equal([...String(p)].length, 24);
});

test("the card is plain lines, with nothing where there is nothing to say", () => {
    assert.equal(cardText({ where: "daily mountain, December 21", score: 48250.4, picture: "▁▂", best: "BS 360", bestPts: 1200, link: "https://x/" }),
        "Neon Powder, daily mountain, December 21\n48,250 points\n▁▂\nBest trick: BS 360, 1,200\nhttps://x/");
    assert.equal(cardText({ where: "ghost race", score: 0, picture: "▁", note: "practice" }), "Neon Powder, ghost race\n0 points, practice\n▁");
});

test("a day is a UTC date with its own mountain", () => {
    const d = dayOf(Date.UTC(2026, 11, 21, 23, 59, 59));
    assert.equal(dateKey(d), "2026-12-21");
    assert.equal(dateName(d), "December 21");
    assert.equal(dayOf(Date.UTC(2026, 11, 22)), d + 1);
    assert.notEqual(dailySeed(d), dailySeed(d + 1));
    assert.equal(dailySeed(d), dailySeed(d));
    const seeds = new Set();
    for (let k = 0; k < 400; k++) seeds.add(dailySeed(d + k));
    assert.equal(seeds.size, 400);
    assert.ok(!seeds.has(0));
});
