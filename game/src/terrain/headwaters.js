// Fixed survey of Mill Creek's headwall, side basin and wooded benches.
// Called only while creating the shared 2 m valley grid. The riding surface
// and the render bake then interpolate the same samples.
function step(a,b,x) {
    const u=Math.max(0,Math.min(1,(x-a)/(b-a)));
    return u*u*(3-2*u);
}

// Scrub gives way to bare windward slopes, then thicker stands below the
// shelf. Break the edge up in world space, independent of the track tangent.
export function forestLimit(x,z) {
    const edge = z + 23*Math.sin(.053*x+.009*z) + 37*Math.sin(.017*x) + 8*Math.sin(.13*x);
    const head = step(440,180,edge);
    const bowl = step(922,1140,edge)*step(1660,1400,edge);
    const yard = step(1715,1830,edge)*step(2090,1940,edge);
    return Math.max(head*104, bowl*(91+28*Math.sin(.012*z-.009*x)),yard*29);
}

function spur(x,z,at,span,foot,grade,height) {
    const along=(z-at)/span;
    if (Math.abs(along)>=1) return 0;
    // A broken, steep face with a long shoulder behind. No noise lookup at ride time.
    const d=x-foot-grade*(z-at) + 5*Math.sin(z*.071+x*.018) + 2*Math.sin(z*.17);
    if (d < -16 || d > 100) return 0;
    const end=1-along*along;
    const bench=step(-16,9,d)+.22*step(12,31,d);
    const ribs=.90+.065*Math.cos(.18*z+.22*x)+.035*Math.cos(.53*z-.27*x);
    return height*end*end*bench*step(100,35,d)*ribs;
}

export function headwaters(x,z,center,offset,half) {
    const dx=x-center, alt=dx-offset;
    const d=Math.min(Math.abs(dx),Math.abs(alt));
    const w=step(half+1,half+28,d);
    const summit=step(510,120,z);
    const bowl=step(910,1110,z)*step(1625,1370,z);
    // The former equal-height walls hid the lower valley from both forks.
    // Open one side at a time. Keep the high fork visibly above the drainage.
    const opening=summit*step(18,-30,x)+bowl*step(-40,0,x);
    const release=1-w*opening*.83;
    const rib=spur(x,z,196,256,81,-.13,48)
        +spur(-x,z,563,160,89,.15,29)
        +spur(-x,z,1305,364,104,.07,61)
        +spur(x,z,1575,154,97,-.10,22)
        +spur(x,z,2170,223,96,.19,32);
    // A shallow cross-slope through the traverse. Fade it well before the
    // first and last ramps. Remaining speed comes from the slope itself.
    const cross=.095*summit*step(-20,80,z)*step(265,202,z)
        -.105*step(1110,1235,z)*step(1515,1385,z);
    const near=dx-offset*step(-9,9,Math.abs(dx)-Math.abs(alt));
    const tilt=cross*near*step(23,7,d);
    return {release, height:tilt+w*rib};
}
