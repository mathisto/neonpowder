// Hidden functional check only. Readbacks deliberately synchronize the GPU.
// node tools/probe.mjs tools/checks/snowbed.mjs --full --size 1920x1080
export default async ({ run }) => {
    const result = await run(async () => {
        const { cutTrack } = await import("/src/terrain/contact.js");
        const g = SNOWFLOW, f = g.terrain.deform, pack = f.snowpack;
        pack.enabled = true;
        pack.reset();
        f._brushCount = 0;
        const step = async (z, dt = 1 / 60) => {
            pack.follow(0, z);
            g.engine.beginFrame();
            const tex = f.update(dt, { x: 0, z });
            g.engine.endFrame();
            const pixel = async (x) => {
                const i = Math.floor(x / f.texel);
                const p = await tex.readPixels(0, 0, null, true, false, i, 0, 1, 1);
                return Array.from(p).slice(0, 3);
            };
            return {
                core: await pixel(0), shoulder: await pixel(1),
                cpu: pack.packed(0, 0), berm: pack.height(1, 0),
            };
        };
        // Clear the old window, then mark an empty patch at its centre.
        await step(110);
        const clear = await step(0);
        const depth = cutTrack(f, 0, -1.5, 0, 1.5, -1.1, 0, 0, false, 1, 1, false, false, pack, pack.history);
        const fresh = await step(0);
        const settled = await step(0, 0.3);
        // The same texture addresses now represent a patch 80 m downhill.
        const away = await step(54);
        const back = await step(0);
        return { res: f.res, depth, clear, fresh, settled, away, back };
    });
    const { depth, clear, fresh, settled, away, back } = result;
    const check = (test, reason) => {
        if (!test) throw new Error(reason + " " + JSON.stringify(result));
    };
    for (const p of [clear, away]) {
        check([...p.core, ...p.shoulder, p.cpu, p.berm].every(x => x === 0), "ghost at wrapped address");
    }
    check(fresh.cpu === 0, "fresh endcap assisted its own board");
    for (const p of [settled, back]) {
        check(depth > 0 && Math.abs(p.core[0] - depth) < 0.002, "GPU groove depth");
        check(p.cpu > 0.6 && Math.abs(p.core[2] - p.cpu) < 0.01, "GPU and CPU compression");
        check(p.berm > 0.01 && p.shoulder[1] > 0.01, "missing displaced shoulder");
    }
    check(Math.abs(back.shoulder[1] - settled.shoulder[1]) < 0.002, "ridge changed after return");
    return result;
};
