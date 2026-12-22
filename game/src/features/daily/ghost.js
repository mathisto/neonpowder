/**
 * The ghost: a recorded run ridden again beside the player, as a translucent
 * neon rider. The recording plays through the snapshot interpolation of rooms
 * (playback.js), poses a Puppet like every other rider's (npc/crowd.js), and
 * draws one rider's worth of the crowd's mesh with a shader of its own.
 *
 * The ghost touches nothing and nothing touches it.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color3, Vector3 } from "@babylonjs/core/Maths/math";

import { whenReady } from "../../core/gpuUtil.js";
import { Crowd, Puppet, newPuppetState } from "../../npc/crowd.js";
import { loadModel } from "../../core/model.js";
import { NameTags } from "../../net/nameTags.js";
import { Playback } from "./playback.js";

import ghostFrag from "./ghost.fragment.wgsl?raw";

const TEX_W = 24;
/** Ground farther than this from the rider is not worth posing on, m. */
const REACH = 300;

const _tag = new Vector3();

export class Ghost {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        /** @type {import("./codec.js").Run|null} */
        this.run = null;
        /** Shown this frame. */
        this.visible = false;
        /** How far down the hill it is ahead of the player, m. */
        this.ahead = 0;
        /** Its score at this moment of the run. */
        this.points = 0;
        this._state = newPuppetState();
        this._normal = new Vector3(0, 1, 0);
        this._groundAt = (x, z) => (this.game.terrain.heightfield.covers(x, z) ? this.game.terrain.heightAt(x, z) : NaN);

        const { scene, npcs } = game;
        ShaderStore.ShadersStoreWGSL.ghostPixelShader = ghostFrag;
        // The crowd's writer, on a crowd of one.
        this._tex = new Float32Array(TEX_W * 4 * 4);
        this.tex = RawTexture.CreateRGBATexture(this._tex, TEX_W, 4, scene, false, false,
            Constants.TEXTURE_NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT);
        this.puppet = new Puppet({ _tex: this._tex, _write: Crowd.prototype._write }, 0, game.terrain);

        const mesh = (this.mesh = oneRider(npcs.crowd.mesh, scene));
        const mat = (this.material = new ShaderMaterial("ghost", scene, { vertex: "npc", fragment: "ghost" }, {
            attributes: ["position", "normal", "uv", "aux", "boneIdx", "boneWt", "npc"],
            uniforms: ["viewProjection", "cameraPos", "tint", "light", "opacity", "time"],
            samplers: ["npcTex"],
            shaderLanguage: ShaderLanguage.WGSL,
            needAlphaBlending: true,
        }));
        mat.backFaceCulling = false;
        // Depth first, so the arms and the far leg do not show through the body.
        mat.needDepthPrePass = true;
        mat.alphaMode = Constants.ALPHA_COMBINE;
        mat.needAlphaBlending = () => true;
        mat.setTexture("npcTex", this.tex);
        mesh.material = mat;
        const pre = (this._pre = new ShaderMaterial("ghostPrepass", scene, { vertex: "npcPrepass", fragment: "prepassMoving" }, {
            attributes: ["position", "boneIdx", "boneWt", "npc"],
            uniforms: ["viewProjection"],
            samplers: ["npcTex"],
            shaderLanguage: ShaderLanguage.WGSL,
        }));
        pre.backFaceCulling = false;
        pre.setTexture("npcTex", this.tex);
        game.depthPass.registerCaster(mesh, pre);
        mesh.isVisible = false;

