import { ACTIONS, ACTION_BY_ID } from './actions.js';
export { ACTIONS, ACTION_BY_ID } from './actions.js';
const STORAGE_KEY = 'corduroy.bindings.v1';
const clone = b => b ? b.type === 'key' ? { type: 'key', codes: [...b.codes] } : { ...b } : null;

function normalize(b) {
    if (typeof b === 'string') b = { type: 'key', codes: [b] };
    if (b === null) return null;
    if (!b || typeof b !== 'object') throw Error('Invalid binding');
    if (b.type === 'key' && Array.isArray(b.codes) && b.codes.length > 0 && b.codes.length <= 3 && b.codes.every(c => typeof c === 'string' && /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|F([1-9]|1[0-2])|Space|Escape|Backquote|Shift(Left|Right)|Control(Left|Right)|Alt(Left|Right)|Tab|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Numpad[A-Za-z0-9]+)$/.test(c))) return { type: 'key', codes: [...new Set(b.codes)].sort() };
    if (b.type === 'mouse' && Number.isInteger(b.button) && b.button >= 0 && b.button <= 4) return { type: 'mouse', button: b.button };
    if (b.type === 'wheel' && (b.direction === 1 || b.direction === -1)) return { type: 'wheel', direction: b.direction };
    throw Error('Invalid binding');
}
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const overlaps = (a, b) => a.contexts.includes('global') || b.contexts.includes('global') || a.contexts.some(c => b.contexts.includes(c));

function collides(a, b) {
    if (!a || !b || a.type !== b.type) return false;
    if (a.type === 'key') {
        const modifiers = codes => ['Control', 'Alt'].filter(prefix => codes.some(code => code.startsWith(prefix))).join(',');
        if (modifiers(a.codes) !== modifiers(b.codes)) return false;
        return a.codes.every(c => b.codes.includes(c)) || b.codes.every(c => a.codes.includes(c));
    }
    return equal(a, b);
}

export class BindingStore {
    constructor(storage) {
        this.storage = storage;
        this.listeners = new Set();
        this.reset(false);
        try {
            const data = JSON.parse(storage?.getItem(STORAGE_KEY));
            if (data?.version === 1 && data.bindings && typeof data.bindings === 'object') for (const a of ACTIONS) {
                const slots = data.bindings[a.id];
                if (Array.isArray(slots) && slots.length === 2) {
                    try {
                        this.bindings[a.id] = slots.map(normalize);
                    } catch {
                        /* invalid action stays default */
                    }
                }
            }
            // A saved layout may already use F from before transfer existed.
            if (data?.bindings && !data.bindings.transfer && this.conflicts('transfer', 'KeyF').length) {
                this.bindings.transfer[0] = null;
            }
        } catch {
            /* unavailable or corrupt storage */
        }
    }
    emit() {
        for (const fn of this.listeners)fn();
    }
    save() {
        try {
            this.storage?.setItem(STORAGE_KEY, JSON.stringify({ version: 1, bindings: this.bindings }));
        } catch {
        }
        this.emit();
    }
    reset(save = true) {
        this.bindings = Object.fromEntries(ACTIONS.map(a => [a.id, a.defaultKeys.map(normalize)]));
        if (save) this.save();
    }
    get(id) {
        return (this.bindings[id] ?? [null, null]).map(clone);
    }
    conflicts(id, binding, slot = 0) {
        const a = ACTION_BY_ID[id];
        if (!a) return [];
        const b = normalize(binding);
        const found = [];
        for (const other of ACTIONS) {
            if (!overlaps(a, other)) continue;
            this.bindings[other.id].forEach((v, i) => {
                if (other.id === id && i === slot) return;
                if (a.family && a.family === other.family && (a.family === 'boost' || b?.type === 'key' && v?.type === 'key' && !equal(b, v))) return;
                if (collides(b, v))found.push({ actionId: other.id, slot: i, binding: clone(v) });
            });
        }
        return found;
    }
    set(id, slot, binding, { resolve = 'cancel' } = {}) {
        if (!ACTION_BY_ID[id] || ![0, 1].includes(slot)) return { ok: false, conflicts: [], error: 'Unknown action or slot' };
        let b;
        try {
            b = normalize(binding);
        } catch {
            return { ok: false, conflicts: [], error: 'Invalid binding' };
        }
        const conflicts = this.conflicts(id, b, slot);
        if (conflicts.length && resolve === 'cancel') return { ok: false, conflicts };
        if (conflicts.length && resolve === 'swap') {
            if (conflicts.length !== 1) return { ok: false, conflicts, error: 'Swap requires one conflict' };
            const c = conflicts[0], old = this.bindings[id][slot];
            const blockers = this.conflicts(c.actionId, old, c.slot).filter(v => !(v.actionId === id && v.slot === slot));
            if (blockers.length) return { ok: false, conflicts: blockers, error: 'Swap would create another conflict' };
            this.bindings[c.actionId][c.slot] = old;
        } else if (conflicts.length && resolve === 'replace') {
            for (const c of conflicts) this.bindings[c.actionId][c.slot] = null;
        } else if (conflicts.length) return { ok: false, conflicts, error: 'Unknown conflict choice' };
        this.bindings[id][slot] = b;
        this.save();
        return { ok: true, conflicts };
    }
}
let storage;
try {
    storage = globalThis.localStorage;
} catch {
}
const store = new BindingStore(storage);
let bindingScheme = 'advanced';
try {
    if (storage?.getItem('corduroy.padScheme.v1') === 'classic')bindingScheme = 'classic';
} catch {
}

