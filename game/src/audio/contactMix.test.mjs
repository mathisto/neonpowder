import { strict as assert } from "node:assert";
import test from "node:test";
import { FieldAudio } from "./field.js";
import { scrub } from "./edgeMix.js";

// No AudioContext required. Observe levels immediately before their Web
// Audio envelope smoothing, including what happens during rapid edge changes.
function recorder(hz=60) {
    const taps = {}, tones=[], hits=[];
    const fake = {
        boost:0, ctx:{currentTime:0}, scan:0, buffers:{soft:true,firm:true},
        bed(name,level,rate,pan=0) { taps[name]={level,rate,pan}; },
        hit(...args) { hits.push(args); return true; },
        snow:{frequency:{setTargetAtTime(cutoff) {tones.push(cutoff);}}},
    };
    const base = {
        grounded:true, speed:20, velocity:{x:0,z:20}, facing:0, carve:.8,
        position:{x:0,y:0,z:0}, surface:"powder", edgeLoad:0, edgeSlip:0, powder:.5,
    };
    return {
        taps, tones, hits, fake,
        step(patch={},dt=1/hz) {
            const ch = {...base,...patch};
            FieldAudio.prototype.update.call(fake,ch,{x:0,z:-3},[],5,0,ch.surface==="groomed",1,scrub(ch),+!ch.grounded,dt);
            fake.ctx.currentTime+=dt;
            return structuredClone(taps);
        },
    };
}

test("cut pressure is distinct from steering and lateral slip",()=>{
    const {step}=recorder();
    const flat=step(), cut=step({edgeLoad:.95}), skid=step({edgeLoad:.95,edgeSlip:6.5});
    assert.ok(cut.edge.level>flat.edge.level*5);
    assert.ok(skid.edge.level<cut.edge.level/2);
    assert.ok(skid.slide.level>cut.slide.level*1.5);
    assert.equal(scrub({grounded:true,velocity:{x:6,z:9},facing:0,edgeSlip:0}),0);
    assert.equal(scrub({grounded:true,velocity:{x:6,z:9},facing:0,edgeSlip:12}),1);
    assert.equal(scrub({grounded:true,velocity:{x:6,z:9},facing:0,onWater:true}),0);
});

test("depth muffles the board, cut tracks and the pipe expose its bite",()=>{
    const {step,tones}=recorder();
    step({powder:.08});
    step({powder:1});
    step({powder:1,surface:"groomed"});
    assert.ok(tones[0]>tones[1]+3000);
    assert.ok(tones[2]>tones[0]+3500);
    step({pipeRide:{active:true},powder:1});
    assert.equal(tones.length,3);
    step({surface:"whale"});
    assert.ok(tones.at(-1)<2500);
});

test("spray and bite decay in seconds at 30, 60 and 144 Hz",()=>{
    const samples=[];
    for (const hz of [30,60,144]) {
        const {step,fake}=recorder(hz);
        step();
        step({edgeLoad:1,powder:1});
        assert.equal(fake.attack,1);
        const atPeak = fake.spray;
        for(let i=0;i<hz/6;i++) step({powder:1});
        samples.push([fake.attack,fake.spray]);
        assert.ok(fake.spray>0 && fake.spray<atPeak);
        for(const reset of [{grounded:false},{bail:true},{rail:{}},{onWater:true}]) {
            step({edgeLoad:1,powder:1});
            const v=step({...reset,crustBreak:1});
            assert.equal(fake.spray+fake.attack,0);
            assert.equal(v.base.level+v.edge.level+v.slide.level,0);
        }
    }
    for(const [attack,spray] of samples) {
        assert.ok(Math.abs(samples[0][0]-attack)<1e-10);
        assert.ok(Math.abs(samples[0][1]-spray)<1e-10);
    }
});

test("a slow hop does not sound like fast flight and the landing drives the powder tail",()=>{
    const {step}=recorder();
    const still=step({grounded:false,velocity:{x:0,z:5},vy:0});
    const fast=step({grounded:false,velocity:{x:0,z:28},vy:-12});
    const intoPowder=step({landImpact:10,powder:1});
    const intoFirm=recorder().step({landImpact:10,powder:0,surface:"groomed"});
    assert.ok(still.alpine.level<.07 && fast.alpine.level>still.alpine.level*6);
    assert.ok(intoPowder.slide.level>intoFirm.slide.level*2);
});

