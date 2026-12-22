/**
 * Remote riders in the world.
 *
 * The interface is deliberately small so the AI-rider renderer can replace the
 * temporary figure below without the network code changing:
 *
 *   const kit = new PuppetKit(scene, { sky, night, depthPass });
 *   const p = kit.create({ name, color });   // color: [r, g, b] 0..1
 *   p.setState(state);                       // once a frame, see PuppetState
 *   p.setOutfit({ name, color });
 *   p.tagPosition                            // world point for the name tag
 *   p.dispose();
 *   kit.update(camera);                      // once a frame: lighting uniforms
 *
 * PuppetState (what setState reads; extra fields are ignored):
 *   position {x, y, z}       the rider's reference point on the snow (the controller's `position`)
 *   facing                   yaw of the board's nose, radians, 0 = +Z
 *   normal {x, y, z}         board plane normal
 *   pose {                   everything else the figure needs, all optional
 *     grounded, air01, crouch01, lean, edge, press01,
 *     spin, flip,            accumulated trick rotation, radians (the controller's fields)
 *     grab, grab01,          grab id held (0 = none) and its eased amount
 *     bail,                  seconds left in a bail (> 0 = down in the snow)
 *     rail, switch
 *   }
 *
 * The temporary figure: a board (lent by the crowd's gear, npc/gear.js, or a
 * plain plank without it) and a jointed block figure (legs, torso, arms,
 * helmet) in the rider's outfit color, lit by the board shader in prop mode so
 * it takes the sun, the sky and the night lamps like the gates do. It is drawn
 * into the depth prepass, so depth of field and reflections treat it as solid.
 * It casts no shadow.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Color3, Vector3, Matrix, Quaternion } from "@babylonjs/core/Maths/math";

import { S } from "../core/settings.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import { box } from "../world/night.js";

/** Matches the controller: the trick pivot above the board, metres. */
const PIVOT_H = 0.85;
/**
 * Board base above the reference point, metres. The local board sinks into the
 * track its own rider presses; a remote rider presses no track here, so its
 * board rides on top of the powder.
 */
const BOARD_LIFT = 0.04;

const DARK = [0.05, 0.05, 0.07];
const BOARD_BASE = [0.03, 0.03, 0.04];

const _x = new Vector3();
const _y = new Vector3();
const _z = new Vector3();
const _r = new Vector3();
const _n = new Vector3();
const _t = new Vector3();
const _m = new Matrix();
const _ms = new Matrix();
const _mf = new Matrix();
const _trick = new Matrix();
const _up = new Vector3(0, 1, 0);
/** Joint scratch for posing: no allocation per frame. */
const _j = Array.from({ length: 9 }, () => new Vector3());

/** Geometry for a unit segment along +Y, centered on the origin, 1 m long, `hw` half-width. */
function unitSegment(mesh, hw, hh) {
    const g = { pos: [], nrm: [], idx: [] };
    box(g, 0, -0.5, 0, 0, 0.5, 0, hw, hh);
    const vd = new VertexData();
    vd.positions = g.pos;
    vd.normals = g.nrm;
    vd.indices = g.idx;
    vd.applyToMesh(mesh, false);
}

export class PuppetKit {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {{ sky: any, night?: any, depthPass?: any, lendBoard?: (o: { name: string, color: number[] }) => any, outfitFor?: Function }} deps
     */
    constructor(scene, deps) {
        this.scene = scene;
        this.sky = deps.sky;
        this.night = deps.night;
        this.depthPass = deps.depthPass;
        this.lendBoard = deps.lendBoard;
        this.outfitFor = deps.outfitFor;
        /** Outfit materials by "r,g,b", made on first use and kept. */
        this._mats = new Map();
        this.dark = this._material("puppetDark", DARK);
        this.base = this._material("puppetBase", BOARD_BASE);
        this.prepass = this.depthPass ? new ShaderMaterial(
            "puppetPrepass", scene, { vertex: "boardPrepass", fragment: "prepassMoving" },
            { attributes: ["position"], uniforms: ["world", "viewProjection"], shaderLanguage: ShaderLanguage.WGSL }
        ) : null;
        this.puppets = new Set();
    }

