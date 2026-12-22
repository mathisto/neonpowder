// Renders the music's real graph offline and measures it: an air, a landing,
// every color, clicks, clipping. Nothing is played and the GPU is not used.
//
//   node tools/checks/music.mjs [--wav dir]      a minute; throws on a failure
//
// audio/sfx.js and audio/music.js run as they are, on an OfflineAudioContext
// that stops 60 times a second for the same calls the game's frame makes.

import { createServer } from "vite";
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

async function inPage({ wav }) {
    const SR = 48000;
    // The same noise every time.
    let seed = 1;
    Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const { Sfx } = await import("/src/audio/sfx.js");
    const { Music } = await import("/src/audio/music.js");
    const { TRACKS } = await import("/src/audio/tracks.js");
    const wavs = {};

    /** Render `seconds` of the game's sound; `frame(t, music, ch, sfx)` runs 60 times a second. */
    async function render(track, seconds, frame, { sound = false, sine = false, extras = true, plain = false } = {}) {
        const ctx = new OfflineAudioContext(2, Math.round(SR * seconds), SR);
        Object.defineProperty(ctx, "state", { get: () => "running" });
        const real = globalThis.AudioContext;
        globalThis.AudioContext = function () { return ctx; };
        const sfx = new Sfx();
        sfx._start();
        globalThis.AudioContext = real;
        const music = new Music(sfx);
        const ch = {
            speed: 18, grounded: true, rail: null, carve: 0.4, surface: "powder", spinRate: 0, flipRate: 0, bail: 0,
            pop: -1, perfect: false, boostStart: false, bermHop: 0, landImpact: 0, bailHit: 0, thud: 0, bailSite: "hip",
        };
        music.order = TRACKS.map((_, i) => (i + track) % TRACKS.length);
        const none = { events: [], chain: null };
        music.update(0, ch);
        while (!music.buffer) await new Promise((r) => setTimeout(r, 5));
        if (sine) {
            const b = ctx.createBuffer(2, music.buffer.length, SR);
            for (let c = 0; c < 2; c++) {
                const d = b.getChannelData(c);
                for (let i = 0; i < d.length; i++) d[i] = 0.4 * Math.sin((2 * Math.PI * 331 * i) / SR);
            }
            music.buffer = b;
            music._play(0);
        }
        if (!extras) {
            music.mix.hit = () => {};
            music.mix._percussion = () => {};
        }
        if (plain) sfx.master.disconnect(), sfx.master.connect(ctx.destination);
        const step = 1 / 60;
        let n = 1;
        const tick = () => {
            const t = ctx.currentTime;
            ch.pop = -1; ch.landImpact = 0; ch.bailHit = 0;
            frame(t, music, ch, sfx);
            if (sound) sfx.update(step, ch, none);
            music.update(step, ch);
            if (++n * step < seconds) ctx.suspend(n * step).then(tick);
            ctx.resume();
        };
        ctx.suspend(step).then(tick);
        const buf = await ctx.startRendering();
        return { L: buf.getChannelData(0), R: buf.getChannelData(1), music, buf };
    }

    // ------------------------------------------------------------- measuring
    const FN = 4096;
    function fft(re, im) {
        const n = re.length;
        for (let i = 1, j = 0; i < n; i++) {
            let b = n >> 1;
            for (; j & b; b >>= 1) j ^= b;
            j ^= b;
            if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
        }
        for (let len = 2; len <= n; len <<= 1) {
            for (let k = 0; k < len / 2; k++) {
                const a = (-2 * Math.PI * k) / len, wr = Math.cos(a), wi = Math.sin(a);
                for (let i = k; i < n; i += len) {
                    const j = i + len / 2, xr = re[j] * wr - im[j] * wi, xi = re[j] * wi + im[j] * wr;
                    re[j] = re[i] - xr; im[j] = im[i] - xi; re[i] += xr; im[i] += xi;
                }
            }
        }
    }
    /** RMS level in dB of each band over [a, b] s. */
    function bands(x, a, b, edges, size = FN) {
        const pow = edges.map(() => 0);
        let count = 0;
        for (let i = Math.round(a * SR); i + size <= Math.min(x.length, Math.round(b * SR)); i += size / 2) {
            const re = new Float64Array(size), im = new Float64Array(size);
            for (let k = 0; k < size; k++) re[k] = x[i + k] * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / size));
            fft(re, im);
            for (let k = 1; k < size / 2; k++) {
                const f = (k * SR) / size, e = edges.findIndex(([lo, hi]) => f >= lo && f < hi);
                if (e >= 0) pow[e] += (re[k] * re[k] + im[k] * im[k]) * 2;
            }
            count++;
        }
        return pow.map((p) => +(10 * Math.log10(p / count / (size * size * 0.375) + 1e-14)).toFixed(1));
    }
    const EDGES = [[25, 120], [120, 500], [500, 2000], [2000, 7000], [7000, 18000]];
    const peak = (...xs) => {
        let m = 0;
        for (const x of xs) for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
        return m;
    };
    /** Peak between the samples too: four times oversampled, near the loud ones. */
    const truePeak = (...xs) => {
        const top = peak(...xs);
        let m = top;
        for (const x of xs) {
            for (let i = 16; i < x.length - 16; i++) {
                if (Math.abs(x[i]) < 0.7 * top) continue;
                for (const fr of [0.25, 0.5, 0.75]) {
                    let s = 0;
                    for (let k = -15; k <= 16; k++) {
                        const u = fr - k, w = 0.5 + 0.5 * Math.cos((Math.PI * u) / 16.5);
                        s += x[i + k] * (Math.sin(Math.PI * u) / (Math.PI * u)) * w;
                    }
                    m = Math.max(m, Math.abs(s));
                }
            }
        }
        return m;
    };
    const dB = (v) => +(20 * Math.log10(v + 1e-9)).toFixed(1);
    const out = {};
    const save = (name, r) => {
        if (!wav) return;
        const n = r.L.length, d = new Int16Array(n * 2);
        for (let i = 0; i < n; i++) {
            d[2 * i] = Math.max(-1, Math.min(1, r.L[i])) * 32767;
            d[2 * i + 1] = Math.max(-1, Math.min(1, r.R[i])) * 32767;
        }
        let s = "";
        const u = new Uint8Array(d.buffer);
        for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
        wavs[name] = btoa(s);
    };

    // ------------------------------------------- 1. an air, on every track
    const UP = 8, DOWN = 10.4;
    /** An air of 2.4 s at a cruise, landed clean. */
    const flight = (t, m) => {
        const r = m.ride;
        r.on = true;
        r.intensity = 0.35;
        const was = r.air;
        r.air = t > UP + 0.1 && t < DOWN ? t - UP : 0;
        if (was && !r.air) { m._landedAt = t; m.land(0.3 + was / 3); }
    };
    out.air = {};
    for (let i = 0; i < TRACKS.length; i++) {
        const r = await render(i, 14, flight);
        save("air-" + TRACKS[i].file.replace(".ogg", ""), r);
        const mono = r.L.map((v, k) => (v + r.R[k]) / 2);
        const a = {
            before: bands(mono, UP - 3, UP, EDGES), up: bands(mono, UP + 0.4, DOWN, EDGES),
            landed: bands(mono, DOWN + 0.02, DOWN + 0.35, EDGES), after: bands(mono, DOWN + 0.4, DOWN + 3, EDGES),
        };
        // How long after the landing call the low end is back at its level before the jump.
        const at = r.music._landedAt, win = 480;
        for (let k = 0; k < 40; k++) {
            const s = Math.round(at * SR) + k * 96;
            let e = 0, y = 0;
            for (let j = s - 1200; j < s + win; j++) { y += 0.012 * (mono[j] - y); if (j >= s) e += y * y; }
            if (10 * Math.log10(e / win) > a.before[0] - 1) { a.lowBackMs = k * 2 + 10; break; }
        }
        out.air[TRACKS[i].file] = a;
    }

    // ------------------------ 2. the bar line lands with the board, to the sample
    out.beat = {};
    for (let i = 0; i < TRACKS.length; i++) {
        const r = await render(i, 13, flight, { extras: false, plain: true });
        // Slide the track's bar line along the output and see where it fits.
        const m = r.music, at = Math.round((m._landedAt + 0.008) * SR);
        const beat = 60 / TRACKS[i].bpm;
        const src = m.buffer.getChannelData(0);
        let best = [-1, 0, 0];
        for (let b = 0; b * beat * 4 * SR + 9600 < src.length; b++) {
            const p = Math.round(b * beat * 4 * SR) + 2400;
            for (let lag = -480; lag <= 480; lag += 4) {
                let xy = 0, xx = 0, yy = 0;
                for (let k = 0; k < 7200; k += 6) {
                    const x = src[p + k], y = r.L[at + 2400 + k + lag];
                    xy += x * y; xx += x * x; yy += y * y;
                }
                const c = xy / Math.sqrt(xx * yy + 1e-12);
                if (c > best[0]) best = [c, b, lag];
            }
            if (b > 40) break;
        }
        out.beat[TRACKS[i].file] = { bar: best[1], offMs: +((best[2] / SR) * 1000 + 8).toFixed(2), fit: +best[0].toFixed(2) };
    }

    // ------------------------------------------- 3. what each color does
    const COLORS = {
        dusting: (r) => { r.intensity = 0.08; }, avalanche: (r) => { r.intensity = 1; },
        cruise: (r) => { r.intensity = 0.35; }, rail: (r) => { r.intensity = 0.35; r.rail = 1; r.balance = 0.4; },
        manual: (r) => { r.intensity = 0.35; r.press = 1; r.balance = 0.4; }, boost: (r) => { r.intensity = 0.35; r.boost = 1; },
        chaseFar: (r) => { r.intensity = 0.35; r.chase = 0.3; }, chaseNear: (r) => { r.intensity = 0.35; r.chase = 0.95; },
        aurora: (r) => { r.intensity = 0.35; r.aurora = 1; }, off: (r) => { r.on = false; },
    };
    out.colors = {};
    for (const [name, set] of Object.entries(COLORS)) {
        const r = await render(0, 13, (t, m) => { m.ride.on = true; set(m.ride); });
        save("color-" + name, r);
        const e = (x) => bands(x, 6, 13, [[25, 18000]])[0];
        out.colors[name] = { bands: bands(r.L, 6, 13, EDGES), side: +(e(r.R) - e(r.L)).toFixed(1) };
    }

    // ---------------------------------- 4. clicks: a pure tone through it all
    // Anything above 3 kHz is a click, as the tone is 331 Hz.
    const tour = (t, m, ch) => {
        flight(t, m);
        const r = m.ride;
        r.rail = t > 2 && t < 3 ? 1 : 0;
        r.press = t > 4 && t < 5 ? 1 : 0;
        r.balance = r.rail || r.press ? Math.sin(t * 5) : 0;
        r.boost = t > 6 && t < 7 ? 1 : 0;
        r.chase = t > 13 && t < 15 ? (t - 13) / 2 : 0;
        if (t >= 16 && !m._bailed) { m._bailed = true; ch.bailHit = 0.8; }
        if (t >= 19 && !m._off) { m._off = true; r.on = false; m.setEnabled(false); }
        if (t >= 20 && !m._on) { m._on = true; m.setEnabled(true); }
        if (t >= 19) r.on = false;
    };
    {
        const r = await render(0, 22, tour, { sine: true, extras: false, plain: true });
        const tone = bands(r.L, 1, 2, [[200, 500]])[0];
        let worst = -200, when = 0, land = -200;
        for (let t = 0.5; t < 21.8; t += 0.005) {
            const v = bands(r.L, t, t + 0.0108, [[3000, 20000]], 512)[0];
            // The landing is a hit on purpose, with a splash over the join: told apart.
            if (Math.abs(t - DOWN) < 0.04) land = Math.max(land, v);
            else if (v > worst) { worst = v; when = t; }
        }
        out.clicks = { tone, below: +(tone - worst).toFixed(1), at: +when.toFixed(2), landingBelow: +(tone - land).toFixed(1) };
    }

    // ------------------------------- the kill has the sound to itself
    {
        const r = await render(0, 9, (t, m) => { m.ride.on = true; m.ride.intensity = 0.6; m.mix.under = t > 3 && t < 6; }, { extras: false });
        const all = [[25, 18000]];
        out.under = { before: bands(r.L, 1, 3, all)[0], during: bands(r.L, 3.6, 5.9, all)[0], after: bands(r.L, 7, 9, all)[0] };
    }

    // ------------------------------- 5. the loudest it gets, music and sounds
    out.peaks = {};
    for (let i = 0; i < TRACKS.length; i++) {
        const loud = (t, m, ch) => {
            const r = m.ride;
            r.on = true; r.intensity = 1; r.boost = t > 5 ? 1 : 0; r.chase = t > 7 ? 0.9 : 0; r.aurora = 1;
            ch.speed = 34;
            const was = r.air, p = t % 4;
            r.air = p > 1.5 && p < 3.6 ? p - 1.4 : 0;
            ch.grounded = !r.air;
            if (was && !r.air) { m.land(1); ch.landImpact = 14; }
        };
        const full = await render(i, 12, loud, { sound: true });
        const alone = await render(i, 12, loud);
        const off = await render(i, 12, (t, m, ch) => { loud(t, m, ch); m.ride.on = false; }, { sound: true });
        out.peaks[TRACKS[i].file] = {
            withSounds: dB(truePeak(full.L, full.R)), musicOnly: dB(truePeak(alone.L, alone.R)), notReacting: dB(truePeak(off.L, off.R)),
            clipped: full.L.reduce((n, v) => n + (Math.abs(v) > 1), 0),
        };
        save("loud-" + TRACKS[i].file.replace(".ogg", ""), full);
    }
    return { out, wavs };
}

