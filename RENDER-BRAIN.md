# Render Brain

Design proposal for Bloo3D-Ray · 2027-01-01 · No new commands implemented

How soon after the camera stops can an artist judge the light? Measure that first. Then ask how much of the work survives the next camera move.

Start with an optional, local Open Image Denoise (OIDN) pass in the native renderer. Test a scene-specific neural radiance cache separately. The first experiment reduces the number of samples needed for a usable picture. The second tries to reduce the cost of each path.

## What bray already knows

[Studio and CLI](README.md) already provide a progressive `/preview`, a path tracer and a guided denoiser. Moving the camera restarts the preview. Keep that behavior for the first experiment. Preserve the existing CPU path, offline operation, npm/WASM package and unmodified input scene.

In [path.blood](path.blood), `follow` traces a path and records a `Note`. The scanline routine `path_pass` accumulates a `Shot`. This is a useful boundary for collecting training and test data. Check the actual buffer normalization at the point where a complete pass reaches the display.

| Existing data | Proposed use | Check before wiring it up |
| --- | --- | --- |
| `direct`, `light` | Reconstruct linear HDR beauty from their sum | Preserve the existing exposure and compositing order. The split alone does not identify all indirect light. |
| `paint` | Candidate albedo guide | The tracer adds 0.04 to ordinary surface color and treats glass specially. Export clean material albedo separately if needed. |
| `n` | Surface orientation guide | Normalize valid accumulated normals, keep a consistent coordinate system and use zero for misses. |
| `at`, `far` | Later visibility checks | Reject mixed silhouettes and newly revealed surfaces when reusing history. |

## Experiment 1 · A cleaner first preview

[Bloodshot](https://github.com/anomalyco/bloodshot) provides a working example of optional OIDN on Metal. Its [native interface](https://github.com/anomalyco/bloodshot/blob/d38ad2d78d4d852b6efe1e6a5ff682a4772ab0db/src/mac/pathtrace_oidn.h) is useful for studying buffer preparation and filter reuse. Benchmark the complete round trip from bray's CPU buffers on the M1, including transfers.

1. Capture one completed low-sample pass. Feed identical pixels to the built-in filter and OIDN. Keep the unfiltered accumulation buffer intact.
2. Start with the pretrained OIDN `RT` filter, linear float RGB and HDR enabled. Compare color alone with color plus albedo and normal. Leave `cleanAux` off unless both guides are noise-free.
3. Apply the display transform after filtering. Never feed denoised pixels into the next accumulation pass.
4. Reuse the device, buffers and filter across passes at the same resolution. Compare CPU and Metal. Record cold startup separately.
5. In Studio, show the raw pass immediately. Allow one filter job at a time, keep only the newest pending pass and discard results from an old camera or scene revision.
6. Keep the current denoiser as default and fallback. Report the backend actually used. Preserve `--raw` and the existing width limit until memory use is measured.

**First deliverable** — a native still-image comparison from one pass. Add a Studio switch only if the comparison shows a useful quality or latency gain. No training, model server or runtime download is required for this test with OIDN installed locally.

## Reproducible baseline

Run the existing native CLI with the same scene, camera and lighting. Use a fresh output directory. The high-sample image is a reference estimate. Double its sample count if visible noise still affects the comparison.

```sh
./bloo3d-ray --path spider-fly-car.3draft raw-4.png 1280 4 --raw
./bloo3d-ray --path spider-fly-car.3draft builtin-4.png 1280 4
./bloo3d-ray --path spider-fly-car.3draft reference.png 1280 512 --raw
```

These PNGs are for visual inspection. For numerical tests, capture linear buffers before tone mapping and use an independent seed for the reference. Sweep 1, 4, 8, 16 and 64 samples per pixel. Record the commit, scene hash, machine, OS, backend, resolution, lighting, seed and sample count.

| Scene | Inspect closely |
| --- | --- |
| Flying car | Fine edges, rough metal and bright highlights |
| Harbor café | Rigging, chair legs, steam and reflected sails |
| House interior | Indirect light behind a doorway, corners and window edges |

For each configuration record median and p95 wall time over repeated runs, peak memory, tracing time, filter time and transfer time. Compare relative squared error in linear RGB and inspect matching crops at fixed exposure. For Studio, time the interval from the last camera change to the first acceptable frame. For animation, inspect a slow pan at playback speed. OIDN RT alone does not guarantee temporal stability.

**Decision** — keep the fastest configuration that matches the built-in result at the chosen quality threshold without losing fine detail or introducing distracting flicker. A change from 128 to 4 samples means 32 times fewer samples. Only measured end-to-end times establish speedup.

## Experiment 2 · Learn the light in one scene

Start in a static room under fixed lighting. Move the camera through the doorway. Can a small network predict the soft light arriving after several bounces, including at points seen from a new camera angle?

- Keep intersections, visibility, emission and direct lighting in the tracer. Start with diffuse surfaces. Trace glass, sharp reflections and unsupported materials normally.
- Instrument `follow` at an eligible diffuse vertex. For a random subset of paths, trace the remaining bounces normally and record their local contribution in linear RGB. Exclude terms already added at that vertex and remove the incoming path throughput from the target. Verify that substituting the recorded target reproduces the original path before training.
- Try a small MLP with normalized world position and surface normal as inputs, three hidden layers of 64 units and three output channels. Train it to estimate the remaining diffuse contribution. Hold out entire camera views and compare against a simple spatial cache at the same memory budget.
- Prototype training locally with [MLX](https://github.com/ml-explore/mlx). Batch queries across many paths. Measure the cost of collecting and resuming paths as well as inference. A network call per ray across a language boundary can erase the gain.
- Begin with recorded data and frozen weights. Only then try online updates from a small fraction of full paths. Log training cost, warm-up time, bias and total time across a camera sequence. Fall back to full tracing in poorly sampled regions.

Keep learned state in memory initially. If reuse across sessions pays off, save an optional sidecar keyed by geometry, transforms, materials, lights, environment, integrator settings and model version. Camera motion can reuse a world-space cache under fixed conditions. Moving a wall or changing the sun can affect the entire scene, so invalidate the whole cache first. Never require learned weights to open a `.3draft` file.

## Animation and reproducibility

Test temporal reuse independently. Reproject the previous frame using camera transforms and depth, reject mismatched surfaces using depth and normals, and reset on cuts. Moving objects need motion data or history rejection. Check the edge of a passing character against the harbor water for ghost trails.

For repeatable exports, freeze the cache and disable frame history. Verify that rendering a frame alone and in sequence gives the same result with the same seed. Compare built-in filtering, OIDN alone, cache alone and both together before choosing an export default.

## References

- [OIDN RT filter, inputs and limitations](https://www.openimagedenoise.org/documentation.html#rt)
- [Bloodshot OIDN installer](https://github.com/anomalyco/bloodshot/blob/d38ad2d78d4d852b6efe1e6a5ff682a4772ab0db/tools/install_oidn.blood)
- [Müller et al., Real-time Neural Radiance Caching for Path Tracing](https://research.nvidia.com/publication/2021-06_real-time-neural-radiance-caching-path-tracing/) — the paper's GPU results do not predict MacBook M1 performance.
