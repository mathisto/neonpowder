/**
 * Where everything is on the brands' three sheets, in texels from the top left.
 * art/brands/atlas.mjs draws the sheets from this and writes the same numbers
 * into brandMark.wgsl; brands.js turns them into UVs. No imports: Node reads it too.
 *
 * Every piece has a gutter of its own around it, and the edges of the marks'
 * art fall on multiples of 4, so the first smaller mips never mix neighbors.
 */

/** Brands on the sheets, and the row of our own marks after them. */
export const SPONSORS = 12, HOUSE = 12, ROWS = 13;

export const MARKS = { w: 2048, h: 2048, row: 156, top: 12, tall: 148, gutter: 4, side: 32 };
export const KINDS = ["wordmark", "lockup", "pattern", "badge"];
/** Of each kind: left edge and width. All are 148 tall; 32 texels of cloth or more lie between two. */
export const MARK_X = { wordmark: [40, 888], lockup: [992, 444], pattern: [1500, 296], badge: [1860, 148] };

export const ADS = { w: 2048, h: 2592, gutter: 8, board: [512, 264], poster: [340, 502], posters: 1584 };
export const AD_KINDS = ["a", "b", "poster"];

export const DECKS = { w: 1584, h: 1344, gutter: 8, cell: [144, 672], across: 11 };

/** [x, y, w, h] of a mark: brand 0..12, kind one of KINDS. */
export function markPx(brand, kind) {
    const [x, w] = MARK_X[kind];
    return [x, MARKS.top + brand * MARKS.row, w, MARKS.tall];
}

/** [x, y, w, h] of a billboard ("a", "b") or the poster of brand 0..11. */
export function adPx(brand, which) {
    const g = ADS.gutter;
    if (which === "poster") {
        const [w, h] = ADS.poster;
        return [(brand % 6) * w + g, ADS.posters + Math.floor(brand / 6) * h + g, w - 2 * g, h - 2 * g];
    }
    const [w, h] = ADS.board, i = brand * 2 + (which === "b" ? 1 : 0);
    return [(i % 4) * w + g, Math.floor(i / 4) * h + g, w - 2 * g, h - 2 * g];
}

/** [x, y, w, h] of cell `i` of the deck sheet; which cells are a brand's is in data.js. */
export function deckPx(i) {
    const [w, h] = DECKS.cell, g = DECKS.gutter;
    return [(i % DECKS.across) * w + g, Math.floor(i / DECKS.across) * h + g, w - 2 * g, h - 2 * g];
}
