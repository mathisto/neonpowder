/**
 * What a rider meets at a lodge or a billboard: walls and posts to run into, and
 * two floors to ride on, the deck and the roof.
 *
 * The hill has one height at each place, and `terrain.floor` is the hook for
 * where the player stands on something else (features/landmarks/floors.js puts
 * its ponds and tunnels there every frame). We keep that and answer first when
 * the player is at a lodge; anywhere else the landmarks answer as before.
 */

import { sweep } from "../../character/sweep.js";
import { Body, pushOut } from "../machines/body.js";
import { BOARD, LODGE } from "./place.js";

/** The roof (art/lodge/build.py): height of the ridge and of the wall, and what snow lies on it, m. */
const RIDGE = 6.7, WALL = 2.75, LOAD = 0.5;
const EAVE_X = 6.05, ROOF_Z0 = -5.65, ROOF_Z1 = 5.15;
const SLOPE = (RIDGE - WALL) / LODGE.X;
/** How far under a floor a rider still counts as on it, m: a hard landing goes a little through in one step. */
const UNDER = 0.9;

/** Walls, rails and posts in the lodge's own frame. The front of the deck is open between x = -4 and 4. */
const box = (x0, x1, y0, y1, z0, z1) => ({ x0, x1, y0, y1, z0, z1 });
const DEEP = -8;
export const LODGE_BOXES = [
    box(-LODGE.X - 0.1, LODGE.X + 0.1, DEEP, 2.7, LODGE.Z0 - 0.1, LODGE.Z1 + 0.1),
    box(-3.4, 3.4, 2.7, 4.0, LODGE.Z0 - 0.1, LODGE.Z1 + 0.1),
    box(-1.6, 1.6, 4.0, 5.3, LODGE.Z0 - 0.1, LODGE.Z1 + 0.1),
    ...[-1, 1].flatMap((s) => [
        box(Math.min(s * 5.8, s * 6), Math.max(s * 5.8, s * 6), DEEP, 1.05, LODGE.DECK_Z, LODGE.Z0),
        box(Math.min(s * 4, s * 6), Math.max(s * 4, s * 6), DEEP, 1.05, LODGE.DECK_Z, LODGE.DECK_Z + 0.2),
        box(Math.min(s * 5.8, s * 5.96), Math.max(s * 5.8, s * 5.96), 1.05, 3.5, LODGE.DECK_Z, LODGE.DECK_Z + 0.2),
    ]),
    // The boards under the open front, for a rider who comes in lower than the deck.
    box(-4, 4, DEEP, -UNDER - 0.05, LODGE.DECK_Z, LODGE.DECK_Z + 0.2),
    // The tables on it, with their benches.
    box(-3.55, -1.65, 0, 0.8, -7.9, -6.2), box(1.35, 3.25, 0, 0.8, -7.9, -6.2),
    // The chimney.
    box(1.9, 2.8, 4, 8.1, 0.65, 1.55),
];
export const BOARD_BOXES = [
    ...[-1, 1].flatMap((s) => [
        box(s * BOARD.POST_X - 0.15, s * BOARD.POST_X + 0.15, -3, BOARD.LOW, 0.05, 0.4),
        // The strut behind it, as low as it stands out.
        box(s * BOARD.POST_X - 0.1, s * BOARD.POST_X + 0.1, -3, 0.9, 1.0, 1.9),
    ]),
    box(-BOARD.X, BOARD.X, BOARD.LOW, BOARD.HIGH + 0.2, -0.12, 0.4),
];
/** And of a board `k` times the size. */
const scaled = (k) => BOARD_BOXES.map((b) => box(b.x0 * k, b.x1 * k, b.y0 * k, b.y1 * k, b.z0 * k, b.z1 * k));
const LOW_BOXES = scaled(0.5), BIG_BOXES = scaled(1.5);
/** The same for riders and the Drifthound, who steer round circles: [x, z, r]. */
const LODGE_ROUND = [-7.4, -3.6, 0.1, 3.2].flatMap((z) => [-3.7, 0, 3.7].map((x) => [x, z, 2.5]));
const BOARD_ROUND = [[-2.2, 0.7, 0.9], [2.2, 0.7, 0.9]];

const _q = { x: 0, y: 0, z: 0 };