export function setBindingScheme(scheme) {
    if (!['classic', 'advanced'].includes(scheme) || scheme === bindingScheme) return;
    bindingScheme = scheme;
    notifyBindings();
}
let undoSnapshot = null;
export const snapshotBindings = () => Object.fromEntries(ACTIONS.map(a => [a.id, store.get(a.id)]));

export function restoreBindings(snapshot) {
    try {
        const next = Object.fromEntries(ACTIONS.map(a => {
            if (!Array.isArray(snapshot?.[a.id]) || snapshot[a.id].length !== 2) throw Error('Invalid snapshot');
            return [a.id, snapshot[a.id].map(normalize)];
        }));
        undoSnapshot = snapshotBindings();
        store.bindings = next;
        store.save();
        return true;
    } catch {
        return false;
    }
}

export function undoBindings() {
    if (!undoSnapshot) return false;
    return restoreBindings(undoSnapshot);
}
const listeners = new Set(), actionListeners = new Map(), flushListeners = new Set();
let lastDevice = 'keyboard', baseContext = 'ground', explicitContext = false;
let capture = { active: false, phase: 'idle', actionId: null, slot: null, binding: null };
const physical = new Set(), held = new Set(), blocked = new Set();
let captureCallback = null, initialized = false;

export function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

export function notifyBindings() {
    for (const fn of listeners)fn();
}
store.listeners.add(() => {
    flushHeld();
    notifyBindings();
});

const transferKey = 'neonpowder.transfer.v1';
export const transferLabels = { down: 'D-pad down', up: 'D-pad up', shift: 'LT + RT' };
export let transferControl = 'down';
try {
    const saved = storage?.getItem(transferKey);
    if (Object.hasOwn(transferLabels, saved)) transferControl = saved;
} catch { /* Use the default. */ }

export function setTransferControl(value) {
    if (!Object.hasOwn(transferLabels, value) || transferControl === value) return;
    transferControl = value;
    try { storage?.setItem(transferKey, value); } catch { /* Session only. */ }
    flushHeld();
    notifyBindings();
}

export function getBindings(id, device = 'keyboard', scheme = bindingScheme) {
    if (device === 'gamepad' && id === 'transfer') return [{ type: 'pad', label: transferLabels[transferControl] }, null];
    return device === 'gamepad' ? [{ type: 'pad', label: ACTION_BY_ID[id]?.pad[scheme] ?? '—' }, null] : store.get(id);
}
export const findConflicts = (id, b, slot) => store.conflicts(id, b, slot);

export function setBinding(id, slot, b, options) {
    const before = snapshotBindings();
    const result = store.set(id, slot, b, options);
    if (result.ok)undoSnapshot = before;
    return result;
}
export const clearBinding = (id, slot) => setBinding(id, slot, null);

