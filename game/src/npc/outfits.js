/**
 * Outfits for the other riders.
 *
 * The player wears the HUD's neon magenta and cyan; everyone else dresses like
 * a real lift line: primaries, earth tones, black, white, the odd loud one.
 * Values are linear albedo and run dark and saturated for the same reason the
 * player's do (see PALETTE in character/character.js): AgX and a low sun eat
 * pale, grayish colors, and a figure has to read as a silhouette on snow.
 *
 * An outfit is eight [r, g, b, roughness] rows in the character palette's slot
 * order: jacket, yoke, collar lining, gloves and boots, skin, trim, board or
 * skis, pants. Rows eight to fifteen (character/palette.js) follow from those
 * unless an outfit has them. `look` says what is worn (npc/wardrobe.js).
 */

import { PATTERNS } from "./wardrobe.js";

const JACKETS = [
    [0.52, 0.035, 0.025],  // red
    [0.025, 0.075, 0.42],  // royal blue
    [0.03, 0.20, 0.06],    // forest green
    [0.48, 0.29, 0.02],    // mustard
    [0.022, 0.022, 0.025], // black
    [0.50, 0.51, 0.53],    // white
    [0.17, 0.04, 0.36],    // purple
    [0.02, 0.27, 0.25],    // teal
    [0.58, 0.15, 0.012],   // orange
    [0.15, 0.16, 0.05],    // olive
    [0.10, 0.27, 0.50],    // sky blue
    [0.11, 0.11, 0.12],    // gray
    [0.21, 0.02, 0.05],    // burgundy
    [0.24, 0.46, 0.02],    // lime
    [0.45, 0.20, 0.30],    // dusty pink
    [0.30, 0.17, 0.07],    // tan
];

const PANTS = [
    [0.02, 0.02, 0.022],   // black
    [0.045, 0.045, 0.05],  // charcoal
    [0.02, 0.03, 0.11],    // navy
    [0.22, 0.17, 0.10],    // khaki
    [0.42, 0.43, 0.45],    // white
    [0.08, 0.09, 0.04],    // olive
    [0.12, 0.12, 0.13],    // gray
    [0.25, 0.03, 0.02],    // red
];

const SKIN = [
    [0.135, 0.095, 0.072],
    [0.30, 0.20, 0.15],
    [0.22, 0.14, 0.09],
    [0.07, 0.045, 0.03],
    [0.36, 0.25, 0.19],
];

const GEAR = [
    [0.02, 0.02, 0.022],
    [0.36, 0.36, 0.38],
    [0.50, 0.05, 0.03],
    [0.03, 0.10, 0.45],
    [0.50, 0.33, 0.02],
    [0.03, 0.30, 0.10],
    [0.30, 0.04, 0.40],
];

/** A small seeded generator, so a rider's look can be rebuilt from one number. */
export function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function pick(list, r) {
    return list[Math.floor(r() * list.length) % list.length];
}

function shade(c, k) {
    return [c[0] * k, c[1] * k, c[2] * k];
}

/**
 * An outfit from a seed: same seed, same clothes (multiplayer can send the
 * seed instead of the colors).
 * @param {number} seed
 */
export function randomOutfit(seed) {
    const r = rng(seed);
    const jacket = pick(JACKETS, r);
    // The yoke is a darker cut of the jacket, or a contrast panel.
    const yoke = r() < 0.6 ? shade(jacket, 0.35) : pick(JACKETS, r);
    const trim = r() < 0.5 ? pick(JACKETS, r) : shade(jacket, 0.6);
    const pants = r() < 0.15 ? shade(jacket, 0.5) : pick(PANTS, r);
    const gloves = r() < 0.7 ? [0.022, 0.022, 0.025] : pick(JACKETS, r);
    const outfit = [
        [...jacket, 0.62],
        [...yoke, 0.66],
        [0.23, 0.225, 0.205, 0.82],
        [...gloves, 0.55],
        [...pick(SKIN, r), 0.85],
        [...trim, 0.68],
        [...pick(GEAR, r), 0.72],
        [...pants, 0.76],
    ];
    // Drawn after the colors, so an old seed keeps its own.
    const kind = r(), top = r(), size = r();
    outfit.look = {
        hat: kind < 0.5 ? "helmet" : kind < 0.75 ? "beanie" : kind < 0.88 ? "hood" : "hair",
        top: top < 0.62 ? "shell" : top < 0.86 ? "puffer" : "vest",
        legs: r() < 0.62 ? "baggy" : "slim",
        pack: r() < 0.22 ? 1 : 0,
        build: size < 0.22 ? -1 : size > 0.76 ? 1 : 0,
        height: 0.93 + 0.13 * r(),
        // A yoke on two in five; the louder patterns share the rest with plain cloth.
        pattern: r() < 0.4 ? "yoke" : pick(PATTERNS, r),
    };
    return outfit;
}
