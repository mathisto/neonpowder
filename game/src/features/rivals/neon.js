/** The strength and the two colors of the light on the gates and the rail jam's stage. */

import { S } from "../../core/settings.js";

export const CYAN = [0.1, 0.9, 1.0], PINK = [1.0, 0.2, 0.6];

/** A light's strength: k is 1 for a strip that reads at a distance, day or night. */
export function glowOf(night, k) {
    // The night switch turns S.sunIntensity down; the strips keep the day's level.
    return (night._daySun || S.sunIntensity) * (0.035 + 0.02 * night.amount) * k;
}
