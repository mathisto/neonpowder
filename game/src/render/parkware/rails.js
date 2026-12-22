/**
 * Rails and boxes: steel along exactly the line a rider slides on, on welded
 * legs with their feet in packed snow, a light tube under each edge.
 */

import { aim, bar, CYAN_TUBE, GLASS, Kit, PAINT, round, seat, section } from "./parkware.js";

/** Half the width of a bar, and of a box with its coping, m. */
export const BAR = 0.045, BOX = 0.26;
const COPING = 0.026;

/** The bar: 9 cm square with round corners, its top on the line. */
const barSection = bar(BAR, BAR, 0.021, 0, -BAR, 2);
/** Under each edge a dark hood and the tube below it. */
const side = (s) => section([[s * 0.044, -0.047], [s * 0.064, -0.050], [s * 0.066, -0.058], [s * 0.044, -0.062]], { hard: 30 });
const hoods = [side(1), side(-1)];
const tubes = [round(0.0105, 6, 0.0560, -0.0685), round(0.0105, 6, -0.0560, -0.0685)];
const farBar = bar(BAR, BAR, 0.018, 0, -BAR, 1), farTubes = [round(0.013, 3, 0.055, -0.066), round(0.013, 3, -0.055, -0.066)];

/** A line's points. */
function pathOf(r) {
    const out = [];
    for (let i = 0; i <= r.n; i++) out.push([r.xs[i], r.ys[i], r.zs[i]]);
    return out;
}

const STEEL = { tint: PAINT.white, rough: 0.42, metal: 0 };

function leg(kit, x, top, z, ground, color, far) {
    if (top - ground < 0.05) return;
    kit.look({ ...STEEL, tint: color, lit: 0.12 });
    kit.sweep("painted", [[x, ground - 0.1, z], [x, top, z]], round(0.034, far ? 5 : 9), { up: [0, 0, 1], caps: false });
}

/**
 * @param {import("../../terrain/park.js").Rail} r
 * @param {boolean} [far] fewer triangles
 * @param {number[]} [color]
 * @returns {Kit}
 */
