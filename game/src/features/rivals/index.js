/**
 * Races against named rivals, and the midnight rail jam.
 *
 * Read from elsewhere as `game.features.by.rivals`:
 *   .race   null, or { phase, course, place, of, clock, progress (0..1), entries, near } while one is on
 *   .last   the last finished race: { place, level, course, time, knocks }
 *   .events this frame's moments: count, go, gate, miss, place, finish
 *   .jam    null, or { hype (0..100), tier (0..3), mult, passes, tricks, lit, hit, sets } while the jam is on
 *   .jamEvents  this frame's: cheer { k, up }, flat, ooh, drop
 *   .memory what each rival remembers (cast.js)
 */

import { RaceMode } from "./race.js";
import { JamMode } from "./jam.js";
import { RivalSound } from "./sound.js";
import "./rivals.css";

export function create(game) {
    const race = new RaceMode(game);
    const jam = new JamMode(game);
    const sound = new RivalSound(game);
    let wasOpen = false;
    return {
        materials: [...race.meshes.materials, ...jam.stage.materials],
        async warmUp() {
            await race.meshes.warmUp();
            await jam.stage.warmUp();
        },
        idle() {
            race.idle();
            // The results open scrolled to their buttons: on a short window the places would be out of sight.
            const r = game.results, open = !!r?.isOpen;
            if (open && !wasOpen && /^(race|jam)$/.test(game.runs.mode.id)) r.dialog.querySelector(".pm-body").scrollTop = 0;
            wasOpen = open;
        },
        pre(dt) {
            race.pre(dt);
            jam.pre(dt);
        },
        step(dt) {
            race.step(dt);
            jam.step(dt);
        },
        score(dt) {
            race.score();
            jam.score(dt);
        },
        draw(dt) {
            race.draw(dt);
            jam.draw(dt);
            if (dt > 0) sound.race(race);
            sound.jam(jam);
        },

        raceMode: race,
        jamMode: jam,
        jamEvents: jam.events,
        get jam() {
            if (jam.phase === "off") return null;
            return {
                hype: jam.hype, tier: jam.tier, mult: jam.mult, passes: jam.passes, tricks: jam.seen.size,
                lit: jam.lit.size, hit: jam.hit.size, sets: jam.sets,
            };
        },
        memory: race.memory,
        events: race.events,
        get last() { return race.result || null; },
        get race() {
            const r = race.race;
            if (!r || race.phase === "off") return null;
            return {
                phase: race.phase, course: race.course, level: r.level, place: r.you.place, of: r.entries.length,
                clock: r.clock, progress: r.you.s / r.length, entries: r.entries, near: race.hud.near || null,
            };
        },
    };
}
