// Repeat each actual WebGPU strip read as a full read on a stopped scene.
// The separate CPU fixture compares the math with the pre-streaming revision.
export default async ({ run }) => run(async () => {
    const g = SNOWFLOW, hf = g.terrain.heightfield;
    const { geo, tube } = await import("/src/world/lifts.js");
    const assert = (ok, what) => { if (!ok) throw Error(what); };
    g.npcs.setCount(0);
    g.hound.setMode("off");
    g.night.setEnabled(true, true);
    const frozen = g.S.freezeTime;
    let windows = 0, ropes = 0;
    g.S.freezeTime = true;
    try {
        for (const [x,z] of [[25.5,185],[-11,376.5],[48,582]]) {
            const version = hf.cpuVersion;
            const placed = g.placeRider(x,z,{ speed: 0 });
            await g.ride(4, {render: true, each: () => hf.cpuVersion > version && !hf._busy && hf.refreshAge >= 2});
            await placed;
            assert(hf.cpuVersion > version && !hf._busy && hf.covers(x,z,400), "mirror did not settle");
            const old = hf.heightCPU;
            const u = hf.cpuOrigin.x, v = hf.cpuOrigin.y;
            await hf._readback(u + 512, v + 512);
            assert(hf.cpuOrigin.x === u && hf.cpuOrigin.y === v, "grid shifted");
            assert(old !== hf.heightCPU && old.every((h,i) => h === hf.heightCPU[i]), "ground heights differ");
            windows++;
            // Force fresh geometry from the current solution. Runtime
            // deliberately reuses sub-centimeter changes in its signatures.
            for (const L of g.lifts.active.values()) L._sig = null;
            g.lifts._rebuild();
            for (const L of g.lifts.active.values()) {
                const data = L._geo;
                if (!data?.idx.length) continue;
                const ref = geo();
                const add = (a,b,c,d,e,f) => tube(ref,a,b,c,d,e,f,.045,.045,6,[.12,.13,.14]);
                const { x, half, sites } = L;
                for (const i of [0,sites.length - 1]) {
                    if (Number.isNaN(L.H[i])) continue;
                    const y = L.g[i] + 5.2 - .045;
                    for (let j = 0; j < 28; j++) {
                        const a = j/28*Math.PI*2, b = (j+1)/28*Math.PI*2;
                        add(x+half*Math.cos(a),y,sites[i]+half*Math.sin(a),x+half*Math.cos(b),y,sites[i]+half*Math.sin(b));
                    }
                }
                for (let i = 0; i < sites.length-1; i++) {
                    if (Number.isNaN(L.H[i]) || Number.isNaN(L.H[i+1])) continue;
                    const y = f => g.lifts._ropeY(L,i,f) - .045;
                    const at = f => sites[i] + (sites[i+1]-sites[i])*f;
                    for (const side of [-1,1]) for (let j=0; j<16; j++) {
                        const a = j/16, b = (j+1)/16, rx = x + side*half;
                        add(rx,y(a),at(a),rx,y(b),at(b));
                    }
                }
                for (const key of ["pos","nrm","col","idx"]) {
                    assert(data[key].length === ref[key].length && data[key].every((v,i) => v === Math.fround(ref[key][i])), "rope mismatch " + key);
                }
                ropes++;
            }
        }
        assert(ropes > 0, "no lifts checked");
        const { SnowGuns } = await import("/src/world/snowGuns.js");
        let base=110, hill=108, covered=true;
        const guns=Object.assign(Object.create(SnowGuns.prototype),{
            terrain:{heightAt:x=>x===0 ? base : hill}, hf:{covers:()=>covered},
        });
        const gun={w:{gx:0,gz:0,x:8,z:15}};
        guns._solve(gun);
        const mouth=gun.mouth;
        gun.ok=false;
        guns._solve(gun);
        assert(gun.ok && gun.mouth===mouth, "recomputed unchanged gun");
        for(const delta of [[1,0],[0,0.01],[-1,1]]){
            base+=delta[0]; hill+=delta[1];
            const fresh={w:gun.w};
            guns._solve(gun);
            guns._solve(fresh);
            assert(gun.speed===fresh.speed && gun.tLand===fresh.tLand &&
                gun.mouth.every((v,i)=>v===fresh.mouth[i]), "stale snow gun aim");
        }
        covered=false; guns._solve(gun);
        assert(!gun.ready && !gun.ok,"gun beyond terrain");
        covered=true; guns._solve(gun);
        assert(gun.ready && gun.ok,"gun did not return");
        return { windows, ropes, gun:true };
    } finally { g.S.freezeTime = frozen; }
});
