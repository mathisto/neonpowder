/**
 * The front row of the rail jam: up to sixteen of the game's own figures,
 * riders and skiers off their runs, watching. They turn with the rider, shift
 * their weight, throw an arm up for something new and jump when it gets loud.
 */

import { STANCE_YAW } from "../../character/controller.js";
import { newPuppetState } from "../../npc/crowd.js";
import { hillOutfit } from "../../npc/sponsored.js";
import { FRONT } from "./stage.js";

export class Watchers {
    /** @param {any} game */
    constructor(game) {
        this.crowd = game.npcs.crowd;
        this.terrain = game.terrain;
        this.list = [];
        this.ms = 0;
    }

    open(site) {
        FRONT.forEach(([v, u], i) => {
            const gear = (i * 7) % 5 < 2 ? "ski" : "board";
            const p = this.crowd.acquire(hillOutfit(9000 + i * 77, gear), gear);
            if (!p) return;
            const s = newPuppetState();
            s.x = site.x + v; s.z = site.z + u;
            s.y = this.terrain.heightAt(s.x, s.z);
            // Boards lie across the hill, where they would not slide.
            const n = { set: (x, y, z) => { s.nx = x; s.ny = y; s.nz = z; }, normalize() {} };
            const e = 0.5, h = (x, z) => this.terrain.heightAt(x, z);
            const gx = (h(s.x + e, s.z) - h(s.x - e, s.z)) / (2 * e), gz = (h(s.x, s.z + e) - h(s.x, s.z - e)) / (2 * e), l = Math.hypot(gx, 1, gz);
            n.set(-gx / l, 1 / l, -gz / l);
            this.list.push({ p, s, y: s.y, look: v < 0 ? 1.5 : -1.5, off: i * 1.7, keen: 0.6 + ((i * 13) % 9) / 14, wave: 0, jump: 0, dt: 0 });
        });
    }

    close() {
        for (const w of this.list) this.crowd.release(w.p);
        this.list.length = 0;
    }

    /** Something happened: `k` 0..1 is how much of the ring reacts. */
    react(k) {
        for (const w of this.list) {
            if (Math.random() > 0.25 + k) continue;
            w.wave = Math.max(w.wave, 0.5 + 1.6 * k * Math.random());
            if (Math.random() < k) w.jump = Math.max(w.jump, 0.3 + 1.8 * k);
        }
    }

    /**
     * @param {number} dt
     * @param {number} t
     * @param {{x: number, z: number}} rider
     * @param {number} hype 0..1
     */
    update(dt, t, rider, hype) {
        const t0 = performance.now();
        this._n = (this._n || 0) + 1;
        for (let i = 0; i < this.list.length; i++) {
            const w = this.list[i], s = w.s;
            w.dt += dt;
            w.wave = Math.max(0, w.wave - dt);
            w.jump = Math.max(0, w.jump - dt);
            // Half of them each frame: at this size nobody can tell.
            if (((this._n + i) & 1) && !w.p._fresh) continue;
            const h = w.dt;
            w.dt = 0;
            const want = Math.atan2(rider.x - s.x, rider.z - s.z);
            const d = Math.atan2(Math.sin(want - w.look), Math.cos(want - w.look));
            w.look += d * (1 - Math.exp(-4 * h));
            s.facing = w.p.gear === "ski" ? w.look : w.look - STANCE_YAW;
            const loud = hype > 0.75 ? (hype - 0.75) * 4 : 0;
            const hop = w.jump > 0 || Math.sin(t * 0.7 + w.off * 3) < loud * 1.4 - 0.7;
            const ph = t * (5 + w.keen) + w.off;
            const up = hop ? Math.max(0, Math.sin(ph)) : 0;
            s.y = w.y + up * (0.16 + 0.2 * w.keen);
            s.air = up * 0.35;
            s.crouch = hop ? 0.5 * Math.max(0, -Math.sin(ph)) : 0.12 + 0.12 * Math.sin(t * 1.3 * w.keen + w.off);
            s.lean = 0.12 * Math.sin(t * 0.9 + w.off * 2);
            const arm = w.wave > 0 || (hype > 0.4 && Math.sin(t * 0.5 + w.off * 5) < hype * 1.7 - 1);
            s.atk += ((arm ? 1 : 0) - s.atk) * (1 - Math.exp(-9 * h));
            s.atkKind = 3;          // the overhand throw's wind-up is an arm in the air
            s.atkPhase = 0.2 + 0.1 * (0.5 + 0.5 * Math.sin(t * 9 + w.off));
            s.atkDirX = Math.sin(w.look); s.atkDirZ = Math.cos(w.look);
            w.p.pose(s, h);
        }
        this.ms = performance.now() - t0;
    }
}
