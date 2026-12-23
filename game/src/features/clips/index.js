import { actionPad, wireActions } from "../../ui/dialogActions.js";
import { onAction, bindingLabel, onChange } from '../../core/bindings.js';
/**
 * Instant clips: a big landing, a bail or a catch can be watched again from
 * film angles, and kept as a video.
 *
 *   recorder.js  the last 12 seconds, always running
 *   moments.js   which moments are worth it
 *   director.js  shots, cuts and slow motion
 *   playback.js  the clip in the live scene, and the live game put back
 *   video.js     the file
 *
 * Other features reach this as `game.features.by.clips`:
 *
 *   mark(label, weight, o)  call a moment as it happens. A weight of 1 gets
 *                           the prompt, 2 is a kill; `o` may set `points` and
 *                           `stats` (text), `kind` ("land", "bail", "kill",
 *                           "gap", "ride") and `air` (seconds of flight
 *                           before the call).
 *   playing                 true while a replay has the screen
 *
 * A feature with something of its own on the mountain can have it in the
 * replay by returning `replay` from its `create`:
 *
 *   replay: {
 *     save(old)    the state its meshes are drawn from, now. `old` is a state
 *                  this returned before and may be filled in again, or null.
 *                  Called 20 times a second while riding: keep it small.
 *     load(state)  draw that state. Called in the draw phase of every replay
 *                  frame, and once at the end with the state saved at the
 *                  start, which must put everything back.
 *   }
 */

import "./clips.css";
import { addOption } from "../../ui/options.js";
import { input } from "../../core/input.js";
import { Film } from "./director.js";
import { judge, beats, TELL } from "./moments.js";
import { LEAD_IN, Playback } from "./playback.js";
import { CLIP_MAX, Recorder } from "./recorder.js";
import { VideoMaker } from "./video.js";

/** Width over height of the film frame, and of it on a tall screen. */
const FRAME = 2.2, FRAME_TALL = 1.25;
/** Seconds the picture takes to go black, and to come back to the ride. */
const FADE = 0.16, BREATH = 0.5;
/** Seconds the prompt stays up. */
const PROMPT = 7;
/** Seconds ridden on after a moment before its clip is cut. */
const TAIL = { land: 2.3, gap: 2.3, rail: 1.8, bail: 2.7, kill: 2.9, ride: 1.2 };
/** Film seconds the last frame is held. */
const HOLD = 0.7;

function el(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    parent?.appendChild(e);
    return e;
}

export function create(game) {
    const clips = new Clips(game);
    return clips;
}

class Clips {
    constructor(game) {
        this.game = game;
        this.enabled = true;
        this.playing = false;
        this.stage = "";
        this._t = 0;
        this._want = false;
        this._pending = null;
        this._new = null;
        /** The best clip of this run or session, and the latest one. */
        this.best = null;
        this.last = null;
        this._promptT = 0;
        this._frameTime = 1 / 60;
        this._cam = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, fov: 1, dist: 6, shot: null };
        this._rect = { x: 0, y: 0, w: 1, h: 1 };
        this.view = document.getElementById("view");

        this.warmUp = () => this._warmUp();
        this.idle = (dt) => this._idle(dt);
        this.score = (dt) => this._score(dt);
        this.camera = () => this._camera();
        this.draw = (dt) => this._draw(dt);
        this.mark = (label, weight = 1, o = {}) => this._mark(label, weight, o);

        addOption({ page: "Game", kind: "check", key: "replays", label: "Replays", def: true, apply: (v) => this._enable(v) });

