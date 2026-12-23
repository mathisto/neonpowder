import { button, element } from "../../ui/controls/dom.js";
import { GEAR_BY_ID } from "./gear.js";
import { OFFERS, USED } from "./season.js";
import { revealGear } from "./page.js";

const fmt = n => n.toLocaleString("en-US");

export function seasonPanel(f, menu, panel) {
    const { season: s, owned } = f;
    const row = (label, hint, fn) => {
        const b = button("", fn, "pm-mode");
        b.append(element("span", label, "pm-mode-name"));
        if (hint) b.append(element("span", hint, "pm-mode-blurb"));
        panel.append(b);
        return b;
    };
    const note = text => panel.append(element("p", text, "gl-note"));
    const heading = text => panel.append(element("h2", text));
    const refresh = (message) => {
        menu.showPage("Career");
        const status = menu.dialog.querySelector(".career [role=status]");
        if (status) status.textContent = message;
    };
    const hasBoard = s.hasBoard(owned);
    if (s.unsaved) note("Storage is unavailable. This session’s progress may be lost when you leave.");
    if (!s.passed) {
        heading("First day at the rope tow");
        note("You’ve got a day pass, a loaner shell and a rental board. The shop needs footage for its lesson reel. Give them two clean turns and they’ll pay $35 toward a used board.");
        row("Ride the bunny hill", "Turn left and right in either order. Stay upright for 110 m.", () => menu.startRun("lesson"));
        note("After the lesson, finish events to earn money from trick clips. Your first board costs $80. Build an audience to get sponsor offers.");
        note("Free riding is practice. Your clips and followers stay in the game.");
        return;
    }

    heading(hasBoard ? "All-mountain pass" : "Your first board");
    note("$" + fmt(s.cash) + " available · " + fmt(s.fans) + " followers" +
        (s.teams.size ? " · " + s.teams.size + " of " + OFFERS.length + " sponsors" : ""));
    if (!hasBoard) note(s.cash < 80 ? "Earn $" + (80 - s.cash) + " more for a used board. Land tricks in an event. Finishing a chosen goal adds $55." :
        "Pick a used board below. You’ll ride it on your next run.");
    if (s.signed) note(s.signed.name + " wants a clip. " + s.signed.task + " in one event to join the team.");
    if (hasBoard || s.cash < 80 || f.running) row("Ride a timed run", "Pick a goal or film a trick. Free riding is practice.", () => menu.startRun("score"));
    if (f.running) note("Finish or quit the run before buying gear or changing sponsors.");
    const available = OFFERS.filter(b => !s.teams.has(b.id) && b !== s.signed);
    const next = available.find(b => b.fans > s.fans);
    if (hasBoard) {
        const target = s.community ? "community reel" : "shop edit";
        const alt = s.community ? "shop edit" : "community reel";
        note("Filming for the " + target + ". Followers and payouts exist only in the game.");
        const toggle = row("Switch to the " + alt, s.community ? "Restore full pay and regular follower growth." :
            "Double new followers for half the clip pay. Bonuses stay the same.", () => {
            if (f.running) return;
            s.community = !s.community;
            s.save();
            refresh("Filming for the " + alt + ".");
        });
        toggle.disabled = f.running;
        heading("Sponsors");
        if (s.teams.size === OFFERS.length) note("All twelve teams signed you.");
        else {
            if (next) note("The next offers arrive at " + fmt(next.fans) + " followers.");
            const offers = available.filter(b => b.fans <= s.fans);
            if (offers.length) note("Choose one assignment. Complete it in one run for team gear and a $120 bonus.");
            for (const b of offers) {
                const pick = row(b.name, b.task, () => menu.ask("Ride for " + b.name, (s.signed ? "Replaces your assignment for " + s.signed.name + ". " : "") + b.task + " in one run.", () => {
                    if (s.sign(b.id, owned)) refresh("Assignment accepted.");
                }));
                pick.disabled = f.running;
            }
        }
        if (s.teams.size) note("Signed by " + OFFERS.filter(b => s.teams.has(b.id)).map(b => b.name).join(", ") + ".");
    }
    const stock = USED.filter(q => !owned.has(q.id) && (hasBoard || q.price === 80));
    if (stock.length) heading("Used gear");
    for (const q of stock) {
        const item = GEAR_BY_ID.get(q.id);
        const short = q.price - s.cash;
        const b = row(item.name + " · $" + q.price, short > 0 ? "Earn $" + short + " more" : "Buy and equip", () => {
            menu.ask("Buy " + item.name + " for $" + q.price, "You’ll equip it and have $" + fmt(s.cash - q.price) + " left.", () => {
                if (f.buy(q.id)) refresh(item.name + " equipped.");
            });
        });
        b.disabled = f.running || short > 0;
        b.classList.add("season-stock");
        revealGear(b, item);
    }
    if (!hasBoard && s.cash >= 80 && !f.running) row("Ride a timed run", "Keep the rental for another run.", () => menu.startRun("score"));
    if (s.clips.length) {
        heading("Recent clips");
        note("Your best landing or completed goal earns a clip at the finish. No video leaves the game.");
        for (const c of s.clips) {
            const title = c.title + (c.sponsor ? " for " + c.sponsor : "");
            const line = element("div", "", "season-clip");
            const pay = "$" + c.cash + " and " + c.fans + " followers";
            line.append(element("strong", title), element("span", (c.community ? "Community reel" : "Shop edit") + " paid " + pay));
            panel.append(line);
        }
    }
}
