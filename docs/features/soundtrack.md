# Music that rides with you, and the aurora hour

Nobody has listened to this yet. Everything said about the sound below was measured on rendered audio, so the levels
and timing are known and the taste is not. Listen before shipping it.

## Music that rides with you

The built-in tracks follow the ride. **Music reacts to riding** on the Music page turns it off (default on), and the
tracks then play untouched, except for the bail muffle.

| What happens | What the music does |
|---|---|
| A real air | The low end and the drums drop out within a tenth of a second of the lip and the highs open. An echo and a reverb come up, and a drum roll on the track's beat goes from eighths to sixteenths to thirty-seconds as the hang time grows. |
| A clean landing, or onto a rail | Everything is back at once, with a sub hit in the track's key and a splash. The track itself jumps to its nearest bar line, so the downbeat lands with the board. Extra hats run for two bars. |
| A sketchy landing | The low end comes back with no hit. |
| Style rank and speed | Dusting is filtered and laid back; Avalanche is open, with hats added on top. |
| A grind | A slow metallic sweep, and the sound leans to the side the balance needle is on. |
| A manual | The same lean, with a little echo. |
| Boost | The filter opens and the highs lift while it burns. |
| The Drifthound | The highs close as it gains, and a heartbeat comes in on the beat: every other beat, then every beat inside 28 m. |
| The aurora hour | Fully open, with a wash of reverb. |
| A bail | The muffle from before. |

A real air is one whose whole flight will last 1.05 s, or 0.85 s off a kicker, a halfpipe's lip or a lift. The flight
is worked out from height and climb a tenth of a second after takeoff.

### Landing on the beat

A landing cannot wait for the next beat, so the track moves to the landing. Tracks are decoded whole and played from
memory, which allows a jump to the sample: 6 ms of crossfade, under the hit and the echo's tail. The jump is half a bar
at most (0.86 s in the slowest track). A second landing within three bars of a jump goes to the nearest beat instead, so
a run of quick airs does not hold the song in place. The roll and the hats sit on the same grid.

`tools/beats.py` measured the tracks: tempo from the onset pulse over the whole file, the first beat from when the
average beat's highs have half risen, and the bar line from where the sections change.

| Track | Tempo | First beat | Sections change at beats | Key | Loudness |
|---|---|---|---|---|---|
| Final Hour | 170.00 | -0.3 ms | 112, 192 | A minor | -15.4 LUFS |
| Empacotatron | 168.00 | -0.2 ms | 32, 128 | A minor | -16.7 LUFS |
| Shine Blitz | 140.01, used as 140 | 4.5 ms | 8, 16, 24, 32, 64, 112, 128 | G minor or E flat | -9.1 LUFS |
| Bright Melodic EDM | 140.14, used as 140 | 4.1 ms | too short to tell | D or G | -7.9 LUFS |

The last two are loops of exactly 36 and 4 bars at 140. The bar line of Bright Melodic EDM is assumed to be its first
sample, as for the others. The tracks are now leveled to -14 LUFS.

### YouTube

Its player gives us a volume and nothing else. The volume dips to 40% in a real air and comes back on landing with the
sub hit, moves between 80% and 100% with intensity, and dips on a bail. There is no beat to follow. The volume sent is
right in the code; it was not tried against a live YouTube player.

### Measured

`node tools/checks/music.mjs` runs the game's own sound code on an offline context, without the GPU, and fails if any of
this stops being true. Pass `--wav DIR` to keep the renders and listen to them.

Levels in dB for each band, on a 2.4 s air at a cruise:

| Track | | 25-120 Hz | 120-500 Hz | 0.5-2 kHz | 2-7 kHz | 7-18 kHz |
|---|---|---|---|---|---|---|
| Final Hour | before | -22.7 | -29.3 | -37.9 | -43.3 | -50.4 |
| | in the air | -77.7 | -39.6 | -34.8 | -39.6 | -36.4 |
| | first 0.33 s down | -13.5 | -29.0 | -41.1 | -36.0 | -31.2 |
| | after | -22.3 | -28.7 | -37.5 | -43.1 | -41.1 |
| Empacotatron | before | -23.4 | -30.7 | -33.6 | -40.5 | -50.4 |
| | in the air | -69.6 | -35.4 | -30.6 | -37.5 | -41.9 |
| | first 0.33 s down | -16.7 | -35.1 | -33.7 | -34.7 | -31.6 |
| | after | -24.7 | -31.6 | -33.6 | -40.1 | -42.9 |

