// Run a script against the real game in headless Chromium (WebGPU), with no
// window and no shared browser tab.
//
//   node tools/probe.mjs script.mjs [--size 960x540] [--url "?w=7"] [--timeout 240] [--full]
//
// The script is a module with a default async function. It gets:
//   run(fn, arg)   evaluate `fn` in the page, where SNOWFLOW is the game
//   shot(path)     draw one frame and save a PNG of the page
//   page           the Playwright page
//   log(...)       print
// What it returns is printed as JSON. Exit code 1 on a throw, a page error or
// a console error (pass --allow-errors to only print them).
//
// The render loop is stopped before the script runs, so time moves only through
// `await SNOWFLOW.ride(seconds, opts)` (see main.js) and tests repeat.
//
// The GPU here is shared with whatever the owner is playing, so at most
// SLOTS probes run at once, on every worktree together; the rest wait.

import { createServer } from "vite";
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeSync, closeSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { homedir, tmpdir } from "node:os";
import { installWebGpuErrorCapture, isWebGpuErrorMessage } from "./gpu-errors.mjs";

const SLOTS = 2;
const args = process.argv.slice(2);
const opt = (name, def) => {
    const i = args.indexOf("--" + name);
    if (i < 0) return def;
    return args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : true;
};
const script = args[0];
if (!script) throw new Error("usage: node tools/probe.mjs script.mjs [options]");
const [w, h] = String(opt("size", "960x540")).split("x").map(Number);
const limit = Number(opt("timeout", 240)) * 1000;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function chromiumPath() {
    if (process.env.CHROMIUM) return process.env.CHROMIUM;
    const base = join(process.env.LOCALAPPDATA || join(homedir(), ".cache"), "ms-playwright");
    const dirs = readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
    for (const d of dirs) {
        for (const p of ["chrome-win64/chrome.exe", "chrome-win/chrome.exe", "chrome-linux/chrome"]) {
            const f = join(base, d, p);
            if (existsSync(f)) return f;
        }
    }
    throw new Error("no Playwright Chromium found; set CHROMIUM to a browser");
}

// ------------------------------------------------------------------ the lease
const leaseDir = join(tmpdir(), "neonpowder-gpu");
mkdirSync(leaseDir, { recursive: true });
let lease = null;
const alive = (pid) => {
    try { process.kill(pid, 0); return true; } catch { return false; }
};
async function takeLease() {
    const t0 = Date.now();
    for (;;) {
        for (let i = 0; i < SLOTS; i++) {
            const f = join(leaseDir, `slot${i}`);
            try {
                const fd = openSync(f, "wx");
                writeSync(fd, String(process.pid));
                closeSync(fd);
                lease = f;
                if (Date.now() - t0 > 2000) console.log(`waited ${Math.round((Date.now() - t0) / 1000)} s for the GPU`);
                return;
            } catch {
                const pid = Number(readFileSyncSafe(f));
                if (pid && !alive(pid)) rmSync(f, { force: true });
            }
        }
        await new Promise((r) => setTimeout(r, 700));
    }
}
function readFileSyncSafe(f) {
    try { return readFileSync(f, "utf8"); } catch { return ""; }
}
const drop = () => { if (lease) { rmSync(lease, { force: true }); lease = null; } };
process.on("exit", drop);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(130));

// -------------------------------------------------------------------- the run
await takeLease();
const killer = setTimeout(() => {
    console.error(`probe: gave up after ${limit / 1000} s`);
    process.exit(2);
}, limit);

let server, browser, code = 0;
const errors = [];
try {
    server = await createServer({
        root, configFile: join(root, "vite.config.js"), logLevel: "error",
        cacheDir: join(root, "node_modules/.vite-probe-" + process.pid),
        server: { port: 5300 + (process.pid % 600), strictPort: false, host: "127.0.0.1", hmr: false, watch: null },
    });
    await server.listen();
    const port = server.httpServer.address().port;
    browser = await chromium.launch({
        executablePath: chromiumPath(), headless: true,
        args: ["--headless=new", "--enable-unsafe-webgpu", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--mute-audio",
            "--autoplay-policy=no-user-gesture-required"],
    });
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.addInitScript(installWebGpuErrorCapture);
    page.on("pageerror", (e) => errors.push("page error: " + e.message));
    page.on("console", (m) => {
        if ((m.type() === "error" && !/favicon/.test(m.location().url)) || isWebGpuErrorMessage(m.text())) errors.push(`console: ${m.text()} ${m.location().url}`);
        else if (opt("verbose", false)) console.log("[page]", m.text());
    });
    await page.goto(`http://127.0.0.1:${port}/${opt("url", "")}`);
    await page.waitForFunction(() => globalThis.SNOWFLOW || document.querySelector("#nogpu.show"), null, { timeout: 120000 });
    if (!(await page.evaluate(() => !!globalThis.SNOWFLOW))) throw new Error("the game reported no WebGPU");
    await page.evaluate(({full,noMusic}) => {
        SNOWFLOW.stop();
        if (noMusic) {
            SNOWFLOW.music.enabled = false;
            SNOWFLOW.music.next = () => {};
        }
        if (!full) SNOWFLOW.menu.setQuality("balanced");
    }, {full:!!opt("full", false), noMusic:!!opt("no-music", false)});
    const api = {
        page, log: console.log,
        run: (fn, arg) => page.evaluate(fn, arg),
        shot: async (path) => {
            await page.evaluate(() => SNOWFLOW.ride(0.05, { fps: 60, render: true }));
            mkdirSync(dirname(resolve(path)), { recursive: true });
            await page.screenshot({ path });
        },
    };
    const mod = await import(pathToFileURL(resolve(script)).href);
    const out = await mod.default(api);
    // Drain submitted work before deciding that a run passed. GPU validation is
    // asynchronous, and startup failures may precede SNOWFLOW's publication.
    const gpu = await page.evaluate(async () => {
        await globalThis.SNOWFLOW?.engine?._device?.queue?.onSubmittedWorkDone();
        await new Promise(resolve => setTimeout(resolve, 0));
        return globalThis.__probeGpuErrors;
    });
    if (gpu?.total) errors.push(`WebGPU reported ${gpu.total} uncaptured errors: ${gpu.messages.join(" | ")}`);
    if (out !== undefined) console.log(JSON.stringify(out, null, 1));
} catch (e) {
    console.error(e.stack || e);
    code = 1;
}
for (const e of errors.slice(0, 20)) console.error(e);
if (errors.length && !opt("allow-errors", false)) code = 1;
clearTimeout(killer);
await browser?.close().catch(() => {});
await server?.close().catch(() => {});
rmSync(join(root, "node_modules/.vite-probe-" + process.pid), { recursive: true, force: true });
drop();
process.exit(code);
