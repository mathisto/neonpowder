/**
 * Music: a shuffled playlist of CC0 tracks (audio/tracks.js, credits in
 * public/music/CREDITS.md), played through the sound engine's AudioContext so
 * M mutes it too. N or the pad's View (Back) button skips a track. The name of
 * each track shows briefly at the bottom left.
 *
 * A track is decoded whole and played from memory, which lets it jump to the
 * sample. That is how a landing comes in on the beat: `land` moves the track to
 * its nearest bar line, so the downbeat arrives with the board instead of the
 * rider waiting for it. In the air the drums are filtered out and an echo rings
 * over the join, which covers a jump of at most half a bar.
 *
 * What the ride does to the sound is in musicMix.js; `ride` is what the
 * rider is doing, filled each frame by features/soundtrack. A bail muffles the
 * music for a moment whether or not the music reacts to the riding.
 *
 * Short loops repeat until they have filled `seconds`; full tracks play to
 * their end.
 */

import { TRACKS, BEATS_PER_BAR } from "./tracks.js";
import { MusicMix, calm } from "./musicMix.js";

const BASE = import.meta.env.BASE_URL + "music/";
const LEVEL = 0.55;
const TITLE_TIME = 4.5;
/** Crossfade into a jump, s; the bar line lands at its end. */
const LEAD = 0.006;
/** After a jump to a bar line, nearer jumps go to a beat for this many bars. */
const SETTLE = 3;

export class Music {
    /** @param {import("./sfx.js").Sfx} sfx */
    constructor(sfx) {
        this.sfx = sfx;
        /** Music level (the pause menu's volume times LEVEL). */
        this.level = LEVEL;
        /** Off while YouTube plays, or when the player turns it off. */
        this.enabled = true;
        /** What the rider is doing, for the mix. @type {import("./musicMix.js").Ride} */
        this.ride = calm();
        /** YouTube, when it plays: only its volume can follow the ride. */
        this.other = null;
        this.order = shuffle(TRACKS.map((_, i) => i));
        this.pos = -1;
        this.track = null;
        /** The track in memory, and the source and gain playing it. @type {AudioBuffer|null} */
        this.buffer = null;
        this.src = null;
        this._srcGain = null;
        /** Context time at which the track's position was 0. */
        this._t0 = 0;
        this._from = 0;
        this._jumped = -100;
        this._load = 0;
        this._fails = 0;
        this._ahead = null;
        this._played = 0;
        this._title = 0;
        this._volume = 1;
        this.label = document.createElement("div");
        this.label.className = "hud-track";
        document.body.appendChild(this.label);
        window.addEventListener("keydown", (e) => {
            if (e.code === "KeyN" && !e.repeat && this.mix && this.enabled) this.next();
        });
    }

    _init() {
        this.mix = new MusicMix(this.sfx.ctx, this.sfx.master, this.sfx.noise);
        this.mix.level = this.level;
        if (this.enabled) this.next();
    }

    /** Music volume, 0..1 (the menu slider). */
    setVolume(v) {
        this.level = LEVEL * v;
        if (this.mix) this.mix.level = this.level;
    }

    /** Turn the built-in tracks on or off (paused, not lost). */
    setEnabled(on) {
        if (on === this.enabled) return;
        this.enabled = on;
        if (!this.mix) return;
        if (!on) {
            this._from = this.src ? this.position() : 0;
            this._stop();
            this.mix.setGrid(0, 0);
        } else if (this.buffer) this._play(this._from);
        else this.next();
    }

    /** Seconds into the track. */
    position(t = this.sfx.ctx.currentTime) {
        const p = t - this._t0, L = this.track?.loop;
        return L ? ((p % L) + L) % L : p;
    }

    next() {
        this.pos = (this.pos + 1) % this.order.length;
        if (this.pos === 0 && this.track) this.order = shuffle(this.order);
        const track = TRACKS[this.order[this.pos]];
        const load = ++this._load;
        this._stop();
        this.buffer = null;
        this.track = track;
        const bytes = this._ahead?.file === track.file ? this._ahead.bytes : fetchBytes(track.file);
        this._ahead = null;
        bytes.then((b) => this.sfx.ctx.decodeAudioData(b)).then((buffer) => {
            if (load !== this._load) return;
            this._fails = 0;
            this.buffer = buffer;
            if (this.enabled) this._play(0);
            this._played = 0;
            this.label.textContent = `${track.title} · ${track.artist}`;
            this.label.classList.add("on");
            this._title = TITLE_TIME;
            // Fetch the next one now, so a change of track has no gap to speak of.
            const file = TRACKS[this.order[(this.pos + 1) % this.order.length]].file;
            this._ahead = { file, bytes: fetchBytes(file) };
            this._ahead.bytes.catch(() => {});
        }).catch(() => {
            // Skip one that will not load; give up when none does.
            if (load === this._load && ++this._fails < TRACKS.length) this.next();
        });
    }

