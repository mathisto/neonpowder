/**
 * The back rows of the rail jam's crowd: the people of render/people/loads.js
 * in a dozen standing poses, each copy in another outfit, turned a little and
 * sized a little apart, bouncing in three groups. What they hold up (a light, a
 * phone, a cowbell) is the park's own model. The front rows are real skaters'
 * bodies that move (crowd.js).
 */

import { Hardware } from "../../render/hardware/hardware.js";
import { OUTFITS } from "../../render/people/people.js";
import { HELD, RAIL } from "../../render/people/loads.js";
import { glowOf } from "./neon.js";
import { gestureWeight } from "../../render/people/gestures.js";

/** Poses for someone with both arms up, one arm up, neither; with a light in the hand and without. */
const BOTH = ["jamFists", "jamClapHigh", "jamArms"], ONE = ["jamFilm", "jamBell", "jamShout"];
const CALM = ["jamClap", "jamFolded", "jamPockets", "jamClap"], LEAN = ["jamLean", "jamLean2"];
const LIT = { both: "jamArms", one: "jamLight" };
/** How far each level is drawn, m: about 5,000, 1,000 and 300 triangles. */
const FAR = [6, 20, 260];
/** How much of the bounce someone joins in. */
const CALMLY = { jamFolded: 0.3, jamPockets: 0.3, jamLean: 0, jamLean2: 0 };
const PIECE = { jamFilm: "phone", jamBell: "bell" };

export class BackRows {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        // Not among the night's glowing things: the jam lights it itself.
        const hw = this.hardware = new Hardware("park", { ...game, night: undefined });
        const people = game.lifts.people, names = [...new Set([...BOTH, ...ONE, ...CALM, ...LEAN, ...Object.values(LIT)])];
        this.sets = Object.fromEntries(names.map((n) => [n, people.on(hw, n, FAR, 40, { cascades: 2 })]));
        const small = { cascades: 1 };
        this.pieces = Object.fromEntries(["phone", "bell", "stick_cyan", "stick_pink"].map((n) => [n, hw.set([[n, 90]], 80, small)]));
        this.materials = [hw.material];
        this.list = [];
    }

    warmUp() {
        return this.hardware.warmUp();
    }

    /**
     * Everyone's place, the same at every jam.
     * @param {{ x: number, z: number }} site @param {(x: number, z: number) => number} y the snow
     * @param {{ half: number, bottom: number, taken: number[][] }} o the fence, and places v, u the front rows have
     */
    place(site, y, { half, bottom, taken }) {
        const list = this.list;
        list.length = 0;
        let seed = 1;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        const pick = (of, n) => of[(n * 7 + (n >> 2)) % of.length];
        const put = (v, u) => {
            const n = list.length, size = 0.94 + 0.12 * rnd(), outfit = Math.floor(rnd() * OUTFITS), phase = rnd() * 20, up = rnd();
            const lights = [];
            for (const q of [-1, 1]) if ((q > 0 ? up > 0.35 : up > 0.7) && rnd() < 0.55) lights.push([q, rnd() < 0.5 ? "stick_cyan" : "stick_pink", rnd()]);
            let pose = up > 0.7 ? (lights.length ? LIT.both : pick(BOTH, n)) : up > 0.35 ? (lights.length ? LIT.one : pick(ONE, n)) : pick(CALM, n);
            let fx = v * 0.1 - v, fz = u > bottom ? -14 : -2, turn = 0.5 * (((n * 0.618) % 1) - 0.5);
            // Every other quiet one down the sides has come up to the fence to lean on it.
            if (up <= 0.35 && u < bottom - 10 && !taken.some(([a, b]) => a * v > 0 && Math.abs(b - u) < 0.9) && n % 3) {
                pose = LEAN[n & 1];
                v = Math.sign(v) * (half + RAIL);
                fx = -v; fz = 0; turn = 0;
            }
            const l = Math.hypot(fx, fz), a = Math.atan2(fx / l, fz / l) + turn, c = Math.cos(a), s = -Math.sin(a);
            const x = site.x + v, z = site.z + u;
            // A fence is as high for the tall as for the small.
            list.push({ set: this.sets[pose], held: HELD[pose], gesture: this.game.lifts.people.heldGesture(pose), piece: PIECE[pose], lights, x, y: y(x, z) - 0.03, z, size: pose in CALMLY && !CALMLY[pose] ? 1 : size, c, s, outfit, phase, k: CALMLY[pose] ?? 1 });
        };
        for (const s of [-1, 1]) {
            for (let u = 27; u < 104; u += 2.3 + rnd() * 1.6) put(s * (half + 2.6 + rnd() * 1.6), u);
        }
        for (let v = -10; v < 10; v += 1.1 + rnd() * 0.7) put(v, bottom + 1.8 + rnd() * 1.6);
        return list.length;
    }

    /** @param {number} t seconds @param {number} hype 0..1 @param {number} beat 0..1 */
    draw(t, hype, beat) {
        const hw = this.hardware, { sets, pieces } = this;
        const people = this.game.lifts.people;
        people.syncMotion(this.game.lifts.time, Math.min(1, hype + beat * 0.35));
        hw.material.setFloat("glow", glowOf(this.game.night, 1 + 1.6 * hype * (0.5 + 0.5 * Math.sin(t * 9)) + beat));
        hw.begin(this.game.rig.camera);
        const h = 0.02 + 0.2 * hype * hype + 0.22 * beat;
        for (const p of this.list) {
            const d = hw.distance(p.x, p.z, 4), y = p.y + h * Math.abs(Math.sin(t * (4.6 + 0.25 * Math.sin(p.phase)) + p.phase)) * p.k;
            p.set.stand(d, p.x, y, p.z, p.size, p.size, p.size, p.c, p.s);
            p.set.mark(p.outfit, p.phase);
            if (!p.held) continue;
            const hold = (piece, e, up) => {
                const g = p.gesture;
                const w = g ? gestureWeight(people.time, p.phase, g.mode, people.energy) : 0;
                const a = (p.held[0] + (g ? g.delta[0] * w : 0)) * e * p.size;
                const b = (p.held[2] + (g ? g.delta[2] * w : 0)) * p.size;
                const yHeld = p.held[1] + (g ? g.delta[1] * w : 0);
                pieces[piece].stand(d, p.x + p.c * a - p.s * b, y + yHeld * p.size, p.z + p.s * a + p.c * b, 1, up, 1, p.c, p.s);
            };
            if (p.piece) hold(p.piece, 1, 1);
            else for (const [e, stick, r] of p.lights) hold(stick, e, 0.8 + 0.5 * r);
        }
        hw.end();
    }

    /** Nobody. */
    clear() {
        this.game.lifts.people.syncMotion(this.game.lifts.time, 0);
        this.list.length = 0;
        this.hardware.begin();
        this.hardware.end();
    }
}
