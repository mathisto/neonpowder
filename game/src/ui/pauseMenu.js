/**
 * The pause menu: Start / Menu / + on a pad, Escape or P on the keyboard, or
 * losing the mouse capture. The world stops while it is open.
 *
 * A native <dialog> (shown modal) carries focus and Escape. Resume and the
 * timed run sit at the top; under them the settings are split into pages
 * (Ride, Progress, Controls, Settings, Multiplayer). Long content scrolls inside
 * the dialog. A pad drives
 * it too: D-pad or left stick moves between rows, left and right change a
 * value, LB and RB turn the page, A activates, B or Start resumes.
 *
 * Options are saved in localStorage and applied at load.
 */

import { S, set, applyPreset } from "../core/settings.js";
import { input, setScheme } from "../core/input.js";
import { OUTFITS } from "../net/protocol.js";
import { extraOptions, extraPages } from "./options.js";
import { MODES } from "../game/runs.js";
import { loadMenuDesign } from "./deliveratorBridge.js";
import { createControlsView } from "./controls/controlsView.js";
import { createHudSettingsView } from "./controls/hudSettingsView.js";
import { selectField } from "./controls/dom.js";
import { getCapture } from "../core/bindings.js";

const STORE = "neonpowder.options.v1";
/** The snowfall the game ships with; the menu's slider scales it (1 = 100%). */
const SNOW_BASE = S.snowfall;
const DEFAULTS = {
    master: 1, music: 1, builtIn: true,
    runSeconds: 120, trickLog: 12, riders: 18, fights: "rowdy", snow: 1, hound: "timed",
    quality: "ultra", resolutionScale: 1,
    bloom: true, dof: false, ssr: true, grain: true, showMountains: true,
};

function load() {
    try {
        return { ...DEFAULTS, ...extraDefaults(), ...JSON.parse(localStorage.getItem(STORE) || "{}") };
    } catch {
        return { ...DEFAULTS, ...extraDefaults() };
    }
}

const extraDefaults = () => Object.fromEntries(extraOptions.map((o) => [o.key, o.def]));

/** Build a labelled row: <label> text + control. */
function row(label, control, id) {
    const r = document.createElement("div");
    r.className = "pm-row";
    const l = document.createElement("label");
    l.textContent = label;
    l.htmlFor = id;
    control.id = id;
    r.append(l, control);
    return r;
}

function el(tag, props = {}, kids = []) {
    const e = document.createElement(tag);
    Object.assign(e, props);
    for (const k of kids) e.append(k);
    return e;
}

export class PauseMenu {
    /**
     * @param {{ night: any, music: any, sfx: any, runs: any, overlay: any, yt: any, net?: any, npcs?: any }} deps
     */
    constructor(deps) {
        Object.assign(this, deps);
        this.opts = load();
        this.isOpen = false;
        this.started = false;
        this._prev = {};
        this._repeat = 0;
        this._build();
        this._applyAll();
        this.yt.onChange = () => this._syncMusic();
        if (this.net) this.net.onChange = () => this._syncNet();
    }

    /** Set the quality preset from outside the menu (the first-run check). */
    setQuality(name) {
        this.opts.quality = name;
        applyPreset(name);
        this.opts.resolutionScale = S.resolutionScale;
        this._save();
        this._sync();
    }

    /** Set the render scale from outside the menu (the first-run check). */
    setResolution(v) {
        this.opts.resolutionScale = v;
        set("resolutionScale", v);
        this._save();
        this._sync();
    }

    _save() {
        try { localStorage.setItem(STORE, JSON.stringify(this.opts)); } catch { /* storage blocked */ }
    }

