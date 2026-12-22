// Every mode, started, restarted, finished and quit in one sitting, with settings an older version saved.
// On the daily mountain, since the daily run loads that page from any other.
//   node tools/probe.mjs tools/checks/modes.mjs --url "?go=daily"
export default async ({ page, run }) => {
    await run(() => localStorage.setItem("neonpowder.options.v1", JSON.stringify({ hound: "on", riders: 18, snow: 1, quality: "high", runSeconds: 60, gone: { a: 1 } })));
    await page.reload();
    await page.waitForFunction(() => globalThis.SNOWFLOW?.ride && SNOWFLOW.features?.list.length, null, { timeout: 120000 });
    // Memory after a full collection, so what is counted is what is held.
    const cdp = await page.context().newCDPSession(page);
    const held = async () => {
        await cdp.send("HeapProfiler.collectGarbage");
        return Math.round((await cdp.send("Runtime.getHeapUsage")).usedSize / 1e5) / 10;
    };
    const lap = () => run(async () => {
        const g = SNOWFLOW, { runs, scene } = g, out = { menu: g.menu.opts.hound, mode: g.hound.mode, rounds: [], stuck: [] };
        const drive = { drive: (i, t) => { i.tuck = 1; i.moveX = Math.sin(t * 0.7) * 0.3; i.jumpHeld = t % 3 < 1; } };
        const settle = async (what) => {
            g.results.close();
            await g.ride(1);
            const ch = g.character;
            const p = [ch.position.x, ch.position.y, ch.position.z, ch.velocity.x, ch.velocity.z];
            if (runs.state !== "free" || ch.captor || g.timeScale !== 1 || p.some((v) => !Number.isFinite(v))) {
                out.stuck.push([what, runs.state, !!ch.captor, g.timeScale, p.map((v) => Math.round(v))]);
            }
        };
        const ids = ["score", "daily", "hunt", "avalanche", "race", "jam", "tag", "potato"];
        {
            for (const id of ids) {
                runs.start(id);
                if (runs.mode.id !== id) { out.stuck.push([id, "did not start", runs.mode.id]); continue; }
                await g.ride(6, drive);
                runs.start(id);
                await g.ride(3, drive);
                runs.finish("", { bank: true });
                await g.ride(0.5);
                await settle(id + " finished");
                runs.start(id);
                await g.ride(2, drive);
                runs.quit();
                await settle(id + " quit");
            }
            out.rounds.push({ meshes: scene.meshes.length, materials: scene.materials.length, textures: scene.textures.length,
                dom: document.querySelectorAll("*").length, riders: g.npcs.riders.length });
        }
        out.errors = g.features.list.filter((e) => e.errors).map((e) => e.name);
        return out;
    });
    const r = await lap(), heap = [await held()];
    for (let i = 0; i < 2; i++) {
        const n = await lap();
        heap.push(await held());
        r.rounds.push(...n.rounds);
        r.stuck.push(...n.stuck);
        r.errors.push(...n.errors);
    }
    r.heap = heap;
    const bad = [], [a, , b] = r.rounds;
    if (heap[2] - heap[1] > 12) bad.push("memory grew, MB: " + heap);
    if (r.menu !== "timed" || r.mode !== "timed") bad.push(`old "on" became ${r.menu}/${r.mode}`);
    if (r.stuck.length) bad.push("stuck: " + JSON.stringify(r.stuck));
    if (r.errors.length) bad.push("threw: " + r.errors);
    for (const k of ["meshes", "materials", "textures"]) if (b[k] > a[k] + 4) bad.push(`${k} grew from ${a[k]} to ${b[k]}`);
    if (b.dom > a.dom + 40) bad.push(`page grew from ${a.dom} to ${b.dom}`);
    if (bad.length) throw new Error(bad.join("\n") + "\n" + JSON.stringify(r));
    return r;
};
