import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
registerHooks({ resolve: (name, at, next) => next(/^@babylonjs.*\/\w+$/.test(name) ? name + ".js" : name, at) });
const { assemble, pack, prepareWardrobe, STRIDE } = await import("./wardrobe.js");
const { parseModel, unpackModel } = await import("../core/model.js");
const { addCenters } = await import("../character/build.js");

test("prepared pieces match original crowd vertices and both index levels",async t=>{
    const data=readFileSync(new URL("../../public/models/crowd.npm",import.meta.url));
    const model=parseModel(await unpackModel(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)));
    for (const p of Object.values(model.parts)) if (!p.center) addCenters(p);
    const t0=performance.now();
    const wardrobe=prepareWardrobe(model,65536);
    const init=performance.now()-t0;
    const lists=[];
    let slow=0,fast=0,n=0;
    for(let code=0;code<512;code+=process.env.ALL_LOOKS ? 1 : 17){
        const start=performance.now(), slot=code%27, base=slot*65536;
        const out=wardrobe.write(code,slot,base,lists);
        const mid=performance.now();
        fast+=mid-start;
        let at=0;
        for(let lod=0;lod<2;lod++){
            const then=performance.now();
            const s=assemble(model,code,lod);
            const bytes=new Uint8Array(s.count*STRIDE);
            pack(s,new DataView(bytes.buffer),0,slot);
            const end=performance.now();
            slow+=end-then;
            assert.deepEqual(bytes,out.bytes.subarray(at*STRIDE,(at+s.count)*STRIDE));
            assert.deepEqual(lists[lod],Uint32Array.from(s.idx,i=>i+at+base));
            at+=s.count;
        }
        assert.equal(at,out.count);
        n++;
    }
    t.diagnostic(JSON.stringify({n,init,bytes:wardrobe.packedBytes,oldBothMs:slow/n,preparedBothMs:fast/n}));
});
