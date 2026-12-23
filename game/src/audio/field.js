// Same-origin excerpts. See public/sounds/field/CREDITS.txt.
const beds = ["alpine", "base", "edge", "slide", "lift"];
const local = ["wake", "rail", "rotor", "diesel", "slab", "gun"];
// Quiet sections in the licensed loops. Keep at least 300 ms of matching
// material behind each start, avoiding hard transients and loop seams.
const takeoffs = {
    base: [0.6, 3.3, 5.6, 1.5],
    slide: [0.9, 3.0, 4.3, 1.9],
    edge: [0.8, 4.4, 5.9, 2.5],
};
const hits = ["cheer", "brush", "bubbles", "splash", "soft", "firm", "crust", "fall", "strap", "steel", "splat"];
const clamp = x => Math.min(1, Math.max(0, x));

export class FieldAudio {
    constructor(ctx, master) {
        this.ctx = ctx;
        this.out = ctx.createGain();
        this.out.connect(master);
        // A single shared filter keeps the board's high-frequency detail
        // under soft snow. Wind, machinery and impacts bypass it.
        this.snow = ctx.createBiquadFilter();
        this.snow.type = "lowpass";
        this.snow.Q.value = -3;
        this.snow.frequency.value = 9000;
        this.snow.connect(this.out);
        this.attack = this.spray = 0;
        this.take = 0;
        this.sinceSnow = Infinity;
        this.buffers = {};
        this.voices = {};
        this.next = {};
        this.active = 0;
        this.boost = 0;
        this.scan = 0;
        this.proximity = 0;
        this.ready = Promise.allSettled([...beds, ...hits, ...local].map(async name => {
            const res = await fetch("/sounds/field/" + name + ".mp3");
            if (!res.ok) throw Error(name);
            const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
            if (beds.includes(name)) this.startLoop(name, buffer);
            this.buffers[name] = buffer;
        })).then(results => {
            this.restoreBoard();
            return results;
        });
    }

    // Share a surviving slide recording with a missing board channel.
    // Leave the failed decode visible in ready and buffers for diagnostics.
    // Different offsets prevent correlated copies of the same waveform.
    restoreBoard() {
        const b = this.buffers;
        if (!b.base && (b.slide || b.edge)) this.startLoop("base", b.slide || b.edge, 0.22);
        if (!b.edge && (b.slide || b.base)) this.startLoop("edge", b.slide || b.base, 0.46);
        if (!b.slide && (b.base || b.edge)) this.startLoop("slide", b.base || b.edge, 0.73);
    }

    startLoop(name, buffer, phase = 0) {
        const ctx = this.ctx;
        const source = ctx.createBufferSource(), gain = ctx.createGain();
        gain.gain.value = 0;
        source.buffer = buffer;
        source.loop = true;
        const pan = ctx.createStereoPanner();
        const board = name === "base" || name === "edge" || name === "slide";
        source.connect(gain).connect(pan).connect(board ? this.snow : this.out);
        source.start(0, phase * buffer.duration);
        this.voices[name] = { source, gain, pan };
    }

    // Machinery and avalanche voices start only within earshot. Schedule
    // a final stop after the fade even when a feature stops ticking entirely.
    nearby(name, level, rate, pan = 0) {
        if (!this.buffers[name]) return false;
        if (level < 0.002) {
            const v = this.voices[name];
            if (v) {
                this.bed(name, 0, rate, pan);
                v.source.stop(this.ctx.currentTime + 0.25);
                delete this.voices[name];
            }
        } else {
            if (!this.voices[name]) this.startLoop(name, this.buffers[name]);
            this.bed(name, level, rate, pan);
        }
        return true;
    }

