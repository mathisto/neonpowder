/**
 * Where boots stand on a board or on skis, in the board's own frame: x across
 * (a regular rider's toe side), y up from the base, z to the nose. The gear
 * model (art/gear/) is built to the same numbers.
 */

/** Middle of the stance to the middle of each boot, meters. */
export const ALONG = 0.25;
/** Toes turned out, radians: the same on both feet, so a twin rides both ways. */
export const SPLAY = 0.21;
/** A boot's middle is this far ahead of its ankle joint, and the joint this far over its sole. */
export const BOOT_AHEAD = 0.035;
export const ANKLE_UP = 0.09;
/** The sole over the base: deck and footbed. */
export const SOLE = 0.0485;
/** Skis: half the gap between them, how far the left leads, and the sole over the base. */
export const SKI_HALF = 0.13;
export const SKI_LEAD = 0.04;
export const SKI_SOLE = 0.037;

const _f = new Float64Array(9);

/**
 * How each grab (its id in GRABS) turns the board in the air, radians: nose up,
 * and heel edge up. A rider brings the board to the hand as much as the hand
 * to the board.
 */
const PULL = [
    [0, 0], [0.06, -0.22], [0.08, 0.38], [0.16, 0.85], [0.5, 0], [-0.5, 0], [-0.1, 0.32], [0.08, -0.2], [0.3, 0.6], [0.5, -0.1],
];

/**
 * The board's axes from the rider's motion, x, y, z in nine numbers: how
 * Board.update and the crowd draw it, and where the feet and hands find it.
 * Before any trick rotation.
 */
export function boardAxes(ch) {
    const n = ch.boardNormal, a = _f;
    let zx = Math.sin(ch.facing), zy = 0, zz = Math.cos(ch.facing);
    const d = zx * n.x + zz * n.z;
    zx -= n.x * d; zy -= n.y * d; zz -= n.z * d;
    let l = Math.hypot(zx, zy, zz) || 1;
    zx /= l; zy /= l; zz /= l;
    let xx = n.y * zz - n.z * zy, xy = n.z * zx - n.x * zz, xz = n.x * zy - n.y * zx;
    const c = Math.cos(ch.edge || 0), s = Math.sin(ch.edge || 0);
    const yx = n.x * c + xx * s, yy = n.y * c + xy * s, yz = n.z * c + xz * s;
    xx = yy * zz - yz * zy; xy = yz * zx - yx * zz; xz = yx * zy - yy * zx;
    l = Math.hypot(xx, xy, xz) || 1;
    a[0] = xx / l; a[1] = xy / l; a[2] = xz / l;
    a[3] = yx; a[4] = yy; a[5] = yz;
    a[6] = zx; a[7] = zy; a[8] = zz;
    // A grab let go still eases out, so remember which one it was. On the snow the board lies flat at once.
    if (ch.grab) ch.held = ch.grab;
    const k = ch.grab01 || 0;
    if (k > 1e-3 && PULL[ch.held]) {
        const w = k * k * (3 - 2 * k) * (ch.air01 || 0) ** 2 * (ch.ski ? 0.5 : 1) * (1 + 0.35 * (ch.tweak01 || 0));
        tip(a, 6, 3, PULL[ch.held][0] * w);
        tip(a, 3, 0, PULL[ch.held][1] * w * (ch.switch ? -1 : 1));
    }
    return a;
}

/** Turn axis `i` of a frame toward axis `j`. */
function tip(a, i, j, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    for (let k = 0; k < 3; k++) {
        const p = a[i + k], q = a[j + k];
        a[i + k] = p * c + q * s;
        a[j + k] = q * c - p * s;
    }
}

/**
 * Foot `f` (0 left, 1 right) strapped to the board: its ankle, toe direction
 * and up into out[0..8]. `lift` is the base's height over the rider's
 * reference point (Board.update's boardLift). Before any trick rotation.
 */
export function plantFoot(ch, f, lift, out) {
    const a = boardAxes(ch), p = ch.position, n = ch.boardNormal;
    let tx, tz, x, y, z;
    if (ch.ski) {
        tx = 0; tz = 1;
        x = f ? SKI_HALF : -SKI_HALF; y = SKI_SOLE + ANKLE_UP; z = f ? -SKI_LEAD : SKI_LEAD;
    } else {
        // Riding switch, board and rider have turned round together.
        const w = ch.switch ? -1 : 1, s = f ? -1 : 1;
        tx = Math.cos(SPLAY) * w; tz = Math.sin(SPLAY) * s * w;
        x = -tx * BOOT_AHEAD; y = SOLE + ANKLE_UP; z = ALONG * s * w - tz * BOOT_AHEAD;
    }
    for (let k = 0; k < 3; k++) {
        const o = k === 0 ? p.x + n.x * lift : k === 1 ? p.y + n.y * lift : p.z + n.z * lift;
        out[k] = o + a[k] * x + a[3 + k] * y + a[6 + k] * z;
        out[3 + k] = a[k] * tx + a[6 + k] * tz;
        out[6 + k] = a[3 + k];
    }
    // During a fall, contacts can move the entire rig vertically after
    // trick rotation. Return the equivalent offset in the unturned frame.
    if (ch.crashLift) {
        const m = ch.trickActive && ch.trickMatrix.m;
        if (m) {
            out[0] += ch.crashLift * m[1];
            out[1] += ch.crashLift * m[5];
            out[2] += ch.crashLift * m[9];
        } else out[1] += ch.crashLift;
    }
    return out;
}

/**
 * Ground the loaded edge before solving either leg. Sample the running
 * surface, including the last few centimeters before the tips turn up
 * (art/gear/planks.py). Work in the same world frame as Board.update.
 * Lift along the surface normal rather than world Y on steep transitions.
 * A discontinuity beyond the lip must not carry the rider up a cliff.
 */
export function supportedLift(terrain, ch, lift) {
    const a = boardAxes(ch), p = ch.position, n = ch.boardNormal;
    const m = ch.trickActive && ch.trickMatrix.m, q = ch.trickPivot;
    const normalY = m ? n.x * m[1] + n.y * m[5] + n.z * m[9] : n.y;
    if (normalY < 0.1) return lift;
    let gap = -Infinity;
    for (let j = -2; j <= 2; j++) {
        const tip = Math.abs(j) === 2;
        const along = j * (ch.ski ? 0.35 : 0.311);
        const half = ch.ski ? 0.195 : tip ? 0.151 : j ? 0.137 : 0.127;
        for (let i = -1; i <= 1; i += 2) {
            const side = i * half;
            let x = p.x + n.x * lift + a[0] * side + a[6] * along;
            let y = p.y + n.y * lift + a[1] * side + a[7] * along;
            let z = p.z + n.z * lift + a[2] * side + a[8] * along;
            if (m) {
                const u = x - q.x, v = y - q.y, w = z - q.z;
                x = q.x + u * m[0] + v * m[4] + w * m[8];
                y = q.y + u * m[1] + v * m[5] + w * m[9];
                z = q.z + u * m[2] + v * m[6] + w * m[10];
            }
            gap = Math.max(gap, terrain.heightAt(x, z) - y);
        }
    }
    return Math.min(0.145, Math.max(lift, lift + gap * normalY + 0.005));
}
