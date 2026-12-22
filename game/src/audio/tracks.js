/**
 * The built-in tracks and what was measured about each (see
 * public/music/CREDITS.md for the credits).
 *
 * `tools/beats.py` measures the numbers offline. All four are sequenced to an
 * exact tempo and start on the first beat of a bar at their first sample, so a
 * beat is at k * 60 / bpm seconds: the average onset in each file sits within
 * 2 ms of that grid.
 *
 *   bpm    beats a minute; four beats to a bar in every track
 *   root   the key note's frequency in the sub range, Hz, for the landing hit
 *   gain   brings the track to -14 LUFS (measured -7.9, -16.7, -15.4, -9.1)
 *   loop   seconds of a short loop that repeats, cut to whole bars
 *   seconds  how long a loop plays before the next track
 */

export const TRACKS = [
    { file: "final-hour.ogg", title: "Final Hour", artist: "isaiah658", bpm: 170, root: 55, gain: 1.17 },
    { file: "empacotatron.ogg", title: "Empacotatron", artist: "Fupi", bpm: 168, root: 55, gain: 1.36 },
    { file: "shine-blitz.ogg", title: "Shine Blitz", artist: "zesona", bpm: 140, root: 49, gain: 0.57, seconds: 123, loop: 61.7128 },
    { file: "bright-melodic-edm.ogg", title: "Bright Melodic EDM", artist: "Fupi", bpm: 140, root: 73.4, gain: 0.5, seconds: 55, loop: 48 / 7 },
];

export const BEATS_PER_BAR = 4;
