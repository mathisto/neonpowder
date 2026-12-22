/**
 * Who sits and stands where: the people of each kind of chair and cabin, and
 * the ones who drive, fly and mind the machines. A person is a pose, a look
 * (npc/wardrobe.js), what is on their feet and a place in their machine's
 * frame. Colors are not here: every copy is dressed from another outfit.
 */

/** A chair seat: top of the cushion, front of the backrest, top of the backrest, the bar when it is down (art/machines/lift.py). */
const SEAT = -2.442, BAR_Y = -2.09, BAR_Z = 0.38;
const HIP_Y = SEAT + 0.165, HIP_Z = -0.075;

const onBar = (x) => ({ at: [x, BAR_Y + 0.055, BAR_Z - 0.045], dir: [0, -0.22, 0.95], thumb: [x > 0 ? -1 : 1, 0.2, 0.1], elbow: [Math.sign(x) * 0.9, -0.6, -0.2] });
const inLap = (x) => ({ at: [x, HIP_Y + 0.135, 0.20], dir: [-x * 3, -0.25, 0.9], thumb: [-Math.sign(x), 0.4, 0], elbow: [Math.sign(x), -0.35, -0.5] });

/**
 * How someone sits on a chair. `s` is the side of the neighbor they turn to or
 * put an arm behind: 1 to +x.
 */
const SIT = {
    relaxed: () => ({ pelvis: [0, -0.17, 0], chest: [0, -0.05, 0], head: [0.12, 0.10, 0], hands: [onBar(-0.15), onBar(0.14)] }),
    lean: () => ({
        pelvis: [0, -0.02, 0], chest: [0.05, 0.36, 0], head: [-0.15, 0.02, 0.04],
        // Forearms along the bar, one hand over the other.
        hands: [{ at: [0.03, BAR_Y + 0.065, BAR_Z + 0.03], dir: [1, -0.15, 0.1], thumb: [0, 0.3, -1], elbow: [-1, -0.5, 0.4] }, { at: [-0.02, BAR_Y + 0.10, BAR_Z - 0.01], dir: [-1, -0.15, 0.2], thumb: [0, 0.3, -1], elbow: [1, -0.5, 0.4] }],
    }),
    turned: (s) => ({
        pelvis: [0.10 * s, -0.15, 0], chest: [0.36 * s, -0.02, 0.04 * s], head: [0.95 * s, 0.06, 0.06 * s],
        hands: s > 0 ? [onBar(-0.10), inLap(0.10)] : [inLap(-0.10), onBar(0.10)],
    }),
    over: (s) => {
        const arm = { at: [0.56 * s, -1.80, -0.36], dir: [s, -0.35, 0.05], thumb: [0, 0.4, 1], elbow: [s * 0.2, -0.6, -0.9] };
        return {
            pelvis: [0, -0.20, 0], chest: [0.10 * s, -0.10, 0], head: [0.42 * s, 0.02, -0.05 * s],
            hands: s > 0 ? [onBar(-0.13), arm] : [arm, onBar(0.13)],
        };
    },
};

/** Legs over the edge of the seat: skis hanging from both feet, or a board from one and the other foot loose. */
function dangle(gear, k = 0) {
    if (gear === "ski") {
        return { skis: true, feet: [-1, 1].map((e) => ({ at: [e * 0.115, -2.70 + 0.012 * e * (k - 0.5), 0.41 + 0.02 * e * k], turn: [e * (0.05 + 0.04 * k), 0.20 + 0.06 * k, 0] })) };
    }
    const f = gear === "goofy" ? 1 : 0, e = f ? 1 : -1, feet = [];
    feet[f] = { at: [e * 0.10, -2.695, 0.42] };
    feet[1 - f] = { at: [-e * 0.13, -2.67, 0.37 + 0.04 * k], turn: [-e * 0.22, 0.34, 0] };
    return { feet, board: { lead: f, turn: [e * (0.60 + 0.12 * k), -0.17 - 0.05 * k, -0.10] } };
}

const seated = (seats, i, how, side, gear, look, k = 0) => ({
    at: [-seats * 0.29 + 0.29 + i * 0.58, 0, 0], look, gear,
    pose: { hip: [0, HIP_Y, HIP_Z], ...SIT[how](side), ...dangle(gear, k) },
});

