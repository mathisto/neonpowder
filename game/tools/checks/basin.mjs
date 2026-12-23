// node tools/probe.mjs tools/checks/basin.mjs --url '?track=basin' --timeout 600
export default async ({ run, log, shot }) => {
    // The shared all.sh runner defaults to infinite. Use a separate navigation.
    const test = await run(() => !!SNOWFLOW.course);
    if (!test) throw new Error("Use --url ?track=basin");
    for (const alt of [false,true]) {
        const result = await run(async ({ alt, fps }) => {
            const g = SNOWFLOW, c = g.character;
            const { branch, FORKS } = await import("/src/core/course.js");
            const path = z => alt ? branch(FORKS[0],z) + branch(FORKS[1],z) : 0;
            const flights = [], splits = [];
            let ground = true;
            if (alt) g.results.againBtn.click();
            await g.ride(155,{fps, drive:i=>{
                const z = c.position.z, x = c.position.x;
                const lead = Math.max(8,c.speed*0.55);
                const yaw = Math.atan2(path(z+lead)-x,lead);
                i.moveX = c.grounded ? Math.min(1,Math.max(-1,(yaw-c.facing)*3)) : 0;
                i.tuck = 0;
            }, each:()=>{
                if (ground && !c.grounded) flights.push([c.launch,Math.round(c.position.z)]);
                ground = c.grounded;
                if ((splits.length===0 && c.position.z>1080) || (splits.length===1 && c.position.z>1700)) splits.push(c.position.x);
                return g.results.isOpen;
            }});
            return { alt, flights, splits, time:g.runs.elapsed, bails:g.runs.stats.bails,
                result:g.results.statsEl.innerText.slice(0,110), done:g.results.isOpen, errors:g.features.list.map(e=>e.errors) };
        }, { alt, fps: Number(process.env.BASIN_HZ || 30) });
        log(result);
        if (process.env.SHOTS) await shot(process.env.SHOTS+"/base-"+alt+".png");
        const expected = alt ? [420, 1090] : [420, 1870];
        if (result.flights.length !== 2 || expected.some((z, i) => Math.abs(result.flights[i][1] - z) > 2)) {
            throw new Error("Unexpected takeoff or missed crest");
        }
        if (!result.done || result.errors.some(Boolean) || result.bails || result.splits.length !== 2 ||
            (alt && !(result.splits[0]<-36 && result.splits[1]>48))) throw new Error("Incomplete descent");
    }
    const free = await run(async () => {
        const g = SNOWFLOW;
        g.results.freeBtn.click();
        await g.ride(1);
        return g.runs.state === "free" && Math.abs(g.character.position.z) < 20;
    });
    if (!free) throw new Error("Free riding did not return to the summit");
};
