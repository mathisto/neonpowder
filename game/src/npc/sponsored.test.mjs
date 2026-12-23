import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { BRANDS, SPONSORS } from "../brands/assign.js";
import { DECKS as SHEET, deckPx } from "../brands/layout.js";

// The wardrobe imports Babylon without file endings, as Vite likes it and Node does not.
registerHooks({ resolve: (name, at, next) => next(/^@babylonjs.*\/\w+$/.test(name) ? name + ".js" : name, at) });
const { randomOutfit } = await import("./outfits.js");
const { DECKS, brandOf, deckOf, dye, hillOutfit, markCode, wear } = await import("./sponsored.js");

const HILL = Array.from({ length: 4000 }, (_, i) => (i * 2654435761) >>> 0);

test("about half the hill is nobody's, and dresses as it always has", () => {
    const bare = HILL.filter((s) => hillOutfit(s).brand === undefined);
    assert.ok(bare.length > 1800 && bare.length < 2200, String(bare.length));
    for (const s of bare.slice(0, 200)) {
        const { deck, ...rest } = hillOutfit(s);
        assert.deepEqual(rest, { ...randomOutfit(s) });
        assert.ok(deck === undefined || deck >= 0);
    }
});

test("the same rider is always in the same clothes, all from one brand", () => {
    const seen = new Set();
    for (const s of HILL) {
        const o = hillOutfit(s);
        if (o.brand === undefined) continue;
        assert.deepEqual(hillOutfit(s), o);
        seen.add(o.brand);
        const same = (c, row) => dye(c).every((v, i) => v === o[row][i]);
        assert.ok(BRANDS[o.brand].outfits.some((w) => same(w.jacket, 0) && same(w.panel, 1) && same(w.pants, 7)), `${BRANDS[o.brand].name} has no such outfit`);
        assert.ok(o.slice(0, 8).every((r) => r.length === 4 && r.every((v) => v >= 0 && v < 0.9)));
    }
    assert.equal(seen.size, SPONSORS);
});

test("skis are Headwall Press's, and the code gives back brand and board", () => {
    for (const s of HILL.slice(0, 500)) {
        const ski = hillOutfit(s, "ski").deck, o = hillOutfit(s), c = markCode(o);
        assert.ok(ski === undefined || BRANDS[brandOf(ski)].id === "obergrat");
        assert.equal((c & 15) - 1, o.brand ?? -1);
        assert.equal((c >> 4) - 1, o.deck ?? -1);
    }
    assert.equal(markCode(randomOutfit(1)), 0);
    assert.ok(DECKS[deckOf(11)].code > 7 && brandOf(deckOf(11)) === 11);
    assert.equal(wear(randomOutfit(3), 11).brand, 11);
});

test("the gear shader knows where the decks are", () => {
    const src = readFileSync(new URL("../shaders/gear.fragment.wgsl", import.meta.url), "utf8");
    const pair = (name) => src.match(new RegExp(`const ${name} = vec2f\\(([\\d.]+), ([\\d.]+)\\)`)).slice(1).map(Number);
    const [, , w, h] = deckPx(0);
    assert.deepEqual(pair("DECKS_SIZE"), [SHEET.w, SHEET.h]);
    assert.deepEqual(pair("DECKS_CELL"), SHEET.cell);
    assert.deepEqual(pair("DECKS_ART"), [w, h]);
    assert.equal(Number(src.match(/const DECKS_ACROSS: i32 = (\d+)/)[1]), SHEET.across);
    DECKS.forEach(({ code }, i) => {
        assert.equal((code - 8) % 64, i);
        assert.equal(brandOf(Math.floor((code - 8) / 64)), brandOf(i));
    });
});
