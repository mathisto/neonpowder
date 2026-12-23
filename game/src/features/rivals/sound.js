/** Race signals and crowd response in the jam. */

const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760];

export class RivalSound {
    constructor(game) {
        this.game = game;
    }

    get ready() {
        const c = this.game.sfx.ctx;
        return c && c.state === "running";
    }

    race(m) {
        if (!this.ready) return;
        const s = this.game.sfx;
        for (const ev of m.events) {
            if (!s.arcadeCues && ev.kind !== "count" && ev.kind !== "go") continue;
            if (ev.kind === "count") {
                s._tone(392, 0.16, 0.2, "square");
                s._tone(196, 0.2, 0.14, "triangle");
            } else if (ev.kind === "go") {
                s._tone(784, 0.5, 0.2, "square");
                s._tone(392, 0.5, 0.14, "sawtooth");
                if (s.arcadeCues && ev.start === "perfect") [1175, 1568, 2093].forEach((f, i) => s._tone(f, 0.2, 0.1, "triangle", 0.06 + i * 0.05));
            } else if (ev.kind === "gate") {
                const f = SCALE[Math.min(SCALE.length - 1, ev.gate)];
                s._tone(f, 0.18, 0.13, "triangle");
                s._tone(f * 1.5, 0.22, 0.09, "triangle", 0.07);
            } else if (ev.kind === "miss") {
                s._tone(233, 0.3, 0.16, "sawtooth");
                s._tone(175, 0.4, 0.14, "sawtooth", 0.12);
            } else if (ev.kind === "place") {
                (ev.up ? [659, 988] : [494, 330]).forEach((f, i) => s._tone(f, 0.14, 0.1, "triangle", i * 0.07));
            } else if (ev.kind === "finish") {
                (ev.place === 1 ? [523, 659, 784, 1047, 1319] : [523, 659, 784]).forEach((f, i) => s._tone(f, 0.4, 0.15, "triangle", i * 0.09));
            }
        }
    }

    /** The ring: a murmur that swells with the hype, a roar and calls on top. */
    jam(m) {
        if (!this.ready) return;
        const on = m.phase !== "off";
        if (!on && !this.bed) return;
        const s = this.game.sfx, ctx = s.ctx, t = ctx.currentTime;
        if (!this.bed) {
            // Many voices at once are noise with the vowels left in it.
            const out = ctx.createGain();
            out.gain.value = 0;
            out.connect(s.master);
            const src = [], band = [[520, 1.6, 1], [1050, 2.2, 0.7], [2500, 1.4, 0.22]].map(([f, q, g]) => {
                const bp = ctx.createBiquadFilter(), v = ctx.createGain();
                bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = q;
                v.gain.value = g;
                bp.connect(v).connect(out);
                src.push(s._loop(bp));
                return bp;
            });
            this.bed = { out, src, band };
        }
        const b = this.bed;
        if (!on) {
            b.out.gain.setTargetAtTime(0, t, 0.25);
            for (const q of b.src) q.stop(t + 1.5);
            this.bed = null;
            return;
        }
        const h = m.hype / 100, loud = Math.min(1, h * 0.55 + m.beat * 0.75);
        // Paused or between passes the level simply holds.
        b.out.gain.setTargetAtTime(0.03 + 0.34 * loud * loud + 0.02 * Math.sin(m.t * 2.1) * h, t, m.beat > 0.2 ? 0.06 : 0.35);
        b.band[0].frequency.setTargetAtTime(480 + 260 * loud, t, 0.2);
        b.band[1].frequency.setTargetAtTime(980 + 420 * loud, t, 0.2);
        for (const ev of m.events) {
            if (ev.kind === "cheer" && s.field?.hit("cheer", 0.16 + ev.k * 0.38, 1.05, 3)) continue;
            if (!s.arcadeCues && ev.kind !== "drop") continue;
            if (ev.kind === "cheer") {
                const n = 2 + Math.round(6 * ev.k);
                for (let i = 0; i < n; i++) this._call(0.03 + 0.03 * ev.k, 0.02 + Math.random() * 0.45, 1);
                if (ev.up) [659, 988, 1319].forEach((f, i) => s._tone(f, 0.24, 0.12, "triangle", i * 0.06));
            } else if (ev.kind === "ooh") {
                for (let i = 0; i < 6; i++) this._call(0.05, 0.05 + Math.random() * 0.15, -1);
            } else if (ev.kind === "drop") s._whoosh(0.12, 0.35);
        }
    }

    /** One voice: a buzz through a vowel, going up for a cheer and down for a groan. */
    _call(level, when, dir) {
        const s = this.game.sfx, ctx = s.ctx, t = ctx.currentTime + when;
        const f = (dir > 0 ? 260 : 190) * (0.8 + 0.9 * Math.random()), dur = 0.35 + 0.4 * Math.random();
        const o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(f, t);
        o.frequency.linearRampToValueAtTime(f * (dir > 0 ? 1.7 : 0.62), t + dur * (dir > 0 ? 0.4 : 1));
        bp.type = "bandpass"; bp.Q.value = 3;
        bp.frequency.setValueAtTime(dir > 0 ? 500 : 900, t);
        bp.frequency.linearRampToValueAtTime(dir > 0 ? 1100 : 480, t + dur * 0.5);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(level, t + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
        o.connect(bp).connect(g).connect(s.master);
        o.start(t);
        o.stop(t + dur + 0.05);
    }
}
