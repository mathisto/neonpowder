# The rider, the edge and the landing

A 60 Hz full charge lifted the board 3.22 m on flat snow. On a hard turn at 28 m/s the board started with a demand of 65.8 m/s² and actually accelerated sideways at up to 53.84 m/s². A short roll onto the opposite edge should feel different from pushing the board into an established arc. Available space, speed and body position should decide the line.

## Physical references and limits

- [Design optimization of a snowboard performing an ollie](https://link.springer.com/article/10.1007/s12283-024-00470-8) applies measured binding loads to a flexible board in simulation. Its initial setup reached a modeled 0.5462 m. This gives a useful scale, with no claim that all riders can achieve that height or that the simulated board and our rigid reference point are interchangeable.
- [Carving force measurements under the bindings](https://www.jstage.jst.go.jp/article/sposun/26/2/26_2_233/_article/-char/en) show varying forces through the turn and board deflection associated with unloading. The [AASI standards](https://thesnowpros.org/wp-content/uploads/2025/10/AASI_Snowboard_Standards0224_updated_100325_v3.pdf) separate pressure along the board, pressure across it and pivot. That motivates separate inputs for steering and fore/aft pressure, with a brief unloaded phase as the edge changes.
- [Klous et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC4181787/) measured slip as the angle between orientation and velocity in a small field study. Their snowboard turn averaged 9.2° of skid at a mean 11.1 m/s. This supports measuring a continuous slip signal. The two snowboarders and different slopes cannot establish universal force or grip values.
- [The instrumented terrain park study](https://link.springer.com/article/10.1007/s12283-017-0253-y) relates landing severity to the component of velocity perpendicular to the landing slope. The controller now samples the receiving surface normal. A rider descending at 10 m/s and traveling at 20 m/s along a 50% downhill grade has zero inward velocity if they meet it tangentially. The same velocity into a flat surface has 10 m/s of inward speed.

## Calibration

- Flat releases and the halfpipe floor use 1.48–3.30 m/s of vertical pop above the local tangent with 9.81 m/s² gravity. A 60 ms tap reaches about 13 cm. A carefully started 360 is possible on full charge. Flips require a lip or a falling surface. The forward sample checks the drop 0.62 seconds away, with 1.6 m of clearance opening flips. Actual clearance can unlock them in flight. Gravity is chosen once at release and stays constant even when the trick eligibility changes.
- On Infinite, rail dismounts, kickers, crests, pipe walls and special launches keep their designed 17 m/s² trajectory and feature modifiers. This split protects the existing landing geometry and is an interim calibration. Authored ramps can still exaggerate launch speed. The helicopter reads the active trajectory. The default mountain test now uses the ramp near z=1368. The old flat jump cannot reach a passing skid, and a separate test checks that limitation.
- Steering demand uses speed times yaw rate. Cap normal turns at a requested 20 m/s². Preserve the power carve as a deliberate sideways skid. The signed load follows the current turn with an approximately 91 ms time constant. Rolling across the base unloads the edge. Apply a damped response with a second finite limit on shear. Integrate new lateral speed throughout the turn step to reduce step-rate sensitivity.
- In Advanced, push the left stick forward to load the nose or back to ease pressure on it in powder. Changes ease over 125 ms. A manual keeps its independent balance input. The existing Classic layout remains intact. Landing compression unloads the edge temporarily, then grip returns. An existing compacted cut reduces loose depth and drag. Sound and snow consumers can read `edgeLoad` (0–1), `edgeSlip` (absolute m/s), `powder` (normalized loose depth) and `landImpact` (inward m/s on touchdown). Actual pressure and deformation of a flexible board are approximations here.
- The numerical limits, response rates and controller curves are game tuning decisions. This model does not attempt to reproduce a specific professional rider, binding setup or snow sample.

## CPU comparison

Baseline 2477dad. A level plane, 28 m/s entry, packed drag 0.9, full steering for 0.5 s. Measure lateral acceleration and slip in the rotating board frame, plus a separate flat full-charge test.

| Simulation | Peak lateral m/s² before → after | Peak slip m/s before → after | Charge height m before → after | Air seconds before → after |
| --- | ---: | ---: | ---: | ---: |
| 30 Hz | 54.71 → 20.33 | 5.31 → 1.33 | 3.13 → 0.555 | 1.233 → 0.700 |
| 60 Hz | 53.84 → 20.41 | 6.10 → 1.35 | 3.22 → 0.555 | 1.233 → 0.683 |
| 144 Hz | 53.36 → 20.46 | 6.55 → 1.36 | 3.27 → 0.555 | 1.243 → 0.674 |

The 60 Hz rider moved 1.87 m across in the hard turn versus 4.20 m previously and retained 25.15 m/s versus 20.47. The wider arc preserves more speed. Start a high-speed turn earlier or use a braking skid. At the same rate deep loose snow (0.95, drag 1.4) increased peak slip to 1.68 m/s.

All 16 Mill Creek fork combinations at 30, 60 and 144 Hz reached the finish and hit every designated lip. Times are a controller following the same line, on a sampled terrain grid, without other riders, collisions, dynamic surface changes or player hesitation. The test uses fixed powder drag. Real runs can be faster or slower.

| Rate | Main seconds before → after | Alternate seconds before → after | Largest offset from nearest line m before → after |
| --- | ---: | ---: | ---: |
| 30 Hz | 171.33 → 170.37 | 169.80 → 169.20 | 8.01 → 10.11 |
| 60 Hz | 171.12 → 169.53 | 169.45 → 168.35 | 9.01 → 10.37 |
| 144 Hz | 170.95 → 169.06 | 169.24 → 167.88 | 9.18 → 10.70 |

From game/, set `$env:MEASURE='1'` in PowerShell and run `node --test src/character/ollie.test.mjs src/character/pipeRide.test.mjs src/terrain/mill.test.mjs`. The tests include both walls, uphill and flat stalls, intentional stops, a manual correction, a charged flat spin, the rotor crossing, an oblique landing, pressure reversal and a repeat crossing of compacted snow.

Human acceptance still needs linked turns at speed in powder and on the groomer, a quick edge swap, recovery from a late turn near the mill, and both controller presets. Check for overly wide turns, accidentally unlocked flips and weak handoff from skidding to carving. The CPU figures cannot determine feel or display performance.

## Mill Creek glide experiment

The first pass above kept assisted slope propulsion and a higher gravity for passive crests. The second pass pairs the broader landings and graded approaches in 430119b with 9.81 m/s² on snow and over natural crests. These settings depend on those landings. On the earlier geometry, the same model missed the 12 m clearance target in 42 of 48 groomed descents.

### Evidence and choices

[Field measurements in Davos](https://www.frontiersin.org/journals/mechanical-engineering/articles/10.3389/fmech.2021.728722/full) found wide differences between snow conditions. Mean snowboard friction coefficients ranged from 0.026 to 0.143. The game uses a low-resistance groomer (0.028), a slightly slower packed groove (0.0295) and nominal soft snow (0.0445) with additional depth and front-foot loading effects. The field trials measured prepared tracks. These numbers are game tuning, especially in loose powder.

[Aerodynamic measurements of freestyle snowboarders](https://pubmed.ncbi.nlm.nih.gov/34059467/) reported drag area of 0.35–0.55 m² depending largely on posture. Treat a tuck as reduced drag. Use 0.55 m² upright and 0.48 m² tucked, assuming an 82 kg rider with equipment and air density of 1.04 kg/m³. A deeper tuck at the measured minimum missed our course tolerance on 87 of 96 descents with the fixed steering script. The chosen recreational posture still saves around ten seconds at 60 Hz.

The solver stores horizontal speed. Along the fall of the board, project gravitational acceleration as g sin θ cos θ, sliding resistance as μg cos² θ and air drag as ρ CdA v² / (2m cos θ). A tuck supplies no thrust. Short hop pushes, brakes, optional boost and the existing 3 s stalled-rider recovery remain available. A natural lip must separate at more than 1 m/s² to avoid a second takeoff. At 144 Hz the final roller previously recorded a false first flight with a 0.002 mm gap and a zero-speed landing one tick later.

### Matched course evidence

Sampled the same 430119b Mill Creek terrain with e48a169 and the glide model. Each cell spans 16 lines at 30, 60 and 144 Hz. A sensor-enabled run follows the groomer. Fixed powder is the slower synthetic approach with no tracks sensor. Each descent starts at 8 m/s. Full tuck means holding the tuck input at 1 for the entire run, including before each lip. Thresholds stay at 120–210 s, less than 12 m from a line, less than 8 m/s normal approach speed, each scheduled takeoff and the central timing gate.

| Surface and stance | Seconds before → after | Worst offset m before → after | Peak normal speed m/s before → after |
| --- | ---: | ---: | ---: |
| Groomed upright | 127.37–133.97 → 175.54–184.87 | 11.47 → 7.74 | 4.79 → 3.60 |
| Groomed tucked | 91.79–97.60 → 166.78–175.57 | 54.87 → 11.20 | 17.32 → 4.24 |
| Fixed powder upright | 160.72–169.20 → 185.74–196.47 | 3.46 → 5.83 | 7.00 → 3.54 |
| Fixed powder tucked | 97.33–102.40 → 175.97–185.90 | 43.98 → 8.37 | 14.07 → 3.67 |

All 192 glide descents passed. Each recorded exactly seven to nine scheduled flights, including both creek banks on the main route. At 60 Hz, upright on groomed snow, main and alternate times rose from 131.12 and 130.05 to 181.15 and 179.10 seconds. The tucked glide times were 172.38 and 169.77. These are CPU trajectory comparisons. Human route preferences, how the tuck feels, collision outcomes and render performance need separate checks.

### Boundaries and Infinite

On a uniform 27% grade at 60 Hz, six seconds from rest changed from 23.52 to 11.37 m/s upright and from 35.81 to 11.48 m/s tucked. On level ground from rest, tucked speed changed from 22.33 m/s to zero. This also leaves a rider stuck at the bottom of a symmetric hollow without an intentional hop or recovery. The actual two-turn lesson logic on the uniform grade passed at all three rates, changing from 6.38 to 9.45 seconds at 60 Hz. The default park ramp near z=1368 on that plane gave 1.57 → 1.33 seconds of uncharged air and 6.17 → 4.64 m peak clearance. This controlled ramp excludes GPU dunes and nearby hazards.

Keep Infinite assisted until flat and uphill escape, the real starter terrain, helicopter catches and approach speeds across the procedural park have been retested together. A first trial dropping the halfpipe pull and wall acceleration too lost the stall-to-wall recovery test. Keeping the pipe solver independent restores that recovery at all three rates. A future assist toggle can use the rider's `realGlide` setting before a run starts. Timed results need separate record keys and replay metadata before exposing a switch. Avoid changing gravity during a flight.
