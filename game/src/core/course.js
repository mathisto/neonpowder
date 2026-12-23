/** A separate solo mountain. Challenge links always keep their seeded world. */
const query = new URLSearchParams(globalThis.location?.search);
export const BASIN = query.get("track") === "basin" && !query.has("go") && !globalThis.location?.hash?.startsWith("#run=");
export const FINISH = 2204;
export const FORKS = [
    { from: 640, to: 1440, x: -42, name: "West Glades" },
    { from: 1250, to: 2050, x: 54, name: "East Shoulder" },
];

function ease(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
}
export function branch(f, z) {
    return f.x * ease((z - f.from) / 245) * ease((f.to - z) / 245);
}
export function clearway(x, z) {
    return Math.min(Math.abs(x), Math.abs(x - branch(FORKS[0], z)), Math.abs(x - branch(FORKS[1], z)));
}
