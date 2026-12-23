// Replays and challenges belong to their own mountain.
const q = new URLSearchParams(globalThis.location?.search);
export const MILL = q.get("track") === "mill" && !q.has("go") && !globalThis.location?.hash?.startsWith("#run=");
export const FINISH = 3000;
export const GATE_HALF = 18;
export const FORKS = [
    { from: 300, to: 995, x: 1, name: "Snow bridge" },
    { from: 1080, to: 1550, x: -1, name: "Upper shelf" },
    { from: 1670, to: 2230, x: 1, name: "Mill race" },
    { from: 2390, to: 2870, x: -1, name: "Timber chute" },
];
// [distance downhill, creek easting, alternate easting, groomed half-width].
// Each line has its own apexes. Going round the mill or through the trees
// trades one wide turn for a sequence of tighter S turns and vice versa.
export const STATIONS = [
    [0,0,0,15], [125,39,39,9], [300,-43,-43,13],
    [462,-11,37,10], [625,-54,48,9], [715,-21,72,12], [815,13,58,10], [995,-41,-41,14],
    [1080,-5,-5,12], [1190,48,-47,9], [1350,-11,-69,10], [1440,21,-30,8], [1550,55,55,14],
    [1670,-5,-5,11], [1780,-49,28,9], [1890,-14,65,12], [2040,-68,42,9], [2110,-28,66,10], [2230,38,38,14],
    [2390,-33,-33,13], [2540,47,-72,9], [2670,8,-46,10], [2760,54,-9,9],
    [2870,29,29,12], [2960,0,0,16], [FINISH,0,0,17],
];
function sample(z, channel) {
    let a = 0, b = STATIONS.length-1;
    while (b-a > 1) {
        const i = (a+b) >> 1;
        if (z > STATIONS[i][0]) a = i;
        else b = i;
    }
    const from = STATIONS[a], to = STATIONS[b];
    const t = Math.max(0, Math.min(1, (z-from[0])/(to[0]-from[0])));
    return from[channel] + (to[channel]-from[channel]) * t*t*(3-2*t);
}
export const line = z => sample(z,1);
export const width = z => sample(z,3);
export const separation = z => sample(z,2) - line(z);
export const branch = (f,z) => z >= f.from && z <= f.to ? sample(z,2) : line(z);
export function clearway(x,z) {
    return Math.min(Math.abs(x-line(z)), Math.abs(x-sample(z,2)));
}
export function bank(z, side) {
    return side < 0 ? Math.min(line(z),sample(z,2)) : Math.max(line(z),sample(z,2));
}

// Keep the working yard, tower legs and timing gantry clear of trees.
export const WORKSHOP = { x: line(1890) + 27, z: 1890 };
export const TOWERS = [[-13,106],[-29,FINISH+23]];
export function yardDistance(x,z) {
    let d = Math.max(Math.abs(x-WORKSHOP.x)-14, Math.abs(z-WORKSHOP.z+7)-21);
    for (const tower of TOWERS) d = Math.min(d, Math.max(Math.abs(x-tower[0]),Math.abs(z-tower[1]))-7);
    return Math.min(d,Math.max(Math.abs(x)-25,Math.abs(z-FINISH)-32));
}

// One smoothstep per interval shared by both lanes and the width field.
export function trailSource() {
    const at = i => STATIONS[i][0]+".";
    let src = "var trail = vec3f(0.,0.,"+STATIONS[0][3]+".);";
    for (let i = 1; i < STATIONS.length; i++) {
        const delta = STATIONS[i].slice(1).map((v,j) => (v-STATIONS[i-1][j+1])+".").join(",");
        src += "\n    trail += vec3f("+delta+") * smoothstep("+at(i-1)+","+at(i)+",p.y);";
    }
    return src;
}
