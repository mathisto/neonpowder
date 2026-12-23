import { MILL, line, separation, FINISH } from "../core/course.js";
import { ROLLS } from "../terrain/rollers.js";
import { hudSettings } from "./hudSettings.js";
import "./trailMap.css";

export function trailMap(game) {
    const box = document.createElement("figure"), label = document.createElement("figcaption");
    const canvas = document.createElement("canvas");
    canvas.width = 320; canvas.height = 400;
    canvas.setAttribute("aria-hidden", "true");
    box.className = "trail-map";
    box.hidden = true;
    box.append(canvas, label);
    game.hud.root.append(box);
    const c = canvas.getContext("2d"), trail = [];
    c.scale(2,2);
    c.lineJoin = c.lineCap = "round";
    const ice = "#78dafa", snow = "#fff", gold = "#ffb665", ink = "#101e2c";
    let elapsed = 1;
    return dt => {
        const mode = game.features.by.rivals?.raceMode;
        const race = mode?.phase !== "off" && mode?.race;
        const visible = hudSettings.preset !== "hidden" && hudSettings.map !== "off"
            && (MILL || race || hudSettings.map === "always") && !game.results.isOpen && !game.features.by.clips?.playing;
        if (!visible) { if (!box.hidden) box.hidden = true; return; }
        elapsed += dt;
        if (elapsed < 0.10 && !box.hidden) return;
        elapsed = 0;
        box.hidden = false;
        const p = game.character.position;
        const last = trail.at(-1);
        const gap = last ? Math.hypot(last.x-p.x,last.z-p.z) : Infinity;
        if (gap > 32) trail.length = 0;
        if (gap > 1.2) trail.push({ x:p.x, z:p.z });
        if (trail.length > 96) trail.shift();
        const scale = MILL ? Math.max(.43, Math.min(.92, 145 / Math.max(1,FINISH-p.z))) : .43;
        const x = a => 80 + (a-p.x)*(scale+.10), y = z => 153 - (z-p.z)*scale;
        c.clearRect(0,0,160,200);
        function stroke(color,width) {
            c.lineWidth = width; c.strokeStyle = color; c.stroke();
        }
        function jump(a,z,rail) {
            const u=x(a), v=y(z);
            if (u<0 || u>160 || v<0 || v>200) return;
            c.beginPath(); c.moveTo(u-4,v+2); c.lineTo(u,v-2); c.lineTo(u+4,v+2);
            stroke(ink,4); stroke(rail ? ice : gold,2);
        }
        let text;
        if (MILL) {
            for (const alt of [true,false]) {
                c.beginPath();
                for (let z=Math.max(0,p.z-116); z<=Math.min(FINISH,p.z+366); z+=5) {
                    c.lineTo(x(line(z)+(alt ? separation(z) : 0)),y(z));
                }
                stroke(alt ? gold : snow,alt ? 3 : 4);
            }
            for (const r of ROLLS) jump(r.x,r.z);
            text = Math.max(0,Math.ceil(FINISH-p.z))+" m to finish";
        } else if (race) {
            const { start, gates } = mode.course;
            c.beginPath(); c.moveTo(x(start.x),y(start.z));
            for (const g of gates) c.lineTo(x(g.x),y(g.z));
            stroke(snow,3);
            c.fillStyle=gold;
            for (const g of gates) c.fillRect(x(g.x)-5,y(g.z)-1,10,2);
            text = Math.max(0,Math.ceil(race.length-race.you.s))+" m to finish";
        } else {
            for (const k of game.park.featuresIn(p.x-152,p.z-110,p.x+152,p.z+360)) {
                if (k.runout) continue;
                if (k.pipe) {
                    c.fillStyle="#badbec40";
                    c.fillRect(x(k.x)-7,y(k.z),14,-k.L*0.43);
                } else jump(k.x,k.z,k.rail);
            }
            text = "350 m ahead";
        }
        const finish = MILL ? {x:line(FINISH), z:FINISH} : race && mode.course.gates.at(-1);
        if (finish) for(let i=0;i<8;i++) for(let j=0;j<2;j++) {
            c.fillStyle = (i+j)%2 ? snow : ink;
            c.fillRect(x(finish.x)-16+4*i, y(finish.z)-4+j*4,4,4);
        }
        c.beginPath();
        for (const v of trail) c.lineTo(x(v.x),y(v.z));
        stroke(ice,3);
        c.save(); c.translate(80,153);
        c.rotate(Math.atan2(game.character.velocity.x,game.character.velocity.z));
        c.beginPath(); c.moveTo(0,-8); c.lineTo(6,6); c.lineTo(0,3); c.lineTo(-6,6); c.closePath();
        stroke(ink,4); c.fillStyle=ice; c.fill(); c.restore();
        if (label.textContent !== text) label.textContent = text;
    };
}
