/** Observed actions, not time spent looking at instructions, complete lessons. */
export function demonstratedLessons(ch, events, runState, previousRail = false, boostActive = false) {
    const done = [];
    if (ch.jumped) done.push("jump");
    if (ch.perfect || events.some((e) => e.kind === "perfect")) done.push("perfect");
    const report = ch.report;
    if (report?.kind === "air" && report.grade !== "bail" &&
        (Math.abs(report.spin) >= 180 || Math.abs(report.flips) >= 1 || report.grabs?.length)) done.push("air");
    if (previousRail && ch.jumped) done.push("rail");
    if (events.some((e) => e.kind === "bank" && e.count > 1)) done.push("chain");
    if (boostActive) done.push("boost");
    if (events.some((e) => e.kind === "land" && e.signature)) done.push("signature");
    if (runState && runState !== "free") done.push("run");
    return done;
}
