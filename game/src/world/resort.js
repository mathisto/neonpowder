import { FINISH, bank } from "../core/course.js";

// One pair can fill two existing cruiser slots. The lead checks speed if the
// other falls behind. Both still have their own line, avoidance and physics.
export function pairUp(lead, tail, side) {
    lead.brain.partner = tail;
    tail.brain.partner = lead;
    lead.brain.leads = true;
    tail.brain.leads = false;
    lead.brain.lane = side;
    tail.brain.lane = -side;
    tail.brain.targetSpeed = lead.brain.targetSpeed;
    tail.brain.period = lead.brain.period;
    tail.brain.phase = lead.brain.phase - 1.1;
}

export function rideTogether(brain, carve) {
    const other = brain.partner;
    const p = brain.r.ch.position, q = other.ch.position;
    const dx = q.x - p.x, dz = q.z - p.z;
    if (!other.alive || dx * dx + dz * dz > 48 * 48) {
        brain.partner = null;
        if (other.brain.partner === brain.r) other.brain.partner = null;
        return carve;
    }
    if (other.brain.chase) return carve;
    // Hold a diagonal gap, slowing the leader more than speeding the follower
    // when the second rider has bailed. Never turn back up the hill.
    const gap = dz + (brain.leads ? 8 : -8);
    brain.pace = Math.max(5, Math.min(16, brain.targetSpeed + gap * 0.42));
    const correction = Math.atan2(dx + brain.lane * 4, brain.leads ? 24 : 13);
    return 0.72 * carve + 0.65 * correction;
}

// Lower only once clear of the loading area. Raise before unloading.
export function barLift(distance, length) {
    const t = Math.max(0, Math.min(1, (Math.min(distance, length - distance) - 1.5) / 5));
    return 1 - t * t * (3 - 2 * t);
}

// Spectators stand on the outer snow shoulder near a flag, well outside
// both lines even where the alternate rejoins the creek.
export const watchers = [];
for (const [z, side, count] of [[15,-1,2],[585,1,3],[1345,-1,2],[1915,1,3],[FINISH-18,-1,4],[FINISH-9,1,3]]) {
    for (let i = 0; i < count; i++) {
        const at = z - 1.5 - i * 1.23;
        watchers.push({ x: bank(at, side) + side * (14.6 + i % 2 * .65), z: at, side });
    }
}

// Stagger the steps over several frames as the trail first enters the
// deformation window. A return visit after scrolling out can rebuild it.
export function footpath(field, site, x, z, yaw, active) {
    if (!active) { site.steps = 0; return; }
    const i = site.steps || 0;
    if (i >= 16) return;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const lateral = .115 * (i % 2 ? -1 : 1) + .007 * i * i;
    const along = -.32 - i * .56 - .042 * Math.sin(i * 3.4);
    const a = x + c * lateral + s * along;
    const b = z - s * lateral + c * along;
    field.stroke(a, b, a - s * .17, b - c * .17, .104, .037, .008, .65, 0, 1, false);
    site.steps = i + 1;
}
