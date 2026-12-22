/**
 * The inside of the tunnel whale: the arch and its floor (bore.fragment.wgsl),
 * a light strip along each wall, and the camera kept under the roof.
 *
 * The snow's own shaders drop every pixel inside the bore (`tunnelCut` in
 * world/reserve.js), and this shell is drawn only where there is snow above
 * it, so the mouths and the slot are cut to whatever shape the whale has there.
 */

import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";

import { whenReady } from "../../core/gpuUtil.js";
import { archHeight, TUNNEL, tunnelCutWGSL, tunnelHeight } from "../../world/reserve.js";
import { Build, CYAN, litMaterial, MAGENTA, registerSolid, worldMesh } from "./kit.js";
import vert from "./bore.vertex.wgsl?raw";
import frag from "./bore.fragment.wgsl?raw";
import prepassFrag from "./borePrepass.fragment.wgsl?raw";
import clip from "./boreClip.wgsl?raw";

export class TunnelView {
    constructor(game, material) {
        this.game = game;
        this.tunnel = null;
        this.lamps = [];
        const cut = "#include<snowClipmap>\n" + tunnelCutWGSL() + clip;
        this.material = litMaterial(game, "lmBore", vert, frag.replace("TUNNEL_CUT_SOURCE", cut),
            ["position", "normal", "uv"], ["worldOrigin", "worldSize", "tunnelBore", "strip", "clock"], { samplers: ["heightTex"] });
        ShaderStore.ShadersStoreWGSL.lmBorePrepassPixelShader = prepassFrag.replace("TUNNEL_CUT_SOURCE", cut);
        this.prepass = new ShaderMaterial("lmBorePrepass", game.scene, { vertex: "lmBore", fragment: "lmBorePrepass" }, {
            attributes: ["position", "normal", "uv"], uniforms: ["viewProjection", "worldOrigin", "worldSize", "tunnelBore"],
            samplers: ["heightTex"], shaderLanguage: ShaderLanguage.WGSL,
        });
        this.prepass.backFaceCulling = false;
        for (const m of [this.material, this.prepass]) m.setTexture("heightTex", game.terrain.heightfield.heightTex);
        this.shell = worldMesh("bore", game.scene, this.material);
        shellMesh(this.shell, { x: 0, y: -1e4, z: 0, slope: -0.27 });
        game.depthPass.registerCaster(this.shell, this.prepass);
        this.strips = worldMesh("boreStrips", game.scene, material);
        new Build().apply(this.strips);
        registerSolid(game, this.strips, "boreStrips", false);
        this.shell.isVisible = this.strips.isVisible = false;
        /** Camera held under the roof, 0..1. */
        this.k = 0;
    }

    async warmUp() {
        await whenReady(this.material, "tunnel", [this.shell, false]);
        await whenReady(this.prepass, "tunnel prepass", [this.shell, false]);
    }

    place(t) {
        if (t === this.tunnel) return false;
        this.tunnel = t;
        this.shell.isVisible = this.strips.isVisible = !!t;
        this.lamps = [];
        if (!t) {
            this.game.terrain.tunnelBore.set(1e9, 0, 0, 0);
            return true;
        }
        this.game.terrain.tunnelBore.set(t.x, t.z, t.y, t.slope);
        shellMesh(this.shell, t);
        stripMesh(t).apply(this.strips);
        for (const [u, m] of [[-62, -1], [-62, 1], [-22, 1], [26, -1], [62, 1]]) {
            this.lamps.push({ key: t.site.key + ":" + u + m, x: t.x + m * (Math.abs(u) < 40 ? 17 : 13), z: t.z + u, h: 11 });
        }
        return true;
    }

    /** Lights for the pool: the strips on the rider inside, and the glow on the snow at each mouth. */
    lights(ch, inside, sun, night) {
        const t = this.tunnel, out = [];
        if (!t) return out;
        const p = ch.position, C = [0.05, 0.5, 1];
        if (inside) {
            const y = t.y + t.slope * (p.z - t.z) + 1.5;
            for (const m of [-1, 1]) out.push([t.x + m * 2.6, y, p.z + 1.2 * m, 9, ...C, sun * (0.55 + 0.5 * night)]);
        }
        if (night > 0.05 && Math.abs(p.z - t.z) < 220 && Math.abs(p.x - t.x) < 200) {
            for (const m of [-1, 1]) {
                const u = m * 36;
                out.push([t.x, t.y + t.slope * u + 1.7, t.z + u, 17, ...C, sun * 1.6 * night]);
            }
        }
        return out;
    }

    /** Keep the camera in the bore while the rider is in it. */
    camera(dt, inside) {
        const cam = this.game.rig.camera, t = this.tunnel;
        this.k += ((inside ? 1 : 0) - this.k) * (1 - Math.exp(-(inside ? 14 : 5) * dt));
        if (!t || this.k < 0.01) return;
        const c = cam.position, u = c.z - t.z, v = c.x - t.x;
        if (Math.abs(u) > TUNNEL.A) return;
        // The walls count wherever the whale stands higher than the camera beside the bore.
        const floor = t.y + t.slope * u, wall = tunnelHeight(u, TUNNEL.W);
        const lim = TUNNEL.W - 0.75;
        if (c.y < floor + wall + 0.4 && Math.abs(v) > lim && Math.abs(v) < TUNNEL.W + 4) c.x += (Math.sign(v) * lim + t.x - c.x) * this.k;
        const a = archHeight(Math.min(Math.abs(c.x - t.x), lim));
        if (tunnelHeight(u, 0) > a - 0.3) {
            const top = floor + a - 0.5;
            if (c.y > top) c.y += (top - c.y) * this.k;
        }
        if (c.y < floor + 0.7) c.y = floor + 0.7;
    }

