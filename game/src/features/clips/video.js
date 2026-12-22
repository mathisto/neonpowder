/**
 * The clip as a file. While a replay plays, each film frame is drawn on a 2D
 * canvas (the picture, the bars, the name and points, which on screen are
 * page elements) and encoded. Frames sit on an exact 30 or 60 fps grid
 * whatever the display does.
 *
 * WebCodecs does the work where the browser has it: H.264 and AAC in an MP4,
 * or VP9 and Opus where those are missing. Browsers without WebCodecs record
 * the canvas with MediaRecorder instead. Nothing is sent anywhere.
 */

import { writeMp4 } from "./mp4.js";

const AUDIO_RATE_KBPS = 160000;
/** Frames waiting for the encoder before new ones are left out. */
const QUEUE_MAX = 24;

/** The sound of the game, tapped after the master volume. */
class Sound {
    constructor(sfx) {
        this.sfx = sfx;
        this.chunks = [];
        this.on = false;
    }

    /** Make the tap once there is an audio context; resolves false without one. */
    async ready() {
        const { ctx, master } = this.sfx;
        if (!ctx || !master || !ctx.audioWorklet) return false;
        if (this.node) return true;
        if (!this._making) {
            this._making = (async () => {
                await ctx.audioWorklet.addModule(new URL("./tap.worklet.js", import.meta.url));
                // The same gentle compressor the speakers get (audio/sfx.js).
                const comp = (this.comp = ctx.createDynamicsCompressor());
                comp.threshold.value = -14;
                comp.ratio.value = 4;
                comp.attack.value = 0.004;
                comp.release.value = 0.2;
                const node = new AudioWorkletNode(ctx, "clip-tap", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: "explicit" });
                node.port.onmessage = (e) => { if (this.on) this.chunks.push(e.data); };
                this.node = node;
            })();
        }
        await this._making;
        return true;
    }

    start() {
        if (!this.node) return;
        const { ctx, master } = this.sfx;
        this.chunks = [];
        this.on = true;
        this.from = Math.round(ctx.currentTime * ctx.sampleRate);
        this.rate = ctx.sampleRate;
        // Only wired up while recording, so it costs nothing the rest of the time.
        master.connect(this.comp);
        this.comp.connect(this.node);
        // The worklet writes silence; connecting it is what keeps it running.
        this.node.connect(ctx.destination);
    }

    stop() {
        if (!this.on) return;
        this.on = false;
        try {
            this.sfx.master.disconnect(this.comp);
            this.comp.disconnect();
            this.node.disconnect();
        } catch { /* already apart */ }
    }

    /** `seconds` of stereo, laid out by the audio clock; null if nothing was heard. */
    take(seconds) {
        if (!this.chunks.length) return null;
        const n = Math.round(seconds * this.rate), out = new Float32Array(n * 2);
        for (const c of this.chunks) {
            const o = c.at - this.from;
            for (let i = Math.max(0, -o); i < c.pcm.length / 2 && o + i < n; i++) {
                out[(o + i) * 2] = c.pcm[i * 2];
                out[(o + i) * 2 + 1] = c.pcm[i * 2 + 1];
            }
        }
        this.chunks = [];
        return out;
    }
}

async function pickVideo(width, height, fps, bitrate, open) {
    if (typeof VideoEncoder === "undefined") return null;
    const rate = { width, height, framerate: fps, bitrate };
    for (const hardwareAcceleration of ["prefer-hardware", "no-preference"]) {
        for (const codec of open ? [] : ["avc1.64002a", "avc1.640033", "avc1.4d402a", "avc1.42e02a"]) {
            const c = { codec, ...rate, hardwareAcceleration, avc: { format: "avc" } };
            try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* next */ }
        }
    }
    // VP9 runs on the processor, which keeps up with 720p at 30.
    const c = { codec: "vp09.00.31.08", width: 1280, height: 720, framerate: 30, bitrate: 4e6, latencyMode: "realtime" };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* none */ }
    return null;
}

