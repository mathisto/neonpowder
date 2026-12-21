/**
 * Sound, synthesized live with the Web Audio API. No samples.
 *
 * Continuous layers follow the rider every frame:
 *   wind     band-passed noise whose pitch and level climb with speed, louder
 *            and brighter in the air, gusting slowly, panned by how fast the
 *            rider is turning so it swings across the ears through a carve.
 *   carve    the hiss of the edge: noise, amplitude-modulated by slow noise so
 *            it crunches. Powder sounds low and soft; a packed track is bright.
 *   grind    a resonant metal scrape on rails.
 *   spin     a whoosh that follows the rotation rate in the air.
 *
 * One-shots fire from the controller's one-frame flags and the trick system's
 * events: jump pop, landings, berm thumps, the bail (a body slam
 * and a run of bone cracks) and short chimes for chains and ranks.
 *
 * Browsers start audio only after a user gesture, so the context is created on
 * the first key press, click or touch. M toggles mute.
 */

import { input } from "../core/input.js";

const MASTER = 0.8;
/** Carve voices for other riders, and how far away they can be heard (m). */
const OTHER_VOICES = 3;
const OTHER_RANGE = 30;

export class Sfx {
    constructor() {
        /** Master volume from the pause menu, 0..1. */
        this.volume = 1;
        this.ctx = null;
        this.muted = false;
        this._wasRail = false;
        this._gust = 0;
        const start = () => this._start();
        for (const ev of ["keydown", "pointerdown", "touchend"]) window.addEventListener(ev, start, { passive: true });
        window.addEventListener("keydown", (e) => {
            if (e.code === "KeyM" && !e.repeat) this.setMuted(!this.muted);
        });
    }

    setMuted(m) {
        this.muted = m;
        if (this.master) this.master.gain.setTargetAtTime(m ? 0 : MASTER * this.volume, this.ctx.currentTime, 0.05);
    }

    /** Master volume, 0..1 (the pause menu's slider). */
    setVolume(v) {
        this.volume = v;
        this.setMuted(this.muted);
    }

    _start() {
        if (this.ctx) {
            if (this.ctx.state === "suspended") this.ctx.resume();
            return;
        }
        const ctx = (this.ctx = new AudioContext());
        // Everything through a gentle compressor, so a bail does not clip.
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;
        comp.attack.value = 0.004;
        comp.release.value = 0.2;
        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : MASTER * this.volume;
        this.master.connect(comp).connect(ctx.destination);

        // Two seconds of white noise feeds every noisy voice.
        const len = ctx.sampleRate * 2;
        this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

        // ---- wind
        this.windPan = ctx.createStereoPanner();
        this.windPan.connect(this.master);
        this.windGain = gain(ctx, 0, this.windPan);
        this.windBp = filter(ctx, "bandpass", 400, 0.6, this.windGain);
        this._loop(this.windBp);
        // A higher whistle on top, for speed.
        this.whistleGain = gain(ctx, 0, this.windPan);
        this.whistleBp = filter(ctx, "bandpass", 1800, 3.5, this.whistleGain);
        this._loop(this.whistleBp);

        // ---- carve: noise through a band-pass, gain wobbled by slow noise.
        this.carveGain = gain(ctx, 0, this.master);
        this.carveAm = gain(ctx, 0.6, this.carveGain);
        this.carveBp = filter(ctx, "bandpass", 1800, 0.9, this.carveAm);
        this._loop(this.carveBp);
        const am = filter(ctx, "lowpass", 26, 0.7, null);
        const amDepth = gain(ctx, 1.6, this.carveAm.gain);
        am.connect(amDepth);
        this._loop(am);

        // ---- grind: resonant noise plus two detuned saws.
        this.grindGain = gain(ctx, 0, this.master);
        this.grindBp = filter(ctx, "bandpass", 2600, 9, this.grindGain);
        this._loop(this.grindBp);
        const grindTone = filter(ctx, "bandpass", 900, 4, this.grindGain);
        this.grindOsc = [];
        for (const f of [311, 467]) {
            const o = ctx.createOscillator();
            o.type = "sawtooth";
            o.frequency.value = f;
            const g = gain(ctx, 0.07, grindTone);
            o.connect(g);
            o.start();
            this.grindOsc.push(o);
        }

        // ---- spin whoosh
        this.spinGain = gain(ctx, 0, this.master);
        this.spinBp = filter(ctx, "bandpass", 500, 1.4, this.spinGain);
        this._loop(this.spinBp);


        // ---- other riders: a few panned carve voices, handed to whoever is nearest.
        this.others = [];
        for (let i = 0; i < OTHER_VOICES; i++) {
            const pan = ctx.createStereoPanner();
            pan.connect(this.master);
            const g = gain(ctx, 0, pan);
            const bp = filter(ctx, "bandpass", 900, 0.8, g);
            this._loop(bp);
            this.others.push({ pan, g, bp });
        }
    }

