// Real CPU work and rolling GPU timestamps, never scripted ride() FPS.
// Run ONE probe at a time, alternating baseline/candidate in A-B-B-A order:
//   node tools/probe.mjs tools/benchmark.mjs --full --size 1920x1080 --url "?seed=7" --timeout 600
// OUT=/absolute/file.json optionally saves the report. SECONDS defaults to 8.
// Teleport and pipeline warmup are excluded. This is an uncapped hidden-browser
// workload, not presentation latency or a measurement of weaker hardware.
import { writeFileSync } from "node:fs";

export default async ({ run, log, shot }) => {
    const report = await run(async ({ seconds, night, x, z }) => {
        const g = SNOWFLOW;
        const perf = await import("/src/core/perf.js");
        const { systemMs } = perf;
        if (perf.events) perf.events.enabled = true;
        const engine = g.scene.getEngine();
        const phases = ["_place", "_light", "_raise", "_rebuild"];
        const totals = Object.create(null), calls = Object.create(null);
        let uploadBytes = 0, uploadCalls = 0, pipelines = 0;
        const pipelineEvents = [];
        const restore = [];
        const wrap = (owner, key, fn) => {
            const original = owner[key];
            if (typeof original !== "function") return;
            owner[key] = function (...args) { return fn.call(this, original, args); };
            restore.push(() => { owner[key] = original; });
        };
        for (const name of phases) wrap(g.night, name, function (original, args) {
            const start = performance.now();
            try { return original.apply(this, args); }
            finally { totals[name] = (totals[name] || 0) + performance.now() - start; calls[name] = (calls[name] || 0) + 1; }
        });
        // Counts the dynamic vertex upload API's requested data bytes, including
        // backing capacity when Babylon uploads it. Excludes textures, indices,
        // uniforms, initial buffers and driver padding; not total GPU traffic.
        wrap(engine, "updateDynamicVertexBuffer", function (original, args) {
            const data = args[1];
            uploadCalls++;
            uploadBytes += args[3] ?? data?.byteLength ?? (data?.length || 0) * 4;
            return original.apply(this, args);
        });
        if (engine._device) for (const key of ["createRenderPipeline", "createRenderPipelineAsync", "createComputePipeline", "createComputePipelineAsync"]) {
            wrap(engine._device, key, function (original, args) {
                pipelines++;
                const d = args[0];
                pipelineEvents.push({ kind: key, label: d?.label || "", vertex: d?.vertex?.module?.label || "", fragment: d?.fragment?.module?.label || "" });
                return original.apply(this, args);
            });
        }
        let state = 713;
        const random = Math.random;
        Math.random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
        try {
            g.runs.quit();
            g.results.close?.();
            g.menu.close();
            g.hound.setMode("off");
            g.npcs.setCount(8);
            g.night.setEnabled(night, true);
            let placed = false;
            const placing = g.placeRider(x, z, { facing: 0, speed: 24 }).then(() => { placed = true; });
            await g.ride(12, { render: true, each: () => placed });
            await placing;
            const drive = (i, t) => { i.tuck = 1; i.moveX = Math.sin(t * 0.7) * 0.06; };
            // Timestamp reporting is wall-time throttled. Warm for at least a
            // second of wall time, rather than six seconds of synthetic time.
            const warm = performance.now();
            const frozen = g.S.freezeTime;
            try {
                g.S.freezeTime = true;
                while (performance.now() - warm < 1200) await g.ride(0.25, { render: true });
            } finally { g.S.freezeTime = frozen; }
            // Warm on a fixed route after the variable wall-time GPU warmup;
            // no moving simulation steps depend on machine performance.
            await g.ride(6, { render: true, drive });
            for (const name of phases) { totals[name] = 0; calls[name] = 0; }
            uploadBytes = uploadCalls = pipelines = 0;
            pipelineEvents.length = 0;
            perf.resetEvents?.();
            const samples = [], start = performance.now();
            const at = { x: g.character.position.x, z: g.character.position.z };
            await g.ride(seconds, { render: true, drive, each: () => {
                samples.push({ cpu: systemMs["cpu total"], submit: systemMs["cpu submit"],
                    character: systemMs["cpu character"], board: systemMs["cpu board"],
                    gpu: g.perfStats.gpuMs, draws: g.perfStats.drawCalls,
                    uploadBytes, uploadCalls, place: totals._place, pipelines,
                    recenter: g.terrain.heightfield.recenters, events: perf.events ? { ...perf.events.counts } : undefined });
            } });
            const wallMs = performance.now() - start;
            const summary = (values) => {
                const a = values.filter(Number.isFinite).sort((a, b) => a - b);
                const p = (q) => a[Math.min(a.length - 1, Math.floor(a.length * q))] ?? null;
                return { median: p(0.5), p95: p(0.95), p99: p(0.99), max: p(1) };
            };
            return {
                format: 1, conditions: { night, seconds, seed: location.search, width: engine.getRenderWidth(), height: engine.getRenderHeight(),
                    quality: g.menu.opts.quality, start: at, end: { x: g.character.position.x, z: g.character.position.z } },
                limitations: ["CPU total is measured work, not sum of overlapping markers or synthetic ride timestep.",
                    "This is a real riding workload with NPC interactions. Reject baseline/candidate timing comparisons if route endpoints differ.",
                    "Night phase timers are nested: _place includes _raise/_rebuild; do not add these phase totals.",
                    "GPU values are rolling asynchronous timestamp averages, not per-frame percentiles; zero means unavailable.",
                    "Dynamic vertex upload API bytes exclude textures, indices, uniforms and initial allocations.",
                    "Hidden uncapped browser includes host interference; run solo and alternate A-B-B-A. Wall time includes scheduling/readback waits."],
                frames: samples.length, wallMs, cpuMs: summary(samples.map((s) => s.cpu)), submitMs: summary(samples.map((s) => s.submit)),
                characterMs: summary(samples.map((s) => s.character)), boardMs: summary(samples.map((s) => s.board)),
                gpuRollingMs: summary(samples.map((s) => s.gpu).filter((v) => v > 0)), draws: summary(samples.map((s) => s.draws)),
                phaseTotalMs: totals, phaseCalls: calls, dynamicVertexUploadBytes: uploadBytes, dynamicVertexUploadCalls: uploadCalls,
                pipelineCreations: pipelines, pipelineEvents, events: perf.events ? { ...perf.events.counts } : undefined, samples,
            };
        } finally { if (perf.events) perf.events.enabled = false; Math.random = random; for (const undo of restore.reverse()) undo(); }
    }, { seconds: Number(process.env.SECONDS || 8), night: process.env.NIGHT !== "0", x: Number(process.env.X || 38), z: Number(process.env.Z || 160) });
    if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(report, null, 2) + "\n");
    if (process.env.SHOT) await shot(process.env.SHOT);
    const { samples, ...summary } = report;
    log(JSON.stringify(summary, null, 2));
    return { benchmark: "complete", samples: samples.length };
};