    _stop(at = this.sfx.ctx.currentTime) {
        if (!this.src) return;
        this.src.onended = null;
        this._srcGain.gain.setTargetAtTime(0, at, 0.007);
        this.src.stop(at + 0.07);
        this.src = null;
    }

    /** Play from `pos` seconds into the track, which sounds at `at`. */
    _play(pos, at = this.sfx.ctx.currentTime + LEAD + 0.002) {
        const ctx = this.sfx.ctx, track = this.track;
        this._stop(at - LEAD);
        const src = ctx.createBufferSource();
        src.buffer = this.buffer;
        const g = ctx.createGain();
        const lead = pos > 0 || track.loop ? LEAD : 0;
        g.gain.setValueAtTime(0, at - LEAD);
        g.gain.linearRampToValueAtTime(track.gain, at - LEAD + (lead || 0.001));
        if (track.loop) {
            src.loop = true;
            src.loopEnd = Math.min(track.loop, this.buffer.duration);
        }
        src.connect(g).connect(this.mix.input);
        src.start(at - lead, pos >= lead ? pos - lead : track.loop ? src.loopEnd - lead + pos : 0);
        src.onended = () => { if (this.src === src) this.next(); };
        this.src = src;
        this._srcGain = g;
        this._t0 = at - pos;
        this.mix.setGrid(this._t0, 60 / track.bpm, track.root);
    }

    /**
     * The board is down: bring the track's nearest bar line to this moment (its
     * nearest beat, if it has only just jumped), with the drop on top.
     * @param {number} k 0..1, how big
     */
    land(k) {
        const ctx = this.sfx.ctx;
        if (!this.mix || ctx.state !== "running") return;
        const at = ctx.currentTime + LEAD + 0.002;
        if (this.src) {
            const beat = 60 / this.track.bpm, bar = beat * BEATS_PER_BAR;
            const unit = at - this._jumped > SETTLE * bar ? bar : beat;
            let n = Math.round(this.position(at) / unit);
            // Not into the last bars of a track that ends.
            const end = this.track.loop ? Infinity : this.buffer.duration - 2 * bar;
            while (n > 0 && n * unit > end) n--;
            if (unit === bar) this._jumped = at;
            this._play(this.track.loop ? (n * unit) % this.track.loop : n * unit, at);
        } else if (!this.other?.playing) return;
        this.mix.hit(at, k);
    }

    /** @param {number} dt @param {import("../character/controller.js").CharacterController} ch */
    update(dt, ch) {
        const ctx = this.sfx.ctx;
        if (!ctx || ctx.state !== "running") return;
        if (!this.mix) this._init();

        // The pad's View (Back) button skips, on the press.
        const pad = [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected);
        const back = !!pad?.buttons[8]?.pressed;
        if (back && !this._back && this.enabled) this.next();
        this._back = back;

        if (this.src && this.track.seconds) {
            this._played += dt;
            if (this._played > this.track.seconds) this.next();
        }

        if (ch.bailHit > 0) this.mix.bail(ch.bailHit);
        this.mix.update(this.ride);
        if (this.other?.playing) this._follow(dt, ch);

        if (this._title > 0) {
            this._title -= dt;
            if (this._title <= 0) this.label.classList.remove("on");
        }
    }

    /** YouTube's sound is out of reach, so its volume alone rides along. */
    _follow(dt, ch) {
        const r = this.ride;
        const want = ch.bail > 0 ? 0.35 : !r.on ? 1 : r.air > 0 ? 0.4 : 0.8 + 0.2 * Math.max(r.intensity, r.aurora);
        const rate = want > this._volume ? 4 : 5;
        this._volume += Math.sign(want - this._volume) * Math.min(Math.abs(want - this._volume), rate * dt);
        this.other.setRide(this._volume);
    }
}

async function fetchBytes(file) {
    const res = await fetch(BASE + file);
    if (!res.ok) throw new Error(`music: ${file} ${res.status}`);
    return res.arrayBuffer();
}

function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
        const j = (Math.random() * (i + 1)) | 0;
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
