import { formatPadLabel } from "../core/bindings.js";
import { button } from "./controls/dom.js";
import "./photo.css";

const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
export function photoMode(game) {
    const { menu, rig, engine, character, post } = game, cam = rig.camera;
    const d = document.createElement("dialog"), bar = document.createElement("div");
    d.setAttribute("aria-label","Photo mode");
    d.className = "ride-photo";
    const help = document.createElement("span"), status = document.createElement("output");
    const keys = new Set();
    let yaw, pitch, distance, height, last, saved, dragging = false, busy = false;
    function reset() {
        yaw = saved.rot.y; pitch = saved.rot.x;
        distance = clamp(rig.distance,2,14); height = 1;
        post.resetHistory();
    }
    function exit() {
        if (!d.open) return;
        d.close(); keys.clear(); dragging = false;
        cam.position.copyFrom(saved.p); cam.rotation.copyFrom(saved.rot); cam.fov = saved.fov;
        menu._prev = menu._padState();
        document.body.classList.remove("framing");
        post.resetHistory();
        launch.focus();
    }
    function open() {
        saved = {p:cam.position.clone(),rot:cam.rotation.clone(),fov:cam.fov};
        reset();
        bar.hidden = false; status.value = "";
        last = menu._padState();
        document.body.classList.add("framing");
        d.showModal();
        d.focus();
    }
    const launch = button("Photo mode",open);
    menu.root.append(launch);
    function save() {
        if (busy || !d.open) return;
        busy = true;
        status.value = "Saving…";
        engine.onEndFrameObservable.addOnce(() => {
            const view = engine.getRenderingCanvas();
            if (!d.open) { busy = false; return; }
            view.toBlob(blob => {
                busy = false;
                if (!blob) { status.value = "Couldn’t capture the frame"; return; }
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = "Ride-"+Date.now()+".png";
                a.click();
                setTimeout(()=>URL.revokeObjectURL(a.href),10000);
                status.value = "PNG ready";
            },"image/png");
        });
    }
    function toggle() { bar.hidden = !bar.hidden; d.focus(); }
    bar.append(help,button("Save PNG",save),button("Reset",reset),button("Hide controls",toggle),button("Back",exit),status);
    d.append(bar); document.body.append(d);
    d.addEventListener("cancel",e=>{ e.preventDefault(); exit(); });
    d.addEventListener("keydown",e=>{
        if (e.key === "Tab" || (e.target instanceof HTMLButtonElement && ["Enter"," "].includes(e.key))) return;
        e.preventDefault(); e.stopPropagation();
        if (e.repeat) return;
        keys.add(e.code);
        if (e.key==="Escape") exit();
        if (e.code==="KeyH") toggle();
        if (e.code==="KeyR") reset();
        if (e.code==="Enter") save();
    });
    d.addEventListener("keyup",e=>keys.delete(e.code));
    window.addEventListener("blur",()=>keys.clear());
    d.onpointerdown = e=>{
        if (e.target !== d) return;
        if (bar.hidden) toggle();
        dragging = true; d.setPointerCapture(e.pointerId);
    };
    d.onlostpointercapture = ()=>{ dragging=false; };
    d.onpointermove = e=>{
        if (!dragging) return;
        yaw -= e.movementX*0.008; pitch += e.movementY*0.008;
    };
    d.onwheel = e=>{ e.preventDefault(); distance += clamp(e.deltaY,-120,120)*0.01; };
    function controls(dt) {
        const now = menu._padState();
        const pad = Array.from(navigator.getGamepads?.() || []).find(p=>p?.connected);
        const hint = pad ? formatPadLabel("Left stick orbit · Right stick height · Triggers zoom · A save · Y controls · LB reset · B back")
            : "Drag or arrows to orbit · Scroll or +/− to zoom · W/S height · H controls · Enter save";
        if (help.textContent !== hint) help.textContent = hint;
        if ((now.b && !last.b) || game.input.menuPressed) { exit(); return; }
        if (now.a && !last.a) save();
        now.hide = pad?.buttons[3]?.pressed;
        if (now.hide && !last.hide) toggle();
        if (now.lb && !last.lb) reset();
        last=now;
        const axis = i=>Math.abs(pad?.axes[i])>0.16 ? pad.axes[i] : 0;
        const key = k=>Number(keys.has(k));
        yaw += dt*2*(key("ArrowRight")-key("ArrowLeft")+axis(0));
        pitch = clamp(pitch+dt*(key("ArrowDown")-key("ArrowUp")+axis(1)),-1.25,1.42);
        height = clamp(height+dt*3*(key("KeyW")-key("KeyS")-axis(3)),0,5);
        distance = clamp(distance+dt*7*(key("Minus")-key("Equal")+(pad?.buttons[6]?.value||0)-(pad?.buttons[7]?.value||0)),1.45,16);
    }
    function frame() {
        const p = character.position, r = distance*Math.cos(pitch);
        const x=p.x-Math.sin(yaw)*r, z=p.z-Math.cos(yaw)*r;
        const y=Math.max(game.terrain.heightAt(x,z)+0.24,p.y+height+distance*Math.sin(pitch));
        cam.position.set(x,y,z);
        cam.rotation.set(Math.atan2(y-p.y-height,r),yaw,0);
        cam.fov=saved.fov;
    }
    return { get active(){return d.open;}, open, exit, frame, controls };
}