async function pickAudio(rate, open) {
    if (typeof AudioEncoder === "undefined") return null;
    for (const codec of open ? ["opus"] : ["mp4a.40.2", "opus"]) {
        const c = { codec, sampleRate: rate, numberOfChannels: 2, bitrate: AUDIO_RATE_KBPS };
        try { if ((await AudioEncoder.isConfigSupported(c)).supported) return c; } catch { /* next */ }
    }
    return null;
}

const bytes = (d) => (d instanceof ArrayBuffer ? new Uint8Array(d.slice(0)) : new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)));

export class VideoMaker {
    /** @param {any} sfx @param {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} paint */
    constructor(sfx, paint) {
        this.sound = new Sound(sfx);
        this.paint = paint;
        this.canvas = document.createElement("canvas");
        this.recording = false;
        /** For tests: "recorder" takes the MediaRecorder way, "open" VP9 and Opus. */
        this.force = "";
    }

    /**
     * Get an encoder ready. Resolves false when the browser cannot record.
     * @param {number} width @param {number} height @param {number} fps
     */
    async open(width, height, fps) {
        this.close();
        const run = (this._run = { fps, n: 0, dropped: 0, samples: [], error: null, sent: 0 });
        /** The grid the film has to run on; an encoder may ask for a slower one. */
        this.fps = fps;
        this.canvas.width = width;
        this.canvas.height = height;
        this.ctx = this.canvas.getContext("2d", { alpha: false });
        this.ctx.imageSmoothingQuality = "high";
        const heard = this.sound.ready().catch(() => false);
        // Spray and falling snow are hard on an encoder: 17 Mbit/s for 1080p60.
        const bitrate = Math.round(width * height * fps * 0.14);
        const config = this.force === "recorder" ? null : await pickVideo(width, height, fps, bitrate, this.force === "open");
        run.heard = await heard;
        if (this._run !== run) return false;
        if (config) {
            run.config = config;
            fps = run.fps = this.fps = config.framerate;
            this.canvas.width = config.width;
            this.canvas.height = config.height;
            this.ctx.imageSmoothingQuality = "high";
            run.encoder = new VideoEncoder({
                output: (chunk, meta) => {
                    if (meta?.decoderConfig?.description) run.description = bytes(meta.decoderConfig.description);
                    if (meta?.decoderConfig?.colorSpace) run.fullRange = !!meta.decoderConfig.colorSpace.fullRange;
                    const data = new Uint8Array(chunk.byteLength);
                    chunk.copyTo(data);
                    run.samples.push({ data, key: chunk.type === "key", frame: Math.round((chunk.timestamp * fps) / 1e6) });
                },
                error: (e) => { run.error = e; },
            });
            run.encoder.configure(config);
            return true;
        }
        return this._openRecorder(run, bitrate);
    }

