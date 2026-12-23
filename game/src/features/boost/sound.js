/** Default to the slipstream and bindings. Arcade cues retain the turbine. */

export class BoostSound {
    /** @param {any} sfx */
    constructor(sfx) {
        this.sfx = sfx;
        this.gain = null;
    }

    get ready() {
        const c = this.sfx.ctx;
        return !!c && c.state === "running" && !!this.sfx.master;
    }

    /** The burn itself: a roar with a turbine's note over it, rising as it goes on. */
    _build() {
        const s = this.sfx, ctx = s.ctx;
        this.gain = ctx.createGain();
        this.gain.gain.value = 0;
        this.gain.connect(s.master);
        const bp = (this.roar = ctx.createBiquadFilter());
        bp.type = "bandpass";
        bp.frequency.value = 480;
        bp.Q.value = 0.8;
        const rg = ctx.createGain();
        rg.gain.value = 1.1;
        bp.connect(rg).connect(this.gain);
        s._loop(bp);
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 900;
        lp.Q.value = 3;
        const lg = ctx.createGain();
        lg.gain.value = 0.16;
        lp.connect(lg).connect(this.gain);
        this.osc = [55, 82.7, 110.6].map((f) => {
            const o = ctx.createOscillator();
            o.type = "sawtooth";
            o.frequency.value = f;
            o.connect(lp);
            o.start();
            return { o, f };
        });
        this.lp = lp;
    }

    /** @param {number} level 0..1 @param {number} tank what is left, 0..1 */
    burn(level, tank) {
        if (!this.ready) return;
        const wind = this.sfx.field;
        const recorded = !this.sfx.arcadeCues && wind?.buffers.alpine;
        if (wind) wind.boost = recorded ? level : 0;
        if (recorded) level = 0;
        if (!this.gain && level <= 0) return;
        if (!this.gain) this._build();
        if (level <= 0 && !this._on) return;
        this._on = level > 0;
        const t = this.sfx.ctx.currentTime, up = 1 + 0.55 * (1 - tank);
        this.gain.gain.setTargetAtTime(0.4 * level, t, level > 0 ? 0.04 : 0.12);
        this.roar.frequency.setTargetAtTime(420 + 700 * (1 - tank), t, 0.1);
        this.lp.frequency.setTargetAtTime(700 + 1500 * (1 - tank), t, 0.1);
        for (const v of this.osc) v.o.frequency.setTargetAtTime(v.f * up, t, 0.1);
    }

    ignite() {
        if (!this.ready) return;
        if (!this.sfx.arcadeCues) return this.sfx.field?.hit("splat", 0.43, 0.71);
        const s = this.sfx;
        s._burst(0.5, 700, 0.45, "bandpass");
        s._burst(0.25, 3200, 0.2, "highpass");
        s._drop(210, 46, 0.35, 0.6);
    }

    out() {
        if (!this.ready) return;
        if (!this.sfx.arcadeCues) return;
        this.sfx._burst(0.16, 500, 0.3, "lowpass");
    }

    /** The tank just filled. */
    full() {
        if (!this.ready) return;
        if (!this.sfx.arcadeCues) return this.sfx.field?.hit("strap", 0.19, 1.32);
        [392, 587, 784, 1175].forEach((f, i) => this.sfx._tone(f, 0.22, 0.1, "square", i * 0.055));
        this.sfx._burst(0.12, 5200, 0.35, "highpass", 0.1);
    }

    /** Something solid went past: a whoosh on its side, higher the closer it was. */
    near(side, close, streak) {
        if (!this.ready) return;
        const s = this.sfx, ctx = s.ctx, t = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = s.field?.buffers.alpine || s.noise;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.Q.value = 1.6;
        bp.frequency.setValueAtTime(500 + 500 * close, t);
        bp.frequency.exponentialRampToValueAtTime(1900 + 1500 * close, t + 0.07);
        bp.frequency.exponentialRampToValueAtTime(380, t + 0.32);
        const pan = ctx.createStereoPanner();
        pan.pan.value = 0.85 * side;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0005, t);
        g.gain.linearRampToValueAtTime(0.55 + 0.3 * close, t + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0005, t + 0.34);
        src.connect(bp).connect(g).connect(pan).connect(s.master);
        src.start(t, Math.random() * 1.5, 0.4);
        if (s.arcadeCues) s._tone(880 * 2 ** (Math.min(6, streak - 1) / 6), 0.09, 0.07, "triangle", 0.03);
    }

    /** The board comes off: the world slows, a deep drop and a shimmer. */
    signature() {
        if (!this.ready) return;
        if (!this.sfx.arcadeCues) return this.sfx.field?.hit("strap", 0.62, 0.82);
        const s = this.sfx;
        s._drop(330, 38, 0.8, 0.7);
        s._burst(0.3, 1600, 0.5, "bandpass");
        [1175, 1480, 1760, 2349].forEach((f, i) => s._tone(f, 0.5, 0.045, "sine", 0.05 + i * 0.07));
    }

    /** Feet back on the board, still in the air. */
    home() {
        if (!this.ready) return;
        if (!this.sfx.arcadeCues) return this.sfx.field?.hit("strap", 0.78, 1.08);
        this.sfx._thump(0.45, 190, 0.1);
        this.sfx._tone(1568, 0.12, 0.08, "triangle");
    }

    landed() {
        if (!this.ready) return;
        if (!this.sfx.arcadeCues) return this.sfx.field?.hit("firm", 0.78, 0.85);
        const s = this.sfx;
        s._drop(150, 34, 0.6, 0.9);
        s._crunch(0.35, 0, 0.3, 1100);
        [392, 494, 587, 784, 1175].forEach((f, i) => s._tone(f, 0.7, 0.09, "sawtooth", 0.02 * i));
        [1568, 1976, 2349].forEach((f, i) => s._tone(f, 0.4, 0.06, "triangle", 0.18 + i * 0.07));
    }
}
