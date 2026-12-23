import { finishGantry } from "./millGate.js";
import { footpath } from "../world/resort.js";
import { WORKSHOP, FINISH, GATE_HALF, TOWERS, FORKS, branch, clearway, line } from "../core/course.js";
import { registerMode } from "./runs.js";
import { Build, WHITE, registerSolid, structureMaterial, worldMesh } from "../features/landmarks/kit.js";
import { seg } from "../world/lifts.js";
import { whenReady } from "../core/gpuUtil.js";

const clock = ms => Math.floor(ms / 60000) + ":" + ((ms % 60000) / 1000).toFixed(2).padStart(5, "0");
const ink = [0.022, 0.051, 0.083], orange = [0.89, 0.22, 0.048], blue = [0.025, 0.3, 0.41];

function markCourse(game) {
    const b = new Build(), material = structureMaterial(game);
    const mesh = worldMesh("Mill trail markers", game.scene, material);
    const height = game.terrain.heightfield.mill.height;
    function flag(x, z, sign, tint, tall) {
        const y = height(x, z);
        b.bar([x,y-0.55,z],[x,y+tall,z],0.043,ink);
        b.box(x+sign*0.28,y+tall-0.65,z,0.28,0.65,0.025,tint);
        b.box(x+sign*0.28,y+tall-0.18,z-0.03,0.28,0.055,0.012,ink,WHITE);
    }
    for (const side of [-1,1]) {
        for (let z = 15; z < FINISH; z += 95) {
            flag(line(z)+side*13,z,side,blue,2.1);
        }
        // Funnel into the timing gate from the final landing.
        for (let i = 1; i <= 7; i++) {
            const z = FINISH-i*13;
            flag(line(z)+side*(18-.45*i),z,side,orange,5.6-i*.48);
        }
    }
    for (const f of FORKS) {
        const side = Math.sign(f.x);
        for (let z = f.from; z < f.to; z += 40) {
            flag(branch(f,z)+side*13,z,side,orange,2.8);
        }
        // A route arrow faces the uphill rider at each split.
        const x = line(f.from-18)+side*14, z = f.from-18, y = height(x,z);
        for (const d of [-1,1]) b.bar([x+d,y-0.5,z],[x+d,y+3,z],0.06);
        b.box(x,y+2.45,z,1.45,.68,.065,ink);
        for (const d of [-1,1]) b.neon([x-.4*side,y+2.45+d*.44,z-.1],[x+.4*side,y+2.45,z-.1],.075,WHITE);
    }
    // All furniture shares one static mesh and the moving shadow pass.
    const pine = [0.19,0.084,0.035], iron = [0.041,0.056,0.064], snow = [0.74,0.8,0.86];
    const obstacles = [];
    function tank(x,z) {
        const y = height(x,z);
        for (const i of [-1,1]) for (const j of [-1,1]) {
            const u = x+i*2.6, v = z+j*2.6;
            obstacles.push({x:u,z:v,hx:.59,hz:.59,top:y+10,what:"Water tower"});
            b.bar([u,y-3,v],[u,y+10,v],.29,pine);
            b.bar([u,y,v],[x-i*2.6,y+10,v],.12,iron);
            b.bar([u,y,v],[u,y+10,z-j*2.6],.12,iron);
        }
        for (let i=0;i<32;i++) {
            const a = Math.PI*i/16, p = r => [x+r*Math.cos(a),z+r*Math.sin(a)];
            const [u,v] = p(3.6);
            b.bar([u,y+9.7,v],[u,y+15.6,v],.42,i%3 ? pine : [0.22,0.092,0.05]);
            b.bar([x,y+17,z],[u,y+15.8,v],.5,snow);
        }
        for (const h of [10,12,15]) b.bar([x,y+h,z],[x,y+h+.19,z],4.05,iron,32);
    }
    for (const [x,z] of TOWERS) tank(x,z);
    finishGantry(b,height,obstacles);
    // Bridge railings follow the packed crossing. The snow deck is the actual riding surface.
    for (const side of [-1,1]) {
        let previous;
        for (let z=610;z<=646;z+=3) {
            const x = branch(FORKS[0],z)+side*10, y = height(x,z);
            b.box(x,y+.35,z,.14,.9,.14,pine);
            const top = [x,y+1.3,z];
            if (previous) b.bar(previous,top,.115,pine);
            previous = top;
        }
    }
    // Timber mill on the island between the inside cut and the long bend.
    const { x, z } = WORKSHOP, y = height(x,z);
    obstacles.push({x,z,hx:7.35,hz:10.35,top:y+7,what:"Mill wall"});
    // Pitched roof over a board-and-batten shed. Build keeps a second
    // attribute stream, so pad it after adding oriented beams directly.
    const trim = [0.068,0.036,0.02];
    b.box(x,y+1.4,z,7,5.1,10,pine);
    for (const sign of [-1,1]) {
        seg(b.g,x-sign*.1,y+9.8,z,x+sign*8.25,y+5.86,z,11,.19,trim);
        seg(b.g,x-sign*.12,y+10.13,z,x+sign*8.21,y+6.16,z,10.93,.22,snow);
        for (let j=-10;j<=10;j++) b.box(x+sign*7,y+1.25,z+j,.085,5,.07,trim);
        for (let j=-8;j<=8;j+=4) {
            b.box(x+sign*7.12,y+3.4,z+j,.11,1.24,1,iron);
            for (const k of [-1,1]) b.box(x+sign*7.25,y+3.4,z+j+k*.44,.025,1.05,.4,[.33,.16,.055]);
            b.box(x+sign*7.24,y+2.1,z+j,.26,.08,1.17,snow);
        }
    }
    for (let i=-14;i<=14;i++) {
        const h = 3.1-.118*Math.abs(i);
        b.box(x+i*.5,y+3.5+h,z,.25,h,9.99,i%2 ? pine : [.155,.071,.03]);
    }
    b.box(x,y+5.25,z-10.1,7.2,.16,.14,trim);
    // Icebound wheel on the creek side. The spokes meet two outer rims.
    const axle = [x-8.4,y+2,z-4];
    b.bar([x-6,axle[1],axle[2]],[x-10,axle[1],axle[2]],.28,iron);
    obstacles.push({x:axle[0],z:axle[2],hx:1.45,hz:3.7,top:y+5.5,what:"Mill wheel"});
    const rim = (side,i) => [axle[0]+side*.78,axle[1]+3.3*Math.sin(i*Math.PI/12),axle[2]+3.3*Math.cos(i*Math.PI/12)];
    for (let i=0;i<24;i++) {
        for (const side of [-1,1]) {
            b.bar(rim(side,i),rim(side,i+1),.15,trim);
            if (!(i%3)) b.bar([axle[0]+side*.78,axle[1],axle[2]],rim(side,i),.09,iron);
        }
        b.bar(rim(-1,i),rim(1,i),.21,i===6 ? snow : pine,4);
    }
    for (let i=-6;i<=6;i+=3) {
        b.box(x+i,y+3.5,z-10,.98,1.35,.14,iron);
        for (const k of [-1,1]) b.box(x+i+k*.4,y+3.5,z-10.17,.36,1.18,.05,[0.63,0.29,0.065]);
    }
    // A work entrance on the approach side, with split rounds and a shovel.
    const wx = x - 1.5, wz = z - 10.3, sill = height(wx, wz);
    b.box(wx, sill+.97, wz, .73, 1.15, .12, trim);
    for (let i = -2; i <= 2; i++) b.box(wx+i*.25,sill+1,wz-.14,.117,1,.03,pine);
    b.box(wx+.44,sill+1,wz-.21,.1,.04,.04,iron);
    b.box(wx,sill+2.14,wz-.08,.93,.08,.26,snow);
    b.bar([wx-1,sill,wz-.7],[wx-1.12,sill+1.46,wz-.16],.033,iron);
    b.box(wx-1,sill+.18,wz-.67,.17,.2,.034,orange);
    for (let row = 0; row < 4; row++) {
        for (let i = 0; i < 10-row; i++) {
            const a = wx+2.45+(i+row*.5)*.34, h = sill+.1+row*.29;
            b.bar([a,h,wz+.1],[a,h,wz-.66-.06*Math.sin(i*7+row)],.163,pine,8);
        }
    }
    const site = {};
    function draw(dt) {
        if (!dt) return;
        const p = game.character.position;
        footpath(game.terrain.deform, site, wx, wz-.2, 0, (wx-p.x)**2+(wz-p.z)**2 < 29**2);
    }
    b.box(x-4,y+8,z+4,.64,4,.64,iron);
    b.box(x-4,y+12,z+4,.75,.15,.75,snow);
    b.apply(mesh);
    registerSolid(game, mesh, "mill");
    function collide(ch,rig) {
        const p = ch.position;
        for (const o of obstacles) {
            const dx = p.x-o.x, dz = p.z-o.z;
            const a = o.hx-Math.abs(dx), b = o.hz-Math.abs(dz);
            if (a <= 0 || b <= 0 || p.y >= o.top) continue;
            const nx = a < b ? Math.sign(dx) || 1 : 0, nz = nx ? 0 : Math.sign(dz) || 1;
            p.x += nx*(a+.001);
            p.z += nz*(b+.001);
            if (ch.velocity.x*nx + ch.velocity.z*nz < -2) ch.crash(o.what,nx,nz,rig);
        }
    }
    return { material, collide, draw, warmUp: () => whenReady(material, "mill", [mesh,false]) };
}

