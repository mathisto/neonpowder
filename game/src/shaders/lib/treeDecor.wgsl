// -----------------------------------------------------------------------------
// treeDecor — where one Christmas decoration vertex lands on its tree.
//
// Shared by the beauty pass and the depth prepass of the decoration mesh
// (`buildDecor` in treeMesh.js). Include <snowClipmap> and <treeInstance>
// first. The anchor is a place on one of the spruce's boughs, found exactly as the
// bough's own card finds it (droop, lean, sway), then the offset, in metres for a
// 9 m tree, is scaled to the tree, turned by its yaw and added. The star (part 6)
// stands on the tip and turns to face the camera instead.
// -----------------------------------------------------------------------------

const DECOR_REF_H: f32 = 9.0;

fn decorPlace(off: vec3f, n: vec3f, anchor: vec3f, aux: vec4f, i0: vec4f, i1: vec4f, i2: vec4f, cam: vec3f) -> TreePoint {
    var lp = vec3f(0.0, 0.985, 0.0);
    var yaw = i0.z;
    if (anchor.z > -0.5) {
        let i = i32(anchor.z);
        lp = treeBough(anchor.x, anchor.y, i, treeKind(i2), i1.w, i2.y * (1.0 - treeShed(i0, i1.w, i, treeKind(i2))), treeKeep(distance(cam.xz, i0.xy)), treeShake(i, i0, i1.w)).p;
    }
    let foot = vec3f(i0.x, treeGround(i0.xy), i0.y);
    var at = foot + treeStand(lp, i0, i1);
    // Move the existing glass in both passes, leaving the strand intact.
    // Only the selected baubles sample the slope at their landing.
    if (aux.x == 5.0 && anchor.z < 27.0 && distance(i0.xy,cam.xz) < 40.0) {
        let bit = 1u << u32(anchor.z - 3.0);
        for (var j = 0; j < 4; j++) {
            let q = uniforms.treeDrops[j];
            if ((u32(q.w) & bit) == 0u || distance(q.xy,i0.xy) > 0.05) { continue; }
            let age = q.z - 0.12 * aux.w;
            if (age <= 0.0) { break; }
            // A stable, wind-free rest pose keeps the detached ornament
            // independent of the branch, camera distance and new snowfall.
            let rest = treeBough(anchor.x,anchor.y,i32(anchor.z),treeKind(i2),i1.w,i2.y,1.,vec2f(0.)).p;
            let base = treeTurn(rest * vec3f(i1.x,1.,i1.x) * i0.w, yaw);
            let start = foot + base + vec3f(i1.y,0.,i1.z) * base.y;
            let h = i0.w / DECOR_REF_H;
            let outward = base.xz / max(length(base.xz), 0.01);
            let drift = outward * (0.65 + 1.65 * aux.w) + vec2f(0.,0.45);
            let floorY = treeGround(start.xz + drift) + (0.05 + 1.8*aux.z)*h;
            let up = 0.8 + aux.w;
            let flight = (up + sqrt(up*up + 19.62*max(0.,start.y-floorY))) / 9.81;
            let t = min(age, flight);
            let delta = drift * (t / flight);
            let ballY = start.y + t*(up - 4.905*t);
            // A soft rebound followed by a shallow seat in the powder.
            let bounce = clamp(age-flight,0.,0.24);
            let y = max(floorY,ballY) + 4.905*bounce*(0.24-bounce);
            let falling = vec3f(start.x+delta.x,y,start.z+delta.y);
            at = mix(at,falling,smoothstep(0.,0.12,age));
            yaw += 5.4 * (t+bounce);
            break;
        }
    }
    if (aux.x > 5.5) {
        let to = cam.xz - at.xz;
        yaw = atan2(to.x, to.y);
    }
    return TreePoint(at + treeTurn(off * (i0.w / DECOR_REF_H), yaw), treeTurn(n, yaw));
}