export class Solids {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        /** Sites with known ground, near the rider. */
        this.sites = [];
        /** The lodge the player is at, or null. */
        this.at = null;
        this._was = { x: 0, y: 0, z: 0 };
        this._lastY = null;
        const terrain = game.terrain;
        let inner = terrain.floor;
        const mine = {
            heightAt: (x, z, h) => this._height(x, z, inner ? inner.heightAt(x, z, h) : h),
            normalAt: (x, z, out) => this._normal(x, z, out) || !!inner?.normalAt(x, z, out),
        };
        Object.defineProperty(terrain, "floor", { configurable: true, get: () => (this.at ? mine : inner), set: (f) => { inner = f; } });
    }

    /** Make a site solid once its ground is known: `s.y` is its floor. */
    place(s) {
        s.body = new Body();
        s.body.setEuler(s.x, s.y, s.z, s.yaw, 0, 0);
        s.boxes = s.kind === "lodge" ? LODGE_BOXES : s.size < 1 ? LOW_BOXES : s.size > 1 ? BIG_BOXES : BOARD_BOXES;
        s.reach = s.kind === "lodge" ? 13 : 5 * Math.max(1, s.size);
        const k = s.size || 1;
        const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
        s.round = (s.kind === "lodge" ? LODGE_ROUND : BOARD_ROUND).map(([x, z, r]) => [s.x + (x * c + z * n) * k, s.z + (z * c - x * n) * k, r]);
    }

    /** The snow on the roof at a place in the lodge's frame, over its floor, or null off its edge. */
    _roof(x, z) {
        if (Math.abs(x) > EAVE_X || z < ROOF_Z0 || z > ROOF_Z1) return null;
        return RIDGE - SLOPE * Math.sqrt(x * x + 0.16) + LOAD;
    }

    /** Nobody can ride in under the deck; whoever is set down there comes up onto it. */
    _height(x, z, h) {
        const s = this.at, y = this.game.character.position.y;
        const q = s.body.into(x, s.y, z, _q);
        const roof = this._roof(q.x, q.z);
        if (roof !== null && y > s.y + roof - UNDER) return Math.max(h, s.y + roof);
        if (Math.abs(q.x) < LODGE.DECK_X && q.z > LODGE.DECK_Z && q.z < LODGE.Z0) return Math.max(h, s.y);
        return h;
    }

    _normal(x, z, out) {
        const s = this.at, y = this.game.character.position.y;
        const q = s.body.into(x, s.y, z, _q);
        const roof = this._roof(q.x, q.z);
        if (roof !== null && y > s.y + roof - UNDER) {
            const g = (SLOPE * q.x) / Math.sqrt(q.x * q.x + 0.16), l = Math.hypot(1, g), m = s.body.m;
            out.set((m[0] * g) / l, 1 / l, (m[2] * g) / l);
            return true;
        }
        if (Math.abs(q.x) < LODGE.DECK_X && q.z > LODGE.DECK_Z && q.z < LODGE.Z0) {
            out.set(0, 1, 0);
            return true;
        }
        return false;
    }

    /** Before the rider moves. */
    pre() {
        const p = this.game.character.position;
        this._was.x = p.x; this._was.y = p.y; this._was.z = p.z;
        this.at = null;
        // Far enough out that this frame's step cannot skip the edge.
        for (const s of this.sites) if (s.kind === "lodge" && Math.abs(p.x - s.x) < 16 && Math.abs(p.z - s.z) < 18) this.at = s;
        if (!this.at) this._lastY = null;
    }

    /** After it: off an edge into the air, and out of the walls. */
    step(dt) {
        const { character: ch, rig } = this.game, p = ch.position, s = this.at;
        if (dt > 0 && s && !ch.rail) {
            // Rode off the roof: the snow is far below, so fall to it.
            if (ch.grounded && this._lastY !== null && this._lastY - p.y > 1 + ch.speed * dt) {
                p.y = this._lastY;
                ch.launchFrom("crest", ch.velocity.x, 0, ch.velocity.z);
            }
            this._lastY = p.y;
        }
        if (!(dt > 0) || ch.captor || ch.rail) return;
        for (const q of this.sites) {
            if (Math.abs(p.x - q.x) > q.reach || Math.abs(p.z - q.z) > q.reach) continue;
            const what = q.kind === "lodge" ? "Hit the lodge" : "Hit a billboard";
            let touched = false;
            sweep(ch, this._was, () => {
                if (!pushOut(q.body, q.boxes, ch, rig, what)) return;
                touched = true;
                if (ch.bail > 0) this._lastY = null;
            });
            if (touched && ch.grounded && ch.bail <= 0 && ch.speed < 4) this._along(q, ch);
        }
    }

    /**
     * The hill presses a slow rider flat against a front, and a deck has rails on
     * both sides, so nobody would get away. Slide them along it to the nearer end,
     * down a side wall, and over a deck's side rail with a hop.
     */
    _along(s, ch) {
        const p = ch.position, m = s.body.m, q = s.body.into(p.x, p.y, p.z, _q);
        const lodge = s.kind === "lodge", side = q.x < 0 ? -1 : 1, ax = Math.abs(q.x);
        const deck = lodge && ax < LODGE.DECK_X && q.z > LODGE.DECK_Z && q.z < LODGE.Z0;
        if (deck && ax > 5.2) {
            // The far side of the rail, already off the boards.
            s.body.out(side * (LODGE.DECK_X + 0.45), Math.max(q.y, 0) + 1.1, q.z, p);
            this._lastY = null;
            ch.launchFrom("crest", m[0] * side * 3, 1.5, m[2] * side * 3);
            return;
        }
        if (q.z > (lodge ? LODGE.Z1 : 0)) return;
        // Down the hill beside a side wall, else to the nearer end of the front.
        const beside = lodge && ax > (q.z < LODGE.Z0 ? LODGE.DECK_X : LODGE.X);
        const i = beside ? 8 : 0, sign = beside ? 1 : side, ex = m[i] * sign, ez = m[i + 2] * sign;
        const v = ch.velocity.x * ex + ch.velocity.z * ez;
        if (v < 3.2) {
            ch.velocity.x += ex * (3.2 - v);
            ch.velocity.z += ez * (3.2 - v);
        }
        const turn = Math.atan2(ex, ez) - ch.facing;
        ch.facing += 0.12 * Math.atan2(Math.sin(turn), Math.cos(turn));
    }

    /** For riders who steer round things, as trees and lifts have it. */
    forEachSolidNear(x0, z0, x1, z1, cb) {
        for (const s of this.sites) {
            if (s.x < x0 - 12 || s.x > x1 + 12 || s.z < z0 - 12 || s.z > z1 + 12) continue;
            for (const [x, z, r] of s.round) if (x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1) cb(x, z, r);
        }
    }
}
