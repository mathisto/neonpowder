import { execFileSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
const handlers = new Map();
const listen = (type, fn) => {
    if (!handlers.has(type)) handlers.set(type, []);
    handlers.get(type).push(fn);
};
let menu = false;
globalThis.HTMLCanvasElement = class {
};
globalThis.window = { addEventListener: listen };
globalThis.document = { addEventListener: listen, querySelector: () => menu ? {} : null, pointerLockElement: null };
let pads = [];
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
const i = await import('./input.js');
const b = await import('./bindings.js');
i.initInput({ addEventListener() {
} });

function fire(type, code, extra = {}) {
    const e = { code, repeat: false, preventDefault() {
    }, stopImmediatePropagation() {
    }, ...extra };
    for (const fn of handlers.get(type) ?? []) fn(e);
}

function poll() {
    i.pollInput();
    return i.input;
}

function releaseAll() {
    fire('blur');
    pads = [];
    menu = false;
    b.setInputContext('ground');
    i.endFrame();
    i.pollInput();
    i.endFrame();
    i.pollInput();
    i.endFrame();
}

test('keyboard remaps affect actual movement and action edges independently in air', () => {
    releaseAll();
    fire('keydown', 'KeyA');
    assert.equal(poll().moveX, -1);
    fire('keyup', 'KeyA');
    b.setBinding('turnLeft', 0, 'KeyZ');
    fire('keydown', 'KeyA');
    assert.equal(poll().moveX, 0);
    fire('keyup', 'KeyA');
    fire('keydown', 'KeyZ');
    assert.equal(poll().moveX, -1);
    fire('keyup', 'KeyZ');
    b.setInputContext('air');
    fire('keydown', 'KeyA');
    assert.equal(poll().moveX, -1);
    fire('keyup', 'KeyA');
    fire('keydown', 'KeyJ');
    fire('keydown', 'KeyK');
    assert.equal(poll().grab, 6);
    fire('keyup', 'KeyJ');
    fire('keyup', 'KeyK');
    b.resetBindings();
    releaseAll();
});

test('capture and menu flush held keys without jumping on resume', () => {
    releaseAll();
    fire('keydown', 'Space');
    assert.equal(poll().jumpHeld, true);
    b.startCapture('jump', 0);
    assert.equal(i.input.jumpHeld, false);
    fire('keyup', 'Space');
    fire('keydown', 'KeyM');
    fire('keyup', 'KeyM');
    assert.equal(poll().jumpHeld, false);
    fire('keydown', 'Space');
    poll();
    menu = true;
    poll();
    menu = false;
    assert.equal(poll().jumpHeld, false);
    fire('keyup', 'Space');
    fire('keydown', 'Space');
    assert.equal(poll().jumpPressed, true);
    fire('keyup', 'Space');
    releaseAll();
});

test('pad connection is separate from deliberate device choice and menu release gate', () => {
    releaseAll();
    const pad = { index: 0, id: 'test pad', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
    pads = [pad];
    poll();
    assert.equal(i.input.padConnected, true);
    assert.equal(i.input.lastDevice, 'keyboard');
    pad.buttons[0] = { pressed: true, value: 1 };
    assert.equal(poll().lastDevice, 'gamepad');
    assert.equal(i.input.jumpHeld, true);
    fire('keydown', 'KeyW');
    assert.equal(poll().lastDevice, 'keyboard');
    assert.equal(poll().lastDevice, 'keyboard');
    fire('keyup', 'KeyW');
    i.suppressInput();
    assert.equal(poll().jumpHeld, false);
    pad.buttons[0] = { pressed: false, value: 0 };
    poll();
    pad.buttons[0] = { pressed: true, value: 1 };
    assert.equal(poll().jumpPressed, true);
    pads = [];
    assert.equal(poll().jumpHeld, false);
    assert.equal(i.input.jumpReleased, false);
    releaseAll();
});

test('Advanced and Classic preserve trigger and manual controls', () => {
    releaseAll();
    const pad = { index: 1, id: 'triggers', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
    pads = [pad];
    poll();
    pad.buttons[7] = { pressed: true, value: .95 };
    poll();
    assert.equal(i.input.tuck, 1);
    assert.equal(i.input.lean, 1);
    pad.buttons[7] = { pressed: true, value: .85 };
    poll();
    assert.equal(i.input.lean, 1);
    pad.buttons[7] = { pressed: true, value: .7 };
    poll();
    assert.equal(i.input.lean, 0);
    pad.buttons[7] = { pressed: false, value: 0 };
    i.setScheme('classic');
    assert.equal(b.bindingLabel('signature', { device: 'gamepad' }), 'LB + RB');
    poll();
    pad.axes[1] = -.7;
    poll();
    assert.ok(i.input.lean > 0);
    pad.buttons[7] = { pressed: true, value: .5 };
    poll();
    assert.equal(i.input.tuck, .5);
    releaseAll();
    i.setScheme('advanced');
});

test('Advanced isolates weight from rotation while Classic keeps stick tricks', () => {
    releaseAll();
    i.setScheme('advanced');
    const pad = { index: 2, id: 'weight', connected: true, axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
    pads = [pad];
    poll();
    pad.buttons[7] = { pressed: true, value: 1 };
    pad.axes[1] = -1;
    poll();
    assert.equal(i.input.lean, 1);
    assert.equal(i.input.pressBalance, 1);
    pad.axes[1] = 1;
    assert.equal(poll().pressBalance, -1);
    i.latchTricks(false);
    b.setInputContext('air');
    pad.axes[1] = 0;
    assert.equal(poll().flipAxis, 0);
    pad.buttons[7] = { pressed: false, value: 0 };
    poll();
    pad.axes[0] = pad.axes[1] = 0.7;
    poll();
    assert.ok(i.input.weight < -0.5);
    assert.equal((i.input.airX ?? i.input.moveX) + i.input.spinAxis, 0);
    assert.equal(i.input.moveZ + i.input.flipAxis, 0);
    pad.buttons[7] = { pressed: true, value: 1 };
    pad.buttons[5] = { pressed: true, value: 1 };
    poll();
    assert.equal(i.input.spinAxis, 1);
    assert.equal(i.input.flipAxis, 1);
    releaseAll();
    i.setScheme('classic');
    pad.axes.fill(0);
    pad.buttons.forEach(b => { b.pressed = false; b.value = 0; });
    pads = [pad];
    poll();
    b.setInputContext('air');
    pad.axes[0] = pad.axes[1] = 0.7;
    poll();
    assert.equal(i.input.airX, null);
    assert.ok(i.input.moveX > 0.5 && i.input.moveZ < -0.5);
    assert.equal(i.input.weight, 0);
    releaseAll();
    i.setScheme('advanced');
});

test('modifier, mouse and wheel remaps dispatch and global menu actions remain available', () => {
    releaseAll();
    b.setBinding('mute', 0, { type: 'key', codes: ['ControlLeft', 'KeyJ'] });
    let muted = 0;
    const stop = b.onAction('mute', () => muted++);
    fire('keydown', 'ControlLeft', { ctrlKey: true });
    fire('keydown', 'KeyJ', { ctrlKey: true });
    poll();
    assert.equal(muted, 1);
    assert.equal(i.input.attackPressed, false);
    fire('keyup', 'KeyJ');
    fire('keyup', 'ControlLeft');
    stop();
    document.pointerLockElement = {};
    b.setBinding('turnLeft', 0, { type: 'mouse', button: 1 });
    fire('mousedown', undefined, { button: 1 });
    assert.equal(poll().moveX, -1);
    fire('mouseup', undefined, { button: 1 });
    assert.equal(poll().moveX, 0);
    b.setBinding('turnLeft', 0, { type: 'wheel', direction: 1 }, { resolve: 'replace' });
    fire('wheel', undefined, { deltaY: 120 });
    assert.equal(poll().moveX, -1);
    i.endFrame();
    assert.equal(poll().moveX, 0);
    document.pointerLockElement = null;
    b.setBinding('pause', 0, 'KeyG');
    menu = true;
    fire('keydown', 'KeyG');
    assert.equal(i.input.menuPressed, true);
    fire('keyup', 'KeyG');
    b.resetBindings();
    releaseAll();
});

test('more specific customized grab chord wins over a remaining single-key grab', () => {
    releaseAll();
    b.setInputContext('air');
    assert.equal(b.setBinding('grabIndy', 0, { type: 'key', codes: ['KeyJ', 'KeyK'] }, { resolve: 'replace' }).ok, true);
    fire('keydown', 'KeyJ');
    fire('keydown', 'KeyK');
    assert.equal(poll().grab, 1);
    fire('keyup', 'KeyJ');
    fire('keyup', 'KeyK');
    b.resetBindings();
    releaseAll();
});

test('slow deliberate stick movement changes device and live-pad removal clears manual with a dongle present', () => {
    releaseAll();
    const pad = { index: 2, id: 'slow', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
    const inert = { ...pad, index: 3, id: 'inert', axes: [0, 0, 0, 0] };
    pads = [pad, inert];
    poll();
    fire('keydown', 'KeyW');
    fire('keyup', 'KeyW');
    for (let v = .05; v < .5; v += .05) {
        pad.axes[0] = v;
        poll();
    }
    assert.equal(i.input.lastDevice, 'gamepad');
    pad.axes[0] = 0;
    pad.buttons[7] = { pressed: true, value: .95 };
    poll();
    assert.equal(i.input.lean, 1);
    pads = [inert];
    assert.equal(poll().lean, 0);
    releaseAll();
});

test('stored Classic restores both input behavior and binding labels on a fresh module graph', () => {
    const script = `globalThis.localStorage={getItem:key=>key==='corduroy.padScheme.v1'?'classic':null};const i=await import(${JSON.stringify(new URL('./input.js', import.meta.url).href)});const b=await import(${JSON.stringify(new URL('./bindings.js', import.meta.url).href)});console.log(i.input.scheme+'|'+b.bindingLabel('signature',{device:'gamepad'}));`;
    assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' }).trim(), 'classic|LB + RB');
});

test('Start resumes an actual menu context after release without reopening from a held press', () => {
    releaseAll();
    const pad = { index: 4, id: 'menu-pad', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
    pads = [pad];
    poll();
    pad.buttons[9] = { pressed: true, value: 1 };
    poll();
    assert.equal(i.input.menuPressed, true);
    assert.equal(i.input.menuFromPad, true);
    i.endFrame();
    menu = true;
    poll();
    assert.equal(i.input.menuPressed, false);
    i.endFrame();
    pad.buttons[9] = { pressed: false, value: 0 };
    poll();
    i.endFrame();
    poll();
    i.endFrame();
    pad.buttons[9] = { pressed: true, value: 1 };
    poll();
    assert.equal(i.input.menuPressed, true);
    assert.equal(i.input.menuFromPad, true);
    i.endFrame();
    menu = false;
    poll();
    assert.equal(i.input.menuPressed, false);
    poll();
    assert.equal(i.input.menuPressed, false);
    pad.buttons[9] = { pressed: false, value: 0 };
    poll();
    i.endFrame();
    releaseAll();
});

test('View uses central nextTrack action behind an inert pad and respects capture/menu release gates', () => {
    releaseAll();
    const inert = { index: 5, id: 'inert-first', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
    const pad = { ...inert, index: 6, id: 'music-pad', buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
    pads = [inert, pad];
    poll();
    let tracks = 0;
    const stop = b.onAction('nextTrack', () => tracks++);
    pad.buttons[8] = { pressed: true, value: 1 };
    poll();
    assert.equal(tracks, 1);
    poll();
    assert.equal(tracks, 1);
    pad.buttons[8] = { pressed: false, value: 0 };
    poll();
    b.startCapture('jump', 0);
    pad.buttons[8] = { pressed: true, value: 1 };
    poll();
    assert.equal(tracks, 1);
    b.cancelCapture();
    poll();
    assert.equal(tracks, 1);
    pad.buttons[8] = { pressed: false, value: 0 };
    poll();
    pad.buttons[8] = { pressed: true, value: 1 };
    poll();
    assert.equal(tracks, 2);
    menu = true;
    poll();
    pad.buttons[8] = { pressed: false, value: 0 };
    poll();
    pad.buttons[8] = { pressed: true, value: 1 };
    poll();
    assert.equal(tracks, 2);
    menu = false;
    poll();
    assert.equal(tracks, 2);
    pad.buttons[8] = { pressed: false, value: 0 };
    poll();
    pad.buttons[8] = { pressed: true, value: 1 };
    poll();
    assert.equal(tracks, 3);
    pad.buttons[8] = { pressed: false, value: 0 };
    stop();
    releaseAll();
});

test('merged jump edges survive overlapping pads, mouse, keyboard and fast taps', () => {
    releaseAll();
    const makePad = index => ({ index, id: 'pad' + index, connected: true, axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) });
    pads = [makePad(0), makePad(1)];
    const edge = (held, pressed, released) => {
        const a = poll();
        assert.deepEqual([a.jumpHeld, a.jumpPressed, a.jumpReleased], [held, pressed, released]);
        i.endFrame();
    };
    edge(false, false, false);
    pads[0].buttons[0].pressed = true;
    edge(true, true, false);
    for (let n = 0; n < 180; n++) edge(true, false, false);
    fire('keydown', 'KeyW');
    fire('keyup', 'KeyW');
    edge(true, false, false);
    pads[1].buttons[0].pressed = true;
    fire('keydown', 'Space');
    edge(true, false, false);
    pads[0].buttons[0].pressed = false;
    edge(true, false, false);
    document.pointerLockElement = {};
    fire('mousedown', '', { button: 0 });
    fire('keyup', 'Space');
    edge(true, false, false);
    pads[1].buttons[0].pressed = false;
    edge(true, false, false);
    fire('mouseup', '', { button: 0 });
    edge(false, false, true);
    fire('mousedown', '', { button: 0 });
    fire('mouseup', '', { button: 0 });
    edge(false, true, true);
    document.pointerLockElement = null;
    fire('keydown', 'Space');
    fire('keyup', 'Space');
    edge(false, true, true);
    edge(false, false, false);
    releaseAll();
});

test('transfer supports keyboard rebinding and fresh wall presses in either controller preset', () => {
    for (const scheme of ['classic', 'advanced']) {
        i.setScheme(scheme);
        releaseAll();
        const pad = { index: 7, id: 'pipe', connected: true, axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
        pads = [pad];
        poll();
        pad.buttons[13].pressed = true;
        poll();
        assert.equal(i.input.transferPressed, false);
        i.pollInput(true);
        assert.equal(i.input.transferPressed, false);
        pad.buttons[13].pressed = false;
        i.pollInput(true);
        i.endFrame();
        pad.buttons[13].pressed = true;
        i.pollInput(true);
        assert.equal(i.input.transferPressed, true);
        assert.equal(i.input.zoomDelta, 0);
        i.endFrame();
        i.pollInput(true);
        assert.equal(i.input.transferPressed, false);
        releaseAll();
    }
    b.setBinding('transfer', 0, 'KeyG');
    fire('keydown', 'KeyG');
    assert.ok(poll().transferPressed);
    fire('keyup', 'KeyG');
    b.resetBindings();
    releaseAll();
});

test('controller artwork follows deliberate input, disconnects and manual override in menus', () => {
    releaseAll();
    menu = true;
    const pad = (index, id) => ({ index, id, connected: true, axes: [0, 0, 0, 0], buttons: [{ pressed: false, value: 0 }] });
    const xbox = pad(0, 'Xbox Wireless Controller'), sony = pad(1, 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)');
    pads = [xbox, sony];
    poll();
    assert.equal(b.getGlyphFamily(), 'xbox');

    sony.buttons[0] = { pressed: true, value: 1 };
    poll();
    assert.equal(b.getGlyphFamily(), 'playstation');
    assert.equal(b.bindingLabel('jump'), 'Cross');
    b.setGlyphPreference('nintendo');
    assert.equal(b.bindingLabel('jump'), 'B');
    pads = [xbox];
    poll();
    assert.equal(b.getGlyphFamily(), 'nintendo');
    b.setGlyphPreference('auto');
    assert.equal(b.getGlyphFamily(), 'xbox');
    releaseAll();
    assert.equal(b.getGlyphFamily(), 'generic');
});
