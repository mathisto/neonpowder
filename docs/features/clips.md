# Replays

A big landing, a hard bail or a catch by the Drifthound can be watched again from film angles, with slow motion and the
trick's name and points, and saved as a video. The world waits while the replay plays, and the ride goes on from the
same frame.

## For the player

- After a big moment, "Watch the replay" shows in the bottom right corner for 7 seconds. V plays it.
- V at any other time plays the last 8 seconds.
- V, `Esc`, or B on a pad skips. The ride comes back after half a second of stillness, so nobody lands blind.
- When the film ends there are four buttons: Save video, Share (where the browser can share files), Watch again, and
  Back to riding. V also saves.
- The results screen has "Watch the best moment", which a pad can reach. The best moment is kept per run, and per
  session while riding free. The best saved landing, rail or gap takes priority over a crash or catch.
  With no qualifying trick, the fallback button names the crash or the Drifthound catch.
- The Game page of the pause menu has a "Replays" check. Off, nothing is recorded and nothing is offered.

The file stays on the player's machine. It is named after the trick, such as `neon-powder-cab-180-2026-12-22.mp4`.

## What counts as a moment

`moments.js` gives each event a weight. At 1 or more the prompt shows. Above 0.3 the clip is kept as the best so far if
nothing better has happened. Weight breaks ties within the two groups. An exact tie keeps the earlier moment.

| Moment | Weight |
|---|---|
| Landing | 0.65 × points against the best trick (at least 1,500) + 0.45 × air against the longest air (at least 1.7 s), + 0.25 for a new record; × 0.8 if sketchy |
| A trick with the tone `gap` | 1.05, plus up to 0.6 for its points |
| Bail | 0.3 + 0.6 × how hard, plus up to 0.4 for the height of the fall |
| Caught by the beast | 2 at impact, 2.5 for the full scene |

The clip is cut 1 to 3 seconds after the moment, depending on its kind, so the ride out is in it.

## The film

`director.js` cuts between shots where the action changes, and tries 2 to 8 camera places for each one. It keeps the
place with the clearest line to the rider past the snow, the trees and the towers.

| Moment | Shots |
|---|---|
| Landing | in front or alongside, level in the air, from above on airs over 2.1 s, low in the snow by the landing, behind on the way out |
| Bail | alongside, planted where it happens, a slow push toward the rider |
| Catch | ahead of the rider looking back at the beast, alongside for the bite, up and away |
| Last 8 seconds | four angles in turn |

Time runs at 0.36 round the peak of an air and 0.27 to 0.42 at the landing, the hit or the bite. Depth of field follows
the rider. At night a lamp hangs near the rider on the camera's side.

## The video

Frames sit on an exact 60 fps grid (30 where the game runs below 45 fps) whatever the display does. The file is
16:9 with the bars, the title and the game's name drawn in: 1280 × 720, or 1920 × 1080 when the film frame is wider
than 1,400 pixels. The bit rate is about 8 Mbit/s and 17 Mbit/s.

| Browser has | File |
|---|---|
| WebCodecs with H.264 and AAC | MP4 |
| WebCodecs without H.264 or AAC | MP4 with VP9 (1280 × 720 at 30 fps) and Opus in their place |
| Only MediaRecorder | MP4 or WebM, whichever it can write |
| Neither | no file; the replay still plays |

The sound of the game is in the file. Music from YouTube is not: a page cannot read that player's sound.

## For other features

`game.features.by.clips` has:

- `mark(label, weight, { points, stats, kind, air })`: call a moment when it happens.
- `playing`: true while a replay has the screen.

A feature that draws something of its own can return `replay: { save(old), load(state) }` from its `create`. The
contract is in the comment at the top of `game/src/features/clips/index.js`.

## Where the code is

Everything is in `game/src/features/clips/`.

| File | What it does |
|---|---|
| `index.js` | stages, prompt, title, buttons, the camera |
| `recorder.js` | the last 12 seconds, in a ring |
| `moments.js` | weights |
| `director.js` | shots, cuts, slow motion |
| `playback.js` | draws the recording in the live scene, then puts the game back |
| `video.js`, `mp4.js`, `tap.worklet.js` | the encoder, the file, the sound |

The recorder keeps what was drawn (bones, cloth, board, the beast's parts at 60 Hz, the other riders at 20 Hz), so a
replay does not depend on running the physics again. Tracks and spray are made again from the motion, in a second snow
field that belongs to the replay.

Shared files changed: `post/postChain.js` and `shaders/post/dof.fragment.wgsl` take the start and end of the far blur
from `post.lens` during a replay. Their numbers are unchanged the rest of the time.

## Cost

| What | Measured |
|---|---|
| Recording while riding | 0.01 to 0.15 ms a frame |
| Drawing and handing over a video frame during a replay | 0.4 ms median, 0.9 ms at the 95th percentile, at 1920 × 1080 |
| Memory for the ring and the two clips | 44 MB |
| Graphics memory for the second snow field | 16 MB |

The times are processor time in the headless probe on the development PC. The frame rate on a display was not measured.

## Tested

- `game/tools/checks/clips.mjs` lands a jump, plays it, and compares the live game before and after: position, velocity,
  chain, score, run clock, camera, bones, cloth, spray, other riders and lifts are identical. It also checks that the
  rider is in at least 98% of the frames, that the lens stays 0.3 m off the snow, that the video loads and has the right
  length, that a marked moment plays from the results screen, and that the check in the menu turns it all off.
- The same comparison passed for clips recorded at 30, 60 and 144 fps, for a bail, and for a catch by the beast, by day
  and by night.
- `ffprobe` and `ffmpeg` read files from the H.264, VP9 and MediaRecorder paths, and decoded the first two whole. An
  H.264 file at 1920 × 1080 held 438 frames in 7.3 s, which is every frame at 60 fps.
- With real key presses: V plays, `Esc` skips without opening the pause menu, and V on the last screen downloads the file.
- Wide (1280 × 400) and tall (390 × 780) windows were looked at.

## Limits

- Not tested: a real pad, the Share button, Firefox, Safari, a multiplayer room, and the `replay` contract with another
  feature's objects.
- The other riders' weapons and tracks are left out of a replay. Riders in a multiplayer room are drawn where they are
  now, not where they were.
- The world waits for one player only. In a multiplayer room the others ride on.
- A dense stand of trees can still put a bough at the edge of a shot.
