import { cutTrack } from "../terrain/contact.js";
import { groomSD, whaleUnder } from "../terrain/groom.js";

/**
 * Boot geometry, metres. `WIDTH` is the short-axis radius, so the print is
 * 20 cm across and 34 cm long — a boot plus the collapse of the snow around it,
 * which is what a print in deep snow actually measures. Narrower than this and
 * the print is only six texels wide and the rim detail has nowhere to live.
 */
const BOOT_WIDTH = 0.10;
const BOOT_ELONG = 1.7;

export class SnowContact {
    /**
     * @param {import("./controller.js").CharacterController} character
     * @param {import("../terrain/deformation.js").DeformationField} field
     * @param {import("./figure.js").Figure} [figure] posed skeleton, if built
     * @param {import("../vfx/particles.js").SprayField} [spray]
     */
    constructor(character, field, figure, spray) {
        this.character = character;
        this.field = field;
        this.spray = spray || null;
        /**
         * The posed figure, when there is one.
         *
         * The controller also produces footfall events, and they are close
         * enough to be tempting. But "close enough" is exactly what a footprint
         * cannot be: the print has to be under the boot, and only the figure
         * knows where the boot actually planted, because it is the thing that
         * decided. Taking the event from the same state machine that freezes the
         * stance foot makes the two agree by construction rather than by
         * matching two sets of constants.
         */
        this.figure = figure || null;

        this.resetStroke();
        this._prevX = character.position.x;
        this._prevZ = character.position.z;
    }

    resetStroke() {
        this._cutting = false;
        this._impact = 0;
        this._offset = 0;
    }

    /** @param {number} dt seconds */
    update(dt) {
        const ch = this.character;
        const f = this.field;
        if (dt <= 0) return;
        const x = ch.position.x, z = ch.position.z;
        const moved = Math.hypot(x - this._prevX, z - this._prevZ);
        const active = ch.grounded && !ch.rail && !ch.onWater && !ch.captor;
        if (active && ch.surf > 0.02) this._surf(dt, moved);
        else this.resetStroke();
        this._prevX = x;
        this._prevZ = z;
        if (!active) return;
        if (ch.surf < 0.98 && moved < 2) this._walk(dt, moved);

        // Footfalls fire regardless of mode; the gait suppresses them while
        // surfing because the feet are on the board.
        const fig = this.figure;
        for (let i = 0; i < 2; i++) {
            let px, pz;
            if (fig) {
                if (!fig.touchdown[i] || !ch.stepping) continue;
                px = fig.plant[i * 3];
                pz = fig.plant[i * 3 + 2];
            } else {
                if (!ch.footfall || i !== ch.footIndex) continue;
                px = ch.footPos.x;
                pz = ch.footPos.z;
            }

            // Recomputed here rather than read off the controller, so it cannot
            // be a frame stale relative to the plant it is describing.
            const impact = Math.min(1.3, 0.35 + ch.speed / 5.4);
            f.brush(
                px, pz,
                BOOT_WIDTH,
                // Depth: a boot sinks 13-27 cm into unpacked snow depending on
                // how hard it lands. Deeper than that and the character is
                // wading, which is a different animation problem.
                0.17 + 0.14 * impact,
                // The berm is the whole point. Mass pushed out of the hole has
                // to go somewhere, and seeing it pile at the rim is what makes
                // the print read as displaced snow rather than as a dark decal.
                0.10 + 0.08 * impact,
                0.9,                    // compression: trodden snow is dense
                0,                      // no ice
                Math.PI / 2 - ch.facing,
                BOOT_ELONG,
                1.0                     // full rim roughness — boots tear edges
            );

            const py = fig ? fig.plant[i * 3 + 1] : ch.position.y;
            this._kick(px, py, pz, impact);
        }
    }

