/**
 * Corduroy — entry point and frame orchestration. Built on SNOWFLOW (MIT).
 *
 * WebGPU only, by design. No WebGL path, no feature-detect branches: if the
 * adapter isn't there we say so once and stop.
 */

import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";
// Side-effect import: installs `captureGPUFrameTime` / `getGPUFrameTimeCounter`
// onto the engine prototype, which is what makes the overlay's GPU row a real
// GPU number rather than the presentation cadence.
import "@babylonjs/core/Engines/AbstractEngine/abstractEngine.timeQuery";
import { Scene } from "@babylonjs/core/scene";
import { Vector3, Color3, Color4 } from "@babylonjs/core/Maths/math";

import { registerShaders } from "./shaders/registry.js";
import { photoMode } from "./ui/photo.js";
import { trailMap } from "./ui/trailMap.js";
import { S, onChange } from "./core/settings.js";
import { MountainWind } from "./core/wind.js";
import { sampleWeather, weather } from "./core/weather.js";
import { SnowClods } from "./vfx/snowClods.js";
import { warmScenePipelines } from "./core/prewarm.js";
import {
    sample, checkSpike, stats, mark, installDrawCounter, endFrameDraws,
} from "./core/perf.js";
import { initInput, pollInput, endFrame, input, suppressInput, flushInput } from "./core/input.js";
import { setInputContext } from "./core/bindings.js";
import { RiderWakes } from "./npc/wakes.js";
import { ChargeSpray, thudPuff } from "./vfx/chargeSpray.js";
import { PauseMenu } from "./ui/pauseMenu.js";
import { RunResults } from "./ui/results.js";
import { Coach } from "./ui/coach.js";
import { AutoQuality } from "./core/autoQuality.js";
import { Combat } from "./combat/combat.js";
import { WeaponMeshes } from "./combat/weaponMesh.js";
import { YouTubeMusic } from "./audio/youtube.js";
import { CameraRig } from "./core/camera.js";
import { CharacterController } from "./character/controller.js";
import { Character } from "./character/character.js";
import { loadPeople } from "./character/build.js";
import { SnowContact } from "./character/snowContact.js";
import { OldTracks } from "./character/oldTracks.js";
import { RailMeshes } from "./terrain/railMeshes.js";
import { snowGrain } from "./render/parkware/parkware.js";
import { TrickSystem } from "./character/tricks.js";
import { Hud, recordsView, historyView } from "./ui/hud.js";
import { Drifthound } from "./npc/drifthound.js";
import { SnowGuns } from "./world/snowGuns.js";
import { Overs } from "./character/overs.js";
import { Sfx } from "./audio/sfx.js";
import { Music } from "./audio/music.js";
import { SprayField } from "./vfx/particles.js";
import { SurfWake } from "./vfx/surfWake.js";
import { Board } from "./character/board.js";
import { Night } from "./world/night.js";
import { Slalom } from "./world/slalom.js";
import { NpcSystem } from "./npc/npcs.js";
import { CrowdPuppetKit } from "./net/crowdKit.js";
import { Lifts } from "./world/lifts.js";
import { Trees } from "./world/trees.js";
import { MILL } from "./core/course.js";
import { Runs } from "./game/runs.js";
import { NetSession } from "./net/session.js";
import { Features } from "./features/index.js";
import { sweep } from "./character/sweep.js";
import { Overlay } from "./ui/overlay.js";
import { Sky } from "./render/sky.js";
import { ShadowSystem } from "./render/shadows.js";
import { Terrain } from "./terrain/terrain.js";
import { DepthPass } from "./render/depthPass.js";
import { PostChain } from "./post/postChain.js";
import { whenReady } from "./core/gpuUtil.js";
import * as loading from "./core/loading.js";

// ------------------------------------------------------- module-scope scratch
const _vel = new Vector3();
const _from = new Vector3();
const _ext = {};