/** Upright, weight on both feet, `y` up from the soles. */
function standing(yaw, o) {
    return { hip: [0, 0.925, 0], pelvis: [0, 0.03, 0], chest: [0, 0.05, 0], knee: [0, 0.2, 1], feet: [{ at: [-0.13, 0.09, -0.02], turn: [-0.2, 0, 0] }, { at: [0.12, 0.09, 0.05], turn: [0.25, 0, 0] }], ...o, yaw };
}
const down = (x, z = 0.06) => ({ at: [x, 0.86, z], dir: [0, -1, 0.25], thumb: [0, 0.2, 1], elbow: [Math.sign(x) * 0.5, 0, -1] });
/** Hand on something at the height of the chest, straight ahead. */
const reach = (x, y, z) => ({ at: [x, y, z], dir: [0, 0.35, 0.9], thumb: [-Math.sign(x), 0.6, 0], elbow: [Math.sign(x) * 0.7, -0.9, 0] });
/** Looking at a phone. */
const phone = () => [{ at: [-0.07, 1.22, 0.30], dir: [0.45, 0.35, 0.6], thumb: [0.4, 0.9, 0], elbow: [-0.6, -1, 0] }, { at: [0.09, 1.20, 0.29], dir: [-0.5, 0.35, 0.6], thumb: [-0.4, 0.9, 0], elbow: [0.6, -1, 0] }];
const folded = () => [{ at: [0.12, 1.14, 0.20], dir: [1, 0.12, 0], thumb: [0, 0.9, 0.3], elbow: [-0.9, -0.7, 0] }, { at: [-0.12, 1.19, 0.23], dir: [-1, 0.1, -0.1], thumb: [0, 0.9, 0.3], elbow: [0.9, -0.7, 0] }];

const person = (x, y, z, pose, look, indoors = true) => ({ at: [x, y, z], yaw: pose.yaw || 0, pose, look, gear: "none", indoors });

const L = (hat, top, legs = "baggy", pack = 0, build = 0, height = 1) => ({ hat, top, legs, pack, build, height });
const FLOOR = -2.63;

