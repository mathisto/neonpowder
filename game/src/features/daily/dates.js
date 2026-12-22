/**
 * Days and their seeds. A day is a UTC date, so everyone in the world is on
 * the same mountain at the same time; it is kept as a day number (days since
 * 1970-01-01). Pure: no DOM, so it runs under `node --test`.
 */

import { SEEDS } from "./seeds.js";

const DAY_MS = 86400000;

/** The UTC day number of a time. */
export const dayOf = (ms = Date.now()) => Math.floor(ms / DAY_MS);

/** A day as "2026-12-21": the key its results are kept under. */
export const dateKey = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** A day for people to read: "December 21", or "Dec 21". */
export const dateName = (day, month = "long") =>
    new Intl.DateTimeFormat("en-US", { month, day: "numeric", timeZone: "UTC" }).format(new Date(day * DAY_MS));

/**
 * The seed of a day's mountain, from a list of mountains checked in advance:
 * on each the start is clear, groomed snow and every kind of feature occurs in
 * the first 2 km. The list comes round again after its length in days.
 */
export const dailySeed = (day) => SEEDS[((day % SEEDS.length) + SEEDS.length) % SEEDS.length];
