/**
 * A visible jump charge: while jump is held on the snow (or a rail), snow
 * kicks up off the tail of the board and builds with the charge, and a full
 * charge throws a small ring. It replaces the old charge riser tone; the
 * gamepad's charge rumble (controller.js) stays.
 */

const RATE_MIN = 25; // grains a second at the first touch of the button
const RATE_MAX = 160; // and at a full charge

/** Snow thrown up where a tumbling body bounces (controller `thud`). */
export function thudPuff(spray, ch) {
    const k = ch.thud;
    if (!(k > 0.1)) return;
    const p = ch.position;
    const n = 10 + 26 * k;
    for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, r = 0.5 + 2.4 * k * Math.random();
        spray.emit(
            p.x + Math.cos(a) * 0.3, p.y + 0.1, p.z + Math.sin(a) * 0.3,
            ch.velocity.x * 0.4 + Math.cos(a) * r, 0.8 + 2.6 * k * Math.random(), ch.velocity.z * 0.4 + Math.sin(a) * r,
            0.05 + 0.07 * k, 0.5 + 0.4 * k, Math.random() < 0.3 ? 1 : 0, 2.2, 0.9
        );
    }
}

export class ChargeSpray {
    /**
     * @param {import("./particles.js").SprayField} spray
     * @param {import("../character/controller.js").CharacterController} ch
     */
    constructor(spray, ch) {
        this.spray = spray;
        this.ch = ch;
        this._acc = 0;
        this._full = false;
    }

    update(dt) {
        const ch = this.ch;
        const c = ch.charge01 || 0;
        if (c <= 0 || !(ch.grounded || ch.rail) || ch.bail > 0) {
            this._acc = 0;
            this._full = false;
            return;
        }
        // Along the board: the way it is moving, or the way it faces when still.
        const sp = Math.hypot(ch.velocity.x, ch.velocity.z);
        const fx = sp > 1 ? ch.velocity.x / sp : Math.sin(ch.facing);
        const fz = sp > 1 ? ch.velocity.z / sp : Math.cos(ch.facing);
        const p = ch.position;
        this._acc += (RATE_MIN + (RATE_MAX - RATE_MIN) * c) * dt;
        while (this._acc >= 1) {
            this._acc -= 1;
            const side = (Math.random() - 0.5) * 0.5;
            const x = p.x - fx * 0.7 + fz * side;
            const z = p.z - fz * 0.7 - fx * side;
            const back = 0.6 + 1.8 * c;
            this.spray.emit(
                x, p.y + 0.05, z,
                ch.velocity.x - fx * back + (Math.random() - 0.5) * 0.8,
                0.5 + 1.9 * c * Math.random(),
                ch.velocity.z - fz * back + (Math.random() - 0.5) * 0.8,
                0.035 + 0.05 * c, 0.3 + 0.35 * c, 0, 3, 0.45 + 0.55 * c
            );
        }
        // Full: one ring of snow around the board.
        if (c >= 1 && !this._full) {
            for (let i = 0; i < 28; i++) {
                const a = (i / 28) * Math.PI * 2;
                const ca = Math.cos(a), sa = Math.sin(a);
                this.spray.emit(
                    p.x + ca * 0.45, p.y + 0.08, p.z + sa * 0.45,
                    ch.velocity.x + ca * 2.6, 1.1 + Math.random() * 0.6, ch.velocity.z + sa * 2.6,
                    0.06, 0.55, 0, 2.5, 0.9
                );
            }
        }
        this._full = c >= 1;
    }
}
