/**
 * The daily run, challenge links, and the line each mountain remembers.
 *
 *   ?go=daily              today's mountain, with the daily run ready to start
 *   ?seed=9f3a01c2         any mountain (core/worldSeed.js)
 *   ?seed=...#run=...      a challenge: that mountain, with someone's recorded run
 *
 * There is no server. A day's mountain comes from its UTC date, a friend's run
 * travels inside the link, and the player's own runs stay in localStorage.
 *
 *   recorder.js  records every run with a clock     codec.js     a run as text, and back
 *   playback.js  where the rider was at any moment  ghost.js     draws that rider
 *   line.js      the carved, glowing line           lineStore.js what is kept in the browser
 *   dates.js     days and their seeds               card.js      the text to paste in a chat
 *   riders.js    the same other riders at the start
 *   share.js     the card's buttons, the dialog a link opens with
 */

import "./daily.css";

import { registerMode } from "../../game/runs.js";
import { addOption, addPage } from "../../ui/options.js";
import { WORLD_SEED, mixSeed, seedText } from "../../core/worldSeed.js";
import { dayOf, dateKey, dateName, dailySeed } from "./dates.js";
import { encodeRun, decodeRun } from "./codec.js";
import { Recorder } from "./recorder.js";
import { Ghost } from "./ghost.js";
import { setOutRiders } from "./riders.js";
import { CarvedLine } from "./line.js";
import { bestLine, keepLine, dropLine, scoredRun, keepScored } from "./lineStore.js";
import { cardText, LEGEND } from "./card.js";
import { Briefing, shareCard, el } from "./share.js";

const SECONDS = 120;
/** Everyone starts a daily run here: the seeds are checked for it. */
const START = { x: 0, z: 0, facing: 0, speed: 10 };
/** A run counts as started where the best one was within this, m. */
const SAME_START = 40;

const CYAN = [0.133, 0.953, 1];
const MAGENTA = [1, 0.169, 0.82];

const NUM = (n) => Math.round(n).toLocaleString("en-US");
const LENGTH = (s) => (s === 60 ? "1 minute" : s % 60 ? `${s} seconds` : `${s / 60} minutes`);
const page = (query = "") => location.origin + location.pathname + query;

class Daily {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        this.seed = WORLD_SEED;
        /** The UTC day this page's mountain belongs to, or -1. */
        this.day = dailySeed(dayOf()) === WORLD_SEED ? dayOf() : -1;
        this.recorder = new Recorder(game);
        this.ghost = new Ghost(game);
        this.mine = new CarvedLine(game, "best", CYAN);
        this.theirs = new CarvedLine(game, "friend", MAGENTA);
        this.briefing = new Briefing();
        /** The run in this page's link. @type {import("./codec.js").Run|null} */
        this.friend = null;
        /** The player's best run on this mountain. @type {import("./codec.js").Run|null} */
        this.best = null;
        /** Race it when a run starts where it did. */
        this.raceBest = true;
        this._leaving = false;
        this._practice = false;
        this._runDay = -1;
        this._seen = null;
        this._fair = false;

        const query = new URLSearchParams(location.search);
        this._go = query.get("go") === "daily";
        // The address says which mountain this is from now on, whatever the date.
        if (this._go) history.replaceState(null, "", page("?seed=" + seedText(WORLD_SEED)));
        const packed = /^#run=(.+)$/.exec(location.hash)?.[1];
        this._opening = this._open(packed);
        addEventListener("hashchange", () => {
            if (/^#run=/.test(location.hash)) location.reload();
        });

        this._modes(!!packed);
        this._menu();
        this._hud = el("div", "daily-race");
        this._hud.setAttribute("aria-hidden", "true");
        this._hudName = el("span", "daily-race-name", this._hud);
        this._hudPoints = el("span", "daily-race-points", this._hud);
        this._hudGap = el("span", "daily-race-gap", this._hud);
        this._hudT = 0;
    }

    /** "2026-12-21" on a daily mountain, or "". */
    get date() {
        return this.day < 0 ? "" : dateKey(this.day);
    }

    // ------------------------------------------------------------- loading