    _applyAll() {
        const o = this.opts;
        this.sfx.setVolume(o.master);
        this.music.setVolume(o.music);
        this.yt.setVolume(o.master * o.music);
        if (!o.builtIn) this.music.setEnabled(false);
        set("runSeconds", o.runSeconds);
        set("trickLog", o.trickLog);
        set("snowfall", SNOW_BASE * o.snow);
        this.npcs?.setCount(o.riders);
        this.combat?.setMode(o.fights);
        if (o.hound === "on") o.hound = "timed"; // saved before it came with the clock
        this.hound?.setMode(o.hound);
        if (o.quality !== "ultra") applyPreset(o.quality);
        set("resolutionScale", o.resolutionScale);
        for (const k of ["bloom", "dof", "ssr", "grain", "showMountains"]) set(k, o[k]);
        for (const x of extraOptions) x.apply(o[x.key]);
    }

    _build() {
        loadMenuDesign();
        const d = (this.dialog = el("dialog", { className: "pm pm-design" }));
        d.setAttribute("aria-labelledby", "pm-title");
        d.addEventListener("cancel", (e) => {
            e.preventDefault();
            this.close();
        });

        const head = el("div", { className: "pm-head" }, [
            el("h1", { id: "pm-title", textContent: "Paused" }),
        ]);
        const resume = el("button", { className: "pm-primary", textContent: "Resume", type: "button" });
        resume.onclick = () => this.close();
        const run = el("button", { textContent: "Start a timed run", type: "button" });
        run.onclick = () => {
            this.runs.pick("score");
            this.close();
            this._wantRun = true;
        };
        // In a run: back to free riding without a result.
        const quit = (this.quitBtn = el("button", { textContent: "Leave the run", type: "button" }));
        quit.onclick = () => {
            this.runs.quit();
            this.close();
        };
        const actions = el("div", { className: "pm-actions" }, [resume, run, quit]);

        // ---- music
        const url = el("input", {
            type: "text", placeholder: "YouTube link, video ID or playlist ID",
            value: this.yt.saved, spellcheck: false, autocomplete: "off",
        });
        url.addEventListener("keydown", (e) => {
            if (e.key === "Enter") this.yt.play(url.value);
            e.stopPropagation();
        });
        const play = el("button", { textContent: "Play", type: "button" });
        play.onclick = () => this.yt.play(url.value);
        const pause = el("button", { textContent: "Pause", type: "button" });
        pause.onclick = () => (this.yt.playing ? this.yt.pause() : this.yt.resume());
        const next = el("button", { textContent: "Next", type: "button" });
        next.onclick = () => this.yt.next();
        const stop = el("button", { textContent: "Stop", type: "button" });
        stop.onclick = () => {
            this.yt.stop();
            if (!this.opts.builtIn) this.music.setEnabled(false);
        };
        this.ytPause = pause;
        this.ytNext = next;
        this.ytStop = stop;
        this.ytStatus = el("p", { className: "pm-status" });
        this.ytStatus.setAttribute("role", "status");
        const urlRow = row("YouTube", url, "pm-yt");
        urlRow.classList.add("pm-wide");

        const music = el("section", {}, [
            urlRow,
            el("div", { className: "pm-buttons" }, [play, pause, next, stop]),
            this.ytStatus,
            this._check("Built-in tracks", "builtIn", (v) => {
                if (!this.yt.player) this.music.setEnabled(v);
            }),
            this._range("Music volume", "music", 0, 1, 0.05, (v) => {
                this.music.setVolume(v);
                this.yt.setVolume(this.opts.master * v);
            }, (v) => Math.round(v * 100) + "%"),
            this._range("Master volume", "master", 0, 1, 0.05, (v) => {
                this.sfx.setVolume(v);
                this.yt.setVolume(v * this.opts.music);
            }, (v) => Math.round(v * 100) + "%"),
        ]);

        // ---- controls and game
        const game = el("section", {}, [
            this._select("Timed run", "runSeconds", [
                [60, "1 minute"], [120, "2 minutes"], [180, "3 minutes"], [300, "5 minutes"],
            ], (v) => set("runSeconds", v)),
            this._range("Trick log lines", "trickLog", 0, 15, 1, (v) => set("trickLog", v), (v) => String(v)),
            ...(this.npcs ? [this._select("Other riders", "riders", [
                [0, "None"], [6, "A few"], [12, "Some"], [18, "Busy"],
            ], (v) => this.npcs.setCount(v))] : []),
            ...(this.combat ? [this._select("Fights", "fights", [
                ["off", "Off"], ["fightBack", "Only if hit first"], ["rowdy", "Rowdy riders"],
            ], (v) => this.combat.setMode(v))] : []),
            ...(this.hound ? [this._select("Drifthound", "hound", [
                ["timed", "Timed runs"], ["always", "Timed runs and free riding"], ["off", "Off"],
            ], (v) => this.hound.setMode(v))] : []),
            this._check("Night riding", null, (v) => this.night.setEnabled(v), () => this.night.enabled),
            this._range("Snowfall", "snow", 0, 5, 0.25, (v) => set("snowfall", SNOW_BASE * v),
                (v) => (v === 0 ? "Off" : Math.round(v * 100) + "%")),
        ]);

        // ---- graphics
        const all = el("button", { textContent: "All settings (F1)", type: "button" });
        all.onclick = () => {
            this.close();
            this.overlay.toggle();
        };
        const gfx = el("section", {}, [
            this._select("Quality", "quality", [
                ["ultra", "Ultra"], ["high", "High"], ["balanced", "Balanced"],
            ], (v) => {
                // The player chose: the first-run check stands down for good.
                this.opts.autoQuality = "done";
                applyPreset(v);
                // A preset sets its own scale; keep the slider in step.
                this.opts.resolutionScale = S.resolutionScale;
                this._save();
                this._sync();
            }),
            this._range("Resolution", "resolutionScale", 0.5, 1.5, 0.05, (v) => { this.opts.autoQuality = "done"; set("resolutionScale", v); },
                (v) => Math.round(v * 100) + "%"),
            this._check("Bloom", "bloom", (v) => set("bloom", v)),
            this._check("Depth of field", "dof", (v) => set("dof", v)),
            this._check("Reflections", "ssr", (v) => set("ssr", v)),
            this._check("Film grain", "grain", (v) => set("grain", v)),
            this._check("Distant mountains", "showMountains", (v) => set("showMountains", v)),
            el("div", { className: "pm-buttons" }, [all]),
        ]);

        // What the features registered (ui/options.js).
        const host = { Game: game, Music: music, Graphics: gfx };
        for (const o of extraOptions) {
            const r = o.kind === "select" ? this._select(o.label, o.key, o.options, o.apply)
                : o.kind === "check" ? this._check(o.label, o.key, o.apply)
                : this._range(o.label, o.key, o.min, o.max, o.step, o.apply, o.fmt || String);
            host[o.page].append(r);
        }

        this.controlsView = createControlsView({ coach: this.coach });
        this.hudSettingsView = createHudSettingsView();
        this.subpages = new Map();
        this.groupSyncs = [];
        const registered = extraPages.map((p) => [p.name, p.build(this)]);
        const ride = [["Modes", this._buildModes()], ...registered.filter(([name]) => ["Mountain", "Races"].includes(name))];
        const progress = registered.filter(([name]) => ["Goals", "Gaps", "Gear"].includes(name));
        if (this.recordsView) progress.push(["Records", this.recordsView]);
        if (this.historyView) progress.push(["History", this.historyView]);
        const settings = [["Riding HUD", this.hudSettingsView.element], ["Game", game], ["Music", music], ["Graphics", gfx]];
        const pages = [["Ride", this._group("Ride", ride)], ["Progress", this._group("Progress", progress)], ["Controls", this.controlsView.element], ["Settings", this._group("Settings", settings)]];
        for (const [name, panel] of registered) if (!["Mountain", "Races", "Goals", "Gaps", "Gear"].includes(name)) pages.push([name, panel]);
        if (this.net) pages.push(["Multiplayer", this._buildNet()]);
        const tabs = el("div", { className: "pm-tabs" });
        tabs.setAttribute("role", "tablist");
        tabs.setAttribute("aria-label", "Settings");
        this.pages = pages.map(([name, panel], i) => {
            const tab = el("button", { type: "button", textContent: name, id: "pm-tab-" + i, className: "pm-tab" });
            tab.setAttribute("role", "tab");
            tab.setAttribute("aria-controls", "pm-page-" + i);
            tab.onclick = () => this._page(i);
            tab.addEventListener("keydown", (e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                e.preventDefault();
                this._turn(e.key === "ArrowLeft" ? -1 : 1);
            });
            tabs.append(tab);
            panel.id = "pm-page-" + i;
            panel.setAttribute("role", "tabpanel");
            panel.setAttribute("aria-labelledby", tab.id);
            return { tab, panel };
        });
        const body = el("div", { className: "pm-body" }, [actions, tabs, ...pages.map((p) => p[1])]);
        const hint = el("p", {
            className: "pm-hint",
            textContent: "Pad: D-pad moves, left and right change, LB and RB turn the page, A selects, B or Start resumes.",
        });
        d.append(head, body, hint);
        this._page(0);
        document.body.appendChild(d);
        this.resumeBtn = resume;
    }

