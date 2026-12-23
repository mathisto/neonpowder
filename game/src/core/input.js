import { transferControl, initBindings, actionHeld, onAction, onFlush, flushHeld, getInputContext, getLastDevice, noteDevice, updatePadFamily, notifyBindings, rawDown, mouseBindingMatches, wheelBindingMatches, clearTransientBindings, cancelCapture, setBindingScheme, actionStrength, dispatchAction } from './bindings.js';
export { setInputContext, getInputContext } from './bindings.js';

/**
 * Raw input state. Everything lands in one mutable struct that systems poll —
 * no events fired into game code, no per-frame allocation.
 *
 * Advanced (see docs/research/rider-controls.md):
 *
 *   action            gamepad (standard mapping)     keyboard + mouse
 *   steer / spin      left stick X / LB and RB       A / D (or arrows)
 *   tuck / brake      RT / LT                        W / S on the snow
 *   flips             RT and LT in the air           W / S in the air
 *   jump              hold A to crouch, release      hold Space, release
 *   transfer          D-pad down on a rising wall    F
 *   grabs             X indy, B melon, Y method,     J indy, K melon, L method,
 *                     L3 nose, R3 tail               I nose, U tail
 *   look              right stick                    mouse (click to capture)
 *   hold the view     -                              hold right mouse button
 *   recenter view     right stick click              (automatic after 1.2 s)
 *
 * Advanced uses the left stick for steering and fore/aft weight.
 * Classic keeps stick rotations. Both keep the camera on the right stick.
 */
const SCHEME_KEY = "corduroy.padScheme.v1";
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
    /**
     * Lean on the snow for a manual, -1..1: + onto the front end (stick up,
     * Q), - onto the back (stick down, E). Kept apart from W/S, which tuck.
     */
    lean: 0,
    // Advanced separates steering from air tricks. Null falls back to
    // normal steering for Classic, keyboard, AI and scripted riders.
    airX: null,
    weight: 0,
    pressBalance: null,
    /**
     * Power carve, Advanced only: -1 or +1 while the stick and the bumper on
     * the same side are both held on the snow. A much tighter turn that bleeds
     * speed, for snapping between slalom gates.
     */
    powerCarve: 0,
    /** One frame: start (or restart) a timed run. R or D-pad left. */
    runPressed: false,
    /** Analog tuck and brake, 0..1 (triggers, or W / S). */
    tuck: 0,
    brake: 0,
    /** Jump button state and its edges this frame. */
    jumpHeld: false,
    jumpPressed: false,
    jumpReleased: false,
    cancelId: 0,
    transferPressed: false,
    /** Grab held this frame: 0 none, else a GRAB id (see GRABS). */
    grab: 0,
    /**
     * One frame each, a face button pressed: on the snow they fight (see
     * combat/combat.js). X or J swings, B or K shoves, Y or L throws a
     * snowball. In the air the same buttons are grabs.
     */
    attackPressed: false,
    shovePressed: false,
    throwPressed: false,
    /**
     * Right mouse held: mouse steering, as in World of Warcraft. Sideways
     * mouse motion carves (and spins in the air) instead of turning the view,
     * and the camera stays behind the rider.
     */
    holdView: false,
    /** The mouse steering stick, -1..1; springs back to center. */
    mouseSteer: 0,
    /**
     * Pad scheme: "classic" (SSX: the left stick spins and flips) or
     * "advanced" (bumpers spin, triggers lean into flips). Menu switches.
     */
    scheme: loadScheme(),
    /** One frame: the scheme was just switched. */
    schemeChanged: false,
    /**
     * Air rotation from buttons in Advanced: +1 spins
     * clockwise seen from above (RB), +1 flips forward (RT). Advanced only.
     */
    spinAxis: 0,
    flipAxis: 0,
    /** Right stick click this frame: swing the view back behind now. */
    recenter: false,
    /**
     * One frame: R3 (or C) pressed, to snap the camera back to its default
     * view behind the rider. In Advanced, R3 is the Tail grab in the air, so
     * main.js only acts on it on the snow there.
     */
    resetViewPressed: false,
    /**
     * Boost (features/boost): Shift held, and one frame when L3 is clicked.
     * The signature trick's buttons, held and the frame they go down: Shift,
     * both bumpers in Classic, L3 and R3 together in Advanced.
     */
    boostHeld: false,
    boostClick: false,
    signatureHeld: false,
    signaturePressed: false,
    /** A gamepad was read this frame (for on-screen hints). */
    pad: false,
    padConnected: false,
    lastDevice: "keyboard",
    surf: false, // unused: the rider is always on the board
    sprint: false,
    // Spells are gone; these stay so nothing that reads them breaks.
    spellPressed: 0,
    spellHeld2: false,
    locked: false,
    /** One frame: open or close the pause menu (Start/Menu/+, Escape, P). */
    menuPressed: false,
    /** This frame's menu press came from a pad's Start, not a key. */
    menuFromPad: false,
    /** One frame: the mouse capture was lost (Escape while captured). */
    lockLost: false,
};

