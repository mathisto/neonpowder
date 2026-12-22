/**
 * What people wear is made of: sixteen slots, the same for the player, the
 * crowd and the gear the goals unlock. The model gives every vertex a slot
 * (art/rider/dress.py names them); `char.fragment.wgsl` shades them.
 *
 * The first eight are the ones outfits and unlocks set. The rest follow from
 * them where a look does not say (`fullOutfit`).
 *
 * The colors are saturated and dark on purpose. A low sun has little blue
 * left, and the tone curve compresses hard, so an albedo an eighth of the
 * snow's lands near mid gray on screen. Lighter than that, a rider stops being
 * a silhouette against the field.
 */

export const SLOT = {
    SHELL: 0, YOKE: 1, LINING: 2, LEATHER: 3, SKIN: 4, TRIM: 5, GEAR: 6, PANTS: 7,
    LENS: 8, STRAP: 9, SOLE: 10, TAPE: 11, LID: 12, METAL: 13, HAIR: 14, PACK: 15,
};

/** Linear rgb and roughness. The player's own: magenta, cyan and violet-black, the HUD's colors. */
export const PALETTE = [
    [0.560, 0.018, 0.300, 0.82], // 0 shell and sleeves
    [0.020, 0.010, 0.060, 0.82], // 1 yoke, hem band and cuffs
    [0.230, 0.225, 0.205, 0.82], // 2 collar lining
    [0.022, 0.022, 0.025, 0.58], // 3 gloves, boots, goggle frame
    [0.135, 0.095, 0.072, 0.70], // 4 skin
    [0.010, 0.420, 0.560, 0.86], // 5 gaiter, hood lining, chevrons, laces
    [0.700, 0.720, 0.760, 0.85], // 6 board and skis (the crowd's)
    [0.030, 0.022, 0.048, 0.84], // 7 pants
    [0.950, 0.130, 0.620, 0.10], // 8 goggle lens, the mirror's color head on
    [0.560, 0.018, 0.300, 0.82], // 9 goggle strap
    [0.300, 0.290, 0.300, 0.70], // 10 boot soles
    [0.480, 0.500, 0.530, 0.38], // 11 reflective tape and piping
    [0.034, 0.018, 0.075, 0.24], // 12 helmet shell
    [0.060, 0.060, 0.066, 0.28], // 13 zips, clips and studs
    [0.060, 0.030, 0.014, 0.55], // 14 hair
    [0.050, 0.048, 0.055, 0.82], // 15 backpack
];

/** (sheen, specular, light through, surface: 0 smooth, 1 ripstop, 2 knit, 3 grain). */
export const SURFACE = [
    [0.09, 0.35, 0.05, 1],
    [0.09, 0.35, 0.03, 1],
    [0.25, 0.4, 0.12, 2],
    [0.03, 0.8, 0.00, 3],
    [0.02, 0.8, 0.10, 0],
    [0.14, 0.35, 0.10, 2],
    [0.00, 1.0, 0.00, 0],
    [0.07, 0.35, 0.02, 1],
    [0.00, 1.0, 0.00, 0],
    [0.10, 0.35, 0.00, 2],
    [0.00, 0.9, 0.00, 3],
    [0.00, 2.5, 0.00, 0],
    [0.00, 1.4, 0.00, 0],
    [0.00, 3.0, 0.00, 0],
    [0.15, 1.5, 0.05, 0],
    [0.07, 0.35, 0.00, 1],
];