export function railKit(r, far = false, color = PAINT.cyan) {
    const F = far ? "Far" : "";
    const kit = new Kit(3000);
    const path = pathOf(r);
    const yaw = Math.atan2(r.hx, r.hz);
    if (r.box) boxTop(kit, path, color);
    else {
        kit.look({ ...STEEL, tint: color, lit: 0.72 });
        kit.sweep("rail", path, far ? farBar : barSection);
        kit.look({ rough: 0.5 });
        if (!far) for (const h of hoods) kit.sweep("housing", path, h);
        kit.look({ tint: GLASS[CYAN_TUBE], rough: 0.2, kind: CYAN_TUBE });
        for (const t of far ? farTubes : tubes) kit.sweep("neon", path, t);
    }
    const last = r.posts.length - 1;
    // The snow's fall along the rail, from one leg to the next.
    const fall = (i) => {
        const a = r.posts[Math.max(0, i - 1)], b = r.posts[Math.min(last, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
        return l > 0.1 ? (b[3] - a[3]) / l : 0;
    };
    let post = 0;
    for (const [x, y, z, g] of r.posts) {
        const ground = g + 0.3, tilt = fall(post++), snow = (a, b) => tilt * (a * r.hx + b * r.hz);
        // Snow trodden round the foot, but not at the head: a feed ramp's steep back
        // is there, and a patch of it would stand out from the slope.
        const foot = (px, py, pz, a) => {
            const m = seat(snow, 0, 0, a);
            // The snow bends there too: deep enough that no corner of the flange comes out of it.
            kit.put("foot" + F, px, py - (post > 1 ? 0 : 0.06), pz, m);
            if (post > 1 && Math.abs(tilt) < 0.45) kit.put("packed" + F, px, py, pz, m);
        };
        // The way the bar runs over this leg.
        const s = Math.hypot(x - r.x0, z - r.z0);
        let i = 0;
        while (i < r.n - 1 && s > r.pa[i + 1] - 1e-6) i++;
        const l = r.cum[i + 1] - r.cum[i] || 1;
        const d = [(r.xs[i + 1] - r.xs[i]) / l, (r.ys[i + 1] - r.ys[i]) / l, (r.zs[i + 1] - r.zs[i]) / l];
        if (!r.box) {
            const m = aim(d);
            kit.put("saddle" + F, x, y, z, m);
            leg(kit, x - m[3] * 0.15, y - 0.15, z - m[5] * 0.15, ground, color, far);
            foot(x - m[3] * 0.15, ground - 0.01, z - m[5] * 0.15, yaw + s);
            continue;
        }
        // A box stands on trestles: two legs, a bearer under the frame, a brace.
        const rx = r.hz, rz = -r.hx, w = 0.185, under = y - 0.175;
        kit.look({ ...STEEL, tint: color, lit: 0.12 });
        kit.sweep("painted", [[x - rx * 0.24, under + 0.02, z - rz * 0.24], [x + rx * 0.24, under + 0.02, z + rz * 0.24]], bar(0.026, 0.026, 0.006, 0, 0, 1));
        for (const k of [-1, 1]) {
            const px = x + rx * w * k, pz = z + rz * w * k;
            leg(kit, px, under, pz, ground, color, far);
            foot(px, ground - 0.012, pz, yaw + s + k * 1.3);
        }
        if (under - ground > 0.22) {
            kit.look({ ...STEEL, tint: color, lit: 0.1 });
            kit.sweep("painted", [[x - rx * w, ground + 0.10, z - rz * w], [x + rx * w, under - 0.03, z + rz * w]], round(0.014, 6));
        }
    }
    return kit.trim();
}

/** The box itself: a printed sheet between two coping pipes on a steel frame. */
function boxTop(kit, path, color) {
    const w = BOX - 2 * COPING + 0.004;
    // The sheet lies on the line: its top is what is ridden.
    kit.look({ tint: color, rough: 0.55, lit: 0.62 });
    kit.sweep("sheet", path, section([[w, 0], [-w, 0]], { closed: false }), { caps: false });
    kit.look({ tint: PAINT.dark, rough: 0.6 });
    kit.sweep("painted", path, section([[-w, -0.012], [w, -0.012], [w, -0.030], [-w, -0.030]], { hard: 20 }));
    for (const s of [-1, 1]) {
        const x = s * (BOX - COPING);
        kit.look({ ...STEEL, tint: color, lit: 0.62 });
        kit.sweep("coping", path, round(COPING, 9, x, -COPING));
        // Side plate, and the light let into the foot of it.
        kit.look({ tint: PAINT.violet, rough: 0.4, lit: 0.6 });
        kit.sweep("painted", path, bar(0.006, 0.050, 0, x + s * 0.004, -0.092));
        kit.look({ rough: 0.5 });
        kit.sweep("housing", path, section([[x, -0.128], [x + s * 0.030, -0.128], [x + s * 0.030, -0.137], [x, -0.146]], { hard: 30 }));
        kit.look({ tint: GLASS[CYAN_TUBE], rough: 0.2, kind: CYAN_TUBE });
        kit.sweep("neon", path, round(0.0125, 7, x + s * 0.016, -0.150));
    }
    // A plate closes each end, a hand's breadth deep, with its corners off.
    for (const end of [0, path.length - 1]) {
        const p = path[end], q = path[end ? end - 1 : 1], f = end ? 1 : -1;
        const l = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), d = [(p[0] - q[0]) / l, (p[1] - q[1]) / l, (p[2] - q[2]) / l];
        const a = [p[0] - d[0] * 0.004, p[1] - d[1] * 0.004 - 0.028, p[2] - d[2] * 0.004];
        const b = [a[0], a[1] - 0.115, a[2]];
        kit.look({ tint: PAINT.violet, rough: 0.4, lit: 0.2 });
        kit.sweep("painted", [b, a], bar(BOX - 0.02, 0.006), { up: [d[0] * f, 0, d[2] * f] });
    }
}