/** Switch the pad scheme and remember it. */

export function setScheme(s) {
    if (!["classic", "advanced"].includes(s) || s === input.scheme) return;
    input.scheme = s;
    setBindingScheme(s);
    input.schemeChanged = true;
    flushInput();
    notifyBindings();
    try {
        localStorage.setItem(SCHEME_KEY, s);
    } catch {
        /* storage blocked */
    }
}

/**
 * Zero every gameplay control for this frame, for while the pause menu is
 * open. Edges are dropped too, so a press that closes the menu does not jump.
 */

export function suppressInput() {
    if (!wasSuppressed) flushHeld();
    wasSuppressed = true;
    clearGameplayState();
}

function clearGameplayState() {
    input.moveX = 0;
    input.moveZ = 0;
    input.moving = false;
    input.lookX = 0;
    input.lookY = 0;
    input.zoomDelta = 0;
    input.nightPressed = false;
    input.runPressed = false;
    input.lean = 0;
    input.airX = input.pressBalance = null;
    input.weight = 0;
    input.powerCarve = 0;
    input.tuck = 0;
    input.brake = 0;
    input.jumpHeld = false;
    input.jumpPressed = false;
    input.jumpReleased = false;
    input.transferPressed = false;
    input.grab = 0;
    input.spinAxis = 0;
    input.flipAxis = 0;
    input.recenter = false;
    input.resetViewPressed = false;
    input.mouseSteer = 0;
    input.attackPressed = false;
    input.shovePressed = false;
    input.throwPressed = false;
    input.boostHeld = false;
    input.boostClick = false;
    input.signatureHeld = false;
    input.signaturePressed = false;
}

/** Grab ids, in the order the HUD and the trick namer use them. */
export const GRABS = ["", "Indy", "Melon", "Method", "Nose", "Tail", "Stalefish", "Mute", "Japan", "Rocket"];

/**
 * Face-button chords: X, B and Y (J, K, L on the keyboard) are modifiers, so
 * two or three held together pick a different grab. Indexed by a bit mask:
 * 1 = X / J, 2 = B / K, 4 = Y / L. A one-button grab held for a few frames
 * before the second button lands is too short to be named (see trickName).
 */
const CHORD = [0, 1, 2, 6, 3, 7, 8, 9];
let padGate = false;
let wasSuppressed = false;
let pollContext = "ground";
const down = id => actionHeld(id, pollContext);

export function flushInput() {
    flushHeld();
}
onFlush(() => {
    padGate = true;
    clearGameplayState();
    input.holdView = false;
    input.mouseSteer = 0;
    input.cancelId++;
    sampledJump = pendingJump = false;
    prevPadR3 = prevPadRight = prevPadMenu = prevPadLeft = prevPadL3 = prevPadBack = prevSig = false;
    prevFace = 0;
    trigLean = 0;
    input.jumpHeld = input.jumpPressed = input.jumpReleased = false;
});

