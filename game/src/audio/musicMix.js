/**
 * What the music goes through, and what is played on top of it.
 *
 *   track -> tone -> shelves -> high-pass (x2) -> pan -+-> dry ----------+-> bail -> out
 *                                                      +-> flanger ------+
 *                                                      +-> echo, reverb -+
 *   roll, hats, heartbeat, the landing hit ------------------------------+
 *
 * `update` is called once a frame with what the rider is doing (`Ride` below)
 * and moves everything by `setTargetAtTime` alone, which always starts from
 * where a value is now, so nothing steps and nothing clicks.
 *
 * The added percussion is placed on the track's beat grid, ahead of time and
 * to the sample. Works on an OfflineAudioContext too: that is how
 * tools/checks/music.mjs measures it.
 */

import { BEATS_PER_BAR } from "./tracks.js";

/** High-pass while the board is up: where it lands at once, and where a long air takes it, Hz. */
const AIR_HP = 240;
const AIR_HP_TOP = 950;
/** Hang time that takes the tension all the way up, s. */
const AIR_FULL = 2.8;
/** The laid-back end of the tone filter, Hz. At full intensity it is open. */
const TONE_LOW = 3200;
const OPEN = 20000;
/** How far ahead percussion is placed, s: over two slow frames. */
const AHEAD = 0.1;
/** Bars of extra hats after a landing hit. */
const DROP_BARS = 2;

/**
 * @typedef {{
 *   on: boolean,          music reacts at all
 *   air: number,          seconds in a real air (0: on the snow, or only a hop)
 *   intensity: number,    0..1 from the style rank and speed
 *   rail: number, press: number,   0 or 1
 *   balance: number,      -1..1, the rail's or the manual's needle
 *   boost: number,        0..1
 *   chase: number,        0..1, how close the beast is
 *   aurora: number,       0..1
 * }} Ride
 */

/** @returns {Ride} */
export const calm = () => ({
    on: false, air: 0, intensity: 1, rail: 0, press: 0, balance: 0, boost: 0, chase: 0, aurora: 0,
});

