// Reproducible sightline comparisons, separate from timed runs.
// OUT=absolute/folder node tools/probe.mjs tools/survey.mjs --size 1920x1080 --full --url "?track=mill"
import { mkdirSync,writeFileSync } from "node:fs";
import { join } from "node:path";

export default async ({run,page,log})=>{
    const dir=process.env.OUT;
    mkdirSync(dir,{recursive:true});
    const mill=await run(async()=>{
        const g=SNOWFLOW;
        g.music.enabled=false;
        g.music.next=()=>{};
        g.menu.close();
        g.npcs.setCount(0); g.hound.setMode("off");
        g.night.setEnabled(false,true);
        document.querySelector("#boot")?.remove();
        return !!g.course;
    });
    const list=mill ? [[272,0],[568,1],[1048,1],[1180,1],[1415,0],[1770,1],[1950,1],[2470,0],[2920,0],[2920,0,true]] :
        [[180,0],[620,0],[980,0],[1620,0],[380,0,true]];
    const shots=[];
    for (const [z,alt,night=false] of list) {
        const pose = await run(async ({z,alt,night,mill})=>{
            const g=SNOWFLOW, ch=g.character;
            const {line,separation}=await import("/src/core/course.js");
            const path = s=>mill ? line(s)+separation(s)*alt : 6;
            const x=path(z);
            const yaw=Math.atan2(path(z+24)-x,24);
            g.night.setEnabled(night,true);
            const placed=g.placeRider(x,z,{facing:yaw,speed:0});
            const hf=g.terrain.heightfield;
            const frozen=g.S.freezeTime;
            g.S.freezeTime=true;
            await g.ride(4,{render:true,each:t=>t>.22 && hf.covers(x,z,210) && !hf._busy});
            await placed;
            g.S.freezeTime=frozen;
            g.rig.resetView(yaw);
            g.post.resetHistory();
            await g.ride(.35,{render:true,drive:i=>{i.brake=1;}});
            return {x:ch.position.x,y:ch.position.y,z:ch.position.z,yaw,night,errors:g.features.list.filter(e=>e.errors).map(e=>e.name)};
        },{z,alt,night,mill});
        const file=(mill ? "mill" : "inf")+z+(night?"-night":"")+".png";
        shots.push({file,pose});
        await page.screenshot({path:join(dir,file)});
        if (pose.errors.length) throw Error(JSON.stringify(pose));
    }
    writeFileSync(join(dir,mill?"mill-poses.json":"inf-poses.json"),JSON.stringify(shots,null,2));
    log(shots.length+" survey frames");
};
