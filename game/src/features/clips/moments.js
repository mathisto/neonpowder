/**
 * What is worth watching again, and how much. A weight of 1 is a moment the
 * player is told about; anything over QUIET is kept as the best so far if
 * nothing better came along.
 */

export const TELL = 1;
export const QUIET = 0.3;

// Weight controls the live replay prompt, including big crashes. The
// results screen answers a different question: what did I pull off?
// Preserve that order from same-frame events through the final tape.
function earned(m) {
    return m.kind === "land" || m.kind === "rail" || m.kind === "gap";
}
export function beats(m, previous) {
    if (!(m.weight > QUIET)) return false;
    if (!previous) return true;
    if (earned(m) !== earned(previous)) return earned(m);
    return m.weight > previous.weight;
}

const NUM = (n) => Math.round(n).toLocaleString("en-US");
/** What a good trick and a good air are worth before the player has records. */
const TRICK_FLOOR = 1500, HANG_FLOOR = 1.7;
const PROUD = ["trick", "hangTime", "height", "distance"];

/**
 * The best moment in this frame's trick events, or null.
 * @param {any[]} events tricks.events
 * @param {any} ch the rider, in the frame of the events
 * @param {any} records tricks.records
 * @param {boolean} hunted the beast has the rider
 * @returns {{ kind: string, title: string, points: string, stats: string, weight: number, air: number }|null}
 */
export function judge(events, ch, records, hunted) {
    let best = null;
    const keep = (m) => { if (beats(m, best)) best = m; };
    const rep = ch.report;
    const air = rep && rep.kind !== "rail" ? rep.airTime || 0 : 0;
    for (const ev of events) {
        if (ev.kind === "bail") {
            const kill = hunted || /drifthound/i.test(ev.name || "");
            const was = air || ch.jump?.airTime || 0;
            const injury = ev.injury ? (ev.bill > 0 ? `${ev.injury}, $${NUM(ev.bill)}` : ev.injury) : "";
            keep({
                kind: kill ? "kill" : "bail",
                title: ev.crash ? ev.name : ev.name ? `Bail: ${ev.name}` : "Bail",
                points: ev.lost > 0 ? `\u2212${NUM(ev.lost)}` : "",
                stats: injury,
                weight: kill ? 2 : 0.3 + 0.6 * (ev.hit || 0) + Math.min(0.4, was * 0.2),
                air: was,
            });
        } else if (ev.kind === "land") {
            const pts = Math.min(1, ev.points / Math.max(TRICK_FLOOR, records.trick || 0));
            if (ev.extra) {
                const gap = ev.tone === "gap";
                keep({
                    kind: gap ? "gap" : "land", title: ev.name, points: `+${NUM(ev.points)}`, stats: ev.stats || "",
                    weight: (gap ? 1.05 : 0.25) + 0.6 * pts, air,
                });
                continue;
            }
            const rail = rep?.kind === "rail";
            const hang = rail ? 0 : Math.min(1, air / Math.max(HANG_FLOOR, records.hangTime || 0));
            const proud = (ev.records || []).some((k) => PROUD.includes(k)) ? 0.25 : 0;
            keep({
                kind: rail ? "rail" : "land", title: ev.name, points: `+${NUM(ev.points)}`, stats: ev.stats || "",
                weight: (0.65 * pts + 0.45 * hang + proud) * (ev.grade === "clean" ? 1 : 0.8),
                air: rail ? Math.min(3, rep.distance / Math.max(4, ch.speed)) : air,
            });
        }
    }
    return best;
}
