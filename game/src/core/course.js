// Replays and challenges belong to their own mountain.
const q = new URLSearchParams(globalThis.location?.search);
export const MILL = q.get("track") === "mill" && !q.has("go") && !globalThis.location?.hash?.startsWith("#run=");
export const FINISH = 3000;
export const FORKS = [
    { from: 350, to: 1010, x: 47, name: "Snow bridge" },
    { from: 1150, to: 1590, x: -42, name: "Upper shelf" },
    { from: 1690, to: 2240, x: 51, name: "Shed bend" },
];
// Survey stations [distance downhill, easting]. No straight corridor through the bends.
export const STATIONS = [[0,0],[155,34],[320,-38],[485,14],[630,-40],[814,21],[996,-28],
    [1180,37],[1350,-12],[1520,46],[1710,-38],[1890,6],[2050,-54],[2240,24],
    [2390,-36],[2540,14],[2700,-58],[2870,28],[FINISH,0]];
function ease(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
}
export function line(z) {
    for (let i = 1; i < STATIONS.length; i++) {
        const [b, x] = STATIONS[i];
        if (z > b) continue;
        const [a, last] = STATIONS[i - 1];
        return last + (x - last) * ease((z-a)/(b-a));
    }
    return 0;
}
// Keep the working yard clear of trees, including the wheel and service door.
export const WORKSHOP = { x: line(1890) + 25, z: 1890 };
export function yardDistance(x,z) {
    return Math.max(Math.abs(x-WORKSHOP.x)-14, Math.abs(z-WORKSHOP.z+7)-21);
}
export function offset(f,z) {
    return f.x * ease((z-f.from)/170) * ease((f.to-z)/170);
}
export function branch(f,z) {
    return line(z) + offset(f,z);
}
export function separation(z) {
    return offset(FORKS[0],z) + offset(FORKS[1],z) + offset(FORKS[2],z);
}
export function clearway(x,z) {
    const dx = x-line(z);
    return Math.min(Math.abs(dx), Math.abs(dx-separation(z)));
}
export function bank(z, side) {
    return line(z) + side * Math.max(0, side*separation(z));
}

// Build the snow shader from the same measurements used by the trees and the rider.
export function trailSource() {
    let path = "0.";
    for (let i = 1; i < STATIONS.length; i++) {
        const [b,x] = STATIONS[i], [a,last] = STATIONS[i-1];
        path += " + ("+(x-last)+".)*smoothstep("+a+".,"+b+".,p.y)";
    }
    const alt = FORKS.map(f => "("+f.x+".)*smoothstep("+f.from+".,"+(f.from+170)+".,p.y)*(1.-smoothstep("+(f.to-170)+".,"+f.to+".,p.y))").join(" + ");
    return "let center = "+path+"; let bypass = "+alt+";";
}
