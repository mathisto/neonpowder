# Arapahoe Basin · Frontside (retired)

> Archived study. The course and elevation payload have been removed. Old links now load Infinite. The instructions below describe the former build.

Open `/?track=basin` for a solo descent. From either world, pause and choose Ride to switch mountains. Changing worlds reloads the game after confirmation. The default URL keeps infinite riding. Daily and shared challenge links keep their original world.

## Learn the line

The timer starts automatically. The large distance counts down to the base. All four combinations of the two forks share the same finish. Blue flags mark the direct line. Orange flags and a direction board mark each alternate. Ride along the tangent of the snow to take air. A speed check or skirting the crest by 12 meters gives a quieter line.

| Distance from start | Landmark | Choice |
|---|---|---|
| 420 m | First wind lip | Direct air with space to bypass on either side |
| 640 m | West Glades | Follow the left traverse into the trees for a smaller lip at 1,090 m |
| 1,250 m | East Shoulder | Move right onto the high bank to bypass the last jump |
| 1,870 m | Lower roll | Stay on the direct line for the final flight |
| 2,204 m | Checkered snow | Compare elapsed time, chosen line and tricks, then retry or ride free |

An out-of-bounds rider returns 45 meters uphill. Stopping for three seconds without holding the brake also triggers recovery. Restart returns to the summit. Free riding on this course loops at the base. The solo time trial uses a separate course record key. No career or brand changes.

## Terrain source and adaptation

[USGS 3DEP bare-earth elevations](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer) supplied the topography for the [route study](ridge-playtest.md). The [resort map](https://www.arapahoebasin.com/trail-maps/) gives geographic context. The named branches and jumps are original game designs. The playable route straightens the study line along the game’s downhill axis and preserves its approximate total drop. It reshapes the central corridor and uses sampled valley walls beyond it. This is unsuitable for navigation or estimating actual trail conditions.

From game/ run `python tools/basin.py path/to/ab.tif` with NumPy and Pillow. The original 420 by 400 export is in the parent checkout's .scratch/ridge-study folder. Its SHA-256 is 9682b1f17ce837c6bfbeb0f2d110744b25e4983bcf364c51ecd97c15568c0ad9. The checked-in 1 MiB grid uses little-endian signed integers in units of 2.5 cm. The browser fetches it only on this course. Four-meter samples interpolate the macro shape. Three asymmetric wind deposits occupy a separate half-meter strip. Both feed the same GPU bake and CPU height readback. The controller compares the tangent of the board with the falling snow surface. No location trigger launches the rider.

## Validation

Run `node tools/probe.mjs tools/checks/basin.mjs --url "?track=basin" --timeout 600` from game/. BASIN_HZ defaults to 30. The scripted rider uses steering and coasts without jumping. It rides the direct line, retries via results, then steers down both branches. Check the x position at each fork, crest crossings, bails, feature errors, results and return to free riding.

In the 30 Hz browser run, the direct line took 85.2 seconds and both alternates took 87.8 seconds. Both finished with two natural takeoffs and zero bails or recoveries. Controlled tests exercise each roll and both bypasses at 30, 60 and 144 Hz. The browser menu switched infinite → Basin → infinite.

A separate desktop WebGPU night probe used Ultra at 1920 × 1080. During 480 forced frames from z 340 to 580 it recorded 2.5 ms median CPU, 3.7 ms CPU p95, 4.11 ms median rolling GPU, 63 median draws and zero new pipelines. This short test passes beside the first jump with no crowd. It cannot establish full-course frame pacing or performance on other devices.

At 60 Hz the direct run took 84.9 seconds and the two-fork run took 87.4 seconds. Both had the expected two takeoffs with no bails, and Free ride returned to the summit. The full descents were scripted, with no physical controller acceptance yet.