async function boot() {
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById("view"));
    // Let the fonts land before the heavy work starts, so neither the boot
    // screen nor the first HUD frame shows the fallback face. A slow fetch
    // gives up after a second.
    await Promise.race([
        Promise.all([
            document.fonts?.load('1em "Sedgwick Ave Display"'),
            document.fonts?.load('800 1em "Barlow"'),
            document.fonts?.load('600 1em "Barlow"'),
        ]).catch(() => {}),
        new Promise((r) => setTimeout(r, 1000)),
    ]);

    if (!navigator.gpu) {
        loading.fail("WebGPU is not available in this browser.");
        return;
    }

    await loading.phase("creating device", 0.05);

    const engine = new WebGPUEngine(canvas, {
        antialias: false, // TAA handles edges; MSAA here would just cost bandwidth
        stencil: false,
        powerPreference: "high-performance",
        enableAllFeatures: true,
        setMaximumLimits: true,
    });

    try {
        await engine.initAsync();
    } catch (err) {
        console.error(err);
        loading.fail("WebGPU device initialisation failed.");
        return;
    }

    // The heightfield is R32F and is filtered in the vertex shader, which needs
    // this feature. Every desktop GPU that can run this demo has it.
    const filterable = engine.getCaps().textureFloatLinearFiltering;
    if (!filterable) {
        console.warn("[snowflow] float32-filterable unavailable; height will step");
    }

    const applyScale = () => engine.setHardwareScalingLevel(1 / S.resolutionScale);
    applyScale();
    onChange("resolutionScale", applyScale);
    window.addEventListener("resize", () => engine.resize());

    installDrawCounter(engine);
    // WebGPU timestamp queries. The engine is created with `enableAllFeatures`,
    // so `timestamp-query` is on wherever the adapter has it; if it does not,
    // the counter simply stays at zero and the overlay shows a dash.
    engine.captureGPUFrameTime(true);
    registerShaders();

    await loading.phase("building scene", 0.12);

    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.02, 0.03, 0.05, 1);
    scene.autoClear = true;
    // Do NOT clear depth between rendering groups. Babylon clears depth before
    // every group by default; here group 1 is the opaque scene and group 2 is
    // the alpha-blended water and spray, which must depth-test against it.
    scene.setRenderingAutoClearDepthStencil(1, false);
    scene.setRenderingAutoClearDepthStencil(2, false);
    // No stock lights: every material here computes its own lighting.
    scene.ambientColor = new Color3(0, 0, 0);

    const rig = new CameraRig(scene, canvas);
    scene.activeCamera = rig.camera;

    // ------------------------------------------------------------------ sky
    await loading.phase("integrating atmosphere", 0.2);
    const sky = new Sky(scene);
    sky.mesh.renderingGroupId = 0;
    await sky.solve();

    // -------------------------------------------------------------- shadows
    const shadows = new ShadowSystem(scene);

    // The camera-space depth prepass. It is a custom render target, and the
    // scene renders those in registration order — so creating it here, after
    // the cascades and before anything that draws, is the whole of the
    // scheduling.
    const depthPass = new DepthPass(scene);

    // -------------------------------------------------------------- terrain
    await loading.phase("baking heightfield", 0.34);
    const terrain = new Terrain(scene, sky, shadows);
    terrain.mesh.renderingGroupId = 1;
    await terrain.build();
    onChange("showTerrain", (v) => (terrain.mesh.isVisible = v));
    depthPass.registerCaster(terrain.mesh, terrain.makePrepassMaterial());

    await loading.phase("placing character", 0.62);

    const character = new CharacterController(terrain);
    character.position.set(0, 0, 0);
    character.position.y = terrain.heightAt(0, 0);
    // Facing straight down the fall line (+Z), camera behind.
    character.facing = 0;
    rig.yaw = 0;
    rig.chaseYaw = 0;
    // Drop in already moving, so a dune face at the start cannot stall the run.
    character.velocity.z = 10;

    // The rider: skeleton, model, loose cloth.
    const people = await loadPeople(scene);
    const figure = new Character(scene, terrain, sky, shadows, character, people.rider);
    onChange("showCharacter", (v) => figure.setVisible(v));
    figure.registerPrepass(depthPass);

    // Airborne snow: footfall kick now, the surf plume and spell spray later.
    const spray = new SprayField(scene, terrain, sky, shadows);
    const clods = new SnowClods(scene, terrain, sky, shadows);
    clods.registerPrepass(depthPass);

    // Feet and the surf groove write into the terrain state buffer through here.
    const contact = new SnowContact(character, terrain.deform, figure.figure, spray);
    // Earlier riders' lines: stamped into the snow, felt as hops and fast lanes.
    const tracks = new OldTracks(terrain.deform);
    character.tracks = tracks;
    const park = terrain.heightfield.park;
    character.park = park;
    tracks.park = park;
    snowGrain(terrain.detailTex);
    const rails = new RailMeshes(scene, sky, shadows, park);
    rails.registerPrepass(depthPass);
    // Trick names, points, combos and all-time records, and the HUD for them.
    const tricks = new TrickSystem();
    const hud = new Hud(character, tricks);
    const coach = new Coach();
    const sfx = new Sfx();
    const music = new Music(sfx);

    const wake = new SurfWake(character, spray, terrain);

    // The snowboard under the rider's feet.
    const board = new Board(scene, sky, shadows, character);
    onChange("showCharacter", (v) => board.setVisible(v));
    board.registerPrepass(depthPass);

    // Night riding: moonlight, floodlight pylons, snow falling through the beams.
    const night = new Night(scene, sky, terrain, spray);
    night.attach({ shadows, depthPass });
    sky.night = night; // fades the stars and the aurora with the switch
    // Slalom gates in some of the park's empty cells.
    const slalom = new Slalom(scene, terrain, { shadows, depthPass, sfx });
    hud.slalom = slalom;
    slalom.rig = rig;
    // Pine forest along the runs, stands to the horizon, tree runs to weave through.
    const trees = new Trees(scene, terrain, sky, shadows, spray);
    trees.registerPrepass(depthPass);
    trees.night = night;
    trees.sfx = sfx;
    const wind = new MountainWind();
    night.glowMats.push(rails.material);
    // Chairlifts: solid towers, moving chairs, and haul ropes the rider can grind.
    const lifts = new Lifts(scene, sky, terrain, shadows);
    lifts.registerPrepass(depthPass);
    character.railSources = [lifts];
    night.glowMats.push(lifts.material, lifts.chairMaterial, ...lifts.hardware.materials);
    const runs = new Runs(tricks);
    hud.runs = runs;
    sfx.runs = runs;
    night.addConsumers(
        terrain.material, spray.material,
        figure.bodyMat, figure.clothMat, board.material, rails.material, ...slalom.materials,
        lifts.material, lifts.chairMaterial, ...lifts.hardware.materials, ...trees.lightMaterials
    );
    // Ambient snowfall: heavier at night, and lit by the floodlights.
    spray.snowfall.attachNight(night);

    // Other riders: AI snowboarders and skiers sharing the hill (src/npc/).
    const npcs = new NpcSystem({ scene, terrain, sky, shadows, park, night, spray, player: character, wardrobe: people.crowd });
    const wakes = new RiderWakes(npcs);
    const chargeSpray = new ChargeSpray(spray, character);
    character.wakes = wakes;
    npcs.obstacles.push(lifts, trees);
    npcs.registerPrepass(depthPass);
    night.addConsumers(npcs.material, npcs.crowd.gear.material);

    /**
     * Put the rider somewhere else, standing on the snow and moving: a start
     * line, a respawn. The ground there has to be read back from the GPU, so it
     * resolves a few frames later; until then the world stands still.
     */
    let moving = null, afterReplay = null;
    const placeRider = (x, z, { facing = 0, speed = 8 } = {}) => new Promise((done) => {
        // Playback restores a saved pose on release, even when a new run
        // interrupts the film. Apply the latest start after that restoration.
        if (game.features?.by.clips?.playing) {
            afterReplay?.done();
            afterReplay = { x, z, facing, speed, done };
            return;
        }
        const ch = character;
        if (moving) moving.done();
        // Hunt releases its captive in pre(), after Results queues Ride again
        // but before Runs consumes it. A respawn must preserve that request.
        const restart = input.runPressed;
        flushInput();
        input.runPressed = restart;
        contact.resetStroke();
        figure.snowWear.reset();
        terrain.deform.snowpack.reset();
        ch.launchFrom("place", Math.sin(facing) * speed, 0, Math.cos(facing) * speed);
        ch.facing = facing;
        ch.grounded = true;
        ch.airTime = 0;
        ch.switch = false;
        ch.position.x = x;
        ch.position.z = z;
        ch.prevVelocity.copyFrom(ch.velocity);
        ch.speed = speed;
        ch.hopChain = 0;
        ch._boost = 0;
        ch._groundVy = 0;
        moving = { x, z, done, n: 0 };
    });
    const settle = () => {
        const { x, z, done } = moving, ch = character;
        terrain.update(rig.camera.position, ch.position, 0);
        if (!terrain.heightfield.covers(x, z) && moving.n++ < 600) return;
        moving = null;
        const y = terrain.heightAt(x, z);
        const dy = y - ch.position.y;
        ch.position.y = ch.groundY = y;
        rig.pivot.set(x, y + rig.pivotHeight, z);
        rig.pivotVel.set(0, 0, 0);
        rig.yaw = rig.chaseYaw = rig.followHeading = ch.facing;
        rig.resetView();
        post.resetHistory();
        if (Math.abs(dy) > 0) night._place?.(ch.position);
        done();
    };

    // The rig needs ground heights to keep the spring arm above the snow.
    rig.groundAt = (x, z) => terrain.heightAt(x, z);

    const post = new PostChain(scene, rig.camera, depthPass, sky);

    const overlay = new Overlay({ rig, character });
    const youtube = new YouTubeMusic(music);
    // Multiplayer: other riders in the same room, drawn from their snapshots.
    const net = new NetSession({
        scene, character,
        log: (text, pts, kind) => hud._logLine(text, pts, kind),
        groundAt: (x, z) => terrain.heightAt(x, z),
        // Friends are drawn like the AI riders: the player's own body and pose solver.
        createPuppetKit: () => new CrowdPuppetKit(npcs),
    });
    // The Drifthound: a snow beast that hunts the rider down the hill.
    const hound = new Drifthound({
        scene, lifts, shadows, depthPass, terrain, player: character, npcs,
        obstacles: [trees, lifts], sfx, spray, rig, night,
    });
    night.addConsumers(hound.material);
    // Snow guns and the whales they build on the groomed runs.
    const guns = new SnowGuns({ scene, lifts, terrain, shadows, depthPass, spray, night, sfx });
    hud.hound = hound;
    // The ramps before light towers and stands of trees are built by the lifts.
    lifts.rampSources.push(trees);
    // What the rider flies over, for the landing's points.
    const overs = new Overs({ lifts, night, trees, npcs, guns });
    hud.overs = overs;
    sfx.overs = overs;
    // Fights on the open mountain: stamina, weapons, snowballs, rowdy riders.
    const combat = new Combat({ player: character, npcs, sfx, spray, terrain, rig, net, park, trees, lifts, hound });
    hud.combat = combat;
    const weapons = new WeaponMeshes(scene, lifts, shadows, depthPass);
    night.addConsumers(weapons.gear);
    night.glowMats.push(weapons.gear);
    // Everything built on top of the riding (src/features/). Made before the
    // menu, which lists the options and pages the features register.
    const game = {
        engine, scene, rig, character, figure, placeRider, contact, spray, wake, board, tracks, tricks, sfx, music, hud, night, slalom, lifts, trees, runs,
        overlay, terrain, sky, shadows, post, depthPass, youtube, coach, net, npcs, combat, weapons, hound, guns, overs, park, rails,
        S, input, weather, clods,
        /** Slow motion: a feature may lower it for a moment, and puts it back. */
        timeScale: 1,
    };
    runs.game = game;
    const features = new Features(game);
    if (MILL) game.course = (await import("./game/mill.js")).createCourse(game);
    night.addConsumers(...features.materials);
    night.addConsumers(clods.material);
    trees.clods = clods;
    const menu = new PauseMenu({ night, music, sfx, runs, overlay, yt: youtube, net, npcs, combat, hound, tricks, hud, coach,
        recordsView: () => recordsView(tricks), historyView: () => historyView(hud) });
    const autoQuality = new AutoQuality(menu, coach);
    const results = new RunResults(runs);
    // Rebinding may clear both pause keys. Keep a small mouse-accessible route
    // back to Controls, independent of the riding HUD's visibility preference.
    const pauseButton = document.createElement("button");
    pauseButton.type = "button";
    pauseButton.className = "dv-button ride-pause";
    pauseButton.textContent = "Pause";
    pauseButton.hidden = true;
    pauseButton.addEventListener("click", () => menu.open());
    document.body.append(pauseButton);
    game.menu = menu;
    const updateMap = trailMap(game);
    game.results = results;
    game.photo = menu.photo = photoMode(game);
    initInput(canvas, { onToggleOverlay: () => overlay.toggle() });

    // ------------------------------------------------------------- warm-up
    // Everything that can compile, compiles here — behind the loading screen.
    await loading.phase("compiling pipelines", 0.78);
    shadows.update(rig.camera, sky.sunDir);
    sky.render(rig, 0);
    await terrain.warmUp();
    terrain.update(rig.camera.position, character.position, 0);
    figure.update(0);
    figure.sync(rig.camera.position);
    await figure.warmUp();
    spray.update(0, rig.camera.position);
    await spray.warmUp();
    await clods.warmUp();
    board.update(rig.camera.position);
    await board.warmUp();
    await rails.warmUp();
    await night.warmUp();
    await npcs.warmUp();
    await lifts.warmUp();
    await weapons.warmUp();
    await hound.warmUp();
    await guns.warmUp();
    await features.warmUp();
    await trees.warmUp();
    await slalom.warmUp();
    await whenReady(sky.material, "sky material", [sky.mesh, false]);
    await depthPass.warmUp();
    post.update(0, 0, rig.distance);
    const passes = post.passes;
    for (let i = 0; i < passes.length; i++) {
        await whenReady(passes[i], "post:" + passes[i].name);
    }

    await loading.phase("warming render targets", 0.92);
    // A few real frames so every render target is allocated and every pipeline
    // has actually been bound at least once.
    for (let i = 0; i < 3; i++) {
        engine.beginFrame();
        try { scene.render(); } finally { engine.endFrame(); }
        await loading.nextFrame();
    }
    await warmScenePipelines(scene, () => loading.nextFrame());
    post.resetHistory();

    // ------------------------------------------------------------- run loop
    let prev = performance.now();
    let time = 0;
    // Hit-stop: a bail freezes the world to a crawl for a moment.
    let hitStop = 0;

    // One frame of the game. An exception thrown here would end Babylon's
    // render loop for good, which reads to the player as the game freezing, so
    // the loop below catches it, reports it, and carries on with the next frame.
    // `fixed` (ms) steps it by hand, for tests: see `ride` below.
    let drive = null;
    const frame = (fixed = 0, render = true) => {
        const now = performance.now();
        let dtMs = fixed || now - prev;
        prev = now;
        if (dtMs > 100) dtMs = 100;
        let dt = S.freezeTime ? 0 : dtMs / 1000;
        if (hitStop > 0) {
            hitStop -= dt;
            dt *= 0.22;
        }
        dt *= game.timeScale;
        time += dt;

        setInputContext(character.grounded ? "ground" : "air");
        pollInput(character.pipeRide.climbing);
        drive?.(input);
        // A feature may stop the world too (a replay on screen).
        let held = features.run("idle", dtMs / 1000);
        if (afterReplay && !features.by.clips.playing) {
            const start = afterReplay;
            afterReplay = null;
            figure.setVisible(S.showCharacter);
            board.setVisible(S.showCharacter);
            placeRider(start.x, start.z, start).then(start.done);
        }
        if (moving) {
            settle();
            held = true;
        }
        // The results screen and the pause menu stop the world and take the
        // controls. The menu cannot open over the results.
        if (results.update(dtMs / 1000) || menu.update(dtMs / 1000) || held) {
            suppressInput();
            dt = 0;
        }
        pauseButton.hidden = menu.isOpen || results.isOpen || held || overlay.visible;
        autoQuality.update(dtMs, dt > 0);

        // Per-system CPU timing. Babylon's WebGPU timestamp queries are
        // whole-frame, so the GPU row is a total and these are not subdivisions
        // of it — the overlay labels them `cpu` for that reason.
        const tFrame = performance.now();

        // What a feature pushes on the rider in `pre` holds for this one step.
        Object.assign(_ext, character.ext);
        features.run("pre", dt);
        _from.copyFrom(character.position);
        if (dt > 0 && !features.by.clips.playing) {
            const pack = terrain.deform.snowpack;
            const solo = runs.state === "free" && !net.room;
            if (pack.enabled !== solo) pack.reset();
            pack.enabled = solo;
        }
        character.update(dt, rig);
        Object.assign(character.ext, _ext);
        if (!character.captor) {
            // In short steps along the path: a fast board covers 1.5 m a frame.
            sweep(character, _from, () => {
                night.collide(character, rig);
                lifts.collide(character, rig);
                trees.collide(character, rig);
                if (MILL) game.course?.collide(character, rig);
            });
        }
        npcs.update(dt, rig);
        wakes.update(dt);
        chargeSpray.update(dt);
        thudPuff(spray, character);
        for (const r of npcs.riders) thudPuff(spray, r.ch);
        hound.update(dt);
        combat.update(dt);
        features.run("step", dt);
        overs.update(character);
        tricks.update(dt, character);
        combat.report(tricks);
        hound.report(tricks);
        // After the trick system clears its events, so gate events reach the
        // sound and the HUD this frame.
        slalom.update(dt, character, tricks, rig.camera, sky);
        trees.update(dt, character, tricks, rig.camera);
        features.run("score", dt);
        net.update(tricks.events);
        runs.update(dt, character, input.runPressed);
        if (MILL && dt > 0 && runs.state === "free" && !runs.events.some(e => e.kind === "runEnd")) game.course.free(dt);
        for (const ev of runs.events) if (ev.kind === "runEnd") results.show(ev);
        if (!MILL) coach.update(dt, character, tricks.events, runs.state);
        sampleWeather(weather, character.position.x, character.position.z, S.snowfall);
        weather.windScale *= wind.update(dt, character.position, S.windDirection, trees, terrain.heightfield);
        if (!features.by.clips.playing) sfx.update(dt, character, tricks, rig.camera.position, lifts.solids);
        if (dt > 0) sfx.crowd(npcs.riders, rig.camera.position, character.position);
        music.update(dt, character);
        if (character.bailHit > 0) {
            hitStop = 0.12 + 0.16 * character.bailHit;
            snowBurst(spray, character, 60 + 120 * character.bailHit, 3.5 + 3 * character.bailHit);
        } else if (character.pop > 0.15) {
            snowBurst(spray, character, 10 + 40 * character.pop, 1.2 + 1.8 * character.pop);
        } else if (character.landImpact > 7) {
            snowBurst(spray, character, Math.min(70, character.landImpact * 4), 1 + character.landImpact * 0.12);
        }
        park.update(character.position.x, character.position.z, terrain);
        rails.update(rig.camera.position);
        hud.update(dt);
        updateMap(dt);
        // Pose and simulate before the contact pass: the footprints are stamped
        // at the boot's actual planted position, which only exists once the
        // figure has been solved.
        // When replay hands back a frozen frame its captured pose already
        // includes the previous contact sample. Advance only on a live tick.
        if (dt > 0) character.trackSink = contact._offset;
        figure.update(dt, spray);
        // Board base sits under the ankles, which the figure sinks into the snow.
        // The board's base sits 6 cm under the foot plant (the boot soles).
        character.boardLift = -figure.figure.sink - 0.06;
        contact.update(dt);
        tracks.update();
        const tChar = performance.now();

        _vel.copyFrom(character.velocity);
        // R3 or C: the default view. In Advanced, R3 is the Tail grab in the air.
        if (input.resetViewPressed && (input.scheme !== "advanced" || character.grounded || character.rail)) {
            if (character.speed < 1) {
                character._reverseView = character.pipeRide._uphill = false;
                rig.followHeading = character.pipeRide.camYaw() ?? character.facing;
            }
            rig.resetView(rig.followHeading ?? character.facing);
        }
        rig.update(dt, character.position, _vel, character.lean, character.speed01);
        features.run("camera", dt);
        if (game.photo.active) game.photo.frame();

        // Jitters the projection and republishes everything the screen-space
        // passes derive from the camera. Must be after the rig has moved and
        // before anything reads `scene.getTransformMatrix()` — which the depth
        // prepass and the beauty pass both do.
        post.update(dt, character.streak01, rig.distance);
        sky.update();
        sky.render(rig, time);
        shadows.update(rig.camera, sky.sunDir);
        // After the shadow refit, so the water and the ice carry this frame's
        // cascade matrices; before the terrain, so the brushes every spell
        // writes are in the staging array when the simulation pass runs.
        // Before the spray uploads (it emits the falling snow) and before the
        // render (it fills the light pool every lit material reads).
        night.update(dt, rig.camera, character.position, input.nightPressed);
        lifts.update(dt, rig.camera, character, rig);
        guns.update(dt, rig.camera, character);
        board.update(rig.camera.position);
        net.draw(rig.camera);
        features.run("draw", dt);
        board.fit(figure.figure.world, dt);
        const tSpells = performance.now();
        terrain.update(rig.camera.position, character.position, dt);
        const tTerrain = performance.now();
        // After the shadow refit, so the figure's uniforms carry this frame's
        // cascade matrices rather than last frame's.
        figure.sync(rig.camera.position);
        npcs.sync(rig.camera.position);
        weapons.update(figure.figure.world, character.weapon | 0, npcs.crowd, combat, figure.grip[1]);
        wake.update(dt);
        spray.update(dt, rig.camera.position);
        clods.update(dt, character, rig.camera.position);
        const tVfx = performance.now();

        if (render) {
            scene.render();
            post.endFrame();
        }
        const tRender = performance.now();

        mark("cpu character", tChar - tFrame);
        mark("cpu board", tSpells - tChar);
        mark("cpu terrain", tTerrain - tSpells);
        mark("cpu wake+spray", tVfx - tTerrain);
        mark("cpu submit", tRender - tVfx);
        mark("cpu total", tRender - tFrame);
        stats.gpuMs = engine.getGPUFrameTimeCounter().lastSecAverage / 1e6;

        endFrameDraws();
        stats.triangles =
            (terrain.mesh.metadata ? terrain.mesh.metadata.triangles : 0) +
            (S.showCharacter ? figure.triangles : 0) +
            npcs.riders.length * npcs.crowd.trianglesPerRider + npcs.crowd.gear.triangles +
            spray.liveCount * 2 + trees.triangles;

        sample(dtMs);
        checkSpike(dtMs);
        overlay.update(dtMs, engine);

        endFrame();
    };
    let frameErrors = 0;
    const loop = () => {
        try {
            frame();
        } catch (err) {
            // Every error for the first few, then one in a hundred, so a bug that
            // fires every frame cannot flood the console.
            if (frameErrors++ < 5 || frameErrors % 100 === 0) console.error(`Frame error ${frameErrors}:`, err);
        }
    };
    engine.runRenderLoop(loop);

    /** Stop the clock: time then moves only through `ride`. */
    const stop = () => engine.stopRenderLoop(loop);
    const resume = () => {
        prev = performance.now();
        engine.runRenderLoop(loop);
    };
    /**
     * Ride for `seconds` of game time in fixed steps, as fast as the machine
     * allows, with everything the real frame does. For tests, after `stop()`.
     * `drive(input, t)` sets the controls each step after the pad and keys are
     * read; `each(t)` runs after each step and ends the ride by returning true;
     * `render` draws every step (otherwise one in six, for the GPU's readbacks).
     */
    const ride = async (seconds, { fps = 60, drive: hands = null, each = null, render = false } = {}) => {
        const n = Math.max(1, Math.round(seconds * fps));
        let i = 0;
        for (; i < n; i++) {
            drive = hands ? (inp) => hands(inp, i / fps) : null;
            const draw = render || i % 6 === 0;
            if (draw) engine.beginFrame();
            try {
                frame(1000 / fps, draw);
            } finally {
                if (draw) engine.endFrame();
            }
            if (draw) await new Promise((r) => setTimeout(r, 0));
            // The ground under a fast rider arrives by GPU readback: wait for it.
            const p = character.position, hf = terrain.heightfield;
            for (let k = 0; k < 200 && !hf.covers(p.x, p.z); k++) {
                terrain.update(rig.camera.position, p, 0);
                await new Promise((r) => setTimeout(r, 5));
            }
            if (each?.((i + 1) / fps)) break;
        }
        drive = null;
        return i / fps;
    };

    await loading.done();
    if (MILL) runs.start("mill");
    setTimeout(() => overlay.resetSpikes(), 800);

    globalThis.SNOWFLOW = Object.assign(game, { perfStats: stats, stop, resume, ride });
}

/** A ring of powder kicked up around the board: jumps, landings, bails. */
function snowBurst(spray, ch, count, force) {
    const p = ch.position;
    for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 0.2 + Math.random() * 0.7;
        const out = force * (0.3 + Math.random() * 0.7);
        spray.emit(
            p.x + Math.cos(a) * r, p.y + 0.05 + Math.random() * 0.3, p.z + Math.sin(a) * r,
            Math.cos(a) * out + ch.velocity.x * 0.35,
            0.8 + Math.random() * force * 0.8,
            Math.sin(a) * out + ch.velocity.z * 0.35,
            0.06 + Math.random() * 0.1,
            0.8 + Math.random() * 1.4,
            0,
            3.5
        );
    }
}

boot().catch((err) => {
    console.error(err);
    loading.fail("Startup failed — see console.");
});
