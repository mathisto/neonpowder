/**
 * The goals: three are always open, one easy, one hard and one odd.
 *
 * A goal counts up from `s.v` to `s.n` through the handlers it has:
 *   air(c, s)     a landing (the description in air.js), also onto a rail
 *   rail(r, s)    the end of a grind: { style, distance }
 *   press(p, s)   the end of a manual: { end, time }
 *   event(ev, s)  one of the trick system's events of this frame
 *   gap(g, s)     a named gap landed: { gap, isNew }
 *   tick(dt, s, f)  every frame of riding; `f` is { game, ch, runs, tricks, speed }
 *   run(ev, s)    the end of a run (the `runEnd` event)
 * `s.m` is a scratch object. `within: "chain"` starts over when the chain
 * closes, `within: "run"` when a run starts, and counts only during one.
 *
 * `n` is [first set, added per set, most]; leave it out for something done
 * once. `from` and `until` limit the sets a goal is drawn in. `needs(game)`
 * keeps out goals about something that is off or not in this build. Goals of
 * the same `fam` never share a set.
 */

import { RANKS } from "../../character/tricks.js";
import { MODES } from "../../game/runs.js";

const NUM = (v) => Math.floor(v).toLocaleString("en-US");
const s1 = (n, one, many = one + "s") => (n === 1 ? one : `${n} ${many}`);
const A = (n, one, many = one + "s") => (n === 1 ? (/^[aeiou]/.test(one) ? "an " : "a ") + one : `${n} ${many}`);
const best = (s, v) => { if (v > s.v) s.v = v; };
const M = (v) => NUM(v) + " m";
const SEC = (v) => (Math.floor(v * 10) / 10).toFixed(1) + " s";

/** Another feature, when it is in this build and exposes something. */
const feature = (game, name) => {
    const f = game.features?.by?.[name];
    return f && Object.keys(f).length ? f : null;
};
/** Is boost burning? The field is the boost feature's own, so ask for the likely ones. */
const boosting = (b) => {
    for (const k of ["burning", "active", "boosting", "on"]) if (typeof b[k] === "boolean") return b[k];
    return null;
};
const modeLike = (re) => [...MODES.values()].find((m) => re.test(m.id) || re.test(m.name));
const fights = (g) => !!g.combat && g.combat.mode !== "off";
const hound = (g) => !!g.hound?.enabled;
const trickNames = (ev) => (ev.kind === "land" && !ev.extra
    ? ev.name.split(" + ").filter((x) => x !== "Straight Air" && !x.startsWith("Over ")) : []);

