// The three landmarks, ridden for real:
//
//   node tools/probe.mjs tools/checks/landmarks.mjs
//
// The big jump (air, distance, ground known ahead of the flight), the pond (a
// fast rider crosses, a slow one sinks and gets going again) and the tunnel
// whale (through at floor level, camera under the roof). Throws on a failure.

export default async ({ run, log }) => {
    await run(async () => {
        const G = SNOWFLOW, L = G.features.by.landmarks, ch = G.character;
        G.npcs.setCount(0);
        G.hound.setEnabled(false);
        const { landmarksIn } = await import("/src/world/reserve.js");
        const sites = {};
        for (const s of landmarksIn(0, 400, 40, 2500)) sites[s.kind] ??= s;
        /** Ride landmark `kind` from u meters below its top at v m/s; returns its events and what `each` noted. */
        window.lmTrip = async (kind, { u, v, fps = 60, tuck = 0, T = 20, note = () => {} }) => {
            const s = sites[kind], out = { events: [] };
            const placed = G.placeRider(s.x, s.z0 + u, { speed: 0 });
            await G.ride(1.6, { drive: () => ch.velocity.set(0, 0, 0) });
            await placed;
            ch.position.set(s.x, G.terrain.heightAt(s.x, s.z0 + u), s.z0 + u);
            ch.velocity.set(0, 0, v);
            ch.facing = 0;
            await G.ride(T, {
                fps, drive: (I) => { I.tuck = tuck; },
                each: () => {
                    out.events.push(...L.events.filter((e) => e.kind !== "seen").map((e) => ({ ...e })));
                    note(out, L, ch, s);
                    return ch.position.z > s.z0 + s.len;
                },
            });
            out.u = ch.position.z - s.z0;
            out.speed = ch.speed;
            return out;
        };
    });
    const fail = [];
    const want = (ok, what, got) => {
        log(`${ok ? "ok  " : "FAIL"} ${what}: ${got}`);
        if (!ok) fail.push(what);
    };

    for (const [fps, tuck, lo, hi] of [[30, 0, 6, 8], [60, 1, 7.4, 9]]) {
        const r = await run((o) => lmTrip("jump", {
            ...o, u: 40, v: 20, T: 26,
            note: (out, L, ch) => {
                if (!L.jump.flight) return;
                if (!SNOWFLOW.terrain.heightfield.covers(ch.position.x, ch.position.z + 200)) out.blind = true;
            },
        }), { fps, tuck });
        const e = r.events.find((q) => q.kind === "jump");
        want(e && e.air > lo && e.air < hi && e.grade !== "bail", `jump at ${fps} fps${tuck ? ", tucked" : ""}`,
            e ? `${e.air.toFixed(1)} s, ${e.dist.toFixed(0)} m, ${e.grade}` : "no flight");
        want(!r.blind, "ground known 200 m ahead of the flight", !r.blind);
    }

    const cross = await run(() => lmTrip("pond", { u: 112, v: 29 }));
    const skim = cross.events.find((q) => q.kind === "pond");
    want(skim?.length > 45, "pond crossed at speed", skim ? skim.length.toFixed(0) + " m of water" : JSON.stringify(cross.events));
    const sink = await run(() => lmTrip("pond", { u: 128, v: 10, T: 28 }));
    want(sink.events.some((q) => q.kind === "sink"), "pond swallows a slow rider", JSON.stringify(sink.events));
    want(sink.u > 250, "and the rider gets away from the shore", `${sink.u.toFixed(0)} m down, ${sink.speed.toFixed(1)} m/s`);

    const bore = await run(() => lmTrip("tunnel", {
        u: 40, v: 22, T: 14,
        note: (out, L, ch) => {
            const t = L.floors.inside.get(ch);
            if (!t) return;
            const c = SNOWFLOW.rig.camera.position, u = c.z - t.z;
            out.high = Math.max(out.high ?? -9, ch.position.y - (t.y + t.slope * (ch.position.z - t.z)));
            if (Math.abs(u) < 31) out.cam = Math.max(out.cam ?? -9, c.y - (t.y + t.slope * u));
        },
    }));
    want(bore.events.some((q) => q.kind === "tunnel"), "tunnel ridden through", JSON.stringify(bore.events));
    want(bore.high < 0.3, "rider stays on the tunnel's floor", bore.high?.toFixed(2) + " m over it");
    want(bore.cam < 4, "camera stays under the roof", bore.cam?.toFixed(2) + " m over the floor, roof at 4.2");
    if (fail.length) throw new Error("landmarks: " + fail.join("; "));
};
