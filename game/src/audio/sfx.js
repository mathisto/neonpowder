import { onAction, getInputContext } from '../core/bindings.js';
/**
 * Field recordings, foley, and fallback Web Audio layers.
 *
 * FieldAudio drives the primary mix. Legacy fallback layers follow the rider:
 *   wind     band-passed noise whose pitch and level climb with speed, louder
 *            and brighter in the air, gusting slowly, panned by how fast the
 *            rider is turning so it swings across the ears through a carve.
 *   carve    the hiss of the edge: noise, amplitude-modulated by slow noise so
 *            it crunches. Powder sounds low and soft; a packed track is bright.
 *   grind    a resonant metal scrape on rails.
 *   spin     a whoosh that follows the rotation rate in the air.
 *
 * One-shots fire from the controller's one-frame flags and the trick system's
 * events: jump pop, landings, berm thumps, a padded hit into snow and short chimes for
 * chains and ranks.
 *
 * Browsers start audio only after a user gesture, so the context is created on
 * the first key press, click or touch. M toggles mute.
 */

import { FieldAudio } from "./field.js";
import { S } from "../core/settings.js";
import { weather } from "../core/weather.js";
import { scrub, edgeGain } from "./edgeMix.js";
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
        const start = () => {if(getInputContext()!=='capture')this._start();};
        for (const ev of ["keydown", "pointerdown", "touchend"]) window.addEventListener(ev, start, { passive: true });
        onAction('mute',()=>this.setMuted(!this.muted));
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
        fetch("/sounds/drifthound.mp3")
            .then(r => r.arrayBuffer()).then(data => ctx.decodeAudioData(data))
            .then(buffer => { this.houndCall = buffer; })
            .catch(() => { /* A missing call should never block the rest of the mix. */ });
        fetch("/sounds/snow-impact.wav")
            .then((r) => r.arrayBuffer()).then((data) => ctx.decodeAudioData(data))
            .then((buffer) => { this.impact = buffer; })
            .catch(() => { /* Keep the existing snow contact sounds offline. */ });
        // Everything through a gentle compressor, so a bail does not clip.
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;
        comp.attack.value = 0.004;
        comp.release.value = 0.2;
        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : MASTER * this.volume;
        // Wide open, but for a rider under the snow (features/avalanche).
        this.muffle = filter(ctx, "lowpass", 22000, 0.5, comp);
        this.master.connect(this.muffle);
        this.field = new FieldAudio(ctx, this.master);
        // What still gets past the compressor is rounded off below full scale: never clipped.
        const round = ctx.createWaveShaper();
        round.curve = roundCurve();
        comp.connect(gain(ctx, 0.5, round));
        round.connect(ctx.destination);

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

        // ---- corduroy: noise chopped at the rate the ridges pass under the
        // edge (4.5 cm apart, so about 440 Hz at 20 m/s): the zipper buzz of a
        // fresh groomed run.
        this.cordGain = gain(ctx, 0, this.master);
        this.cordAm = gain(ctx, 0.5, this.cordGain);
        this._loop(filter(ctx, "bandpass", 2200, 1.1, this.cordAm));
        this.cordOsc = ctx.createOscillator();
        this.cordOsc.type = "triangle";
        this.cordOsc.frequency.value = 300;
        this.cordOsc.connect(gain(ctx, 0.5, this.cordAm.gain));
        this.cordOsc.start();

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
        this.spinGain = gain(ctx, 0, this.field.out);
        this.spinBp = filter(ctx, "bandpass", 500, 1.4, this.spinGain);
        const spinNoise = this._loop(this.spinBp);
        this.field.ready.then(() => {
            if (!this.field.buffers.alpine) return;
            const spin = ctx.createBufferSource();
            spin.buffer = this.field.buffers.alpine;
            spin.loop = true;
            spin.connect(this.spinBp);
            spin.start(0, 3);
            spinNoise.stop();
        });


        // ---- other riders: a few panned carve voices, handed to whoever is nearest.
        this.others = [];
        for (let i = 0; i < OTHER_VOICES; i++) {
            const pan = ctx.createStereoPanner();
            pan.connect(this.field.out);
            const g = gain(ctx, 0, pan);
            const bp = filter(ctx, "bandpass", 900, 0.8, g);
            const noise = this._loop(bp);
            this.others.push({ pan, g, bp });
            this.field.ready.then(() => {
                if (!this.field.buffers.edge) return;
                const edge = ctx.createBufferSource();
                edge.buffer = this.field.buffers.edge;
                edge.loop = true;
                edge.playbackRate.value = 0.92 + 0.06 * i;
                edge.connect(bp);
                edge.start(0, i * 1.7);
                noise.stop();
            });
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
     * A snow gun's fan: a broad roar that rises as the rider nears it, and
     * muffles to a low rush inside the plume.
     * @param {number} level 0..1 by distance @param {number} inside 0..1 whiteout
     */
    snowGun(level, inside) {
        const ctx = this.ctx;
        if (!ctx || ctx.state !== "running") return;
        if (this.field.nearby("gun", 0.59 * level, 1 - 0.24 * inside)) {
            this.gunGain?.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
            return;
        }
        if (!this.gunGain) {
            this.gunGain = gain(ctx, 0, this.master);
            this.gunLp = filter(ctx, "lowpass", 1400, 0.6, this.gunGain);
            this._loop(filter(ctx, "bandpass", 700, 0.5, this.gunLp));
        }
        const t = ctx.currentTime;
        this.gunGain.gain.setTargetAtTime(0.22 * level, t, 0.2);
        this.gunLp.frequency.setTargetAtTime(1400 - 900 * inside, t, 0.2);
    }

    /**
     * @param {number} dt
     * @param {import("../character/controller.js").CharacterController} ch
     * @param {import("../character/tricks.js").TrickSystem} tricks
     */
    update(dt, ch, tricks, cam, solids) {
        const ctx = this.ctx;
        if (!ctx || ctx.state !== "running") return;
        if (this.paused !== (dt <= 0)) {
            this.paused = dt <= 0;
            this.field.out.gain.setTargetAtTime(this.paused ? 0 : 1, ctx.currentTime, 0.055);
        }
        if (this.paused) return;
        const recorded = this.field.buffers;
        const t = ctx.currentTime;
        const k = 0.06; // smoothing time constant, s
        const sp = Math.min(1, ch.speed / 32);
        const air = ch.grounded || ch.rail ? 0 : 1;

        // Wind: gusts are a slow random walk.
        this._gust += (Math.random() - 0.5) * dt * 3 - this._gust * dt * 0.8;
        const gust = 1 + Math.max(-0.4, Math.min(0.6, this._gust));
        this.windGain.gain.setTargetAtTime(recorded.alpine ? 0 : (0.07 + sp * sp * 0.8 + air * 0.18) * gust, t, 0.15);
        this.windBp.frequency.setTargetAtTime(260 + sp * 900 + air * 300, t, 0.2);
        this.whistleGain.gain.setTargetAtTime(recorded.alpine ? 0 : Math.max(0, sp - 0.45) * 0.12 * gust, t, 0.2);
        this.whistleBp.frequency.setTargetAtTime(1400 + sp * 1400, t, 0.3);
        const turn = Math.max(-1, Math.min(1, ch.carve * 1.5));
        this.windPan.pan.setTargetAtTime(turn * 0.16, t, 0.12);

        // Carve: only with the board on the snow.
        const onSnow = ch.grounded && !ch.rail ? 1 : 0;
        const edge = 0.35 + 0.65 * Math.min(1, Math.abs(ch.carve) * 1.4);
        const surface = ch.surface || "powder";
        const groomed = surface === "groomed" ? 1 : 0;
        const packed = surface === "track" || groomed ? 1 : 0;
        const whale = surface === "whale" ? 1 : 0;
        const slide = scrub(ch);
        this.field.update(ch, cam, solids, 5 * S.windStrength * weather.windScale,
            S.windDirection * Math.PI / 180, packed, edge, slide, air);
        this.carveGain.gain.setTargetAtTime(recorded.base && recorded.edge ? 0 : onSnow * edgeGain(ch.speed, edge, packed, slide), t, k);
        // A whale is wet machine snow: a low, heavy hush.
        this.carveBp.frequency.setTargetAtTime(whale ? 520 : packed ? 3200 : 900 + 900 * edge, t, 0.08);
        this.cordGain.gain.setTargetAtTime(recorded.edge ? 0 : onSnow * groomed * Math.min(1, ch.speed / 14) * 0.075, t, 0.08);
        this.cordOsc.frequency.setTargetAtTime(Math.min(900, Math.max(40, ch.speed / 0.045)), t, 0.05);
        this.carveBp.Q.setTargetAtTime(packed ? 1.4 : 0.7, t, 0.1);

        // Grind.
        const rail = ch.rail ? 1 : 0;
        this.field.nearby("rail", rail * (0.4 + sp * 0.64), 0.94 + sp * 0.48);
        this.grindGain.gain.setTargetAtTime(recorded.rail ? 0 : rail * 0.32, t, rail ? 0.01 : 0.05);
        if (rail) {
            const f = 0.8 + Math.min(1, ch.speed / 20) * 0.5;
            this.grindOsc[0].frequency.setTargetAtTime(311 * f, t, 0.05);
            this.grindOsc[1].frequency.setTargetAtTime(467 * f, t, 0.05);
        }
        if (rail && !this._wasRail && !this.field.hit("steel", 0.88, 0.87 + sp * 0.22)) this._thump(0.5, 140, 0.12);
        this._wasRail = !!ch.rail;

        // Spin whoosh, from the rotation rate.
        const rate = air ? Math.abs(ch.spinRate) + Math.abs(ch.flipRate) : 0;
        const r01 = Math.min(1, rate / 14);
        this.spinGain.gain.setTargetAtTime(r01 * 0.35, t, 0.04);
        this.spinBp.frequency.setTargetAtTime(380 + r01 * 1100, t, 0.05);

        // The jump charge is silent: rumble and the snow off the tail
        // (vfx/chargeSpray.js) show it.

        // One-shots from the controller.
        if (ch.pop >= 0 && !this.field.hit("splat", 0.31 + ch.pop * 0.46, 0.75 + ch.pop * 0.32)) {
            this._burst(0.22 + 0.25 * ch.pop, 1400, 0.16, "lowpass");
            this._drop(170, 60, 0.18, 0.35 + 0.3 * ch.pop);
        }
        // Perfect pop: a bright rising chime; the landing boost gets a whoosh.
        if (this.arcadeCues && ch.perfect) [784, 1175, 1568].forEach((fq, i) => this._tone(fq, 0.16, 0.12, "square", i * 0.04));
        if (ch.boostStart && !this.field.hit("splat", 0.24, 0.66)) this._burst(0.35, 900, 0.5, "bandpass");
        if (ch.bermHop > 0 && !this.field.hit("soft", ch.bermHop * 0.48, 1.19)) this._thump(0.25 * ch.bermHop + 0.1, 110, 0.1);
        if (ch.landImpact > 0 && !ch.bailHit) {
            const i = Math.min(1, ch.landImpact / 14);
            if (!this.field.hit(packed ? "firm" : "soft", 0.16 + 0.8 * i, 1.16 - i * 0.28)) {
                this._thump(0.25 + 0.5 * i, 95, 0.22);
                this._burst(0.12 + 0.3 * i, 2400, 0.12, "bandpass");
            }
        }
        if (ch.bailHit > 0) {
            this._bail(ch.bailHit);
        }
        // Each bounce of a tumbling body: a crunch and a body thump.
        if (ch.thud > 0.1 && !this.field.hit("firm", ch.thud * 0.83, 1.21 - ch.thud * 0.36)) {
            this._crunch(0.25 + 0.45 * ch.thud, 0, 0.1 + 0.1 * ch.thud, 900);
            this._thump(0.45 * ch.thud, 75, 0.2);
        }

        // Cleared something in the air: a quick upward pair.
        if (this.arcadeCues && this.overs?.fresh) [784, 1175].forEach((f, i) => this._tone(f, 0.12, 0.09, "triangle", i * 0.06));

        // One-shots from the trick system.
        if (this.arcadeCues) for (const ev of tricks.events) {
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
                // The streak's multiplier stepped up: a short rising pair on top.
                if (ev.multUp) [1047, 1568].forEach((f, i) => this._tone(f, 0.14, 0.08, "triangle", 0.06 + i * 0.05));
            } else if (ev.kind === "rank" && ev.up) {
                [784, 988, 1319].forEach((f, i) => this._tone(f, 0.22, 0.12, "sine", i * 0.07));
            } else if (ev.kind === "rank" && !ev.up) {
                this._tone(330, 0.3, 0.08, "triangle");
            }
        }
        // Run clock: a start chime, a buzzer, and a fanfare for the result.
        for (const ev of this.runs ? this.runs.events : []) {
            if (this.arcadeCues && ev.kind === "runStart") [392, 523, 659].forEach((f, i) => this._tone(f, 0.16, 0.1, "square", i * 0.09));
            else if (ev.kind === "buzzer") this._tone(196, 0.6, 0.16, "sawtooth");
            else if (this.arcadeCues && ev.kind === "runEnd") [523, 659, 784, 1047, 1319].forEach((f, i) => this._tone(f, 0.35, 0.11, "triangle", i * 0.08));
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
            if (ch.thud > 0.1 && !this.field.hit("firm", ch.thud * 0.52 * att, 1.21 - ch.thud * 0.36)) {
                this._crunch((0.15 + 0.3 * ch.thud) * att, 0, 0.12, 900);
                this._thump(0.3 * ch.thud * att, 80, 0.2);
            }
            if (ch.bailHit > 0) {
                if (!this._snowHit(ch.bailHit, att * 0.55)) this._crunch((0.25 + 0.3 * ch.bailHit) * att, 0, 0.2, 1200);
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
            v.g.gain.setTargetAtTime((this.field.buffers.edge ? 1.2 : 0.45) * sp * edge * n.att, t, 0.08);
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
        if (kind === "splat" && this.field.hit("splat", level)) return;
        if (kind === "hit" && this.field.hit("firm", level, 1.15)) return;
        if ((kind === "pickup" || kind === "snatch") && this.field.hit("strap", level * 0.7)) return;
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
        s.buffer = this.field.buffers.alpine || this.noise;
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

    /** Cloth and snow take the first contact. Subsequent hits come from actual thuds. */
    _snowHit(hit, distanceGain = 1) {
        if (!this.impact) return false;
        const ctx = this.ctx, source = ctx.createBufferSource(), gain = ctx.createGain();
        source.buffer = this.impact;
        source.playbackRate.value = 1.1 - 0.23 * Math.min(1, hit);
        gain.gain.value = (0.48 + 0.84 * hit) * distanceGain;
        source.connect(gain).connect(this.master);
        source.start();
        return true;
    }

    _bail(hit) {
        if (!this._snowHit(hit)) this._crunch(0.55 + 0.45 * hit, 0, 0.22 + 0.18 * hit, 1400);
        this._scrape(0.22 + 0.3 * hit, 0.12, 0.45 + 0.6 * hit);
    }

    /**
     * One bone snap: a broadband click into three damped resonances at
     * inharmonic ratios, like a stick breaking. `pitch` sets the bone's size
     * (high is thin), `spread` how far the modes sit apart.
     */
    _snap(level, when, pitch, spread) {
        const ctx = this.ctx;
        const t = ctx.currentTime + when;
        const p = pitch * (0.85 + 0.3 * Math.random());
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const g = ctx.createGain();
        g.gain.setValueAtTime(level, t);
        g.gain.exponentialRampToValueAtTime(0.0005, t + 0.006);
        s.connect(g);
        // The click itself, so the attack has its crack.
        const hp = filter(ctx, "highpass", 1800, 0.7, null);
        g.connect(hp).connect(this.master);
        for (const r of [1, spread * (0.9 + 0.2 * Math.random()), spread * spread * (0.85 + 0.3 * Math.random())]) {
            const bp = filter(ctx, "bandpass", Math.min(14000, p * r), 18 + Math.random() * 14, null);
            const out = ctx.createGain();
            out.gain.value = 5 / r;
            g.connect(bp).connect(out).connect(this.master);
        }
        s.start(t, Math.random() * 1.5, 0.08);
        // The knock of the body behind it.
        this._drop(p * 0.09, 70, 0.06, level * 0.5, when);
    }

    /** Fibres giving way after a snap: clicks that thin out and drop in pitch. */
    _splinter(level, when, count, pitch) {
        let w = when;
        for (let i = 0; i < count; i++) {
            const f = i / Math.max(1, count);
            this._click(level * (1 - 0.7 * f) * (0.5 + 0.5 * Math.random()), w, pitch * (1 - 0.4 * f) * (0.8 + 0.4 * Math.random()));
            w += 0.006 + Math.random() * 0.02 * (1 + 2 * f);
        }
    }

    /** One tiny crackle grain. */
    _click(level, when, freq) {
        const ctx = this.ctx;
        const t = ctx.currentTime + when;
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const bp = filter(ctx, "bandpass", freq, 6, null);
        const g = ctx.createGain();
        const dur = 0.004 + Math.random() * 0.008;
        g.gain.setValueAtTime(level * 3, t);
        g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
        s.connect(bp).connect(g).connect(this.master);
        s.start(t, Math.random() * 1.5, dur + 0.01);
    }

    /** A dense run of low, clipped grains: bone grinding on bone. */
    _grind(level, when, dur, freq) {
        const n = Math.round(dur / 0.009);
        for (let i = 0; i < n; i++) {
            const w = when + (i / n) * dur + Math.random() * 0.006;
            this._click(level * (0.4 + 0.6 * Math.random()) * (1 - 0.5 * (i / n)), w, freq * (0.6 + 0.8 * Math.random()));
        }
        this._crunch(level * 0.6, when, dur, freq * 0.8);
    }

    /** A joint leaving its socket: a hollow, wet pop that drops in pitch. */
    _socketPop(level, when) {
        const f = 420 + Math.random() * 180;
        this._drop(f, f * 0.35, 0.07, level, when);
        this._click(level * 0.8, when, 1300 + Math.random() * 500);
        this._burst(level * 0.25, 600, 0.05, "lowpass", when + 0.01);
    }

    /** Bell rung: a faint, detuned ring that fades. */
    _ring(level, when) {
        const f = 1900 + Math.random() * 500;
        this._tone(f, 1.1, level, "sine", when);
        this._tone(f * 1.006 + 3, 1.0, level * 0.7, "sine", when);
    }

    /**
     * The Drifthound (npc/drifthound.js). `level` already carries its distance.
     * roar: surfacing; growl: closing in; snap: the lunge; maul: the catch;
     * yelp: a hit or a stumble; thud: a tree, a tower or a rider; howl: leaving.
     */
    beast(kind, level) {
        const ctx = this.ctx;
        if (!ctx || ctx.state !== "running" || level <= 0.01) return;
        const v = 0.9 + Math.random() * 0.2;
        if (kind === "roar") {
            this._growlVoice(level * 0.9, 0, 1.4, 62 * v, 110 * v, 900);
            this._burst(level * 0.4, 500, 0.9, "lowpass", 0.05);
            this._thump(level * 0.6, 55, 0.5);
        } else if (kind === "growl") {
            this._growlVoice(level * 0.45, 0, 0.5 + Math.random() * 0.3, 55 * v, 70 * v, 600);
        } else if (kind === "snap") {
            this._growlVoice(level * 0.5, 0, 0.25, 90 * v, 140 * v, 1400);
            this._click(level * 0.9, 0.22, 2600);
            this._crunch(level * 0.35, 0.22, 0.06, 2200);
        } else if (kind === "maul") {
            this._growlVoice(level * 0.9, 0, 0.9, 70 * v, 50 * v, 1100);
            for (let i = 0; i < 4; i++) this._crunch(level * 0.4, 0.05 + i * 0.13 + Math.random() * 0.04, 0.08, 1600);
        } else if (kind === "yelp") {
            this._drop(420 * v, 900 * v, 0.08, level * 0.3);
            this._drop(900 * v, 380 * v, 0.18, level * 0.25, 0.08);
        } else if (kind === "thud") {
            this._thump(level * 0.7, 70, 0.3);
            this._crunch(level * 0.4, 0, 0.14, 1000);
        } else if (kind === "howl") {
            this.howl(level * 0.56);
        }
    }

    /** The departure and the catch are the same animal at two distances.
     * Skip only the measured leading quiet. A replay can interrupt a long tail. */
    howl(level = 1) {
        const ctx = this.ctx;
        if (!this.houndCall || !ctx || ctx.state !== "running") return;
        const t = ctx.currentTime;
        if (this.lastCall) {
            this.lastCall.level.gain.setTargetAtTime(0, t, 0.02);
            this.lastCall.source.stop(t + 0.1);
        }
        const source = ctx.createBufferSource();
        source.buffer = this.houndCall;
        const volume = gain(ctx, Math.min(1, level) * 0.92, this.master);
        source.connect(volume);
        this.lastCall = { source, level: volume };
        source.onended = () => {
            if (this.lastCall?.source === source) this.lastCall = null;
            source.disconnect();
            volume.disconnect();
        };
        source.start(t, 0.18);
    }

    /** A throaty growl: a low saw and noise through a lowpass, with a rough tremolo. */
    _growlVoice(level, when, dur, f0, f1, cut) {
        const ctx = this.ctx;
        const t = ctx.currentTime + when;
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(f0, t);
        o.frequency.linearRampToValueAtTime(f1, t + dur * 0.4);
        o.frequency.linearRampToValueAtTime(f0 * 0.85, t + dur);
        const n = ctx.createBufferSource();
        n.buffer = this.noise;
        const nb = filter(ctx, "bandpass", 300, 1.2, null);
        const ng = ctx.createGain();
        ng.gain.value = 0.6;
        const lp = filter(ctx, "lowpass", cut, 1.1, null);
        const trem = ctx.createOscillator();
        trem.frequency.value = 23 + Math.random() * 9;
        const tg = ctx.createGain();
        tg.gain.value = 0.5;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0005, t);
        g.gain.linearRampToValueAtTime(level, t + Math.min(0.12, dur * 0.3));
        g.gain.setValueAtTime(level, t + dur * 0.6);
        g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
        trem.connect(tg).connect(g.gain);
        o.connect(lp);
        n.connect(nb).connect(ng).connect(lp);
        lp.connect(g).connect(this.master);
        o.start(t); trem.start(t);
        n.start(t, Math.random() * 1.5, dur + 0.05);
        o.stop(t + dur + 0.05); trem.stop(t + dur + 0.05);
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
        s.buffer = this.field.buffers.slide || this.noise;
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
        if (this.field.hit("brush", level * 0.75, 0.92 + depth * 0.26, 0.18)) return;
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
        if (kind === "pole" && this.field.hit("strap", 0.26 + k * 0.4, 1.3)) return;
        if (kind !== "pole" && this.field.hit("splat", 0.2 + k * 0.38, 1.14)) return;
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

/** Straight up to 0.75, then bending to 0.96 at twice full scale (the input is halved). */
function roundCurve() {
    const n = 4097, c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 4 - 2, a = Math.abs(x);
        c[i] = a < 0.75 ? x : Math.sign(x) * (0.75 + 0.21 * Math.tanh((a - 0.75) / 0.21));
    }
    return c;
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
