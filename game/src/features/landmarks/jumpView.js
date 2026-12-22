/**
 * The big jumps as the rider sees them: the structures of the nearest ones
 * (jumpSite.js), a beam of light into the sky over each tower, the camera that
 * pulls back over a flight, and the snow and sound of the launch and landing.
 */

import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Color3 } from "@babylonjs/core/Maths/math.color";

import { expDamp } from "../../core/camera.js";
import { whenReady } from "../../core/gpuUtil.js";
import { JUMP } from "../../world/reserve.js";
import { ParkMesh, parkware } from "../../render/parkware/parkware.js";
import { buildJump, jumpBanner, jumpLamps, jumpSolids, TOWER } from "./jumpSite.js";
import { Build, GroundLine, registerSolid, worldMesh } from "./kit.js";
import beamVert from "./beam.vertex.wgsl?raw";
import beamFrag from "./beam.fragment.wgsl?raw";

/** Jumps drawn at once: neighbors across the hill start at other heights. */
const POOL = 2;
const BEAM_H = 420;

export class JumpView {
    constructor(game, material) {
        this.game = game;
        this.slots = [];
        for (let i = 0; i < POOL; i++) {
            const mesh = worldMesh("jump" + i, game.scene, material);
            new Build().apply(mesh);
            mesh.isVisible = false;
            registerSolid(game, mesh, "jump" + i);
            // The park keeps this material lit and loaded: it is that of its rails.
            const banner = new ParkMesh("jumpBanner" + i, game, { cascades: 0, material: game.rails.material });
            banner.mesh.isVisible = false;
            this.slots.push({ mesh, banner, site: null, line: null, best: 0, built: false, solids: [], lamps: [] });
        }
        ShaderStore.ShadersStoreWGSL.lmBeamVertexShader = beamVert;
        ShaderStore.ShadersStoreWGSL.lmBeamPixelShader = beamFrag;
        const m = (this.beamMat = new ShaderMaterial("lmBeam", game.scene, { vertex: "lmBeam", fragment: "lmBeam" }, {
            attributes: ["position", "normal", "uv"],
            uniforms: ["viewProjection", "cameraPos", "strength", "tint"],
            shaderLanguage: ShaderLanguage.WGSL,
            needAlphaBlending: true,
        }));
        m.backFaceCulling = false;
        m.disableDepthWrite = true;
        m.alphaMode = Constants.ALPHA_ADD;
        m.needAlphaBlending = () => true;
        m.setColor3("tint", new Color3(1, 0.2, 0.75));
        m.setFloat("strength", 0);
        this.beams = new Mesh("lmBeams", game.scene);
        this.beams.renderingGroupId = 2;
        this.beams.alwaysSelectAsActiveMesh = true;
        this.beams.doNotSyncBoundingInfo = true;
        this.beams.isPickable = false;
        this.beams.material = m;
        this._beams([]);
        /** Camera blend toward the flight view, 0..1. */
        this.k = 0;
        this.calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)");
    }

    async warmUp() {
        await whenReady(this.slots[0].mesh.material, "landmarks", [this.slots[0].mesh, false]);
        await whenReady(this.beamMat, "landmark beams", [this.beams, false]);
    }

    /** Hand the slots to `sites`, nearest first, and build what has ground under it. */
    place(sites, best) {
        let dirty = false;
        const want = sites.slice(0, POOL);
        for (const slot of this.slots) {
            if (slot.site && !want.includes(slot.site)) {
                Object.assign(slot, { site: null, line: null, built: false, solids: [], lamps: [] });
                slot.mesh.isVisible = slot.banner.mesh.isVisible = false;
                dirty = true;
            }
        }
        for (const site of want) {
            if (this.slots.some((s) => s.site === site)) continue;
            const slot = this.slots.find((s) => !s.site);
            slot.site = site;
            slot.line = new GroundLine(this.game.terrain.heightfield, site.x, site.z0, site.len);
        }
        for (const slot of this.slots) {
            if (!slot.site || (slot.built && slot.best === best) || !slot.line.ready() || !parkware()) continue;
            buildJump(slot.site, (z) => slot.line.y(z), best).apply(slot.mesh);
            slot.mesh.isVisible = true;
            if (!slot.built) slot.banner.fill(jumpBanner(slot.site, (z) => slot.line.y(z)));
            slot.banner.mesh.isVisible = true;
            slot.solids = jumpSolids(slot.site).map((o) => ({ ...o, top: slot.line.y(o.z) + o.h }));
            slot.lamps = jumpLamps(slot.site);
            slot.built = true;
            slot.best = best;
            dirty = true;
        }
        if (dirty) this._beams(this.slots.filter((s) => s.built));
        return dirty;
    }

    _beams(slots) {
        const pos = [], nrm = [], uv = [], idx = [];
        for (const s of slots) {
            const y = s.line.y(s.site.z0 + TOWER.U) + TOWER.H + 4;
            for (const m of [-1, 1]) {
                const b = pos.length / 3;
                for (const [a, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
                    pos.push(s.site.x + m * TOWER.V, y, s.site.z0 + TOWER.U);
                    nrm.push(1.1, 9, BEAM_H);
                    uv.push(a, t);
                }
                idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
            }
        }
        if (!idx.length) {
            pos.push(0, -1e4, 0); nrm.push(0, 0, 0); uv.push(0, 0); idx.push(0, 0, 0);
        }
        const vd = new VertexData();
        vd.positions = pos; vd.normals = nrm; vd.uvs = uv; vd.indices = idx;
        vd.applyToMesh(this.beams, true);
        this.beams.isVisible = slots.length > 0;
    }

    /** After the camera rig: pull back and up over a flight, and look down the hill at the landing. */
    camera(dt, flight) {
        const { rig, character: ch } = this.game;
        let want = 0;
        if (flight && flight.t > 0.25) {
            // Back in place by the time the board touches: about 1.3 s out.
            const drop = ch.position.y - ch.groundY;
            const closing = -(ch.vy - (ch.velocity.z * -0.3));
            const left = closing > 0.5 ? drop / closing : 99;
            want = left > 1.5 ? Math.min(1, drop / 9) : 0;
        }
        this.k = expDamp(this.k, want, want > this.k ? 1.7 : 3.1, dt);
        const k = this.k * (this.calm?.matches ? 0.35 : 1);
        if (k < 0.002) return;
        const cam = rig.camera, sy = Math.sin(rig.yaw), cy = Math.cos(rig.yaw);
        cam.position.x -= (sy * 9 + cy * 1.6) * k;
        cam.position.z -= (cy * 9 - sy * 1.6) * k;
        cam.position.y += 5.2 * k;
        cam.rotation.x += 0.2 * k;
        cam.fov *= 1 + 0.1 * k;
    }

    /** Snow off the lip, and a landing that throws a wall of it. */
    launchSnow(speed) {
        const { spray, character: ch } = this.game, p = ch.position;
        for (let i = 0; i < 70; i++) {
            const v = (Math.random() - 0.5) * 3;
            spray.emit(p.x + v, p.y + 0.1, p.z - Math.random() * 3, v * 1.2 + (Math.random() - 0.5) * 2, 1.5 + Math.random() * 4.5,
                speed * (0.25 + 0.35 * Math.random()), 0.1 + Math.random() * 0.22, 0.9 + Math.random() * 0.9, 0, 1.2, 0.8);
        }
    }

    landSnow(k) {
        const { spray, character: ch } = this.game, p = ch.position;
        const n = Math.round(90 + 150 * k);
        for (let i = 0; i < n; i++) {
            const side = Math.random() < 0.5 ? -1 : 1, a = Math.random();
            spray.emit(p.x + side * Math.random() * 1.2, p.y + 0.15, p.z - Math.random() * 2.5,
                side * (2 + 9 * a * k) + (Math.random() - 0.5) * 3, 2 + (3 + 6 * k) * Math.random(), ch.velocity.z * (0.2 + 0.4 * Math.random()),
                0.12 + Math.random() * 0.34, 1 + Math.random() * 1.3, 0, 1.4, 0.85);
        }
    }

    draw(sun, day) {
        const cam = this.game.rig.camera;
        this.beamMat.setVector3("cameraPos", cam.position);
        this.beamMat.setFloat("strength", sun * (0.05 + 0.2 * (1 - day)));
    }
}