    /** Native submenu preserves feature-owned panels and their addPage API. */
    _group(name, entries) {
        const root = el("section", { className: "pm-group" });
        if (!entries.length) {
            root.append(el("p", { textContent: "Progress appears as you ride." }));
            return root;
        }
        const items = entries.map(([label, source]) => ({ label, source, panel: typeof source === "function" ? source() : source }));
        const show = (value) => {
            for (const item of items) {
                if (item.label === value && typeof item.source === "function") {
                    const fresh = item.source(); item.panel.replaceWith(fresh); item.panel = fresh;
                }
                item.panel.hidden = item.label !== value;
            }
            root.dataset.subpage = value;
        };
        const field = selectField(name + " page", entries.map(([label]) => [label, label]), show);
        field.wrap.classList.add("pm-subpage-select");
        root.append(field.wrap);
        for (const { label, panel } of items) {
            root.append(panel);
            this.subpages.set(label, { group: name, show: () => { field.select.value = label; show(label); } });
        }
        show(entries[0][0]);
        this.groupSyncs.push(() => show(field.select.value));
        root._refresh = () => show(field.select.value);
        return root;
    }

    /** Open a top-level page or named feature subpage without numeric indices. */
    showPage(name) {
        const sub = this.subpages.get(name);
        const index = this.pages.findIndex((p) => p.tab.textContent === (sub?.group || name));
        if (index < 0) return false;
        this._page(index);
        sub?.show();
        return true;
    }

