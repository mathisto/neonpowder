import test from 'node:test';
import assert from 'node:assert/strict';
import { BindingStore, ACTIONS, formatBinding } from './bindings.js';
let captureHandlers;
const key = c => ({ type: 'key', codes: [c] });

test('defaults retain contextual sharing and chord grabs', () => {
    const s = new BindingStore();
    assert.equal(s.conflicts('spinLeft', key('KeyA')).length, 0);
    assert.equal(s.conflicts('grabRocket', { type: 'key', codes: ['KeyJ', 'KeyK', 'KeyL'] }).length, 0);
    assert.deepEqual(s.get('jump'), [key('Space'), { type: 'mouse', button: 0 }]);
    assert.deepEqual(s.get('transfer'), [key('KeyF'), null]);
    assert.equal(ACTIONS.length, 37);
});

test('conflicts cancel without mutation, replace clears and swap preserves bindings', () => {
    const s = new BindingStore();
    assert.equal(s.set('turnLeft', 0, 'KeyD').ok, false);
    assert.deepEqual(s.get('turnLeft')[0], key('KeyA'));
    assert.equal(s.set('turnLeft', 0, 'KeyD', { resolve: 'swap' }).ok, true);
    assert.deepEqual(s.get('turnRight')[0], key('KeyA'));
    assert.equal(s.set('turnLeft', 0, 'KeyW', { resolve: 'replace' }).ok, true);
    assert.equal(s.get('tuck')[0], null);
    assert.equal(s.set('turnLeft', 0, null).ok, true);
    assert.equal(s.get('turnLeft')[0], null);
});

test('persistence handles invalid storage and validates each action independently', () => {
    let saved;
    const storage = { getItem: () => saved, setItem: (k, v) => {
        saved = v;
    } };
    const s = new BindingStore(storage);
    s.set('jump', 0, 'KeyZ');
    assert.deepEqual(new BindingStore(storage).get('jump')[0], key('KeyZ'));
    saved = JSON.stringify({ version: 1, bindings: { jump: [{ type: 'key', codes: ['<script>'] }, null], night: [key('KeyB'), null] } });
    const loaded = new BindingStore(storage);
    assert.deepEqual(loaded.get('jump')[0], key('Space'));
    assert.deepEqual(loaded.get('night')[0], key('KeyB'));
    saved = '{broken';
    assert.doesNotThrow(() => new BindingStore(storage));
});

test('binding validation rejects malformed values and global conflicts', () => {
    const s = new BindingStore();
    assert.equal(s.set('jump', 0, { type: 'mouse', button: 99 }).ok, false);
    assert.equal(s.set('missing', 0, 'KeyZ').ok, false);
    assert.equal(s.set('jump', 3, 'KeyZ').ok, false);
    assert.ok(s.conflicts('jump', 'Escape').some(c => c.actionId === 'pause'));
    assert.equal(formatBinding({ type: 'key', codes: ['KeyJ', 'KeyK'] }), 'J + K');
});