/** By name: the people of one load. A chair's loads come in two casts with the same seats taken. */
export const LOADS = {
    // Four seats, the third empty.
    q0a: [
        seated(4, 0, "turned", 1, "board", L("helmet", "shell")),
        seated(4, 1, "turned", -1, "board", L("beanie", "puffer", "baggy", 0, 0, 0.97), 0.6),
        seated(4, 3, "over", -1, "ski", L("helmet", "shell", "slim", 0, 1, 1.02)),
    ],
    q0b: [
        seated(4, 0, "relaxed", 1, "ski", L("helmet", "puffer", "slim", 0, 0, 0.98), 0.4),
        seated(4, 1, "over", 1, "ski", L("hair", "vest", "slim", 0, 1)),
        seated(4, 3, "lean", 1, "board", L("hood", "shell")),
    ],
    // Four seats, the outer two empty.
    q1a: [
        seated(4, 1, "over", -1, "board", L("helmet", "shell", "baggy", 0, 1)),
        seated(4, 2, "turned", -1, "ski", L("hair", "puffer", "slim", 0, -1, 0.96)),
    ],
    q1b: [
        seated(4, 1, "lean", 1, "ski", L("beanie", "shell", "slim")),
        seated(4, 2, "relaxed", 1, "goofy", L("helmet", "puffer", "baggy", 0, 0, 1.02), 0.5),
    ],
    // Two seats, both taken.
    d0a: [
        seated(2, 0, "relaxed", 1, "board", L("hood", "shell"), 0.3),
        seated(2, 1, "turned", -1, "board", L("helmet", "vest", "baggy", 0, -1, 0.97)),
    ],
    d0b: [
        seated(2, 0, "turned", 1, "ski", L("helmet", "shell", "slim", 0, 0, 0.97)),
        seated(2, 1, "lean", 1, "ski", L("helmet", "puffer", "slim", 0, 1), 0.6),
    ],
    // Two seats, the outer one empty.
    d1a: [seated(2, 0, "over", 1, "board", L("beanie", "shell"), 0.4)],
    d1b: [seated(2, 0, "lean", 1, "ski", L("helmet", "shell", "slim"))],

    // Gondola cabins, everyone on their feet.
    cabin0: [
        person(0.66, FLOOR, -0.35, standing(1.4, { head: [0.25, 0.10, 0], hands: [down(-0.26), reach(0.20, 1.30, 0.30)] }), L("helmet", "shell")),
        person(-0.64, FLOOR, 0.50, standing(-1.9, { head: [0, 0.42, 0], hands: phone() }), L("beanie", "puffer", "slim", 0, 0, 0.97)),
        person(0.50, FLOOR, 1.12, standing(0.5, { head: [-0.6, 0.04, 0], hands: folded() }), L("hair", "vest", "baggy", 0, -1, 0.95)),
    ],
    cabin1: [
        person(-0.66, FLOOR, -0.45, standing(-1.3, { head: [0.5, 0.05, 0], hands: folded() }), L("helmet", "puffer", "baggy", 0, 1, 1.02)),
        person(0.60, FLOOR, 0.42, standing(1.8, { head: [0.35, 0, 0], hands: [reach(-0.20, 1.34, 0.28), down(0.27)] }), L("hood", "shell", "baggy", 0, 0, 0.97)),
    ],

    // Snowcat: both hands on the wheel, right over the seat (art/machines/cat.py).
    driver: [{
        at: [0.34, 0, 0], look: L("hair", "vest", "slim", 0, 0, 0.86), gear: "none", indoors: true,
        pose: {
            hip: [0, 1.335, 0.17], pelvis: [0, -0.24, 0], chest: [0, 0.02, 0], head: [0, 0.10, 0], knee: [0, 0.75, 0.6],
            hands: [{ at: [-0.15, 1.57, 0.55], dir: [0.35, 0.5, 0.7], thumb: [0.7, 0.6, 0], elbow: [-0.7, -0.9, 0] }, { at: [0.15, 1.57, 0.55], dir: [-0.35, 0.5, 0.7], thumb: [-0.7, 0.6, 0], elbow: [0.7, -0.9, 0] }],
            feet: [{ at: [-0.17, 1.21, 0.80], turn: [-0.15, -0.35, 0] }, { at: [0.15, 1.21, 0.82], turn: [0.15, -0.35, 0] }],
        },
    }],
    // Helicopter: a hand on the stick and one on the lever beside the seat (heli.py).
    pilot: [{
        at: [0.33, 0, 0], look: L("helmet", "shell", "slim", 0, 0, 0.94), gear: "none", indoors: true,
        pose: {
            hip: [0, 1.415, 0.76], pelvis: [0, -0.16, 0], chest: [0, 0, 0], head: [0, 0.08, 0],
            hands: [{ at: [-0.21, 1.42, 0.98], dir: [0, -0.3, 1], thumb: [1, 0.3, 0], elbow: [-0.6, -0.5, -0.7] }, { at: [0.03, 1.42, 1.04], dir: [-0.3, -0.1, 0.8], thumb: [-0.4, 0.9, 0], elbow: [0.8, -0.6, 0] }],
            feet: [{ at: [-0.13, 1.13, 1.25], turn: [-0.1, -0.3, 0] }, { at: [0.13, 1.13, 1.25], turn: [0.1, -0.3, 0] }],
        },
    }],
    // The lift hut's operator at the window, low enough to be seen in it, and two in the gondola station.
    hut: [person(-0.45, 0.42, -0.35, standing(-Math.PI / 2, { head: [0.25, 0.10, 0], hands: [reach(-0.18, 1.08, 0.34), reach(0.20, 1.06, 0.33)] }), L("beanie", "shell", "baggy", 0, 0, 0.93))],
    station: [
        person(0.45, 1.09, 0.4, standing(1.2, { head: [0.3, 0.12, 0], hands: [reach(-0.18, 1.08, 0.34), reach(0.20, 1.06, 0.33)] }), L("beanie", "vest")),
        person(-0.4, 1.09, -1.6, standing(-1.4, { head: [-0.4, 0.05, 0], hands: folded() }), L("hair", "shell", "slim", 0, -1, 0.96)),
    ],
};
