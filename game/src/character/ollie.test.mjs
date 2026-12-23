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
