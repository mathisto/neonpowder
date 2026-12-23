// Real CPU work and rolling GPU timestamps, never scripted ride() FPS.
// Set EFFECTS=1 to start Web Audio with the score off and await effect decode.
// Run ONE probe at a time, alternating baseline/candidate in A-B-B-A order:
//   node tools/probe.mjs tools/benchmark.mjs --full --size 1920x1080 --url "?seed=7" --timeout 600
// BUSY=1 caps reported idle time at 0.5 ms to stress deferred searches.
// Diagnostic only. Use with DETAIL=1 for individual lodge draw times.
// OUT=/absolute/file.json optionally saves the report. SECONDS defaults to 8.
// Default forced trajectory isolates rendering/streaming; MODE=ride measures
// ordinary riding separately. MODE=carve steers along piste zero on the
// actual engine loop with collisions. Try X=0 Z=0 and an eight-rider field.
// NPCS=8 adds a non-deterministic crowd workload.
// Teleport and pipeline warmup are excluded. This is an uncapped hidden-browser
// workload, not presentation latency or a measurement of weaker hardware.
import { writeFileSync } from "node:fs";

export default async ({ run, log, shot }) => {
    const report = await run(async ({ seconds, night, x, z, mode, npcs, effects, detail, busy }) => {
        const g = SNOWFLOW;
        if (effects) {
            g.music.update = () => {};
            g.sfx._start();
            const ready = await g.sfx.field?.ready;
            if (ready?.some(r => r.status !== "fulfilled") || g.sfx.ctx.state !== "running") throw Error("audio not ready");
        }
        const perf = await import("/src/core/perf.js");
        const { systemMs } = perf;
        if (perf.events) perf.events.enabled = true;
        const engine = g.scene.getEngine();
        const phases = ["_place", "_light", "_raise", "_rebuild"];
        const totals = Object.create(null), calls = Object.create(null);
        let uploadBytes = 0, uploadCalls = 0, pipelines = 0;
        const pipelineEvents = [];
        const effectName = (n) => typeof n === "string" ? n.slice(0, 160) : { vertex: n?.vertex, fragment: n?.fragment };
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
        const hf = g.terrain.heightfield;
        let timings = {};
        if (busy) {
            const request = window.requestIdleCallback;
            if (!request || !g.features.by.lodges) throw Error("BUSY needs Infinite and idle callbacks");
            window.requestIdleCallback = (cb,options)=>request.call(window,dl=>cb({
                didTimeout:dl.didTimeout,timeRemaining:()=>Math.min(.5,dl.timeRemaining()),
            }),options);
            restore.push(()=>{window.requestIdleCallback=request;});
            wrap(g.features.by.lodges,"draw",function(original,args){
                const start=performance.now();
                try{return original.apply(this,args);}
                finally{timings.lodgeDraw=performance.now()-start;}
            });
        }
        if (detail) {
            for (const name of ["lifts","night","guns","slalom","rails","park","trees","npcs","terrain","figure","features"]) {
                const key = name === "features" ? "run" : "update";
                wrap(g[name], key, function(original, args) {
                    const label = name === "features" ? "features." + args[0] : name;
                    const t = performance.now();
                    try { return original.apply(this, args); }
                    finally { timings[label] = (timings[label] || 0) + performance.now() - t; }
                });
            }
        }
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
                const effects = Object.values(engine._compiledEffects || {}).filter((e) => e.getPipelineContext?.()?.stages?.vertexStage?.module === d?.vertex?.module);
                pipelineEvents.push({ kind: key, label: d?.label || "", vertex: d?.vertex?.module?.label || "", fragment: d?.fragment?.module?.label || "",
                    primitive: d?.primitive, depthStencil: d?.depthStencil, multisample: d?.multisample,
                    targets: d?.fragment?.targets, vertexBuffers: d?.vertex?.buffers,
                    effects: effects.map((e) => effectName(e.name)),
                    currentEffect: effectName(engine._currentEffect?.name), stack: new Error().stack?.split("\n").slice(1, 7) });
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
            g.npcs.setCount(0);
            g.npcs.setCount(npcs);
            g.night.setEnabled(night, true);
            let placed = false;
            const placing = g.placeRider(x, z, { facing: 0, speed: 24 }).then(() => { placed = true; });
            await g.ride(12, { render: true, each: () => placed });
            await placing;
            const live = mode === "loop" || mode === "carve";
            let pilot = null;
            if (mode === "carve") {
                const {pisteCenter}=await import("/src/world/trees.js");
                const c=g.character;
                let wasUp=false, wasDown=false;
                pilot={name:"line pilot",errors:0,bails:0,launches:0,f:{idle(){
                    const lead=Math.max(9,c.speed*.62);
                    const at=c.position.z+lead;
                    const target=pisteCenter(0,at)+6*Math.sin(at*.049);
                    const yaw=Math.atan2(target-c.position.x,lead);
                    const angle=yaw-c.facing;
                    g.input.moveX=c.grounded ? Math.max(-1,Math.min(1,3*Math.atan2(Math.sin(angle),Math.cos(angle)))) : 0;
                    g.input.tuck=0;
                    if(c.bail>0 && !wasDown) pilot.bails++;
                    if(!c.grounded && !wasUp) pilot.launches++;
                    wasDown=c.bail>0;
                    wasUp=!c.grounded;
                }}};
                g.features.list.push(pilot);
                restore.push(()=>g.features.list.splice(g.features.list.indexOf(pilot),1));
            }
            let pathTime = 0;
            const captor = { step(dt, ch) {
                pathTime += dt;
                ch.position.x = x + 12 * Math.sin(pathTime * 0.25);
                ch.position.z = z + pathTime * 30;
                ch.position.y = ch.groundY = g.terrain.heightAt(ch.position.x, ch.position.z);
                ch.velocity.set(3 * Math.cos(pathTime * 0.25), -8.1, 30);
                ch.grounded = true; ch.facing = Math.atan2(ch.velocity.x, 30); ch.vy = -8.1;
                g.terrain.normalAt(ch.position.x, ch.position.z, ch.boardNormal);
            } };
            if (mode === "forced" || mode === "loop") g.character.captor = captor;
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
            let end = performance.now();
            timings = {};
            const record = () => {
                const now = performance.now();
                samples.push({ stepMs: now - end, version: hf.cpuVersion, timings: detail ? timings : undefined,
                    cpu: systemMs["cpu total"], submit: systemMs["cpu submit"],
                    character: systemMs["cpu character"], board: systemMs["cpu board"],
                    gpu: g.perfStats.gpuMs, draws: g.perfStats.drawCalls,
                    uploadBytes, uploadCalls, place: totals._place, pipelines,
                    x: g.character.position.x, z: g.character.position.z,
                    cameraX: g.rig.camera.position.x, cameraY: g.rig.camera.position.y, cameraZ: g.rig.camera.position.z,
                    recenter: g.terrain.heightfield.recenters, events: perf.events ? { ...perf.events.counts } : undefined });
                end = now;
                if (detail) timings = {};
            };
            if (live) {
                // Use the normal browser-driven engine. Count actual render
                // callbacks, including any gaps between simulation steps.
                await new Promise(resolve => {
                    const observer = engine.onEndFrameObservable.add(() => {
                        record();
                        if (performance.now() - start >= seconds * 1000) {
                            engine.onEndFrameObservable.remove(observer);
                            g.stop();
                            resolve();
                        }
                    });
                    g.resume();
                });
            } else await g.ride(seconds, { render: true, drive, each: record });
            const wallMs = performance.now() - start;
            if (pilot?.errors) throw Error("Steering pilot failed");
            const summary = (values) => {
                const a = values.filter(Number.isFinite).sort((a, b) => a - b);
                const p = (q) => a[Math.min(a.length - 1, Math.floor(a.length * q))] ?? null;
                return { median: p(0.5), p95: p(0.95), p99: p(0.99), max: p(1) };
            };
            return {
                ...(pilot ? {steering:{bails:pilot.bails,launches:pilot.launches,includesWarmup:true}} : {}),
                format: 2, conditions: { mode, npcs, effects, busy, night, seconds, seed: location.search, width: engine.getRenderWidth(), height: engine.getRenderHeight(),
                    quality: g.menu.opts.quality, start: at, end: { x: g.character.position.x, z: g.character.position.z } },
                limitations: ["CPU total is measured work, not sum of overlapping markers or synthetic ride timestep.",
                    mode !== "ride" && !pilot ? "Forced trajectory exercises renderer/streaming, not ordinary controller/collision throughput." : "Real riding includes controller/collision throughput and may diverge.",
                    "Reject baseline/candidate timing comparisons if route endpoints differ. Crowds and asynchronous terrain readbacks can affect workload.",
                    "Night phase timers are nested: _place includes _raise/_rebuild; do not add these phase totals.",
                    "GPU values are rolling asynchronous timestamp averages, not per-frame percentiles; zero means unavailable.",
                    "Dynamic vertex upload API bytes exclude textures, indices, uniforms and initial allocations.",
                    "Hidden browser includes host interference. Run solo and alternate A-B-B-A. Wall time includes scheduling/readback waits.",
                    live ? "End-of-frame callback intervals, not physical display presentation." : "Scripted steps include a timer yield and do not measure FPS."],
                ...(live ? {
                    callbackHz: samples.length * 1000 / wallMs,
                    gapsOver25ms: samples.filter(s => s.stepMs > 25).length,
                } : {}),
                overBudget: samples.filter(s => s.cpu > 1000 / 60).length,
                // Includes the harness timer yield, queueing and async work. Not display FPS.
                stepMs: summary(samples.map(s => s.stepMs)),
                frames: samples.length, wallMs, cpuMs: summary(samples.map((s) => s.cpu)), submitMs: summary(samples.map((s) => s.submit)),
                characterMs: summary(samples.map((s) => s.character)), boardMs: summary(samples.map((s) => s.board)),
                gpuRollingMs: summary(samples.map((s) => s.gpu).filter((v) => v > 0)), draws: summary(samples.map((s) => s.draws)),
                phaseTotalMs: totals, phaseCalls: calls, dynamicVertexUploadBytes: uploadBytes, dynamicVertexUploadCalls: uploadCalls,
                pipelineCreations: pipelines, pipelineEvents, events: perf.events ? { ...perf.events.counts } : undefined, samples,
            };
        } finally { if (perf.events) perf.events.enabled = false; Math.random = random; for (const undo of restore.reverse()) undo(); }
    }, { seconds: Number(process.env.SECONDS || 8), night: process.env.NIGHT !== "0", x: Number(process.env.X || 38), z: Number(process.env.Z || 160),
        busy:process.env.BUSY === "1", detail: process.env.DETAIL === "1", effects: process.env.EFFECTS === "1", mode: process.env.MODE || "forced", npcs: Number(process.env.NPCS || 0) });
    if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(report, null, 2) + "\n");
    if (process.env.SHOT) await shot(process.env.SHOT);
    const { samples, ...summary } = report;
    log(JSON.stringify(summary, null, 2));
    return { benchmark: "complete", samples: samples.length };
};
