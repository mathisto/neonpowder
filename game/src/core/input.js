/**
 * Raw input state. Everything lands in one mutable struct that systems poll —
 * no events fired into game code, no per-frame allocation.
 *
 * Scheme (see docs/research/05-controls.md for the research behind it):
 *
 *   action            gamepad (standard mapping)     keyboard + mouse
 *   steer / spin      left stick X                   A / D (or arrows)
 *   tuck / brake      RT / LT                        W / S on the snow
 *   flips             left stick Y in the air        W / S in the air
 *   jump              hold A to crouch, release      hold Space, release
 *   double jump       A in the air                   Space in the air
 *   grabs             X indy, B melon, Y method,     J indy, K melon, L method,
 *                     RB nose, LB tail               I nose, U tail, left click indy
 *   look              right stick                    mouse (click to capture)
 *   hold the view     -                              hold right mouse button
 *   recenter view     right stick click              (automatic after 1.2 s)
 *
 * The left stick does double duty on purpose, as in SSX: on the snow it
 * carves, in the air it rotates. The right stick stays on the camera.
 */

export const input = {
    // Movement axes, already clamped to a unit disc. +Z is forward / W.
    moveX: 0,
    moveZ: 0,
    moving: false,

    // Accumulated look delta since last `endFrame()`, in radians.
    lookX: 0,
    lookY: 0,

    // Zoom, consumed by the camera rig.
    zoomDelta: 0,
    /** One frame: T or D-pad right toggles night riding. */
    nightPressed: false,

    /** Analog tuck and brake, 0..1 (triggers, or W / S). */
    tuck: 0,
    brake: 0,

    /** Jump button state and its edges this frame. */
    jumpHeld: false,
    jumpPressed: false,
    jumpReleased: false,

    /** Grab held this frame: 0 none, else a GRAB id (see GRABS). */
    grab: 0,

    /** Right mouse held: the free-look view stays put instead of recentering. */
    holdView: false,
    /** Right stick click this frame: swing the view back behind now. */
    recenter: false,

    /** A gamepad was read this frame (for on-screen hints). */
    pad: false,

    surf: false, // unused: the rider is always on the board
    sprint: false,
    // Spells are gone; these stay so nothing that reads them breaks.
    spellPressed: 0,
    spellHeld2: false,

    locked: false,
};

/** Grab ids, in the order the HUD and the trick namer use them. */
export const GRABS = ["", "Indy", "Melon", "Method", "Nose", "Tail"];

const keys = Object.create(null);
let mouseGrab = false;
let prevPadA = false;
let prevPadR3 = false;
let prevPadRight = false;
let lastPoll = 0;

const LOOK_SCALE = 0.0022;
/** Right-stick look speed, rad/s at full deflection. */
const STICK_LOOK = 3.0;
/** Radial deadzone for both sticks. */
const DEADZONE = 0.16;

let onToggleOverlay = null;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ onToggleOverlay?: () => void }} [hooks]
 */
export function initInput(canvas, hooks) {
    onToggleOverlay = hooks?.onToggleOverlay ?? null;

    canvas.addEventListener("click", () => {
        if (!input.locked) canvas.requestPointerLock();
    });

    document.addEventListener("pointerlockchange", () => {
        input.locked = document.pointerLockElement === canvas;
        if (!input.locked) {
            // Drop held state so the rider doesn't hold a grab while unfocused.
            for (const k in keys) keys[k] = false;
            input.holdView = false;
            mouseGrab = false;
        }
    });

    document.addEventListener("mousemove", (e) => {
        if (!input.locked) return;
        input.lookX += e.movementX * LOOK_SCALE;
        input.lookY += e.movementY * LOOK_SCALE;
    });

    canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    document.addEventListener("mousedown", (e) => {
        if (!input.locked) return;
        if (e.button === 0) mouseGrab = true;
        if (e.button === 2) input.holdView = true;
    });

    document.addEventListener("mouseup", (e) => {
        if (e.button === 0) mouseGrab = false;
        if (e.button === 2) input.holdView = false;
    });

    document.addEventListener(
        "wheel",
        (e) => {
            // Zoom whenever the wheel is over the game, captured or not; the
            // panels (settings overlay) keep their own scrolling.
            if (!input.locked && !(e.target instanceof HTMLCanvasElement)) return;
            e.preventDefault();
            input.zoomDelta += e.deltaY * 0.0016;
        },
        { passive: false }
    );

    window.addEventListener("keydown", (e) => {
        // Overlay toggle works whether or not the pointer is locked.
        if (e.code === "F1" || e.code === "Backquote") {
            e.preventDefault();
            onToggleOverlay?.();
            return;
        }
        if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
        if (e.repeat) return;
        keys[e.code] = true;
        if (e.code === "Space") input.jumpPressed = true;
        if (e.code === "KeyT" && !e.repeat) input.nightPressed = true;
    });

    window.addEventListener("keyup", (e) => {
        keys[e.code] = false;
        if (e.code === "Space") input.jumpReleased = true;
    });

    window.addEventListener("blur", () => {
        for (const k in keys) keys[k] = false;
        input.holdView = false;
        mouseGrab = false;
    });
}

