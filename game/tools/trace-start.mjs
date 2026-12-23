// Short Chromium-only diagnostic around a repeatable first jump.
// OUT is a private JSON path. Use tools/probe.mjs --url "?track=mill" --full --size 1920x1080.
// Timed baselines always run separately, without tracing or counter collection.
import { writeFileSync } from "node:fs";
export default async ({page,run,log})=>{
    const session=await page.context().newCDPSession(page);
    const events=[];
    session.on("Tracing.dataCollected",({value})=>{
        for(const e of value) {
            if (e.name==="rideStart" || (e.dur>=300 && e.ph==="X")) {
                events.push([e.name,e.ts,e.dur,e.pid,e.tid,e.args?.data?.functionName]);
            }
        }
    });
    const complete=new Promise(resolve=>session.once("Tracing.tracingComplete",resolve));
    await run(async night=>{
        const g=SNOWFLOW;
        g.music.enabled=false; g.music.update=()=>{};
        g.menu.close(); g.npcs.setCount(0); g.hound.setMode("off");
        g.night.setEnabled(night,true);
        g.sfx._start(); await g.sfx.field.ready;
        g.runs.quit(); g.results.close?.();
        g.S.freezeTime=true; await g.ride(2,{render:true}); g.S.freezeTime=false;
    },process.env.NIGHT==="1");
    await session.send("Tracing.start",{categories:"-*,blink.user_timing,devtools.timeline,toplevel,v8,disabled-by-default-v8.gc,cc,gpu,blink",transferMode:"ReportEvents"});
    const samples=await run(async()=>{
        const g=SNOWFLOW, ch=g.character, out=[];
        const {line}=await import("/src/core/course.js");
        const {systemMs}=await import("/src/core/perf.js");
        g.runs.start("mill");
        g.features.list.push({name:"approach",errors:0,f:{idle(){
            const lead=Math.max(8,ch.speed*.55);
            const yaw=Math.atan2(line(ch.position.z+lead)-ch.position.x,lead);
            g.input.moveX=ch.grounded ? Math.min(1,Math.max(-1,(yaw-ch.facing)*3)):0;
            g.input.tuck=0;
        }}});
        let then=performance.mark("rideStart").startTime;
        const start=then;
        await new Promise(resolve=>{
            const obs=g.engine.onEndFrameObservable.add(()=>{
                const now=performance.now();
                out.push([now-start,now-then,systemMs["cpu total"],ch.position.z,ch.airTime,g.terrain.heightfield.cpuVersion]);
                then=now;
                if (now-start>30000 || ch.position.z>410) {
                    g.engine.onEndFrameObservable.remove(obs);
                    g.stop();resolve();
                }
            });
            g.resume();
        });
        return out;
    });
    await session.send("Tracing.end");await complete;
    const mark=events.find(e=>e[0]==="rideStart");
    if (!mark) throw Error("Missing trace clock");
    const local=events.filter(e=>e[3]===mark[3] && e[4]===mark[4] && e[2]>0)
        .map(e=>[(e[1]-mark[1])/1000,e[2]/1000,e[0],e[5]]);
    const spikes=samples.filter(s=>s[1]>1000/60).map(s=>({
        sample:s, main:local.filter(e=>e[0]<s[0]&& e[0]+e[1]>s[0]-s[1]).sort((a,b)=>b[1]-a[1]).slice(0,16),
    }));
    writeFileSync(process.env.OUT,JSON.stringify({mark,samples,events,spikes}));
    log(spikes.slice(0,6).map(s=>s.sample));
};