The other two behave alike: the low end falls 52 and 54 dB in the air, and the top band rises 9 and 11 dB. Between
Dusting and Avalanche the top band differs by 23 dB and 2 to 7 kHz by 4 dB.

- The bar line lands 7.6 to 8 ms after the landing call in all four tracks, and 25 to 120 Hz is back at its old level
  within 26 ms.
- Clicks: with a pure tone for a track, taken through every color, a bail and a pause, nothing above 3 kHz comes within
  41 dB of the tone. At the landing's join it is 27 dB under, and the splash covers that.
- Clipping: the loudest case (Avalanche, boost, the beast, aurora, hard landings, all the game's sounds) peaks at
  -0.3 dB true peak. The master clipped before this work, by up to 1 dB, so a soft rounding stage now follows its
  compressor in `audio/sfx.js`.

## The aurora hour

At night, after 80 to 130 s of riding, the aurora swells for 10 s until it fills the sky and colors the snow. Then for
60 s gravity in the air is 0.6 of normal and clears pay double. A card announces it and a clock at the top counts it
down. The log says it is fading 10 s before the end, and the sky dims with it. The next one comes 200 to 300 s of riding
later. **Aurora hour** on the Game page turns it off (default on).

- Gravity changes only while the board is on snow, a rail or a lift, so each flight has one gravity from the lip to the
  landing. If time runs out in the air, everything holds until the landing and the clock reads "until you land".
- It does not start by day, while the Drifthound is out, or in a mode marked `fair`, and starting such a mode ends it.
- The light on the snow is in the ambient light every material reads: green, cyan and magenta from three sides that turn
  slowly, so each side of a track takes a different color.

### Flights in eased gravity

Ridden in the real game at 0.6 gravity with no steering, one flight for each speed at each place. The flights at
18 m/s (and at 36 m/s off the tower ramps) were repeated at 30 and 144 steps a second: same results, within 0.1 s of air.

| Launch | Places and speeds | Result |
|---|---|---|
| Ramps before lift towers | 3 places, 9 to 36 m/s | 14 of 14 cleared the tower and landed clean, 2.7 to 5.1 s of air. The fast ones carry on over a second, third or fourth tower. |
| Ramps before trees | 2 places, 9 to 36 m/s | 9 of 10 cleared all three trees. One place at 9 m/s hits a tree before the lip, and does the same in normal gravity. |
| Cable kickers | 3 places, 9 to 36 m/s | 15 of 16 caught the rope. The miss, at 9 m/s, misses in normal gravity too. |
| Halfpipes | 2 pipes, 12 to 26 m/s | Every air came down 0.4 m inside the lip, clean, with no bails. An air lasts about 1.6 times as long. |

The halfpipe's drift back over the wall and the sideways hop off a rail were worked out from the normal gravity. Both
now read the eased one.

## Cost

Measured at 1920x1080 on the balanced preset, with another game running on the same GPU: the full aurora adds 0.1 to
0.7 ms of GPU time to a 4.4 ms frame. The music takes 0.1 ms of CPU a frame (0.6 ms at worst), and the rest of the
feature under 1 microsecond.

## Code

| File | What |
|---|---|
| `features/soundtrack/ride.js` | What the rider is doing, and which landings count |
| `features/soundtrack/aurora.js` | The event: clock, gravity, points, HUD |
| `audio/musicMix.js` | The sound graph and the added percussion |
| `audio/music.js` | The playlist, playback, and the jump to the bar line |
| `audio/tracks.js` | Tempo, key and level of each track |
| `render/sky.js`, `shaders/sky.fragment.wgsl` | `sky.swell`, 0..1 |

Other features can read `game.features.by.soundtrack.aurora` (`active`, `left`, `swell`) and call its `start()`.

To add a track, put it in `public/music`, credit it, run `python tools/beats.py FILE` and copy the numbers into
`tracks.js`. It needs a steady tempo and a bar line at its first sample.

## Not done

- No listening test, on speakers or headphones. The first things to judge by ear: whether the jump to the bar line reads
  as a drop or as a skip, the level of the drum roll in long airs, and how dull Dusting sounds.
- A sustained pad in the track's key for the aurora hour was left out, as its fit with the chords cannot be measured.
- YouTube's volume was not tried with a live player.
- A track is held in memory while it plays, 52 MB for the longest, and starts once it has all arrived instead of while it
  loads. The next track is fetched ahead.
- AI riders keep normal gravity in the aurora hour.
