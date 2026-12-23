import { FINISH, FORKS, branch, clearway } from "../core/course.js";
import { registerMode } from "./runs.js";
import { Build, WHITE, registerSolid, structureMaterial, worldMesh } from "../features/landmarks/kit.js";
import { whenReady } from "../core/gpuUtil.js";

const clock = ms => Math.floor(ms / 60000) + ":" + ((ms % 60000) / 1000).toFixed(2).padStart(5, "0");
const ink = [0.022, 0.051, 0.083], orange = [0.89, 0.22, 0.048], blue = [0.025, 0.3, 0.41];

function markCourse(game) {
    const b = new Build(), material = structureMaterial(game);
    const mesh = worldMesh("Basin trail markers", game.scene, material);
    const height = game.terrain.heightfield.basin.height;
    function flag(x, z, sign, tint, tall) {
        const y = height(x, z);
        b.bar([x,y-0.55,z],[x,y+tall,z],0.043,ink);
        b.box(x+sign*0.28,y+tall-0.65,z,0.28,0.65,0.025,tint);
        b.box(x+sign*0.28,y+tall-0.18,z-0.03,0.28,0.055,0.012,ink,WHITE);
    }
    for (const side of [-1,1]) {
        for (let z = 15; z < FINISH; z += 95) {
            if (clearway(side*26,z) < 23) continue;
            flag(side*15,z,side,blue,2.1);
        }
        for (let i = 0; i < 5; i++) flag(side*19,FINISH-i*9,side,orange,5-i*.5);
    }
    for (const f of FORKS) {
        const side = Math.sign(f.x);
        for (let z = f.from; z < f.to; z += 40) {
            flag(branch(f,z)+side*13,z,side,orange,2.8);
        }
        // A route arrow faces the uphill rider at each split.
        const x = side*10, z = f.from+25, y = height(x,z);
        for (const d of [-1,1]) b.bar([x+d,y-0.5,z],[x+d,y+3,z],0.06);
        b.box(x,y+2.45,z,1.45,.68,.065,ink);
        for (const d of [-1,1]) b.neon([x-.4*side,y+2.45+d*.44,z-.1],[x+.4*side,y+2.45,z-.1],.075,WHITE);
    }
    b.apply(mesh);
    registerSolid(game, mesh, "basin");
    return { material, warmUp: () => whenReady(material, "basin", [mesh,false]) };
}

export function createCourse(game) {
    const { character: ch, runs } = game;
    // The shared snow material still needs a valid texture with Hunt absent.
    // bloodWin.z remains zero, so the sampler is never read.
    game.terrain.material.setTexture("bloodTex", game.terrain.detailTex);
    const { material, warmUp } = markCourse(game);
    const hint = document.createElement("strong");
    hint.className = "basin-direction";
    game.hud.region("top").append(hint);
    const routes = new Set();
    let recovery = 0, stale = 0, peak = 0;
    function ride(dt) {
        const { x,z } = ch.position;
        const distance = Math.max(0, Math.ceil(FINISH-z));
        course.label = distance.toLocaleString("en-US") + " m";
        const fork = FORKS.find(f => z >= f.from-110 && z <= f.from+110);
        const lane = FORKS.find(f => Math.abs(x-branch(f,z)) < 12 && Math.abs(x) > 28);
        let cue = "";
        if (z < 105) cue = "Arapahoe Basin";
        else if (z > FINISH-135) cue = "Finish";
        else if (lane) cue = lane.name;
        else if (fork) cue = fork.x < 0 ? "↖  West Glades" : "East Shoulder  ↗";
        if (lane && dt > 0) routes.add(lane.name);
        if (clearway(x,z) > 24) cue = x < 0 ? "Course  →" : "←  Course";
        if (cue !== hint.textContent) hint.textContent = cue;
        if (!dt) return;
        peak = Math.max(peak, ch.airTime);
        stale = ch.speed < 1.2 && !ch.bail && !game.input.brake ? stale+dt : 0;
        if (Math.abs(x)>112 || z < -45 || stale > 3) {
            recovery++;
            stale = 0;
            game.placeRider(0, Math.max(0, Math.min(FINISH-100,z-45)));
        } else if (z >= FINISH) {
            if (runs.state === "run") {
                runs.stats.distance = FINISH;
                runs.finish("Base reached", { bank: true });
            }
            else game.placeRider(0,0);
        }
    }
    const course = { label: FINISH + " m", free: ride };
    game.features.list.push({name:"basin",errors:0,f:{materials:[material],warmUp}});
    registerMode({
        id:"basin", name:"Arapahoe Basin", board:() => "frontside-v1", lowWins:true,
        blurb:"Ride from the summit to the base.", seconds:null,
        value: r => Math.round(r.elapsed*100)*10, format:clock,
        start() {
            routes.clear();
            recovery = stale = peak = 0;
            game.placeRider(0,0);
        },
        update:ride, title:() => "Arapahoe Basin",
        rows: r => [["Line", [...routes].join(" + ") || "Direct"], ["Longest air", peak.toFixed(2)+" s"],
            ["Recoveries", String(recovery)], ["Trick score", r.tricks.score.toLocaleString("en-US")]],
    });
    runs.pick("basin");
    return course;
}