    _material(name, rgb) {
        const mat = new ShaderMaterial(
            name, this.scene, { vertex: "board", fragment: "board" },
            {
                attributes: ["position", "normal"],
                uniforms: [
                    "world", "viewProjection", "cameraPos", "sunDir", "sunRadiance",
                    "shR", "ambientIntensity", "topColor", "stripeColor", "propMode", "glow", "glowColor",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = true;
        const c = new Color3(rgb[0], rgb[1], rgb[2]);
        mat.setColor3("topColor", c);
        mat.setColor3("stripeColor", c);
        mat.setFloat("propMode", 1);
        mat.setFloat("glow", 0);
        mat.setColor3("glowColor", c);
        this.night?.addConsumers(mat);
        return mat;
    }

    outfit(rgb) {
        const key = rgb.map((v) => v.toFixed(3)).join(",");
        let m = this._mats.get(key);
        if (!m) {
            m = this._material("puppetOutfit" + this._mats.size, rgb);
            this._mats.set(key, m);
        }
        return m;
    }

    /** @param {{ name: string, color: number[] }} o */
    create(o) {
        const p = new RemotePuppet(this, o);
        this.puppets.add(p);
        return p;
    }

    /** Draw a part into the depth prepass. */
    _cast(mesh) {
        if (!this.prepass) return;
        const rtt = this.depthPass.rtt;
        rtt.renderList.push(mesh);
        rtt.setMaterialForRendering(mesh, this.prepass);
    }

    _uncast(mesh) {
        if (!this.prepass) return;
        const list = this.depthPass.rtt.renderList;
        const i = list.indexOf(mesh);
        if (i >= 0) list.splice(i, 1);
    }

    /** Once a frame, after the camera has moved. */
    update(camera) {
        const sky = this.sky;
        const mats = [this.dark, this.base, ...this._mats.values()];
        for (const m of mats) {
            m.setVector3("cameraPos", camera.position);
            m.setVector3("sunDir", sky.sunDir);
            m.setColor3("sunRadiance", sky.sunRadiance);
            m.setArray4("shR", sky.sh);
            m.setFloat("ambientIntensity", S.ambientIntensity);
        }
    }

    dispose() {
        for (const p of [...this.puppets]) p.dispose();
    }
}

/** Part sizes: half width, half depth, metres. */
const PARTS = {
    board: [0.15, 0.016],
    thigh: [0.075, 0.08],
    shin: [0.065, 0.07],
    torso: [0.19, 0.13],
    head: [0.13, 0.13],
    arm: [0.055, 0.055],
};

export class RemotePuppet {
    constructor(kit, o) {
        this.kit = kit;
        const scene = kit.scene;
        this.root = new TransformNode("puppet", scene);
        this.root.rotationQuaternion = new Quaternion();
        /** World point above the helmet, for the name tag. */
        this.tagPosition = new Vector3();
        this.visible = true;
        this._parts = [];
        const part = (name, size, mat) => {
            const m = new Mesh("puppet-" + name, scene);
            unitSegment(m, size[0], size[1]);
            m.parent = this.root;
            m.material = mat;
            m.renderingGroupId = 1;
            m.rotationQuaternion = new Quaternion();
            kit._cast(m);
            this._parts.push(m);
            return m;
        };
        const outfit = kit.outfit(o.color);
        this.lent = kit.lendBoard?.(o) ?? null;
        this.board = this.lent ? null : part("board", PARTS.board, outfit);
        this.thighs = [part("thighL", PARTS.thigh, kit.dark), part("thighR", PARTS.thigh, kit.dark)];
        this.shins = [part("shinL", PARTS.shin, kit.dark), part("shinR", PARTS.shin, kit.dark)];
        this.torso = part("torso", PARTS.torso, outfit);
        this.head = part("head", PARTS.head, kit.dark);
        this.arms = [part("armL", PARTS.arm, outfit), part("armR", PARTS.arm, outfit)];
        this.name = o.name;
        this.color = o.color;
        this._seg = new Vector3();
        this._tagLocal = new Vector3(0, 2, 0);
    }

    setOutfit(o) {
        if (o.name) this.name = o.name;
        if (o.color) {
            this.color = o.color;
            const m = this.kit.outfit(o.color);
            if (this.board) this.board.material = m;
            this.lent?.dress(this.kit.outfitFor(this.color, this.name));
            this.torso.material = m;
            for (const a of this.arms) a.material = m;
        }
    }

    setVisible(v) {
        if (v === this.visible) return;
        this.visible = v;
        for (const m of this._parts) m.setEnabled(v);
        if (this.lent) this.lent.visible = v;
    }

    /** Lay a unit segment mesh from local point a to local point b. */
    _segment(mesh, a, b) {
        b.subtractToRef(a, this._seg);
        const len = this._seg.length() || 1e-4;
        this._seg.scaleInPlace(1 / len);
        mesh.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        mesh.scaling.set(1, len, 1);
        // Shortest rotation from +Y to the segment.
        const d = Vector3.Dot(_up, this._seg);
        if (d < -0.9999) {
            mesh.rotationQuaternion.set(1, 0, 0, 0);
        } else {
            Vector3.CrossToRef(_up, this._seg, _t);
            mesh.rotationQuaternion.set(_t.x, _t.y, _t.z, 1 + d).normalize();
        }
    }

    /** @param {{ position: {x,y,z}, facing: number, normal?: {x,y,z}, pose?: object }} s */
    setState(s) {
        const pose = s.pose || {};
        const nIn = s.normal || _up;
        _n.set(nIn.x, nIn.y, nIn.z).normalize();
        const facing = s.facing || 0;

        // Board frame, as board.js builds it: z along the nose, y the normal.
        _z.set(Math.sin(facing), 0, Math.cos(facing));
        const dn = Vector3.Dot(_z, _n);
        _z.set(_z.x - _n.x * dn, _z.y - _n.y * dn, _z.z - _n.z * dn).normalize();
        Vector3.CrossToRef(_n, _z, _x).normalize();
        const edge = pose.edge || 0;
        const c = Math.cos(edge), sn = Math.sin(edge);
        _y.set(_n.x * c + _x.x * sn, _n.y * c + _x.y * sn, _n.z * c + _x.z * sn);
        Vector3.CrossToRef(_y, _z, _x).normalize();

        const p = s.position;
        let bx = p.x + _n.x * BOARD_LIFT, by = p.y + _n.y * BOARD_LIFT, bz = p.z + _n.z * BOARD_LIFT;
        const spin = pose.spin || 0, flip = pose.flip || 0;
        if (spin !== 0 || flip !== 0) {
            // The controller's trick matrix: spin about the normal, then flip
            // about the lateral axis, around a pivot above the board.
            _r.set(Math.cos(facing), 0, -Math.sin(facing));
            Matrix.RotationAxisToRef(_n, spin, _ms);
            Matrix.RotationAxisToRef(_r, -flip, _mf);
            _ms.multiplyToRef(_mf, _trick);
            const qx = p.x + _n.x * PIVOT_H, qy = p.y + _n.y * PIVOT_H, qz = p.z + _n.z * PIVOT_H;
            Vector3.TransformNormalToRef(_x, _trick, _x);
            Vector3.TransformNormalToRef(_y, _trick, _y);
            Vector3.TransformNormalToRef(_z, _trick, _z);
            Vector3.TransformNormalFromFloatsToRef(bx - qx, by - qy, bz - qz, _trick, _t);
            bx = qx + _t.x; by = qy + _t.y; bz = qz + _t.z;
        }
        Matrix.FromValuesToRef(
            _x.x, _x.y, _x.z, 0,
            _y.x, _y.y, _y.z, 0,
            _z.x, _z.y, _z.z, 0,
            0, 0, 0, 1,
            _m
        );
        Quaternion.FromRotationMatrixToRef(_m, this.root.rotationQuaternion);
        this.root.position.set(bx, by, bz);

        if (this.lent) {
            this.root.computeWorldMatrix(true).copyToArray(this.lent.m);
            this.lent.visible = this.visible;
        }
        this._pose(pose);

        // Name tag: above the helmet, in world space.
        Vector3.TransformCoordinatesFromFloatsToRef(
            this._tagLocal.x, this._tagLocal.y, this._tagLocal.z,
            this.root.computeWorldMatrix(true), this.tagPosition
        );
    }

    /**
     * Pose the block figure in the board's frame: x across (the rider's chest
     * side), y up the board normal, z toward the nose. Feet sit on the board.
     */
    _pose(pose) {
        const crouch = Math.max(pose.crouch01 || 0, (pose.air01 || 0) * 0.35, (pose.grab01 || 0) * 0.8);
        const bail = Math.min(1, (pose.bail || 0) / 0.6);
        const lean = pose.lean || 0;
        const front = pose.switch ? -1 : 1;
        const [foot, hip, knee, chest, neck, top, sh, hand, aim] = _j;

        if (this.board) this._segment(this.board, foot.set(0, 0.016, -0.78), hip.set(0, 0.016, 0.78));

        // Hips drop with the crouch; knees go forward over the toes. A bail
        // tips the whole body over onto the snow beside the board.
        const hipH = 0.92 - 0.34 * crouch - 0.55 * bail;
        const hipX = 0.04 * crouch + 0.45 * bail;
        for (let i = 0; i < 2; i++) {
            const side = i === 0 ? -1 : 1;
            foot.set(0, 0.05, 0.26 * side);
            hip.set(hipX, hipH, 0.11 * side);
            knee.set(
                (foot.x + hip.x) / 2 + 0.07 + 0.2 * crouch,
                (foot.y + hip.y) / 2 + 0.02,
                (foot.z + hip.z) / 2 + 0.03 * side
            );
            this._segment(this.shins[i], foot, knee);
            this._segment(this.thighs[i], knee, hip);
        }

        // Torso leans toward the chest side with the crouch and the carve, and
        // lies flat in a bail.
        const tl = 0.15 * crouch + 0.12 * lean + 0.75 * bail;
        const sx = Math.sin(tl), cy = Math.cos(tl);
        hip.set(hipX, hipH, 0);
        chest.set(hipX + sx * 0.58, hipH + cy * 0.58, 0.02 * front);
        this._segment(this.torso, hip, chest);
        neck.set(chest.x + sx * 0.04, chest.y + cy * 0.04, chest.z);
        top.set(chest.x + sx * 0.3, chest.y + cy * 0.3, chest.z);
        this._segment(this.head, neck, top);
        this._tagLocal.set(top.x, top.y + 0.35, top.z);

        // Arms: out for balance on the snow, the front hand down to the board
        // in a grab, flung up in a bail.
        const grab = pose.grab ? (pose.grab01 || 1) : 0;
        for (let i = 0; i < 2; i++) {
            const side = i === 0 ? -1 : 1;
            sh.set(chest.x - 0.02, chest.y - 0.06, 0.2 * side);
            hand.set(sh.x + 0.12, sh.y - 0.42 + 0.1 * (pose.air01 || 0), sh.z + 0.22 * side);
            if (grab > 0 && side === front) {
                aim.set(0.14, 0.06, 0.32 * side);
                Vector3.LerpToRef(hand, aim, grab, hand);
            }
            if (bail > 0) {
                aim.set(sh.x + 0.1, sh.y + 0.45, sh.z + 0.15 * side);
                Vector3.LerpToRef(hand, aim, bail, hand);
            }
            this._segment(this.arms[i], sh, hand);
        }
    }

    dispose() {
        for (const m of this._parts) {
            this.kit._uncast(m);
            m.dispose();
        }
        this.lent?.dispose();
        this.root.dispose();
        this.kit.puppets.delete(this);
    }
}
