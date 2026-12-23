/**
 * Wind deposits on the Basin. z is the break in pitch, not the summit.
 * Distances are in meters, slope is relative to the local fall line.
 * The approach rolls into a short straight, the crest rounds off and
 * the lee runs out gradually. Both height and tangent join at each seam.
 */
export const ROLLS = [
    { x: 0, z: 420, front: 16, tangent: 3, slope: 0.42, crown: 3, tail: 22, skew: 0.10 },
    { x: -42, z: 1090, front: 9, tangent: 2, slope: 0.39, crown: 1.75, tail: 10, skew: -0.16 },
    { x: 0, z: 1870, front: 14, tangent: 3, slope: 0.43, crown: 2.5, tail: 19, skew: -0.08 },
];

/** Add to the same base height for rendering and collision. No launch trigger. */
export function rollHeight(x, z) {
    for (const r of ROLLS) {
        const dx = x - r.x;
        if (Math.abs(dx) >= 11) continue;
        const u = z - r.z - r.skew * dx;
        if (u <= -r.front || u >= r.tail) continue;

        // A broad center and one wind-scoured shoulder. Both sides feather
        // to zero before the bypass. The top line runs across the slope.
        const t = Math.max(0, (Math.abs(dx) - 2) / (dx * r.skew > 0 ? 7 : 9));
        if (t >= 1) continue;
        const slope = r.slope * (1 - t * t * (3 - 2 * t));
        if (u < -r.tangent) return slope * (u + r.front) ** 2 / (2 * (r.front - r.tangent));
        const lip = (r.front + r.tangent) * 0.5;
        if (u <= 0) return slope * (lip + u);
        if (u < r.crown) return slope * (lip + u - u * u / (2 * r.crown));
        const a = (u - r.crown) / (r.tail - r.crown);
        return slope * (lip + r.crown * 0.5) * (1 - a * a * (3 - 2 * a));
    }
    return 0;
}