        this.tags = new NameTags();
        this.tags.root.classList.add("daily-tags");
        this._time = 0;
        this._still = matchMedia("(prefers-reduced-motion: reduce)");
    }

    async warmUp() {
        addBoard(this.mesh, (await loadModel("gear")).parts.board);
        await whenReady(this.material, "ghost", [this.mesh, false]);
        await whenReady(this._pre, "ghost prepass", [this.mesh, false]);
    }

    /**
     * Ride `run` beside the player from now on, or nothing.
     * @param {import("./codec.js").Run|null} run
     * @param {{ name?: string, rgb?: number[] }} [as]
     */
    race(run, { name = "", rgb = [1, 1, 1] } = {}) {
        this.run = run;
        this.play = run ? new Playback(run) : null;
        this.name = name;
        this.ahead = 0;
        this.points = 0;
        this.puppet._fresh = true;
        this.tags.remove("ghost");
        if (run) {
            this.tags.set("ghost", name, rgb);
            this.material.setColor3("tint", new Color3(rgb[0], rgb[1], rgb[2]));
        } else {
            this._hide();
        }
    }

    _hide() {
        this.visible = false;
        this.mesh.isVisible = false;
        this.tags.place("ghost", _tag.set(0, -1e6, 0), "", this.game.scene, this.game.rig.camera);
    }

    /** @param {number} t seconds into the run @param {number} dt */
    draw(t, dt) {
        if (!this.run) return;
        const g = this.game, q = g.character.position, cam = g.rig.camera.position;
        this.points = this.play.pointsAt(t);
        const over = t - this.play.length;
        const s = this.play.at(t, this._groundAt);
        this.ahead = s.z - q.z;
        const d = Math.hypot(s.x - q.x, s.z - q.z);
        if (over > 1.5 || d > REACH || !Number.isFinite(s.y)) {
            this._hide();
            this.puppet._fresh = true;
            return;
        }
        const n = this._normal, w = this._state;
        if (s.grounded) g.terrain.normalAt(s.x, s.z, n);
        else if (s.rail) n.set(0, 1, 0);
        // The board eases between slopes, as the controller's does.
        const k = this.puppet._fresh ? 1 : 1 - Math.exp(-10 * dt);
        w.nx += (n.x - w.nx) * k; w.ny += (n.y - w.ny) * k; w.nz += (n.z - w.nz) * k;
        const l = Math.hypot(w.nx, w.ny, w.nz) || 1;
        w.nx /= l; w.ny /= l; w.nz /= l;
        w.x = s.x; w.y = s.y; w.z = s.z; w.vx = s.vx; w.vz = s.vz;
        w.facing = s.facing; w.sw = s.switch ? 1 : 0;
        w.edge = s.edge; w.lean = s.lean; w.air = s.air01; w.crouch = 0;
        w.grab = s.grab; w.spin = s.spin; w.flip = s.flip; w.bail = s.bail;
        this.puppet.pose(w, dt || 1e-4);
        this.tex.update(this._tex);

        this.visible = this.mesh.isVisible = true;
        if (!this._still.matches) this._time += dt;
        const m = this.material, night = g.night.amount;
        // Thin over the player and right at the camera, so it never hides the ride.
        const clear = Math.min(1, Math.max(0, (d - 0.6) / 2.4)) * 0.75 + 0.25;
        const eye = Math.min(1, Math.max(0, (Math.hypot(s.x - cam.x, s.y + 1 - cam.y, s.z - cam.z) - 1.5) / 3));
        m.setVector3("cameraPos", cam);
        m.setFloat("light", g.night._daySun * (0.24 * (1 - night) + 0.07 * night));
        m.setFloat("opacity", clear * eye * Math.min(1, Math.max(0, 1 - over / 1.5)));
        m.setFloat("time", this._time % 1000);
        this.tags.place("ghost", _tag.set(s.x, s.y + 2.3, s.z), "", g.scene, g.rig.camera);
    }
}

/** A crowd board, bindings and all, on the ghost's board bone (column 18 of the crowd's texture; npcSkin.wgsl). */
function addBoard(mesh, part) {
    const n = part.position.length / 3, from = mesh.getTotalVertices();
    const each = (...v) => Float32Array.from({ length: n * v.length }, (_, i) => v[i % v.length]);
    const more = { position: part.position, normal: part.normal, uv: part.uv, aux: each(6, 0.9), boneIdx: each(18, 0, 0, 0), boneWt: each(1, 0, 0, 0), npc: each(0, 1) };
    const index = [...mesh.getIndices(), ...Array.from(part.index, (i) => i + from)];
    // All of them read before any is written: a new length for one is a new length for the mesh.
    const was = Object.keys(more).map((k) => mesh.getVerticesData(k));
    Object.entries(more).forEach(([k, v], i) => {
        const all = new Float32Array(was[i].length + v.length);
        all.set(was[i]);
        all.set(v, was[i].length);
        mesh.setVerticesData(k, all, false, v.length / n);
    });
    mesh.setIndices(index);
}

/** The first rider's share of the crowd's merged mesh. */
function oneRider(crowd, scene) {
    const n = crowd.metadata.verticesPerRider;
    const take = (kind, size) => new Float32Array(crowd.getVerticesData(kind).slice(0, n * size));
    const mesh = new Mesh("ghost", scene);
    const vd = new VertexData();
    vd.positions = take("position", 3);
    vd.normals = take("normal", 3);
    vd.uvs = take("uv", 2);
    vd.indices = crowd.getIndices().slice(0, crowd.metadata.trianglesPerRider * 3);
    vd.applyToMesh(mesh, false);
    for (const [kind, size] of [["aux", 2], ["boneIdx", 4], ["boneWt", 4], ["npc", 2]]) {
        mesh.setVerticesData(kind, take(kind, size), false, size);
    }
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.renderingGroupId = 2;
    return mesh;
}
