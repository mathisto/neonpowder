/**
 * The avalanche mix layers rockslide and ice recordings over sub bass, the crack and its echoes, a rumble that is
 * felt before it is heard, the roar as it closes in, and the quiet under the
 * snow. Everything goes into the game's master bus, and nothing is built until
 * the first avalanche.
 */

const SMOOTH = 0.12;

export class AvalancheSound {
    /** @param {any} sfx */
    constructor(sfx) {
        this.sfx = sfx;
        this.on = false;
        this._muffled = 0;
    }

    /** Build the voices on whatever context the game (or a test) has. */
    _build() {
        const s = this.sfx, ctx = s.ctx;
        if (this.ctx === ctx) return true;
        // (An offline context, in the level check, starts out suspended.)
        if (!ctx || !s.master || (ctx.state === "suspended" && !ctx.startRendering)) return false;
        this.ctx = ctx;
        const g = (v, to) => {
            const n = ctx.createGain();
            n.gain.value = v;
            n.connect(to);
            return n;
        };
        const f = (type, hz, q, to) => {
            const n = ctx.createBiquadFilter();
            n.type = type; n.frequency.value = hz; n.Q.value = q;
            n.connect(to);
            return n;
        };
        this.bus = g(1, s.master);

        // Sub: two low tones that beat, and noise under 90 Hz, all shaken.
        this.sub = g(0, this.bus);
        const shake = g(0.62, this.sub);
        for (const [hz, v] of [[31, 0.5], [43.7, 0.34], [57, 0.12]]) {
            const o = ctx.createOscillator();
            o.frequency.value = hz;
            o.connect(g(v, shake));
            o.start();
        }
        s._loop(f("lowpass", 90, 0.6, g(2.2, shake)));
        const am = f("lowpass", 7, 0.7, g(3.4, shake.gain));
        s._loop(am);

        // Roar: broad noise, brighter the nearer it is, with a slow churn in it.
        this.roar = g(0, this.bus);
        this.roarLp = f("lowpass", 300, 0.4, this.roar);
        const churn = g(0.7, this.roarLp);
        s._loop(f("bandpass", 210, 0.35, churn));
        s._loop(f("bandpass", 900, 0.5, g(0.55, churn)));
        s._loop(f("lowpass", 3.2, 0.7, g(3.0, churn.gain)));

        // Hiss: the powder that runs ahead, only close by.
        this.hiss = g(0, this.bus);
        s._loop(f("highpass", 3200, 0.5, f("lowpass", 9000, 0.5, this.hiss)));

        // Under the snow: a far, hollow wind.
        this.under = g(0, this.bus);
        const uw = f("lowpass", 240, 0.8, this.under);
        s._loop(f("bandpass", 150, 1.6, uw));
        return true;
    }

    _to(param, v, k = SMOOTH) {
        param.setTargetAtTime(v, this.ctx.currentTime, k);
    }

    /**
     * @param {number} rumble 0..1 the ground shaking
     * @param {number} near 0..1 how close the front is
     * @param {number} surge 0..1
     */
    levels(rumble, near, surge = 0) {
        if (rumble <= 0 && !this.on) return;
        if (!this._build()) return;
        this.on = rumble > 0;
        const recorded = this.sfx.field?.nearby("slab", (0.23 * rumble + near * near) * (1 + 0.25 * surge), 0.76 + 0.25 * near);
        this._to(this.sub.gain, (recorded ? 0.19 : 0.62) * rumble);
        this._to(this.roar.gain, recorded ? 0 : (0.12 * rumble + 0.62 * near * near) * (1 + 0.25 * surge));
        this._to(this.roarLp.frequency, 260 + 2600 * near * near + 500 * surge * near);
        this._to(this.hiss.gain, 0.09 * Math.max(0, near - 0.55) / 0.45);
    }

    /** The slab lets go: a hard crack, a split running away, and echoes off the hill. */
    crack(near = 1) {
        if (!this._build()) return;
        this.sfx.field?.hit("crust", near, 0.51);
        const ctx = this.ctx, t0 = ctx.currentTime + 0.01;
        const out = ctx.createGain();
        out.gain.value = 0.56 * near;
        out.connect(this.bus);
        const wet = ctx.createDelay(1.5);
        wet.delayTime.value = 0.37;
        const fb = ctx.createGain();
        fb.gain.value = 0.42;
        const dull = ctx.createBiquadFilter();
        dull.type = "lowpass"; dull.frequency.value = 900;
        out.connect(wet);
        wet.connect(dull).connect(fb).connect(wet);
        dull.connect(this.bus);
        const hit = (at, level, hz, q, dur) => {
            const s = ctx.createBufferSource();
            s.buffer = this.sfx.noise;
            const f = ctx.createBiquadFilter();
            f.type = "bandpass"; f.frequency.value = hz; f.Q.value = q;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0, t0 + at);
            g.gain.linearRampToValueAtTime(level, t0 + at + 0.002);
            g.gain.exponentialRampToValueAtTime(0.0008, t0 + at + dur);
            s.connect(f).connect(g).connect(out);
            s.start(t0 + at, Math.random());
            s.stop(t0 + at + dur + 0.05);
        };
        hit(0, 1.0, 1700, 0.5, 0.09);
        hit(0.004, 0.9, 420, 0.7, 0.3);
        // The split runs off along the hill in smaller and smaller ticks.
        for (let i = 0; i < 9; i++) hit(0.06 + i * 0.045 + Math.random() * 0.03, 0.42 * 0.82 ** i, 2300 - i * 130, 1.2, 0.05);
        const o = ctx.createOscillator(), og = ctx.createGain();
        o.frequency.setValueAtTime(130, t0);
        o.frequency.exponentialRampToValueAtTime(34, t0 + 0.5);
        og.gain.setValueAtTime(0.9, t0);
        og.gain.exponentialRampToValueAtTime(0.001, t0 + 1.1);
        o.connect(og).connect(out);
        o.start(t0);
        o.stop(t0 + 1.2);
        setTimeout(() => {
            out.disconnect(); fb.disconnect(); dull.disconnect();
        }, 5000);
    }

    /** Taken: one heavy blow as it closes over. */
    bury() {
        if (!this._build()) return;
        const ctx = this.ctx, t = ctx.currentTime;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(90, t);
        o.frequency.exponentialRampToValueAtTime(26, t + 0.9);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.5, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
        o.connect(g).connect(this.bus);
        o.start(t);
        o.stop(t + 1.7);
    }

    /**
     * How far under the snow the ears are, 0..1. The whole mix, music and all,
     * goes through one low-pass on the master (sfx.muffle) where it is there.
     */
    muffle(k) {
        if (k === this._muffled || (k > 0 && !this._build())) return;
        this._muffled = k;
        if (!this.ctx) return;
        this._to(this.under.gain, 0.5 * k, 0.5);
        const lp = this.sfx.muffle;
        if (lp) this._to(lp.frequency, k > 0 ? 20000 * (260 / 20000) ** k : 22000, k > 0 ? 0.18 : 0.3);
    }

    /** Everything quiet again. */
    stop() {
        this.levels(0, 0);
        this.muffle(0);
    }
}
