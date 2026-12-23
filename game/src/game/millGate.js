import { FINISH, GATE_HALF } from "../core/course.js";
import { WHITE } from "../features/landmarks/kit.js";
import { seg } from "../world/lifts.js";

// Uphill-facing block lettering cut from a white panel. Measurements are
// fractions of the letter height. Keep the face legible in direct sun.
const letters = {
    F: [[0,0,0,1],[0,1,1,1],[0,.53,.8,.53]],
    I: [[.5,0,.5,1]],
    N: [[0,0,0,1],[0,1,1,0],[1,0,1,1]],
    S: [[0,1,1,1],[0,1,0,.5],[0,.5,1,.5],[1,.5,1,0],[1,0,0,0]],
    H: [[0,0,0,1],[0,.5,1,.5],[1,0,1,1]],
};

export function finishGantry(b, height, obstacles) {
    const z = FINISH, y = height(0,z)+12;
    const ink = [.017,.035,.05], snow = [.83,.87,.89], orange = [.88,.16,.035], steel = [.16,.18,.19];
    const edge = GATE_HALF+1;
    // Paired uprights with orange pads, a timing eye and the steel
    // trestle behind the banner. Only the uprights block the finish.
    for (const side of [-1,1]) {
        const x = side*edge, foot = height(x,z);
        obstacles.push({x,z,hx:1,hz:1.15,top:y+2,what:"Finish tower"});
        for (const k of [-1,1]) {
            b.box(x,(foot+y)/2,z+k*.7,.29,(y-foot)/2+2,.29,ink);
            b.box(x,y+2.3,z+k*.7,.35,.14,.35,snow);
            b.bar([x,y-6,z+k*.7],[x-side*5,y-2,z+k*.7],.16,steel);
        }
        b.box(x,foot+1.8,z,.97,2.6,1.05,orange);
        b.box(x,foot+3.8,z,.98,.17,1.06,snow);
        b.box(x,foot+1.3,z,.99,.21,1.08,ink);
        b.box(x-side*1.01,foot+1.3,z,.045,.09,.13,steel);
        // Chequered ends, inlaid in the same plane on both sides.
        for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) {
            if ((i+j)%2) continue;
            b.box(side*(10.8+i*1.1),y+(j-2)*.8,z-1.15,.55,.4,.055,snow);
        }
        for (let i=0; i<4; i++) {
            const u = side*(2.5+i*4.5);
            b.box(u,y-2.18,z-1,.98,.14,.31,ink);
            b.box(u,y-2.19,z-1.32,.81,.067,.03,snow,WHITE);
        }
    }
    b.box(0,y,z-.99,edge+1,2,.10,ink);
    b.box(0,y+2.08,z-.96,edge+1,.1,.2,orange);
    b.box(0,y+2.23,z-.96,edge+1,.08,.21,snow);
    for (const h of [-1.8,1.8]) b.bar([-edge,y+h,z+.6],[edge,y+h,z+.6],.16,steel);
    for (let i=0; i<10; i++) {
        const h = i%2 ? 1.8 : -1.8;
        b.bar([(i/5-1)*edge,y+h,z+.6],[((i+1)/5-1)*edge,y-h,z+.6],.11,steel);
    }
    for (const [i,letter] of [..."FINISH"].entries()) {
        const x = (i-2.5)*3-.92;
        for (const [a,c,d,e] of letters[letter]) {
            const u = x+a*1.84, v = y+(c-.5)*2.6, w = x+d*1.84, h = y+(e-.5)*2.6;
            if (a === d || c === e) b.box((u+w)/2,(v+h)/2,z-1.17,Math.abs(u-w)/2+.23,Math.abs(v-h)/2+.23,.07,snow);
            else seg(b.g,u,v,z-1.18,w,h,z-1.18,.07,.24,snow);
        }
    }
}
