// -----------------------------------------------------------------------------
// snowRidge — the far-field mountains.
//
// The constraint is that the range must never read as flat, and that is what
// rules out the two cheap answers. A silhouette cut out of the sky reads as a
// sticker. A band
// of noise shaded by its own azimuth gradient reads as corrugated cardboard,
// because a ridge's *form* comes from slopes facing toward and away from the sun,
// and a one-dimensional profile has no such thing.
//
// So this raymarches an actual two-dimensional heightfield, on the skybox, in
// world space. It costs nothing in geometry, it is behind everything by
// construction, and because the field is real:
//
//   * ridges occlude other ridges, so the range has depth rather than a single
//     outline;
//   * the normal is analytic, so faces light and shade correctly against the low
//     sun;
//   * a short second march toward the sun gives the range its own cast shadows,
//     which is most of what makes a mountain read as a solid rather than a
//     gradient;
//   * extinction is integrated per pixel over the true distance, so nearer
//     massifs sit in front of hazier ones without any hand-placed layers.
//
// It is confined to a narrow band of view directions around the horizon and
// early-outs above the tallest possible peak, so it touches a few per cent of the
// frame.
//
// Distances are in metres. The range sits from 5 km to 48 km, well beyond the
// 870 m clipmap, so nothing here can ever intersect the terrain. Everything is
// measured from the camera (see `farBase`), so the range stays that far away on
// an endless run.
// -----------------------------------------------------------------------------

/// Tallest a peak can be, metres. The march's early-out depends on this being a
/// true bound, so it is derived from the amplitude rather than guessed.
fn ridgeCeiling(amp: f32) -> f32 {
    return amp * 1.05;
}

/// Height of the range at a world XZ, in metres, with its analytic gradient.
/// Returns vec3f(height, dH/dx, dH/dz).
///
/// Three layers, and the first one is the one that stops this reading as a wall:
/// a slow massif field decides *where there is a range at all*, so the horizon
/// gets massifs and gaps and long low saddles instead of an unbroken row of
/// triangles.
fn ridgeField(p: vec2f, off: vec2f, amp: f32) -> vec3f {
    // Kilometres. The whole range is authored at this scale.
    let q = p * 0.001;
    let kq = 0.001;

    // ---- the bowl ----------------------------------------------------------
    // The range is excluded from a disc around the *camera*, not around the
    // world origin. The run is an endless downhill: measured from the origin,
    // the bowl was left behind after seven kilometres and the rider rode
    // straight into the range, every ray starting inside rock. Centred on the
    // viewer (`off` is the offset from the camera), the nearest massif always
    // stands at least five kilometres out, wherever the run has got to.
    let rad = length(off);
    let bt = clamp((rad - 5000.0) / 5500.0, 0.0, 1.0);
    let bowl = bt * bt * (3.0 - 2.0 * bt);
    if (bowl <= 0.0) { return vec3f(0.0); }
    let dbowl = select(
        vec2f(0.0),
        (off / max(rad, 1.0)) * (6.0 * bt * (1.0 - bt) / 5500.0),
        bt > 0.0 && bt < 1.0
    );

    // ---- where there is a range at all ------------------------------------
    let massif = fbmd(q * 0.10 + vec2f(11.3, 4.7), 2, 2.13, 0.52);
    let mk = 0.10 * kq;
    let t = clamp((massif.x + 0.34) / 0.70, 0.0, 1.0);
    let env = t * t * (3.0 - 2.0 * t);
    // d(smoothstep)/dx = 6t(1-t)/width, chained through the massif's own slope.
    let denv = select(
        vec2f(0.0),
        massif.yz * mk * (6.0 * t * (1.0 - t) / 0.62),
        t > 0.0 && t < 1.0
    );

    // ---- domain warp -------------------------------------------------------
    // The single largest difference between "ridged noise" and "mountains".
    //
    // An unwarped ridged field runs its crests in straight, roughly parallel
    // lines, because the lattice underneath it does — and the eye reads that as
    // procedural immediately, however many octaves are stacked on top. Displacing
    // the lookup by a slower noise makes every ridgeline curve, fork and run out
    // into a spur, which is what real ranges do.
    //
    // The height gradient below ignores this warp's Jacobian, so the normals are
    // rotated slightly against the true surface. On a matte 10-45 km away that is
    // not resolvable, and carrying the chain rule through two extra fields would
    // cost more than the shading error is worth.
    let w1 = noised(q * 0.26 + vec2f(2.7, 8.1));
    let w2 = noised(q * 0.26 + vec2f(19.4, 3.6));
    let qw = q + vec2f(w1.x, w2.x) * 1.35;

    // ---- the peaks ---------------------------------------------------------
    // Four octaves, not three. At three the lowest octave dominates and the
    // range reads as smooth meringue mounds: no crest line anywhere, and a
    // mountain without a crest line has no scale.
    let r = ridgedd(qw * 0.30, 4, 2.09, 0.50);
    let rk = 0.30 * kq;
    // A second, finer set at a different phase. One ridged stack alone gives
    // every peak the same profile; two at incommensurate scales does not.
    let s = ridgedd(qw * 1.05 + vec2f(31.0, 17.0), 3, 2.11, 0.50);
    let sk = 1.05 * kq;

    let raw = r.x * 0.78 + s.x * 0.22;
    let draw = r.yz * (0.78 * rk) + s.yz * (0.22 * sk);

    // Sharpen the crests and widen the valleys. Ridged noise squares its ridge
    // term, which rounds the top and is right for sastrugi; a mountain wants the
    // opposite bias. Chain-ruled so the normals follow.
    let peaks = raw * raw * raw * 0.55 + raw * 0.45;
    let dpeaks = draw * (3.0 * raw * raw * 0.55 + 0.45);

    // A *small* floor under the envelope: low foothills in the gaps between
    // massifs rather than absolute nothing, which reads as a cut-out.
    //
    // Small is the operative word. At 0.22 this was a continuous four-hundred
    // metre barrier at the near edge of the range, and since every ray at the
    // horizon meets it immediately, the result was a flat-topped vertical wall
    // wrapped right around the field. The gaps have to genuinely open, or rays
    // can never reach the massifs behind them and the range has no depth at all.
    // Massifs differ in stature: a slow second field scales each one, so the
    // skyline has a few dominant summits over lower ranges instead of a row of
    // equal teeth. Its own slope is left out of the gradient; it changes over
    // tens of kilometres and the error is far below what shading can show.
    let stature = 0.55 + 0.45 * smoothstep(-0.45, 0.45, noised(q * 0.055 + vec2f(5.1, 13.7)).x);
    let e = (0.06 + 0.94 * env) * stature;
    let h = peaks * e;
    let dh = dpeaks * e + peaks * denv * 0.94 * stature;
    return vec3f(
        h * bowl * amp,
        (dh * bowl + h * dbowl) * amp
    );
}

