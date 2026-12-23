import test from "node:test";
import assert from "node:assert/strict";
import { powderDepth } from "../terrain/drifts.js";
import { SurfWake } from "./surfWake.js";
import { ClodAnchors, CLOD_ANCHORS } from "./clodAnchors.js";

function ride(x, hz, reverse = false, surface = "powder") {
    const speed = 20;
    const ch = { grounded:true, speed, surface, position:{x,y:0,z:0},
        velocity:{x:0,y:0,z:reverse?-speed:speed}, boardNormal:{x:0,y:1,z:0}, carve:0.8, facing:0, edgeLoad:0.8 };
    let count=0,side=0;
    const wake=new SurfWake(ch,{ emit(x,y,z,vx) { count++; side+=vx; } },{ heightAt() {return 0;} });
    for(let n=0;n<hz;n++) wake.update(1/hz);
    const clods=new ClodAnchors();
    clods.update(1/hz,ch);
    const start = 4*CLOD_ANCHORS;
    const sign = clods.data[start+3];
    const strength = clods.data[start+2];
    return {count,side,sign,strength};
}

test("board throws to the same world side in switch, with less lift over a packed surface",()=>{
    const forward=ride(0,60), reverse=ride(0,60,true), piste=ride(0,60,false,"groomed");
    assert.equal(forward.sign,-1);
    assert.equal(reverse.sign,1);
    assert.ok(forward.side<0 && reverse.side<0);
    assert.ok(piste.strength<forward.strength);
    assert.ok(piste.count<forward.count);
});

test("deep deposits feed more spray at equal load without exceeding the previous maximum",()=>{
    let thin,deep;
    for(let x=-1200;x<=1200;x+=3) {
        const d=powderDepth(x,0);
        if(d<.015) thin=x;
        if(d>.985) deep=x;
    }
    assert.ok(Number.isFinite(thin) && Number.isFinite(deep));
    const numbers = [30,60,144].map(hz=>[ride(thin,hz).count,ride(deep,hz).count]);
    for (const [a,b] of numbers) {
        assert.ok(b>a*1.7 && b<=983);
        assert.ok(Math.abs(b-numbers[0][1])<=2);
    }
});