    _openRecorder(run, bitrate) {
        if (typeof MediaRecorder === "undefined" || !this.canvas.captureStream) return false;
        const type = ["video/mp4;codecs=avc1.64002a,mp4a.40.2", "video/mp4;codecs=avc1.42e02a,mp4a.40.2", "video/webm;codecs=vp9,opus",
            "video/webm;codecs=vp8,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
        if (!type) return false;
        const stream = this.canvas.captureStream(run.fps);
        if (run.heard) {
            run.dest = this.sound.sfx.ctx.createMediaStreamDestination();
            this.sound.comp.connect(run.dest);
            for (const t of run.dest.stream.getAudioTracks()) stream.addTrack(t);
        }
        run.parts = [];
        run.type = type.split(";")[0];
        run.recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrate });
        run.recorder.ondataavailable = (e) => { if (e.data.size) run.parts.push(e.data); };
        return true;
    }

    /** The first film frame is about to be drawn. */
    start() {
        this.recording = true;
        this.sound.start();
        this._run.recorder?.start();
        this._run.from = performance.now();
    }

    /** The picture on screen, `count` steps of the grid long; `cut` on a new shot. */
    frame(count, cut) {
        const run = this._run;
        if (!this.recording || !run || run.error) return;
        this.paint(this.ctx, this.canvas.width, this.canvas.height);
        for (let i = 0; i < count; i++, run.n++) {
            if (!run.encoder) continue;
            // A slow encoder loses frames, not the game: the one before stays up longer.
            if (run.encoder.encodeQueueSize > QUEUE_MAX && run.n > 0) { run.dropped++; continue; }
            const f = new VideoFrame(this.canvas, { timestamp: Math.round((run.n * 1e6) / run.fps), duration: Math.round(1e6 / run.fps) });
            run.encoder.encode(f, { keyFrame: run.sent++ % run.fps === 0 || (cut && i === 0) });
            f.close();
        }
    }

    /**
     * End the film and write the file.
     * @returns {Promise<{ blob: Blob, ext: string, seconds: number, width: number, height: number, dropped: number, codec: string }|null>}
     */
    async finish() {
        const run = this._run;
        if (!this.recording || !run) return null;
        this.recording = false;
        this.sound.stop();
        const { width, height } = this.canvas, seconds = run.n / run.fps;
        const done = { ext: "mp4", seconds, width, height, dropped: run.dropped };
        if (run.recorder) {
            // This way the file runs on the clock, not on the grid.
            done.seconds = (performance.now() - run.from) / 1000;
            await new Promise((res) => { run.recorder.onstop = res; run.recorder.stop(); });
            run.dest?.disconnect();
            const blob = new Blob(run.parts, { type: run.type });
            return blob.size ? { ...done, blob, ext: run.type.endsWith("mp4") ? "mp4" : "webm", codec: run.recorder.mimeType } : null;
        }
        // The tap posts its last block from the audio thread.
        await new Promise((r) => setTimeout(r, 60));
        const pcm = run.heard ? this.sound.take(seconds) : null;
        await run.encoder.flush();
        run.encoder.close();
        if (run.error || !run.samples.length || this._run !== run) return null;
        const audio = pcm ? await this._encodeSound(pcm, this.sound.rate) : null;
        const file = writeMp4({
            codec: run.config.codec, description: run.description, fullRange: run.fullRange, width, height, fps: run.fps, samples: run.samples,
        }, audio);
        const codec = run.config.codec.split(".")[0] + (audio ? "+" + audio.codec.split(".")[0] : "");
        this._run = null;
        return { ...done, blob: new Blob([file], { type: "video/mp4" }), codec };
    }

    async _encodeSound(pcm, rate) {
        const config = await pickAudio(rate, this.force === "open");
        if (!config) return null;
        const samples = [];
        // Opus always counts time at 48 kHz, whatever went in.
        const scale = config.codec === "opus" ? 48000 : rate;
        let description, failed = false;
        const enc = new AudioEncoder({
            output: (chunk, meta) => {
                if (meta?.decoderConfig?.description) description = bytes(meta.decoderConfig.description);
                const data = new Uint8Array(chunk.byteLength);
                chunk.copyTo(data);
                samples.push({ data, duration: Math.round(((chunk.duration || 0) * scale) / 1e6) || (config.codec === "opus" ? 960 : 1024) });
            },
            error: () => { failed = true; },
        });
        enc.configure(config);
        const step = Math.round(rate / 10);
        for (let i = 0; i * 2 < pcm.length; i += step) {
            const part = pcm.slice(i * 2, (i + step) * 2);
            const d = new AudioData({
                format: "f32", sampleRate: rate, numberOfChannels: 2, numberOfFrames: part.length / 2,
                timestamp: Math.round((i * 1e6) / rate), data: part,
            });
            enc.encode(d);
            d.close();
        }
        try { await enc.flush(); } catch { failed = true; }
        if (enc.state !== "closed") enc.close();
        if (failed || !samples.length) return null;
        return { codec: config.codec, description, channels: 2, rate: scale, bitrate: config.bitrate, samples };
    }

    /** Drop whatever is being made. */
    close() {
        const run = this._run;
        this._run = null;
        this.recording = false;
        this.sound.stop();
        if (!run) return;
        if (run.encoder && run.encoder.state !== "closed") run.encoder.close();
        if (run.recorder && run.recorder.state !== "inactive") run.recorder.stop();
        run.dest?.disconnect();
    }
}
