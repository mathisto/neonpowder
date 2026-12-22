/**
 * Music that rides with you, and the aurora hour.
 *
 *   ride.js    what the rider is doing, for the mix (audio/musicMix.js)
 *   aurora.js  the event: its clock, gravity, points, sky and HUD
 *
 * See docs/features/soundtrack.md.
 */

import "./style.css";
import { addOption } from "../../ui/options.js";
import { RideMusic } from "./ride.js";
import { Aurora } from "./aurora.js";

/** @param {any} game */
export function create(game) {
    const music = new RideMusic(game);
    const aurora = new Aurora(game, { onPeak: () => { if (music.on) game.music.land(1); } });

    addOption({
        page: "Music", kind: "check", key: "musicReacts", label: "Music reacts to riding", def: true,
        apply: (v) => { music.on = music.ride.on = !!v; },
    });
    addOption({
        page: "Game", kind: "check", key: "auroraHour", label: "Aurora hour", def: true,
        apply: (v) => { aurora.enabled = !!v; },
    });

    return {
        music,
        /** `{ active, left }`, and `start()` to begin one. */
        aurora,
        // After the scoring: a flight is paid at the rate it was flown, and what
        // is set on `character.ext` in `pre` would hold for one step only.
        score: (dt) => {
            aurora.score(dt);
            music.update(dt, aurora.swell);
        },
        draw: () => aurora.draw(),
    };
}
