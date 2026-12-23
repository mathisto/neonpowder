/**
 * Ski lodges and billboards: scenery with the sponsors' names on it.
 * See docs/features/lodges.md.
 *
 *   place.js     where they stand
 *   signs.js     the menu, the departures and the other lettering
 *   material.js  what they are drawn with
 *   solid.js     what a rider can run into, and ride on
 *
 * Other features read `game.features.by.lodges`: `lodges`, those near the rider,
 * `at`, the one the player is at, and `deckOf(lodge)`, the clear boards in front
 * of its door.
 */

import { footpath } from "../../world/resort.js";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Vector4 } from "@babylonjs/core/Maths/math.vector";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";

import { whenReady } from "../../core/gpuUtil.js";
import { loadModel } from "../../core/model.js";
import { S } from "../../core/settings.js";
import { loadBrands } from "../../brands/brands.js";
import { InstanceSet } from "../../render/hardware/hardware.js";
import { depthMaterial, lodgeMaterial, pushShadows, smokeMaterial } from "./material.js";
import { LODGE, RUN_PITCH, sitesIn, survey } from "./place.js";
import { rentalCell, signSheet } from "./signs.js";
import { boardContact, coping, withCoping } from "./boardRail.js";
import { Solids } from "./solid.js";

/**
 * Three meshes in all. A lodge close by has one of its own; every other lodge
 * and every board are copies of one that holds both; and a plain one of both
 * casts the shadows. How far each is drawn, m:
 */
const NEAR = 55, FAR = 900, FAR_BOARD = 600;
/** Shadows: the first map reaches 26 m from the camera, and low sun throws one farther than that. */
const SHADE_NEAR = 48, SHADE_FAR = 340;
/** How many lodges, and how many of both, at once. */
const LODGES = 8, ALL = 72;
/** Sites are gathered this far to the sides, behind and ahead, m, and again when the rider has gone STEP. */
const SIDE = 560, BEHIND = 260, AHEAD = 760, STEP = 40;
/** Nearer than this a stretch must have been searched; farther off it can wait for a quiet moment, m. */
const SURE = 420;
/** How far ahead the quiet moments look, m. */
const SCOUT = 2200;
/** Smoke is seen this near, m, and is this many cards to a chimney. */
const SMOKE_FAR = 420, CARDS = 14;
/** The nearest lodge lights the snow in front of it from this near, m. */
const LIT = 120;

