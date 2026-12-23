// The brands' sheets, data and assignment, without a browser: npm test.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { AD_KINDS, BRANDS, HOUSE, KINDS, SPONSORS, SURFACES, adRect, brandAt, brandIndex, deckRect, markRect, pickBrand, piecePx, sponsorOf } from "./assign.js";
import { ADS, DECKS, MARKS } from "./layout.js";

const wgsl = readFileSync(new URL("./brandMark.wgsl", import.meta.url), "utf8");
const all = [...BRANDS.keys()], sold = all.slice(0, SPONSORS);

/** No two pieces, each with the gutter round it, share a texel or leave the sheet. */
function apart(list, sheet) {
    const g = sheet.gutter, r = list.map(([x, y, w, h]) => [x - g, y - g, x + w + g, y + h + g]);
    r.forEach((a, i) => {
        assert.ok(a[0] >= 0 && a[1] >= 0 && a[2] <= sheet.w && a[3] <= sheet.h, `piece ${i} leaves the sheet: ${a}`);
        for (let j = 0; j < i; j++) assert.ok(a[0] >= r[j][2] || r[j][0] >= a[2] || a[1] >= r[j][3] || r[j][1] >= a[3], `pieces ${j} and ${i} overlap`);
    });
}

test("pieces lie apart on their sheets", () => {
    apart(all.flatMap((b) => KINDS.map((k) => piecePx.mark(b, k))), MARKS);
    apart(sold.flatMap((b) => AD_KINDS.map((k) => piecePx.ad(b, k))), ADS);
    const decks = all.flatMap((b) => [0, 1, 2, "base"].map((n) => piecePx.deck(b, n)).filter(Boolean));
    assert.equal(decks.length, 21);
    apart(decks, DECKS);
    // The first smaller mips fall exactly on the marks' edges.
    for (const b of all) for (const k of KINDS) for (const v of piecePx.mark(b, k)) assert.equal(v % 4, 0);
});

test("rects are UVs with v up, and null where there is no art", () => {
    const [u0, v0, u1, v1] = markRect(0, "wordmark");
    assert.deepEqual([u0, v1, u1, v0], [40 / 2048, 1 - 12 / 2048, 928 / 2048, 1 - 160 / 2048]);
    for (const b of all) for (const r of [markRect(b, "badge"), adRect(b, "a"), adRect(b, "poster"), deckRect(b), deckRect(b, 1), deckRect(b, "base")]) {
        if (r) assert.ok(r[0] < r[2] && r[1] < r[3] && r.every((v) => v >= 0 && v <= 1));
    }
    assert.equal(adRect(HOUSE, "a"), null);
    assert.equal(deckRect(HOUSE), null);
    assert.equal(deckRect(brandIndex("murk"), 1), null);
    assert.ok(sold.every((b) => deckRect(b)));
    assert.ok(deckRect(brandIndex("obergrat"), 2) && deckRect(brandIndex("obergrat"), "base"));
});

test("the facts are whole", () => {
    assert.equal(BRANDS.length, 13);
    BRANDS.forEach((b, i) => {
        assert.equal(b.index, i);
        assert.equal(brandIndex(b.id), i);
        assert.ok(b.name && b.colors.cloth && b.linear.cloth.length === 3);
    });
    assert.deepEqual(BRANDS.slice(0, HOUSE).map(b => b.name), [
        "North Cut", "Bench Nine", "Headwall Press", "Late Glass", "Third Cable", "Tarn Works",
        "Selvedge Snow", "Palm Seam", "Storm Hem", "Rime Room", "Blue Hour Editions", "Heel House",
    ]);
    assert.equal(brandIndex("nobody"), -1);
    for (const i of sold) {
        const b = BRANDS[i];
        assert.deepEqual([...b.places].sort(), [...SURFACES].sort(), b.id);
        assert.ok(b.sponsor.contact.name && b.sponsor.contact.line, b.id);
        assert.ok(b.ads.length >= 8 && b.gear.length >= 6 && b.outfits.length >= 2, b.id);
        for (const o of b.outfits) for (const k of ["jacket", "panel", "pants", "trim", "hat"]) assert.equal(o[k].length, 3);
    }
    assert.equal(BRANDS[0].sponsor.contact.name, "Dot Amsel");
});

