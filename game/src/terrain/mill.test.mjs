import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.location = {search:"?track=mill"};
registerHooks({
    resolve(spec, context, next) {
        return next(spec.startsWith("@babylonjs/") && !spec.endsWith(".js") ? spec + ".js" : spec.replace(/\?raw$/, ""), context);
    },
    load(url, context, next) {
        return url.endsWith(".wgsl") ? { format:"module", source:"export default ''", shortCircuit:true } : next(url, context);
    },
});
const { CharacterController } = await import("../character/controller.js");
const { Heightfield } = await import("./heightfield.js");
const { line, separation, FINISH, GATE_HALF, FORKS, clearway, MILL } = await import("../core/course.js");
const { bed } = await import("./mill.js");
const { rollHeight } = await import("./rollers.js");
const { input } = await import("../core/input.js");

// Same two-metre valley sampling, half-metre lip texture and 2x2 box filter
// as the real course, with a stationary grid for a full controller descent.
function survey() {
    const hf = Object.create(Heightfield.prototype);
    const res = 3200;
    Object.assign(hf,{heightCPU:new Float32Array(res*res),cpuRes:res,cpuSize:res,cpuTexel:1,cpuOrigin:{x:-120,y:-40}});
    for (let z=-20;z<FINISH+12;z+=2) {
        for (let x=-110;x<110;x+=2) {
            const a = bed(x,z), b = bed(x+2,z), c = bed(x,z+2), d = bed(x+2,z+2);
            for (let i=x;i<x+2;i++) for (let j=z;j<z+2;j++) {
                const u = (i+.5-x)/2, v = (j+.5-z)/2;
                let h = (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;
                for (const dx of [.25,.75]) for (const dz of [.25,.75]) h += .25*rollHeight(i+dx,j+dz);
                hf.heightCPU[(j+40)*res+(i+120)] = h;
            }
        }
    }
    return hf;
}
const hf = survey();
for (const tuck of [0,1]) for (const groom of [false,true]) for (const hz of [30,60,144]) for (let route = 0; route < 2**FORKS.length; route++) test("Mill physical descent on fork combination "+route+" at "+hz+" Hz "+(groom ? "with surface drag" : "slow approach")+(tuck ? " tucked" : " upright"), () => {
    assert.ok(MILL);
    input.tuck = tuck;
    const c = new CharacterController(hf), rig = {chaseYaw:0, addTrauma() {}};
    c.position.set(0,hf.heightAt(0,0),0);
    c.velocity.z = c.speed = 8;
    c.facing = 0;
    // The live controller queries groomed-snow friction only when its
    // tracks sensor is attached. A clear lane has no prior rider ruts.
    if (groom) c.tracks = { sense() {}, crossed:0, inTrack:false };
    const flights = [], impacts = [];
    let worst = 0, time = 0;
    while (c.position.z < FINISH && time < 210) {
        const lead = Math.max(8,c.speed*.55);
        const z = c.position.z+lead;
        const fork = FORKS.findIndex(f => z >= f.from && z <= f.to);
        const alt = fork !== -1 && (route & (1<<fork));
        const yaw = Math.atan2(line(z)+(alt ? separation(z) : 0)-c.position.x,lead);
        input.moveX = c.grounded ? Math.min(1,Math.max(-1,(yaw-c.facing)*3)) : 0;
        const ground = c.grounded;
        const px=c.position.x, pz=c.position.z, vx=c.velocity.x, vz=c.velocity.z, vy=c.vy;
        c.update(1/hz,rig);
        if (!ground && c.grounded) {
            const dx=hf.heightAt(px+.5,pz)-hf.heightAt(px-.5,pz);
            const dz=hf.heightAt(px,pz+.5)-hf.heightAt(px,pz-.5);
            const normalSpeed=Math.max(0,(dx*vx+dz*vz-vy)/Math.hypot(dx,dz,1));
            impacts.push(normalSpeed);
        }
        time += 1/hz;
        if (ground && !c.grounded) flights.push(Math.round(c.position.z));
        worst = Math.max(worst,clearway(c.position.x,c.position.z));
    }
    const lips = [300, ...(route & 1 ? [715] : [625,815]), route & 2 ? 1350 : 1190,
        ...(route & 4 ? [2040] : [1780,1890]), 2390, route & 8 ? 2670 : 2540, 2870];
    if (process.env.MEASURE) console.log(JSON.stringify({tuck,groom,hz,route,time,worst,flights,impacts}));
    assert.equal(impacts.length,flights.length);
    assert.equal(flights.length,lips.length,JSON.stringify(flights));
    assert.ok(Math.max(...impacts)<8,JSON.stringify(impacts));
    assert.ok(lips.every(z => flights.some(at => Math.abs(at-z)<3)), JSON.stringify(flights));
    assert.ok(worst < 12 && time > 120 && time < 210);
    assert.ok(c.position.z >= FINISH && Math.abs(c.position.x) < GATE_HALF);
});
