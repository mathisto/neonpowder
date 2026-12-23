// Run in the hidden WebGPU probe. MIX_OUT must name a private output directory.
// Only the existing CC0 recordings and their gain, filters and playback rates
// are audible. Keep the same controller timeline and output gain for both files.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const baseline = "2477dad";
const seconds = 20;
const hz = 60;

function frame(i) {
    const t = i / hz;
    const hard = t < 6 || t >= 12.5;
    const air = (t >= 10 && t < 11) || (t >= 13 && t < 14);
    const powder = hard ? 0 : t < 8 ? 0.24 : 0.96;
    const skid = t >= 4.5 && t < 5.6 || t >= 15.5 && t < 16.6 ? 5.8 : 0.15;
    const speed = 23 * Math.min(1,t / 2,Math.max(0,(19.7-t) / 1.85));
    const carve = t < 2 || air || t >= 17 ? 0 : 0.74 * Math.sin((t-2) * Math.PI * 0.88);
    const impact = i === 11*hz ? 5 : i === 14*hz ? 10 : 0;
    return {
        speed, carve, surface: hard ? "groomed" : "powder", grounded: !air,
        velocity: {x:0,z:speed}, position: {x:0,y:0,z:0},
        vy: air ? 8.5 - 17 * (t%1) : 0,
        edgeLoad: Math.abs(carve) * 1.22, edgeSlip: skid,
        facing: speed ? Math.asin(Math.min(1,skid/speed)) : 0,
        powder, trackSink: .063 * powder, crust: 0,
        landImpact: impact, pop: i===10*hz || i===13*hz ? .7 : -1,
        wind: t<17 ? 4 : 8, direction: t<17 ? 0 : Math.PI/2,
    };
}

function wav(pcm,sampleRate) {
    const header = Buffer.alloc(44);
    header.write("RIFF",0);
    header.writeUInt32LE(pcm.length+36,4);
    header.write("WAVEfmt ",8);
    header.writeUInt32LE(16,16);
    header.writeUInt16LE(1,20);
    header.writeUInt16LE(2,22);
    header.writeUInt32LE(sampleRate,24);
    header.writeUInt32LE(4*sampleRate,28);
    header.writeUInt16LE(4,32);
    header.writeUInt16LE(16,34);
    header.write("data",36);
    header.writeUInt32LE(pcm.length,40);
    return Buffer.concat([header,pcm]);
}

export default async ({ run, log }) => {
    if (!process.env.MIX_OUT) throw Error("Set MIX_OUT to a private output directory");
    const path = resolve(process.env.MIX_OUT);
    mkdirSync(path,{recursive:true});
    const timeline = Array.from({length:seconds*hz},(_,i)=>frame(i));
    const old = execFileSync("git",["show",baseline+":game/src/audio/field.js"]).toString("base64");
    const manifest = { baseline, seconds, hz, sampleRate:48000, gain:0.8, results:{} };
    for (const label of ["before","after"]) {
        const report = await run(async ({ timeline, hz, sampleRate, seconds, gain, source })=>{
            const { FieldAudio } = await import(/* @vite-ignore */ source);
            const { scrub } = await import("/src/audio/edgeMix.js");
            const ctx = new OfflineAudioContext(2,sampleRate*seconds,sampleRate);
            const bus = ctx.createGain();
            bus.gain.value = gain;
            bus.connect(ctx.destination);
            const field = new FieldAudio(ctx,bus);
            const results = await field.ready;
            if (results.some(x=>x.status!=="fulfilled")) throw Error("A field recording was unavailable");
            const cam = {x:0,z:-3}, solids = [];
            function set(ch) {
                const hard = ch.surface === "groomed";
                const edge = .35 + .65*Math.min(1,Math.abs(ch.carve)*1.4);
                field.update(ch,cam,solids,ch.wind,ch.direction,hard,edge,scrub(ch),+!ch.grounded,1/hz);
                if (ch.pop>=0) {
                    if (field.release) field.release(ch,hard);
                    else field.hit("splat",.31+ch.pop*.46,.75+ch.pop*.32);
                }
                if (ch.landImpact>0) {
                    if (field.touchdown) field.touchdown(ch,hard);
                    else {
                        const k = Math.min(1,ch.landImpact/14);
                        field.hit(hard?"firm":"soft",.16+.8*k,1.16-k*.28);
                    }
                }
            }
            set(timeline[0]);
            // Pre-schedule suspensions so the audio renderer cannot pass a
            // future tick while browser tasks are waiting to run.
            const ticks = timeline.slice(1).map((ch,i)=>ctx.suspend((i+1)/hz).then(()=>{
                try { set(ch); } finally { ctx.resume(); }
            }));
            const [mix] = await Promise.all([ctx.startRendering(),...ticks]);
            const a = mix.getChannelData(0), b = mix.getChannelData(1);
            const pcm = new Int16Array(a.length*2);
            let peak = 0, power = 0;
            for (let i=0;i<a.length;i++) {
                peak = Math.max(peak,Math.abs(a[i]),Math.abs(b[i]));
                power += a[i]*a[i]+b[i]*b[i];
                pcm[2*i] = Math.round(a[i]*32767);
                pcm[2*i+1] = Math.round(b[i]*32767);
            }
            if (!(peak>0 && peak<1)) throw Error("Silent, clipped or invalid recording, peak "+peak);
            const bytes = new Uint8Array(pcm.buffer), chunks=[];
            // 12288 is a multiple of three, so concatenation has no internal padding.
            for (let i=0;i<bytes.length;i+=12288) chunks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+12288))));
            return { peakDBFS:20*Math.log10(peak), rmsDBFS:10*Math.log10(power/pcm.length), bytes:chunks.join("") };
        }, { timeline, hz, seconds, gain:manifest.gain, sampleRate:manifest.sampleRate,
            source:label === "before" ? "data:text/javascript;base64,"+old : "/src/audio/field.js" });
        const { bytes,...levels } = report;
        const pcm = Buffer.from(bytes,"base64");
        if (pcm.length !== seconds*manifest.sampleRate*4) throw Error("Unexpected length");
        writeFileSync(resolve(path,label+".wav"),wav(pcm,manifest.sampleRate));
        manifest.results[label] = levels;
    }
    writeFileSync(resolve(path,"listening.json"),JSON.stringify(manifest,null,2)+"\n");
    log(manifest);
};