export function create(game) {
    const { scene, rig, character, terrain, shadows, depthPass, night, npcs, hound, park, trees } = game;
    const hf = terrain.heightfield, world = { park, trees };
    const material = lodgeMaterial(game), smoke = smokeMaterial(game);
    const solids = new Solids(game);
    (character.railSources ??= []).push({
        railContact: (px, py, pz, p, v, vy, grounded) => boardContact(solids.sites, px, py, pz, p, v, vy, grounded),
    });
    const shade = [], prepass = depthMaterial(scene, null);
    const meshes = [];
    let chimney = [2.35, 8.45, 1.1], time = 0;

    const make = (mat, cast) => (part) => {
        const m = new Mesh("lodge_" + part, scene);
        m.renderingGroupId = 1;
        m.alwaysSelectAsActiveMesh = true;
        m.doNotSyncBoundingInfo = true;
        m.isPickable = false;
        m.isVisible = false;
        m.material = material;
        // What only casts shadows is in no list but the shadow maps'.
        if (!mat) m.layerMask = 0;
        fill(m, null);
        meshes.push({ m, part });
        if (cast) shadows.registerCaster(m, (c) => (shade[c] ||= depthMaterial(scene, c)), cast[1], cast[0]);
        else depthPass.registerCaster(m, prepass);
        return m;
    };
    const near1 = new InstanceSet([["near", NEAR]], LODGES, 0, true, make(true));
    const rest = new InstanceSet([["far", FAR]], ALL, 0, true, make(true));
    const shade0 = new InstanceSet([["shade", SHADE_NEAR]], 12, 0, true, make(false, [0, 1]));
    const shade1 = new InstanceSet([["shade", SHADE_FAR]], ALL, 0, true, make(false, [1, 3]));
    const sets = [near1, rest, shade0, shade1];
    const puffs = smokeCards(scene, smoke);

    const copy = (set, s, d, k) => {
        set.stand(d, s.x, s.y, s.z, k, k, k, s.c, s.n);
        set.mark(s.tag[0], s.tag[1]);
    };

    /** Everything near the rider, and where the list was made. */
    const sites = [];
    let atX = NaN, atZ = NaN, version = -1, work = null, workAt = NaN;

    /** The floor of a site: just over the highest snow it stands in, or undefined while that is not known. */
    function ground(s) {
        if (!hf.covers(s.x, s.z, 16)) return undefined;
        const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
        const y = (x, z) => hf.heightAt(s.x + x * c + z * n, s.z - x * n + z * c);
        if (s.kind === "board") return Math.min(y(-2.2 * s.size, 0.2), y(2.2 * s.size, 0.2), y(0, -0.5));
        let top = -Infinity;
        // The deck meets the snow at its uphill edge and stands over it everywhere else.
        for (let x = -LODGE.DECK_X; x <= LODGE.DECK_X; x += 1.5) {
            top = Math.max(top, y(x, LODGE.DECK_Z) + 0.03);
            for (const z of [-8, -6.5, -5, LODGE.Z0, 0, LODGE.Z1]) top = Math.max(top, y(x, z) + 0.12);
        }
        return top;
    }

    function gather(p) {
        const stage = game.features?.by.rivals?.jamMode?.stage, jam = stage?.up ? stage.site : null;
        if (Math.abs(p.x - atX) < STEP && Math.abs(p.z - atZ) < STEP && version === hf.cpuVersion && gather.jam === jam) return;
        atX = p.x; atZ = p.z; version = hf.cpuVersion;
        gather.jam = jam;
        sitesIn(world, p.x - SIDE, p.z - BEHIND, p.x + SIDE, p.z + AHEAD, sites, (z0, z1, k) => z1 > p.z - 60 && z0 < p.z + SURE && Math.abs(k * RUN_PITCH - p.x) < SURE);
        solids.sites.length = 0;
        for (const s of sites) {
            // The midnight rail jam puts itself up wherever there is open snow: it has the place while it is there.
            s.away = !!jam && Math.abs(s.x - jam.x) < 26 && s.z > jam.z - 20 && s.z < jam.z + 140;
            if (s.y === undefined) {
                s.y = ground(s);
                if (s.y === undefined) continue;
                solids.place(s);
                if (s.kind === "board") s.coping = coping(s, terrain);
                s.c = Math.cos(s.yaw);
                s.n = -Math.sin(s.yaw);
                s.tag = s.kind === "board" ? [s.brand + (s.ad === "b" ? 16 : 0), -1]
                    : [s.signs[0] + 16 * (s.signs[1] + 16 * (s.signs[2] + 16 * (s.signs[3] + 16 * s.signs[4]))), rentalCell(s.signs[5]) + Math.min(0.98, s.look)];
                if (s.kind === "lodge") {
                    const q = s.body.out(chimney[0], chimney[1], chimney[2], { x: 0, y: 0, z: 0 });
                    s.smoke = [q.x, q.y, q.z];
                    s.lamp = s.body.out(0, 2.6, -6.6, { x: 0, y: 0, z: 0 });
                }
            }
            if (!s.away) solids.sites.push(s);
        }
        game.rails?.clearSigns(solids.sites);
    }

    // A busy browser can withhold idle time for an entire descent. Track
    // actual idle progress, not just how often the callback was scheduled.
    let lastIdle = -Infinity;
    function advanceSurvey(stop, deadline) {
        const p = character.position;
        if (!work && !(Math.abs(p.z - workAt) < 150)) {
            workAt = p.z;
            const k = Math.round(p.x / RUN_PITCH);
            work = (function* () {
                // The nearest stretch of every run first.
                for (let z = workAt - BEHIND; z < workAt + SCOUT; z += 500) {
                    for (const d of [0, 1, -1, 2, -2]) yield* survey(world, k + d, z, z + 500);
                }
            })();
        }
        // The browser can grant a long idle period even with the next
        // render imminent. Check our own clock between candidate searches.
        while (work && performance.now() < stop && (!deadline || deadline.timeRemaining() > 3)) {
            if (deadline) lastIdle = performance.now();
            if (work.next().done) work = null;
        }
    }
    function scout(deadline) {
        advanceSurvey(performance.now() + 1.5, deadline);
        soon();
    }
    // Without requestIdleCallback the bounded draw fallback handles this.
    const soon = () => {
        if (window.requestIdleCallback) setTimeout(() => window.requestIdleCallback(scout), 30);
    };

    night.extraLights.push((lights) => {
        if (night.amount < 0.01) return;
        let best = null, d = LIT;
        const c = rig.camera.position;
        for (const s of solids.sites) {
            if (s.kind !== "lodge") continue;
            const q = Math.hypot(s.x - c.x, s.z - c.z);
            if (q < d) { d = q; best = s; }
        }
        if (!best) return;
        // It comes up as the rider comes near, so it never pops.
        const k = Math.min(1, (LIT - d) / 40);
        lights.add(best.lamp.x, best.lamp.y, best.lamp.z, 17, 1, 0.56, 0.22, night._daySun * 1.5 * night.amount * k);
    });
    npcs.obstacles.push(solids);
    hound?.obstacles?.push(solids);

    return {
        materials: [material],
        get lodges() { return solids.sites.filter((s) => s.kind === "lodge"); },
        get boards() { return solids.sites.filter((s) => s.kind === "board"); },
        /** The lodge the player is at, or null. */
        get at() { return solids.at; },
        solids,
        /** The clear boards before a lodge's door, and the way they face: where a visit would begin. */
        deckOf(s) {
            const q = s.body.out(0, 0, -5.4, { x: 0, y: 0, z: 0 });
            return { x: q.x, y: s.y, z: q.z, facing: s.yaw };
        },

        async warmUp() {
            const [model, { ads }, signs] = await Promise.all([loadModel("lodge"), loadBrands(scene), signSheet(scene)]);
            chimney = model.meta.chimney;
            const parts = { ...model.parts };
            for (const key of ["far", "shade"]) parts[key] = withCoping(parts[key]);
            for (const { m, part } of meshes) fill(m, parts[part]);
            material.setTexture("adTex", ads);
            material.setTexture("signTex", signs);
            pushShadows(material, shadows);
            meshes[0].m.isVisible = true;
            await whenReady(material, "lodge", [meshes[0].m, true]);
            meshes[0].m.isVisible = false;
            puffs.mesh.isVisible = true;
            await whenReady(smoke, "lodgeSmoke", [puffs.mesh, true]);
            puffs.mesh.isVisible = false;
            // The start of the hill, now; the rest as it comes.
            gather(character.position);
            soon();
        },

        pre() {
            solids.pre();
        },

        step(dt) {
            solids.step(dt);
        },

        draw(dt) {
            time += dt;
            // Keep distant placement moving if idle slices dry up. Otherwise
            // crossing the mandatory radius can force an entire race search
            // into gather(). Skip the terrain publication and lighting frames.
            if (dt > 0 && hf.refreshAge >= 2 && (work || !(Math.abs(character.position.z - workAt) < 150))) {
                const now = performance.now();
                if (now - lastIdle > 38) advanceSurvey(now + Math.min(0.85, dt * 48));
            }
            gather(character.position);
            const c = rig.camera.position, v = rig.camera.getViewMatrix().m;
            const l = Math.hypot(v[2], v[10]), fx = l > 0.5 ? v[2] / l : 0, fz = l > 0.5 ? v[10] / l : 0;
            for (const q of sets) q.begin();
            let n = 0;
            for (const s of sites) {
                if (s.y === undefined || s.away) continue;
                const dx = s.x - c.x, dz = s.z - c.z, d = Math.hypot(dx, dz, s.y - c.y);
                if (s.kind === "lodge" && dt > 0) {
                    const p = character.position;
                    const near = (s.x - p.x) ** 2 + (s.z - p.z) ** 2 < 21 ** 2;
                    footpath(terrain.deform, s, s.x - s.n * LODGE.DECK_Z, s.z + s.c * LODGE.DECK_Z, s.yaw, near);
                }
                // Behind the camera, and too far for its shadow to matter.
                if (d > 45 && dx * fx + dz * fz < -14) continue;
                const k = s.size || 1;
                if (s.kind === "board" && d > FAR_BOARD * k) continue;
                copy(s.kind === "lodge" && d < NEAR ? near1 : rest, s, d, k);
                copy(shade0, s, d, k);
                copy(shade1, s, d, k);
                if (s.kind === "lodge" && d < SMOKE_FAR && n < LODGES) {
                    puffs.buf[n * 16 + 12] = s.smoke[0];
                    puffs.buf[n * 16 + 13] = s.smoke[1];
                    puffs.buf[n * 16 + 14] = s.smoke[2];
                    n++;
                }
            }
            for (const q of sets) q.flush();
            puffs.mesh.isVisible = n > 0;
            if (n) {
                puffs.mesh.thinInstanceCount = n;
                puffs.mesh.thinInstanceBufferUpdated("matrix");
                const a = (S.windDirection * Math.PI) / 180, w = 0.35 + 0.5 * S.windStrength;
                puffs.wind.set(Math.sin(a) * w, Math.cos(a) * w, time, 0);
                smoke.setVector4("wind", puffs.wind);
            }
            pushShadows(material, shadows);
        },
    };
}

