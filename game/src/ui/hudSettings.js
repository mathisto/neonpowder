import { careerKey } from "../core/career.js";
/** Riding preferences are separate from renderer tuning and survive reloads. */
export const HUD_DEFAULTS = Object.freeze({
    preset: "contextual", map: "courses", speed: false, history: false, teaching: true,
    danger: true, textScale: 1, pinnedGoal: "", pinnedGear: "",
});
export const HUD_SCHEMA = Object.freeze([
    { key: "preset", label: "Riding HUD", type: "select", options: ["contextual", "detailed", "hidden"] },
    { key: "map", label: "Trail map", type: "select", options: ["courses","always","off"] },
    { key: "speed", label: "Speed", type: "boolean" },
    { key: "history", label: "Trick history", type: "boolean" },
    { key: "teaching", label: "Riding tips", type: "boolean" },
    { key: "danger", label: "Keep danger cues when HUD is hidden", type: "boolean" },
    { key: "textScale", label: "HUD text size", type: "range", min: 1, max: 2, step: 0.1 },
]);
const KEY = careerKey("neonpowder.hud.v1");
const listeners = new Set();
export function validHudValue(key, value) {
    if (key === "map") return ["courses","always","off"].includes(value) ? value : HUD_DEFAULTS.map;
    if (key === "preset") return ["contextual", "detailed", "hidden"].includes(value) ? value : HUD_DEFAULTS.preset;
    if (key === "textScale") return Number.isFinite(Number(value)) ? Math.max(1, Math.min(2, Number(value))) : 1;
    if (key === "pinnedGoal" || key === "pinnedGear") return typeof value === "string" ? value.slice(0, 120) : "";
    if (typeof HUD_DEFAULTS[key] === "boolean") return typeof value === "boolean" ? value : HUD_DEFAULTS[key];
    return undefined;
}
export const hudSettings = { ...HUD_DEFAULTS };
try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(KEY) || "{}");
    for (const key of Object.keys(HUD_DEFAULTS)) if (saved && key in saved) hudSettings[key] = validHudValue(key, saved[key]);
} catch { /* Private browsing or malformed storage: use readable defaults. */ }
export function setHudSetting(key, value) {
    if (!Object.hasOwn(HUD_DEFAULTS, key)) return false;
    const next = validHudValue(key, value);
    if (hudSettings[key] === next) return false;
    hudSettings[key] = next;
    try { globalThis.localStorage?.setItem(KEY, JSON.stringify(hudSettings)); } catch { /* Session-only preferences. */ }
    for (const fn of listeners) fn(hudSettings, key);
    return true;
}
export function onHudSettings(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

/** Shared arbitration; immediate control and danger always outrank teaching. */
export const hudAttention = { priority: "riding", safe: false };
export function attentionPriority({ danger = false, control = false, airborne = false, celebration = false } = {}) {
    return danger ? "danger" : control || airborne ? "control" : celebration ? "celebration" : "riding";
}
