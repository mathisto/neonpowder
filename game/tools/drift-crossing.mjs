// Sample the steepest powder gradient in the same domain as snow-study.
// The real heightfield may smooth it or replace it with a prepared surface.
// OUT=<folder> node tools/probe.mjs tools/drift-crossing.mjs --url "?seed=7" --full --size 1920x1080
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export default async ({page,run,log})=>{
    const dir=process.env.OUT;
    mkdirSync(dir,{recursive:true});
    const spot=await run(async()=>{
        const {powderDepth,driftRelief}=await import("/src/terrain/drifts.js");
        const {WORLD_SEED}=await import("/src/core/worldSeed.js");
        const g=SNOWFLOW;
        if (WORLD_SEED!==7 || g.course) throw Error("Select Infinite seed 7");
        g.menu.close();
        g.hound.setMode("off");
        g.npcs.setCount(0);
        g.night.setEnabled(false,true);
        document.querySelector("#boot")?.remove();
        const height=(x,z)=>driftRelief(powderDepth(x,z));
        let peak={grade:0};
        for(let z=0;z<3000;z+=2) for(let x=-120;x<120;x+=2){
            const rise=(height(x+.5,z)-height(x,z))*2;
            if(Math.abs(rise)>peak.grade) peak={grade:Math.abs(rise),x:x+.25,z,dir:Math.sign(rise)};
        }
        return peak;
    });
    log(spot);
    const rows=[];
    for (const fps of [30,60,144]) {
        const result=await run(async({spot,fps})=>{
            const g=SNOWFLOW,c=g.character,h=g.terrain.heightfield;
            const yaw=spot.dir*.72;
            const x=spot.x-9*Math.sin(yaw),z=spot.z-9*Math.cos(yaw);
            const placed=g.placeRider(x,z,{speed:16,facing:yaw});
            g.S.freezeTime=true;
            await g.ride(4,{render:true,each:t=>t>.25 && h.covers(x,z,200) && !h._busy});
            await placed;
            g.rig.resetView(yaw);g.post.resetHistory();
            g.S.freezeTime=false;
            let closest=Infinity,peakAir=0,minSpeed=Infinity,bail=false,depth=0,ground=0,total=0;
            const grade=h.heightAt(spot.x+.5,spot.z)-h.heightAt(spot.x-.5,spot.z);
            await g.ride(1.25,{fps,render:true,drive:i=>{i.moveX=0;i.tuck=0;},each:()=>{
                const p=c.position,dist=Math.hypot(p.x-spot.x,p.z-spot.z);
                if(dist<closest) { closest=dist; depth=c.powder; }
                peakAir=Math.max(peakAir,p.y-h.heightAt(p.x,p.z));
                minSpeed=Math.min(minSpeed,c.speed);
                bail ||= c.bail>0;
                if(c.grounded) ground++;
                total++;
                return false;
            }});
            return {fps,grade,closest,depth,peakAir,minSpeed,bail,ground,total,end:[c.position.x,c.position.y,c.position.z],
                errors:g.features.list.filter(e=>e.errors).map(e=>e.name)};
        },{spot,fps});
        rows.push(result);
        log(result);
        await page.screenshot({path:join(dir,"drift-"+fps+".png")});
    }
    writeFileSync(join(dir,"drift.json"),JSON.stringify({spot,rows},null,2));
    if(rows.some(r=>r.errors.length||r.bail||!(r.minSpeed>1&&r.closest<2&&r.peakAir<1))) throw Error("Inspect drift crossing");
};
