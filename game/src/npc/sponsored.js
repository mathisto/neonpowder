/**
 * Sponsored riders: a brand's own clothes on somebody of the hill, and its art
 * under their feet.
 *
 * About half the hill wears nobody's name. The other half wears one brand from
 * head to foot, in one of that brand's outfits (brands/data.js). A board is
 * bought apart from the jacket, so the two need not match; skis are Obergrat's.
 *
 * It all comes from a hash of the seed. `randomOutfit` is asked first and what
 * it draws is kept, so everyone without a sponsor looks as they always have.
 */

// assign.js and not brands.js, which needs a browser: the tests run in Node.
import { BRANDS, SPONSORS, brandIndex, pickBrand } from "../brands/assign.js";
import { seededHash } from "../core/worldSeed.js";
import { SLOT } from "../character/palette.js";
import { randomOutfit } from "./outfits.js";

/** Shares of the hill in a sponsor's clothes, and on a sponsor's board or skis. */
const WEARING = 0.5, RIDING = 0.55, SKIING = 0.5;
const SKIS = brandIndex("obergrat");

/**
 * How each brand cuts its clothes: patterns and tops it is picked from
 * (npc/wardrobe.js), and which of its outfits, where not all of them suit.
 * @type {Record<string, { pattern: string[], top?: string[], outfits?: number[] }>}
 */
const CUT = {
    halflight: { pattern: ["plain", "yoke"] },
    wrongfoot: { pattern: ["plain", "yoke", "sleeves"], top: ["shell"] },
    obergrat: { pattern: ["yoke", "diagonal", "sleeves"], top: ["shell"] },
    // Black, and black again. The silver coat would be seen.
    murk: { pattern: ["plain"], top: ["shell", "puffer"], outfits: [0, 2] },
    clacker: { pattern: ["yoke", "plain"] },
    bigduvet: { pattern: ["plain", "yoke"], top: ["puffer"] },
    // The second cloth is the print, so there has to be some.
    sundayriot: { pattern: ["sleeves", "yoke", "sleeves"], top: ["shell", "puffer"] },
    yowl: { pattern: ["plain", "yoke", "sleeves"] },
    thirdthermos: { pattern: ["yoke", "plain"] },
    slicks: { pattern: ["yoke", "plain", "sleeves"] },
    longway: { pattern: ["yoke", "sleeves"] },
    lastrun: { pattern: ["yoke", "plain"], top: ["shell"] },
};

/**
 * A printer's color as cloth: hue kept, white brought down to a pale gray and
 * black up to charcoal. The snow is 0.8, and AgX eats anything near it (npc/outfits.js).
 */
export function dye(c) {
    const k = 1 / (1 + 0.85 * Math.max(...c));
    return c.map((v) => v * k + 0.008);
}

/**
 * Dress an outfit in a brand's colors. Skin, build and height stay the person's own.
 * @param {any} o rows and a look (npc/outfits.js); changed in place
 * @param {number} brand @param {number} n which of its outfits
 */
export function wear(o, brand, n = 0) {
    const w = BRANDS[brand].outfits[n], row = (c, r) => [...dye(c), r];
    o[SLOT.SHELL] = row(w.jacket, 0.62);
    o[SLOT.YOKE] = row(w.panel, 0.66);
    o[SLOT.LEATHER] = [0.022, 0.022, 0.025, 0.55];
    o[SLOT.TRIM] = row(w.trim, 0.68);
    o[SLOT.PANTS] = row(w.pants, 0.76);
    o[SLOT.STRAP] = row(w.trim, 0.6);
    o[SLOT.LID] = row(w.hat, o.look.hat === "helmet" ? 0.3 : 0.7);
    o[SLOT.PACK] = row(w.panel, 0.62);
    /** Whose name is on it (character/worn.wgsl). */
    o.brand = brand;
    return o;
}

/** The top sheet a rider bought: a cell of the brands' deck sheet. `n` 0 to 1 chooses among a brand's own. */
export function deckOf(brand, n = 0) {
    const d = BRANDS[brand].decks;
    return d[Math.floor(n * d.length) % d.length];
}

/**
 * What someone on this hill wears and rides.
 * @param {number} seed @param {"board"|"ski"} [gear]
 * @returns {ReturnType<typeof randomOutfit> & { brand?: number, deck?: number }}
 */
export function hillOutfit(seed, gear = "board") {
    const o = randomOutfit(seed), h = (k) => seededHash(seed, k, 3, 6151), pick = (list, k) => list[Math.floor(h(k) * list.length)];
    if (h(1) < WEARING) {
        const brand = pickBrand(seed, "jacket"), cut = CUT[BRANDS[brand].id];
        o.look.pattern = pick(cut.pattern, 2);
        if (cut.top) o.look.top = pick(cut.top, 3);
        wear(o, brand, pick(cut.outfits || [0, 1, 2], 4));
        // A hint of the lining is all the color anyone gets from Whom.
        if (BRANDS[brand].id === "murk") o[SLOT.TRIM] = o[SLOT.STRAP] = [...o[SLOT.TRIM].slice(0, 3).map((v) => v * 0.3), 0.68];
    }
    if (gear === "ski") {
        if (h(5) < SKIING) o.deck = BRANDS[SKIS].base;
    } else if (h(5) < RIDING) {
        o.deck = deckOf(pickBrand(seed, "board"), h(6));
    }
    return o;
}

/** Whose a cell of the deck sheet is, or -1. */
export const brandOf = (cell) => BRANDS.findIndex((b) => b.base === cell || b.decks.includes(cell));

/** Brand and deck as one small number, for the crowd's texture: jacket + 16 deck, each one up and 0 for none. */
export const markCode = (o) => (o.brand ?? -1) + 1 + 16 * ((o.deck ?? -1) + 1);

/**
 * Per cell of the deck sheet: the number the gear shader knows it by, with the base that goes with it (its
 * own picture again, where a brand has no base), and the color of its bindings and sidewall.
 */
export const DECKS = [];
for (const b of BRANDS.slice(0, SPONSORS)) {
    const strong = Math.max(...b.linear.cloth) > 0.2 ? b.linear.cloth : b.linear.accent;
    for (const c of [...b.decks, b.base]) if (c >= 0) DECKS[c] = { code: 8 + c + 64 * (b.base < 0 ? c : b.base), color: dye(strong) };
}