const NOTHING = {
    position: new Float32Array([0, -1e4, 0, 0, -1e4, 0, 0, -1e4, 0]), normal: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
    uv: new Float32Array(6), kind: new Float32Array(6), ao: new Float32Array(3), pick: new Float32Array(3), index: new Uint32Array([0, 1, 2]),
};

/** Put a part's streams in a mesh, or next to nothing until it is loaded. */
function fill(m, part) {
    const p = part || NOTHING, n = p.position.length / 3;
    for (const [k, v] of Object.entries(p)) if (k !== "index") m.setVerticesData(k === "uv" ? VertexBuffer.UVKind : k, v, false, v.length / n);
    m.setIndices(p.index);
}

/** One chimney's cards; a copy for each chimney. */
function smokeCards(scene, material) {
    const pos = [], idx = [];
    for (let i = 0; i < CARDS; i++) {
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pos.push(x, y, i / CARDS);
        idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    }
    const mesh = new Mesh("lodgeSmoke", scene);
    mesh.setVerticesData(VertexBuffer.PositionKind, pos, false, 3);
    mesh.setIndices(idx);
    // Over the finished ground, with the other see-through things.
    mesh.renderingGroupId = 2;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;
    mesh.isPickable = false;
    mesh.isVisible = false;
    mesh.material = material;
    const buf = new Float32Array(16 * LODGES);
    for (let i = 0; i < LODGES; i++) buf[i * 16] = buf[i * 16 + 5] = buf[i * 16 + 10] = buf[i * 16 + 15] = 1;
    mesh.thinInstanceSetBuffer("matrix", buf, 16, false);
    return { mesh, buf, wind: new Vector4() };
}
