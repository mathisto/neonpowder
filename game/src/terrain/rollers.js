import { line } from "../core/course.js";

function lip(z, slope, skew, side = 0) {
    return { x: line(z) + side, z, front: 13, tangent: 2, slope, crown: 2, tail: 19, skew };
}

export const ROLLS = [
    lip(300,0.29,-0.15), lip(625,0.43,-0.14), lip(815,0.40,0.12),
    lip(1180,0.32,0.10), lip(1350,0.38,0.08,-42), lip(1890,0.33,0.08),
    lip(2390,0.42,0.12), lip(2540,0.33,-0.15), lip(2870,0.28,0.16),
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