test("touchdown selects a recording and pitch by normal impact and cushioning",()=>{
    const {fake,hits}=recorder();
    for(const [landImpact,powder,crust] of [[2,1,0],[10,1,0],[10,1,1]]) {
        FieldAudio.prototype.touchdown.call(fake,{landImpact,powder,crust},false);
    }
    assert.deepEqual(hits.map(a=>a[0]),["soft","soft","firm"]);
    assert.ok(hits[0][1]<hits[1][1] && hits[0][2]>hits[1][2]);
    assert.ok(hits[1][1]<hits[2][1] && hits[1][2]<hits[2][2]);
    assert.ok(hits.every(a=>a[4]==="landing"));
});

test("a missing board loop reuses a different offset of a surviving take",()=>{
    const names=["base","edge","slide"];
    for(let mask=0;mask<=7;mask++) {
        const buffers={};
        names.forEach((name,i)=>{if(mask & 1<<i) buffers[name]={name};});
        const made=[];
        FieldAudio.prototype.restoreBoard.call({buffers,startLoop:(name,buf,t)=>made.push({name,buf,t})});
        assert.equal(made.length,mask ? 3-Object.keys(buffers).length : 0);
        assert.equal(new Set(made.map(r=>r.t)).size,made.length);
        for(const r of made) {
            assert.equal(buffers[r.name],undefined);
            assert.equal(buffers[r.buf.name],r.buf);
            assert.ok(r.t>0 && r.t<1);
        }
    }
    const {fake,hits}=recorder();
    delete fake.buffers.firm;
    FieldAudio.prototype.touchdown.call(fake,{landImpact:7},true);
    assert.equal(hits[0][0],"soft");
});

test("launch carries the last contact through takeoff, releases softly and varies without RNG",()=>{
    const seq = (pressure,depth)=>{
        const {step,fake}=recorder();
        const voices=[];
        fake.take=0;
        fake.next={};
        fake.active=0;
        fake.buffers={base:"base",slide:"slide",edge:"edge"};
        fake.ctx.createBufferSource=()=>{
            const source={playbackRate:{},connect:g=>g,
                start(t,offset){this.offset=offset;this.startTime=t;},
                stop(t){this.duration=t-this.startTime;}};
            voices.push(source);
            return source;
        };
        fake.ctx.createGain=()=>{
            const points=voices.at(-1).points=[];
            const set=(v,t)=>points.push([v,t]);
            return {gain:{setValueAtTime:set,linearRampToValueAtTime:set},connect(){}};
        };
        for(let i=0;i<5;i++){
            step({edgeLoad:pressure,powder:depth,surface:depth?"powder":"groomed"});
            step({grounded:false,powder:0,edgeLoad:0});
            const release=FieldAudio.prototype.release.bind(fake,{pop:pressure,speed:18},false);
            release();
            release();
            assert.equal(fake.active,1);
            voices.at(-1).onended();
            fake.ctx.currentTime+=1;
        }
        assert.equal(fake.active,0);
        return voices.map(v=>({
            offset:v.offset, take:v.buffer, duration:v.duration, level:v.points[1][0],
            first:v.points[0][0], end:v.points.at(-1)[0],
        }));
    };
    const powder=seq(1,1), hard=seq(1,0);
    assert.deepEqual(powder,seq(1,1));
    assert.equal(new Set(powder.map(v=>v.offset)).size,4);
    assert.equal(powder[0].offset,powder[4].offset);
    assert.ok(powder.every(v=>v.take==="base" && !v.first && !v.end));
    assert.ok(hard.every(v=>v.take==="edge" && !v.first && !v.end));
    assert.equal(seq(.3,.23)[0].take,"slide");
    assert.ok(powder[0].level>seq(.3,1)[0].level);
    assert.ok(powder[0].duration>hard[0].duration);
});

test("unchanged targets do not enqueue more work, lift and machinery bypass the snow envelope",()=>{
    const calls=[];
    const param={setTargetAtTime(...args){calls.push(args);}};
    const voice=()=>({gain:{gain:param},source:{playbackRate:param},pan:{pan:param}});
    const ctx={ctx:{currentTime:1},voices:{edge:voice(),rail:voice()}};
    const bed=FieldAudio.prototype.bed.bind(ctx);
    bed("edge",.5,1); bed("edge",.5,1); bed("edge",0,1); bed("rail",0,1);
    assert.equal(calls.length,7);
    assert.equal(calls[3][2],.012);
    assert.equal(calls[4][2],.045);
});
