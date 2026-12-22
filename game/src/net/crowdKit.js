/**
 * Remote riders drawn through the AI riders' crowd renderer, so a friend in
 * the room looks like a person (the player's own body, rig and pose solver)
 * instead of the block figure in remotePuppet.js.
 *
 * Same interface as PuppetKit: create({ name, color }) returns a puppet with
 * setState, setOutfit, setVisible, tagPosition and dispose; update(camera).
 *
 * The crowd has MAX_RIDERS slots shared with the AI riders. A remote player
 * takes precedence: if every slot is busy, one AI rider is retired to make
 * room. If that is still not possible, the block figure is the fallback.
 */

import { Vector3 } from "@babylonjs/core/Maths/math";

import { newPuppetState } from "../npc/crowd.js";
import { randomOutfit } from "../npc/outfits.js";
import { PuppetKit } from "./remotePuppet.js";

/** The rider's chosen color on the jacket, the rest from a stable seed. */
function outfitFor(color, name) {
    let seed = 2166136261;
    for (const ch of String(name || "rider")) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
    const o = randomOutfit(seed);
    const c = color || [0.9, 0.2, 0.6];
    o[0] = [c[0], c[1], c[2], o[0][3]];
    return o;
}

class CrowdRemote {
    constructor(kit, puppet, o) {
        this.kit = kit;
        this.puppet = puppet;
        this.state = newPuppetState();
        this.tagPosition = new Vector3();
        this._t = 0;
        this.setOutfit(o);
    }

    setOutfit(o) {
        this.kit.crowd.dress(this.puppet, outfitFor(o.color, o.name));
    }

    // The crowd draws a slot once it has been posed; nothing to hide before that.
    setVisible() {}

    setState(ps) {
        const s = this.state, p = ps.pose || {};
        s.x = ps.position.x; s.y = ps.position.y; s.z = ps.position.z;
        s.vx = p.vx || 0; s.vz = p.vz || 0;
        s.facing = ps.facing || 0;
        s.sw = p.switch ? 1 : 0;
        s.nx = ps.normal.x; s.ny = ps.normal.y; s.nz = ps.normal.z;
        s.edge = p.edge || 0; s.lean = p.lean || 0;
        s.crouch = p.crouch01 || 0; s.air = p.air01 || 0;
        s.grab = p.grab | 0; s.spin = p.spin || 0; s.flip = p.flip || 0;
        s.bail = p.bail || 0;
        s.atk = p.atk01 || 0; s.atkPhase = p.atkPhase || 0; s.atkKind = p.atkKind | 0;
        s.atkDirX = p.atkDirX || 0; s.atkDirZ = p.atkDirZ ?? 1; s.atkSide = p.atkSide | 0; s.weapon = p.weapon | 0;
        const t = performance.now() / 1000;
        const dt = this._t ? Math.min(0.1, t - this._t) : 1 / 60;
        this._t = t;
        this.puppet.pose(s, dt);
        this.tagPosition.set(s.x, s.y + 2.05, s.z);
    }

    dispose() {
        this.kit.crowd.release(this.puppet);
        this.kit.remotes.delete(this);
    }
}

export class CrowdPuppetKit {
    /**
     * @param {any} scene
     * @param {any} deps PuppetKit's deps, for the fallback figure
     * @param {import("../npc/npcs.js").NpcSystem} npcs
     */
    constructor(scene, deps, npcs) {
        this.scene = scene;
        this.deps = deps;
        this.npcs = npcs;
        this.crowd = npcs.crowd;
        this.remotes = new Set();
        this.fallback = null;
    }

    create(o) {
        let p = this.crowd.acquire(outfitFor(o.color, o.name), "board");
        if (!p && this.npcs.riders.length) {
            // Retire the AI rider farthest down the list to free its slot.
            this.npcs._remove(this.npcs.riders[this.npcs.riders.length - 1]);
            p = this.crowd.acquire(outfitFor(o.color, o.name), "board");
        }
        if (!p) {
            this.fallback ||= new PuppetKit(this.scene, { ...this.deps, lendBoard: (who) => this.crowd.gear.lend(outfitFor(who.color, who.name)), outfitFor });
            return this.fallback.create(o);
        }
        const r = new CrowdRemote(this, p, o);
        this.remotes.add(r);
        return r;
    }

    update(camera) {
        this.fallback?.update(camera);
    }

    dispose() {
        for (const r of [...this.remotes]) r.dispose();
        this.fallback?.dispose();
    }
}
