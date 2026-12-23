/**
 * What the machines sound like, built in the game's own audio graph: a snowcat's
 * diesel, the helicopter's rotor, and the knocks and voices of the chairlift.
 * Field loops run in earshot. Legacy voices cover unavailable recordings.
 */

export class MachineSound {
    /** @param {import("../../audio/sfx.js").Sfx} sfx */
    constructor(sfx) {
        this.sfx = sfx;
        this.cat = null;
        this.heli = null;
    }

    get live() {
        const c = this.sfx.ctx;
        return c && c.state === "running" ? c : null;
    }

    _pan(ctx) {
        const out = ctx.createGain(), pan = ctx.createStereoPanner();
        out.gain.value = 0;
        out.connect(pan).connect(this.sfx.master);
        return { out, pan };
    }

    _filter(ctx, type, f, q, dest) {
        const b = ctx.createBiquadFilter();
        b.type = type; b.frequency.value = f; b.Q.value = q;
        b.connect(dest);
        return b;
    }

    _osc(ctx, type, f, level, dest) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.value = f; g.gain.value = level;
        o.connect(g).connect(dest);
        o.start();
        return o;
    }

    /** A six-cylinder at work: two detuned saws, a chug on top, and the tracks' clatter. */
    diesel(level, pan, pitch) {
        const ctx = this.live;
        if (!ctx) return;
        if (level < 0.01 && !this.cat && !this.sfx.field?.voices.diesel) return;
        if (this.sfx.field?.nearby("diesel", 0.84 * level, pitch, pan)) {
            this.cat?.out.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
            return;
        }
        if (!this.cat) {
            const v = this._pan(ctx);
            const lp = this._filter(ctx, "lowpass", 420, 0.8, v.out);
            v.a = this._osc(ctx, "sawtooth", 46, 0.5, lp);
            v.b = this._osc(ctx, "sawtooth", 69.6, 0.3, lp);
            const chug = ctx.createGain();
            chug.gain.value = 0.35;
            chug.connect(v.out);
            v.lfo = this._osc(ctx, "square", 11.5, 0.3, chug.gain);
            this.sfx._loop(this._filter(ctx, "bandpass", 950, 0.7, chug));
            this.cat = v;
        }
        const t = ctx.currentTime, v = this.cat;
        v.out.gain.setTargetAtTime(0.3 * level, t, 0.15);
        v.pan.pan.setTargetAtTime(pan, t, 0.1);
        v.a.frequency.setTargetAtTime(46 * pitch, t, 0.1);
        v.b.frequency.setTargetAtTime(69.6 * pitch, t, 0.1);
        v.lfo.frequency.setTargetAtTime(11.5 * pitch, t, 0.1);
    }

    /** Blades: low noise chopped by the blade rate, over a turbine whine. */
    rotor(level, pan, pitch) {
        const ctx = this.live;
        if (!ctx) return;
        if (level < 0.01 && !this.heli && !this.sfx.field?.voices.rotor) return;
        if (this.sfx.field?.nearby("rotor", 1.25 * level, pitch, pan)) {
            this.heli?.out.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
            return;
        }
        if (!this.heli) {
            const v = this._pan(ctx);
            const chop = ctx.createGain();
            chop.gain.value = 0.4;
            chop.connect(v.out);
            v.lfo = this._osc(ctx, "sawtooth", 13, 0.75, chop.gain);
            this.sfx._loop(this._filter(ctx, "lowpass", 260, 1.2, chop));
            this._osc(ctx, "sine", 52, 0.5, chop);
            v.whine = this._osc(ctx, "triangle", 880, 0.035, v.out);
            this.heli = v;
        }
        const t = ctx.currentTime, v = this.heli;
        v.out.gain.setTargetAtTime(0.75 * level, t, 0.12);
        v.pan.pan.setTargetAtTime(pan, t, 0.1);
        v.lfo.frequency.setTargetAtTime(13 * pitch, t, 0.1);
        v.whine.frequency.setTargetAtTime(880 * pitch, t, 0.1);
    }

    /** Hands or a board meeting steel. */
    clank(k) {
        if (!this.live) return;
        if (this.sfx.field?.hit("steel", k * 0.7, 1.08)) return;
        this.sfx._tone(410, 0.22, 0.1 * k, "triangle");
        this.sfx._tone(1130, 0.12, 0.05 * k, "triangle", 0.01);
        this.sfx._burst(0.18 * k, 2400, 0.05, "bandpass");
    }

    /** Someone up on the chair, surprised. */
    whoop() {
        if (!this.live) return;
        if (!this.sfx.arcadeCues) return;
        this.sfx._drop(420, 760, 0.16, 0.05);
        this.sfx._drop(760, 520, 0.22, 0.05);
    }
}
