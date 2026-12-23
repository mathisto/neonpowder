export default async ({ run, log }) => {
    log(await run(async () => {
        const g = SNOWFLOW, s = g.sfx;
        g.music.enabled = false;
        s._start();
        const f = s.field;
        const results = await f.ready;
        if (results.length !== 22 || results.some(r => r.status !== "fulfilled")) throw Error("field decode failed");
        const bytes = Object.values(f.buffers).reduce((n,b) => n + b.numberOfChannels * b.length * 4, 0);
        if (bytes > 16 * 1024 * 1024 * s.ctx.sampleRate / 48000 || Object.keys(f.voices).length !== 5) throw Error("field budget");
        for (const name of ["wake", "rail", "slab", "gun", "diesel", "rotor"]) {
            f.nearby(name, 0.1, 1);
            if (!f.voices[name]) throw Error(name);
            f.nearby(name, 0, 1);
            if (f.voices[name]) throw Error("leaked " + name);
        }
        await g.ride(1, {drive(i) { i.tuck = 1; }});
        if (s.ctx.state !== "running" || !f.scan) throw Error("field mix inactive");
        for (const name of ["soft","firm","splat","crust","fall","strap","steel","cheer","splash","brush","bubbles"]) f.hit(name, 0.05);
        if (f.active !== 8) throw Error("one shot limit");
        return { bytes, decoded: Object.keys(f.buffers).length, active: f.active };
    }));
};