    /** Show settings page `i` (wrapping), and keep focus inside what is shown. */
    _page(i) {
        this.controlsView?.cancel();
        const n = this.pages.length;
        i = ((i % n) + n) % n;
        this.pageIndex = i;
        this.pages[i].panel._refresh?.();
        this.pages.forEach((p, k) => {
            const on = k === i;
            p.panel.hidden = !on;
            p.tab.setAttribute("aria-selected", String(on));
            p.tab.tabIndex = on ? 0 : -1;
        });
        const a = document.activeElement;
        if (a && this.dialog.contains(a) && a.offsetParent === null) this.pages[i].tab.focus();
    }

    /** Turn the page from its tab, keeping focus on the tabs. */
    _turn(step) {
        this._page(this.pageIndex + step);
        this.pages[this.pageIndex].tab.focus();
    }

    /** Every way to ride, each a button with a line on what it is. */
    _buildModes() {
        const list = [...MODES.values()].sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
        return el("section", { className: "pm-modes" }, list.map((m) => {
            const b = el("button", { type: "button", className: "pm-mode" }, [
                el("span", { className: "pm-mode-name", textContent: m.name }),
                el("span", { className: "pm-mode-blurb", textContent: m.blurb }),
            ]);
            b.onclick = () => {
                this.runs.pick(m.id);
                this.close();
                this._wantRun = true;
            };
            return b;
        }));
    }