/// Earth curvature drop at a horizontal distance, metres. Small at these ranges
/// — 50 m at 25 km — but it is what sinks the farthest massifs' feet below the
/// horizon and lets the near ones stand in front of them.
fn ridgeDrop(d: f32) -> f32 {
    return d * d / 12742000.0;
}

// ---- the ground the range stands on -----------------------------------------
//
// The first range stood on the endless downhill's tilted plane, extended forty
// kilometres. Looking downhill that plane sinks fifteen degrees below the true
// horizon, so the whole range sat in a fifteen-degree band *under* the horizon,
// where the sky has nothing to show but flat ground-bounce grey: the grey wall
// and the sunken, ghostly mountains the owner saw. Uphill the same plane put
// the range on a ramp into the sky.
//
// Real slopes run out. This base follows the slope near the camera (so it
// continues the clipmap's own edge without a step) and levels off into a valley
// floor about 950 m below the rider downhill, and a high plateau as far above
// uphill. Ranges stand on that floor, so they rise from below the clipmap's edge
// up through the true horizon, and their feet sink into valley haze.
//
// It is measured relative to the camera, as a skybox is: the rider descends
// forever, and a world-fixed floor would be overtaken within the first run.

/// Downhill distance over which the slope levels out, metres.
const FAR_LEVEL: f32 = 3500.0;
/// The camera's height above the snow, metres: the base starts this far below.
const FAR_EYE: f32 = 4.0;
/// How much the far field moves when the camera does. Below one so the range
/// never approaches on the endless run, above zero so it is not a painted card.
const FAR_PARALLAX: f32 = 0.2;

/// Height of the base under a camera offset, and its slope along z.
fn farBase(off: vec2f) -> vec2f {
    const G: f32 = SLOPE_GRADE_VALUE;
    let th = tanh(off.y / FAR_LEVEL);
    return vec2f(-G * FAR_LEVEL * th - FAR_EYE, -G * (1.0 - th * th));
}

/// Height of the far field (base plus range) at a camera offset, relative to
/// the camera, with its gradient: vec3f(height, dH/dx, dH/dz).
fn farHeight(off: vec2f, origin: vec2f, amp: f32) -> vec3f {
    let f = ridgeField(origin + off, off, amp);
    let b = farBase(off);
    return vec3f(f.x + b.x, f.y, f.z + b.y);
}