/** Radial deadzone, rescaled so motion starts from zero at the edge. */
function stick(x, y) {
    const m = Math.hypot(x, y);
    if (m < DEADZONE) return [0, 0];
    const k = Math.min(1, (m - DEADZONE) / (1 - DEADZONE)) / m;
    return [x * k, y * k];
}

/** Resolve keys and the gamepad into this frame's state. Call once per frame. */
export function pollInput() {
    const now = performance.now();
    const dt = lastPoll ? Math.min(0.1, (now - lastPoll) / 1000) : 0;
    lastPoll = now;

    let x = 0;
    let z = 0;
    if (keys.KeyW || keys.ArrowUp) z += 1;
    if (keys.KeyS || keys.ArrowDown) z -= 1;
    if (keys.KeyD || keys.ArrowRight) x += 1;
    if (keys.KeyA || keys.ArrowLeft) x -= 1;

    let tuck = keys.KeyW || keys.ArrowUp ? 1 : 0;
    let brake = keys.KeyS || keys.ArrowDown ? 1 : 0;
    let jumpHeld = !!keys.Space;

    let grab = 0;
    if (keys.KeyJ || mouseGrab) grab = 1;
    else if (keys.KeyK) grab = 2;
    else if (keys.KeyL) grab = 3;
    else if (keys.KeyI) grab = 4;
    else if (keys.KeyU) grab = 5;

    input.pad = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
        if (!pad || !pad.connected) continue;
        input.pad = true;
        input.padId = pad.id;
        const b = (i) => !!pad.buttons[i]?.pressed;
        const [lx, ly] = stick(pad.axes[0] || 0, pad.axes[1] || 0);
        x += lx;
        z -= ly; // stick up is negative Y
        tuck = Math.max(tuck, pad.buttons[7]?.value || 0);
        brake = Math.max(brake, pad.buttons[6]?.value || 0);

        const a = b(0);
        if (a && !prevPadA) input.jumpPressed = true;
        if (!a && prevPadA) input.jumpReleased = true;
        prevPadA = a;
        jumpHeld = jumpHeld || a;

        if (!grab) {
            if (b(2)) grab = 1;
            else if (b(1)) grab = 2;
            else if (b(3)) grab = 3;
            else if (b(5)) grab = 4;
            else if (b(4)) grab = 5;
        }

        // D-pad up/down zooms the camera in and out.
        if (b(12)) input.zoomDelta -= dt * 1.4;
        if (b(13)) input.zoomDelta += dt * 1.4;

        const [rx, ry] = stick(pad.axes[2] || 0, pad.axes[3] || 0);
        input.lookX += rx * STICK_LOOK * dt;
        input.lookY += ry * STICK_LOOK * 0.6 * dt;

        // D-pad right switches night riding on and off.
        const dr = b(15);
        if (dr && !prevPadRight) input.nightPressed = true;
        prevPadRight = dr;

        const r3 = b(11);
        if (r3 && !prevPadR3) input.recenter = true;
        prevPadR3 = r3;
        break;
    }

    // Clamp to a unit disc so diagonals aren't faster.
    const len = Math.sqrt(x * x + z * z);
    if (len > 1) {
        x /= len;
        z /= len;
    }
    input.moveX = x;
    input.moveZ = z;
    input.moving = len > 0.001;
    input.tuck = tuck;
    input.brake = brake;
    input.jumpHeld = jumpHeld;
    input.grab = grab;
}

/** Clear per-frame accumulators. Called at the very end of the frame. */
export function endFrame() {
    input.lookX = 0;
    input.lookY = 0;
    input.zoomDelta = 0;
    input.nightPressed = false;
    input.spellPressed = 0;
    input.jumpPressed = false;
    input.jumpReleased = false;
    input.recenter = false;
}

export function isDown(code) {
    return !!keys[code];
}

/**
 * Rumble the first connected pad, if it can. Strong is the low-frequency
 * motor, weak the high one, both 0..1.
 */
export function rumble(strong, weak, ms) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
        const act = pad?.vibrationActuator;
        if (!act?.playEffect) continue;
        act.playEffect("dual-rumble", {
            duration: ms,
            strongMagnitude: Math.min(1, strong),
            weakMagnitude: Math.min(1, weak),
        }).catch(() => {});
        return;
    }
}