    /**
     * Snow thrown by a boot landing.
     *
     * Fired from the same branch that stamps the print, so the grains leave the
     * ground on the exact frame the foot arrives — one event, rather than two
     * systems agreeing about when it happened.
     *
     * The kick goes up and *backward* relative to travel. A boot in deep snow
     * scoops: it enters forward, compresses, and throws the displaced snow out
     * behind the heel as the weight rolls over it.
     */
    _kick(x, y, z, impact) {
        const sp = this.spray;
        if (!sp) return;
        const ch = this.character;
        if (ch.speed < 0.4) return;

        const fx = Math.sin(ch.facing);
        const fz = Math.cos(ch.facing);
        // Many small grains rather than a few large ones. The size at which a
        // puff stops reading as powder and starts reading as a cotton ball is
        // somewhere around five centimetres, and it is a hard threshold.
        const n = 6 + ((impact * 14) | 0);

        for (let k = 0; k < n; k++) {
            const spread = 0.9;
            const rx = (Math.random() - 0.5) * spread;
            const rz = (Math.random() - 0.5) * spread;
            const up = 0.9 + Math.random() * 1.9;
            const back = 0.5 + Math.random() * 1.6 * impact;
            // A fifth of it is heavier stuff that flies further and falls faster.
            const clod = Math.random() < 0.22 ? 1 : 0;

            sp.emit(
                x + rx * 0.09, y + 0.03 + Math.random() * 0.05, z + rz * 0.09,
                -fx * back + rx * 1.3 + ch.velocity.x * 0.25,
                up * (clod ? 1.25 : 1.0),
                -fz * back + rz * 1.3 + ch.velocity.z * 0.25,
                clod ? 0.014 + Math.random() * 0.012 : 0.020 + Math.random() * 0.030,
                clod ? 0.55 + Math.random() * 0.35 : 0.55 + Math.random() * 0.60,
                clod
            );
        }
    }

    /**
     * Walking scuff. Very shallow, and only while actually moving — a standing
     * character should not slowly bore a hole.
     */
    _walk(dt, moved) {
        const ch = this.character;
        if (ch.speed < 0.25) return;

        const w = 1 - ch.surf;
        // Scaled by distance travelled, not by dt, so the groove has the same
        // depth per metre at any speed or frame rate. A given patch of ground
        // sits under the brush for (2 * radius / moved) frames, so the depth it
        // ends up at is roughly rate * 2 * radius * profile — independent of
        // both speed and frame rate, which is the point.
        const k = Math.min(moved, 0.35);
        // Compression stays deliberately below saturation here. If the scuff
        // packed the whole path to 1.0, the boot prints stamped on top would
        // have nothing left to darken and the trail would read as one flat
        // ribbon instead of as a line of prints in a churned path.
        // Shallower and narrower than the boot prints it links, on purpose. It
        // was originally deep enough to dominate them, which turned a line of
        // footprints into one continuous ski track — fine while the feet were
        // hidden under a floor-length robe, wrong now that they are not.
        this.field.brush(
            ch.position.x, ch.position.z,
            0.22,
            0.20 * k * w,
            0.22 * k * w,
            0.8 * k * w,
            0,
            Math.PI / 2 - ch.facing,
            1.5,
            0.85
        );
    }

    /** Pressure peaks on touchdown, then falls over the next few meters. */
    _surf(dt, moved) {
        const ch = this.character, { x, z } = ch.position;
        const pipe = ch.park?.pipeAt(x, z);
        const scale = pipe ? 1 / Math.max(0.15, Math.cos(pipe.angle)) : 1;
        const packed = !!pipe || ch.surface === "track" || (groomSD(x, z) < 0 && !whaleUnder(x, z));
        const body = ch.bail > 0;
        const landing = ch.landImpact > 2 || ch.bailHit > 0;
        if (landing) this._impact = Math.min(1, ch.landImpact / 13 + ch.bailHit);
        const jump = moved > Math.min(5, 0.45 + (ch.speed + 5) * dt * 1.6);
        if (!this._cutting || jump || landing) {
            this._cutting = true;
            this._offset = 0;
            if (!landing) {
                this._impact = 0;
                return;
            }
        }
        if (moved < 0.0001 && !landing) {
            this._impact *= Math.exp(-dt / 0.085);
            return;
        }
        // On touchdown, start at the tail, never at the previous airborne point.
        const ax = landing ? x - 0.68 * Math.sin(ch.facing) / scale : this._prevX;
        const az = landing ? z - 0.68 * Math.cos(ch.facing) : this._prevZ;
        const edge = !body && !pipe && ch.edgeLoad != null ? Math.sign(ch.carve) * ch.edgeLoad : ch.carve;
        const depth = cutTrack(this.field, ax, az, x, z, ch.facing, edge,
            this._impact, packed, scale, ch.surf, false, body,
            this.field.snowpack?.enabled && !packed ? this.field.snowpack : null, this.field.snowpack?.history);
        this._impact *= Math.exp(-dt / 0.085);
        // The filtered groove is shallower than its center sample, especially
        // under a loaded edge. Keep this estimate visual and off the controller.
        this._offset = Math.min(0.07, depth * (0.82 - 0.42 * Math.abs(edge)));
    }
}
