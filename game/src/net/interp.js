/**
 * Snapshot interpolation for remote riders. Pure: no Babylon, no DOM, so it
 * runs under `node --test` (see interp.test.mjs).
 *
 * Each remote rider sends 15-20 snapshots a second, stamped with its own clock.
 * We never compare clocks across machines. Instead each buffer keeps the
 * offset `sender time - our receive time` of the least-delayed snapshot seen
 * lately (the one that crossed fastest), and plays the rider back at
 *
 *     renderT = ourNow + offset - DELAY
 *
 * in the sender's clock. With DELAY = 100 ms and a 20 Hz sender there are two
 * snapshots in hand most of the time, so one lost or late packet still leaves
 * a pair to interpolate between (Valve's cl_interp 0.1; Fiedler's
 * "survive two lost packets in a row" rule). Past the newest snapshot we
 * extrapolate along the velocity for at most EXTRAP_MAX, then hold.
 *
 * Position uses cubic Hermite with the sent velocities as tangents, so a carve
 * sampled at 20 Hz still reads as a curve rather than a polygon. A jump in
 * position larger than the motion can explain (a reset, a rail lock) snaps.
 */

/** Playback delay behind the newest snapshot, ms. */
export const DELAY = 100;
/** Longest we run past the newest snapshot before holding still, ms. */
export const EXTRAP_MAX = 200;
/** Snapshots kept per rider (about 1.5 s at 20 Hz). */
const KEEP = 32;
/** The offset estimate creeps toward later values at this rate, ms per second, so clock drift and route changes are tracked. */
const OFFSET_RELAX = 10;
/** Gravity the controller uses, m/s^2: extrapolating an airborne rider follows it. */
const GRAVITY = 17;

const TAU = Math.PI * 2;

/** Shortest signed angle from a to b. */
export function angleDelta(a, b) {
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    else if (d < -Math.PI) d += TAU;
    return d;
}

export function lerpAngle(a, b, t) {
    return a + angleDelta(a, b) * t;
}

/** Cubic Hermite on one axis: p0, p1 positions, v0, v1 velocities (per second), dt seconds, t 0..1. */
function hermite(p0, v0, p1, v1, dt, t) {
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * v0 * dt
        + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * v1 * dt;
}

/**
 * The state a puppet is posed from. Snapshots on the wire carry these fields
 * (see protocol.js `packState`); this is the unpacked, interpolated form.
 */
export function blankState() {
    return {
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        facing: 0, bodyYaw: 0,
        nx: 0, ny: 1, nz: 0,
        grounded: true, air01: 0,
        spin: 0, flip: 0, grab: 0, grab01: 0, crouch01: 0,
        lean: 0, edge: 0, press01: 0,
        bail: 0, rail: false, switch: false,
        /** A swing, shove or throw under way (combat/combat.js), and the weapon held. */
        atk01: 0, atkPhase: 0, atkKind: 0, atkDirX: 0, atkDirZ: 1, atkSide: 0, weapon: 0,
        trick: "",
        /** True when this pose is extrapolated past the newest snapshot. */
        extrapolated: false,
    };
}

export class SnapshotBuffer {
    constructor() {
        /** Ascending by sender time `ts`. */
        this.snaps = [];
        /** sender clock - receiver clock, ms, of the fastest recent snapshot. */
        this.offset = null;
        this._lastRelax = 0;
        /** Diagnostics. */
        this.received = 0;
        this.late = 0;
        this.extrapFrames = 0;
        this.frames = 0;
    }

    /**
     * @param {object} s unpacked snapshot with `ts` (sender ms) and the state fields
     * @param {number} recvT our clock, ms
     */
    push(s, recvT) {
        this.received++;
        const off = s.ts - recvT;
        if (this.offset === null || off > this.offset) this.offset = off;
        const a = this.snaps;
        // Out of order or duplicate: insert in place, drop a duplicate.
        if (a.length && s.ts <= a[a.length - 1].ts) {
            this.late++;
            let i = a.length - 1;
            while (i >= 0 && a[i].ts > s.ts) i--;
            if (i >= 0 && a[i].ts === s.ts) return;
            a.splice(i + 1, 0, s);
        } else {
            a.push(s);
        }
        if (a.length > KEEP) a.splice(0, a.length - KEEP);
    }

    /** Sender-clock time to show now. */
    renderTime(now) {
        if (this.offset === null) return 0;
        if (this._lastRelax) {
            // Let the offset slide later a little each second: if the route got
            // slower for good, playback follows instead of starving.
            this.offset -= OFFSET_RELAX * Math.min(1, (now - this._lastRelax) / 1000);
        }
        this._lastRelax = now;
        return now + this.offset - DELAY;
    }