test('capture suppresses global shortcuts, collects chords, and requires held release', async() => {
    const handlers = {};
    captureHandlers = handlers;
    globalThis.window = { addEventListener: (type, fn) => (handlers[type] ??= []).push(fn) };
    globalThis.document = { querySelector: () => null };
    const b = await import('./bindings.js');
    b.initBindings();
    let calls = 0, candidate;
    b.onAction('mute', () => calls++);
    const fire = (type, code, extra = {}) => {
        const e = { code, repeat: false, preventDefault() {
        }, stopImmediatePropagation() {
        }, ...extra };
        for (const fn of handlers[type] ?? [])fn(e);
    };
    fire('keydown', 'KeyM');
    assert.equal(calls, 1);
    b.startCapture('jump', 0, { onCaptured: v => candidate = v });
    fire('keydown', 'KeyN');
    assert.equal(b.getCapture().phase, 'armed');
    fire('keyup', 'KeyN');
    fire('keyup', 'KeyM');
    fire('keydown', 'KeyJ');
    fire('keydown', 'KeyK');
    fire('keyup', 'KeyK');
    assert.deepEqual(candidate, { type: 'key', codes: ['KeyJ', 'KeyK'] });
    assert.equal(b.getInputContext(), 'capture');
    assert.equal(b.actionHeld('grabIndy'), false);
    fire('keyup', 'KeyJ');
    assert.equal(b.getInputContext(), 'ground');
    b.startCapture('mute', 0, { onCaptured: v => candidate = v });
    fire('keydown', 'KeyM');
    fire('keyup', 'KeyM');
    assert.equal(calls, 1);
    assert.deepEqual(candidate, key('KeyM'));
    b.startCapture('jump', 1, { onCaptured: v => candidate = v });
    fire('mousedown', undefined, { button: 2 });
    fire('mouseup', undefined, { button: 2 });
    assert.deepEqual(candidate, { type: 'mouse', button: 2 });
});

test('atomic undo and per-action reset do not silently introduce conflicts', async () => {
    const b = await import('./bindings.js');
    b.resetBindings();
    b.setBinding('turnLeft', 0, 'KeyZ');
    b.setBinding('turnRight', 0, 'KeyA');
    const rejected = b.resetAction('turnLeft');
    assert.equal(rejected.ok, false);
    assert.deepEqual(b.getBindings('turnLeft')[0], key('KeyZ'));
    assert.equal(b.resetAction('turnLeft', { resolve: 'replace' }).ok, true);
    assert.equal(b.getBindings('turnRight')[0], null);
    assert.equal(b.undoBindings(), true);
    assert.deepEqual(b.getBindings('turnRight')[0], key('KeyA'));
    b.resetBindings();
    assert.equal(b.formatBinding({ type: 'pad', label: 'A / Cross' }, { glyphFamily: 'generic' }), 'Button 1');
    assert.equal(b.formatBinding({ type: 'pad', label: 'X / Square' }, { glyphFamily: 'nintendo' }), 'Y');
});

test('blur releases a completed chord capture gate so a pad can resume', async() => {
    const b = await import('./bindings.js');
    const fire = (type, code) => {
        const event = { code, preventDefault() {
        }, stopImmediatePropagation() {
        } };
        for (const fn of captureHandlers[type] ?? [])fn(event);
    };
    b.startCapture('jump', 0);
    fire('keydown', 'KeyJ');
    fire('keydown', 'KeyK');
    fire('keyup', 'KeyK');
    assert.equal(b.getCapture().phase, 'release');
    fire('blur');
    assert.equal(b.getCapture().phase, 'idle');
    assert.equal(b.getInputContext(), 'ground');
});

test('gamepad names work across browser IDs without guessing ambiguous controllers', async () => {
    const { detectPadFamily, formatPadLabel } = await import('./bindings.js');
    for (const [family, ids] of Object.entries({
        xbox: ['Xbox One', 'XInput STANDARD GAMEPAD', '045e-0b13-Controller'],
        nintendo: ['Nintendo Switch Pro Controller', 'Joy-Con (L)', '057e-2009-Pro Controller'],
        playstation: ['DualSense Wireless Controller', 'DUALSHOCK 4', '054c-09cc-Wireless Controller'],
        generic: ['', 'Wireless Controller', 'USB Gamepad (Vendor: 1234 Product: 054c)'],
    })) for (const id of ids) assert.equal(detectPadFamily(id), family, id);
    assert.equal(formatPadLabel('X + B + Y / Square + Circle + Triangle', 'playstation'), 'Square + Circle + Triangle');
    assert.equal(formatPadLabel('LT + RT', 'nintendo'), 'ZL + ZR');
    assert.equal(formatPadLabel('Menu / Start', 'nintendo'), 'Plus');
    assert.equal(formatPadLabel('View / Back', 'playstation'), 'Share');
});
