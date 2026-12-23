// Run solo via probe.mjs --size 1920x1080 --full --url "?track=mill".
// OUT is required. NIGHT=0 or 1. ALT=1 rides the four alternate lanes.
import { writeFileSync } from "node:fs";

export default async ({run,log}) => {
    if (!process.env.OUT) throw Error("Provide an OUT path for the capture");
    const report = await run(async ({ night,alt })=>{
        const g=SNOWFLOW, c=g.character, engine=g.engine;
        if (!g.course) throw Error("Select ?track=mill");
        g.music.enabled=false;
        g.music.update=()=>{};
        g.sfx._start();
        const ready=await g.sfx.field.ready;
        if (ready.some(r=>r.status!=="fulfilled") || g.sfx.ctx.state!=="running") throw Error("Field audio unavailable");
        const {line,separation,FINISH}=await import("/src/core/course.js");
        const perf=await import("/src/core/perf.js");
        const path=z=>line(z)+(alt ? separation(z) : 0);
        g.menu.close();
        g.npcs.setCount(0);
        g.hound.setMode("off");
        g.night.setEnabled(night,true);
        g.runs.quit();
        g.results.close?.();
        const frozen=g.S.freezeTime;
        g.S.freezeTime=true;
        await g.ride(2,{render:true});
        g.S.freezeTime=frozen;
        g.runs.start("mill");
        const input=g.input;
        const pilot={name:"bench",errors:0,f:{idle(){
            const lead=Math.max(8,c.speed*.55);
            const yaw=Math.atan2(path(c.position.z+lead)-c.position.x,lead);
            input.moveX=c.grounded ? Math.min(1,Math.max(-1,(yaw-c.facing)*3)) : 0;
            input.tuck=0;
        }}};
        g.features.list.push(pilot);
        const samples=[], events=[], counts=perf.events;
        counts.enabled=true; perf.resetEvents();
        const hf=g.terrain.heightfield;
        let pipelines=0;
        const restore=[];
        for (const key of ["createRenderPipeline","createRenderPipelineAsync","createComputePipeline","createComputePipelineAsync"]) {
            const dev=engine._device, fn=dev[key];
            if (!fn) continue;
            dev[key]=function(...args){ pipelines++; return fn.apply(this,args); };
            restore.push(()=>{dev[key]=fn;});
        }
        const dims=[engine.getRenderWidth(),engine.getRenderHeight()];
        const ms=perf.systemMs, start=performance.now();
        let prev=start, ground=true, strikes=0;
        try {
            await new Promise(resolve=>{
                const observer=engine.onEndFrameObservable.add(()=>{
                    const now=performance.now(), gap=now-prev;
                    const {x,z}=c.position;
                    samples.push([gap,ms["cpu total"],ms["cpu submit"],ms["cpu board"],ms["cpu character"],
                        g.perfStats.gpuMs,x,z,hf.cpuVersion,hf.recenters,g.perfStats.drawCalls,c.speed]);
                    if (ground && !c.grounded) events.push({launch:c.launch,z,x});
                    ground=c.grounded;
                    if (gap>1000/60) strikes++;
                    prev=now;
                    if (g.results.isOpen || now-start>260000 || pilot.errors) {
                        engine.onEndFrameObservable.remove(observer);
                        g.stop(); resolve();
                    }
                });
                g.resume();
            });
        } finally {
            counts.enabled=false;
            g.features.list.splice(g.features.list.indexOf(pilot),1);
            for (const f of restore) f();
        }
        const summary=i=>{
            const a=samples.map(s=>s[i]).sort((a,b)=>a-b);
            return [0.5,.95,.99,1].map(f=>a[Math.min(a.length-1,Math.floor(f*a.length))]);
        };
        return {night,alt,dims,quality:g.menu.opts.quality,done:g.results.isOpen && c.position.z>=FINISH-1,
            elapsed:g.runs.elapsed,z:c.position.z,bails:g.runs.stats.bails,frames:samples.length,
            strikes,over25:samples.filter(s=>s[0]>25).length,overCPU:samples.filter(s=>s[1]>1000/60).length,
            pipelines,interval:summary(0),cpu:summary(1),rollingGPU:summary(5),
            errors:pilot.errors+g.features.list.reduce((a,f)=>a+f.errors,0),
            counts:counts.counts,events,columns:"gap cpu submit board character rollingGPU x z version recenter draws speed",samples};
    },{night:process.env.NIGHT==="1",alt:process.env.ALT==="1"});
    writeFileSync(process.env.OUT,JSON.stringify(report));
    const {samples,events,counts,...summary}=report;
    log(summary);
    if (!report.done || report.errors || report.bails || report.quality!=="ultra" ||
        report.dims[0]!==1920 || report.dims[1]!==1080) throw Error("Descent failed");
};