    /**
     * Pose at sender time `rt` into `out`.
     * @param {number} rt sender ms
     * @param {ReturnType<typeof blankState>} out
     * @returns {boolean} false if there is nothing to show yet
     */
    sample(rt, out) {
        const a = this.snaps;
        if (!a.length) return false;
        this.frames++;
        if (rt <= a[0].ts) {
            copyState(a[0], out);
            out.extrapolated = false;
            return true;
        }
        const last = a[a.length - 1];
        if (rt >= last.ts) {
            this.extrapFrames++;
            extrapolate(last, Math.min(rt - last.ts, EXTRAP_MAX) / 1000, out);
            return true;
        }
        let i = a.length - 2;
        while (i > 0 && a[i].ts > rt) i--;
        const s0 = a[i], s1 = a[i + 1];
        const span = s1.ts - s0.ts;
        const t = span > 0 ? (rt - s0.ts) / span : 1;
        mix(s0, s1, t, span / 1000, out);
        return true;
    }

    /** Milliseconds of buffer ahead of render time (how far the newest snapshot leads). */
    lead(rt) {
        const a = this.snaps;
        return a.length ? a[a.length - 1].ts - rt : 0;
    }
}

function copyState(s, o) {
    for (const k in s) if (k !== "ts" && k !== "seq") o[k] = s[k];
}

/** True when the move between two snapshots is a teleport, not motion. */
function teleported(s0, s1, dt) {
    const d = Math.hypot(s1.x - s0.x, s1.y - s0.y, s1.z - s0.z);
    const v = Math.max(Math.hypot(s0.vx, s0.vy, s0.vz), Math.hypot(s1.vx, s1.vy, s1.vz));
    return d > Math.max(4, v * dt * 2.5);
}

function mix(s0, s1, t, dt, o) {
    if (teleported(s0, s1, dt)) {
        copyState(t < 0.5 ? s0 : s1, o);
        o.extrapolated = false;
        return;
    }
    o.x = hermite(s0.x, s0.vx, s1.x, s1.vx, dt, t);
    o.y = hermite(s0.y, s0.vy, s1.y, s1.vy, dt, t);
    o.z = hermite(s0.z, s0.vz, s1.z, s1.vz, dt, t);
    o.vx = s0.vx + (s1.vx - s0.vx) * t;
    o.vy = s0.vy + (s1.vy - s0.vy) * t;
    o.vz = s0.vz + (s1.vz - s0.vz) * t;
    o.facing = lerpAngle(s0.facing, s1.facing, t);
    o.bodyYaw = lerpAngle(s0.bodyYaw, s1.bodyYaw, t);
    let nx = s0.nx + (s1.nx - s0.nx) * t;
    let ny = s0.ny + (s1.ny - s0.ny) * t;
    let nz = s0.nz + (s1.nz - s0.nz) * t;
    const nl = Math.hypot(nx, ny, nz) || 1;
    o.nx = nx / nl; o.ny = ny / nl; o.nz = nz / nl;
    // Spin and flip accumulate through a trick and reset at takeoff and
    // landing: lerp within a trick, take the newer value across a reset.
    o.spin = Math.abs(s1.spin - s0.spin) > Math.PI * 1.2 ? (t < 0.5 ? s0.spin : s1.spin)
        : s0.spin + (s1.spin - s0.spin) * t;
    o.flip = Math.abs(s1.flip - s0.flip) > Math.PI * 1.2 ? (t < 0.5 ? s0.flip : s1.flip)
        : s0.flip + (s1.flip - s0.flip) * t;
    for (const k of ["air01", "grab01", "crouch01", "lean", "edge", "press01", "bail"]) {
        o[k] = s0[k] + (s1[k] - s0[k]) * t;
    }
    // Discrete fields: hold the older value until the newer snapshot is due.
    const d = t < 1 ? s0 : s1;
    o.grounded = d.grounded;
    o.grab = d.grab;
    o.rail = d.rail;
    o.switch = d.switch;
    o.trick = s1.trick || d.trick;
    // An attack: lerp its phase within one swing, jump to the new one across a restart.
    const fresh = s1.atkPhase < s0.atkPhase;
    o.atk01 = fresh ? s1.atk01 : s0.atk01 + (s1.atk01 - s0.atk01) * t;
    o.atkPhase = fresh ? s1.atkPhase : s0.atkPhase + (s1.atkPhase - s0.atkPhase) * t;
    o.atkKind = s1.atkKind || s0.atkKind;
    o.atkDirX = s1.atkDirX; o.atkDirZ = s1.atkDirZ;
    o.atkSide = s1.atkSide || s0.atkSide;
    o.weapon = d.weapon;
    o.extrapolated = false;
}

function extrapolate(s, dt, o) {
    copyState(s, o);
    o.x = s.x + s.vx * dt;
    o.z = s.z + s.vz * dt;
    o.y = s.grounded ? s.y + s.vy * dt : s.y + s.vy * dt - 0.5 * GRAVITY * dt * dt;
    if (!s.grounded) o.vy = s.vy - GRAVITY * dt;
    o.extrapolated = dt > 0;
}
