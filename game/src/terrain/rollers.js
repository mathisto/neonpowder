import { line, separation } from "../core/course.js";

// Distance from crest to the roll-over onto the downhill landing, then
// length of its easing section. Longer platforms suit the faster crossings.
const landings = {
    300:[10,22],625:[15,30],715:[14,30],815:[10,25],
    1190:[9,22],1350:[16,32],1780:[9,23],1890:[8,24],
    2040:[10,25],2390:[15,30],2540:[10,24],2670:[8,22],2870:[8,22],
};
function lip(z, slope, skew, alternate = false, front = 13) {
    const [knuckle,runout]=landings[z];
    return { knuckle, x: line(z) + (alternate ? separation(z) : 0), z, front, tangent: 2, slope, crown: 2, tail: knuckle+runout, skew };
}

export const ROLLS = [
    lip(300,0.24,-0.15),
    // The creek double or a high crossing followed by a single step-down.
    lip(625,0.3,-0.14), lip(715,0.26,0.10,true,16), lip(815,0.275,0.12),
    lip(1190,0.24,0.10), lip(1350,0.275,0.08,true,16),
    // Launch toward the wheel or take the longer bow round the mill race.
    lip(1780,0.24,-0.07), lip(1890,0.255,0.08), lip(2040,0.27,-0.11,true),
    lip(2390,0.295,0.12), lip(2540,0.25,-0.15), lip(2670,0.24,0.06,true),
    lip(2870,0.225,0.16),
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
        const a = Math.max(0,u-r.knuckle)/(r.tail-r.knuckle);
        // A shallow, rounded hollow in the lee between the crest and the
        // landing shoulder. Keep it out of both the takeoff and touchdown.
        const lee = Math.min(1,(u-r.crown)/Math.max(1,r.knuckle-r.crown));
        const hollow = Math.min(.45,.035*(r.knuckle-r.crown))*16*lee*lee*(1-lee)*(1-lee);
        return slope * (lip + r.crown * 0.5) * (1 - a * a * (3 - 2 * a)) - slope/r.slope*hollow;
    }
    return 0;
}
