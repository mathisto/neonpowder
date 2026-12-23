// Aggregate separate solo captures. Run node tools/ride-report.mjs <capture folders...>.
// Keep failures visible. Each folder holds inf0, inf1, mill0, mill1 JSON and a
// status file of "name exitcode" lines, or contains a subset for repeat runs.
import { readFileSync,existsSync } from "node:fs";
import { basename,join } from "node:path";
const ms = v=>Number(v.toFixed(2));
const limit=1000/60;
const results=[];
const q = data => {
    const sorted=data.slice().sort((a,b)=>a-b);
    return [.5,.95,.99,1].map(f=>ms(sorted[Math.min(sorted.length-1, Math.floor(f*sorted.length))]));
};
for (const dir of process.argv.slice(2)) {
    const exits=new Map(readFileSync(join(dir,"status"),"utf8").trim().split(/\r?\n/).map(row=>row.split(" ")));
    for(const name of ["inf0","inf1","mill0","mill1"]) {
        const file=join(dir,name+".json");
        if (!existsSync(file)) continue;
        const data=JSON.parse(readFileSync(file,"utf8")), mill=name.startsWith("mill");
        const {samples}=data;
        const c=data.conditions;
        if (!mill && !["loop","carve"].includes(c.mode)) throw new Error("Use MODE=loop or MODE=carve");
        if (data.frames!==samples.length || !data.frames) throw new Error("Bad capture "+file);
        const rows=samples.map(s=>mill ? s : [s.stepMs,s.cpu,s.submit,s.board,s.character,s.gpu,s.x,s.z,s.version,s.recenter,s.draws]);
        const at=i=>rows.map(r=>r[i]);
        const times=at(0);
        const changes=rows.filter((r,i)=>i>0 && r[8]!==rows[i-1][8]);
        const summary={
            revision:basename(dir),name,status:exits.get(name)??"unknown",
            quality:mill?data.quality:c.quality,dims:mill?data.dims:[c.width,c.height],
            night:mill?data.night:c.night,frames:rows.length,
            start:ms(rows[0][7]),end:ms(rows.at(-1)[7]),seconds:ms(times.reduce((a,b)=>a+b,0)/1000),
            interval:q(times),cpu:q(at(1)),gpuRolling:q(at(5)),draws:q(at(10)),
            over:times.filter(v=>v>limit).length,over25:times.filter(v=>v>25).length,
            cpuOver:at(1).filter(v=>v>limit).length,swaps:changes.length,
            swapMax:ms(Math.max(0,...changes.map(r=>r[0]))),
            swapOver:changes.filter(r=>r[0]>limit).length,
            pipelines:data.pipelines??data.pipelineCreations,
            ...(mill ? {bails:data.bails,done:data.done,errors:data.errors,alt:data.alt} : {npcs:c.npcs,effects:c.effects,mode:c.mode,steering:data.steering}),
            worst:rows.filter(r=>r[0]>limit).sort((a,b)=>b[0]-a[0]).slice(0,5)
                .map(r=>({z:ms(r[7]),interval:ms(r[0]),cpu:ms(r[1]),submit:ms(r[2])})),
        };
        if (summary.quality!=="ultra" || summary.dims.join("x")!=="1920x1080" ||
            summary.status!=="0" || (mill && (!data.done||data.bails||data.errors))) process.exitCode=1;
        results.push(summary);
    }
}
console.log(JSON.stringify({units:"ms, ordered p50/p95/p99/max. GPU values are rolling averages. Callbacks are not display presentation.",results},null,2));
