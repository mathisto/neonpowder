import { JumpFlight } from "./jump.js";

export function create(game) {
    const jump = new JumpFlight(game);
    return {
        jump,
        pre(dt) { jump.pre(dt); },
        step(dt) { jump.step(dt); },
    };
}
