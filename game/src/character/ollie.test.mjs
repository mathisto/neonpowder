import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({
    resolve(s, context, next) {
        return next(s.startsWith("@babylonjs/") && !s.endsWith(".js") ? s + ".js" : s, context);
    },
    load(url, context, next) {
        return url.includes(".wgsl") ? { format: "module", shortCircuit: true, source: 'export default ""' } : next(url, context);
    },
});
const { CharacterController } = await import("./controller.js");
const { lessonMode } = await import("../features/goals/season.js");
const { Heli } = await import("../features/machines/heli.js");
const { ROTOR, SKID } = await import("../features/machines/meshes.js");
const rig = { chaseYaw: 0, addTrauma() {} };
function rider(floor = () => 0) {
    const c = new CharacterController({ heightAt: floor, normalAt: (x,z,n) => n.set(0,1,0) });
    c.input = { moveX: 0, moveZ: 0, spinAxis: 0, flipAxis: 0, tuck: 0, brake: 0, grab: 0, powerCarve: 0 };
    c.grounded = true;
    return c;
}
for (const hz of [30,60,144]) {
    const h = 1 / hz;
    function slope(grade, glide, speed = 0) {
        const c = rider((x, z) => -grade * z);
        c.terrain.normalAt = (x, z, n) => n.set(0, 1, grade).normalize();
        c.realGlide = glide;
        c.velocity.z = c.speed = speed;
        return c;
    }
    test("tuck reduces air resistance without thrust in real glide at " + hz, () => {
        const rest = slope(0, true), upright = slope(.27, true), tucked = slope(.27, true);
        const packed = slope(.27, true), flat = slope(0, true, 10);
        rest.input.tuck = tucked.input.tuck = flat.input.tuck = 1;
        packed.snowDrag = 0.85;
        for (const c of [rest, upright, tucked, packed, flat]) {
            for (let i = 0; i < 6 * hz; i++) c.update(h, rig);
        }
        assert.equal(rest.speed, 0);
        assert.ok(flat.speed < 10 && flat.speed > 0);
        assert.ok(upright.speed > 11.3 && upright.speed < 11.4);
        assert.ok(tucked.speed > upright.speed && tucked.speed < 11.6);
        assert.ok(packed.speed > upright.speed);
        rest.input.jumpHeld = true;
        rest.update(h, rig);
        rest.input.jumpHeld = false;
        rest.update(h, rig);
        assert.ok(rest.velocity.z > 0.9 && !rest.grounded);
    });
    test("both glide models can pass the two-turn lesson on the reference grade at " + hz, () => {
        for (const glide of [false, true]) {
            const c = slope(.27, glide);
            const lesson = lessonMode();
            const runs = {
                stats: {},
                game: {
                    character: c,
                    placeRider(x, z, { speed }) { c.velocity.z = c.speed = speed; },
                },
                finish(msg) { this.result = msg; },
            };
            lesson.start(runs);
            let i = 0;
            for (; i < lesson.seconds * hz && !runs.result; i++) {
                const goal = c.position.z < 14 ? 3 : c.position.z < 34 ? -3 : 0;
                const steer = 3 * (Math.atan2(goal - c.position.x, 6) - c.facing);
                c.input.moveX = Math.max(-1, Math.min(1, steer));
                c.update(h, rig);
                lesson.update(h, runs);
            }
            if (process.env.MEASURE) console.log({ hz, glide, lessonSeconds: i * h });
            assert.ok(runs.stats.lesson.passed && i * h < lesson.seconds);
        }
    });
    function release(c) {
        c.input.jumpHeld = true;
        for (let i = 0; i < 0.7 * hz; i++) c.update(h,rig);
        c.input.jumpHeld = false;
        c.update(h,rig);
        assert.equal(c.grounded, false);
    }
    test("flat charge allows a 360 and board pitch without a flip at " + hz, () => {
        for (const sign of [-1,1]) {
            const c = rider();
            release(c);
            c.input.flipAxis = sign;
            c.input.spinAxis = 1;
            let peak = 0;
            for (let i = 0; !c.grounded && i < hz * 2; i++) {
                if (c.spin > 4.8) c.input.spinAxis = 0;
                c.update(h,rig);
                peak = Math.max(peak,Math.abs(c._trim));
            }
            assert.ok(peak > 0.24);
            assert.equal(c.report.flips, 0);
            assert.equal(c.report.spin, 360);
            assert.equal(c.report.grade, "clean");
        }
    });
    test("a natural drop and a kicker keep full flip authority at " + hz, () => {
        for (const kicker of [false,true]) {
            const c = rider((x,z) => !kicker && z > 13 ? -4 : 0);
            c.velocity.z = 14;
            if (kicker) c.park = { kickerAt: () => true, lipZone: () => false, railContact: () => null, pipeAt: () => null };
            release(c);
            c.input.flipAxis = 1;
            for (let i = 0; i < hz * 0.8; i++) c.update(h,rig);
            assert.ok(c.flip < -2 * Math.PI, String(c.flip));
        }
    });
    test("a flat ollie unloads to realistic heights without summoning a skid at " + hz, () => {
        for (const [charge,lo,hi] of [[0.06,0.12,0.14],[0.70,0.54,0.57]]) {
            const c = rider();
            c.velocity.z = c.speed = 14;
            const heli = new Heli({ terrain: { ...c.terrain, heightfield: { covers: () => true } } }, {});
            c.input.jumpHeld = true;
            for (let i=0; i<charge*hz; i++) c.update(h,rig);
            c.input.jumpHeld = false;
            for (let i=0; i<hz; i++) {
                c.update(h,rig);
                if (c.grounded) break;
                assert.equal(c.airGravity, 9.81);
                // Even a perfectly aligned aircraft has too little clearance.
                heli.p.z = c.position.z;
                heli.v.z = c.velocity.z;
                assert.equal(heli._meet(c), false);
            }
            const { height, airTime } = c.report;
            if (process.env.MEASURE) console.log({hz,charge,height,airTime,impact:c.landImpact});
            assert.ok(height>lo && height<hi);
            assert.ok(Math.abs(2*c.landImpact/9.81-airTime) < h+1e-6);
            c.launchFrom("kicker", 0, 6, 12);
            assert.equal(c.airGravity,17);
        }
    });
    test("landing pressure follows the new slope, not the takeoff at " + hz, () => {
        for (const grade of [0,0.3,0.5,-0.2]) {
            const c = rider((x,z)=>-grade*z);
            c.terrain.normalAt = (x,z,n)=>n.set(0,1,grade).normalize();
            c.launchFrom("crest",0,-10,20);
            c.position.y = 0.10;
            c._groundVy = 99;
            for (let i=0; i<hz && !c.grounded; i++) c.update(h,rig);
            assert.ok(c.grounded);
            const expected = Math.sqrt((10-grade*20)**2+2*17*.10)/Math.hypot(1,grade);
            // Authored arcs keep semi-implicit integration, with at most one
            // step of vertical velocity error on the last partial step.
            assert.ok(Math.abs(c.landImpact-expected)<17*h, String(c.landImpact));
        }
    });
    test("edge transfer and fore pressure engage a finite grip at " + hz, () => {
        function carve(powder=0, weight=0, steer=1) {
            const c = rider();
            c.powder=powder;
            c.surface = powder ? "powder" : "track";
            c.snowDrag = powder ? 1.4 : 0.9;
            c.input.weight = weight;
            c.input.moveX = steer;
            c.velocity.z = c.speed = 28;
            let peak = 0, slip = 0;
            for (let i=0; i<hz*.5; i++) {
                c.update(h,rig);
                const a = c.acceleration;
                peak = Math.max(peak,Math.abs(a.x*Math.cos(c.facing)-a.z*Math.sin(c.facing)));
                slip = Math.max(slip,c.edgeSlip);
            }
            if (process.env.MEASURE) console.log({hz,powder,weight,steer,peak,slip,speed:c.speed});
            return {c,peak,slip};
        }
        const {c,peak,slip} = carve();
        assert.ok(peak>19 && peak<21);
        assert.ok(slip>1.30 && slip<1.39);
        assert.ok(c.edgeLoad>0.95);
        c.input.moveX = -1;
        let min=1;
        for(let i=0;i<hz*.5;i++) {
            c.update(h,rig); min=Math.min(min,c.edgeLoad);
        }
        assert.ok(min<0.14 && c.edgeLoad>0.95);
        assert.ok(carve(.95).slip > slip);
        const fore = carve(.95,1,.24);
        const aft = carve(.95,-1,.24);
        assert.ok(fore.c.edgeLoad > aft.c.edgeLoad);
        assert.ok(fore.slip < aft.slip && aft.c.speed > fore.c.speed);
        c.launchFrom("place",0,0,0);
        assert.equal(c.edgeLoad+c.edgeSlip+c.powder,0);
    });
    test("compaction reduces drag and the loose layer on a second pass at " + hz, () => {
        const c=rider();
        c.tracks={ sense(){}, crossed:0, inTrack:false };
        let packed=0;
        c.terrain.deform={snowpack:{
            enabled:true, follow(){}, load(){return 0;}, intact:0, packed(){return packed;},
        }};
        c.input.brake=1;
        // Locate a powder patch without relying on a particular world seed.
        for(let x=-80;x<80;x+=4) {
            c.position.x=x;
            c.update(h,rig);
            if(c.surface==="powder" && c.powder>.4) break;
        }
        assert.ok(c.powder>.4);
        const original=c.powder, drag=c.snowDrag;
        packed=.68;
        for(let i=0; i<hz; i++) c.update(h,rig);
        assert.ok(Math.abs(c.powder-original*.32)<1e-6);
        assert.ok(c.snowDrag<drag-.1);
    });

    test("manual correction counters drift independently of steering at " + hz, () => {
        for (const sign of [-1,1]) {
            const c = rider();
            c.velocity.z = 16;
            c.input.lean = sign;
            c.input.pressBalance = -sign;
            c.update(h,rig);
            c.pressDir = sign;
            c.balance = sign * 0.3;
            c._balV = 0;
            c.input.moveX = sign;
            for (let i = 0; i < hz * 0.24; i++) c.update(h,rig);
            assert.equal(c.pressDir, sign);
            assert.ok(Math.abs(c.balance) < 0.25, String(c.balance));
        }
    });
    test("charged dismount ignores a skid clearance correction at " + hz, () => {
        const heli = new Heli({}, {});
        const c = rider();
        c.grounded = false;
        c.rail = heli.rails[0];
        c._railS = SKID.z;
        c._railDir = 1;
        c._railTime = c._railDist = c._railSpeed = 0;
        c._armed = true;
        c._charge = 0.6;
        c.input.jumpReleased = true;
        heli.body.set(0,4,0,0);
        heli.body.begin(h);
        heli.body.set(0,4+20*h,0,0);
        c.update(h,rig);
        assert.equal(c.rail,null);
        assert.ok(c.vy > 0 && c.vy <= 9.2);
    });
    test("an ascending board cannot ride a rising skid or pass through a rotor at " + hz, () => {
        const heli = new Heli({}, {});
        heli.state = "catch";
        heli.body.set(0,0,0,0);
        heli.body.begin(h);
        heli.body.set(0,h*4,0,0);
        const p = { x: SKID.x, y: h*2, z: 0 };
        assert.equal(heli.railContact(p.x,0,0,p,{x:0,z:0},1,false),null);
        const c = rider();
        c.grounded = false;
        c.groundY = -4;
        c.vy = 10;
        c.position.set(1,ROTOR.y + 6*h,0);
        c.crash = reason => { c.hit = reason; };
        heli.collide(c,rig,{ x:1,y:ROTOR.y-4*h,z:0 });
        assert.equal(c.hit, "Hit the rotor");
        assert.ok(c.vy <= 0 && c.position.y < ROTOR.y);
        assert.ok(heli.railContact(p.x,0.1,0,p,{x:0,z:0},-1,false));
    });
}