    async _open(packed) {
        const saved = bestLine(WORLD_SEED);
        if (saved) {
            try {
                const run = await decodeRun(saved.run);
                if (run.seed === WORLD_SEED) this.best = run;
            } catch {
                dropLine(WORLD_SEED);
            }
        }
        if (!packed) return;
        try {
            const run = await decodeRun(packed);
            if (run.seed === WORLD_SEED) {
                this.friend = run;
            } else {
                // The run knows its mountain better than the address does.
                this._go_(`?seed=${seedText(run.seed)}#run=${packed}`);
            }
        } catch {
            this._broken = true;
        }
    }

    _go_(query) {
        this._leaving = true;
        location.replace(page(query));
    }

    async warmUp() {
        await Promise.all([this.ghost.warmUp(), this.mine.warmUp(), this._opening]);
        if (this._leaving) return;
        this.mine.show(this.best);
        this.theirs.show(this.friend);
        // Said on the first frame: until then the loading screen is up.
        this._first = this._broken ? this._sayBroken : this.friend ? this._sayChallenge : this._go ? this._sayDaily : null;
    }

    _sayBroken() {
        this.briefing.open("Challenge link", {
            lines: ["The run in this link is damaged or cut short, so there is no ghost to race. Ask for the link again."],
        }, [["Free ride", () => history.replaceState(null, "", location.pathname + location.search)]]);
    }

    _sayChallenge() {
        const f = this.friend;
        const lines = [`${f.name} set this in ${LENGTH(f.seconds)}${f.daily ? ` on the daily mountain of ${dateName(f.day)}` : ""}.`,
            "Race their ghost on the same mountain, from the same start."];
        if (this._countsToday()) lines.push("This is today's mountain, so the run counts as your daily run.");
        this.briefing.open(`${f.name}'s challenge`, { score: NUM(f.score), lines }, [
            ["Race", () => this._startMode(this._friendIsToday() ? "daily" : "challenge")], ["Free ride", null],
        ]);
    }

    _sayDaily() {
        const done = scoredRun(this.date);
        this.briefing.open(`Daily run, ${dateName(this.day < 0 ? dayOf() : this.day)}`, {
            lines: done
                ? [`Your scored run today: ${NUM(done.score)}.`, "Runs from here on are practice."]
                : ["Everyone rides this mountain today, from the same start, for 2 minutes.",
                    "The first run you finish is the one that counts. Later runs are practice."],
        }, [[done ? "Practice" : "Start", () => this._startMode("daily")], ["Free ride", null]]);
    }

    /** The same path as the run button, so everything hears of it in order. */
    _startMode(id) {
        this.game.runs.pick(id);
        this._press = true;
    }

    _friendIsToday() {
        const f = this.friend;
        return !!f && f.daily && f.day === dayOf() && f.seconds === SECONDS && WORLD_SEED === dailySeed(f.day);
    }

    _countsToday() {
        return this._friendIsToday() && !scoredRun(dateKey(dayOf()));
    }

    // --------------------------------------------------------------- modes

    _modes(challenge) {
        registerMode({
            id: "daily", name: "Daily run", order: 10, seconds: SECONDS, hound: true,
            blurb: "One mountain a day, the same for everyone. Your first finished run counts.",
            board: () => dateKey(this._runDay) + (this._practice ? " practice" : ""),
            title: (ev) => (ev.cause ? "" : `${this._practice ? "Daily practice" : "Daily run"}, ${dateName(this._runDay)}`),
            rows: () => {
                const s = scoredRun(dateKey(this._runDay));
                return [
                    ["This run", this._practice ? "Practice" : "Counts for today"],
                    ...(this._practice && s ? [["Scored run today", NUM(s.score)]] : []),
                    ...this._versus(),
                ];
            },
            start: (runs) => {
                const today = dayOf();
                if (dailySeed(today) !== WORLD_SEED) {
                    runs.quit();
                    this._go_("?go=daily");
                    return;
                }
                this._runDay = this.day = today;
                this._practice = !!scoredRun(dateKey(today));
                this._place(START, true);
            },
        });
        if (!challenge) return;
        registerMode({
            id: "challenge", name: "Challenge", order: 11, hound: true,
            blurb: "Race the ghost in the link you opened.",
            seconds: () => this.friend?.seconds ?? SECONDS,
            board: () => (this.friend ? `${seedText(WORLD_SEED)} ${this.friend.name} ${this.friend.score}` : ""),
            title: (ev) => (ev.cause ? "" : `${this.friend.name}'s challenge`),
            rows: () => this._versus(),
            start: (runs) => {
                const f = this.friend;
                if (!f) {
                    runs.quit();
                    this._sayBroken();
                    return;
                }
                this._runDay = dayOf();
                this._practice = !this._countsToday();
                this._place({ x: f.x[0], z: f.z[0], facing: f.facing[0], speed: f.speed }, true);
            },
        });
    }