    // Let the loaded tail brush out of the contact. A low, broad release
    // from soft snow lasts longer than a scrape off a groomed takeoff.
    release(ch, packed) {
        const t = this.ctx.currentTime;
        if (this.active >= 8 || this.next.release > t || ch.onWater) return;
        const recent = this.sinceSnow < 0.125;
        const hard = recent ? this.wasHard : packed;
        const depth = recent ? this.wasDepth : clamp(ch.powder || 0);
        const load = recent ? this.wasLoad : 0;
        const pressure = 0.7 * clamp(ch.pop) + 0.3 * load;
        const preferred = hard ? "edge" : depth > 0.55 ? "base" : "slide";
        const b = this.buffers;
        const name = b[preferred] ? preferred : (b.slide ? "slide" : b.base ? "base" : "edge");
        if (!b[name]) return;

        const i = this.take;
        this.take = (i + 1) % 4;
        this.next.release = t + 0.09;
        const speed = clamp(ch.speed / 25);
        const length = 0.11 + 0.07 * pressure + 0.07 * depth;
        const rise = 0.018 + depth * 0.011;
        const level = (0.16 + 0.39 * pressure + 0.16 * speed) * (hard ? 0.83 : 1);
        const voice = this.ctx.createBufferSource(), gain = this.ctx.createGain();
        voice.buffer = b[name];
        voice.playbackRate.value = 0.83 + 0.16 * speed + 0.10 * pressure - 0.12 * depth + (i - 1.5) * 0.018;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(level, t + rise);
        gain.gain.linearRampToValueAtTime(level * 0.31, t + length * 0.59);
        gain.gain.linearRampToValueAtTime(0, t + length);
        voice.connect(gain).connect(this.snow);
        this.active++;
        voice.onended = () => this.active--;
        voice.start(t, takeoffs[name][i]);
        voice.stop(t + length);
    }

    // The rider's landing must not be swallowed by the cooldown of a
    // nearby NPC using the same snow recording. Both respect the voice cap.
    touchdown(ch, packed) {
        const normal = clamp(ch.landImpact / 12);
        const firm = packed || ch.pipeRide?.active || ch.crust > 0.54;
        const cushion = firm ? 0 : clamp(ch.powder ?? ((ch.trackSink || 0) / 0.07));
        const level = (0.04 + 0.88 * normal) * (1 - 0.16 * cushion);
        const name = firm ? "firm" : "soft";
        const alternate = firm ? "soft" : "firm";
        return this.hit(this.buffers[name] ? name : alternate, level,
            1.14 - 0.24 * normal - 0.09 * cushion, 0.09, "landing");
    }

    hit(name, level, rate = 1, gap = 0.09, group = name) {
        const buffer = this.buffers[name];
        if (!buffer) return false;
        const t = this.ctx.currentTime;
        if (this.active >= 8 || this.next[group] > t || level < 0.01) return true;
        this.next[group] = t + gap;
        const source = this.ctx.createBufferSource(), gain = this.ctx.createGain();
        source.buffer = buffer;
        gain.gain.value = clamp(level);
        source.playbackRate.value = rate;
        source.connect(gain).connect(this.out);
        this.active++;
        source.onended = () => this.active--;
        source.start();
        return true;
    }

    bed(name, level, rate, pan = 0) {
        const v = this.voices[name];
        if (!v) return;
        const t = this.ctx.currentTime;
        // A queued exponential target keeps approaching its destination.
        // Avoid re-queuing identical values on every render tick.
        if (v.level !== level) {
            const contact = name === "base" || name === "edge" || name === "slide";
            const tau = name === "alpine" ? 0.12 : contact ? (level ? 0.027 : 0.012) : 0.045;
            v.gain.gain.setTargetAtTime(level, t, tau);
            v.level = level;
        }
        if (v.rate !== rate) {
            v.source.playbackRate.setTargetAtTime(rate, t, 0.12);
            v.rate = rate;
        }
        if (v.panTarget !== pan) {
            v.pan.pan.setTargetAtTime(pan, t, 0.085);
            v.panTarget = pan;
        }
    }

