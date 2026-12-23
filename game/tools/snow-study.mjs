// node tools/snow-study.mjs [seed in hex]. Pure CPU measurements, no browser.
globalThis.location = { search: "?seed=" + (process.argv[2] || "0") };
const snow = await import("../src/terrain/drifts.js");
const { cutTrack } = await import("../src/terrain/contact.js");
const { Snowpack } = await import("../src/terrain/snowpack.js");
const { bank: bankEdge, width } = await import("../src/core/course.js");
const { powderDepth } = snow;
const field = { texel: .0390625, stroke(){} };
const relief = snow.driftRelief ?? (d=>1.32*d*d-.09);
const bank = snow.millDeposit ?? (()=>0);
const metrics = {cover:[],relief:[],floor:[],bank:[],rise:[]};
let along=0,across=0;
for(let z=0;z<3000;z+=2) {
    const w = width(z);
    for(let x=-120;x<120;x+=2){
        const d=powderDepth(x,z), h = relief(d);
        metrics.cover.push(d);
        metrics.relief.push(h);
        metrics.floor.push(cutTrack(field,x,z-.5,x,z,0,0,0,false,1));
        metrics.rise.push(Math.abs(relief(powderDepth(x+.5,z))-h)*2);
        along += (d-powderDepth(x+6.77,z+4.26))**2;
        across += (d-powderDepth(x-4.26,z+6.77))**2;
    }
    // Mill always uses seed zero. Bilinear x sampling on the 2 m grid,
    // exactly 12 m beyond the outermost fork, on an even z row.
    if (globalThis.location.search === "?seed=0") for (const s of [-1,1]) {
        const edge = bankEdge(z,s) + w*s, x = edge + 12*s;
        const left = Math.floor(x/2)*2, t = (x-left)/2;
        metrics.bank.push((1-t)*bank(left,z,(left-edge)*s) + t*bank(left+2,z,(left+2-edge)*s));
    }
}
for(const [name,a] of Object.entries(metrics)){
    if (!a.length) continue;
    a.sort((a,b)=>a-b);
    console.log(name,[.01,.1,.5,.9,.99,1].map(p=>a[Math.floor(p*(a.length-1))].toFixed(4)).join(" "));
}
console.log("8 m variance along/across storm wind", (along/across).toFixed(3));
for (const hz of [30,60,144]) {
    const pack = new Snowpack();
    pack.enabled = true;
    const d = 18/hz;
    let mass=0,comp=0,self=0;
    for(let i=1;i<=hz;i++){
        const z=i*d;
        pack.time += 1/hz;
        pack.follow(0,z);
        self+=pack.packed?.(0,z-d)||0;
        cutTrack(field,0,z-d,0,z,-1.1,0,0,false,1,1,false,false,pack);
    }
    pack.time+=.3;
    for(let j=5;j<75;j++){
        mass+=pack.height(1,j/5);
        comp+=pack.packed?.(0,j/5)||0;
    }
    console.log(hz,"shoulder mm, return compression, fresh-line compression",[(mass*1000/70),comp/70,self/hz].map(v=>v.toFixed(4)).join(" "));
}
