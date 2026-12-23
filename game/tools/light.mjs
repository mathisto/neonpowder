// The game's light, in the same twenty-six views every time.
//
//   node tools/probe.mjs tools/light.mjs --size 960x540 --timeout 600
//
// OUT       folder for the pictures (default .scratch/light)
// HDR=1     also write each frame before exposure, as floats
// ONLY      comma-separated view names
// VARIANTS  JSON, [{ "name": "a", "S": { "exposure": 0.2 } }, ...]: each view is held
//           still and drawn once per variant, into OUT/<name>/
//
// Chance is seeded per view and time is stepped by hand, so two versions of the
// code draw the same moment. Next to the pictures goes linear.json: the radiance
// before exposure, by thirds of the frame, and tools/lightsheet.py puts two runs
// side by side with a histogram of each.
import { mkdirSync, writeFileSync } from "node:fs";

const OUT = process.env.OUT || ".scratch/light";
const ONLY = (process.env.ONLY || "").split(",").filter(Boolean);
const VARIANTS = JSON.parse(process.env.VARIANTS || '[{"name":"","S":{}}]');

export default async ({ page, run, log }) => {
    const want = (n) => !ONLY.length || ONLY.includes(n);
    const linear = {};
    await run(async () => {
        const g = SNOWFLOW, cam = { on: false, p: [0, 0, 0], t: [0, 0, 0], fov: 0.8 };
        window.view = cam;
        g.features.list.push({ name: "light", errors: 0, f: { camera() {
            if (!cam.on) return;
            const c = g.rig.camera, dx = cam.t[0] - cam.p[0], dy = cam.t[1] - cam.p[1], dz = cam.t[2] - cam.p[2];
            c.position.set(...cam.p);
            c.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
            c.fov = cam.fov;
        } } });
        document.head.insertAdjacentHTML("beforeend", "<style>body.bare > *:not(canvas):not(script) { visibility: hidden !important }</style>");
        window.H = (x, z) => g.terrain.heightAt(x, z);
        window.still = (i) => { i.brake = 1; };
        window.tuck = (i) => { i.tuck = 1; };
        /** Start a view: chance from the top, everyone away, by day or by night. */
        window.fresh = async (seed, { night = false, x = 0, z = 60, facing = 0, speed = 0, npcs = 0 } = {}) => {
            let s = seed >>> 0;
            Math.random = () => {
                s = (s + 0x6d2b79f5) >>> 0;
                let t = Math.imul(s ^ (s >>> 15), 1 | s);
                t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
                return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
            };
            cam.on = false;
            document.body.classList.add("bare");
            g.runs.quit?.();
            g.results.close?.();
            g.hound.setMode("off");
            g.night.setEnabled(false, true);
            Object.assign(g.S, window.fair ||= { fogDensity: g.S.fogDensity, snowfall: g.S.snowfall, windStrength: g.S.windStrength, sunElevation: g.S.sunElevation });
            g.night.setEnabled(night, true);
            g.night.amount = night ? 1 : 0;
            g.npcs.setCount(0);
            await put(x, z, { facing, speed });
            if (npcs) g.npcs.setCount(npcs);
        };
        window.put = async (x, z, o = {}) => {
            let there = false;
            g.placeRider(x, z, { facing: 0, speed: 0, ...o }).then(() => { there = true; });
            await g.ride(12, { each: () => there });
        };
        window.aim = (at, off, fov) => Object.assign(cam, { on: true, t: at, p: at.map((v, i) => v + off[i]), fov });
        window.rider = (up = 0) => { const p = g.character.position; return [p.x, p.y + up, p.z]; };
        /** A stand of trees near (x, z) with a rider's room on its shaded side. */
        window.stand = (x0, z0) => {
            const all = [];
            g.trees.forEachSolidNear(x0 - 150, z0 - 60, x0 + 150, z0 + 260, (x, z, r) => { if (r > 0.1) all.push([x, z]); });
            const near = (x, z, r) => all.filter((t) => Math.hypot(t[0] - x, t[1] - z) < r).length;
            return all.map((t) => [near(...t, 11), t]).sort((a, b) => b[0] - a[0] || a[1][1] - b[1][1])[0][1];
        };
    });

    /** Draw the moment as it stands, once per variant. */
    const shoot = async (name) => {
        for (const v of VARIANTS) {
            const px = await run(async (v) => {
                const g = SNOWFLOW, S = g.S, was = {};
                for (const k in v.S) { was[k] = S[k]; S[k] = v.S[k]; }
                for (const k in v.night || {}) if (g.night.enabled) { was[k] = S[k]; S[k] = v.night[k]; }
                S.freezeTime = true;
                g.sky._dirty = true;
                await g.ride(0.2, { render: true });
                await g.sky.solve();
                g.post.resetHistory();
                await g.ride(0.5, { render: true });
                const t = g.post.history[g.post._k], { width: w, height: h } = t.getSize();
                const raw = await t.readPixels();
                if (v.hdr) { let b = ""; const q = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength); for (let i = 0; i < q.length; i += 32768) b += String.fromCharCode(...q.subarray(i, i + 32768)); window.hdr = [w, h, btoa(b)]; }
                const half = raw instanceof Uint16Array;
                const f = (u) => { const e = (u >> 10) & 31, m = u & 1023; return (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24) * (u & 32768 ? -1 : 1); };
                const mean = (x0, x1, y0, y1) => {
                    const c = [0, 0, 0]; let n = 0;
                    for (let y = Math.floor(y0 * h); y < y1 * h; y += 3) for (let x = Math.floor(x0 * w); x < x1 * w; x += 3) {
                        for (let k = 0; k < 3; k++) { const u = raw[(y * w + x) * 4 + k]; c[k] += half ? f(u) : u; }
                        n++;
                    }
                    return c.map((q) => +(q / n).toFixed(4));
                };
                const out = { rows: {}, sun: g.sky.sunRadiance.asArray().map((q) => +q.toFixed(3)), bounce: g.sky.groundBounce.asArray().map((q) => +q.toFixed(3)) };
                // vUV runs bottom up, so row 0 is the bottom of the picture.
                for (const [k, a, b] of [["low", 0, 0.2], ["mid", 0.35, 0.5], ["horizon", 0.5, 0.65], ["high", 0.85, 1]]) {
                    out.rows[k] = [mean(0, 0.3, a, b), mean(0.35, 0.65, a, b), mean(0.7, 1, a, b)];
                }
                window.after = () => { for (const k in was) S[k] = was[k]; S.freezeTime = false; g.sky._dirty = true; };
                return out;
            }, { hdr: !!process.env.HDR, ...v });
            const dir = v.name ? `${OUT}/${v.name}` : OUT;
            mkdirSync(dir, { recursive: true });
            await page.screenshot({ path: `${dir}/${name}.png` });
            if (process.env.HDR) { const [w, h, b] = await run(() => window.hdr); writeFileSync(`${dir}/${name}.${w}x${h}.f16`, Buffer.from(b, "base64")); }
            (linear[v.name] ||= {})[name] = px;
            await run(() => window.after());
        }
        log(name);
    };

    const views = {
        async piste() {
            await run(async () => { await fresh(1, { x: 0, z: 60, speed: 14 }); document.body.classList.remove("bare"); await SNOWFLOW.ride(3.2, { drive: tuck }); });
        },
        async forest() {
            await run(async () => { await fresh(2); const [x, z] = stand(0, 60); await put(x + 4, z - 16, { speed: 9 }); await SNOWFLOW.ride(0.7, { drive: tuck }); });
        },
        async park() {
            await run(async () => {
                await fresh(3);
                const f = [...SNOWFLOW.park.featuresIn(-300, 60, 300, 700)].filter((k) => !k.pipe && !k.rail && k.H > 1.2).sort((a, b) => a.z - b.z)[0];
                await put(f.x - Math.sin(f.yaw) * 34, f.z - Math.cos(f.yaw) * 34, { facing: f.yaw, speed: 9 });
                await SNOWFLOW.ride(0.8, { drive: tuck });
            });
        },
        async lift() {
            await run(async () => {
                await fresh(4);
                const g = SNOWFLOW; let L = null;
                for (const j of [0, 1]) for (const k of [1, -1, 2, -2, 3, -3]) L ||= g.lifts._def(k, j);
                await put(L.x + 9, L.sites[2] - 18); await g.ride(1.5, { drive: still });
                const y = H(L.x, L.sites[2] - 4);
                aim([L.x, y + 6.4, L.sites[2] - 2], [7.5, -4.4, -13], 0.85);
                await g.ride(0.3, { drive: still });
            });
        },
        async pipenight() {
            await run(async () => {
                await fresh(5, { night: true });
                const f = [...SNOWFLOW.park.featuresIn(-900, 60, 900, 1400)].filter((k) => k.pipe).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
                await put(f.x, f.z + 22, { speed: 8 });
                await SNOWFLOW.ride(0.6, { drive: tuck });
            });
        },
        async jumpnight() {
            await run(async () => {
                await fresh(35, { night: true });
                const f = [...SNOWFLOW.park.featuresIn(-900, 60, 900, 1400)].filter((k) => k.line && k.n === 1 && !k.rail).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
                await put(f.x - Math.sin(f.yaw) * 28, f.z - Math.cos(f.yaw) * 28, { facing: f.yaw, speed: 8 });
                await SNOWFLOW.ride(0.6, { drive: tuck });
            });
        },
        async pipe() {
            await run(async () => {
                await fresh(5);
                const f = [...SNOWFLOW.park.featuresIn(-900, 60, 900, 1400)].filter((k) => k.pipe).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
                await put(f.x + 2, f.z + f.L * 0.4, { speed: 11 });
                await SNOWFLOW.ride(0.8, { drive: tuck });
            });
        },
        async sunny() {
            await run(async () => {
                await fresh(6); await SNOWFLOW.ride(1.5, { drive: still });
                aim(rider(1.0), [2.9, 0.5, 1.6], 0.62); await SNOWFLOW.ride(0.2, { drive: still });
            });
        },
        async cloth() {
            await run(async () => {
                await fresh(6, { facing: 5.5 }); await SNOWFLOW.ride(1.5, { drive: still });
                aim(rider(1.12), [1.5, 0.1, 0.5], 0.5); await SNOWFLOW.ride(0.2, { drive: still });
            });
        },
        async straight() {
            await run(async () => { await fresh(18, { x: 2, z: 90, speed: 16 }); await SNOWFLOW.ride(1.6, { drive: tuck }); });
        },
        async back() {
            await run(async () => {
                await fresh(6); await SNOWFLOW.ride(1.5, { drive: still });
                aim(rider(1.0), [-2.4, 0.7, -2.0], 0.62); await SNOWFLOW.ride(0.2, { drive: still });
            });
        },
        async shade() {
            await run(async () => {
                await fresh(7);
                const g = SNOWFLOW, [x, z] = stand(0, 60), s = g.sky.sunDir, l = Math.hypot(s.x, s.z);
                const dx = -s.x / l, dz = -s.z / l;
                await put(x + dx * 9, z + dz * 9); await g.ride(1.2, { drive: still });
                aim(rider(1.0), [dx * 3 + 1.4, 0.6, dz * 3 + 1.2], 0.62); await g.ride(0.2, { drive: still });
            });
        },
        async crowd() {
            await run(async () => {
                const g = SNOWFLOW;
                await fresh(8, { npcs: 14 });
                for (let i = 0; i < 30 && g.npcs.riders.length < 10; i++) await g.ride(0.5, { drive: (i) => { i.tuck = 0; } });
                await g.ride(2);
                const p = g.character.position, near = [...g.npcs.riders].map((r) => r.ch.position).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
                aim([near.x, near.y + 0.9, near.z], [2.6, 0.7, 3.0], 0.7); await g.ride(0.05);
            });
        },
        async cat() {
            await run(async () => {
                await fresh(9, { x: 6 }); await SNOWFLOW.ride(1, { drive: still });
                const c = SNOWFLOW.features.by.machines.catList.list.find((c) => c.ready).body.m;
                aim([c[12], c[13] + 1.4, c[14]], [7, 1.5, 6], 0.7); await SNOWFLOW.ride(0.1, { drive: still });
            });
        },
        async beast() { await beast(10, false); },
        async beastnight() { await beast(10, true); },
        async kill() {
            await run(async () => {
                const g = SNOWFLOW, h = g.hound, c = g.character, k = g.features.by.hunt.kill;
                await fresh(11, { speed: 12 }); await g.ride(1.5, { drive: tuck });
                h.setMode("always");
                h.surface({ pace: () => 1, escape: 0, lead: 1e9, points: 0, note: "" });
                const a = Math.atan2(c.velocity.x, c.velocity.z);
                Object.assign(h, { x: c.position.x - Math.sin(a) * 1.6, z: c.position.z - Math.cos(a) * 1.6, heading: a, speed: c.speed, state: "chase", _sink: 0, stagger: 0, lungeCd: 9, lunge: 0.4, _stateT: 5 });
                await g.ride(14, { each: () => k.on && k.t > 4.6 });
            });
        },
        async lamps() {
            await run(async () => {
                await fresh(12, { night: true });
                const f = [...SNOWFLOW.park.featuresIn(-300, 60, 300, 700)].filter((k) => !k.pipe && !k.rail && k.H > 1.2).sort((a, b) => a.z - b.z)[0];
                await put(f.x - Math.sin(f.yaw) * 30, f.z - Math.cos(f.yaw) * 30, { facing: f.yaw, speed: 9 });
                await SNOWFLOW.ride(0.8, { drive: tuck });
            });
        },
        async dark() {
            // A rider ten meters off, in the widest gap between lamps.
            await run(async () => {
                await fresh(13, { night: true });
                const g = SNOWFLOW, all = [];
                for (let z = 60; z <= 900; z += 180) { await put(0, z); await g.ride(0.1, { drive: still }); all.push(...[...g.night.pylons.values()].map((p) => [p.x, p.z])); }
                let best = [0];
                for (let x = -90; x <= 90; x += 5) for (let z = 60; z <= 900; z += 5) {
                    const d = Math.min(...all.map((p) => Math.hypot(p[0] - x, p[1] - z)));
                    if (d > best[0]) best = [d, x, z];
                }
                await put(best[1], best[2]); await g.ride(1.2, { drive: still });
                aim(rider(1.1), [-5, 3.4, -8.5], 0.55); await g.ride(0.2, { drive: still });
            });
        },
        async aurora() {
            await run(async () => { await fresh(14, { night: true }); const [x, z] = stand(0, 60); await put(x - 14, z - 18, { speed: 8 }); await SNOWFLOW.ride(1.0, { drive: tuck }); });
        },
        async kicker() { await kicker(20, false); },
        async kickernight() { await kicker(20, true); },
        async cabin() { await cabin(21, false); },
        async cabinnight() { await cabin(21, true); },
        async crowdnight() {
            // The rail jam's watchers, from beside the row that stands farthest from its floodlights.
            await run(async () => {
                const g = SNOWFLOW, by = g.features.by.rivals;
                await fresh(22);
                g.runs.start("jam"); await g.ride(1.2, { drive: still });
                const list = by.jamMode.stage.crowd.list, z = Math.min(...list.map((p) => p.z));
                const p = list.filter((p) => p.z < z + 9).sort((a, b) => b.x - a.x)[0];
                aim([p.x - 1, H(p.x, p.z) + 1.0, p.z + 1], [4.2, 0.9, -3.4], 0.85); await g.ride(0.1, { drive: still });
            });
        },
        async storm() {
            await run(async () => {
                const S = SNOWFLOW.S;
                await fresh(15); const [x, z] = stand(0, 60);
                Object.assign(S, { fogDensity: 0.028, snowfall: 1, windStrength: 2 });
                await put(x + 6, z - 26, { speed: 10 }); await SNOWFLOW.ride(1.2, { drive: tuck });
            });
        },
        async low() {
            await run(async () => { await fresh(16); SNOWFLOW.S.sunElevation = 4; await put(0, 160, { speed: 12 }); await SNOWFLOW.ride(1.5, { drive: tuck }); });
        },
        async results() {
            await run(async () => {
                const g = SNOWFLOW;
                await fresh(17, { speed: 12 }); document.body.classList.remove("bare");
                g.runs.start("score");
                await g.ride(2, { drive: (i, t) => { i.jumpHeld = t < 0.5; i.tuck = 1; } });
                g.runs.finish("Time"); await g.ride(0.3);
            });
        },
    };
    const kicker = (seed, night) => run(async ([seed, night]) => {
        const g = SNOWFLOW;
        await fresh(seed, { night });
        const f = [...g.park.featuresIn(-300, 60, 300, 700)].filter((k) => !k.pipe && !k.rail && !k.runout && k.H > 1.2).sort((a, b) => a.z - b.z)[0];
        const at = (u, v) => [f.x + u * f.dx + v * f.dz, f.z + u * f.dz - v * f.dx];
        await put(...at(-14, 9)); await g.ride(1.2, { drive: still });
        const [x, z] = at(f.L - 1.2, 0), [ox, oz] = at(-4, 7);
        aim([x, H(x, z) - 0.6, z], [ox - f.x, 1.6, oz - f.z], 0.75); await g.ride(0.1, { drive: still });
    }, [seed, night]);
    const cabin = (seed, night) => run(async ([seed, night]) => {
        const g = SNOWFLOW, { gondolaAt } = await import("/src/features/machines/place.js");
        await fresh(seed, { night });
        const G = [2, -2, 3, -3].map((k) => gondolaAt(k, 0, g.park)).find(Boolean);
        await put(G.x, 640); await g.ride(1.5, { drive: still });
        const m = g.features.by.machines.gondolas.cabins.filter((c) => !c.turning).sort((a, b) => Math.abs(a.body.m[14] - 650) - Math.abs(b.body.m[14] - 650))[0].body.m;
        const see = () => aim([m[12], m[13] - 1.4, m[14]], [2.9, 0.3, 1.4], 0.8);
        see(); await g.ride(0.1, { drive: still }); see();
    }, [seed, night]);
    const beast = (seed, night) => run(async ([seed, night]) => {
        const g = SNOWFLOW, h = g.hound;
        await fresh(seed, { night });
        h.setMode("always"); h.surface();
        await g.ride(3.2, { drive: tuck });
        const y = () => H(h.x, h.z) + 1.1;
        await g.ride(0.3, { drive: tuck, each: () => aim([h.x, y(), h.z], [4.6, 0.6, 4.2], 0.65) });
    }, [seed, night]);

    for (const [name, set] of Object.entries(views)) {
        if (!want(name)) continue;
        await set();
        await shoot(name);
    }
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/linear.json`, JSON.stringify(linear, null, 1));
    return "done";
};