export function createCourse(game) {
    const { character: ch, runs } = game;
    // The shared snow material still needs a valid texture with Hunt absent.
    // bloodWin.z remains zero, so the sampler is never read.
    game.terrain.material.setTexture("bloodTex", game.terrain.detailTex);
    const { material, collide, draw, warmUp } = markCourse(game);
    const hint = document.createElement("strong");
    hint.className = "mill-direction";
    game.hud.region("top").append(hint);
    const routes = new Set();
    let recovery = 0, stale = 0, peak = 0, banks = 0;
    function ride(dt) {
        const { x,z } = ch.position;
        const distance = Math.max(0, Math.ceil(FINISH-z));
        course.label = distance.toLocaleString("en-US") + " m";
        const fork = FORKS.find(f => z >= f.from-110 && z <= f.from+110);
        const lane = FORKS.find(f => z >= f.from && z <= f.to && Math.abs(x-branch(f,z)) < 12 && Math.abs(x-line(z)) > 26);
        let cue = "";
        if (z < 105) cue = "Mill Creek";
        else if (z > FINISH-135) cue = "Finish";
        else if (lane) cue = lane.name;
        else if (fork) cue = fork.x < 0 ? "↖  "+fork.name : fork.name+"  ↗";
        if (lane && dt > 0) routes.add(lane.name);
        if (clearway(x,z) > 24) cue = x < line(z) ? "Course  →" : "←  Course";
        if (cue !== hint.textContent) hint.textContent = cue;
        if (!dt) return;
        if (ch.launch === "crest" && !ch.grounded && !ch.bail && clearway(x,z) < 10 && Math.abs(x-line(z)) < 10) {
            if (Math.abs(z-625) < 5) banks |= 1;
            if (Math.abs(z-815) < 5) banks |= 2;
        }
        peak = Math.max(peak, ch.airTime);
        stale = ch.speed < 1.2 && !ch.bail && !game.input.brake ? stale+dt : 0;
        // Missing the timing beam gives a second approach, never a time
        // for crossing through the trees beside the race enclosure.
        if (Math.abs(x)>112 || z < -45 || stale > 3 || (z >= FINISH && Math.abs(x) > GATE_HALF)) {
            recovery++;
            stale = 0;
            const at = Math.max(0, Math.min(FINISH-100,z-45));
            game.placeRider(line(at), at);
        } else if (z >= FINISH) {
            if (runs.state === "run") {
                runs.stats.millBanks = banks === 3 && !recovery && !runs.stats.bails;
                if (runs.stats.millBanks) runs.lifetime.millBanks = true;
                runs.stats.distance = FINISH;
                runs.finish("Base reached", { bank: true });
            }
            else game.placeRider(0,0);
        }
    }
    const course = { label: FINISH + " m", collide, free: ride };
    game.features.list.push({name:"mill",errors:0,f:{materials:[material],draw,warmUp}});
    registerMode({
        // The graded landings and Earth gravity change descent times.
        // Leave earlier records in place under the v2 board.
        // Aurora Hour changes gravity in free riding. Keep the clocked
        // course on its surveyed landing arcs, even at night.
        id:"mill", name:"Mill Creek", fair:true, board:() => "mill-creek-v3", lowWins:true,
        blurb:"Pick your line through four forks and cross beneath the finish gantry.", seconds:null,
        value: r => Math.round(r.elapsed*100)*10, format:clock,
        start() {
            routes.clear();
            recovery = stale = peak = banks = 0;
            game.placeRider(0,0);
        },
        update:ride, title:() => "Mill Creek",
        rows: r => [["Both banks", banks === 3 && !recovery && !runs.stats.bails ? "Clean" : "Ride both creek lips without falling"], ["Line", [...routes].join(" + ") || "Creek banks"], ["Longest air", peak.toFixed(2)+" s"],
            ["Recoveries", String(recovery)], ["Trick score", r.tricks.score.toLocaleString("en-US")]],
    });
    runs.pick("mill");
    return course;
}