export function resetAction(id, { resolve = 'cancel' } = {}) {
    const action = ACTION_BY_ID[id];
    if (!action) return { ok: false, conflicts: [], error: 'Unknown action' };
    const defaults = action.defaultKeys.map(normalize);
    const conflicts = defaults.flatMap((binding, slot) => store.conflicts(id, binding, slot)).filter(c => c.actionId !== id);
    if (conflicts.length && resolve !== 'replace') return { ok: false, conflicts, error: resolve === 'swap' ? 'Reset requires Replace or Cancel' : undefined };
    undoSnapshot = snapshotBindings();
    for (const c of conflicts)store.bindings[c.actionId][c.slot] = null;
    store.bindings[id] = defaults;
    store.save();
    return { ok: true, conflicts };
}

export function resetBindings() {
    undoSnapshot = snapshotBindings();
    store.reset();
}
export const isCustomized = () => ACTIONS.some(a => !equal(store.bindings[a.id], a.defaultKeys.map(normalize)));
export const getPresetState = (scheme = bindingScheme) => ({ name: isCustomized() ? 'custom' : scheme, base: scheme, custom: isCustomized() });

// Gamepad.id varies by browser. Prefer USB vendor IDs over driver names.
// Standard mapping defines button *positions*, never a physical brand.
export function detectPadFamily(id = '') {
    const vendor = /(?:^|\bvendor\s*:\s*|\bvid_)(?:0x)?([a-f\d]{4})(?:[-:\s,&]|$)/i.exec(id)?.[1]?.toLowerCase();
    if (vendor === '054c') return 'playstation';
    if (vendor === '057e') return 'nintendo';
    if (vendor === '045e') return 'xbox';
    if (/dual[\s-]*(shock|sense)|playstation|\bps[345]\b|sony.*controller/i.test(id)) return 'playstation';
    if (/nintendo|switch.*(?:pro|controller)|joy[\s-]*con|^pro controller$/i.test(id)) return 'nintendo';
    if (/xbox|xinput|x-box/i.test(id)) return 'xbox';
    return 'generic';
}

