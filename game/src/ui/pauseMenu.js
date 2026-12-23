import { careers, selectCareer } from "../core/career.js";
/** The paused mountain stays visible behind the short navigation lists.
 * Native dialogs handle focus containment and Escape. Detail tabs and direct
 * links share the same feature-owned panels. Only confirmed actions end runs.
 */

import { S, set, applyPreset } from "../core/settings.js";
import { MILL } from "../core/course.js";
import { input, setScheme } from "../core/input.js";
import { OUTFITS } from "../net/protocol.js";
import { extraOptions, extraPages } from "./options.js";
import { MODES } from "../game/runs.js";
import { loadMenuDesign } from "./deliveratorBridge.js";
import { createControlsView } from "./controls/controlsView.js";
import { createHudSettingsView } from "./controls/hudSettingsView.js";
import { button } from "./controls/dom.js";
import "./menu.css";
import { formatPadLabel, getCapture, noteDevice } from "../core/bindings.js";

const STORE = "neonpowder.options.v1";
/** The snowfall the game ships with; the menu's slider scales it (1 = 100%). */
const SNOW_BASE = S.snowfall;
const DEFAULTS = {
    master: 1, music: 1, builtIn: true, arcadeCues: false,
    runSeconds: 120, trickLog: 12, riders: 18, fights: "fightBack", snow: 1, hound: "timed",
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
        this.sfx.arcadeCues = o.arcadeCues;
        this.music.setVolume(o.music);
        this.yt.setVolume(o.master * o.music);
        if (!o.builtIn) this.music.setEnabled(false);
        set("runSeconds", o.runSeconds);
        set("trickLog", o.trickLog);
        set("snowfall", SNOW_BASE * o.snow);
        // The solo course shares settings with free riding. Leave stored preferences intact.
        this.npcs?.setCount(MILL ? 0 : o.riders);
        this.combat?.setMode(MILL ? "off" : o.fights);
        if (o.hound === "on") o.hound = "timed"; // saved before it came with the clock
        this.hound?.setMode(MILL ? "off" : o.hound);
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
            this._back();
        });
        d.addEventListener("keydown", (e) => {
            this._hint(false);
            if (e.defaultPrevented || this.controlsView.capturing) return;
            // Consecutive Escape presses can produce non-cancelable native close
            // requests. Consume nested Back here, except for native select popups.
            if (e.key === "Escape" && this.section && !(e.target instanceof HTMLSelectElement)) {
                e.preventDefault();
                if (!e.repeat) this._back();
                return;
            }
            if (!(e.target instanceof HTMLButtonElement)) return;
            if (e.target.closest(".gl-slots") && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
                e.preventDefault();
                this._change(e.key === "ArrowRight" ? 1 : -1);
                return;
            }
            const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
            if (step) {
                e.preventDefault();
                this._move(step);
            }
        });
        d.addEventListener("pointerdown", () => this._hint(false));
        this.title = el("h1", { id: "pm-title" });
        this.backBtn = button("Back", () => this._back());
        this.direct = button("Resume", () => this.close(), "pm-primary");
        const head = el("div", { className: "pm-head" }, [this.backBtn, this.title, this.direct]);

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
            this._check("Arcade chimes", "arcadeCues", v => { this.sfx.arcadeCues = v; }),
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
        const group = (title) => el("h2", { textContent: title, className: "pm-setting-group" });
        const sessions = el("div", {}, [
            ...(!MILL ? [this._select("Timed run", "runSeconds", [
                [60, "1 minute"], [120, "2 minutes"], [180, "3 minutes"], [300, "5 minutes"],
            ], (v) => set("runSeconds", v))] : []),
            this._range("Trick log lines", "trickLog", 0, 15, 1, (v) => set("trickLog", v), (v) => String(v)),
        ]);
        const encounters = el("div", {}, [
            ...(!MILL && this.npcs ? [this._select("Other riders", "riders", [
                [0, "None"], [6, "A few"], [12, "Some"], [18, "Busy"],
            ], (v) => this.npcs.setCount(v))] : []),
            ...(!MILL && this.combat ? [this._select("Fights", "fights", [
                ["off", "Off"], ["fightBack", "Only if hit first"], ["rowdy", "Rowdy riders"],
            ], (v) => this.combat.setMode(v))] : []),
            ...(!MILL && this.hound ? [this._select("Drifthound", "hound", [
                ["timed", "Timed runs"], ["always", "Timed runs and free riding"], ["off", "Off"],
            ], (v) => this.hound.setMode(v))] : []),
        ]);
        const weather = el("div", {}, [
            this._check("Night riding", null, (v) => this.night.setEnabled(v), () => this.night.enabled),
            this._range("Snowfall", "snow", 0, 5, 0.25, (v) => set("snowfall", SNOW_BASE * v),
                (v) => (v === 0 ? "Off" : Math.round(v * 100) + "%")),
        ]);

        // ---- graphics
        const all = el("button", { textContent: "Advanced settings (F1)", type: "button" });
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
        const game = el("section");
        const host = { Game: sessions, Music: music, Graphics: gfx };
        const groups = { auroraHour: weather, avalanches: weather, partyBots: encounters, blood: encounters };
        for (const o of extraOptions) {
            const r = o.kind === "select" ? this._select(o.label, o.key, o.options, o.apply)
                : o.kind === "check" ? this._check(o.label, o.key, o.apply)
                : this._range(o.label, o.key, o.min, o.max, o.step, o.apply, o.fmt || String);
            (groups[o.key] || host[o.page]).append(r);
        }
        game.append(group("Runs & replays"), sessions, group("Mountain conditions"), weather);
        if (encounters.childElementCount) game.append(group("Other riders & hazards"), encounters);
        music.append(group("YouTube"), urlRow, el("div", { className: "pm-buttons" }, [play, pause, next, stop]), this.ytStatus);
        urlRow.querySelector("label").textContent = "Video or playlist";

        this.controlsView = createControlsView({ coach: this.coach });
        this.hudSettingsView = createHudSettingsView();
        this.subpages = new Map();
        this.groups = new Map();
        const registered = extraPages.map((p) => [p.name, p.build(this)]);
        const ride = MILL ? [] : [["Events", this._buildModes()], ["Career", () => this._career()], ...registered.filter(([name]) => ["Mountain", "Races"].includes(name))];
        const progress = registered.filter(([name]) => ["Goals", "Gaps"].includes(name));
        if (!MILL && this.recordsView) progress.push(["Records", this.recordsView]);
        if (!MILL && this.historyView) progress.push(["History", () => this._history()]);
        const settings = [["Riding HUD", this.hudSettingsView.element], ["Game", game], ["Music", music], ["Graphics", gfx]];
        const pages = [["Ride Modes", this._group("Ride Modes", ride)]];
        const gear = registered.find(([name]) => name === "Gear");
        if (gear) pages.push(gear);
        if (progress.length) pages.push(["Goals & Records", this._group("Goals & Records", progress)]);
        pages.push(["Controls", this.controlsView.element], ["Settings", this._group("Settings", settings)]);
        for (const [name, panel] of registered) if (!["Mountain", "Races", "Goals", "Gaps", "Gear"].includes(name)) pages.push([name, panel]);
        if (!MILL && this.net) pages.push(["Multiplayer", this._buildNet()]);
        this.tabs = el("nav", { className: "pm-tabs" });
        this.pages = pages.map(([name, panel]) => {
            panel.setAttribute("aria-label", name);
            return { name, panel };
        });
        this.body = el("div", { className: "pm-body" }, pages.map((p) => p[1]));
        this.hint = el("footer", { className: "pm-hint" });
        this.root = el("nav");
        this.resumeBtn = button("Resume", () => this.close());
        this.root.append(this.resumeBtn);
        this.lists = el("div", { className: "pm-lists" }, [this.root]);
        for (const { name } of this.pages) {
            this.root.append(button(name, () => this._section(name)));
            const group = this.groups.get(name);
            if (group) this.lists.append(group.nav);
        }
        this.room = el("p", { className: "pm-room", hidden: !MILL, textContent: MILL ? "Mill Creek · Solo" : "" });
        d.append(head, this.room, this.lists, this.tabs, this.body, this.hint);
        this.pageIndex = 0;
        this.confirm = el("dialog", { className: "ctl-capture pm-confirm" });
        this.confirm.setAttribute("aria-labelledby", "pm-question");
        this.confirm.setAttribute("aria-describedby", "pm-loss");
        this.confirm.addEventListener("keydown", (e) => {
            if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
            e.preventDefault();
            this._move(e.key === "ArrowUp" ? -1 : 1);
        });
        document.body.append(d, this.confirm);
    }

    _group(name, entries) {
        const root = el("section", { className: "pm-group" });
        const nav = el("nav");
        this.groups.set(name, { root, nav });
        if (name === "Ride Modes") {
            this.runBtn = button("", () => this.startRun(MILL ? "mill" : this.runs.state === "free" ? "score" : this.runs.mode.id));
            nav.append(this.runBtn, button(MILL ? "Infinite mountain" : "Mill Creek", () => this._switchCourse()));
        }
        const items = entries.map(([label, source]) => {
            const item = { label, source, panel: typeof source === "function" ? source() : source };
            root.append(item.panel);
            nav.append(button(label, () => this.showPage(label)));
            this.subpages.set(label, { group: name });
            return item;
        });
        root._refresh = (value = root.dataset.subpage || items[0]?.label) => {
            for (const item of items) {
                if (value === item.label && typeof item.source === "function") {
                    const fresh = item.source();
                    item.panel.replaceWith(fresh);
                    item.panel = fresh;
                }
                item.panel.hidden = value !== item.label;
            }
            root.dataset.subpage = value;
        };
        if (name === "Ride Modes") {
            this.quitBtn = button("Leave the run", () => this.confirmRun("Leave the run", () => {
                this.runs.quit();
                this.close();
            }));
            nav.append(this.quitBtn);
        }
        nav.append(button("Back", () => this._back()));
        return root;
    }

    _section(name, from = "") {
        if (!this.detail && this.section !== undefined) {
            const current = this.groups.get(this.section)?.nav || this.root;
            current.dataset.scroll = String(this.lists.scrollTop);
        }
        const group = this.groups.get(name);
        if (name && !group) return this.showPage(name);
        this.section = name;
        this.detail = false;
        this.dialog.classList.add("pm-compact");
        delete this.dialog.dataset.section;
        this.backBtn.hidden = this.direct.hidden = this.body.hidden = this.tabs.hidden = true;
        this.title.textContent = name || "Paused";
        this.title.classList.toggle("pm-long", Boolean(name && name.length > 10));
        this.lists.hidden = false;
        const list = group?.nav || this.root;
        for (const nav of this.lists.children) nav.hidden = nav !== list;
        const target = [...list.children].find((b) => b.textContent === from) || list.firstElementChild;
        this._hint(this.pad);
        this.lists.scrollTop = from ? Number(list.dataset.scroll || 0) : 0;
        target.focus();
    }

    _back() {
        if (this.confirm.open) return this.confirm.close();
        if (this.controlsView.capturing) return this.controlsView.cancel();
        if (this.detail) {
            if (this.controlsView.backToList()) return;
            const sub = this.groups.get(this.section)?.root.dataset.subpage;
            return sub ? this._section(this.section, sub) : this._section("", this.section);
        }
        if (this.section) return this._section("", this.section);
        this.close();
    }

    _hint(pad) {
        this.pad = pad;
        const back = this.section ? "Back" : "Resume";
        const hint = pad ? formatPadLabel("A") + "  Select    " + formatPadLabel("B") + "  " + back
            : "Enter  Select    Esc  " + back;
        const text = this.detail && this.section === "Gear"
            ? (pad ? formatPadLabel("A") : "Enter") + "  Equip"
            : hint + (pad && this.detail ? "    " + this.controlsView.bumpers + "  Sections" : "");
        if (this.hint.textContent !== text) this.hint.textContent = text;
        this.dialog.classList.toggle("pm-pad", !!pad);
    }

    showPage(name) {
        const sub = this.subpages.get(name);
        const index = this.pages.findIndex((p) => p.name === (sub?.group || name));
        if (index < 0) return false;
        this._page(index, sub ? name : undefined);
        return true;
    }

    _page(i, destination) {
        if (this.confirm.open || this.controlsView.capturing) return;
        const n = this.pages.length;
        i = ((i % n) + n) % n;
        // On the solo course Ride Modes has only direct actions, even when reached by bumper.
        if (MILL && this.pages[i].name === "Ride Modes") return this._section("Ride Modes");
        if (!this.detail) {
            const current = this.groups.get(this.section)?.nav || this.root;
            current.dataset.scroll = String(this.lists.scrollTop);
        }
        this.pageIndex = i;
        const { name, panel } = this.pages[i];
        this.section = name;
        this.detail = true;
        this.dialog.classList.remove("pm-compact");
        this.lists.hidden = true;
        this.backBtn.hidden = this.direct.hidden = this.body.hidden = this.tabs.hidden = false;
        panel._refresh?.(destination);
        this.title.textContent = name;
        this.title.classList.toggle("pm-long", name.length > 10);
        this.dialog.dataset.section = name;
        this.pages.forEach((p, k) => { p.panel.hidden = k !== i; });
        this.tabs.replaceChildren();
        this.tabs.setAttribute("aria-label", name);
        // Keep the choices inside the section. Bumpers still switch whole sections.
        for (const [label, sub] of this.subpages) {
            if (sub.group !== name) continue;
            const item = button(label, () => this.showPage(label), "pm-tab");
            item.setAttribute("aria-current", String(label === panel.dataset.subpage));
            item.tabIndex = label === panel.dataset.subpage ? 0 : -1;
            item.addEventListener("keydown", (e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                e.preventDefault();
                this._switchTab(e.key === "ArrowRight" ? 1 : -1);
            });
            this.tabs.append(item);
        }
        this.tabs.hidden = !this.tabs.childElementCount;
        this._hint(this.pad);
        this.body.scrollTop = 0;
        const current = this.tabs.querySelector('[aria-current="true"]');
        const first = [...panel.querySelectorAll("button:enabled, select:enabled")].find(e => e.offsetParent && e.tabIndex >= 0);
        (current || first || this.backBtn).focus({ preventScroll: true });
        current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    _switchTab(step) {
        const items = [...this.tabs.children];
        const index = items.indexOf(document.activeElement);
        items[(index + step + items.length) % items.length]?.click();
    }

    _turn(step) {
        const index = this.pages.findIndex((p) => p.name === this.section);
        this._page(index < 0 ? (step > 0 ? 0 : -1) : index + step);
    }

    _switchCourse() {
        const label = MILL ? "Ride the infinite mountain" : "Ride Mill Creek";
        const summary = MILL ? "Return to free riding, daily runs and multiplayer."
            : "A solo descent through the timber mill. Clear both creek lips and finish without falling.";
        const loss = this.runs.state === "free" ? "" : " Your current run will end without a result.";
        const room = ["in", "joining"].includes(this.net?.state) ? " You'll leave the room." : "";
        this.ask(label, summary + loss + room, () => {
            // Seeds, challenge hashes and room invitations belong to the old session.
            location.assign(location.pathname + (MILL ? "" : "?track=mill"));
        });
    }

    _career() {
        const panel = el("section", { className: "pm-modes career" });
        const status = el("p", { role: "status" });
        const rider = (slot) => slot ? "Rider " + slot : "Original rider";
        const choose = (slot) => {
            const fresh = slot === "new";
            const title = fresh ? "Start a new career" : "Ride as " + rider(slot);
            const loss = (this.runs.state !== "free" ? "Your current run will end without a result. " : "") +
                (["in", "joining"].includes(this.net?.state) ? "You’ll leave the room. " : "");
            this.ask(title, loss + "Your other riders and their gear stay saved on this device.", () => {
                if (selectCareer(slot)) location.assign(location.pathname + (slot ? "?career=start" : ""));
                else status.textContent = "Couldn’t save the rider. Check browser storage before starting a career.";
            });
        };
        panel.append(el("h2", { textContent: rider(careers.active) }), status);
        status.setAttribute("aria-live", "polite");
        if (careers.active) this.runs.game.features.by.goals.careerPanel(this, panel);
        else panel.append(el("p", { textContent: "Start with rentals on the bunny hill. Earn money from trick clips, buy your first board and attract sponsors. Your original gear and records stay here." }));
        if (careers.active) panel.append(el("h2", { textContent: "Saved riders" }));
        panel.append(button("Start a new career", () => choose("new"), "pm-mode"));
        for (let i = careers.count; i >= 0; i--) {
            if (i !== careers.active) panel.append(button("Switch to " + rider(i), () => choose(i), "pm-mode"));
        }
        return panel;
    }

    startRun(id = this.runs.mode.id) {
        const season = this.runs.game?.features?.by?.goals?.season;
        const mode = MODES.get(id);
        if (!mode) return;
        const name = id === "score" ? "timed run" : mode.name;
        const start = () => {
            this.runs.pick(id);
            this.close();
            this._wantRun = true;
        };
        this.confirmRun((this.runs.state !== "free" && this.runs.mode.id === id ? "Restart " : "Start ") + name, () => {
            const board = this.runs.game?.features?.by?.goals?.board;
            if (!board || id === "lesson") return start();
            if (season && !season.passed) {
                this.ask("Start a practice run", "You can ride this event now. Finish the bunny hill lesson in Career before earning clip money or goals.", start);
                return;
            }
            const d = this.confirm;
            const choose = (goal) => {
                if (!board.choose(goal)) return;
                d.close();
                start();
            };
            const options = board.open.filter(o => !o.done).map(o => {
                const pick = button(board.text(o), () => choose(o.id));
                if (o.id === board.selected) pick.autofocus = true;
                return pick;
            });
            d.replaceChildren(el("h1", { id: "pm-question", textContent: "Choose a goal" }),
                el("p", { id: "pm-loss", textContent: season
                    ? "Land tricks to earn clip money. Finish your chosen goal for a $55 bonus."
                    : `Start ${name} with one goal. Meet it and finish the run to earn gear.` }),
                ...options, button("Start without a goal", () => choose("")), button("Cancel", () => d.close()));
            d.showModal();
        });
    }

    confirmRun(label, accept) {
        if (this.runs.state === "free") return accept();
        this.ask(label, "Your current run will end without a result.", accept);
    }

    ask(label, loss, accept) {
        const d = this.confirm;
        const cancel = button("Cancel", () => d.close());
        cancel.autofocus = true;
        d.replaceChildren(el("h1", { id: "pm-question", textContent: label + "?" }),
            el("p", { id: "pm-loss", textContent: loss }), cancel,
            button(label, () => { d.close(); accept(); }));
        d.showModal();
    }

    _history() {
        const box = el("section", { className: "pm-history" });
        const rows = [...this.runs.history].reverse();
        const list = el("ol");
        const older = button("Older runs", () => show(offset + 5));
        const newer = button("Newer runs", () => show(offset - 5));
        const page = el("p", { role: "status" });
        let offset = 0;
        function show(start) {
            offset = start;
            newer.disabled = !offset;
            older.disabled = offset + 5 >= rows.length;
            list.replaceChildren();
            for (const run of rows.slice(offset, offset + 5)) {
                const mode = MODES.get(run.mode || "score");
                const value = run.value ?? run.score;
                list.append(el("li", {}, [
                    el("strong", { textContent: mode?.name || run.mode }),
                    el("span", { textContent: new Date(run.at).toLocaleString() }),
                    el("b", { textContent: mode?.format?.(value) ?? value.toLocaleString() }),
                ]));
            }
            page.textContent = rows.length ? "Runs " + (offset + 1) + " to " + Math.min(offset + 5, rows.length) + " of " + rows.length
                : "Finish a run to save your first result.";
            if (start && older.disabled) newer.focus();
            if (!start && newer.disabled) older.focus();
        }
        const results = el("div", {}, [el("h2", { textContent: "Finished runs" }), page, list]);
        if (rows.length > 5) results.append(newer, older);
        show(0);
        box.append(results, this.historyView());
        return box;
    }

    /** Every way to ride, each a button with a line on what it is. */
    _buildModes() {
        const list = [...MODES.values()].filter((m) => m.id !== "mill").sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
        return el("section", { className: "pm-modes" }, list.map((m) => {
            const b = el("button", { type: "button", className: "pm-mode" }, [
                el("span", { className: "pm-mode-name", textContent: m.name }),
                el("span", { className: "pm-mode-blurb", textContent: m.blurb }),
            ]);
            b.onclick = () => this.startRun(m.id);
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
        this.room.hidden = !inRoom;
        this.room.textContent = inRoom ? "Room " + net.room + " is still playing." : "";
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
        if (MILL) this.runBtn.textContent = this.quitBtn.hidden ? "Start from the summit" : "Restart from the summit";
        else this.runBtn.textContent = this.quitBtn.hidden ? "Start a timed run" : "Restart " + (this.runs.mode.id === "score" ? "timed run" : this.runs.mode.name);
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
        this.pad = input.lastDevice === "gamepad";
        this._section("");
        this._prev = this._padState();
        this._repeat = 0.4;
        this.dialog.showModal();
        this.resumeBtn.focus();
    }

    close() {
        this.photo?.exit();
        if (this.confirm.open) this.confirm.close();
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

        if (this._careerWelcome === undefined) {
            this._careerWelcome = !MILL && careers.active && new URLSearchParams(location.search).get("career") === "start";
        }
        if (this._careerWelcome) {
            this._careerWelcome = false;
            history.replaceState(history.state, "", location.pathname);
            this.open();
            this.showPage("Career");
            this.dialog.querySelector(".career button:enabled")?.focus({ preventScroll: true });
        }
        if (this.photo?.active) { this.photo.controls(dt); return true; }
        const overlayUp = this.overlay.visible;
        if (!this.isOpen) {
            if (input.menuPressed && !overlayUp) this.open();
            else if (input.lockLost && this.started && !overlayUp) this.open();
        } else if (!this.confirm.open && !this.controlsView.capturing && input.menuPressed && (input.menuFromPad || !(document.activeElement instanceof HTMLInputElement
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

    _padState() {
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
        return now;
    }

    _pad(dt) {
        const now = this._padState();
        if (Object.values(now).some(Boolean)) {
            noteDevice("gamepad");
            this._hint(true);
        }
        if (now.b && !this._prev.b) {
            this._back();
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
        if (!this.confirm.open && !this.controlsView.capturing && now.lb && !this._prev.lb) this._turn(-1);
        if (!this.confirm.open && !this.controlsView.capturing && now.rb && !this._prev.rb) this._turn(1);
        this._prev = now;
    }

    _focusables() {
        // Only what is on the shown page, and only the selected page tab.
        const scope = this.confirm.open ? this.confirm : this.dialog.querySelector("dialog[open]") || this.dialog;
        return [...scope.querySelectorAll("button, input, select")]
            .filter((e) => !e.disabled && e.offsetParent !== null && e.tabIndex >= 0);
    }

    _move(step) {
        const list = this._focusables();
        if (!list.length) return;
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
        } else if (e?.closest(".gl-slots")) {
            const slots = [...e.parentElement.children];
            const target = slots[(slots.indexOf(e) + step + slots.length) % slots.length];
            target.click();
            target.focus();
        } else if (this.tabs.contains(e)) {
            this._switchTab(step);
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