    _loop(dest) {
        const s = this.ctx.createBufferSource();
        s.buffer = this.noise;
        s.loop = true;
        s.loopStart = Math.random();
        s.connect(dest);
        s.start(0, Math.random() * 2);
        return s;
    }

    /**
     * @param {number} dt
     * @param {import("../character/controller.js").CharacterController} ch
     * @param {import("../character/tricks.js").TrickSystem} tricks
     */
    update(dt, ch, tricks) {
        const ctx = this.ctx;
        if (!ctx || ctx.state !== "running" || !(dt > 0)) return;
        const t = ctx.currentTime;
        const k = 0.06; // smoothing time constant, s
        const sp = Math.min(1, ch.speed / 32);
        const air = ch.grounded || ch.rail ? 0 : 1;

        // Wind: gusts are a slow random walk.
        this._gust += (Math.random() - 0.5) * dt * 3 - this._gust * dt * 0.8;
        const gust = 1 + Math.max(-0.4, Math.min(0.6, this._gust));
        this.windGain.gain.setTargetAtTime((0.07 + sp * sp * 0.8 + air * 0.18) * gust, t, 0.15);
        this.windBp.frequency.setTargetAtTime(260 + sp * 900 + air * 300, t, 0.2);
        this.whistleGain.gain.setTargetAtTime(Math.max(0, sp - 0.45) * 0.12 * gust, t, 0.2);
        this.whistleBp.frequency.setTargetAtTime(1400 + sp * 1400, t, 0.3);
        const turn = Math.max(-1, Math.min(1, ch.carve * 1.5));
        this.windPan.pan.setTargetAtTime(turn * 0.6, t, 0.12);

        // Carve: only with the board on the snow.
        const onSnow = ch.grounded && !ch.rail ? 1 : 0;
        const edge = 0.35 + 0.65 * Math.min(1, Math.abs(ch.carve) * 1.4);
        const packed = ch.tracks && ch.tracks.inTrack ? 1 : 0;
        this.carveGain.gain.setTargetAtTime(onSnow * Math.min(1, ch.speed / 18) * edge * (packed ? 0.7 : 0.6), t, k);
        this.carveBp.frequency.setTargetAtTime(packed ? 3200 : 900 + 900 * edge, t, 0.08);
        this.carveBp.Q.setTargetAtTime(packed ? 1.4 : 0.7, t, 0.1);

        // Grind.
        const rail = ch.rail ? 1 : 0;
        this.grindGain.gain.setTargetAtTime(rail * 0.32, t, rail ? 0.01 : 0.05);
        if (rail) {
            const f = 0.8 + Math.min(1, ch.speed / 20) * 0.5;
            this.grindOsc[0].frequency.setTargetAtTime(311 * f, t, 0.05);
            this.grindOsc[1].frequency.setTargetAtTime(467 * f, t, 0.05);
        }
        if (rail && !this._wasRail) this._thump(0.5, 140, 0.12);
        this._wasRail = !!ch.rail;

        // Spin whoosh, from the rotation rate.
        const rate = air ? Math.abs(ch.spinRate) + Math.abs(ch.flipRate) : 0;
        const r01 = Math.min(1, rate / 14);
        this.spinGain.gain.setTargetAtTime(r01 * 0.35, t, 0.04);
        this.spinBp.frequency.setTargetAtTime(380 + r01 * 1100, t, 0.05);

        // The jump charge is silent: rumble and the snow off the tail
        // (vfx/chargeSpray.js) show it.

        // One-shots from the controller.
        if (ch.pop >= 0) {
            this._burst(0.22 + 0.25 * ch.pop, 1400, 0.16, "lowpass");
            this._drop(170, 60, 0.18, 0.35 + 0.3 * ch.pop);
        }
        // Perfect pop: a bright rising chime; the landing boost gets a whoosh.
        if (ch.perfect) [784, 1175, 1568].forEach((fq, i) => this._tone(fq, 0.16, 0.12, "square", i * 0.04));
        if (ch.boostStart) this._burst(0.35, 900, 0.5, "bandpass");
        if (ch.bermHop > 0) this._thump(0.25 * ch.bermHop + 0.1, 110, 0.1);
        if (ch.landImpact > 0 && !ch.bailHit) {
            const i = Math.min(1, ch.landImpact / 14);
            this._thump(0.25 + 0.5 * i, 95, 0.22);
            this._burst(0.12 + 0.3 * i, 2400, 0.12, "bandpass");
        }
        if (ch.bailHit > 0) this._bail(ch.bailHit);
        // Each bounce of a tumbling body: a crunch and a body thump.
        if (ch.thud > 0.1) {
            this._crunch(0.25 + 0.45 * ch.thud, 0, 0.1 + 0.1 * ch.thud, 900);
            this._thump(0.45 * ch.thud, 75, 0.2);
        }

        // One-shots from the trick system.
        for (const ev of tricks.events) {
            if (ev.kind === "land") {
                const n = tricks.chain ? tricks.chain.moves.length : 1;
                const step = PENTA[Math.min(PENTA.length - 1, n - 1)];
                this._tone(660 * step, 0.14, ev.grade === "clean" ? 0.16 : 0.09, "triangle");
                if (ev.grade === "clean") this._tone(990 * step, 0.18, 0.1, "sine", 0.05);
            } else if (ev.kind === "bank" && ev.count > 1) {
                [523, 659, 784, 1047].forEach((f, i) => this._tone(f, 0.3, 0.12, "triangle", i * 0.06));
            } else if (ev.kind === "gate") {
                // A rising tick per gate, so a clean line climbs a scale.
                this._tone(523 * PENTA[Math.min(PENTA.length - 1, ev.passed - 1)], 0.09, 0.09, "square");
            } else if (ev.kind === "rank" && ev.up) {
                [784, 988, 1319].forEach((f, i) => this._tone(f, 0.22, 0.12, "sine", i * 0.07));
            } else if (ev.kind === "rank" && !ev.up) {
                this._tone(330, 0.3, 0.08, "triangle");
            }
        }
        // Run clock: a start chime, a buzzer, and a fanfare for the result.
        for (const ev of this.runs ? this.runs.events : []) {
            if (ev.kind === "runStart") [392, 523, 659].forEach((f, i) => this._tone(f, 0.16, 0.1, "square", i * 0.09));
            else if (ev.kind === "buzzer") this._tone(196, 0.6, 0.16, "sawtooth");
            else if (ev.kind === "runEnd") [523, 659, 784, 1047, 1319].forEach((f, i) => this._tone(f, 0.35, 0.11, "triangle", i * 0.08));
        }
        if (input.grab && !this._grab && air) this._burst(0.1, 900, 0.08, "bandpass");
        this._grab = input.grab;
    }