export const GOALS = [
    { id: "mill-banks", tier: "hard", fam: "creek", needs: g => !!g.course,
        text: () => "Jump both creek lips and finish clean",
        run: (ev, s, frame) => { if (ev.mode.id === "mill" && frame.runs.stats.millBanks) s.v = 1; } },
    // ------------------------------------------------------------------ easy
    { id: "trees", tier: "easy", fam: "tree", n: [3, 2, 25], text: (n) => `Fly over ${A(n, "tree")}`,
        air: (c, s) => { s.v += c.n.tree; } },
    { id: "riders", tier: "easy", fam: "rider", n: [2, 1, 12], text: (n) => `Fly over ${A(n, "rider")}`,
        air: (c, s) => { s.v += c.n.rider; } },
    { id: "clears", tier: "easy", fam: "clear", n: [3, 2, 25], text: (n) => `Clear ${s1(n, "one thing", "things")} in the air`,
        air: (c, s) => { s.v += c.total; } },
    { id: "tricks", tier: "easy", fam: "trick", n: [8, 4, 60], text: (n) => `Land ${n} tricks`,
        event: (ev, s) => { s.v += trickNames(ev).length; } },
    { id: "grabs", tier: "easy", fam: "grab", n: [3, 2, 30], text: (n) => `Land ${n} grabs`,
        air: (c, s) => { s.v += c.grabs; } },
    { id: "backflips", tier: "easy", fam: "flip", n: [2, 1, 15], text: (n) => `Land ${A(n, "backflip")}`,
        air: (c, s) => { for (const p of c.report.parts || []) s.v += Math.max(0, p.flips); } },
    { id: "frontflips", tier: "easy", fam: "flip", n: [2, 1, 15], text: (n) => `Land ${A(n, "frontflip")}`,
        air: (c, s) => { for (const p of c.report.parts || []) s.v += Math.max(0, -p.flips); } },
    { id: "spins", tier: "easy", fam: "spin", n: [3, 2, 25], text: (n) => `Land ${n} spins of 360° or more`,
        air: (c, s) => { for (const p of c.report.parts || []) if (Math.abs(p.spin) >= 360) s.v++; } },
    { id: "rails", tier: "easy", fam: "rail", n: [2, 1, 15], text: (n) => `Grind ${A(n, "rail")}`,
        rail: (r, s) => { if (r.distance > 2) s.v++; } },
    { id: "rail-meters", tier: "easy", fam: "rail", n: [30, 20, 300], fmt: M, text: (n) => `Grind ${n} m of rail`,
        rail: (r, s) => { s.v += r.distance; } },
    { id: "gates", tier: "easy", fam: "gate", n: [8, 4, 60], text: (n) => `Pass ${n} gates`,
        event: (ev, s) => { if (ev.kind === "gate") s.v++; } },
    { id: "manuals", tier: "easy", fam: "manual", n: [4, 2, 30], fmt: SEC, text: (n) => `Hold manuals for ${n} seconds in all`,
        press: (p, s) => { if (!p.washout) s.v += p.time; } },
    { id: "pops", tier: "easy", fam: "pop", n: [1, 1, 12], text: (n) => `Get ${A(n, "perfect pop")} off a kicker`,
        event: (ev, s) => { if (ev.kind === "perfect") s.v++; } },
    { id: "ride", tier: "easy", fam: "ride", n: [1500, 500, 10000], fmt: M, text: (n) => `Ride ${NUM(n)} m down the hill`,
        tick: (dt, s, f) => { if (f.ch.grounded) s.v += f.speed * dt; } },
    { id: "knockdowns", tier: "easy", fam: "fight", n: [1, 1, 12], needs: fights, text: (n) => `Knock down ${A(n, "rider")}`,
        event: (ev, s) => { if (ev.kind === "knockdown") s.v++; } },
    { id: "speed", tier: "easy", fam: "speed", n: [100, 5, 135], fmt: (v) => `${NUM(v)} km/h`, text: (n) => `Reach ${n} km/h`,
        tick: (dt, s, f) => { if (f.ch.grounded) best(s, f.speed * 3.6); } },
    { id: "bank", tier: "easy", fam: "chain", n: [3, 1, 6], text: (n) => `Bank a chain of ${n} tricks`,
        tick: (dt, s, f) => { s.v = f.tricks.chain ? Math.min(s.n - 1, f.tricks.chain.moves.length) : 0; },
        event: (ev, s) => { if (ev.kind === "bank" && ev.count >= s.n) s.v = s.n; } },
    { id: "hang", tier: "easy", fam: "air", n: [15, 5, 90], fmt: (v) => `${NUM(v)} s`, text: (n) => `Spend ${n} seconds in the air`,
        air: (c, s) => { s.v += c.airTime; } },
    { id: "long-air", tier: "easy", fam: "air", n: [40, 5, 75], fmt: M, text: (n) => `Fly ${n} m in one air`,
        air: (c, s) => { best(s, c.distance); } },
    { id: "gap-any", tier: "easy", fam: "gap", n: [1, 1, 10], text: (n) => `Land ${A(n, "named gap")}`,
        gap: (g, s) => { s.v++; } },
    { id: "boost", tier: "easy", fam: "boost", n: [3, 1, 20], fmt: SEC, text: (n) => `Burn boost for ${n} seconds`,
        needs: (g) => { const b = feature(g, "boost"); return !!b && boosting(b) !== null; },
        tick: (dt, s, f) => { if (boosting(f.game.features.by.boost)) s.v += dt; } },

    // ------------------------------------------------------------------ hard
    { id: "tower-flip", tier: "hard", fam: "tower", until: 8, text: () => "Backflip over a lift tower",
        air: (c, s) => { if (c.n.tower && c.back) s.v = 1; } },
    { id: "tower-spin", tier: "hard", fam: "tower", from: 2, n: [540, 60, 1080], step: 180, fmt: (v) => `${v}°`,
        text: (n) => `Spin a ${n} over a lift tower`, air: (c, s) => { if (c.n.tower) best(s, c.spin); } },
    { id: "towers-two", tier: "hard", fam: "tower", from: 4, text: () => "Fly over two lift towers in one air",
        air: (c, s) => { if (c.n.tower + c.n.terminal > 1) s.v = 1; } },
    { id: "lift-trick", tier: "hard", fam: "lift", until: 6, text: () => "Land a trick across a chairlift, over both ropes",
        air: (c, s) => { if (c.n.lift && c.tricked) s.v = 1; } },
    { id: "cables", tier: "hard", fam: "cable", within: "chain", n: [2, 0.5, 5], text: (n) => `Grind ${n} lift ropes in one chain`,
        rail: (r, s) => { if (r.style.startsWith("Cable")) s.v++; } },
    { id: "light", tier: "hard", fam: "light", n: [1, 0.5, 4], text: (n) => `Fly over ${A(n, "light tower")} at night`,
        air: (c, s) => { s.v += c.n.light; } },
    { id: "chain-long", tier: "hard", fam: "chain", n: [5, 1, 16], text: (n) => `Bank a chain of ${n} tricks`,
        tick: (dt, s, f) => { s.v = f.tricks.chain ? Math.min(s.n - 1, f.tricks.chain.moves.length) : 0; },
        event: (ev, s) => { if (ev.kind === "bank" && ev.count >= s.n) s.v = s.n; } },
    { id: "chain-points", tier: "hard", fam: "chain", n: [10000, 5000, 150000], fmt: NUM, text: (n) => `Bank a chain worth ${NUM(n)}`,
        event: (ev, s) => { if (ev.kind === "bank") best(s, ev.points); } },
    { id: "rank", tier: "hard", fam: "rank", n: [3, 0.4, 5], hide: true, text: (n) => `Raise your style to ${RANKS[n].name}`,
        tick: (dt, s, f) => { best(s, f.tricks.rank); } },
    { id: "streak", tier: "hard", fam: "gate", n: [8, 2, 40], text: (n) => `Pass ${n} gates in a row`,
        tick: (dt, s, f) => { s.v = Math.min(s.n, f.tricks.gateStreak); } },
    { id: "clean-course", tier: "hard", fam: "gate", n: [1, 0.5, 5], text: (n) => `Ride ${A(n, "gate course")} without a miss`,
        event: (ev, s) => { if (ev.kind === "land" && /^Slalom \d+ gates$/.test(ev.name)) s.v++; } },
    { id: "big-spin", tier: "hard", fam: "spin", n: [720, 60, 1440], step: 180, fmt: (v) => `${v}°`, text: (n) => `Land a ${n}° spin`,
        air: (c, s) => { best(s, c.spin); } },
    { id: "far", tier: "hard", fam: "air", n: [80, 5, 150], fmt: M, text: (n) => `Fly ${n} m in one air`,
        air: (c, s) => { best(s, c.distance); } },
    { id: "high", tier: "hard", fam: "air", n: [15, 1, 28], fmt: M, text: (n) => `Get ${n} m above the snow and land it`,
        air: (c, s) => { best(s, c.height); } },
    { id: "transfer", tier: "hard", fam: "rail", n: [1, 0.5, 4], text: (n) => `Jump straight from rail to rail${n > 1 ? ` ${n} times` : ""}`,
        air: (c, s) => { if (c.newRail) s.v++; } },
    { id: "one-grind", tier: "hard", fam: "rail", n: [25, 3, 60], fmt: M, text: (n) => `Grind ${n} m in one go`,
        rail: (r, s) => { best(s, r.distance); } },
    { id: "no-bail", tier: "hard", fam: "trick", n: [10, 3, 50], text: (n) => `Land ${n} tricks in a row without a bail`,
        event: (ev, s) => { if (ev.kind === "bail") s.v = 0; else s.v += trickNames(ev).length; } },
    { id: "score", tier: "hard", fam: "score", within: "run", n: [20000, 10000, 300000], fmt: NUM, text: (n) => `Score ${NUM(n)} in one run`,
        tick: (dt, s, f) => { s.v = f.tricks.score; },
        // The last chain is banked as the run closes, after the last tick.
        run: (ev, s) => { s.v = ev.run.score; } },
    { id: "one-manual", tier: "hard", fam: "manual", n: [3, 0.5, 9], fmt: SEC, text: (n) => `Hold one manual for ${n} seconds`,
        press: (p, s) => { if (!p.washout) best(s, p.time); } },
    { id: "double-flip", tier: "hard", fam: "flip", from: 1, text: () => "Land two flips in one air",
        air: (c, s) => { if (c.flips >= 2) s.v = 1; } },
    { id: "grab-set", tier: "hard", fam: "grab", within: "chain", n: [3, 0.5, 7], text: (n) => `Land ${n} different grabs in one chain`,
        air: (c, s) => { for (const g of c.grabIds) s.m[g] = 1; s.v = Object.keys(s.m).length; } },
    { id: "disarm", tier: "hard", fam: "fight", n: [1, 0.5, 5], needs: fights,
        text: (n) => (n === 1 ? "Take a weapon off another rider" : `Take ${n} weapons off other riders`),
        event: (ev, s) => { if ((ev.kind === "knockdown" && ev.took) || (ev.kind === "note" && /^Snatched the /.test(ev.text))) s.v++; } },
    { id: "knock-run", tier: "hard", fam: "fight", within: "run", n: [3, 1, 10], needs: fights, text: (n) => `Knock down ${n} riders in one run`,
        event: (ev, s) => { if (ev.kind === "knockdown") s.v++; } },
    { id: "shake-hound", tier: "hard", fam: "hound", needs: hound, text: () => "Get away from the Drifthound",
        event: (ev, s) => { if (/^(Shook off|Outlasted) the Drifthound/.test(ev.text || "")) s.v = 1; } },
    { id: "gap-chain", tier: "hard", fam: "gap", within: "chain", n: [2, 0.4, 5], text: (n) => `Land ${n} named gaps in one chain`,
        gap: (g, s) => { s.v++; } },
    { id: "avalanche", tier: "hard", fam: "avalanche", n: [30, 10, 180], fmt: (v) => `${NUM(v)} s`,
        needs: () => !!modeLike(/avalanche/i), text: (n) => `Last ${n} seconds in the avalanche run`,
        tick: (dt, s, f) => { if (f.runs.state !== "free" && f.runs.mode === modeLike(/avalanche/i)) best(s, f.runs.elapsed); } },

    // ------------------------------------------------------------------- odd
    { id: "both-ways", tier: "odd", fam: "spin", within: "chain", n: [2, 0, 2], text: () => "Spin left and right in one chain",
        air: (c, s) => { if (c.left) s.m.l = 1; if (c.right) s.m.r = 1; s.v = (s.m.l || 0) + (s.m.r || 0); } },
    { id: "both-flips", tier: "odd", fam: "flip", within: "chain", n: [2, 0, 2], text: () => "Land a backflip and a frontflip in one chain",
        air: (c, s) => { if (c.back) s.m.b = 1; if (c.front) s.m.f = 1; s.v = (s.m.b || 0) + (s.m.f || 0); } },
    { id: "bills", tier: "odd", fam: "bail", n: [15000, 10000, 200000], fmt: (v) => "$" + NUM(v), text: (n) => `Run up $${NUM(n)} in medical bills`,
        event: (ev, s) => { if (ev.kind === "bail") s.v += ev.bill || 0; } },
    { id: "drop-chain", tier: "odd", fam: "bail", from: 1, n: [3, 0.5, 8], hide: true, text: (n) => `Lose a chain of ${n} tricks or more in a bail`,
        event: (ev, s) => { if (ev.kind === "bail" && ev.count >= s.n) s.v = s.n; } },
    { id: "switch-ride", tier: "odd", fam: "switch", n: [200, 100, 1500], fmt: M, text: (n) => `Ride ${n} m switch`,
        tick: (dt, s, f) => { if (f.ch.grounded && f.ch.switch && f.ch.bail <= 0) s.v += f.speed * dt; } },
    { id: "plain-gun", tier: "odd", fam: "gun", text: () => "Fly over a snow gun without doing a trick",
        air: (c, s) => { if (c.n.gun && !c.tricked) s.v = 1; } },
    { id: "whale-air", tier: "odd", fam: "gun", n: [1, 0.5, 4], text: (n) => `Jump off ${A(n, "snow gun's mound", "snow gun mounds")}`,
        air: (c, s) => { if (c.fromWhale && c.airTime > 0.6) s.v++; } },
    { id: "nollies", tier: "odd", fam: "pop", n: [2, 1, 10], text: (n) => `Land ${A(n, "nollie")}`,
        air: (c, s) => { if (c.nollie) s.v++; } },
    { id: "fakie", tier: "odd", fam: "pipe", n: [1, 1, 8], text: (n) => `Land ${n === 1 ? "an air" : n + " airs"} to fakie in a halfpipe`,
        air: (c, s) => { if (c.fakie) s.v++; } },
    { id: "metal-mix", tier: "odd", fam: "rail", n: [2, 0.34, 4], text: (n) => `Grind ${n} kinds of rail: rope, box, kinked, rainbow or plain`,
        rail: (r, s) => { s.m[/^(Cable|Box|Kink|Rainbow)/.exec(r.style)?.[1] || "Plain"] = 1; s.v = Object.keys(s.m).length; } },
    { id: "both-ends", tier: "odd", fam: "manual", within: "chain", n: [2, 0, 2], text: () => "Hold a nose manual and a tail manual in one chain",
        press: (p, s) => { if (!p.washout && p.time > 0.5) { s.m[p.end] = 1; s.v = Object.keys(s.m).length; } } },
    { id: "same-again", tier: "odd", fam: "trick", within: "chain", n: [3, 0.34, 6], text: (n) => `Land the same trick ${n} times in one chain`,
        event: (ev, s) => { for (const t of trickNames(ev)) best(s, (s.m[t] = (s.m[t] || 0) + 1)); } },
    { id: "knock-chain", tier: "odd", fam: "fight", needs: fights, text: () => "Knock down a rider with a chain open",
        tick: (dt, s, f) => { s.m.open = !!f.tricks.chain; },
        event: (ev, s) => { if (ev.kind === "knockdown" && s.m.open) s.v = 1; } },
    { id: "gap-new", tier: "odd", fam: "gap", n: [1, 0.25, 3], text: (n) => `Find ${A(n, "gap")} not in your book yet`,
        skip: (g) => (g.features?.by?.goals?.gapsLeft ?? 9) < 4, gap: (g, s) => { if (g.isNew) s.v++; } },
    { id: "sketchy", tier: "odd", fam: "save", n: [2, 1, 10], text: (n) => `Save ${n} sketchy landings`,
        air: (c, s) => { if (c.grade === "sketchy") s.v++; } },
    { id: "rider-flip", tier: "odd", fam: "rider", text: () => "Flip over another rider",
        air: (c, s) => { if (c.n.rider && c.flips) s.v = 1; } },
    { id: "tweaks", tier: "odd", fam: "grab", n: [1, 0.5, 8], fmt: SEC, text: (n) => `Tweak grabs for ${s1(n, "one second", "seconds")} in all`,
        air: (c, s) => { s.v += c.tweak; } },
    { id: "long-grab", tier: "odd", fam: "grab", n: [1.2, 0.1, 2.2], step: 0.1, fmt: SEC, text: (n) => `Hold one grab for ${n} seconds and land it`,
        air: (c, s) => { best(s, c.longGrab); } },
    { id: "hut", tier: "odd", fam: "hut", text: () => "Fly over a lift hut",
        air: (c, s) => { if (c.n.hut) s.v = 1; } },
    { id: "clean-run", tier: "odd", fam: "bail", text: () => "Finish a run without a bail",
        run: (ev, s) => { if (ev.run.bails === 0 && ev.run.elapsed > 30) s.v = 1; } },
    { id: "grounded", tier: "odd", fam: "ride", n: [300, 75, 1200], fmt: M, text: (n) => `Ride ${n} m without leaving the snow`,
        tick: (dt, s, f) => { if (!f.ch.grounded && f.ch.airTime > 0.25) s.v = 0; else if (f.ch.grounded) s.v += f.speed * dt; } },
    { id: "dodge", tier: "odd", fam: "hound", n: [1, 0.5, 5], needs: hound, text: (n) => `Dodge the Drifthound${n > 1 ? ` ${n} times` : ""}`,
        event: (ev, s) => { if (/^Dodged the Drifthound/.test(ev.text || "")) s.v++; } },
    { id: "night-gates", tier: "odd", fam: "gate", n: [5, 2, 30], text: (n) => `Pass ${n} gates at night`,
        tick: (dt, s, f) => { s.m.night = (f.game.night?.amount ?? 0) >= 0.5; },
        event: (ev, s) => { if (ev.kind === "gate" && s.m.night) s.v++; } },
    { id: "arm-up", tier: "odd", fam: "arms", needs: fights, text: () => "Pick up something to swing",
        event: (ev, s) => { if (/^(Picked up|Snatched the)/.test(ev.text || "")) s.v = 1; } },
    { id: "chair", tier: "odd", fam: "chair", needs: (g) => !!(feature(g, "machines") || feature(g, "landmarks")),
        skip: (g) => ![feature(g, "machines"), feature(g, "landmarks")].some((f) => f && (f.chairs || f.hang || f.chair)),
        text: () => "Ride up under a chair, let go and land a trick",
        air: (c, s) => { if (/lift|chair/.test(c.launch) && c.tricked) s.v = 1; } },
    { id: "try-mode", tier: "odd", fam: "mode", needs: () => MODES.size > 1,
        pick: () => { const l = [...MODES.values()].filter((m) => m.id !== "score" && m.id !== "challenge"); return l[(Math.random() * l.length) | 0].id; },
        gone: (o) => !MODES.has(o.p) || o.p === "challenge",
        text: (n, p) => `Ride "${MODES.get(p)?.name || p}" to the end`,
        run: (ev, s) => { if (ev.mode.id === s.p) s.v = 1; } },
];

export const TIERS = [["easy", "Easy"], ["hard", "Hard"], ["odd", "Odd"]];
export const BY_ID = new Map(GOALS.map((g) => [g.id, g]));

/** How much a goal asks for in set number `set` (0 is the first). */
export function amount(g, set) {
    if (!g.n) return 1;
    const step = g.step || (g.fmt ? 0 : 1);
    let v = Math.min(g.n[2], g.n[0] + g.n[1] * set);
    // Whole things, whole turns, halves of a second.
    v = step ? Math.floor((v - g.n[0]) / step + 1e-6) * step + g.n[0] : v;
    return Math.round(v * 10) / 10;
}

/** Can this goal be drawn for this set, in this build, with these options? */
export function drawable(g, set, game) {
    if (set < (g.from ?? 0) || set > (g.until ?? Infinity)) return false;
    try {
        return (!g.needs || !!g.needs(game)) && !g.skip?.(game);
    } catch {
        return false;
    }
}
