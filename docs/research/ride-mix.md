# Hearing the edge through a turn

## What should change

At a constant speed, moving from a straight glide onto an edge should expose a short bite and a narrower sustained scrape. When the tail breaks loose, the broader skid takes over. Crossing a drift should darken the board, with the displaced snow still audible briefly as the rider unweights. In the air there is no edge contact. A tiny hop in still air should be quiet. Landing down a matching slope should be less emphatic than hitting a flatter patch at the same vertical speed.

## Evidence and interpretation

A [snowboard carving study](https://www.jstage.jst.go.jp/article/jsmeshd/2015/0/2015__A-5-1_/_article/-char/en) measured reaction force between the bindings and board through turns. A turn command alone cannot tell the mixer how much the board is loaded. The controller supplies a normalized estimate of pressure and an independent sideways speed. Neither is calibrated to the study's instrumentation.

[Max Lachmann’s account of recording SNOW](https://www.asoundeffect.com/recording-and-designing-the-winter-sound-effects-for-snow/) describes the team rejecting an overly icy prototype recorded on a local slope. [Matt Script’s account of a snowboarding shoot](https://www.asoundeffect.com/sound-library/snowboarding/) distinguishes glides, carves, turns, stops and landings. Those references guided event separation. This game uses its own [existing CC0 cuts](../../game/public/sounds/field/CREDITS.txt), including three Nox_Sound snowboard slides, a Swiss Alps wind recording and two different contacts from a hard-snow fall. Soft landings use the darker cut of that fall. A future dedicated powder landing recording could improve the match.

A [wind-tunnel study](https://pubmed.ncbi.nlm.nih.gov/28742424/) measured different levels at the two ears of a cyclist as speed and head orientation changed. Our camera hears the incoming airflow projected onto its horizontal axis. The study concerns a cyclist's ears, so its decibel values and ear asymmetry do not directly specify the gains or pan of a chase camera.

The existing recordings have useful differences. I decoded each MP3 to 32 kHz mono float with FFmpeg and measured full-clip RMS and band energy with a real FFT. Values are dBFS, rounded to 0.1 dB. The 2.7–6 kHz band here is a comparison window, not a physical definition of edge noise.

| Recording | RMS | 2.7–6 kHz |
| --- | ---: | ---: |
| Base | −25.5 | −41.0 |
| Edge | −21.0 | −33.4 |
| Slide | −23.6 | −38.7 |
| Wind | −19.4 | −32.0 |
| Soft | −18.9 | −38.1 |
| Firm | −19.4 | −33.2 |

The edge cut already carries about 7.6 dB more in that band than the glide. Wind competes directly with both. This led to lower high-speed wind gain and a single shared low-pass filter for the board recordings. It keeps the sharp edge on packed tracks and mellows the sound on loose snow. The wet machine-made rollers get a darker setting. The cutoff and time constants are listening choices, not measured snow transfer functions.

## Implementation

- `edgeLoad` controls the bite. `edgeSlip` in m/s moves emphasis toward a skid between 0.3 and 6.3 m/s across the board. Legacy poses fall back to carved lean and projected velocity. The left-right placement follows the board from the camera's point of view, with spray on the other side.
- `powder` is the controller's normalized depth signal. When unavailable, the visible groove depth provides an approximation. Intact crust, a packed track, grooming or the halfpipe reduce the soft layer. Edge bite and displaced snow decay with 90 and 160 ms time constants. Leaving the ground cuts the board beds with a 12 ms gain constant.
- Wind uses velocity relative to the moving air, including vertical motion on jumps. Flight gain scales with the relative speed. Touchdown gain follows speed into the snow, capped at 12 m/s for the mix. Landing pitch also depends on that speed and the cushion. An NPC thud no longer consumes the player's landing cooldown. The eight-voice cap remains global.
- A launch now releases the existing snowboard glide. Use the previous grounded contact for up to 125 ms, since the board is already airborne when the controller reports the pop. Deep powder uses a broad piece of the base recording. Thinner snow uses a slide and packed snow uses an edge. Pressure and charge shape level and duration. Four low-transient regions per take rotate in a fixed order. Starts and ends have zero gain. The one-shot shares the voice ceiling with other impacts.
- Five parallel noise loops and one oscillator formerly masked the recordings as they loaded, then continued silently. They and their ten per-tick parameter writes are retired. A missed board decode now borrows a surviving snowboard recording at another offset. If all three fail, the board stays silent. Missing wind is also silent. The field check reports missing decodes even when this fallback works.
- The filter sits only on the three board loops. No new recordings or persistent voices. Wind, lift machinery, the Drifthound and the crash recording bypass that filter. Unchanged [Web Audio targets](https://developer.mozilla.org/en-US/docs/Web/API/AudioParam/setTargetAtTime) continue converging without new scheduling calls. In a mock 1,200-frame test at 60 Hz the baseline submitted 15 parameter targets per frame. The new mix averaged 0.01 in a steady glide, 6.00 in repeated turns at constant speed and 11.29 with continuously changing velocity, pressure, slip and snow. This counts control calls only. It does not measure render time or Web Audio DSP cost.

## Listening procedure

Run this in PowerShell from the integrated worktree's game folder. Use an otherwise idle hidden probe slot.

```powershell
$env:MIX_OUT = Join-Path (Resolve-Path ../../../overnight) 'release'
node tools/probe.mjs tools/compare-snow.mjs --size 1920x1080 --timeout 500
python tools/measure-snow.py $env:MIX_OUT --sources
```

The comparison uses `git show 2477dad:game/src/audio/field.js` and the current field mixer. Each plays the same scripted 20 seconds of controller telemetry sampled at 60 Hz. They use the same recordings, start offsets and gain of 0.8. [OfflineAudioContext suspension](https://developer.mozilla.org/en-US/docs/Web/API/OfflineAudioContext/suspend) is quantized to the audio render block. Outputs are stereo 48 kHz PCM, before the main compressor. There is no music or generated noise. The comparison isolates the board, wind, jumps and landings. It does not include NPCs, the chase or surrounding machinery.

| Seconds | Listen for |
| --- | --- |
| 0–2 | Glide increasing from rest |
| 2–4.5 | Hardpack, then the brief unload between turns |
| 4.5–5.6 | The tail scrubs sideways |
| 6–10 | Thinner cover giving way to a deep drift at 8 s |
| 10–11 | Wind alone after takeoff, followed by a 5 m/s powder landing |
| 13–14 | A second jump off a groomed approach and a 10 m/s firm landing |
| 15.5–16.6 | A second skid on packed snow |
| 17–20 | Crosswind during deceleration |

## Measurements

The first comparison kept a fixed splat at takeoff. Listening revealed a sharp repeated crack at 10 and 13 s. The revised comparison uses a groomed second approach beginning at 12.5 s in both versions. Use the two files in `release` together. Never mix the earlier fixture and this one. `measure-snow.py` uses NumPy and optionally FFmpeg for the original assets. It writes segment start and end times, RMS, high-band energy, stereo bias and the first 100 ms peak to `segments.json`.

| Measurement, dBFS | Baseline | Candidate |
| --- | ---: | ---: |
| Entire mix RMS | −29.11 | −30.80 |
| Entire mix peak | −6.35 | −7.06 |
| Packed turns, 2.7–12 kHz | −38.31 | −41.06 |
| Drift turns, 2.7–12 kHz | −41.63 | −48.91 |
| First 100 ms powder release peak | −8.47 | −23.64 |
| First 100 ms groomed release peak | −9.60 | −17.39 |
| Powder touchdown RMS | −24.40 | −23.94 |
| Firm touchdown RMS | −19.36 | −19.50 |

The high-band difference between packed and drift turns grew from 3.32 to 7.85 dB. The release peaks dropped 15.17 and 7.79 dB. Touchdown RMS stayed within half a decibel of the respective originals. These are windows into the full board-plus-wind signal. They include the natural variation of the clips and do not isolate any single control. Check both the native volume and an approximate 1.7 dB gain match before judging.

The isolated branch passed 265 unit tests, ESLint and `node tools/snowSignals.mjs`. Tests include envelope timing at 30, 60 and 144 Hz, all eight combinations of board recording availability and deterministic release selection. No live controller, headphone or player acceptance is implied.

Listen at the same comfortable device volume. Compare the two files blind if possible. In the game, try shouldering the same turn on Mill Creek and then drifting the tail across it, do a second pass in an existing groove on Infinite, and orbit the camera to check stereo orientation. The intended test is whether it is possible to hear the change in grip without looking at the rider. Automated levels and the fixed telemetry cannot establish that preference.