    /** The result against the ghost that was raced. */
    _versus() {
        const r = this.ghost.run;
        if (!r) return [];
        const d = this.game.tricks.score - r.score;
        return [
            [this.ghost.name, NUM(r.score)],
            ["Result", d > 0 ? `You win by ${NUM(d)}` : d < 0 ? `You lose by ${NUM(-d)}` : "A tie"],
        ];
    }

    /**
     * To the start line. `fair`: set the slope up the same for everyone. The
     * other riders then start out the same as well (riders.js).
     */
    _place(at, fair) {
        const { slalom, trees, hound } = this.game;
        // The world stands still until the rider is there; `pre` does the rest.
        this._fair = fair;
        const placed = this.game.placeRider(at.x, at.z, at);
        for (const c of slalom.courses.values()) c.next = c.passed = c.start = c.done = 0;
        slalom.active = null;
        trees.active.clear();
        if (hound.state !== "away") hound._gone?.(hound.wait);
        return placed;
    }

    // ---------------------------------------------------------------- menu

    _menu() {
        addOption({
            kind: "check", key: "raceBest", label: "Race your best ghost", def: true,
            apply: (v) => { this.raceBest = v; },
        });
        const where = el("p", "daily-where"), line = el("p", "daily-where");
        const row = el("div", "pm-buttons");
        let menu = null;
        const button = (label, act) => {
            const b = el("button", "", row, label);
            b.type = "button";
            b.onclick = act;
            return b;
        };
        const race = button("Race your best line", () => menu.confirmRun("Race your best line", () => {
            const b = this.best;
            menu.close();
            this._again = true;
            this._place({ x: b.x[0], z: b.z[0], facing: b.facing[0], speed: b.speed }, false)
                .then(() => this._startMode("score"));
        }));
        const clear = button("Clear your best line", () => menu.ask("Clear your best line", "The saved ghost for this mountain will be lost.", () => {
            dropLine(WORLD_SEED);
            this.best = null;
            this.mine.show(null);
            sync();
            menu.pages[menu.pageIndex].tab.focus();
        }));
        const home = button("Back to the usual mountain", () => menu.confirmRun("Return to the usual mountain", () => this._go_("")));
        const sync = () => {
            where.textContent = !WORLD_SEED ? "This is the usual mountain."
                : this.day >= 0 ? `This is the daily mountain of ${dateName(this.day)}.`
                : `This is mountain ${seedText(WORLD_SEED)}.`;
            line.textContent = this.best
                ? `Your best run here scored ${NUM(this.best.score)} in ${LENGTH(this.best.seconds)}. Its line stays in the snow.`
                : "Finish a timed run and its line stays in the snow here.";
            race.disabled = clear.disabled = !this.best;
            home.hidden = !WORLD_SEED;
        };
        addPage({
            name: "Mountain",
            build: (m) => {
                menu = m;
                const s = el("section");
                s.append(where, line, row);
                return s;
            },
            sync,
        });
    }

    // -------------------------------------------------------------- frames

    idle() {
        const { input } = this.game;
        if (this._first) {
            this._first();
            this._first = null;
        }
        if (this._press && !this.briefing.isOpen) {
            this._press = false;
            input.runPressed = true;
        }
        if (this.briefing.isOpen) {
            // Escape and Start answer this dialog, not the pause menu.
            input.menuPressed = false;
            input.lockLost = false;
            this.briefing.pad();
            return true;
        }
        return this._leaving;
    }

