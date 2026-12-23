# Snow effects and the Drifthound

## Decision

Use recorded board contact as the long-term foundation. For a fictional predator, audition a designed call against an animal recording. Keep the runtime responsible for onset, perspective and silence. This keeps the scary part tied to the animal's behavior.

## What made it sound electronic

Two separate howl paths drew long oscillator sweeps. The departure used a sawtooth voice with regular vibrato. The close-up added a square wave and a feedback delay. Neither contained an irregular intake of breath or a real change of throat shape. The game also stacked pitched cues when a jump, gap, trick and reward all landed together. Sustained carve level could remain identical during a change of grip.

The branch uses one Sound-generated 4.7 second source for the close-up and distant call with different levels. It skips 180 ms of leading quiet, runs through the existing effects bus and compressor, and fades any previous tail on retrigger. The measured source peak is −5.73 dBFS, RMS −21.42 dBFS, with about 1.3 seconds of quiet at the end. These are technical checks. The animal character needs listening review in context. The call starts 4.95 seconds into the catch, so its tail continues under the results. Listen especially for overlap if restarting immediately.

The setting **Arcade chimes** defaults off. It covers the recurring jump, clear, trick, rank, goal and results cues. The end-of-clock warning remains. Side slip now influences the existing carve channel. The high-speed groomer buzz and the sweep of wind across the ears are lower. There is still synthesized contact and combat audio in this build.

## Evidence and alternatives

| Approach | Use it for | Limit and test |
|---|---|---|
| Field recording | Underfoot snow, wind in a hood, chair hardware, binding movements | A single on-camera mic confuses turbulent air with what the rider hears. Record one protected close source and one stationary perspective. Compare without processing. |
| Licensed library | Missing one-shots and real animal timbres | [Pro Sound Effects Wolves](https://www.prosoundeffects.com/libraries/wolves) lists long calls, breathing and short exertions. [Sonniss Snowboard](https://sonniss.com/sound-effects/snowboard/) lists bindings and pass-bys. Check exact game distribution rights and audition the isolated source before purchase. No third-party audio was acquired. |
| Generated single event | A creature that has no direct field equivalent | [Kuan et al., Interspeech, abstract and evaluation](https://www.isca-archive.org/interspeech_2026/kuan26_interspeech.pdf) discuss why overall text similarity can miss absent events and wrong ordering. Give each gameplay event its own trigger. This paper does not rate this game's sample or the Sound service. |
| Clip editing | Separate takes, trim silence and export variants | [REAPER's render queue and batch tools](https://www.reaper.fm/about.php) support repeatable exports. FFmpeg suffices for the current single clip. Keep an original and an edit log. |
| Existing game mixer | Gate, vary and position voices using actual game state | Avoid random pitch changes on every trigger. A recognizably consistent individual matters. Vary performance, distance and occlusion first. |

[Palacios et al., Iberian wolf howls, abstract and sample](https://www.uv.es/fon/Palacios_etal2007.pdf) measured 176 calls from 11 captive animals. Their durations vary widely. The creature needs a repeatable voice with flexible duration. That study does not tell us what players find frightening. [Eilam Hoffman's interview, Creepers section](https://www.asoundeffect.com/mickey-17-film-sound-design/) discusses shaping animal sources into related creature voices and designing near and distant perspectives. Film cuts have fixed timing. A player can turn, restart or skip a replay at any instant.

## Listening test

1. At equal perceived loudness, compare the old call on the prior branch, the new call and a licensed reference when available. Start with the departure out of sight. Ask what made the sound and how far away it seemed.
2. Play a catch and immediately start a retry. Reject a call that sounds like a siren, drowns the edge on the next run or clips the first transient. Check mute and replay with headphones and speakers.
3. For the next pass, make the far warning a single broken contact call. Let surrounding activity briefly fall quiet. Save the full-throated response for a close catch. A louder warning that plays every run will quickly lose its effect.
4. Repeat a jump, edge stop and binding movement twenty times. Log the first recognizable repeated waveform. Collect multiple performances for the worst offender first. Keep rare identifiable cues consistent.

For riding references, the reproducible skid comparison and thirty world ideas, see [What the board should tell you](snow-world.md).