    /**
     * The riders around the player: the nearest few carve in stereo, and a bail
     * or a hard landing close by is heard, quieter than the player's own.
     * @param {{ch: import("../character/controller.js").CharacterController}[]} riders
     * @param {{x:number, z:number}} cam camera position
     * @param {{x:number, z:number}} focus what the camera looks at (the player)
     */
    crowd(riders, cam, focus) {
        const ctx = this.ctx;
        if (!ctx || ctx.state !== "running" || !this.others) return;
        const t = ctx.currentTime;
        // Camera right in the ground plane, for the pan.
        let fx = focus.x - cam.x, fz = focus.z - cam.z;
        const fl = Math.sqrt(fx * fx + fz * fz) || 1;
        fx /= fl; fz /= fl;

        const near = this._near || (this._near = []);
        near.length = 0;
        for (const r of riders) {
            const ch = r.ch;
            const dx = ch.position.x - cam.x, dz = ch.position.z - cam.z;
            const d = Math.sqrt(dx * dx + dz * dz);
            if (d > OTHER_RANGE) continue;
            const att = (1 - d / OTHER_RANGE) ** 2;
            if (ch.thud > 0.1) {
                this._crunch((0.15 + 0.3 * ch.thud) * att, 0, 0.12, 900);
                this._thump(0.3 * ch.thud * att, 80, 0.2);
            }
            if (ch.bailHit > 0) {
                this._crunch((0.25 + 0.3 * ch.bailHit) * att, 0, 0.2, 1200);
                this._thump(0.35 * att, 90, 0.25, 0.05);
            } else if (ch.landImpact > 6) {
                this._thump(Math.min(0.4, ch.landImpact * 0.03) * att, 100, 0.18);
            }
            if (ch.grounded && !ch.rail && ch.speed > 1.5) near.push({ ch, d, att, pan: (dx * fz - dz * fx) / (d || 1) });
        }
        near.sort((a, b) => a.d - b.d);
        for (let i = 0; i < this.others.length; i++) {
            const v = this.others[i], n = near[i];
            if (!n) { v.g.gain.setTargetAtTime(0, t, 0.15); continue; }
            const sp = Math.min(1, n.ch.speed / 18);
            const edge = 0.4 + 0.6 * Math.min(1, Math.abs(n.ch.carve) * 1.4);
            v.g.gain.setTargetAtTime(0.45 * sp * edge * n.att, t, 0.08);
            // Distance takes the top off, as air does.
            v.bp.frequency.setTargetAtTime((800 + 900 * edge) * (1 - 0.55 * n.d / OTHER_RANGE), t, 0.1);
            v.pan.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, n.pan)), t, 0.1);
        }
    }

    // ------------------------------------------------------------ one-shots

    /** A short noise burst through a filter. */
    // ---- fights
    /**
     * Fight sounds (combat/combat.js): "whoosh" a swing, "throw" a snowball
     * leaving the hand, "hit" a blow landing, "splat" a snowball landing,
     * "snatch" a weapon taken out of a rider's hands (a metal clang and a
     * rising zing), "pickup" a weapon lifted off the snow (two bright notes),
 * "windup" a rider drawing back to swing at the player (a short rising rasp).
     * `level` already carries the distance falloff.
     */
    fight(kind, level) {
        if (!this.ctx || level <= 0.01) return;
        if (kind === "whoosh" || kind === "throw") this._whoosh(level * (kind === "throw" ? 0.22 : 0.32), kind === "throw" ? 0.14 : 0.2);
        else if (kind === "hit") {
            this._thump(level * 0.55, 140, 0.14);
            this._crunch(level * 0.3, 0, 0.08, 2400);
        } else if (kind === "splat") {
            this._burst(level * 0.35, 1500, 0.12, "lowpass");
            this._crunch(level * 0.18, 0.01, 0.07, 900);
        } else if (kind === "snatch") {
            this._tone(1180, 0.32, level * 0.09, "square");
            this._tone(1710, 0.26, level * 0.06, "triangle", 0.01);
            this._burst(level * 0.3, 3200, 0.06, "bandpass");
            this._tone(660, 0.1, level * 0.1, "triangle", 0.09);
            this._tone(1320, 0.22, level * 0.12, "triangle", 0.15);
        } else if (kind === "windup") {
            this._whoosh(level * 0.14, 0.3);
            this._tone(220, 0.22, level * 0.05, "sawtooth");
        } else if (kind === "pickup") {
            this._tone(880, 0.12, level * 0.1, "triangle");
            this._tone(1320, 0.2, level * 0.1, "triangle", 0.08);
            this._burst(level * 0.12, 1800, 0.05, "bandpass");
        }
    }

    /** Air past a moving arm: band-passed noise sweeping up. */
    _whoosh(level, dur) {
        const ctx = this.ctx;
        const t = ctx.currentTime;
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const bp = filter(ctx, "bandpass", 500, 1.4, null);
        bp.frequency.setValueAtTime(450, t);
        bp.frequency.exponentialRampToValueAtTime(2400, t + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0005, t);
        g.gain.linearRampToValueAtTime(level, t + dur * 0.45);
        g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
        s.connect(bp).connect(g).connect(this.master);
        s.start(t, Math.random() * 1.5, dur + 0.05);
    }

    _burst(level, freq, dur, type, when = 0) {
        const ctx = this.ctx;
        const t = ctx.currentTime + when;
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const f = filter(ctx, type, freq, type === "bandpass" ? 1.2 : 0.7, null);
        const g = ctx.createGain();
        g.gain.setValueAtTime(level, t);
        g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
        s.connect(f).connect(g).connect(this.master);
        s.start(t, Math.random() * 1.5, dur + 0.05);
    }

    /** A sine that falls in pitch: the body of a thump. */
    _drop(f0, f1, dur, level, when = 0) {
        const ctx = this.ctx;
        const t = ctx.currentTime + when;
        const o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.setValueAtTime(f0, t);
        o.frequency.exponentialRampToValueAtTime(f1, t + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(level, t);
        g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
        o.connect(g).connect(this.master);
        o.start(t);
        o.stop(t + dur + 0.05);
    }

    _thump(level, freq, dur, when = 0) {
        this._drop(freq, freq * 0.45, dur, level, when);
        this._burst(level * 0.5, 500, dur * 0.7, "lowpass", when);
    }

    _tone(freq, dur, level, type, when = 0) {
        const ctx = this.ctx;
        const t = ctx.currentTime + when;
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(level, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
        o.connect(g).connect(this.master);
        o.start(t);
        o.stop(t + dur + 0.05);
    }

    /**
     * The slam: a heavy body hit into packed snow, then a run of bone cracks,
     * each a few milliseconds of bright noise, and a low crunch under them.
     */
    _bail(hit) {
        // Corduroy: the impact itself is a driven, clipped crunch, and the body
        // then scrapes across crust and rock.
        this._crunch(0.55 + 0.45 * hit, 0, 0.22 + 0.18 * hit, 1400);
        this._crunch(0.35 + 0.35 * hit, 0.06, 0.12, 3200);
        this._scrape(0.22 + 0.3 * hit, 0.12, 0.45 + 0.6 * hit);
        this._drop(120, 38, 0.45, 0.6);
        this._burst(0.5, 700, 0.35, "lowpass");
        this._burst(0.32, 2600, 0.25, "bandpass", 0.02);
        const cracks = 4 + Math.round(hit * 8);
        let when = 0.03;
        for (let i = 0; i < cracks; i++) {
            const lvl = (0.3 + Math.random() * 0.3) * (0.6 + 0.4 * hit);
            this._crack(lvl, when);
            when += 0.012 + Math.random() * (i < 2 ? 0.03 : 0.07);
        }
        // Grinding crunch under the cracks.
        for (let i = 0; i < 10; i++) this._burst(0.12 * hit, 1600 + Math.random() * 1500, 0.02, "bandpass", 0.05 + i * 0.016);
        // A second, smaller tumble hit.
        this._thump(0.45 * hit, 85, 0.3, 0.32);
        this._burst(0.3 * hit, 900, 0.3, "lowpass", 0.32);
    }

    /** Noise driven hard through a clipper: a crunch with grit in it. */
    _crunch(level, when, dur, freq) {
        const ctx = this.ctx;
        const t = ctx.currentTime + when;
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const drive = ctx.createWaveShaper();
        drive.curve = this._clipCurve || (this._clipCurve = clipCurve(6));
        const lp = filter(ctx, "lowpass", freq, 0.9, null);
        const g = ctx.createGain();
        g.gain.setValueAtTime(level, t);
        g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
        s.connect(drive).connect(lp).connect(g).connect(this.master);
        s.start(t, Math.random() * 1.5, dur + 0.05);
    }

    /** A body sliding over crust: a gritty band of noise that stutters and fades. */
    _scrape(level, when, dur) {
        const ctx = this.ctx;
        const t = ctx.currentTime + when;
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const bp = filter(ctx, "bandpass", 1100, 1.6, null);
        bp.frequency.setValueAtTime(1600, t);
        bp.frequency.exponentialRampToValueAtTime(500, t + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0005, t);
        // Stutter: the body bounces as it slides.
        const steps = 10;
        for (let i = 0; i <= steps; i++) {
            const k = i / steps;
            const v = level * (1 - k) * (0.45 + 0.55 * Math.random());
            g.gain.linearRampToValueAtTime(Math.max(0.0005, v), t + k * dur);
        }
        s.connect(bp).connect(g).connect(this.master);
        s.start(t, Math.random() * 1.5, dur + 0.05);
    }

    _crack(level, when) {
        const ctx = this.ctx;
        const t = ctx.currentTime + when;
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const hp = filter(ctx, "highpass", 1200, 0.7, null);
        const bp = filter(ctx, "peaking", 3200 + Math.random() * 2500, 2.5, null);
        bp.gain.value = 10;
        const g = ctx.createGain();
        const dur = 0.018 + Math.random() * 0.025;
        g.gain.setValueAtTime(level, t);
        g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
        s.connect(hp).connect(bp).connect(g).connect(this.master);
        s.start(t, Math.random() * 1.5, dur + 0.02);
        // The knock under the snap.
        this._drop(260 + Math.random() * 200, 90, 0.05, level * 0.6, when);
    }

    // ---- trees and gates
    // Contact sounds for world/trees.js and world/slalom.js.

    /**
     * Riding through a pine's outer branches: a soft swish of needles, a
     * crackle of twigs and the flump of snow knocked off them.
     * @param {number} level 0..1, from speed and how deep into the branches
     * @param {number} depth 0 the crown's edge .. 1 next to the trunk
     */
    brush(level, depth) {
        const ctx = this.ctx;
        if (!ctx || ctx.state !== "running" || level <= 0.01) return;
        const t = ctx.currentTime;
        const dur = 0.22 + 0.2 * depth;
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const bp = filter(ctx, "bandpass", 2600, 0.8, null);
        bp.frequency.setValueAtTime(3200, t);
        bp.frequency.exponentialRampToValueAtTime(900, t + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0005, t);
        g.gain.linearRampToValueAtTime(0.32 * level, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
        s.connect(bp).connect(g).connect(this.master);
        s.start(t, Math.random() * 1.5, dur + 0.05);
        const twigs = 3 + Math.round(6 * depth);
        for (let i = 0; i < twigs; i++) {
            this._burst(0.07 * level * (0.5 + Math.random()), 3500 + Math.random() * 3000, 0.012 + Math.random() * 0.012, "bandpass", Math.random() * dur * 0.7);
        }
        this._burst(0.2 * level * (0.4 + 0.6 * depth), 420, 0.3 + 0.15 * depth, "lowpass", 0.04);
    }

    /**
     * A slalom gate hit: "pole" is a hard plastic whack with a crunch of snow
     * at its hinge, "cloth" the slap of the panel across the body.
     * @param {"pole"|"cloth"} kind
     * @param {number} strength 0..1
     */
    gate(kind, strength) {
        const ctx = this.ctx;
        if (!ctx || ctx.state !== "running") return;
        const k = Math.min(1, Math.max(0, strength));
        if (kind === "pole") {
            this._burst(0.1 + 0.24 * k, 2800, 0.045, "bandpass");
            this._drop(720, 300, 0.08, 0.08 + 0.18 * k);
            this._crunch(0.1 + 0.2 * k, 0.01, 0.09, 1800);
        } else {
            this._burst(0.12 + 0.24 * k, 3800, 0.03, "highpass");
            this._burst(0.08 + 0.18 * k, 900, 0.18, "lowpass", 0.01);
            this._drop(180, 90, 0.08, 0.06 + 0.12 * k);
        }
    }
}

/** Pentatonic steps, so a growing chain climbs a scale. */
const PENTA = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2, 9 / 4, 5 / 2, 3, 10 / 3, 4];

function gain(ctx, v, dest) {
    const g = ctx.createGain();
    g.gain.value = v;
    if (dest) g.connect(dest);
    return g;
}

function filter(ctx, type, freq, q, dest) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    if (dest) f.connect(dest);
    return f;
}

/** A soft-clip curve (tanh) for the crunch's waveshaper. */
function clipCurve(drive) {
    const n = 1024;
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        c[i] = Math.tanh(x * drive) / Math.tanh(drive);
    }
    return c;
}
