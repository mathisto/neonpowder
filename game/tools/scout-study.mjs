// Offline deterministic search replay. Run from game/, solo.
// node tools/scout-study.mjs 7 [max distance m]  (seed is hexadecimal)
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "vite";

const seed=process.argv[2]||"7";
const limit=Number(process.argv[3]||2400);
globalThis.location={search:"?seed="+seed};
const server=await createServer({root:process.cwd(),configFile:false,logLevel:"error",appType:"custom",
    server:{middlewareMode:true,watch:null,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]}});
try {
    const load=p=>server.ssrLoadModule("/src/"+p+".js");
    const {Park}=await load("terrain/park");
    const {Trees}=await load("world/trees");
    const {survey,sitesIn}=await load("features/lodges/place");
    const {courseAtBlock,surveyCourse}=await load("features/rivals/courses");
    const world={park:new Park(),trees:Object.create(Trees.prototype)};
    Object.assign(world.trees,{park:world.park,_pylons:new Map(),_runs:new Map(),_hops:new Map(),chunks:new Map()});
    const rows=[];
    const laps=[0,160,340];
    for(let z=490;z<=limit;z+=150) laps.push(z);
    for(const at of laps) {
        let peak=0,count=0,total=0,over=0,where=null;
        for(let z=at-260;z<at+2200;z+=500) for(const k of [0,1,-1,2,-2]){
            const iter=survey(world,k,z,z+500);
            for(let step=0;;step++){
                const start=performance.now();
                const res=iter.next();
                const dt=performance.now()-start;
                count++;total+=dt;
                if(dt>3) over++;
                if(dt>peak) {peak=dt;where=[k,z,step];}
                if(res.done) break;
            }
        }
        rows.push({at,count,total:+total.toFixed(2),over,peak:+peak.toFixed(3),where});
    }
    const sites=sitesIn(world,-650,0,650,limit+1800);
    const courses=[];
    for(let k=-2;k<=2;k++) for(let j=0;j<=Math.floor((limit+1800)/800);j++) courses.push(courseAtBlock(world,k,j));
    const digest=createHash("sha256").update(JSON.stringify([sites,courses])).digest("hex");
    // Produced by the synchronous survey in 12bdba7, using the same
    // route order. Includes every checkpoint, not only counts or names.
    const reference = {
        7:"7563aea04d2ae5eeaf4b874a774cb7c54bf73c4b7d130bfbcf7bc285bc6bdf78",
        0:"07a10770d55ac1db304016dfa6bca8881132739981fd0e31a98eb7be875f9228",
        31:"43419fafe70202fab8a4ae6441e0462e13e89817bb4698ae578421ae3dc6b327",
    };
    if(limit===2400 && Object.hasOwn(reference,seed)) assert.equal(digest,reference[seed]);
    if(surveyCourse){
        const scan=surveyCourse(world,9,1);
        assert.equal(scan.next().done,false);
        const immediate=courseAtBlock(world,9,1);
        let row;
        do { row=scan.next(); } while(!row.done);
        assert.equal(row.value,immediate);
        assert.equal(courseAtBlock(world,9,1),immediate);
    }
    const {RailMeshes}=await load("terrain/railMeshes");
    const {dressingIn,freeSnow}=await load("render/parkware/dressing");
    const rails=Object.assign(Object.create(RailMeshes.prototype),{park:world.park,_lampCells:new Map(),_liftCells:new Map()});
    const sitesFree=(x,z,k)=>freeSnow(x,z,k)&&!rails._stands(x,z);
    const flags=[...dressingIn(-300,-50,300,limit+600,sitesFree)];
    const dressing=createHash("sha256").update(JSON.stringify(flags)).digest("hex");
    const originalDressing = {
        0:"f099d844cc9637b08a72326575b0255b436511fe3cac987fb769e4f4c1a4a1a2",
        7:"d737437817ad5f27f0762be8b2d94989f706a280d75e4a1994b4088e70879b50",
        31:"b5e62e0f4ec065179790be9112e207c825d5428edb5b3220d5d25206553150f9",
    };
    if(limit===2400 && Object.hasOwn(originalDressing,seed)) assert.equal(dressing,originalDressing[seed]);
    console.log(JSON.stringify({seed,dressing,clusters:flags.length,sites:sites.length,courses:courses.length,digest,rows},null,2));
} finally { await server.close(); }