    // ---- multiplayer
    _buildNet() {
        const net = this.net;
        const text = (props, onEnter) => {
            const t = el("input", { type: "text", spellcheck: false, autocomplete: "off", ...props });
            t.addEventListener("keydown", (e) => {
                if (e.key === "Enter") onEnter?.();
                e.stopPropagation();
            });
            return t;
        };
        const wide = (label, control, id) => {
            const r = row(label, control, id);
            r.classList.add("pm-wide");
            return r;
        };

        const name = text({ value: net.prefs.name, maxLength: 16, placeholder: "Shown over your rider" });
        name.addEventListener("change", () => net.savePrefs({ name: name.value }));
        name._read = () => net.prefs.name;
        const code = text({
            value: net.prefs.lastRoom, maxLength: 6, placeholder: "4 to 6 letters",
            autocapitalize: "characters",
        }, () => net.join(code.value));
        code.addEventListener("input", () => (code.value = code.value.toUpperCase()));
        this.netCode = code;

        const kids = [
            wide("Your name", name, "pm-net-name"),
            this._select("Outfit color", null, OUTFITS.map((o) => [o[0], o[1]]),
                (v) => net.savePrefs({ color: v }), () => net.prefs.color),
        ];
        const avail = net.constructor.transports();
        if (avail.local && avail.relay) {
            const relay = text({ value: net.prefs.relayUrl, placeholder: "ws://localhost:8787" },
                () => net.savePrefs({ relayUrl: relay.value.trim() }));
            relay.addEventListener("change", () => net.savePrefs({ relayUrl: relay.value.trim() }));
            relay._read = () => net.prefs.relayUrl;
            this.netRelayRow = wide("Relay address", relay, "pm-net-relay");
            this.netRelay = relay;
            kids.push(this._select("Connection", null, [
                ["local", "Same computer (another tab)"],
                ["relay", "Relay server"],
            ], (v) => {
                net.savePrefs({ transport: v });
                this._syncNet();
            }, () => net.prefs.transport), this.netRelayRow);
        }
        kids.push(wide("Room code", code, "pm-net-code"));

        const host = el("button", { textContent: "Host", type: "button" });
        host.onclick = async () => {
            this._netFromFields();
            await net.host();
            code.value = net.room;
        };
        const join = el("button", { textContent: "Join", type: "button" });
        join.onclick = () => {
            this._netFromFields();
            net.join(code.value);
        };
        const leave = el("button", { textContent: "Leave", type: "button" });
        leave.onclick = () => net.leave();
        this.netHost = host;
        this.netJoin = join;
        this.netLeave = leave;
        this.netStatus = el("p", { className: "pm-status" });
        this.netStatus.setAttribute("role", "status");
        kids.push(el("div", { className: "pm-buttons" }, [host, join, leave]), this.netStatus);
        return el("section", {}, kids);
    }

    /** Take what is typed in the name and relay fields, even without a change event. */
    _netFromFields() {
        const n = this.dialog.querySelector("#pm-net-name");
        const patch = {};
        if (n && n.value !== this.net.prefs.name) patch.name = n.value;
        if (this.netRelay && this.netRelay.value.trim() !== this.net.prefs.relayUrl) {
            patch.relayUrl = this.netRelay.value.trim();
        }
        if (Object.keys(patch).length) this.net.savePrefs(patch);
    }

    _syncNet() {
        const net = this.net;
        if (!net || !this.netStatus) return;
        const busy = net.state === "joining";
        const inRoom = net.state === "in";
        this.netHost.disabled = busy;
        this.netJoin.disabled = busy;
        this.netLeave.disabled = !inRoom && !busy;
        if (this.netRelayRow) {
            const on = net.prefs.transport === "relay";
            // .pm-row sets display, which beats the hidden attribute.
            this.netRelayRow.style.display = on ? "" : "none";
            this.netRelay.disabled = !on;
        }
        if (inRoom && document.activeElement !== this.netCode) this.netCode.value = net.room;
        this.netStatus.textContent = net.status();
    }

