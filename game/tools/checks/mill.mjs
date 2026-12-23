// node tools/probe.mjs tools/checks/mill.mjs --url '?track=mill' --timeout 600
export default async ({ run, log, shot }) => {
    // The shared all.sh runner defaults to infinite. Use a separate navigation.
    const test = await run(() => !!SNOWFLOW.course);
    if (!test) throw new Error("Use --url ?track=mill");
    if (process.env.SHOTS) {
        await run(() => document.querySelector("#boot")?.remove());
        await shot(process.env.SHOTS+"/mill-start.png");
    }
    for (const alt of [false,true]) {
        const result = await run(async ({ alt, fps }) => {
            const g = SNOWFLOW, c = g.character;
            const { line, separation } = await import("/src/core/course.js");
            const path = z => line(z) + (alt ? separation(z) : 0);
            const flights = [], splits = [];
            let ground = true;
            if (alt) g.results.againBtn.click();
            else {
                const board = g.features.by.goals.board;
                if (!board.choose("mill-banks")) throw Error("Missing creek objective");
                g.runs.start("mill");
            }
            // The same course at night must keep the daytime trajectory.
            g.night.setEnabled(alt,true);
            const event = g.features.by.soundtrack.aurora;
            // Ride again queues a request that is consumed on the next tick.
            if (alt) await g.ride(1,{fps, each:()=>g.runs.state==="run"});
            if (g.runs.state!=="run" || g.runs.mode.id!=="mill") throw Error("Timed run did not start");
            if (alt && event.start()) throw Error("Timed Mill Creek admitted reduced gravity");
            await g.ride(210,{fps, drive:i=>{
                const z = c.position.z, x = c.position.x;
                const lead = Math.max(8,c.speed*0.55);
                const yaw = Math.atan2(path(z+lead)-x,lead);
                i.moveX = c.grounded ? Math.min(1,Math.max(-1,(yaw-c.facing)*3)) : 0;
                i.tuck = 0;
            }, each:()=>{
                if (ground && !c.grounded) flights.push([c.launch,Math.round(c.position.z)]);
                ground = c.grounded;
                if ((splits.length===0 && c.position.z>625) || (splits.length===1 && c.position.z>1350)) splits.push(c.position.x);
                return g.results.isOpen;
            }});
            if (!alt && !g.features.by.goals.board.open.some(o => o.id === "mill-banks" && o.done))
                throw Error("Clean banks objective did not register");
            return { alt, flights, splits, time:g.runs.elapsed, bails:g.runs.stats.bails,
                result:g.results.statsEl.innerText.slice(0,110), done:g.results.isOpen, errors:g.features.list.map(e=>e.errors) };
        }, { alt, fps: Number(process.env.MILL_HZ || 30) });
        log(result);
        if (process.env.SHOTS) await shot(process.env.SHOTS+"/base-"+alt+".png");
        const expected = alt ? [300,1350,2390] : [300,625,815,2390];
        if (!result.done || result.errors.some(Boolean) || result.bails ||
            result.flights.length !== (alt ? 7 : 9) ||
            !expected.every(z => result.flights.some(([kind, at]) => kind === "crest" && Math.abs(at-z) < 3)) ||
            (alt ? result.splits[0] < 2 || result.splits[1] > -48 : result.splits[0] > -34 || result.splits[1] < -20)) throw new Error("Incomplete descent");
    }
    const free = await run(async () => {
        const g = SNOWFLOW;
        g.results.freeBtn.click();
        await g.ride(1);
        return g.runs.state === "free" && Math.abs(g.character.position.z) < 20;
    });
    if (!free) throw new Error("Free riding did not return to the summit");
};
