/** Sounds of the party modes, made live like the rest (audio/sfx.js). */

export class PartySound {
    constructor(sfx) {
        this.s = sfx;
        this.hiss = null;
    }

    /** The fuse: noise that rises with the heat and swells on each beat. `near` 0..1. */
    fuse(near, heat, beat) {
        const s = this.s, ctx = s.ctx;
        if (!ctx || !s.noise) return;
        if (!this.hiss) {
            if (near <= 0) return;
            const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
            src.buffer = s.noise;
            src.loop = true;
            f.type = "bandpass";
            f.Q.value = 1.1;
            g.gain.value = 0;
            src.connect(f).connect(g).connect(s.master);
            src.start();
            this.hiss = { src, f, g };
        }
        const h = this.hiss, t = ctx.currentTime;
        h.f.frequency.setTargetAtTime(2600 + 3200 * heat, t, 0.05);
        h.g.gain.setTargetAtTime(near * (0.025 + 0.05 * heat) * (0.55 + 0.45 * beat), t, 0.03);
        if (near <= 0) this.quiet();
    }

    quiet() {
        const h = this.hiss;
        if (!h) return;
        this.hiss = null;
        h.g.gain.setTargetAtTime(0, this.s.ctx.currentTime, 0.04);
        h.src.stop(this.s.ctx.currentTime + 0.3);
    }

    play(kind, k = 1) {
        const s = this.s;
        if (!s.ctx || k <= 0.02) return;
        if (kind === "count") s._tone(620, 0.12, 0.13 * k, "triangle");
        else if (kind === "go") {
            s._tone(930, 0.16, 0.14 * k, "triangle");
            s._tone(1395, 0.4, 0.14 * k, "triangle", 0.07);
        } else if (kind === "itMe") {
            // Down a step, on two saws: bad news.
            s._tone(392, 0.16, 0.1 * k, "sawtooth");
            s._tone(277, 0.42, 0.12 * k, "sawtooth", 0.1);
            s._thump(0.4 * k, 120, 0.16);
        } else if (kind === "itThem") {
            s._tone(660, 0.1, 0.12 * k, "triangle");
            s._tone(990, 0.1, 0.12 * k, "triangle", 0.07);
            s._tone(1320, 0.3, 0.12 * k, "triangle", 0.14);
        } else if (kind === "it") {
            s._tone(740, 0.14, 0.07 * k, "triangle");
        } else if (kind === "tick") {
            s._tone(1500, 0.045, 0.05 * k, "square");
        } else if (kind === "clean") {
            s.fight?.("snatch", 0.9 * k);
        } else if (kind === "boom") {
            s._thump(1.0 * k, 90, 0.5);
            s._thump(0.8 * k, 46, 0.8, 0.02);
            s._burst(0.8 * k, 1400, 0.5, "lowpass");
            s._crunch(0.5 * k, 0.03, 0.22, 1800);
            // Snow coming back down.
            s._burst(0.16 * k, 3800, 1.4, "bandpass", 0.25);
        }
    }
}