        onAction('replay', () => {
            // Results and the replay panel keep their shortcut. The pause
            // menu owns its own focus; capture is suppressed by bindings.
            if (!this.game.menu?.isOpen) this._want = true;
        });
    }

    async _warmUp() {
        const g = this.game;
        this.recorder = new Recorder(g);
        this.tapes = [this.recorder.makeClip(), this.recorder.makeClip()];
        this.playback = new Playback(g);
        await this.playback.warmUp();
        this.video = new VideoMaker(g.sfx, (c, w, h) => this._paint(c, w, h));
        g.engine.onEndFrameObservable.add(() => {
            if (!this._steps) return;
            const n = this._steps;
            this._steps = 0;
            this.video.frame(n, this._newShot);
            this._newShot = false;
        });
        this._build();
    }

    /** Bytes held for the ring and the two clips. */
    get bytes() {
        return this.recorder.bytes + this.tapes.reduce((a, t) => a + t.bytes, 0);
    }

    // ------------------------------------------------------------------- page
    _build() {
        const g = this.game;
        this.frameEl = el("div", "clip-frame", document.body);
        this.titleEl = el("div", "clip-title", this.frameEl);
        this.nameEl = el("div", "clip-name", this.titleEl);
        this.pointsEl = el("div", "clip-points", this.titleEl);
        this.statsEl = el("div", "clip-stats", this.titleEl);
        this.skipEl = el("div", "clip-skip", document.body, `${bindingLabel("replay",{device:"keyboard"})} or ${bindingLabel("pause",{device:"keyboard"})}: skip`);
        this.blackEl = el("div", "clip-black", document.body);

        this.promptEl = el("div", "clip-prompt", g.hud.region("bottom").parentElement);
        this.replayKeyEl = el("span", "clip-key", this.promptEl, bindingLabel("replay",{device:"keyboard"}));
        onChange(()=>{this.replayKeyEl.textContent=bindingLabel("replay",{device:"keyboard"});this.skipEl.textContent=input.pad?`${bindingLabel("shove",{device:"gamepad"})}: skip`:`${bindingLabel("replay",{device:"keyboard"})} or ${bindingLabel("pause",{device:"keyboard"})}: skip`;});
        el("span", "", this.promptEl, "Watch the replay");

        // The end of the film: keep it, see it again, or ride on.
        const d = (this.panel = el("dialog", "pm clip-panel", document.body));
        wireActions(d);
        d.setAttribute("aria-labelledby", "clip-panel-title");
        this.headEl = el("h1", "", el("div", "pm-head", d));
        this.headEl.id = "clip-panel-title";
        const body = el("div", "pm-body", d);
        this.statusEl = el("p", "pm-status", body);
        this.statusEl.setAttribute("role", "status");
        const row = el("div", "pm-actions", body);
        const button = (text, fn, cls = "") => {
            const b = el("button", cls, row, text);
            b.type = "button";
            b.addEventListener("click", fn);
            return b;
        };
        this.saveBtn = button("Save video", () => this._save(), "pm-primary");
        this.shareBtn = button("Share", () => this._share());
        this.againBtn = button("Watch again", () => this._again());
        this.backBtn = button("Back to riding", () => this._leave());
        d.addEventListener("cancel", (e) => {
            e.preventDefault();
            this._leave();
        });

        this.bestBtn = el("button", "", g.results.actions, "Watch the best moment");
        this.bestBtn.type = "button";
        this.bestBtn.hidden = true;
        this.bestBtn.addEventListener("click", () => this.play(this.best));
    }

    _enable(on) {
        this.enabled = !!on;
        if (on || !this.recorder) return;
        this._pending = null;
        this._promptT = 0;
        this.recorder.flush();
        this.recorder.ring.clear();
        this._syncButton();
    }

    _syncButton() {
        if (!this.bestBtn) return;
        this.bestBtn.hidden = !(this.enabled && this.best);
        this.bestBtn.textContent = this.best?.info.kind === "kill" ? "Watch the Drifthound catch"
            : this.best?.info.kind === "bail" ? "Watch the crash" : "Watch the best moment";
    }

    // ---------------------------------------------------------------- moments
    _mark(label, weight, o) {
        if (!this.enabled || !this.recorder || this.playing) return;
        const kind = o.kind || "land";
        this._propose({ kind, title: label, points: o.points || "", stats: o.stats || "", weight, air: o.air || 0 });
    }

    /** A moment just happened: keep it if it beats the one still running out. */
    _propose(m) {
        const p = this._pending;
        if (!beats(m, p)) return;
        const at = this.recorder.time;
        this._pending = { ...m, at, from: at - m.air, due: at + (TAIL[m.kind] ?? 2) };
    }

    _score(dt) {
        if (!(dt > 0) || !this.enabled) return;
        const g = this.game;
        if (!g.tricks.events.length) return;
        const m = judge(g.tricks.events, g.character, g.tricks.records, g.hound?.state === "kill");
        if (m) this._propose(m);
    }

    /** Cut the pending moment out of the ring, if it is one to keep. */
    _commit() {
        const m = this._pending;
        this._pending = null;
        if (!m) return;
        // A catch can end the run while a trick is still copying. File
        // that tape before choosing which of the two tapes can be reused.
        if (this._new) {
            this.recorder.flush();
            this._filed();
        }
        if (m.weight < TELL && !beats(m, this.best?.info)) return;
        const start = Math.min(m.from - 2.4, m.at - 4) - LEAD_IN;
        this._new = this._cut(m, this.recorder.time - start);
    }

    _cut(info, seconds) {
        const tape = this.tapes.find((t) => t !== this.best) || this.tapes[0];
        if (tape === this.last) this.last = null;
        this.recorder.cut(tape, Math.min(CLIP_MAX, seconds));
        tape.info = info;
        return tape;
    }

    _filed() {
        const c = this._new;
        this._new = null;
        this.last = c;
        if (c.info.weight >= TELL) this._promptT = PROMPT;
        if (beats(c.info, this.best?.info)) this.best = c;
    }

    // ----------------------------------------------------------------- phases
    _draw(dt) {
        if (this.playback.clip) {
            this.playback.draw(this.game.rig.camera.position, this.stage !== "film");
            return;
        }
        if (this.stage || !this.enabled) return;
        const g = this.game, r = this.recorder;
        for (const ev of g.runs.events) if (ev.kind === "runStart") this._newRun();
        if (dt > 0) {
            r.frame(dt);
            if (this._pending && r.time >= this._pending.due) this._commit();
        }
        for (const ev of g.runs.events) {
            if (ev.kind !== "runEnd") continue;
            // The world stops here, so what is still running out is cut now.
            this._commit();
            r.flush();
            if (this._new) this._filed();
            this._syncButton();
            // The results have a button for it.
            this._promptT = 0;
        }
        if (this._new && !r._job) this._filed();
        if (this._promptT > 0) this._promptT -= dt;
        // V is a key: on a pad the way in is the results screen.
        this.promptEl.classList.toggle("on", this._promptT > 0 && !input.pad);
    }

    _newRun() {
        this._new = null;
        this._pending = null;
        this.best = null;
        this._promptT = 0;
        this._syncButton();
    }

    _idle(dt) {
        const g = this.game, want = this._want;
        this._want = false;
        if (!this.stage) {
            this._frameTime += (dt - this._frameTime) * 0.05;
            if (want && this.enabled && !g.menu.isOpen && !g.overlay.visible) {
                if (g.results.isOpen) this.play(this.best);
                else this.play(this._promptT > 0 ? this.last : this._latest());
            }
            if (!this.stage) return false;
        }
        // The pause menu must not open over a replay.
        const skip = want || input.menuPressed || input.shovePressed;
        input.menuPressed = false;
        input.jumpPressed = false;
        input.lockLost = false;
        this.playback.unswap();
        // A run began meanwhile (a friend in the room started one): the ride has the screen.
        if (g.runs.stats !== this._run) {
            this._run = g.runs.stats;
            this._fromResults = false;
            if (!["back", "home", "open"].includes(this.stage)) this._leave();
        }
        this._t += dt;
        this[`_${this.stage}`](dt, skip, want);
        return !!this.stage;
    }

    /** The last few seconds, whatever they were. */
    _latest() {
        const r = this.recorder;
        if (r.held < 3) return null;
        this._pending = null;
        const c = this._cut({ kind: "ride", title: "", points: "", stats: "", weight: 0, at: r.time, from: r.time }, 8 + LEAD_IN);
        r.flush();
        this.last = c;
        return c;
    }

    /** Put a clip on. */
    play(clip) {
        if (!clip || this.stage || !clip.n) return false;
        const g = this.game;
        this.recorder.flush();
        if (this._new) this._filed();
        this.clip = clip;
        this.playing = true;
        this._promptT = 0;
        this.promptEl.classList.remove("on");
        this._fromResults = g.results.isOpen;
        this._run = g.runs.stats;
        if (this._fromResults) g.results.close();
        this.backBtn.textContent = this._fromResults ? "Back to results" : "Back to riding";
        this.playback.hold();
        this._roll();
        return true;
    }

    _go(stage) {
        this.stage = stage;
        this._t = 0;
    }

    /** Fade out, and get the encoder going meanwhile. */
    _roll() {
        this.fps = this._frameTime > 1 / 45 ? 30 : 60;
        this.file = null;
        this._fit();
        const big = this._rect.w * (this.view.width / this.view.clientWidth) > 1400;
        this._ready = undefined;
        // An answer that comes after this film has begun, or for an earlier one, is too late.
        const roll = (this._rolls = (this._rolls || 0) + 1);
        const on = (ok) => {
            if (roll !== this._rolls || this._ready !== undefined) return;
            this._ready = ok;
            if (ok) this.fps = this.video.fps;
        };
        this.video.open(big ? 1920 : 1280, big ? 1080 : 720, this.fps).then(on, () => on(false));
        this.blackEl.classList.add("on");
        this._go("close");
    }

    _close() {
        if (this._t < FADE) return;
        const i = this.clip.info;
        this.nameEl.textContent = i.title;
        this.nameEl.style.fontSize = `calc(var(--fh) * ${(11 * shrink(i.title)).toFixed(2)})`;
        this.pointsEl.textContent = i.points;
        this.statsEl.textContent = i.stats;
        this.titleEl.dataset.kind = i.kind;
        this.titleEl.classList.remove("on");
        document.body.classList.add("clip-on");
        this.film = this._reel = null;
        if (this.playback.clip) this.playback.end();
        this.playback.begin(this.clip);
        this._go("load");
    }

    _load(dt, skip) {
        if (skip) return this._leave();
        // The encoder gets two seconds; without it the replay plays all the same.
        if (!this._reel && (!this.playback.ready() || (this._ready === undefined && this._t < 2))) return;
        const film = (this._reel ??= new Film(this.clip, this.game, LEAD_IN)), pb = this.playback;
        if (film.start > Math.max(pb.t, this.clip.start + LEAD_IN) + 0.05) {
            // The film opens later than the clip: ride there, in the dark, so
            // the tracks behind the rider are whole.
            pb.seek(Math.max(pb.t + 0.08, this.clip.start + LEAD_IN));
            return;
        }
        this.film = film;
        pb.seek(film.start);
        this._held = 0;
        this._acc = 0;
        this._shot = null;
        this._clock = 0;
        this._titled = false;
        this.blackEl.classList.remove("on");
        document.body.classList.add("clip-rolling");
        this.skipEl.textContent = input.pad ? `${bindingLabel("shove",{device:"gamepad"})}: skip` : `${bindingLabel("replay",{device:"keyboard"})} or ${bindingLabel("pause",{device:"keyboard"})}: skip`;
        this._ready ??= false;
        if (this._ready) this.video.start();
        this._go("film");
        this._steps = this._ready ? 1 : 0;
    }

    _film(dt, skip) {
        if (skip) return this._leave();
        // On the grid of the file while recording, so every frame in it is a
        // frame that was shown; on the clock of the display otherwise.
        const step = 1 / this.fps, film = this.film;
        let n = 1, h = dt;
        if (this._ready) {
            this._acc += dt;
            n = Math.min(6, Math.floor(this._acc / step + 0.25));
            this._acc = Math.min(this._acc - n * step, step);
            h = step;
        }
        let t = this.playback.t;
        for (let i = 0; i < n; i++) {
            if (t < film.end - 1e-3) t += h * film.rate(t);
            else this._held += h;
        }
        this._clock += n * h;
        this.playback.seek(t);
        const i = this.clip.info;
        const titled = this._titled;
        this._titled = !!i.title && t >= Math.min(film.end - 0.4, i.at + (i.kind === "kill" ? 0.7 : 0.3));
        if (this._titled && !titled) this._titledAt = this._clock;
        this.titleEl.classList.toggle("on", this._titled);
        this._steps = this._ready ? n : 0;
        if (this._held < HOLD) return;
        this._steps = 0;
        document.body.classList.remove("clip-rolling");
        this._offer();
    }

    /** The film is over: finish the file and show what can be done with it. */
    _offer() {
        this._go("panel");
        this.saveBtn.disabled = this.shareBtn.disabled = true;
        this.saveBtn.hidden = !this._ready;
        this.shareBtn.hidden = true;
        this.statusEl.textContent = this._ready ? "Making the video" : "This browser cannot record video.";
        if (document.pointerLockElement) document.exitPointerLock();
        // The panel sits where the words were, and says them itself.
        this.titleEl.classList.remove("on");
        this.headEl.textContent = this.clip.info.title || "Replay";
        this.panel.showModal();
        this._pad = {};
        this._armed = 0.35;
        this.backBtn.focus();
        if (!this._ready) return;
        const clip = this.clip;
        this.video.finish().catch(() => null).then((f) => {
            if (this.stage !== "panel" || this.clip !== clip) return;
            if (!f) {
                this.statusEl.textContent = "The video could not be made.";
                return;
            }
            this.file = { ...f, name: `${fileName(clip.info)}.${f.ext}` };
            this.statusEl.textContent = `${f.seconds.toFixed(1)} s, ${f.width} \u00d7 ${f.height}, ${(f.blob.size / 1e6).toFixed(1)} MB`;
            this.saveBtn.disabled = false;
            this._shared = new File([f.blob], this.file.name, { type: f.blob.type });
            this.shareBtn.hidden = !navigator.canShare?.({ files: [this._shared] });
            this.shareBtn.disabled = false;
            if (document.activeElement === this.backBtn) this.saveBtn.focus();
        });
    }

    _panel(dt, skip, want) {
        this._armed -= dt;
        if (want && this.file) this._save();
        this._pads();
    }

    _save() {
        if (!this.file) return;
        const url = URL.createObjectURL(this.file.blob);
        const a = el("a", "", document.body);
        a.href = url;
        a.download = this.file.name;
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        this.statusEl.textContent = `Saved as ${this.file.name}`;
        this.backBtn.focus();
    }

    async _share() {
        try {
            await navigator.share({ files: [this._shared], title: this.clip.info.title || "Neon Powder" });
        } catch { /* the player closed the share sheet */ }
    }

    _again() {
        this.panel.close();
        this._roll();
    }

    /** Back to where the player was, by way of black. */
    _leave() {
        if (this.panel.open) this.panel.close();
        document.body.classList.remove("clip-rolling");
        this._steps = 0;
        this.video.close();
        this.file = this._shared = null;
        this.blackEl.classList.add("on");
        this._go("back");
    }

    _back() {
        if (this._t < FADE) return;
        this.film = null;
        this.playback.end();
        document.body.classList.remove("clip-on");
        this._go("home");
    }

    _home() {
        if (this.playback.clip === null && !this.playback.home()) return;
        this.blackEl.classList.remove("on");
        if (this._fromResults) {
            this.game.results.open();
            this._done();
            return;
        }
        this.view.focus();
        this._go("open");
    }

    /** The live picture again, still for a moment, so nobody lands blind. */
    _open() {
        if (this._t >= BREATH) this._done();
    }

    _done() {
        this.playback.release();
        this.clip = null;
        this.playing = false;
        this.stage = "";
    }

    _pads() {
        const now = actionPad();
        const all = [...this.panel.querySelectorAll("button")].filter((b) => !b.disabled && !b.hidden);
        const was = this._pad;
        this._pad = now;
        if (this._armed > 0) return;
        const step = (now.right && !was.right ? 1 : 0) - (now.left && !was.left ? 1 : 0);
        if (step) all[(all.indexOf(document.activeElement) + step + all.length) % all.length]?.focus();
        if (now.a && !was.a && document.activeElement instanceof HTMLButtonElement) document.activeElement.click();
        else if (now.b && !was.b) this._leave();
    }

    // ---------------------------------------------------------------- picture
    /** Where the film frame sits on the page. */
    _fit() {
        const W = this.view.clientWidth, H = this.view.clientHeight;
        const a = W / H < FRAME_TALL ? FRAME_TALL : FRAME, r = this._rect;
        r.w = Math.min(W, H * a);
        r.h = r.w / a;
        r.x = (W - r.w) / 2;
        r.y = (H - r.h) / 2;
        const s = this.frameEl.style;
        s.left = `${r.x}px`; s.top = `${r.y}px`; s.width = `${r.w}px`; s.height = `${r.h}px`;
        s.setProperty("--fh", `${r.h / 100}px`);
    }

    _camera() {
        if (!this.playback.clip) return;
        this.playback.swap();
        const g = this.game, cam = g.rig.camera, post = g.post, at = this.playback.at;
        if (!this.film) {
            cam.position.set(at.x, at.y + 4, at.z - 7);
            cam.rotation.set(0.3, 0, 0);
            return;
        }
        this._fit();
        const f = this.film.frame(this.playback.t, this._cam);
        const dx = f.tx - f.x, dy = f.ty - f.y, dz = f.tz - f.z;
        // The words take the left of the frame, so the rider moves over.
        const u = this._titled ? Math.min(1, Math.max(0, (this._clock - this._titledAt) / 0.7)) : 0;
        const over = Math.atan(0.26 * u * u * (3 - 2 * u) * Math.tan(f.fov / 2) * (this._rect.w / this._rect.h));
        cam.position.set(f.x, f.y, f.z);
        cam.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz) - over, 0);
        // The lens is given for the film frame; the scene fills the window.
        cam.fov = 2 * Math.atan(Math.tan(f.fov / 2) * (this.view.clientHeight / this._rect.h));
        // Focus on the rider; a longer lens throws more of the hill out.
        const d = f.dist, long = Math.min(1, 0.55 / f.fov);
        post.lens = this._lens || (this._lens = { start: 0, full: 0, coc: 0 });
        post.lens.start = d * 1.5 + 4;
        post.lens.full = d * 5 + 45;
        post.lens.coc = 0.0035 + 0.0035 * long;
        post.focusDist = d * 0.9;
        if (f.shot !== this._shot) {
            this._shot = f.shot;
            this._newShot = true;
            post.resetHistory();
        }
    }

    /** One frame of the file: the picture in its bars, and the words. */
    _paint(c, w, h) {
        const v = this.view, r = this._rect, k = v.width / v.clientWidth;
        const s = Math.min(w / r.w, h / r.h), fw = r.w * s, fh = r.h * s, x = (w - fw) / 2, y = (h - fh) / 2;
        c.fillStyle = "#050309";
        c.fillRect(0, 0, w, h);
        c.drawImage(v, r.x * k, r.y * k, r.w * k, r.h * k, x, y, fw, fh);
        c.textBaseline = "alphabetic";
        const bar = y > 30 ? y : 0;
        if (bar) {
            c.font = `400 ${Math.round(bar * 0.42)}px "Sedgwick Ave Display"`;
            c.textAlign = "right";
            c.fillStyle = "#a99cc8";
            c.fillText("Neon Powder", w - fw * 0.03, h - bar * 0.34);
        }
        if (!this._titled) return;
        const i = this.clip.info, u = fh / 100, bad = i.kind === "bail" || i.kind === "kill";
        const left = x + fw * 0.045;
        let base = y + fh * 0.93;
        c.textAlign = "left";
        c.shadowColor = "rgba(10, 4, 22, 0.75)";
        c.shadowBlur = u * 1.2;
        c.shadowOffsetY = u * 0.5;
        const line = (text, size, font, color) => {
            c.font = `${font.replace("$", String(Math.round(size)))}`;
            c.fillStyle = color;
            c.fillText(text, left, base - size * 0.22);
            base -= size * 1.12;
        };
        if (i.stats) { line(i.stats, u * 4.2, '700 $px "Barlow"', "#e8e2fb"); base -= u; }
        if (i.points) line(i.points, u * 8, '800 $px "Barlow"', bad ? "#ffc2cf" : "#22f3ff");
        const size = u * 11 * shrink(i.title), color = bad ? "#ff4d6d" : i.kind === "gap" ? "#22f3ff" : "#ff2bd1";
        c.font = `400 ${Math.round(size)}px "Sedgwick Ave Display"`;
        const rows = wrap(c, i.title, fw * 0.72);
        for (let q = rows.length - 1; q >= 0; q--) line(rows[q], size, '400 $px "Sedgwick Ave Display"', color);
        c.shadowColor = "transparent";
        c.shadowBlur = c.shadowOffsetY = 0;
    }
}

/** Long trick names are set smaller: 1 down to about half. */
const shrink = (s) => Math.max(0.52, Math.min(1, 26 / Math.max(1, s.length)));

function wrap(c, text, width) {
    const rows = [""];
    for (const word of text.split(" ")) {
        const next = rows[rows.length - 1] ? `${rows[rows.length - 1]} ${word}` : word;
        if (rows[rows.length - 1] && c.measureText(next).width > width) rows.push(word);
        else rows[rows.length - 1] = next;
    }
    return rows;
}

/** neon-powder-backflip-indy-2026-12-21 */
function fileName(info) {
    const slug = (info.title || "last ride").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
    const d = new Date(), two = (n) => String(n).padStart(2, "0");
    return `neon-powder-${slug || "clip"}-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
