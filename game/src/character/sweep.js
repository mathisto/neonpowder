/**
 * Collisions along the whole path of a frame, not only at its end.
 *
 * A boosted board covers 1.5 m between two frames at 30 fps, and a tree trunk
 * with the rider's own width is about 1 m across, so testing only where the
 * rider ends up would let them through. This walks the path in short steps and
 * runs the tests at each one.
 */

/** Longest step between two tests, m: under the reach of the thinnest pole. */
const STEP = 0.4;

/**
 * @param {import("./controller.js").CharacterController} ch already moved to the end of the frame
 * @param {{ x: number, y: number, z: number }} from where the frame started
 * @param {() => void} test pushes `ch.position` out of anything solid
 */
export function sweep(ch, from, test) {
    const p = ch.position;
    const x0 = from.x, y0 = from.y, z0 = from.z;
    const x1 = p.x, y1 = p.y, z1 = p.z;
    const d = Math.hypot(x1 - x0, z1 - z0);
    const n = d < 8 ? Math.ceil(d / STEP) : 1; // farther than that is a teleport
    if (n < 2) {
        test();
        return;
    }
    // What the contacts so far have pushed the rider aside by.
    let ox = 0, oz = 0;
    const down = ch.bail;
    for (let i = 1; i <= n; i++) {
        const k = i / n;
        const x = x0 + (x1 - x0) * k + ox, z = z0 + (z1 - z0) * k + oz;
        p.x = x;
        p.y = y0 + (y1 - y0) * k;
        p.z = z;
        test();
        if (ch.bail > down) return; // a crash: stay where it happened
        ox += p.x - x;
        oz += p.z - z;
    }
}
