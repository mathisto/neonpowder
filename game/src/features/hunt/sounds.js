/**
 * The sound of it, synthesized like the rest of the game (audio/sfx.js, whose
 * helpers these lean on). Wet sounds are noise through a filter that wobbles as
 * it closes; bone is the game's own snap, stacked. No scream: a synthesized one
 * was silly, and the breath knocked out of the rider at the hit is worse.
 */

export class HuntSounds {
    constructor(sfx, music) {
        this.sfx = sfx;
        this.music = music;
        this.ducked = false;
    }

    get on() {
        const c = this.sfx.ctx;
        return !!c && c.state === "running";
    }

    /** Flesh giving way: `dur` of noise, tearing in bites, closing from bright to dull. */
    wet(level, when, dur, f0 = 1900, f1 = 260) {
        const { ctx, noise, master } = this.sfx, t = ctx.currentTime + when;
        const s = ctx.createBufferSource();
        s.buffer = noise;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.Q.value = 3.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0005, t);
        const n = Math.max(4, Math.round(dur * 34));
        for (let i = 0; i <= n; i++) {
            const k = i / n, at = t + k * dur;
            bp.frequency.linearRampToValueAtTime((f0 + (f1 - f0) * k) * (0.6 + 0.9 * Math.random()), at);
            g.gain.linearRampToValueAtTime(level * (0.15 + 0.85 * Math.random()) * (1 - k * k) + 0.0005, at);
        }
        const low = ctx.createBiquadFilter();
        low.type = "peaking"; low.frequency.value = 210; low.gain.value = 11; low.Q.value = 0.8;
        s.connect(bp).connect(low).connect(g).connect(master);
        s.start(t, Math.random(), dur + 0.05);
    }

    /** Something thick dropping into something thin. */
    glob(level, when, f = 260) {
        const x = this.sfx;
        x._drop(f, f * 0.4, 0.07, level * 0.7, when);
        x._drop(f * 0.5, f * 1.3, 0.05, level * 0.35, when + 0.06);
        x._burst(level * 0.35, 700, 0.05, "lowpass", when);
    }

    /** The hit: the whole weight of it, and the breath going out. */
    hit() {
        if (!this.on) return;
        const x = this.sfx;
        x._thump(1, 62, 0.7);
        x._thump(0.7, 130, 0.22, 0.01);
        x._crunch(0.7, 0, 0.24, 1500);
        x._snap(0.7, 0.05, 900, 1.7);
        x._splinter(0.4, 0.07, 9, 2400);
        x._growlVoice(0.85, 0.02, 1.1, 74, 128, 1300);
        this.wet(0.55, 0.05, 0.4, 1500, 200);
        // The breath.
        const { ctx, noise, master } = x, t = ctx.currentTime + 0.03, s = ctx.createBufferSource(), g = ctx.createGain();
        s.buffer = noise;
        const a = ctx.createBiquadFilter(), b = ctx.createBiquadFilter();
        a.type = b.type = "bandpass"; a.Q.value = 7; b.Q.value = 9;
        a.frequency.setValueAtTime(820, t); a.frequency.exponentialRampToValueAtTime(420, t + 0.2);
        b.frequency.setValueAtTime(1500, t); b.frequency.exponentialRampToValueAtTime(980, t + 0.2);
        g.gain.setValueAtTime(0.0005, t); g.gain.linearRampToValueAtTime(1.5, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.24);
        s.connect(a).connect(g); s.connect(b).connect(g); g.connect(master);
        s.start(t, Math.random(), 0.3);
    }

    /** One swing of the shake: cloth, weight, a growl through a full mouth. */
    shake(k) {
        if (!this.on) return;
        const x = this.sfx;
        x._thump(0.4, 90, 0.16);
        x._burst(0.24, 900 + 500 * Math.random(), 0.12, "bandpass");
        x._growlVoice(0.5, 0, 0.3, 66 + 14 * k, 98 + 14 * k, 1000);
        this.wet(0.22, 0.02, 0.16, 1200, 300);
    }

    /** A limb: the joint, the tear, the drip after. */
    limb() {
        if (!this.on) return;
        const x = this.sfx;
        x._socketPop(0.9, 0);
        x._snap(0.85, 0.02, 1300 + 500 * Math.random(), 1.6);
        x._splinter(0.5, 0.04, 12, 2800);
        this.wet(0.95, 0.03, 0.42, 2400, 260);
        this.glob(0.5, 0.34);
    }

    /** The waist: long, slowed down, the spine last. */
    rip() {
        if (!this.on) return;
        const x = this.sfx;
        this.wet(1.0, 0, 1.15, 1500, 130);
        this.wet(0.7, 0.18, 0.9, 700, 90);
        for (let i = 0; i < 7; i++) x._snap(0.4 + 0.05 * i, 0.1 + i * 0.085 + Math.random() * 0.03, 640 - i * 35, 1.5);
        x._grind(0.4, 0.3, 0.5, 700);
        x._snap(1, 0.78, 420, 1.8);
        x._thump(0.9, 74, 0.6, 0.78);
        for (let i = 0; i < 5; i++) this.glob(0.6, 0.85 + i * 0.09 + Math.random() * 0.04, 180 + 120 * Math.random());
    }

    /** One bite of a meal. */
    chew(k = 1) {
        if (!this.on) return;
        const x = this.sfx;
        this.wet(0.4 * k, 0, 0.17, 1100, 260);
        this.glob(0.34 * k, 0.05, 300 + 120 * Math.random());
        if (Math.random() < 0.6) { x._crunch(0.3 * k, 0.03, 0.07, 1500); x._snap(0.3 * k, 0.04, 1500 + 900 * Math.random(), 1.5); }
        if (Math.random() < 0.35) x._growlVoice(0.26 * k, 0, 0.5, 48, 62, 520);
    }

    /** A piece landing in the snow. */
    land(v) {
        if (!this.on) return;
        this.sfx._thump(0.25 * v, 100, 0.14);
        this.glob(0.35 * v, 0.01, 220);
        this.sfx._burst(0.12 * v, 1800, 0.12, "lowpass");
    }

    /** The howl: two voices, the second a breath behind and not quite in tune, off the far side of the valley. */
    howl() {
        if (!this.on) return;
        const { ctx, master } = this.sfx, t = ctx.currentTime;
        const echo = ctx.createDelay(1.2), fb = ctx.createGain(), send = ctx.createGain(), dull = ctx.createBiquadFilter();
        echo.delayTime.value = 0.43; fb.gain.value = 0.42; send.gain.value = 0.4;
        dull.type = "lowpass"; dull.frequency.value = 900;
        send.connect(echo); echo.connect(dull); dull.connect(fb); fb.connect(echo); dull.connect(master);
        for (const [i, k] of [[0, 1], [1, 0.503], [2, 1.012]]) {
            const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(), v = ctx.createOscillator(), vg = ctx.createGain();
            const at = t + i * 0.05;
            o.type = i === 1 ? "square" : "sawtooth";
            const F = [[0, 190], [0.32, 415], [0.62, 470], [1.7, 452], [2.5, 300]];
            for (const [s, hz] of F) o.frequency[s ? "linearRampToValueAtTime" : "setValueAtTime"](hz * k, at + s);
            v.frequency.value = 5.1; vg.gain.setValueAtTime(0, at); vg.gain.linearRampToValueAtTime(9 * k, at + 1.1);
            v.connect(vg).connect(o.frequency);
            f.type = "bandpass"; f.Q.value = 1.7;
            f.frequency.setValueAtTime(420, at); f.frequency.linearRampToValueAtTime(980, at + 0.6); f.frequency.linearRampToValueAtTime(520, at + 2.4);
            const L = [0.55, 0.32, 0.36][i];
            g.gain.setValueAtTime(0.0005, at); g.gain.linearRampToValueAtTime(L, at + 0.28); g.gain.setValueAtTime(L, at + 1.5); g.gain.exponentialRampToValueAtTime(0.0005, at + 2.55);
            o.connect(f).connect(g); g.connect(master); g.connect(send);
            o.start(at); v.start(at); o.stop(at + 2.7); v.stop(at + 2.7);
        }
        // Loops that feed themselves are cut once they are quiet.
        setTimeout(() => { send.disconnect(); echo.disconnect(); fb.disconnect(); dull.disconnect(); }, 7000);
    }

    /** The music goes under water until it is let up. */
    duck(on) {
        const m = this.music, ctx = this.sfx.ctx;
        if (on === this.ducked) return;
        this.ducked = on;
        if (!m?.out || !m.lp || !ctx) return;
        const t = ctx.currentTime;
        for (const p of [m.out.gain, m.lp.frequency]) p.cancelScheduledValues(t);
        m.out.gain.setTargetAtTime(on ? m.level * 0.16 : m.level, t, on ? 0.03 : 0.5);
        m.lp.frequency.setTargetAtTime(on ? 320 : 20000, t, on ? 0.05 : 0.4);
    }
}
