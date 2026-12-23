// Replays: a big jump is kept and offered, played from the film cameras with
// the rider in the picture and the lens clear of the snow, made into a video
// that decodes, and the ride picks up exactly where it was. Then a marked
// moment from the results screen, and the check that turns it all off.
//   npm run probe -- tools/checks/clips.mjs
export default async ({ run, log }) => {
    const r = await run(async () => {
        const g = SNOWFLOW, c = g.features.by.clips, ch = g.character;
        const fail = (m) => { throw new Error(m); };
        const press = () => {
            window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyV" }));
            window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyV" }));
        };
        const V = (p) => [p.x, p.y, p.z];
        const sum = (a) => {
            const u = new Uint32Array(a.buffer, a.byteOffset, a.length);
            let h = 2166136261;
            for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619);
            return h >>> 0;
        };
        /** Everything about the ride that a replay must put back, as numbers. */
        const state = () => {
            const o = {};
            for (const [n, s] of [["rider", ch], ["rig", g.rig]]) {
                for (const k of Object.keys(s)) if (["number", "boolean", "string"].includes(typeof s[k])) o[n + "." + k] = s[k];
            }
            const cam = g.rig.camera;
            Object.assign(o, {
                position: V(ch.position), velocity: V(ch.velocity), chain: JSON.stringify(g.tricks.chain), score: g.tricks.score,
                clock: [g.runs.state, g.runs.left, g.runs.elapsed], camera: [V(cam.position), V(cam.rotation), cam.fov],
                skin: sum(g.figure.figure.skin), spray: [sum(g.spray.pos), sum(g.spray.vel), sum(g.spray.age)],
                clods: g.clods ? [sum(g.clods.anchors.data), g.clods.anchors.time, g.clods.anchors.emitted, g.clods.mesh.isVisible] : null,
                riders: g.npcs.riders.map((n) => V(n.ch.position)), lifts: g.lifts.time, trees: g.trees._time,
            });
            g.figure.panels.forEach((p, i) => { o["cloth" + i] = [sum(p.pos), sum(p.prev)]; });
            return o;
        };
        const until = async (stage, limit) => {
            for (let n = 0; c.stage !== stage; n++) {
                if (n > limit) fail(`stuck in "${c.stage}" waiting for "${stage}"`);
                await g.ride(1 / 60, { render: true });
            }
        };

        g.hound.setMode("off");
        g.tricks.records = {};
        await g.ride(2, { drive: (i) => { i.tuck = 1; } });
        // One long clean air, whatever the snow does here.
        ch.launchFrom("kicker", ch.velocity.x, 11, ch.velocity.z);
        let landed = 0;
        await g.ride(9, {
            drive: (i) => { i.tuck = ch.grounded ? 0.4 : 0; i.grab = !ch.grounded && ch.vy > -4 ? 1 : 0; },
            each: (t) => { if (!landed && t > 0.5 && ch.grounded) landed = t; return landed && t > landed + 2.8; },
        });
        if (!c.best) fail("no clip was kept");
        if (!(c._promptT > 0)) fail("no prompt, at weight " + c.best.info.weight);
        const kept = c.best.info.title;

        const a = state();
        press();
        await until("film", 400);
        let frames = 0, seen = 0, low = 9;
        while (frames < 1500) {
            await g.ride(1 / 60, { render: true });
            if (c.stage !== "film") break;
            frames++;
            const f = c._cam, q = g.rig.camera.rotation;
            const dx = f.tx - f.x, dy = f.ty - f.y, dz = f.tz - f.z, tan = Math.tan(f.fov / 2);
            const yaw = Math.atan2(dx, dz) - q.y, pitch = Math.atan2(dy, Math.hypot(dx, dz)) + q.x;
            if (Math.abs(Math.tan(yaw)) < tan * (c._rect.w / c._rect.h) * 0.8 && Math.abs(Math.tan(pitch)) < tan * 0.8) seen++;
            low = Math.min(low, f.y - g.terrain.heightAt(f.x, f.z));
        }
        if (!c.playing) fail("playing is not set");
        if (seen < frames * 0.98) fail(`the rider was in ${seen} of ${frames} frames`);
        if (low < 0.3) fail(`the lens came within ${low.toFixed(2)} m of the snow`);

        const file = { name: "none: this browser has no encoder" };
        if (c._ready) {
            for (let n = 0; !c.file && n < 400; n++) {
                await g.ride(1 / 60);
                await new Promise((k) => setTimeout(k, 15));
            }
            if (!c.file) fail("no video: " + c.statusEl.textContent);
            const el = document.createElement("video");
            el.muted = true;
            el.src = URL.createObjectURL(c.file.blob);
            await new Promise((ok, no) => {
                el.onloadeddata = ok;
                el.onerror = () => no(new Error("the video does not load: " + el.error?.message));
            });
            Object.assign(file, {
                name: c.file.name, codec: c.file.codec, seconds: el.duration, size: [el.videoWidth, el.videoHeight],
                mb: +(c.file.blob.size / 1e6).toFixed(1), dropped: c.file.dropped,
            });
            if (Math.abs(el.duration - c.file.seconds) > 0.1) fail(`the video says ${el.duration} s, not ${c.file.seconds}`);
            const seeked = new Promise((ok) => { el.onseeked = ok; });
            el.currentTime = el.duration / 2;
            await seeked;
            const x = new OffscreenCanvas(64, 36).getContext("2d");
            x.drawImage(el, 0, 0, 64, 36);
            const d = x.getImageData(0, 0, 64, 36).data;
            let lit = 0;
            for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) lit++;
            if (lit < 200) fail("the middle of the video is black");
            // Cancel outstanding range reads before revoking the blob.
            const url = el.src;
            el.removeAttribute("src");
            el.load();
            URL.revokeObjectURL(url);
        }

        press();
        if (!c._want) fail("the replay panel lost its bound save shortcut");
        c._want = false; // Check the shortcut without initiating a download.
        c.backBtn.click();
        // The step that lets go of the world also moves it, so read the state
        // there, before the rider does.
        let after = null;
        const done = c._done;
        c._done = function () { delete c._done; done.call(c); after = state(); };
        await until("", 800);
        const changed = Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(after[k]));
        if (changed.length) fail("not the same after the replay: " + changed.join(", "));

        // A marked moment, from the results screen and back to it.
        g.runs.start("score");
        await g.ride(1 / 60);
        await g.ride(1 / 60);
        if (c.best) fail("a new run kept the old best");
        c.mark("Marked", 1.1, { kind: "gap", points: "+1" });
        await g.ride(1, { drive: (i) => { i.tuck = 1; } });
        c.mark("Eaten by the Drifthound", 2.5, { kind: "kill" });
        g.runs.finish("Check");
        await g.ride(0.2);
        if (c.best?.info.title !== "Marked") fail("the marked moment is not the best of the run");
        if (!g.results.isOpen || c.bestBtn.hidden) fail("no button on the results screen");
        press(); // The results dialog must retain the bound replay shortcut.
        await until("film", 400);
        if (g.results.isOpen) fail("the results cover the replay");
        press();
        await until("", 700);
        if (!g.results.isOpen) fail("the results did not come back");
        g.results.close();

        c._enable(false);
        press();
        await g.ride(0.1);
        const off = !c.playing && c.bestBtn.hidden;
        c._enable(true);
        if (!off) fail("turned off, it still played");
        const bad = g.features.list.filter((e) => e.errors).map((e) => e.name);
        if (bad.length) fail("errors in " + bad.join(", "));
        return { kept, frames, low: +low.toFixed(2), file, ms: +c.recorder.ms.toFixed(3), mb: +(c.bytes / 1e6).toFixed(1) };
    });
    log(JSON.stringify(r));
    return r;
};