    _check(label, key, apply, read) {
        const c = el("input", { type: "checkbox" });
        c._read = read || (() => this.opts[key]);
        c.addEventListener("change", () => {
            if (key) {
                this.opts[key] = c.checked;
                this._save();
            }
            apply(c.checked);
        });
        const r = row(label, c, "pm-" + (key || label.replace(/\W+/g, "-").toLowerCase()));
        r.classList.add("pm-check");
        return r;
    }

    _range(label, key, min, max, step, apply, fmt) {
        const r = el("input", { type: "range", min, max, step });
        const out = el("output", { className: "pm-out" });
        r._read = () => this.opts[key];
        r._fmt = fmt;
        r._out = out;
        r.addEventListener("input", () => {
            const v = Number(r.value);
            this.opts[key] = v;
            out.textContent = fmt(v);
            this._save();
            apply(v);
        });
        const wrap = el("div", { className: "pm-range" }, [r, out]);
        const rw = row(label, wrap, "pm-wrap-" + key);
        rw.querySelector("label").htmlFor = "pm-" + key;
        r.id = "pm-" + key;
        return rw;
    }

    _select(label, key, options, apply, read) {
        const s = el("select");
        for (const [v, t] of options) s.append(el("option", { value: String(v), textContent: t }));
        s._read = read || (() => this.opts[key]);
        s.addEventListener("change", () => {
            const raw = s.value;
            const v = typeof options[0][0] === "number" ? Number(raw) : raw;
            if (key) {
                this.opts[key] = v;
                this._save();
            }
            apply(v);
        });
        return row(label, s, "pm-" + (key || label.replace(/\W+/g, "-").toLowerCase()));
    }

    /** Pull every control's value from the live state. */
    _sync() {
        for (const c of this.dialog.querySelectorAll("input, select")) {
            if (!c._read) continue;
            const v = c._read();
            if (c.type === "checkbox") c.checked = !!v;
            else c.value = String(v);
            if (c._out) c._out.textContent = c._fmt(Number(v));
        }
        this._syncMusic();
        this._syncNet();
        this.controlsView?.sync(true);
        this.hudSettingsView?.sync();
        this.quitBtn.hidden = this.runs.state === "free";
        for (const p of extraPages) p.sync?.();
        this.syncProgress?.();
        for (const sync of this.groupSyncs) sync();
    }

    _syncMusic() {
        const yt = this.yt;
        const on = !!yt.player;
        this.ytPause.disabled = !on;
        this.ytNext.disabled = !on || !yt.source?.list;
        this.ytStop.disabled = !on;
        this.ytPause.textContent = yt.playing || !on ? "Pause" : "Resume";
        this.ytStatus.textContent = yt.status || (yt.title ? "Playing " + yt.title : "");
    }

    open() {
        if (this.isOpen) return;
        this.isOpen = true;
        this._sync();
        if (document.pointerLockElement) document.exitPointerLock();
        this.dialog.showModal();
        this.resumeBtn.focus();
    }

    close() {
        this.controlsView?.cancel();
        if (!this.isOpen) return;
        this.isOpen = false;
        this.dialog.close();
        document.getElementById("view")?.focus();
    }

    /**
     * Once a frame, before the game reads input. Opens and closes the menu,
     * drives it from the pad, and blanks gameplay input while it is open.
     * @returns {boolean} true while the world should stand still
     */
    update(dt) {
        // The first press of anything starts the game proper; before that a
        // lost mouse capture is just the page loading.
        if (input.moving || input.jumpPressed || input.locked) {
            this.started = true;
            // On a local dev server the saved mix starts with the first press,
            // which is the user gesture browsers want before sound.
            if (this.yt.autoStart && !this.yt.player) this.yt.play(this.yt.saved);
            this.yt.autoStart = false;
        }

        const overlayUp = this.overlay.visible;
        if (!this.isOpen) {
            if (input.menuPressed && !overlayUp) this.open();
            else if (input.lockLost && this.started && !overlayUp) this.open();
        } else if (input.menuPressed && (input.menuFromPad || !(document.activeElement instanceof HTMLInputElement
            && document.activeElement.type === "text"))) {
            // Start always resumes. P typed into a text field is just a letter.
            this.close();
        }
        if (this._wantRun && !this.isOpen) {
            this._wantRun = false;
            input.runPressed = true;
        }
        if (!this.isOpen) return false;
        this.controlsView?.sync();
        if (!this.controlsView?.capturing && getCapture().phase === "release") return true;
        this._pad(dt);
        return true;
    }

