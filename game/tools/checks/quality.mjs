// Weather and paired spectator poses, using the actual warmed renderer.
export default async ({ run, log }) => {
    const report = await run(async () => {
        const g = SNOWFLOW;
        await g.ride(.1, { render: true });
        const rendered = await g.post.history[g.post._k].readPixels();
        mustRendered(rendered);
        function mustRendered(data) {
            if (!data?.some((v, i) => i % 4 === 3 && Math.abs(v) > 0)) throw new Error("quality: no scene depth reached temporal output");
        }
        const { sampleWeather } = await import("/src/core/weather.js");
        const must = (ok, message) => { if (!ok) throw new Error("quality: " + message); };
        const reads = g.sky.shLut.readPixels;
        let readbacks = 0;
        g.sky.shLut.readPixels = function (...args) { readbacks++; return reads.apply(this, args); };
        const clearSH = new Float32Array(g.sky.shSky);
        const samples = [];
        try {
            for (const [z, snow] of [[60, .18], [1100, .18], [1500, .18], [60, 1], [1500, 0]]) {
                sampleWeather(g.weather, 0, z, snow, 7);
                g.sky.update();
                g.sky.render(g.rig, g.lifts.time);
                must([...g.sky.sh].every(Number.isFinite), "weather SH is finite");
                samples.push({ z, snow, storm: g.weather.storm, sun: g.sky.sunRadiance.r });
            }
            must(samples[0].storm === 0 && samples[2].storm > .9 && samples[3].storm === 1 && samples[4].storm === 0, "clear/front/storm/off states");
            must(samples[2].sun < samples[0].sun * .2, "storm dims direct sun");
            must(readbacks === 0, "spatial weather must not read back the atmosphere");
            must(clearSH.every((v, i) => v === g.sky.shSky[i]), "weather leaves baked sky coefficients intact");
        } finally {
            g.sky.shLut.readPixels = reads;
            sampleWeather(g.weather, g.character.position.x, g.character.position.z, g.S.snowfall);
        }
        g.runs.start("jam");
        await g.ride(2, { render: true });
        const rows = g.features.by.rivals.jamMode.stage.crowd;
        must(rows.list.some(p => p.gesture?.mode === 1), "jam has clapping paired poses");
        must(rows.list.some(p => p.gesture?.mode === 2), "jam has cheering paired poses");
        for (const { m, skin } of rows.hardware._meshes) {
            if (!skin) continue;
            const p = m.getVerticesData("position"), d = m.getVerticesData("gesture");
            must(p && d && p.length / 3 === d.length / 4, "paired pose streams match geometry");
            must(d.every(Number.isFinite), "paired deltas are finite");
            const attributes = [...m.material.options.attributes, "world0", "world1", "world2", "world3"];
            const buffers = new Set(attributes.map(name => m.getVertexBuffer(name)?.getBuffer()).filter(Boolean));
            must(buffers.size <= (g.engine._device?.limits.maxVertexBuffers || 8), "people stay within the device vertex-buffer limit");
        }
        const energy = g.lifts.people.energy;
        const spectators = rows.list.length;
        g.runs.quit();
        await g.ride(.1, { render: true });
        must(g.lifts.people.energy === 0, "leaving the jam clears crowd energy");
        return { samples, weatherReadbacks: readbacks, spectators, activeEnergy: energy };
    });
    log("quality passed");
    return report;
};