    pre(dt) {
        const { runs } = this.game;
        if (runs.state !== "free" && runs.stats !== this._seen) {
            this._seen = runs.stats;
            this._begin(runs);
        }
        if (dt > 0 && this._fair) {
            this._fair = false;
            setOutRiders(this.game, mixSeed(WORLD_SEED ^ 0x51de));
        }
        this.recorder.pre(dt);
    }

    /** A run has started (any mode): clear the last card, pick the ghost. */
    _begin(runs) {
        this._card?.remove();
        this._card = null;
        const again = this._again;
        this._again = false;
        const p = this.game.character.position, f = this.friend, b = this.best;
        if (f && (runs.mode.id === "challenge" || (runs.mode.id === "daily" && this._friendIsToday()))) {
            this.ghost.race(f, { name: f.name, rgb: MAGENTA });
        } else if (b && (this.raceBest || again) && runs.seconds
            && Math.hypot(b.x[0] - p.x, b.z[0] - p.z) < SAME_START) {
            this.ghost.race(b, { name: "Your best", rgb: CYAN });
        } else {
            this.ghost.race(null);
        }
        // The recorder starts with the first moving frame; the ghost must not see the last run's clock.
        this.recorder.t = 0;
        this._hud.classList.toggle("own", this.ghost.run !== f);
        this._hudT = 0;
    }

    score(dt) {
        this.recorder.sample(dt);
    }

    draw(dt) {
        const { runs, hud } = this.game;
        for (const ev of runs.events) if (ev.kind === "runEnd") this._end(ev);
        if (runs.state !== "free") {
            this.ghost.draw(this.recorder.t, dt);
        } else if (this.ghost.run) {
            this.ghost.race(null);
        }
        this.mine.draw();
        this.theirs.draw();
        const on = !!this.ghost.run;
        if (on !== !!this._hud.parentNode) on ? hud.region("top").append(this._hud) : this._hud.remove();
        if (!on || (this._hudT -= dt) > 0) return;
        this._hudT = 0.2;
        const gap = Math.round(this.game.tricks.score - this.ghost.points);
        this._hudName.textContent = this.ghost.name;
        this._hudPoints.textContent = NUM(this.ghost.points);
        this._hudGap.textContent = gap > 0 ? `You lead by ${NUM(gap)}` : gap < 0 ? `You trail by ${NUM(-gap)}` : "Level";
        this._hud.classList.toggle("lead", gap > 0);
    }

    // ------------------------------------------------------------- results

    _end(ev) {
        const id = ev.mode.id, score = ev.run.score;
        const counts = (id === "daily" || id === "challenge") && !this._practice;
        const run = this.recorder.finish(score, counts || id === "daily");
        const date = dateKey(this._runDay);
        if (counts) keepScored(date, score);
        if (!run) return;
        const text = encodeRun(run);
        const line = id === "daily" || id === "challenge" || id === "score";
        if (line) text.then((t) => {
            if (score <= 0 || score <= (this.best?.score ?? 0)) return;
            keepLine(WORLD_SEED, score, t);
            this.best = run;
            this.mine.show(run);
        }).catch((err) => console.warn("The line could not be kept:", err));
        if (!line) return;
        const link = text.then((t) => page(WORLD_SEED ? "?seed=" + seedText(WORLD_SEED) : "") + "#run=" + t);
        const f = id === "challenge" || (id === "daily" && this._friendIsToday()) ? this.friend : null;
        const d = f ? score - f.score : 0;
        const card = cardText({
            where: id === "daily" ? `daily run, ${dateName(this._runDay)}`
                : id === "challenge" ? `against ${f.name}'s ghost` : `${LENGTH(ev.run.seconds).replace(" minutes", "-minute").replace(" minute", "-minute").replace(" seconds", "-second")} run`,
            score, picture: String(this.recorder.picture), best: ev.run.best, bestPts: ev.run.bestPts,
            note: [id === "daily" && this._practice ? "practice" : "",
                f ? (d > 0 ? `${NUM(d)} ahead of ${f.name}` : d < 0 ? `${NUM(-d)} behind ${f.name}` : `level with ${f.name}`) : ""]
                .filter(Boolean).join(", "),
            link: id === "daily" ? page("?go=daily") : "",
        });
        this._card = shareCard(this.game.results.extra, { text: card, legend: LEGEND, link, name: run.name });
    }
}

export const create = (game) => new Daily(game);
