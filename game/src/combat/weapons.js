/**
 * What a rider can hit with, and how hard. Pure data: no Babylon, no DOM.
 *
 * The model is Road Rash's (see docs/research/14-combat.md): every rider has a
 * stamina bar, each hit takes some of it and shoves them sideways, and an empty
 * bar knocks them down. Knocking down an armed rider bare-handed takes their
 * weapon. Weapons wear out after a number of hits.
 */

/** Melee weapons by id. Reach is center to center, m; damage in stamina points. */
export const WEAPONS = [
    { id: 0, name: "Fists", reach: 1.75, damage: 20, cooldown: 0.45, dur: 0.42, knock: 1.6, uses: 0 },
    { id: 1, name: "Ski pole", reach: 2.5, damage: 27, cooldown: 0.5, dur: 0.46, knock: 2.0, uses: 14 },
    { id: 2, name: "Neon chain", reach: 2.3, damage: 36, cooldown: 0.6, dur: 0.5, knock: 2.6, uses: 10 },
    { id: 3, name: "Shovel", reach: 2.1, damage: 48, cooldown: 0.8, dur: 0.6, knock: 3.4, uses: 8 },
];

/** A two-handed shove: little damage, a big push off the line (into the trees). */
export const SHOVE = { name: "Shove", reach: 1.7, damage: 10, cooldown: 0.7, dur: 0.4, knock: 4.5 };

/** Snowballs never run out; the cooldown is the limit. */
export const SNOWBALL = {
    name: "Snowball", speed: 22, gravity: 9, damage: 9, knock: 0.7, cooldown: 0.65, dur: 0.38,
    range: 32, radius: 0.8, life: 3,
};

/** Stamina by rider kind. */
export const STAMINA = { player: 100, beginner: 40, cruiser: 80, park: 90, rowdy: 120, remote: 100 };
/** Stamina comes back this fast, per second, once a rider has gone this long without a hit. */
export const REGEN = 9;
export const REGEN_DELAY = 2.5;

/** Points for knocking a rider down, by kind. A beginner is hardly worth it. */
export const KNOCKDOWN_POINTS = { beginner: 40, cruiser: 200, park: 300, rowdy: 500, remote: 400 };

/** Handles for the riders who pick fights. Made up for this game. */
export const ROWDY_NAMES = [
    "Vex", "Rook", "Jinx", "Kilo", "Sable", "Nyx", "Dex", "Rune", "Brick", "Volt",
    "Cinder", "Moth", "Static", "Grit", "Hex", "Talon", "Vandal", "Riot", "Shard", "Fang",
];

/** How a rider who is not rowdy is named in the trick log. */
export function plainName(kind, gear) {
    if (kind === "beginner") return "a beginner";
    if (gear === "ski") return "a skier";
    return kind === "park" ? "a park rider" : "a snowboarder";
}
