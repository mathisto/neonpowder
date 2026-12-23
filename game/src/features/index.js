import { MILL } from "../core/course.js";
/**
 * Features: the parts of the game that sit on top of the riding.
 *
 * Each lives in its own folder and exports `create(game)`, which gets the
 * object main.js publishes as SNOWFLOW and returns some of these:
 *
 *   warmUp()      async, behind the loading screen: compile everything here
 *   materials     lit materials for the night's light pool
 *   idle(dt)      every frame first, in real time, paused or not. Return true
 *                 to stop the world and take the controls this frame.
 *   pre(dt)       before the rider moves: controls and forces (`character.ext`)
 *   step(dt)      after the rider and the other riders have moved and collided,
 *                 before the trick system reads the rider
 *   score(dt)     after the trick system: read `tricks.events`, add points
 *   camera(dt)    after the camera rig: move the camera last
 *   draw(dt)      before the scene renders: meshes, spray, snow brushes
 *
 * `dt` is 0 while the world stands still. Runs and modes are in game/runs.js,
 * menu options in ui/options.js, places on the HUD in `hud.region()`.
 *
 * A feature that throws is reported and skipped, and the rest carry on.
 */

import * as boost from "./boost/index.js";
import * as goals from "./goals/index.js";
import * as soundtrack from "./soundtrack/index.js";
import * as daily from "./daily/index.js";
import * as hunt from "./hunt/index.js";
import * as avalanche from "./avalanche/index.js";
import * as machines from "./machines/index.js";
import * as rivals from "./rivals/index.js";
import * as landmarks from "./landmarks/index.js";
import * as lodges from "./lodges/index.js";
import * as clips from "./clips/index.js";
import * as party from "./party/index.js";

const ALL = MILL ? { boost, goals, soundtrack, clips } : { boost, goals, soundtrack, daily, hunt, avalanche, machines, rivals, landmarks, lodges, clips, party };
/** Errors a feature may throw before it is switched off for the session. */
const MAX_ERRORS = 40;

export class Features {
    /** @param {any} game */
    constructor(game) {
        /** By name, so one feature can use another: `game.features.by.boost`. */
        this.by = {};
        this.list = [];
        game.features = this;
        for (const [name, mod] of Object.entries(ALL)) {
            try {
                const f = mod.create(game) || {};
                this.by[name] = f;
                this.list.push({ name, f, errors: 0 });
            } catch (err) {
                console.error(`Feature ${name} failed to start:`, err);
            }
        }
    }

    get materials() {
        return this.list.flatMap((e) => e.f.materials || []);
    }

    async warmUp() {
        for (const e of this.list) {
            try {
                await e.f.warmUp?.();
            } catch (err) {
                console.error(`Feature ${e.name} failed to warm up:`, err);
            }
        }
    }

    /** Run one phase of every feature; true if any returned true. */
    run(phase, dt) {
        let any = false;
        for (const e of this.list) {
            if (!e.f[phase] || e.errors > MAX_ERRORS) continue;
            try {
                if (e.f[phase](dt) === true) any = true;
            } catch (err) {
                if (e.errors++ < 3) console.error(`Feature ${e.name}, ${phase}:`, err);
            }
        }
        return any;
    }
}