const padNames = {
    generic: { A: 'Button 1', B: 'Button 2', X: 'Button 3', Y: 'Button 4', View: 'Select', Menu: 'Start' },
    xbox: {},
    playstation: { A: 'Cross', B: 'Circle', X: 'Square', Y: 'Triangle', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', Menu: 'Options', View: 'Share' },
    nintendo: { A: 'B', B: 'A', X: 'Y', Y: 'X', LB: 'L', RB: 'R', LT: 'ZL', RT: 'ZR', View: 'Minus', Menu: 'Plus' },
};
const glyphKey = 'neonpowder.controls.glyphs';
let preferredFamily = 'auto', detectedFamily = 'generic';
try {
    const saved = storage?.getItem(glyphKey);
    if (Object.hasOwn(padNames, saved)) preferredFamily = saved;
} catch { /* Detection still works without storage. */ }

export const getGlyphPreference = () => preferredFamily;
export const getGlyphFamily = () => preferredFamily === 'auto' ? detectedFamily : preferredFamily;
export function setGlyphPreference(value) {
    if (preferredFamily === value || (value !== 'auto' && !Object.hasOwn(padNames, value))) return;
    preferredFamily = value;
    try { storage?.setItem(glyphKey, value); } catch { /* Session only. */ }
    notifyBindings();
}
export function updatePadFamily(id) {
    const next = detectPadFamily(id);
    if (detectedFamily === next) return;
    detectedFamily = next;
    if (preferredFamily === 'auto') notifyBindings();
}

export function formatPadLabel(label, family = getGlyphFamily()) {
    const names = padNames[family] ?? padNames.generic;
    return label.split(' / ')[0].replace(/\b(A|B|X|Y|LB|RB|LT|RT|Menu|View)\b/g, token => names[token] ?? token);
}

export function formatBinding(b, { glyphFamily } = {}) {
    if (!b) return 'Unbound';
    if (typeof b === 'string')b = normalize(b);
    if (b.type === 'pad') return formatPadLabel(b.label, glyphFamily);
    if (b.type === 'mouse') return ['Left mouse', 'Middle mouse', 'Right mouse', 'Mouse 4', 'Mouse 5'][b.button];
    if (b.type === 'wheel') return b.direction < 0 ? 'Wheel up' : 'Wheel down';
    return b.codes.map(c => c.replace(/^Key|^Digit/, '').replace('Arrow', '').replace('ShiftLeft', 'Left Shift').replace('ShiftRight', 'Right Shift').replace('Backquote', '`')).join(' + ');
}

export function bindingLabel(id, { device = 'auto', scheme = bindingScheme, glyphFamily } = {}) {
    if (device === 'auto')device = lastDevice;
    return getBindings(id, device, scheme).filter(Boolean).map(b => formatBinding(b, { glyphFamily })).join(' / ') || 'Unbound';
}
export const getLastDevice = () => lastDevice;

export function noteDevice(device) {
    if (device !== lastDevice) {
        lastDevice = device;
        notifyBindings();
    }
}

export function setInputContext(context) {
    if (context === 'ground' || context === 'air') {
        baseContext = context;
        explicitContext = true;
    }
}

export function getInputContext() {
    if (capture.active || capture.phase === 'release') return 'capture';
    if (globalThis.document?.querySelector?.('dialog[open]')) return 'menu';
    if (!explicitContext) {
        const c = globalThis.SNOWFLOW?.character;
        if (c && typeof c.grounded === 'boolean') return c.grounded ? 'ground' : 'air';
    }
    return baseContext;
}

export function onFlush(fn) {
    flushListeners.add(fn);
    return () => flushListeners.delete(fn);
}

export function flushHeld() {
    for (const c of physical)blocked.add(c);
    held.clear();
    for (const fn of flushListeners)fn();
}
export const rawDown = code => held.has(code);

export function actionStrength(id, context = getInputContext()) {
    const action = ACTION_BY_ID[id];
    if (!action || context === 'capture' || context === 'menu' && !action.contexts.includes('global')) return 0;
    if (!action.contexts.includes('global') && !action.contexts.includes(context)) return 0;
    let strength = 0;
    for (const binding of store.bindings[id]) if (bindingDown(binding))strength = Math.max(strength, binding.type === 'key' ? binding.codes.length : 1);
    return strength;
}

export function actionHeld(id, context = getInputContext()) {
    return actionStrength(id, context) > 0;
}

function bindingDown(b) {
    if (!b) return false;
    if (b.type === 'mouse') return held.has('Mouse' + b.button);
    if (b.type === 'wheel') return held.has('Wheel' + b.direction);
    if (!b.codes.every(code => held.has(code))) return false;
    // A browser shortcut must not also fire an unrelated plain-key action.
    const control = held.has('ControlLeft') || held.has('ControlRight');
    const alt = held.has('AltLeft') || held.has('AltRight');
    return (!control || b.codes.some(code => code.startsWith('Control'))) &&
        (!alt || b.codes.some(code => code.startsWith('Alt')));
}

export function clearTransientBindings() {
    held.delete('Wheel1');
    held.delete('Wheel-1');
}

function pressToken(token, event) {
    const context = getInputContext();
    if (context === 'capture') return;
    const before = new Set(ACTIONS.filter(a => actionHeld(a.id, context)).map(a => a.id));
    held.add(token);
    for (const a of ACTIONS) if (actionHeld(a.id, context) && !before.has(a.id))emitAction(a.id, event);
    noteDevice('keyboard');
}

export function onAction(id, fn) {
    let set = actionListeners.get(id);
    if (!set)actionListeners.set(id, set = new Set());
    set.add(fn);
    return () => set.delete(fn);
}

/** Dispatch a non-keyboard action through the same context guard and subscribers. */
export function dispatchAction(id, event) {
    const action = ACTION_BY_ID[id];
    const context = getInputContext();
    if (!action || context === 'capture') return false;
    if (!action.contexts.includes('global') && !action.contexts.includes(context)) return false;
    emitAction(id, event);
    return true;
}

function emitAction(id, event) {
    for (const fn of actionListeners.get(id) ?? [])fn(event);
}

export function getCapture() {
    return { ...capture, binding: clone(capture.binding) };
}

export function startCapture(id, slot, { onCaptured } = {}) {
    initBindings();
    if (!ACTION_BY_ID[id] || ![0, 1].includes(slot)) return false;
    flushHeld();
    capture = { active: true, phase: physical.size ? 'armed' : 'listening', actionId: id, slot, binding: null };
    captureCallback = onCaptured ?? null;
    notifyBindings();
    return true;
}

export function cancelCapture() {
    flushHeld();
    capture = { ...capture, active: false, phase: physical.size ? 'release' : 'idle' };
    captureCallback = null;
    notifyBindings();
}

function editable(target) {
    return !!target?.closest?.('input,textarea,select,[contenteditable="true"]');
}

function finishCapture() {
    const b = clone(capture.binding), callback = captureCallback;
    capture.active = false;
    capture.phase = physical.size ? 'release' : 'idle';
    flushHeld();
    notifyBindings();
    callback?.(b);
}

function release(code) {
    physical.delete(code);
    blocked.delete(code);
    held.delete(code);
    if (capture.phase === 'armed' && !physical.size) {
        capture.phase = 'listening';
        notifyBindings();
    }
    if (capture.phase === 'release' && !physical.size) {
        capture.phase = 'idle';
        notifyBindings();
    }
}

export function initBindings() {
    if (initialized) return;
    initialized = true;
    window.addEventListener('keydown', e => {
        physical.add(e.code);
        if (capture.active) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (e.repeat || capture.phase === 'armed') return;
            if (e.code === 'Escape') {
                cancelCapture();
                return;
            }
            const codes = [...physical].filter(c => !blocked.has(c));
            if (codes.length <= 3) {
                try {
                    capture.binding = normalize({ type: 'key', codes });
                } catch {
                    return;
                }
                capture.phase = 'collecting';
                notifyBindings();
            }
            return;
        }
        if (capture.phase === 'release' || blocked.has(e.code) || editable(e.target) || e.repeat || e.metaKey) return;
        const context = getInputContext();
        if (context === 'menu') {
            if (e.code === 'Escape') return;
        }
        const before = new Set(ACTIONS.filter(a => actionHeld(a.id)).map(a => a.id));
        held.add(e.code);
        let matched = false;
        for (const a of ACTIONS) {
            if (context === 'menu' && !a.contexts.includes('global')) continue;
            if (a.contexts.includes('global') || a.contexts.includes(context)) {
                const yes = store.bindings[a.id].some(b => b?.type === 'key' && bindingDown(b));
                if (yes) {
                    matched = true;
                    if (!before.has(a.id))emitAction(a.id, e);
                }
            }
        }
        if (matched) {
            noteDevice('keyboard');
            e.preventDefault();
        }
    }, true);
    window.addEventListener('keyup', e => {
        const collecting = capture.active && capture.phase === 'collecting';
        release(e.code);
        if (collecting)finishCapture();
    }, true);
    window.addEventListener('mousedown', e => {
        if (e.target?.closest?.('[data-binding-cancel]')) return;
        physical.add('Mouse' + e.button);
        if (capture.active) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (capture.phase === 'armed') return;
            capture.binding = { type: 'mouse', button: e.button };
            capture.phase = 'collecting';
            notifyBindings();
            return;
        }
        if (document.pointerLockElement && !blocked.has('Mouse' + e.button))pressToken('Mouse' + e.button, e);
    }, true);
    window.addEventListener('mouseup', e => {
        const collecting = capture.active && capture.phase === 'collecting' && capture.binding?.type === 'mouse';
        release('Mouse' + e.button);
        if (collecting)finishCapture();
    }, true);
    window.addEventListener('wheel', e => {
        if (e.target?.closest?.('[data-binding-cancel]')) return;
        if (!capture.active) {
            if (document.pointerLockElement)pressToken('Wheel' + (e.deltaY < 0 ? -1 : 1), e);
            return;
        }
        if (capture.phase === 'armed') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        capture.binding = { type: 'wheel', direction: e.deltaY < 0 ? -1 : 1 };
        finishCapture();
    }, { capture: true, passive: false });
    window.addEventListener('blur', () => {
        physical.clear();
        blocked.clear();
        flushHeld();
        cancelCapture();
    });
}

export function mouseBindingMatches(id, button) {
    return store.bindings[id]?.some(b => b?.type === 'mouse' && b.button === button);
}

export function wheelBindingMatches(id, direction) {
    return store.bindings[id]?.some(b => b?.type === 'wheel' && b.direction === direction);
}