const mix = (a, b, k) => a + (b - a) * k;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class MusicMix {
    /** @param {BaseAudioContext} ctx @param {AudioNode} dest @param {AudioBuffer} noise */
    constructor(ctx, dest, noise) {
        this.ctx = ctx;
        this.noise = noise;
        /** Beat grid: context time of a bar's first beat, and seconds a beat (0: no track). */
        this.t0 = 0;
        this.beat = 0;
        this.root = 55;

        const biquad = (type, f, q = 0.7071) => {
            const n = ctx.createBiquadFilter();
            n.type = type;
            n.frequency.value = f;
            n.Q.value = q;
            return n;
        };
        const gain = (v) => {
            const n = ctx.createGain();
            n.gain.value = v;
            return n;
        };

        // The track's own path.
        this.input = gain(1);
        this.tone = biquad("lowpass", OPEN, 0.5);
        this.low = biquad("lowshelf", 110);
        this.high = biquad("highshelf", 4500);
        // Two in a row with these Qs make one 24 dB an octave Butterworth.
        this.hp1 = biquad("highpass", 10, 0.54);
        this.hp2 = biquad("highpass", 10, 1.31);
        this.pan = ctx.createStereoPanner();
        this.sum = gain(1);
        this.input.connect(this.tone).connect(this.low).connect(this.high)
            .connect(this.hp1).connect(this.hp2).connect(this.pan).connect(this.sum);

        // Rails: a slow flanger, for the metal.
        this.flange = gain(0);
        const comb = ctx.createDelay(0.02);
        comb.delayTime.value = 0.0032;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.45;
        const depth = gain(0.0018);
        lfo.connect(depth).connect(comb.delayTime);
        lfo.start();
        this.pan.connect(this.flange).connect(comb).connect(this.sum);

        // Air and the aurora: an echo in time with the track, and a reverb.
        this.send = gain(0);
        this.echo = ctx.createDelay(1);
        this.echo.delayTime.value = 0.3;
        this.feedback = gain(0.42);
        const cut = biquad("highpass", 500);
        const verb = ctx.createConvolver();
        verb.buffer = space(ctx, 1.7);
        this.wet = gain(0.8);
        this.pan.connect(this.send);
        this.send.connect(this.echo).connect(cut).connect(this.feedback).connect(this.echo);
        cut.connect(this.wet);
        this.send.connect(verb).connect(this.wet);
        this.wet.connect(this.sum);

        // Percussion made here: noise through one filter for each voice.
        this.rollGain = gain(0);
        this.rollBp = biquad("bandpass", 1500, 0.9);
        this.rollBp.connect(this.rollGain).connect(this.sum);
        this.hatGain = gain(0);
        const hatHp = (this.hatHp = biquad("highpass", 7800));
        hatHp.connect(this.hatGain).connect(this.sum);
        this.heartGain = gain(0);
        this.heartGain.connect(this.sum);

        // A bail muffles all of it, then lets it back in.
        this.lp = biquad("lowpass", OPEN);
        this.out = gain(0);
        this.sum.connect(this.lp).connect(this.out).connect(dest);

        this.level = 1;
        this._bailT = -10;
        this._bailFor = 1;
        /** Extra hats until this context time. */
        this._dropUntil = 0;
        this._punch = 0;
        /** Percussion already placed: { src, t }. */
        this._placed = [];
        /** The next sixteenth note to look at. */
        this._step = -1;
        this._goal = new Map();
    }

    /**
     * Move a value toward `v`. The same goal again costs nothing: only a change
     * of a part in 200 is sent on.
     */
    _to(param, v, tau) {
        const last = this._goal.get(param);
        if (last !== undefined && Math.abs(v - last) <= 0.005 * Math.max(Math.abs(last), 0.02)) return;
        this._goal.set(param, v);
        param.setTargetAtTime(v, this.ctx.currentTime, tau);
    }

    /**
     * The beat grid of what is playing. Percussion placed on the old one that
     * has not sounded yet is dropped.
     * @param {number} t0 context time of a bar's first beat
     * @param {number} beat seconds, 0 for none
     */
    setGrid(t0, beat, root = this.root) {
        this.t0 = t0;
        this.root = root;
        if (beat && beat !== this.beat) this._to(this.echo.delayTime, beat * 0.75, 0.05);
        this.beat = beat;
        const now = this.ctx.currentTime;
        for (const p of this._placed) if (p.t > now) p.src.stop();
        this._placed.length = 0;
        this._step = -1;
    }

    /** The body slam: everything under water for `1.6 + hit` seconds. */
    bail(hit) {
        this._bailT = this.ctx.currentTime;
        this._bailFor = 1.6 + hit;
        this._dropUntil = 0;
    }

    /**
     * The drop: the low end back at once, a sub hit in the track's key and a
     * splash, then hats for two bars. `at` is when, `k` how big (0..1).
     */
    hit(at, k) {
        const ctx = this.ctx;
        const f = this.root;
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(f * 3, at);
        o.frequency.exponentialRampToValueAtTime(f, at + 0.07);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(0.32 + 0.24 * k, at + 0.004);
        g.gain.setTargetAtTime(0, at + 0.09, 0.11 + 0.08 * k);
        o.connect(g).connect(this.sum);
        o.start(at);
        o.stop(at + 1.2);

        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 4200;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0, at);
        sg.gain.linearRampToValueAtTime(0.07 + 0.09 * k, at + 0.003);
        sg.gain.setTargetAtTime(0, at + 0.02, 0.22 + 0.16 * k);
        s.connect(hp).connect(sg).connect(this.sum);
        s.start(at, 0.1);
        s.stop(at + 1.8);

        // The shelf punches with it, then settles.
        this.low.gain.setTargetAtTime(3 + 2 * k, at, 0.004);
        this._goal.delete(this.low.gain);
        this._punch = at + 0.25;
        this._dropUntil = this.beat ? at + DROP_BARS * BEATS_PER_BAR * this.beat - 0.02 : 0;
    }

    /** Far down and dull while a scene has the sound (features/hunt). */
    under = false;

    /** @param {Ride} r */
    update(r) {
        const t = this.ctx.currentTime;
        const air = r.on && r.air > 0;
        const ten = air ? clamp01(r.air / AIR_FULL) : 0;
        const i = r.on ? clamp01(Math.max(r.intensity, 0.92 * r.aurora, r.boost)) : 1;
        const chase = r.on ? r.chase : 0;
        const aur = r.on ? r.aurora : 0;

        // High-pass: out fast at the lift, then climbing with the hang time;
        // back in 25 ms. The aurora leaves a little more body in the air.
        const top = mix(AIR_HP, AIR_HP_TOP, ten) * mix(1, 0.7, aur);
        const hp = air ? top : 10;
        this._to(this.hp1.frequency, hp, air ? 0.05 : 0.007);
        this._to(this.hp2.frequency, hp, air ? 0.05 : 0.007);

        // Tone: opens with intensity and all the way in the air; the beast closes it.
        const tone = air ? OPEN : TONE_LOW * Math.pow(OPEN / TONE_LOW, i) * (1 - 0.6 * chase);
        const opening = tone > (this._goal.get(this.tone.frequency) || 0);
        this._to(this.tone.frequency, tone, air ? 0.12 : opening ? 0.7 : 1.6);
        if (t > this._punch) this._to(this.low.gain, r.on ? mix(-1, 1.5, i) + 3 * chase : 0, 0.3);
        this._to(this.high.gain, r.on ? (air ? 3 + 2 * ten : mix(-2, 1.5, i) + 2 * r.boost) : 0, 0.15);

        this._to(this.pan.pan, r.on ? 0.35 * r.balance * Math.max(r.rail, r.press) : 0, 0.08);
        this._to(this.flange.gain, r.on ? 0.55 * r.rail + 0.18 * r.boost : 0, 0.06);
        this._to(this.send.gain, air ? 0.16 + 0.3 * ten + 0.08 * aur : 0.13 * aur + (r.on ? 0.1 * r.press : 0), air ? 0.08 : 0.03);
        this._to(this.wet.gain, air || aur > 0.05 ? 0.8 : 0.45, 0.12);

        // The bail, by the clock on the wall, as the picture freezes under it.
        const since = t - this._bailT;
        const back = clamp01(since / this._bailFor);
        const low = this.under ? 320 : OPEN;
        this._to(this.lp.frequency, Math.min(low, back < 1 ? 420 * Math.pow(OPEN / 420, back) : OPEN), this.under ? 0.05 : 0.02);
        const duck = Math.min(this.under ? 0.16 : 1, back < 1 ? 0.35 + 0.65 * back : 1);
        this._to(this.out.gain, this.level * duck, since < 0.1 ? 0.004 : this.under ? 0.03 : 0.05);

        // Percussion levels.
        this._to(this.rollGain.gain, air ? 0.12 + 0.3 * ten * ten : 0, air ? 0.05 : 0.004);
        this._to(this.rollBp.frequency, 1300 + 3400 * ten, 0.1);
        const drop = r.on && t < this._dropUntil ? 1 : 0;
        const hats = air || !r.on ? 0 : Math.max(0.75 * clamp01((i - 0.55) / 0.35), 0.9 * drop);
        this._to(this.hatGain.gain, 0.085 * hats, hats ? 0.03 : 0.08);
        this._to(this.heartGain.gain, air ? 0.2 * chase : 0.55 * chase, 0.15);
        this._percussion(t, air ? r.air : 0, hats > 0.02, chase);
    }

    /** Place the sixteenths that fall inside the next AHEAD seconds. */
    _percussion(t, air, hats, chase) {
        while (this._placed.length && this._placed[0].t < t) this._placed.shift();
        if (!this.beat) return;
        const six = this.beat / 4;
        const from = Math.ceil((t + 0.003 - this.t0) / six);
        // A stall, or a new grid: pick up from here, do not catch up.
        if (this._step < from) this._step = from;
        for (; this.t0 + this._step * six < t + AHEAD; this._step++) {
            const at = this.t0 + this._step * six, n = this._step & 3, b = (this._step >> 2) & 3;
            if (air > 0) {
                // The roll: eighths, then sixteenths, then thirty-seconds.
                const h = air + at - t;
                if (n % 2 === 0 || h > 0.9) this._tick(this.rollBp, at, n === 0 ? 1 : 0.7, 0.03);
                if (h > 1.9) this._tick(this.rollBp, at + six / 2, 0.6, 0.02);
            } else if (hats) {
                this._tick(this.hatHp, at, n === 2 ? 1 : n === 0 ? 0.3 : 0.45, n === 2 ? 0.045 : 0.016);
            }
            // The beast: a heartbeat, on every other beat until it is close.
            if (chase > 0.05 && (n === 0 || n === 1) && (b % 2 === 0 || chase > 0.6)) this._thump(at, n ? 0.7 : 1);
        }
    }

    _tick(dest, at, level, decay) {
        const ctx = this.ctx;
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(level, at + 0.0015);
        g.gain.setTargetAtTime(0, at + 0.0015, decay);
        s.connect(g).connect(dest);
        s.start(at, (at * 7.3) % 1.5);
        s.stop(at + decay * 7);
        this._placed.push({ src: s, t: at });
    }

    _thump(at, level) {
        const ctx = this.ctx;
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(95, at);
        o.frequency.exponentialRampToValueAtTime(48, at + 0.06);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(level, at + 0.004);
        g.gain.setTargetAtTime(0, at + 0.03, 0.045);
        o.connect(g).connect(this.heartGain);
        o.start(at);
        o.stop(at + 0.4);
        this._placed.push({ src: o, t: at });
    }
}

/** A reverb's impulse: stereo noise that dies away, the highs first. */
function space(ctx, seconds) {
    const n = Math.floor(seconds * ctx.sampleRate);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    let seed = 7;
    for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        let y = 0;
        for (let i = 0; i < n; i++) {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            const k = i / n;
            y += (seed / 2147483648 - 1 - y) * (0.7 - 0.55 * k);
            d[i] = y * Math.pow(1 - k, 2) * Math.exp(-3.5 * k);
        }
    }
    return buf;
}