    draw(clock, sun, night) {
        const t = this.tunnel;
        if (!t) return;
        const hf = this.game.terrain.heightfield, b = this.game.terrain.tunnelBore;
        for (const m of [this.material, this.prepass]) {
            m.setVector2("worldOrigin", hf.origin);
            m.setFloat("worldSize", hf.size);
            m.setVector4("tunnelBore", b);
        }
        this.material.setVector3("cameraPos", this.game.rig.camera.position);
        this.material.setFloat("strip", sun * (0.05 + 0.055 * night));
        this.material.setFloat("clock", clock);
        this.game.spray._pushShared(this.material);
    }
}

/** The arch, the floor and the sides of the slot, a little longer than the whale. */
function shellMesh(mesh, t) {
    const pos = [], nrm = [], uv = [], idx = [];
    const { A, W, ARCH, H, SLOT } = TUNNEL;
    const sl = Math.hypot(1, t.slope), up = [0, 1 / sl, -t.slope / sl];
    const add = (u, v, h, n, part, s) => {
        pos.push(t.x + v, t.y + t.slope * u + h, t.z + u);
        nrm.push(...n);
        uv.push(part, s);
    };
    const grid = (nu, nv, at) => {
        const b = pos.length / 3;
        for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) at(i / nu, j / nv);
        for (let i = 0; i < nu; i++) {
            for (let j = 0; j < nv; j++) {
                const a = b + i * (nv + 1) + j, c = a + nv + 1;
                idx.push(a, a + 1, c, a + 1, c + 1, c);
            }
        }
    };
    // The arch: points spaced evenly around it, not across it.
    const N = 40, arc = [[-W, -0.25, 0]];
    for (let j = 0; j <= N; j++) {
        const q = -Math.PI / 2 + (j / N) * Math.PI, v = W * Math.sin(q);
        arc.push([v, archHeight(v), 0]);
    }
    arc.push([W, -0.25, 0]);
    for (let j = 1; j < arc.length; j++) arc[j][2] = arc[j - 1][2] + Math.hypot(arc[j][0] - arc[j - 1][0], arc[j][1] - arc[j - 1][1]);
    const len = A + 0.5;
    grid(86, arc.length - 1, (a, b) => {
        const j = Math.round(b * (arc.length - 1)), [v, h, s] = arc[j];
        const p = arc[Math.max(0, j - 1)], q = arc[Math.min(arc.length - 1, j + 1)];
        const dv = q[0] - p[0], dh = q[1] - p[1], l = Math.hypot(dv, dh) || 1;
        add((a * 2 - 1) * len, v, h, [dh / l, -dv / l, 0], 0, s);
    });
    grid(86, 8, (a, b) => add((a * 2 - 1) * len, (b * 2 - 1) * W, 0, up, 1, b * W * 2));
    grid(72, 6, (a, b) => {
        const q = a * Math.PI * 2, u = SLOT.U + SLOT.A * Math.sin(q), v = SLOT.B * Math.cos(q);
        const nu = -Math.sin(q) / SLOT.A, nv = -Math.cos(q) / SLOT.B, l = Math.hypot(nu, nv);
        add(u, v, ARCH * 0.8 + b * (H + 0.6 - ARCH * 0.8), [nv / l, 0, nu / l], 2, q * 5);
    });
    const vd = new VertexData();
    vd.positions = pos;
    vd.normals = nrm;
    vd.uvs = uv;
    vd.indices = idx;
    vd.applyToMesh(mesh, true);
}

/** The strips along the walls, ribs of light over the bore, and markers at the way in. */
function stripMesh(t) {
    const b = new Build(), W = TUNNEL.W;
    const P = (u, v, h) => [t.x + v, t.y + t.slope * u + h, t.z + u];
    // Where the whale is high enough over the arch to hold a fitting.
    const covered = (u, v, h) => tunnelHeight(u, v) > h + 0.3;
    for (const m of [-1, 1]) {
        for (let u = -40; u < 40; u += 2) {
            const v = m * (W - 0.28);
            if (!covered(u, v, 0.8) || !covered(u + 2, v, 0.8)) continue;
            b.at(u / 15, 0.55).neon(P(u, v, 0.75), P(u + 2, v, 0.75), 0.05, CYAN, 6);
        }
        // Gates on the snow, leading in.
        for (let i = 0; i < 7; i++) {
            const u = -50 - i * 9, v = m * (W + 0.7 + i * 0.42);
            b.at(0, 0).bar(P(u, v, -0.4), P(u, v, 0.6), 0.045);
            b.at(-i / 7, 1).neon(P(u, v, 0.6), P(u, v, 1.7), 0.075, i % 2 ? CYAN : MAGENTA, 7);
        }
    }
    const rib = (u, k) => {
        const n = 18;
        for (let j = 0; j < n; j++) {
            const q0 = -1.42 + (j / n) * 2.84, q1 = -1.42 + ((j + 1) / n) * 2.84;
            const v0 = (W - 0.06) * Math.sin(q0), v1 = (W - 0.06) * Math.sin(q1);
            const h0 = archHeight(v0) - 0.08, h1 = archHeight(v1) - 0.08;
            if (!covered(u, v0, h0) || !covered(u, v1, h1)) continue;
            b.at(u / 15, 0.8).neon(P(u, v0, h0), P(u, v1, h1), 0.04, k, 5);
        }
    };
    for (let u = -30; u <= 30; u += 6) {
        if (Math.abs(u - TUNNEL.SLOT.U) < TUNNEL.SLOT.A + 0.6) continue;
        rib(u, Math.abs(u) === 30 ? MAGENTA : CYAN);
    }
    return b;
}
