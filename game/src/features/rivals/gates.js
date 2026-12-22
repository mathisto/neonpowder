/**
 * The course as it stands on the snow: a start gantry with four lamps, the
 * checkpoints, and a checkered finish arch.
 *
 * A checkpoint is two lit posts and a line of light across the snow. The next
 * one breathes, the ones after it glow low, and one ridden through goes dark.
 * Each is built when the ground under it is known (the height mirror reaches
 * about 350 m ahead), from a pool of meshes made at load.
 */

import { aabb, apply, geo, tube } from "../../world/lifts.js";
import { BEACON, CYAN, DARK, EDGE, FROST, Neon, PINK, STEEL, STRIP } from "./neon.js";
import { ARCH_HALF } from "./courses.js";

/** Checkpoints standing at once: the next and two after it. */
const SHOWN = 3;
const POST_H = 6.4;
/** The start gantry stands this far past the line, so its lamps are in view from it. */
const GANTRY = 17;

export class CourseMeshes {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        this.neon = new Neon(game);
        this.nextMat = this.neon.material("raceNext");
        this.laterMat = this.neon.material("raceLater");
        this.archMat = this.neon.material("raceArch");
        this.posts = Array.from({ length: SHOWN }, (_, i) => this.neon.mesh("raceGate" + i, this.laterMat));
        this.start = this.neon.mesh("raceStart", this.archMat);
        this.lamps = this.neon.mesh("raceLamps", this.archMat);
        this.finish = this.neon.mesh("raceFinish", this.archMat);
        this.materials = this.neon.materials;
        this.course = null;
        this._t = 0;
        this._flash = 0;
    }

    async warmUp() {
        await this.neon.warmUp("race gate", this.posts[0]);
        const m = this.posts[0];
        m.material = this.nextMat;
        await this.neon.warmUp("race gate next", m);
        m.material = this.laterMat;
        await this.neon.warmUp("race arch", this.start);
    }

    /** @param {import("./courses.js").Course|null} course */
    set(course) {
        this.course = course;
        this.posts.forEach((m) => { m.setEnabled(false); m._gate = -1; });
        this.start.setEnabled(false);
        this.lamps.setEnabled(false);
        this.finish.setEnabled(false);
        this._lit = -1;
        if (!course) return;
        const g = geo();
        this._arch(g, course.start.x, course.start.z + GANTRY, false);
        this._line(g, course.start.x - ARCH_HALF, course.start.x + ARCH_HALF, course.start.z + 1.4, PINK, EDGE);
        apply(this.start, g);
        this.start.setEnabled(true);
        this.light(0);
    }

    _y(x, z) {
        return this.game.terrain.heightAt(x, z);
    }

    /** The lamps on the start gantry: 0 to 3 lit in magenta, 4 all cyan. */
    light(n) {
        if (n === this._lit || !this.course) return;
        this._lit = n;
        const { x, z } = this.course.start, g = geo(), zz = z + GANTRY, y = this._archY(x, zz);
        for (let i = 0; i < 3; i++) {
            const on = n === 4 ? STRIP : i < n ? BEACON : 0;
            const cx = x + (i - 1) * 1.5;
            aabb(g, cx, y, zz - 0.42, 0.44, 0.44, 0.05, on === STRIP ? CYAN : on ? PINK : [0.03, 0.02, 0.04], on);
        }
        apply(this.lamps, g);
        this.lamps.setEnabled(true);
    }

    _archY(x, z) {
        return Math.max(this._y(x - ARCH_HALF, z), this._y(x + ARCH_HALF, z), this._y(x, z)) + 6.4;
    }

    _arch(g, x, z, finish) {
        const top = this._archY(x, z);
        for (const s of [-1, 1]) {
            const px = x + s * (ARCH_HALF + 0.4), y = this._y(px, z);
            for (const [a, b] of [[-0.32, -0.32], [0.32, -0.32], [0.32, 0.32], [-0.32, 0.32]]) {
                tube(g, px + a, y - 0.6, z + b, px + a, top + 0.7, z + b, 0.06, 0.06, 6, STEEL);
            }
            for (let h = y + 0.4, k = 0; h < top - 0.6; h += 0.9, k++) {
                const d = k & 1 ? 1 : -1;
                tube(g, px - 0.32 * d, h, z - 0.32, px + 0.32 * d, h + 0.9, z - 0.32, 0.03, 0.03, 5, STEEL);
                tube(g, px - 0.32 * d, h, z + 0.32, px + 0.32 * d, h + 0.9, z + 0.32, 0.03, 0.03, 5, STEEL);
            }
            aabb(g, px - s * 0.4, (y + top) / 2, z - 0.36, 0.13, (top - y) / 2, 0.05, finish ? CYAN : PINK, finish ? STRIP : EDGE);
            aabb(g, px, y + 0.1, z, 0.7, 0.35, 0.7, DARK);
        }
        // The board across the top.
        aabb(g, x, top, z, ARCH_HALF + 0.8, 0.75, 0.3, DARK);
        for (const s of [-1, 1]) {
            aabb(g, x, top + s * 0.86, z, ARCH_HALF + 0.85, 0.1, 0.34, finish ? CYAN : PINK, finish ? STRIP : EDGE);
        }
        if (finish) {
            const n = 26, w = (ARCH_HALF * 2 + 1.4) / n;
            for (let i = 0; i < n; i++) {
                for (let j = 0; j < 3; j++) {
                    if ((i + j) & 1) continue;
                    aabb(g, x - ARCH_HALF - 0.7 + (i + 0.5) * w, top + (j - 1) * 0.46, z - 0.32, w / 2, 0.23, 0.02, FROST);
                }
            }
        } else {
            // A hood round each lamp.
            for (let i = -1; i <= 1; i++) aabb(g, x + i * 1.5, top, z - 0.33, 0.6, 0.6, 0.04, STEEL);
        }
        this._line(g, x - ARCH_HALF, x + ARCH_HALF, z, finish ? CYAN : PINK, finish ? STRIP : EDGE);
    }

    /** A strip of light lying across the snow. */
    _line(g, xa, xb, z, c, a) {
        const n = Math.ceil((xb - xa) / 1.5);
        let px = xa, py = this._y(xa, z) + 0.1;
        for (let i = 1; i <= n; i++) {
            const x = xa + ((xb - xa) * i) / n, y = this._y(x, z) + 0.1;
            tube(g, px, py, z, x, y, z, 0.07, 0.07, 5, c, a);
            px = x; py = y;
        }
    }

    _checkpoint(gate) {
        const g = geo(), { x, z, half } = gate;
        for (const s of [-1, 1]) {
            const px = x + s * half, y = this._y(px, z);
            aabb(g, px, y + 0.1, z, 0.45, 0.4, 0.45, DARK);
            aabb(g, px, y + POST_H / 2, z, 0.24, POST_H / 2, 0.24, DARK);
            // Light on the faces a rider sees coming down, and on the inside edge.
            aabb(g, px, y + POST_H / 2 + 0.2, z - 0.26, 0.15, POST_H / 2 - 0.3, 0.03, CYAN, STRIP);
            aabb(g, px - s * 0.26, y + POST_H / 2 + 0.2, z, 0.03, POST_H / 2 - 0.3, 0.12, CYAN, STRIP);
            aabb(g, px, y + POST_H + 0.2, z, 0.34, 0.2, 0.34, PINK, BEACON);
            // Three arrowheads pointing in, one behind the other.
            for (let i = 0; i < 3; i++) {
                const ax = px - s * (0.9 + i * 0.95), tip = ax - s * 0.7, h = y + 4.4;
                tube(g, ax, h + 1, z, tip, h, z, 0.1, 0.1, 6, PINK, EDGE);
                tube(g, ax, h - 1, z, tip, h, z, 0.1, 0.1, 6, PINK, EDGE);
            }
            tube(g, px, y + 4.4, z, px - s * 3.4, y + 4.4, z, 0.04, 0.04, 6, STEEL);
        }
        this._line(g, x - half, x + half, z, CYAN, STRIP);
        return g;
    }

    /** Which gates to show: those from `next` on. Builds at most one a frame. */
    update(dt, next) {
        const c = this.course;
        if (!c) return;
        this._t += dt;
        const hf = this.game.terrain.heightfield;
        const last = c.gates.length - 1;
        for (let i = 0; i < this.posts.length; i++) {
            const m = this.posts[i];
            // Mesh i holds the gate whose number is i mod SHOWN, so none is rebuilt twice.
            let n = next + ((i - next) % SHOWN + SHOWN) % SHOWN;
            const want = n < last ? n : -1;
            if (m._gate !== want && (want < 0 || m._gate < next)) { m.setEnabled(false); m._gate = -1; }
            if (m._gate < 0 && want >= 0) {
                const g = c.gates[want];
                if (!hf.covers(g.x - g.half - 4, g.z, 8) || !hf.covers(g.x + g.half + 4, g.z, 8)) continue;
                apply(m, this._checkpoint(g));
                m._gate = want;
                m.setEnabled(true);
                break;
            }
            m.material = m._gate === next ? this.nextMat : this.laterMat;
        }
        const f = c.gates[last];
        if (!this.finish.isEnabled() && hf.covers(f.x - 12, f.z, 8) && hf.covers(f.x + 12, f.z, 8)) {
            const g = geo();
            this._arch(g, f.x, f.z, true);
            apply(this.finish, g);
            this.finish.setEnabled(true);
        }
        this.neon.glow(this.nextMat, 2 + 0.7 * Math.sin(this._t * 5));
        this.neon.glow(this.laterMat, 0.8);
        this.neon.glow(this.archMat, 1.8);
    }
}