    update(ch, cam, solids, wind, angle, packed, edge, slide, air, dt) {
        const p = ch.position, vx = ch.velocity.x, vz = ch.velocity.z;
        const dx = p.x - cam.x, dz = p.z - cam.z;
        const inv = 1 / Math.max(0.1, Math.hypot(dx, dz));
        const wx = Math.sin(angle) * wind, wz = Math.cos(angle) * wind;
        // Airflow follows the rider relative to the airmass. A slow pop
        // in still air should not produce a full-speed wind cue.
        const relative = clamp(Math.hypot(vx - wx, vz - wz, air ? (ch.vy || 0) : 0) / 36);
        const cross = ((vx - wx) * dz - (vz - wz) * dx) * inv;
        this.bed("alpine", clamp(0.011 * wind + relative ** 2 * 0.59 + air * relative * 0.22 + this.boost * 0.29),
            0.82 + relative * 0.32 + this.boost * 0.16, Math.tanh(cross / 12) * 0.43);

        const speed = clamp(ch.speed / 30);
        const contact = ch.grounded && !ch.rail && !ch.onWater && !ch.bail;
        const move = contact ? clamp(ch.speed / 7) : 0;
        const hard = packed || ch.pipeRide?.active ? 1 : clamp(ch.crust || 0);
        const depth = (1 - hard) * clamp(ch.powder ?? ((ch.trackSink || 0) / 0.07));
        const wet = ch.surface === "whale";
        const now = this.ctx.currentTime;
        // Pressure can change without steering, and a sliding board can be
        // under load without cutting a clean arc. Older poses lack edgeLoad.
        const load = move * clamp(ch.edgeLoad ?? ((edge - 0.35) / 0.65));
        const cut = load * (1 - 0.72 * slide);
        const step = Math.max(0.001, dt ?? (now - (this.edgeTime ?? now)));
        // The controller may already be airborne on the release tick.
        if (contact) {
            this.wasDepth = depth;
            this.wasLoad = load;
            this.wasHard = hard > 0.54;
            this.sinceSnow = 0;
        } else this.sinceSnow += step;
        const strike = clamp((cut - (this.lastCut ?? cut)) / step * 0.13);
        const impact = ch.bailHit ? 0 : clamp((ch.landImpact || 0) / 12);
        this.attack = contact ? Math.max(strike, (this.attack || 0) * Math.exp(-step / 0.09)) : 0;
        // A cuff of displaced snow outlasts the pressure pulse. It must
        // release on takeoff, entry to water or transfer to a rail.
        const displaced = move * depth * Math.max(slide, load * 0.63, impact);
        this.spray = contact ? Math.max(displaced, (this.spray || 0) * Math.exp(-step / 0.16)) : 0;
        this.lastCut = cut;
        this.edgeTime = now;
        const side = Math.tanh(ch.carve * 1.6) * (vx * dx + vz * dz) * inv / Math.max(1, Math.hypot(vx, vz));
        const lowpass = wet ? 2050 : 6200 + 4400 * hard - 4400 * depth + 1100 * speed;
        if (contact && this.snow && Math.abs((this.cutoff || 0) - lowpass) > 80) {
            this.snow.frequency.setTargetAtTime(lowpass, now, 0.055);
            this.cutoff = lowpass;
        }
        this.bed("base", move * (0.35 + speed * 0.47) * (1 - 0.39 * hard) * (1 - 0.43 * load + 0.1 * depth),
            0.72 + speed * 0.36 - depth * 0.08);
        this.bed("edge", (0.032 * move + cut * (0.46 + 0.27 * hard + 0.18 * this.attack)) * (wet ? 0.58 : 1),
            0.73 + 0.17 * hard + speed * 0.2 + cut * 0.1 - depth * 0.08, 0.24 * side);
        this.bed("slide", move * clamp(slide * (0.69 + 0.27 * hard) + 0.39 * this.spray
            + load * (1 - slide) * 0.19 * this.attack + impact * 0.14),
            0.78 + speed * 0.31 + slide * 0.09 - depth * 0.12, -0.23 * side);
        if (contact && ch.crustBreak > 0) this.hit("crust", 0.22 + 0.64 * ch.crustBreak, 0.84 + speed * 0.32, 0.22);

        // Scan the streamed towers at 8 Hz. Only the closest sheave is voiced.
        const t = this.ctx.currentTime;
        if (t >= this.scan) {
            this.scan = t + 0.125;
            this.proximity = this.side = 0;
            for (const s of solids) {
                if (!s.c) continue;
                const x = s.x - p.x, z = s.z - p.z;
                const d = Math.hypot(x, z, s.y1 - p.y);
                const a = clamp(1 - d / 38);
                if (a > this.proximity) {
                    this.proximity = a;
                    this.side = (x * dz - z * dx) * inv / Math.max(1, d);
                }
            }
        }
        this.bed("lift", 0.8 * this.proximity ** 2, 1, this.side * 0.82);
    }
}
