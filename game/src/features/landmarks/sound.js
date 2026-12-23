/**
 * The landmarks' sounds, played through the game's own mixer (audio/sfx.js):
 * the launch strip's rising hum, the launch and landing, the hiss of a board on
 * water, splashes, and the low ring of the tunnel.
 */

export class LandmarkSound {
    constructor(sfx) {
        this.sfx = sfx;
        this._hum = null;
        this._hiss = null;
        this._cave = null;
    }

    get on() {
        return this.sfx?.ctx?.state === "running";
    }

    _gain(v, dest) {
        const g = this.sfx.ctx.createGain();
        g.gain.value = v;
        g.connect(dest);
        return g;
    }

    _filter(type, freq, q, dest) {
        const f = this.sfx.ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        f.Q.value = q;
        f.connect(dest);
        return f;
    }

    /** The launch strip: two detuned tones that climb with the rider's speed. */
    strip(pull, speed) {
        if (!this.sfx.arcadeCues) pull = 0;
        if (!this.on || (!this._hum && pull <= 0)) return;
        const { ctx, master } = this.sfx, t = ctx.currentTime;
        if (!this._hum) {
            const g = this._gain(0, master), lp = this._filter("lowpass", 900, 3, g);
            const osc = [1, 1.005, 2.01].map((k) => {
                const o = ctx.createOscillator();
                o.type = "sawtooth";
                o.connect(this._gain(k > 2 ? 0.25 : 0.5, lp));
                o.start();
                return [o, k];
            });
            this._hum = { g, lp, osc };
        }
        const f = 55 + speed * 3.4;
        for (const [o, k] of this._hum.osc) o.frequency.setTargetAtTime(f * k, t, 0.05);
        this._hum.lp.frequency.setTargetAtTime(300 + speed * 45, t, 0.06);
        this._hum.g.gain.setTargetAtTime(0.13 * pull, t, pull > 0 ? 0.12 : 0.05);
    }

    launch() {
        if (!this.on) return;
        this.sfx._whoosh(0.5, 0.9);
        if (!this.sfx.arcadeCues) return;
        this.sfx._drop(220, 45, 0.5, 0.5);
        [392, 587, 880, 1175].forEach((f, i) => this.sfx._tone(f, 0.5, 0.07, "triangle", 0.05 + i * 0.07));
    }

    land(k, record) {
        if (!this.on) return;
        if (!this.sfx.arcadeCues && this.sfx.field?.hit("soft", 0.48 + k * 0.43, 0.82)) return;
        this.sfx._thump(0.5 + 0.4 * k, 52, 0.5);
        this.sfx._burst(0.3 + 0.3 * k, 1500, 0.6, "lowpass");
        if (record) [523, 784, 1047, 1568].forEach((f, i) => this.sfx._tone(f, 0.45, 0.1, "square", 0.18 + i * 0.09));
    }

    /** Board on water: a bright hiss, sharper with speed. */
    water(level, speed) {
        if (!this.on) return;
        if (this.sfx.field?.nearby("wake", 0.82 * level, 0.82 + Math.min(0.55, speed / 58))) {
            this._hiss?.g.gain.setTargetAtTime(0, this.sfx.ctx.currentTime, 0.05);
            return;
        }
        if (!this._hiss && level <= 0) return;
        const t = this.sfx.ctx.currentTime;
        if (!this._hiss) {
            const g = this._gain(0, this.sfx.master);
            const hi = this._filter("bandpass", 4200, 0.7, g), lo = this._filter("bandpass", 420, 0.8, this._gain(0.6, g));
            this.sfx._loop(hi);
            this.sfx._loop(lo);
            this._hiss = { g, hi };
        }
        this._hiss.hi.frequency.setTargetAtTime(2400 + speed * 90, t, 0.05);
        this._hiss.g.gain.setTargetAtTime(0.4 * level, t, 0.05);
    }

    splash(k) {
        if (!this.on) return;
        if (this.sfx.field?.hit("splash", k, 1.1 - 0.26 * k)) return;
        this.sfx._burst(0.4 * k, 900, 0.55, "lowpass");
        this.sfx._burst(0.3 * k, 3600, 0.8, "bandpass", 0.05);
        this.sfx._drop(180, 40, 0.35, 0.45 * k);
    }

    /** Coming up for air, coughing. */
    gasp() {
        if (!this.on) return;
        this.sfx._burst(0.3, 1500, 0.35, "bandpass");
        this.sfx._burst(0.22, 750, 0.12, "bandpass", 0.42);
        this.sfx._burst(0.2, 680, 0.14, "bandpass", 0.62);
    }

    /** A plate of ice taking the board's weight. */
    floe() {
        if (!this.on) return;
        if (this.sfx.field?.hit("crust", 0.61, 0.71)) return;
        this.sfx._thump(0.4, 120, 0.16);
        this.sfx._tone(1420, 0.05, 0.06, "triangle");
        this.sfx._burst(0.2, 2600, 0.12, "bandpass", 0.03);
    }

    /** A helmet on the tunnel's roof. */
    bonk(k) {
        if (!this.on) return;
        if (this.sfx.field?.hit("firm", 0.3 + k * 0.5, 1.31)) return;
        this.sfx._thump(0.3 + 0.4 * k, 170, 0.12);
        this.sfx._burst(0.15 * k, 1900, 0.18, "lowpass", 0.02);
    }

    /** Air bubbling up through the water. */
    bubbles() {
        if (!this.on) return;
        if (this.sfx.field?.hit("bubbles", 0.64, 0.9)) return;
        for (let i = 0; i < 7; i++) this.sfx._drop(260 + 240 * Math.random(), 520 + 300 * Math.random(), 0.07, 0.1, 0.3 + i * 0.11 + Math.random() * 0.05);
    }

    /** Inside the whale: a hollow ring over a low rush of air. */
    cave(level) {
        if (!this.on || (!this._cave && level <= 0)) return;
        const t = this.sfx.ctx.currentTime;
        if (!this._cave) {
            const g = this._gain(0, this.sfx.master);
            this.sfx._loop(this._filter("bandpass", 118, 7, this._gain(1, g)));
            this.sfx._loop(this._filter("bandpass", 236, 12, this._gain(0.8, g)));
            this.sfx._loop(this._filter("bandpass", 590, 16, this._gain(0.35, g)));
            this._cave = g;
        }
        this._cave.gain.setTargetAtTime(0.9 * level, t, 0.12);
    }

    reward() {
        if (!this.on || !this.sfx.arcadeCues) return;
        [659, 880, 1319].forEach((f, i) => this.sfx._tone(f, 0.3, 0.09, "triangle", i * 0.07));
    }
}