function check(o) {
    const bad = [];
    const need = (ok, what) => { if (!ok) bad.push(what); };
    for (const [f, a] of Object.entries(o.air)) {
        need(a.before[0] - a.up[0] > 15, `${f}: the low end drops only ${(a.before[0] - a.up[0]).toFixed(1)} dB in the air`);
        need(a.up[4] > a.before[4], `${f}: the highs do not open up in the air`);
        need(a.landed[0] >= a.before[0], `${f}: the landing does not bring the low end back`);
        need(a.lowBackMs <= 40, `${f}: the low end takes ${a.lowBackMs} ms to come back`);
    }
    for (const [f, b] of Object.entries(o.beat)) need(Math.abs(b.offMs - 8) < 1.5 && b.fit > 0.5, `${f}: the bar line lands ${b.offMs} ms after the board (fit ${b.fit})`);
    need(o.clicks.landingBelow > 25, `the join at a landing is only ${o.clicks.landingBelow} dB under the tone`);
    need(o.clicks.below > 40, `a click only ${o.clicks.below} dB under the tone at ${o.clicks.at} s`);
    need(o.under.before - o.under.during > 10 && Math.abs(o.under.after - o.under.before) < 4, `the kill: ${JSON.stringify(o.under)}`);
    for (const [f, p] of Object.entries(o.peaks)) need(p.withSounds <= 0 && !p.clipped, `${f}: peaks at ${p.withSounds} dB`);
    need(o.colors.avalanche.bands[4] - o.colors.dusting.bands[4] > 10, "Dusting and Avalanche sound alike");
    return bad;
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const base = join(process.env.LOCALAPPDATA || "", "ms-playwright");
const exe = process.env.CHROMIUM || readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
    .map((d) => join(base, d, "chrome-win64/chrome.exe")).find(existsSync);
const at = process.argv.indexOf("--wav");
const wav = at > 0 ? resolve(process.argv[at + 1]) : "";
const server = await createServer({
    root, configFile: join(root, "vite.config.js"), logLevel: "error",
    cacheDir: join(root, "node_modules/.vite-music-" + process.pid),
    server: { port: 6100 + (process.pid % 300), host: "127.0.0.1", hmr: false, watch: null },
    plugins: [{
        name: "blank", configureServer: (s) => void s.middlewares.use("/blank", (_, res) => {
            res.setHeader("content-type", "text/html");
            res.end("<!doctype html><title>blank</title>");
        }),
    }],
});
await server.listen();
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--disable-gpu", "--mute-audio"] });
try {
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.error("page:", e.message));
    page.on("console", (m) => m.type() === "error" && !/favicon/.test(m.location().url) && console.error("page:", m.text()));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/blank`);
    const { out, wavs } = await page.evaluate(inPage, { wav: !!wav });
    console.log(JSON.stringify(out).replace(/("(?:air|beat|colors|clicks|peaks)":\{)/g, "\n$1").replace(/(\},)/g, "$1\n  "));
    for (const [name, b64] of Object.entries(wavs)) {
        mkdirSync(wav, { recursive: true });
        const pcm = Buffer.from(b64, "base64"), h = Buffer.alloc(44);
        h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16);
        h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28);
        h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
        writeFileSync(join(wav, name + ".wav"), Buffer.concat([h, pcm]));
    }
    const bad = check(out);
    if (bad.length) throw new Error("music check failed:\n  " + bad.join("\n  "));
    console.log("music check passed");
} catch (e) {
    console.error(e.message);
    process.exitCode = 1;
} finally {
    await browser.close();
    await server.close();
    const { rmSync } = await import("node:fs");
    rmSync(join(root, "node_modules/.vite-music-" + process.pid), { recursive: true, force: true });
}
