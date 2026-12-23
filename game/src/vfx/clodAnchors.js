import { throwBias } from "../terrain/contact.js";

/** A bounded record of board events. The GPU expands each into ballistic clods. */
export const CLOD_ANCHORS = 24;
export const CLODS_PER_ANCHOR = 12;
export const CLOD_LIFETIME = 0.95;
const INTERVAL = 1 / 16;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class ClodAnchors {
    constructor() {
        // Three rows: position/birth, travel/strength/kind, collision plane.
        this.data = new Float32Array(CLOD_ANCHORS * 12);
        this.time = 0;
        this.activeUntil = 0;
        this.emitted = 0;
        this._slot = 0;
        this._next = 0;
        this._fresh = true;
        this._grounded = true;
        this._vy = 0;
        this._x = this._y = this._z = 0;
        this.clear();
    }

    clear() {
        this.data.fill(0);
        for (let i = 0; i < CLOD_ANCHORS; i++) this.data[i * 4 + 3] = -100;
        this.activeUntil = 0;
        this._slot = 0;
        this._fresh = true;
    }

    _record(x, y, z, born, vx, vz, strength, side, nx, ny, nz, groundOffset) {
        const p = this._slot * 4, v = CLOD_ANCHORS * 4 + p, n = CLOD_ANCHORS * 8 + p;
        const a = this.data;
        a[p] = x; a[p + 1] = y; a[p + 2] = z; a[p + 3] = born;
        a[v] = vx; a[v + 1] = vz; a[v + 2] = strength; a[v + 3] = side;
        a[n] = nx; a[n + 1] = ny; a[n + 2] = nz; a[n + 3] = groundOffset;
        this.emitted++;
        this._slot = (this._slot + 1) % CLOD_ANCHORS;
        this.activeUntil = Math.max(this.activeUntil, born + (side === 2 ? 2.5 : CLOD_LIFETIME));
    }

    _emit(ch, x, y, z, born, strength, side) {
        const n = ch.boardNormal;
        this._record(x, y + 0.09, z, born, ch.velocity.x, ch.velocity.z, strength, side, n.x, n.y, n.z, 0.09 * n.y);
    }

    /** One coherent falling bough packet, supplied with its local ground plane. */
    burst(x, y, z, vx, vz, strength, groundY, nx, ny, nz) {
        this._record(x, y, z, this.time, vx, vz, clamp(strength, 0.1, 1), 2, nx, ny, nz, Math.max(0.01, (y - groundY) * ny));
    }

    /** O(events), never O(clods). Frozen time neither emits nor advances. */
    update(dt, ch) {
        if (!(dt > 0)) return false;
        this.time += dt;
        let dirty = false;
        const p = ch.position;
        if (this.time > 3600 || (!this._fresh && Math.hypot(p.x - this._x, p.y - this._y, p.z - this._z) > 8 + (ch.speed || 0) * dt * 2)) {
            if (this.time > 3600) this.time = 0;
            this.clear();
            dirty = true;
        }
        if (this._fresh) {
            this._x = p.x; this._y = p.y; this._z = p.z;
            this._grounded = ch.grounded;
            this._next = this.time;
            this._fresh = false;
        }
        const impact = Math.max(ch.landImpact || 0, -this._vy);
        if (ch.grounded && !this._grounded && impact > 2 && !(ch.bail > 0)) {
            this._emit(ch, p.x, p.y, p.z, this.time, clamp(impact / 14, 0.35, 1), 0);
            dirty = true;
        }
        const lean = ch.carve ?? ch.lean ?? 0;
        const carve = ch.edgeLoad ?? Math.abs(lean), speed = ch.speed || 0;
        if (ch.grounded && !ch.rail && !ch.onWater && !ch.captor && !(ch.bail > 0) && speed > 7 && carve > 0.14 && lean !== 0) {
            // Travel is the shader's reference direction. In switch it is
            // opposite to the board heading used by the powder particles.
            const fx = Math.sin(ch.facing || 0), fz = Math.cos(ch.facing || 0);
            const {x:vx, z:vz} = ch.velocity;
            const slip = (vx * fz - vz * fx)/speed;
            const side = Math.sign(throwBias(slip,lean)) * Math.sign(vx*fx + vz*fz || 1);
            const firm = ch.surface === "groomed" || ch.surface === "track" || ch.pipeRide?.active;
            const yieldFactor = firm ? 0.38 : 1 - 0.48*(ch.crust || 0);
            // Interpolate birth positions at a fixed rate, including at 30 Hz.
            // Cap catch-up to a single frame's events after a long host pause.
            this._next = Math.max(this._next, this.time - Math.min(dt, 0.1));
            while (this._next <= this.time + 1e-9) {
                const t = clamp(1 - (this.time - this._next) / dt, 0, 1);
                this._emit(ch, this._x + (p.x - this._x) * t, this._y + (p.y - this._y) * t, this._z + (p.z - this._z) * t,
                    this._next, clamp(carve * 0.65 + (speed - 8) / 35, 0.15, 1)*yieldFactor, side);
                this._next += INTERVAL;
                dirty = true;
            }
        } else this._next = this.time;
        this._grounded = ch.grounded;
        this._vy = ch.vy || 0;
        this._x = p.x; this._y = p.y; this._z = p.z;
        return dirty;
    }
}