struct RidgeHit {
    hit: bool,
    dist: f32,     // horizontal metres to the hit
    height: f32,   // height of the surface there, relative to the camera
    lift: f32,     // height of the range above its base there, metres
    normal: vec3f,
    off: vec2f,    // horizontal offset of the hit from the camera
};

/// March the far field along a view ray from the camera.
///
/// Steps grow geometrically, which is the right distribution for a field whose
/// features subtend a roughly constant angle: a fixed step wastes most of its
/// samples in the far half where a kilometre is a pixel.
///
/// `origin` is the camera's position in the field (scaled by the parallax),
/// so the shapes drift slowly as the rider travels.
fn ridgeMarch(origin: vec2f, dir: vec3f, amp: f32) -> RidgeHit {
    var out: RidgeHit;
    out.hit = false;
    out.dist = 0.0;
    out.height = 0.0;
    out.lift = 0.0;
    out.normal = vec3f(0.0, 1.0, 0.0);
    out.off = vec2f(0.0);

    let hl = length(dir.xz);
    if (hl < 1e-4) { return out; }

    let step = dir.xz / hl;
    let slope = dir.y / hl;          // metres of rise per metre of ground

    // Starts just past the clipmap, so a ray that slips over the terrain's far
    // edge meets the base where the terrain left off, not kilometres later.
    const D_NEAR: f32 = 900.0;
    const D_FAR: f32 = 48000.0;
    const STEPS: i32 = 24;

    // A ray above the tallest possible peak on the highest base, and climbing,
    // can never hit. This is the branch the sky above the range takes. The base
    // only rises uphill (-z), so a ray heading downhill or across gets the
    // tight bound and leaves the loop within a few steps.
    const G: f32 = SLOPE_GRADE_VALUE;
    let ceiling = ridgeCeiling(amp) + G * FAR_LEVEL * max(0.0, -step.y);
    if (slope * D_NEAR > ceiling && slope >= 0.0) { return out; }

    let growth = pow(D_FAR / D_NEAR, 1.0 / f32(STEPS));

    var prevD = D_NEAR;
    var prevGap = slope * D_NEAR
                - (farHeight(step * D_NEAR, origin, amp).x - ridgeDrop(D_NEAR));
    if (prevGap < 0.0) {
        // Under the base already: the clipmap covers these rays. Report the
        // base so the pixel is still the right colour if a sliver shows.
        out.dist = D_NEAR;
        out.off = step * D_NEAR;
        let f = farHeight(out.off, origin, amp);
        out.height = f.x - ridgeDrop(D_NEAR);
        out.lift = 0.0;
        out.normal = normalize(vec3f(-f.y, 1.0, -f.z));
        out.hit = true;
        return out;
    }

    var d = D_NEAR * growth;
    for (var i = 1; i <= STEPS; i++) {
        let off = step * d;
        let h = farHeight(off, origin, amp).x - ridgeDrop(d);
        let rayY = slope * d;
        let gap = rayY - h;

        if (gap < 0.0) {
            // Interpolate the crossing rather than accepting the step, or every
            // silhouette quantises into terraces.
            var t = 0.5;
            if (prevGap - gap > 1e-5) { t = prevGap / (prevGap - gap); }
            out.dist = mix(prevD, d, clamp(t, 0.0, 1.0));
            out.off = step * out.dist;
            let f = farHeight(out.off, origin, amp);
            out.height = f.x - ridgeDrop(out.dist);
            out.lift = max(0.0, f.x - farBase(out.off).x);
            out.normal = normalize(vec3f(-f.y, 1.0, -f.z));
            out.hit = true;
            return out;
        }

        if (rayY > ceiling && slope > 0.0) { return out; }

        prevGap = gap;
        prevD = d;
        d *= growth;
    }

    return out;
}

/// Fraction of the sun reaching a point on the far field, 0 or 1, marched
/// along the sun direction.
///
/// Four steps and a hard result. A soft edge would cost four times the samples to
/// describe a penumbra that, at twenty kilometres, is a fraction of a pixel — and
/// what this term is actually for is the large-scale read of which flank of a
/// massif is in the shade of the one in front of it.
fn ridgeShadow(off: vec2f, origin: vec2f, height: f32, sunDir: vec3f, amp: f32) -> f32 {
    let hl = length(sunDir.xz);
    if (hl < 1e-3 || sunDir.y <= 0.0) { return 1.0; }

    let step = sunDir.xz / hl;
    let slope = sunDir.y / hl;

    var d = 420.0;
    for (var i = 0; i < 4; i++) {
        let h = farHeight(off + step * d, origin, amp).x;
        if (h > height + slope * d) { return 0.0; }
        d *= 2.6;
    }
    return 1.0;
}
