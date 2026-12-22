/**
 * The same other riders at the start of every daily run and challenge: the same
 * kinds, on the same gear, in the same places at the same speeds.
 *
 * The riders' own spawner (npc/npcs.js) does the placing, with a seeded random
 * in place of Math.random. It also keeps riders clear of whatever solid things
 * have been built so far, which depends on where the player has just been and
 * on day or night, so while it runs here it sees the placement rules instead.
 *
 * From there each rider decides for itself, with Math.random, frame times and
 * the player all in it: how they ride on is different every time.
 */

import { pylonAt, spotFor } from "../../world/night.js";
import { liftAt, COL, BLOCK } from "../../world/lifts.js";

/** The light towers' grid (world/night.js, PX and PZ). */
const PX = 56, PZ = 70;
/** The size of a stretch of forest (world/trees.js, CHUNK). */
const CHUNK = 32;

/** Repeatable random numbers in place of Math.random (mulberry32). */
function seeded(a) {
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Everything solid in a box, from the rules that place it. */
function solids(game) {
    const { park, trees } = game, forest = new Map();
    const stand = (i, j) => {
        const k = i + "," + j;
        if (!forest.has(k)) forest.set(k, trees._chunk(i, j).trees);
        return forest.get(k);
    };
    return {
        forEachSolidNear(x0, z0, x1, z1, cb) {
            const at = (x, z) => { if (x > x0 && x < x1 && z > z0 && z < z1) cb(x, z, 1); };
            for (let j = Math.floor(z0 / CHUNK); j <= Math.floor(z1 / CHUNK); j++) {
                for (let i = Math.floor(x0 / CHUNK); i <= Math.floor(x1 / CHUNK); i++) for (const t of stand(i, j)) at(t.x, t.z);
            }
            for (let j = Math.floor(z0 / PZ) - 1; j <= Math.floor(z1 / PZ) + 1; j++) {
                for (let i = Math.floor(x0 / PX) - 1; i <= Math.floor(x1 / PX) + 1; i++) {
                    const p = pylonAt(i, j, park);
                    if (p) at(p.x, p.z);
                }
            }
            for (const f of park.featuresIn(x0 - 40, z0 - 40, x1 + 40, z1 + 40)) {
                const s = spotFor(f);
                at(s.x, s.z);
            }
            for (let j = Math.floor(z0 / BLOCK) - 1; j <= Math.floor(z1 / BLOCK); j++) {
                for (let k = Math.floor(x0 / COL) - 1; k <= Math.floor(x1 / COL) + 1; k++) {
                    const l = liftAt(k, j, park);
                    if (l) for (const z of l.sites) at(l.x, z);
                }
            }
        },
    };
}

/** Clear the other riders and set out the seed's own, around the player. */
export function setOutRiders(game, seed) {
    const { npcs } = game;
    const { night, obstacles } = npcs, random = Math.random;
    while (npcs.riders.length) npcs._remove(npcs.riders[npcs.riders.length - 1]);
    npcs.night = { pylons: new Map() };
    npcs.obstacles = [solids(game)];
    Math.random = seeded(seed);
    try {
        // A crowded slope can refuse a rider a few times over.
        for (let tries = 0; npcs.riders.length < npcs.count && tries < 60; tries++) npcs._spawn("init");
        npcs._started = true;
    } finally {
        Math.random = random;
        npcs.night = night;
        npcs.obstacles = obstacles;
    }
}
