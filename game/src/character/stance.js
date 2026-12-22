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
 * The board's axes from the rider's motion, as Board.update turns the board:
 * x, y, z in nine numbers.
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
    return a;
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
    return out;
}
