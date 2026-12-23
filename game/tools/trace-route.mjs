// Chromium diagnostics. Same environment and route as benchmark.mjs or
// descent.mjs. OUT is the ride JSON, OUT.trace.json is a companion report.
// Run separately from benchmarks. Tracing and DOM event hooks add overhead.
import {writeFileSync} from "node:fs";
import benchmark from "./benchmark.mjs";
import descent from "./descent.mjs";

export default async api=>{
    const {page,run,log}=api;
    const {OUT}=process.env;
    if(!OUT) throw Error("Set OUT");
    const session=await page.context().newCDPSession(page);
    const tasks=[];
    session.on("Tracing.dataCollected",({value})=>{
        for (const e of value) {
            if(e.name==="routeTrace" || (e.dur>=4000 && e.ph==="X")) {
                tasks.push([e.name,e.ts,e.dur,e.pid,e.tid]);
            }
        }
    });
    const done=new Promise(resolve=>session.once("Tracing.tracingComplete",resolve));
    await session.send("Tracing.start",{categories:"-*,blink.user_timing,devtools.timeline,toplevel,v8,cc,gpu,blink",transferMode:"ReportEvents"});
    const mill=await run(()=>{
        const g=SNOWFLOW, samples=[],css=[];
        const t0=performance.mark("routeTrace").startTime;
        const watch=e=>{
            const target=e.target;
            css.push([performance.now()-t0,target.getAttribute("class"),e.animationName||e.propertyName]);
        };
        for(const type of ["animationstart","transitionstart"]) document.addEventListener(type,watch);
        let then=t0;
        const observer=g.engine.onEndFrameObservable.add(()=>{
            const now=performance.now();
            if(now-then>1000/60) samples.push([now-t0,now-then,g.character.position.z]);
            then=now;
        });
        globalThis.finishTrace=()=>{
            g.engine.onEndFrameObservable.remove(observer);
            for(const type of ["animationstart","transitionstart"]) document.removeEventListener(type,watch);
            return {samples,css};
        };
        return !!g.course;
    });
    try {
        await (mill?descent:benchmark)(api);
    } finally {
        await session.send("Tracing.end");
        await done;
        const {samples,css}=await run(()=>globalThis.finishTrace());
        const mark=tasks.find(e=>e[0]==="routeTrace");
        if(!mark) throw Error("Missing trace origin");
        const events=tasks.map(([name,at,dur,pid,tid])=>[(at-mark[1])/1000,dur/1000,name,pid,tid]);
        const spikes=samples.map(([at,gap,z])=>({
            at,gap,z,css:css.filter(e=>e[0]>=at-gap-75 && e[0]<=at+15),
            long:events.filter(e=>e[0]<=at && e[0]+e[1]>=at-gap).sort((a,b)=>b[1]-a[1]).slice(0,8),
        }));
        const workers=events.filter(e=>e[2].startsWith("Dawn") && e[1]>7);
        log({workers:workers.length,gaps:spikes.length});
        writeFileSync(OUT+".trace.json",JSON.stringify({spikes,workers,css,mark,events}));
        await session.detach();
    }
};
