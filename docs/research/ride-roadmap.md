# A season worth learning

## Morning checkpoint

[Start Mill Creek](http://127.0.0.1:5184/?track=mill) or [ride Infinite](http://127.0.0.1:5184/?seed=7). Runtime 5ded010 finished six 1080p Ultra rides with 75,790 measured intervals, 85 terrain publications and zero intervals above 16.67 ms. The slowest was 16.5 ms. The three-minute Mill descents both finished with nine takeoffs and no crashes. Earlier misses, the instrumentation difference and all repeats are recorded in [validation](ride-validation.md). These are hidden-browser results. A sustained monitor lock and the subjective checks in [the guide](morning-ride.md) remain open.

## Simulation pass, 23 December

Start with the [morning ride guide](morning-ride.md). The playtest branch is codex/np-pacing. Compare against 2477dad in the local ridebase worktree. Preserve existing saves, control presets and assist choices. Keep Infinite open. Use [Mill Creek](http://127.0.0.1:5184/?track=mill) for repeated lines and [Infinite](http://127.0.0.1:5184/?seed=7) for streamed terrain. No deployment.

1. Test speed, grip and pressure against shaped terrain. [Riding measurements](ride-dynamics.md) cover the charged hop and the exchange from one edge to the other. First integrated pass cleared 96 descents through four forks at 30, 60 and 144 Hz. A missing tracks sensor in the initial fixture hid the faster approach on groomed snow. The full suite now passes 192 descents including held tuck. With the same groomed geometry, the worst tucked departure from the nearest line fell from 54.87 m to 11.20 m. Peak inward landing speed fell from 17.32 to 4.24 m/s. Mill uses a new v3 timing board. Infinite retains its slope assist because removing it left the board unable to leave flat hollows.
2. Keep the cut on the ground after the camera moves on. The [snow study](snowbed.md) covers drifts and displacement. The GPU return test measured 112.00 mm before leaving and 112.12 mm on return. At the strongest sampled lateral gradient on seed 7 the rider crossed within 5.3 cm of the peak without leaving the ground at any tested rate. Review the shape of the displaced ridge at grazing angles. History is bounded to a run.
3. Listen for the difference between a loaded edge and a washout. [Sound comparisons](ride-mix.md) use field recordings. Check transitions on headphones at matched volume. A softer release removes the sharp crack in the first audition.
4. Benchmark frame intervals solo. Baseline Mill Creek dropped four intervals over budget each by day and night. The air timer now fades in place. The timed course excludes Aurora Hour gravity changes. The paired full runs on 12bdba7 both took 180.87 seconds with zero misses. Infinite now splits distant race and lodge searches and caches fixed hardware during flag placement. Low idle availability now triggers incremental survey work during riding, and the crash tint fades on one compositor layer. Some earlier long night gaps remain unattributed. Keep [all comparison runs and failures](ride-validation.md) alongside any clean repeats. [Previous performance work](frame-pacing.md) explains the terrain bake.
5. Prioritize sustained runs and difficulty sampling next. The latest 90 second streaming pair and 45 second steering pair on Infinite had zero intervals above budget without the optional system timers. Detailed instrumented captures still missed occasionally. The expert Drifthound test varied between zero and two escapes out of two trials. Confirm route choices, sightlines, stick feel, real refresh cadence and sound in person before extending the season. Automated descent completion alone cannot settle these.

### What changed the design

In the [reference footage](https://www.youtube.com/watch?v=Y-4DKAVhZcY&t=319s) the snow line passes close to a rock shoulder. At [8m25](https://www.youtube.com/watch?v=Y-4DKAVhZcY&t=505s) an oblique traverse and compression lead into air. At [10m24](https://www.youtube.com/watch?v=Y-4DKAVhZcY&t=624s) industrial shapes give the approach a destination. The study used silent frames locally. Mill Creek now uses exposed ledges, asymmetric approaches and the working yard as visual anchors. No footage is shipped.

The [Wolf Creek development plan](https://www.fs.usda.gov/media/70448#page=18) informed the fall-line review. Compare exit speed on traverses with the direct route. Following the [landing study](https://pmc.ncbi.nlm.nih.gov/articles/PMC13008433/), measure speed perpendicular to the receiving slope. Long transitions under the thirteen takeoffs spread the landing window. The numerical test thresholds describe gameplay only.

## First playable pass

1. Make the mountain readable. Show recent tracks, upcoming terrain and a measured finish by default on Mill Creek and races. Allow always or off for other preferences.
2. Make forks trade speed, airtime or safety for a different landing. Give each a visible way back. Cross the creek, pass the mill and aim for an unmistakable finish.
3. Preserve airtime from speed and takeoff shape. Limit standing acrobatics. Test rotor contacts, manual recovery in both directions, switch stance and classic bindings.
4. Start with rentals. Prove a clean run, earn from riding clips, buy a board and attract a sponsor. [Ubisoft's sponsor guide](https://www.ubisoft.com/en-us/help/article/000098992) connects contracts to rank, gear and money. Keep the relationship visible and all clip activity local.
5. Freeze the rider, orbit, frame and save a still. The [developer photo mode walkthrough](https://blog.playstation.com/2024/08/30/warhammer-40000-space-marine-2s-photo-mode-detailed/) illustrates bounded travel and hideable controls. Return to the paused pose.
6. Differentiate loaded edges from flat glides and skids. Shed ornaments on decorated trees. Check snow accumulation, party feedback and moving snowcat blades under lights.

### Composition

Use snow white for the main route, amber for alternatives, glacier blue for past tracks, ink for contrast and the menu focus accent. Use existing menu sans at 16â€“18 px for controls and 20â€“24 px tabular distance. Let the two curving routes echo the snow markings. Clear the playfield for photos, keeping tools along the bottom.

    run                       pause
                              route
                rider         metres
                trick

## Expansion gates

- Observe repeat rides on both Mill Creek routes without verbal guidance. Track missed branches, time without decisions, best repeat, finish recognition and 1080p tail latency. Aim for 2â€“4 minutes through line design. Long empty traverses fail even when the clock looks right.
- Next try a forest slalom with sightline decisions and a late open bowl. Verify that equipment, goals, map and timing survive different layouts before funding a full season.
- Grow to ten circuits in pairs. Add a quarry with wall transfers and a night pipe, an exposed ridge and wind-loaded gullies, a resort rail district and a technical mogul field, then a qualifying downhill and a multi-line final. Each needs a signature landmark, recoverable shortcut, clean-run target and sponsor challenge. Keep infinite practice open.
- Measure runs to first purchase, low-risk farming and recovery after failure. Preserve existing careers. Keep sponsorship optional.
- Review gameplay footage and hardware frame times before promotion. Verify photo export, controller return, solo and connected pause behavior, and snowcats from both directions. Additional courses are future scope pending repeat rides.
