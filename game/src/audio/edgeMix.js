/** Sideways speed in the same unrolled frame as the groove, including switch. */
export function scrub(ch) {
    if (!ch.grounded || ch.rail || ch.bail || ch.onWater || !ch.velocity) return 0;
    const pipe = ch.pipeRide;
    const x = pipe?.active ? pipe.vs : ch.velocity.x;
    const z = pipe?.active ? pipe.va : ch.velocity.z;
    const lateral = ch.edgeSlip ?? Math.abs(x * Math.cos(ch.facing) - z * Math.sin(ch.facing));
    return Math.min(1, Math.max(0, (lateral - 0.3) / 6));
}

export function edgeGain(speed, edge, packed, slide) {
    const moving = Math.min(1, speed / 18);
    return moving * (edge * (packed ? .46 : .42) + slide * (packed ? .32 : .22));
}
