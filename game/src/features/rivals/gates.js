/**
 * The course as it stands on the snow: a start gantry with four lamps, the
 * checkpoints, and a checkered finish arch.
 *
 * A checkpoint is two lit posts and a line of light across the snow. The next
 * one breathes, the ones after it glow low, and one ridden through goes dark.
 * Each is built when the ground under it is known (the height mirror reaches
 * about 350 m ahead), from a pool of meshes made at load.
 */

import { ParkMesh } from "../../render/parkware/parkware.js";
import { archKit, checkpointKit, lampKit, LAMP_GO, LAMP_OFF, LAMP_RED, snowLine } from "../../render/parkware/race.js";
import { featherFlag } from "../../render/parkware/flags.js";
import { courseBrand } from "../../render/parkware/sponsors.js";
import { glowOf } from "./neon.js";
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
        const make = (name, material) => {
            const p = new ParkMesh(name, game, { cascades: 2, material });
            p.mesh.setEnabled(false);
            return p;
        };
        const ware = Array.from({ length: SHOWN }, (_, i) => make("raceGate" + i));
        this.nextMat = ware[0].material;
        this.laterMat = ware[1].material;
        ware[2].mesh.material = ware[2].material = this.laterMat;
        this._start = make("raceStart");
        this.archMat = this._start.material;
        this._lamps = make("raceLamps", this.archMat);
        this._finish = make("raceFinish", this.archMat);
        this._ware = ware;
        this.posts = ware.map((p) => p.mesh);
        this.start = this._start.mesh;
        this.lamps = this._lamps.mesh;
        this.finish = this._finish.mesh;
        this.materials = [this.nextMat, this.laterMat, this.archMat];
        this.course = null;
        this._ground = (x, z) => this._y(x, z);
        this._t = 0;
        this._flash = 0;
    }

    async warmUp() {
        for (const p of [this._ware[0], this._ware[1], this._start]) await p.warmUp();
    }

    /** @param {import("./courses.js").Course|null} course */
    set(course) {
        this.course = course;
        // The mountain's own flags give way to a race.
        this.game.rails?.clearFor(course ? [{ ...course.start, half: ARCH_HALF }, ...course.gates] : []);
        this.posts.forEach((m) => { m.setEnabled(false); m._gate = -1; });
        this.start.setEnabled(false);
        this.lamps.setEnabled(false);
        this.finish.setEnabled(false);
        this._lit = -1;
        if (!course) return;
        const { x, z } = course.start;
        const kit = this._arch(x, z + GANTRY, false);
        // The sponsor's flags on both sides of the start, from behind the line to the gantry.
        for (const dz of [-3, 6, GANTRY]) for (const m of [-1, 1]) {
            const fx = x + m * (ARCH_HALF + 2.6), fz = z + dz;
            featherFlag(kit, fx, this._y(fx, fz), fz, courseBrand(course.id), { yaw: m * 0.12, size: 1.1 });
        }
        snowLine(kit, x - ARCH_HALF, x + ARCH_HALF, z + 1.4, this._ground, "pink");
        this._start.fill(kit);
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
        const { x, z } = this.course.start, zz = z + GANTRY;
        const kinds = [0, 1, 2].map((i) => (n === 4 ? LAMP_GO : i < n ? LAMP_RED : LAMP_OFF));
        this._lamps.fill(lampKit(x, this._archY(x, zz), zz - 0.42, kinds));
        this.lamps.setEnabled(true);
    }

    _archY(x, z) {
        return Math.max(this._y(x - ARCH_HALF, z), this._y(x + ARCH_HALF, z), this._y(x, z)) + 6.4;
    }

    _arch(x, z, finish) {
        return archKit(this._ground, { x, z, top: this._archY(x, z), half: ARCH_HALF, finish, brand: courseBrand(this.course.id) });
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
                this._ware[i].fill(checkpointKit(this._ground, g, POST_H, courseBrand(c.id)));
                m._gate = want;
                m.setEnabled(true);
                break;
            }
            m.material = m._gate === next ? this.nextMat : this.laterMat;
        }
        const f = c.gates[last];
        if (!this.finish.isEnabled() && hf.covers(f.x - 12, f.z, 8) && hf.covers(f.x + 12, f.z, 8)) {
            this._finish.fill(this._arch(f.x, f.z, true));
            this.finish.setEnabled(true);
        }
        const { night, rig } = this.game;
        this.nextMat.setFloat("glow", glowOf(night, 2 + 0.7 * Math.sin(this._t * 5)));
        this.laterMat.setFloat("glow", glowOf(night, 0.8));
        this.archMat.setFloat("glow", glowOf(night, 1.8));
        for (const m of this.materials) this._start.push(rig.camera.position, m);
    }
}
