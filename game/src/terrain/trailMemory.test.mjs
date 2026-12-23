import assert from "node:assert/strict";
import test from "node:test";
import { cutTrack } from "./contact.js";
import { Snowpack } from "./snowpack.js";
import { driftRelief, millDeposit, powderDepth } from "./drifts.js";

test("storm deposits extend across the storm bearing and leave the prepared lanes undisturbed", () => {
    let along = 0, across = 0, thin = 1, deep = 0;
    for (let x=-110; x<=110; x+=2) for (let z=-300; z<=300; z+=3) {
        const h = powderDepth(x,z);
        along += (h-powderDepth(x+6.77,z+4.26))**2;
        across += (h-powderDepth(x-4.26,z+6.77))**2;
        assert.equal(millDeposit(x,z,2),0);
        assert.equal(millDeposit(x,z,12),0.56*driftRelief(h));
        thin = Math.min(thin, millDeposit(x,z,15));
        deep = Math.max(deep, millDeposit(x,z,15));
    }
    assert.ok(along > 2*across);
    assert.ok(thin < -0.05 && deep > 0.76);
});

function fixture() {
    const pack = new Snowpack(), history = pack.history;
    pack.enabled = true;
    let sent = 0;
    const field = {
        size:80, texel:80/2048, center:{x:0,y:0}, snowpack:pack, accepted:true,
        stroke(...values) {
            if (!this.accepted) return false;
            sent++;
            this.last = values;
            return true;
        },
    };
    const advance = (z,dt) => {
        sent = 0;
        pack.follow(0,z);
        field.center.y = z;
        pack.time += dt;
        history.update(field,dt,1);
        return sent;
    };
    return {pack,history,field,advance};
}

for (const hz of [30,60,144]) test("fresh glide, compaction and uphill return after a wrap at "+hz+" Hz", () => {
    const {pack,field,history,advance} = fixture();
    const step = 18/hz;
    for (let i=1; i<=hz; i++) {
        const z=i*step;
        advance(z, 1/hz);
        assert.equal(pack.packed(0,z-step),0,"never feed the tail into the next frame");
        pack.fracture=1;
        cutTrack(field,0,z-step,0,z,-1.1,0,0,false,1,1,false,false,pack,history);
    }
    assert.ok(pack.packed(0,6) > .65);
    const bank = pack.height(1,6);
    assert.ok(bank > .025 && bank <= .085);
    assert.ok(history.count <= 36, String(history.count));
    advance(68,2.8);
    assert.equal(pack.packed(0,6),0);
    field.accepted=false;
    assert.equal(advance(26,2),0);
    assert.equal(pack.height(1,6),0, "rejected GPU brush must not alter collision");
    assert.equal(pack.packed(0,6),0);
    field.accepted=true;
    assert.equal(advance(26,0),0, "paused");
    let restored=0;
    for(let i=0;i<30;i++) {
        const count=advance(26,1/hz);
        assert.ok(count<=3);
        restored+=count;
    }
    assert.equal(restored,history.count);
    assert.ok(Math.abs(pack.height(1,6)-bank)<.006);
    assert.ok(pack.packed(0,6)>.62);
    assert.equal(pack.load(0,6,1,.95,1),0,"reloaded plate stays fractured");
    for (let z=26;z>=0;z--) assert.equal(advance(z,.05),0,"never stamp a second time inside");
    pack.enabled=false;
    assert.equal(pack.packed(0,6),0);
    pack.reset();
    assert.equal(history.count,0);
    pack.enabled=true;
    assert.equal(pack.packed(0,6),0);
});

test("bounded ring keeps strokes separate across jumps and restores painted hardpack with no solo berms", () => {
    const {field,history,advance,pack} = fixture();
    const storage=history.rows;
    for(let n=0;n<6000;n++) history.record(0,n*3,0,n*3+.5,.2,.02,.001,.68,0,1,false,-1);
    assert.equal(history.rows,storage);
    assert.equal(history.count,4096);
    history.reset();
    cutTrack(field,0,-1,0,0,0,0,0,true,1,1,false,false,null,history);
    const original = field.last;
    advance(-55,40);
    advance(0,60);
    assert.ok(Math.abs(field.last[5] - original[5]*Math.exp(-.25)) < 1e-6);
    assert.equal(pack.packed(0,0),0);
});