    _pad(dt) {
        const pads = navigator.getGamepads ? [...navigator.getGamepads()] : [];
        const now = {};
        for (const p of pads) {
            if (!p || !p.connected) continue;
            const b = (i) => !!p.buttons[i]?.pressed;
            const ly = p.axes[1] || 0, lx = p.axes[0] || 0;
            now.up = now.up || b(12) || ly < -0.6;
            now.down = now.down || b(13) || ly > 0.6;
            now.left = now.left || b(14) || lx < -0.6;
            now.right = now.right || b(15) || lx > 0.6;
            now.a = now.a || b(0);
            now.b = now.b || b(1);
            now.lb = now.lb || b(4);
            now.rb = now.rb || b(5);
        }
        if (this.controlsView?.capturing) {
            if (now.b && !this._prev.b) this.controlsView.cancel();
            this._prev = now;
            return;
        }
        // Held directions repeat after a short delay.
        const dir = now.up ? "up" : now.down ? "down" : now.left ? "left" : now.right ? "right" : "";
        let fire = "";
        if (dir && !this._prev[dir]) {
            fire = dir;
            this._repeat = 0.4;
        } else if (dir) {
            this._repeat -= dt;
            if (this._repeat <= 0) {
                fire = dir;
                this._repeat = 0.11;
            }
        }
        if (fire === "up" || fire === "down") this._move(fire === "up" ? -1 : 1);
        if (fire === "left" || fire === "right") this._change(fire === "left" ? -1 : 1);
        if (now.a && !this._prev.a) this._activate();
        if (now.b && !this._prev.b) this.close();
        if (now.lb && !this._prev.lb) this._page(this.pageIndex - 1);
        if (now.rb && !this._prev.rb) this._page(this.pageIndex + 1);
        this._prev = now;
    }

    _focusables() {
        // Only what is on the shown page, and only the selected page tab.
        return [...this.dialog.querySelectorAll("button, input, select")]
            .filter((e) => !e.disabled && e.offsetParent !== null && !(e.role === "tab" && e.tabIndex < 0));
    }

    _move(step) {
        const list = this._focusables();
        const i = list.indexOf(document.activeElement);
        const next = list[(i + step + list.length) % list.length] || list[0];
        next.focus();
        next.scrollIntoView({ block: "nearest" });
    }

    _change(step) {
        const e = document.activeElement;
        if (e instanceof HTMLInputElement && e.type === "range") {
            if (step > 0) e.stepUp(); else e.stepDown();
            e.dispatchEvent(new Event("input"));
        } else if (e instanceof HTMLSelectElement) {
            const n = e.options.length;
            e.selectedIndex = (e.selectedIndex + step + n) % n;
            e.dispatchEvent(new Event("change"));
        } else if (e instanceof HTMLInputElement && e.type === "checkbox") {
            e.checked = step > 0;
            e.dispatchEvent(new Event("change"));
        } else if (e instanceof HTMLButtonElement && e.role === "tab") {
            this._turn(step);
        } else if (e instanceof HTMLButtonElement) {
            // Side by side buttons: left and right step through them.
            this._move(step);
        }
    }

    _activate() {
        const e = document.activeElement;
        if (e instanceof HTMLButtonElement) e.click();
        else if (e instanceof HTMLInputElement && e.type === "checkbox") {
            e.checked = !e.checked;
            e.dispatchEvent(new Event("change"));
        }
    }
}