/** Per pad index: axes as first seen, and whether the pad has shown life. */
const padSeen = new Map();
let pendingJump = false, sampledJump = false;
let prevPadR3 = false;
let prevPadRight = false;
let prevPadMenu = false;
let prevPadLeft = false;
let prevPadL3 = false;
let prevPadBack = false;
let prevSig = false;

/** Face buttons (X/J, B/K, Y/L as bits 1, 2, 4) held last poll, for press edges. */
let prevFace = 0;

/** Advanced trigger lean, with hysteresis: +1 nose, -1 tail, 0 none. */
let trigLean = 0;

/** A trigger pulled past this is a manual; let back under LEAN_OFF to end it. */
const LEAN_ON = 0.92;
const LEAN_OFF = 0.8;

/** Advanced: tuck and brake reach full at this much trigger, below the manual zone. */
const TRIG_FULL = 0.75;
let lastPoll = 0;
const LOOK_SCALE = 0.0022;

/** Mouse steering: stick travel per pixel, and how fast it springs back (1/s). */
const MOUSE_STEER = 0.006;
const STEER_RETURN = 2.2;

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
    initBindings();
    onAction('overlay', () => onToggleOverlay?.());
    onAction('pause', () => {
        input.menuPressed = true;
    });
    onAction('night', () => {
        input.nightPressed = true;
    });
    onAction('run', () => {
        input.runPressed = true;
    });
    onAction('resetView', () => {
        input.resetViewPressed = true;
    });
    onAction('jump', () => {
        pendingJump = true;
    });
    onAction('transfer', () => { input.transferPressed = true; });
    onAction('holdView', () => {
        input.recenter = true;
    });
    // Any button on the canvas captures the mouse; that first press only
    // captures, it does not jump or steer.
    canvas.addEventListener("mousedown", (e) => {
        if (!input.locked && (e.button === 0 || e.button === 2)) canvas.requestPointerLock();
    });
    document.addEventListener("pointerlockchange", () => {
        const was = input.locked;
        input.locked = document.pointerLockElement === canvas;
        if (was && !input.locked) input.lockLost = true;
        if (!input.locked) flushInput();
    });
    document.addEventListener("mousemove", (e) => {
        if (!input.locked || ["capture", "menu"].includes(getInputContext())) return;
        if (e.movementX || e.movementY) noteDevice("keyboard");
        if (input.holdView) {
            // Steering: sideways motion pushes a virtual stick; the view
            // only pitches.
            input.mouseSteer = Math.max(-1, Math.min(1, input.mouseSteer + e.movementX * MOUSE_STEER));
        } else {
            input.lookX += e.movementX * LOOK_SCALE;
        }
        input.lookY += e.movementY * LOOK_SCALE;
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    document.addEventListener(
        "wheel",
        (e) => {
            // Zoom whenever the wheel is over the game, captured or not; the
            // panels (settings overlay) keep their own scrolling.
            if (["capture", "menu"].includes(getInputContext()) || (!input.locked && !(e.target instanceof HTMLCanvasElement))) return;
            const direction = e.deltaY < 0 ? -1 : 1;
            const inward = wheelBindingMatches("zoomIn", direction), outward = wheelBindingMatches("zoomOut", direction);
            if (!inward && !outward) return;
            noteDevice("keyboard");
            e.preventDefault();
            input.zoomDelta += Math.abs(e.deltaY) * 0.0016 * (outward ? 1 : -1);
        },
        { passive: false }
    );
    window.addEventListener("blur", flushInput);
}

/** Radial deadzone, rescaled so motion starts from zero at the edge. */

function stick(x, y) {
    const m = Math.hypot(x, y);
    if (m < DEADZONE) return [0, 0];
    const k = Math.min(1, (m - DEADZONE) / (1 - DEADZONE)) / m;
    return [x * k, y * k];
}

// A held carve can prewind a deliberate spin. Everything else must
// cross neutral per source, before summing opposite controls together.
const airKeys = new Set();
let blockMouse = false;
export function latchTricks(prewind) {
    airKeys.clear();
    for (const id of ['flipForward', 'flipBack', 'spinLeft', 'spinRight']) {
        if (!(prewind && id.startsWith('spin')) && actionHeld(id, 'air')) airKeys.add(id);
    }
    blockMouse = !prewind && input.holdView;
    for (const seen of padSeen.values()) {
        seen.blockX = !prewind && Math.abs(seen.x) >= 0.2;
        seen.blockY = Math.abs(seen.y) >= 0.2;
        seen.blockRT = seen.rt >= 0.2;
        seen.blockLT = seen.lt >= 0.2;
        seen.blockLB = !prewind && seen.buttons[4];
        seen.blockRB = !prewind && seen.buttons[5];
    }
}

/** Resolve keys and the gamepad into this frame's state. Call once per frame. */

export function pollInput(climbing = false) {
    const now = performance.now();
    const dt = lastPoll ? Math.min(0.1, (now - lastPoll) / 1000) : 0;
    lastPoll = now;
    pollContext = getInputContext();
    const air = pollContext === 'air';
    if (wasSuppressed && !['menu', 'capture'].includes(pollContext)) {
        // Closing a dialog with a held button must not charge a jump or
        // reopen the menu; wait for neutral once more before riding.
        flushHeld();
        wasSuppressed = false;
    }
    let riding = !['menu', 'capture'].includes(pollContext);
    for (const id of airKeys) if (!air || !down(id)) airKeys.delete(id);
    let x = air ? Number(down('spinRight') && !airKeys.has('spinRight')) - Number(down('spinLeft') && !airKeys.has('spinLeft'))
        : Number(down('turnRight')) - Number(down('turnLeft'));
    let z = air ? Number(down('flipForward') && !airKeys.has('flipForward')) - Number(down('flipBack') && !airKeys.has('flipBack'))
        : Number(down('tuck')) - Number(down('brake'));
    let tuck = down('tuck') ? 1 : 0;
    let brake = down('brake') ? 1 : 0;
    let jumpHeld = down('jump');
    input.holdView = down('holdView');
    if (down('zoomIn') && !rawDown('Wheel-1') && !rawDown('Wheel1'))input.zoomDelta -= dt * 1.4;
    if (down('zoomOut') && !rawDown('Wheel-1') && !rawDown('Wheel1'))input.zoomDelta += dt * 1.4;
    // Mouse steering springs back toward center, so a flick is a short carve
    // and a steady drag holds one.
    if (input.holdView) {
        input.mouseSteer *= Math.exp(-STEER_RETURN * dt);
        if (!air || Math.abs(input.mouseSteer) < 0.2) blockMouse = false;
        if (!blockMouse) x += input.mouseSteer;
        input.recenter = true;
    }
    let face = (down('attack') ? 1 : 0) | (down('shove') ? 2 : 0) | (down('throw') ? 4 : 0);
    let grab = 0, keyboardGrab = 0;
    const grabActions = ['grabIndy', 'grabMelon', 'grabMethod', 'grabNose', 'grabTail', 'grabStalefish', 'grabMute', 'grabJapan', 'grabRocket'];
    let grabStrength = 0;
    for (const i of [3, 4, 0, 1, 2, 5, 6, 7, 8]) {
        const strength = actionStrength(grabActions[i], pollContext);
        if (strength && strength >= grabStrength) {
            keyboardGrab = i + 1;
            grabStrength = strength;
        }
    }
    // Every connected pad is read and merged. Windows can list a silent
    // device (a dongle, a second driver for the same pad) ahead of the real
    // one, and reading only the first left the real pad ignored. A pad counts
    // once it has shown life: a button press, or an axis moved well away from
    // where it sat when first seen, so a device with a stuck axis cannot steer.
    const wasConnected = input.padConnected;
    let pl3 = false, pSig = false, pBack = false;
    let pa = false, pr3 = false, pRight = false, pMenu = false, pLeft = false, lookMag = 0;
    const adv = input.scheme === "advanced";
    let spinAxis = 0, flipAxis = 0, powerCarve = 0;
    if (!adv) trigLean = 0;
    let lx = 0, ly = 0, rx = 0, ry = 0, mag = 0;
    let livePad = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const connected = pads.filter(p => p?.connected);
    input.padConnected = connected.length > 0;
    // An idle second pad should neither steal the prompts nor be selected
    // as the active device. Preview the first connected layout until input.
    let labelPad = connected.find(p => p.id === input.padId) ?? connected[0];
    if (wasConnected && !input.padConnected) {
        flushInput();
        cancelCapture();
        riding = false;
    }
    for (const [index, seen] of padSeen) {
        if (connected.some(p => p.index === index)) continue;
        if (seen.live) {
            flushInput();
            cancelCapture();
            riding = false;
        }
        padSeen.delete(index);
    }
    if (padGate && connected.every(p => p.buttons.every(b => !b.pressed && b.value < 0.16) && (!padSeen.get(p.index)?.live || p.axes.every(v => Math.abs(v) < 0.2))))padGate = false;
    for (const pad of pads) {
        if (!pad || !pad.connected) continue;
        let seen = padSeen.get(pad.index);
        if (!seen || seen.id !== pad.id) {
            seen = { id: pad.id, axes: pad.axes.slice(), live: false, intentAxes: pad.axes.slice(), buttons: [] };
            padSeen.set(pad.index, seen);
        }
        const deliberateButton = pad.buttons.some((b, i) => b.pressed && !seen.buttons[i]);
        const deliberateAxis = pad.axes.some((v, i) => Math.abs(v) > 0.25 && Math.abs(v - (seen.intentAxes[i] ?? 0)) > 0.2);
        seen.buttons = pad.buttons.map(b => b.pressed);
        if (deliberateAxis)seen.intentAxes = pad.axes.slice();
        if (deliberateButton || deliberateAxis) {
            labelPad = pad;
            noteDevice('gamepad');
        }
        if (!seen.live) {
            const pressed = pad.buttons.some((bt) => bt.pressed);
            const moved = pad.axes.some((v, i) => Math.abs(v - (seen.axes[i] ?? 0)) > 0.35);
            if (!pressed && !moved) continue;
            seen.live = true;
        }
        if (padGate || pollContext === 'capture') continue;
        const b = (i) => !!pad.buttons[i]?.pressed;
        // Start is global: it must close a menu as well as open one. The
        // release gate still blocks the press that originally opened it.
        pMenu = pMenu || b(9);
        if (!riding) continue;
        livePad = true;
        pBack = pBack || b(8);
        // Sticks: the pad pushed furthest wins, rather than summing two.
        let [sx, sy] = stick(pad.axes[0] || 0, pad.axes[1] || 0);
        seen.x = sx;
        seen.y = sy;
        if (!air || Math.abs(sx) < 0.2) seen.blockX = false;
        if (!air || Math.abs(sy) < 0.2) seen.blockY = false;
        if (seen.blockX) sx = 0;
        if (seen.blockY) sy = 0;
        const m = Math.hypot(sx, sy);
        if (m > mag) {
            mag = m;
            lx = sx;
            ly = sy;
        }
        const [qx, qy] = stick(pad.axes[2] || 0, pad.axes[3] || 0);
        const q = Math.hypot(qx, qy);
        if (q > lookMag) {
            lookMag = q;
            rx = qx;
            ry = qy;
        }
        let rt = pad.buttons[7]?.value || 0, lt = pad.buttons[6]?.value || 0;
        seen.rt = rt;
        seen.lt = lt;
        if (!air || rt < 0.2) seen.blockRT = false;
        if (!air || lt < 0.2) seen.blockLT = false;
        if (!air || !b(4)) seen.blockLB = false;
        if (!air || !b(5)) seen.blockRB = false;
        const shift = transferControl === 'shift';
        if (lt < 0.2 && rt < 0.2) seen.shiftReady = true;
        if (shift && !climbing && Math.max(lt, rt) > 0.2) seen.shiftReady = false;
        if (shift && climbing && !air && seen.shiftReady && Math.min(lt, rt) > 0.8) {
            input.transferPressed = true;
            seen.shiftReady = false;
            seen.shiftHeld = true;
        }
        if (Math.max(lt, rt) < 0.2) seen.shiftHeld = false;
        if (seen.shiftHeld) lt = rt = 0;
        if (adv) {
            // Advanced: the triggers lean. Most of the pull tucks (RT) or
            // brakes (LT); squeezing all the way puts the board on the nose or
            // the tail. Stick Y balances the press.
            tuck = Math.max(tuck, Math.min(1, rt / TRIG_FULL));
            brake = Math.max(brake, Math.min(1, lt / TRIG_FULL));
            if (trigLean > 0 && rt < LEAN_OFF) trigLean = 0;
            if (trigLean < 0 && lt < LEAN_OFF) trigLean = 0;
            if (!trigLean) trigLean = rt > LEAN_ON ? 1 : lt > LEAN_ON ? -1 : 0;
            const [px] = stick(pad.axes[0] || 0, pad.axes[1] || 0);
            if (b(5) && px > 0.35) powerCarve = 1;
            else if (b(4) && px < -0.35) powerCarve = -1;
        } else {
            tuck = Math.max(tuck, rt);
            brake = Math.max(brake, lt);
        }
        pa = pa || b(0);
        pr3 = pr3 || b(11);
        pl3 = pl3 || b(10);
        pSig = pSig || (adv ? b(10) && b(11) : b(4) && b(5));
        pRight = pRight || b(15);
        pLeft = pLeft || b(14);
        if (adv) {
            // Bumpers spin, triggers lean: forward (RT) is a front flip in the
            // air and a tuck on the snow, back (LT) a backflip and a brake.
            spinAxis += (b(5) && !seen.blockRB ? 1 : 0) - (b(4) && !seen.blockLB ? 1 : 0);
            flipAxis += (seen.blockRT ? 0 : rt) - (seen.blockLT ? 0 : lt);
        }
        face |= (b(2) ? 1 : 0) | (b(1) ? 2 : 0) | (b(3) ? 4 : 0);
        if (!grab) {
            // Nose and Tail sit on the bumpers in Classic; Advanced needs the
            // bumpers for spin, so they move to the stick clicks, L3 and R3.
            if (adv ? b(10) : b(5)) grab = 4;
            else if (adv ? b(11) : b(4)) grab = 5;
        }
        // Only a fresh press on the ascent claims zoom until release.
        // The optional two-trigger weight shift needs both triggers fresh.
        const dir = transferControl === 'up' ? 12 : 13;
        const transfer = !shift && b(dir);
        if (transfer && !seen.transfer && climbing && !air) {
            input.transferPressed = true;
            seen.claimed = true;
        }
        seen.transfer = transfer;
        if (!transfer) seen.claimed = false;
        if (b(12) && !(seen.claimed && !shift && dir === 12)) input.zoomDelta -= dt * 1.4;
        if (b(13) && !(seen.claimed && !shift && dir === 13)) input.zoomDelta += dt * 1.4;
    }
    // Preserve X for rail balance even when the board is off the snow.
    // Rotations use the keyboard/mouse contribution alone in Advanced.
    input.airX = adv && lx ? x : null;
    input.weight = adv && ly ? -ly : 0;
    x += lx;
    if (!adv) z -= ly;
    // stick up is negative Y
    input.lookX += rx * STICK_LOOK * dt;
    input.lookY += ry * STICK_LOOK * 0.6 * dt;
    // One logical button across every device. A short key/mouse tap can
    // begin and end between polls. A second source never ends a held jump.
    jumpHeld ||= pa;
    input.jumpPressed = !sampledJump && (jumpHeld || pendingJump);
    input.jumpReleased = !jumpHeld && (sampledJump || pendingJump);
    sampledJump = jumpHeld;
    input.filteredAir = air && (livePad || airKeys.size > 0 || blockMouse);
    pendingJump = false;
    // D-pad right switches night riding on and off.
    if (pRight && !prevPadRight) input.nightPressed = true;
    prevPadRight = pRight;
    // R3 recenters the view in Classic; Advanced uses it for the Tail grab.
    if (pr3 && !prevPadR3 && !adv) input.recenter = true;
    if (pr3 && !prevPadR3) input.resetViewPressed = true;
    prevPadR3 = pr3;
    if (pLeft && !prevPadLeft) input.runPressed = true;
    prevPadLeft = pLeft;
    input.boostHeld = down('boost');
    input.boostClick = pl3 && !prevPadL3;
    prevPadL3 = pl3;
    input.signatureHeld = down('signature') || pSig;
    input.signaturePressed = input.signatureHeld && !prevSig;
    prevSig = input.signatureHeld;
    // A trigger lean latches until its trigger is let go; with no live pad
    // (unplugged mid-squeeze) nothing would ever let it go.
    if (!livePad) trigLean = 0;
    // Lean for manuals: Q and E; on a pad, the stick's Y on the snow in
    // Classic, or a full trigger squeeze in Advanced.
    let lean = (down('manualNose') ? 1 : 0) - (down('manualTail') ? 1 : 0);
    if (adv) {
        if (trigLean) lean = trigLean;
    } else if (Math.abs(ly) > Math.abs(lean)) {
        lean = -ly;
    }
    input.lean = lean;
    input.pressBalance = adv && trigLean ? input.weight
        : down('manualNose') || down('manualTail') ? Number(down('tuck')) - Number(down('brake')) : null;
    input.powerCarve = powerCarve;
    // Start / Menu / + opens the pause menu (the scheme switch lives there).
    if (pMenu && !prevPadMenu) {
        input.menuPressed = true;
        input.menuFromPad = true;
    }
    prevPadMenu = pMenu;
    if (pBack && !prevPadBack) dispatchAction('nextTrack', { device: 'gamepad' });
    prevPadBack = pBack;
    input.spinAxis = Math.max(-1, Math.min(1, spinAxis));
    input.flipAxis = Math.max(-1, Math.min(1, flipAxis));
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
    // A face-button grab (or chord) wins over the nose and tail grabs.
    input.grab = keyboardGrab || (face ? CHORD[face] : grab);
    const pressed = face & ~prevFace;
    prevFace = face;
    input.attackPressed = !!(pressed & 1);
    input.shovePressed = !!(pressed & 2);
    input.throwPressed = !!(pressed & 4);
    if (input.padId !== labelPad?.id) {
        input.padId = labelPad?.id;
        updatePadFamily(input.padId);
    }
    input.lastDevice = getLastDevice();
    input.pad = input.padConnected && input.lastDevice === 'gamepad';
    if (!riding)suppressInput();
}

/** Clear per-frame accumulators. Called at the very end of the frame. */

export function endFrame() {
    clearTransientBindings();
    input.transferPressed = false;
    input.resetViewPressed = false;
    input.lookX = 0;
    input.lookY = 0;
    input.zoomDelta = 0;
    input.nightPressed = false;
    input.schemeChanged = false;
    input.runPressed = false;
    input.spellPressed = 0;
    input.jumpPressed = false;
    input.jumpReleased = false;
    input.recenter = false;
    input.menuPressed = false;
    input.menuFromPad = false;
    input.lockLost = false;
}

export function isDown(code) {
    return rawDown(code);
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
        }).catch(() => {
        });
        return;
    }
}

function loadScheme() {
    try {
        return localStorage.getItem(SCHEME_KEY) === "classic" ? "classic" : "advanced";
    } catch {
        return "advanced";
    }
}
