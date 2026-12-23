/** Paired jam poses, solved once at load. Feet and pelvis remain identical. */
const CLAP = new Set(["jamClap", "jamClapHigh"]);
const WAVES = new Set(["jamArms", "jamFists", "jamBell", "jamLight", "jamShout"]);

export function gesturePose(name, pose) {
    if (!CLAP.has(name) && !WAVES.has(name)) return null;
    const mode = CLAP.has(name) ? 1 : 2;
    const hands = pose.hands.map((hand, i) => {
        const side = i ? 1 : -1;
        if ((name === "jamBell" || name === "jamLight") && !i) return hand;
        const delta = mode === 1 ? [side * 0.16, -0.025, -0.025]
            : name === "jamShout" ? [side * 0.055, -0.025, 0.025]
                : [side * 0.045, -0.13, 0.075];
        return { ...hand, at: hand.at.map((v, a) => v + delta[a]) };
    });
    return { pose: { ...pose, hands }, mode };
}

/** Must match peopleMotion.wgsl. Props use the same phase as their hands. */
export function gestureWeight(t, phase, mode, energy) {
    if (!mode) return 0;
    const rate = mode === 1 ? 7.6 : 3.1;
    return (0.5 - 0.5 * Math.cos(t * rate + phase)) * (0.16 + 0.84 * energy);
}