test("the shader has the same numbers", () => {
    assert.ok(!wgsl.includes("#include"), "Babylon reads an include in a comment too, and this one hangs the page");
    const cloth = [...wgsl.matchAll(/^ {4}vec3f\(([^)]*)\),/gm)].map((m) => m[1].split(",").map(Number));
    assert.equal(cloth.length, 13);
    cloth.forEach((c, i) => c.forEach((v, k) => assert.ok(Math.abs(v - BRANDS[i].linear.cloth[k]) < 1e-4)));
    const x = [...wgsl.match(/BRAND_MARK_X = (.*)/)[1].matchAll(/vec2f\(([\d.]+), ([\d.]+)\)/g)].map((m) => [+m[1], +m[2]]);
    assert.deepEqual(x, KINDS.map((k) => { const p = piecePx.mark(0, k); return [p[0], p[2]]; }));
    const y = wgsl.match(/BRAND_MARK_Y = vec3f\(([^)]*)\)/)[1].split(",").map(Number);
    for (const b of all) assert.deepEqual([y[0] + b * y[1], y[2]], [piecePx.mark(b, "badge")[1], piecePx.mark(b, "badge")[3]]);
    KINDS.forEach((k, i) => assert.match(wgsl, new RegExp(`BRAND_${k.toUpperCase()}: i32 = ${i};`)));
});

test("the same place has the same sponsor, for good", () => {
    // Written down on purpose: if these change, every mountain's signs do.
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((i) => sponsorOf("kicker", i, 0)), [7, 4, 2, 4, 1, 2, 4, 1]);
    assert.deepEqual([0, 1, 2, 3].map((i) => sponsorOf("lift", [i, -i], 0x9e82f3ff)), [5, 1, 0, 11]);
    assert.equal(sponsorOf("course", "r12,3", 5), sponsorOf("course", "r12,3", 5));
    assert.equal(sponsorOf("lift", 4, 1), sponsorOf("lift-pad", 4, 1));
    assert.throws(() => pickBrand(1, "moon"));
    const real = Math.random;
    Math.random = () => assert.fail("Math.random was called");
    try { for (let i = 0; i < 50; i++) { pickBrand(i, "fence"); sponsorOf("gondola", i, i); } } finally { Math.random = real; }
});

test("neighbors differ, in a row and in a grid, and below zero", () => {
    for (const s of SURFACES) for (let i = -30; i < 30; i++) for (let j = -4; j < 4; j++) {
        const b = brandAt(77, s, i, j);
        assert.ok(b >= 0 && b < SPONSORS);
        assert.notEqual(b, brandAt(77, s, i + 1, j));
        assert.notEqual(b, brandAt(77, s, i, j + 1));
    }
    for (let i = 0; i < 300; i++) assert.ok(![3, 7].includes(pickBrand(i, "billboard", [3, 7])));
});

test("everybody gets something, and most of what they asked for", () => {
    for (const s of SURFACES) {
        const n = new Array(SPONSORS).fill(0), row = [...n], N = 12000;
        for (let i = 0; i < N; i++) { n[pickBrand(i, s)]++; row[brandAt(3, s, i)]++; }
        const want = BRANDS.slice(0, SPONSORS).map((b) => 0.8 ** b.places.indexOf(s)), sum = want.reduce((a, b) => a + b);
        want.forEach((w, i) => {
            assert.ok(Math.abs(n[i] / N - w / sum) < 0.02, `${s}: ${BRANDS[i].id} got ${n[i]} of ${N}, wants ${(w / sum).toFixed(3)}`);
            assert.ok(row[i] > 0, `${s}: ${BRANDS[i].id} never in a row`);
        });
        // The two that want it most still lead when neighbors have to differ.
        const top = want.indexOf(Math.max(...want));
        assert.ok(row[top] >= Math.max(...row) * 0.85, `${s}: ${BRANDS[top].id} does not lead a row`);
    }
});
