// Same-origin excerpts. See public/sounds/field/CREDITS.txt.
const beds = ["alpine", "base", "edge", "slide", "lift"];
const local = ["wake", "rail", "rotor", "diesel", "slab", "gun"];
const hits = ["cheer", "brush", "bubbles", "splash", "soft", "firm", "crust", "fall", "strap", "steel", "splat"];
const clamp = x => Math.min(1, Math.max(0, x));

export class FieldAudio {
    constructor(ctx, master) {
        this.ctx = ctx;
        this.out = ctx.createGain();
        this.out.connect(master);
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
        }));
    }

    startLoop(name, buffer) {
        const ctx = this.ctx;
        const source = ctx.createBufferSource(), gain = ctx.createGain();
        gain.gain.value = 0;
        source.buffer = buffer;
        source.loop = true;
        const pan = ctx.createStereoPanner();
        source.connect(gain).connect(pan).connect(this.out);
        source.start();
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

    hit(name, level, rate = 1, gap = 0.09) {
        const buffer = this.buffers[name];
        if (!buffer) return false;
        const t = this.ctx.currentTime;
        if (this.active >= 8 || this.next[name] > t || level < 0.01) return true;
        this.next[name] = t + gap;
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
        v.gain.gain.setTargetAtTime(level, t, name === "alpine" ? 0.16 : 0.045);
        v.source.playbackRate.setTargetAtTime(rate, t, 0.15);
        v.pan.pan.setTargetAtTime(pan, t, 0.1);
    }

    update(ch, cam, solids, wind, angle, packed, edge, slide, air) {
        const p = ch.position, vx = ch.velocity.x, vz = ch.velocity.z;
        const dx = p.x - cam.x, dz = p.z - cam.z;
        const inv = 1 / Math.max(0.1, Math.hypot(dx, dz));
        const wx = Math.sin(angle) * wind, wz = Math.cos(angle) * wind;
        const relative = clamp(Math.hypot(vx - wx, vz - wz) / 36);
        const cross = ((vx - wx) * dz - (vz - wz) * dx) * inv;
        this.bed("alpine", 0.018 * wind + relative ** 2 * 0.8 + air * 0.13 + this.boost * 0.36,
            0.83 + relative * 0.37 + this.boost * 0.22, Math.tanh(cross / 12) * 0.56);

        const speed = clamp(ch.speed / 28);
        const move = ch.grounded && !ch.rail && !ch.onWater && !ch.bail ? clamp(ch.speed / 9) : 0;
        // Unload through the edge change. A fresh bite has a short attack,
        // followed by a sustained cut. Deep powder keeps more of the base.
        const hard = packed ? 1 : clamp(ch.crust || 0);
        const depth = (1-hard)*clamp((ch.trackSink || 0)/0.08);
        const load = move*clamp((edge-0.35)/0.65);
        const now = this.ctx.currentTime;
        const dt = Math.max(0.001,now-(this.edgeTime ?? now));
        const bite = clamp((load-(this.load ?? load))/dt*0.14);
        this.attack = Math.max(bite,(this.attack || 0)*Math.exp(-dt/0.11));
        this.load = load;
        this.edgeTime = now;
        const side = Math.tanh(ch.carve*1.6)*Math.sign(vx*dx+vz*dz);
        this.bed("base", move*(0.33+speed*0.5)*(1-0.52*hard)*(1-0.32*load+0.1*depth),
            0.68+speed*0.42-depth*0.08);
        this.bed("edge", (0.08*move+load*(0.49+0.32*hard+0.18*this.attack))*(1-0.62*slide),
            0.69+0.21*hard+speed*0.24+load*0.12-depth*0.09,0.24*side);
        this.bed("slide", move*(slide+load*(1-slide)*(0.17*depth+0.12*this.attack))*(0.68+0.32*hard),
            0.75+speed*0.38-depth*0.09,-0.19*side);
        if (ch.crustBreak > 0) this.hit("crust", 0.22 + 0.64 * ch.crustBreak, 0.84 + speed * 0.32, 0.22);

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
