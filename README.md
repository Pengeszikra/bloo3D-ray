# Bloo3D-Ray

Bloo3D-Ray is a standalone renderer in the [3Draft](https://github.com/Pengeszikra/3Draft) ecosystem, written in Blood.
Create a scene in [Spider-Paint](https://github.com/Pengeszikra/Spider-Paint) or choose one from the [shared model library](https://github.com/Pengeszikra/3draft-models).
Bloo3D-Ray reads the same local `.3draft` file and exports an interactive turntable or renders a 16:9 PNG, leaving the original scene untouched.

All modes work offline. The optional native Studio opens an SDL2/OpenGL window. The live view uses WebGL 2. The CPU ray tracer needs no graphics driver.

![Spider flying car in the virtual studio](https://raw.githubusercontent.com/Pengeszikra/bloo3D-ray/main/preview.jpg)

## Node.js 18+ · npm

The package includes the Blood engine compiled to WebAssembly. It needs no
Blood installation, native build or postinstall download. From a directory
containing your scene, run either command.

```sh
npx bloo3d-ray --view spider-fly-car.3draft car.html
npx bloo3d-ray spider-fly-car.3draft proof.png 480 2
```

For a permanent CLI, run `npm install -g bloo3d-ray`. To use the library,
run `npm install bloo3d-ray`. Both ES modules and CommonJS are supported.

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { render, view } from 'bloo3d-ray';

const scene = readFileSync('spider-fly-car.3draft');
writeFileSync('car.html', view(scene));
writeFileSync('proof.png', render(scene, { width: 480, samples: 2, yaw: 36, pitch: 9 }));
```

Both functions accept JSON text, a Buffer or a parsed scene. They run
synchronously. The npm build uses one CPU thread, limits width to 4096 and
accepts requests under 128 MiB. Use trusted scenes and small previews first.
For larger stills the native CLI below can use multiple CPU cores.
Both builds produce the same offline WebGL viewer.

## Shared editor preview

Build Studio once as described below. Keep the executable beside `editor/`.
The editor needs Node 18+ at runtime. The Blood CLI starts a local Node
process for the shared mesh editor, commands and HUD. SDL2/OpenGL draws
the desktop window and receives mesh updates over private pipes. The
browser build uses the same editor modules with WebGL 2.

```sh
npm run build:studio
./bloo3d-ray --edit ../3draft-models/spider-fly-car.3draft
./bloo3d-ray --edit
```

With no path, desktop reopens the last successfully loaded or saved file
recorded in `~/.bloo3d-ray/last.json`, or starts empty. Save before closing.
Use `/models` to browse the sibling `../3draft-models` checkout or set
`BLOO3D_MODELS` to another catalog directory. With no checkout, listing
uses the public GitHub tree. Remote loads require network access.
`/load spider-fly-car` accepts a catalog name with or without the extension.
Local files in the working directory are also available by filename.

![Native mesh editor](https://raw.githubusercontent.com/Pengeszikra/bloo3D-ray/main/editor/preview.jpg)

| Input | Editor action |
| --- | --- |
| Drag, wheel, left and right sticks | Orbit, zoom, adjust elevation and pan |
| WASD, RF, [ ] | Navigate around the focus. Use `/fly` for free flight and T to target |
| Click, Tab or Shift+Tab | Select a mesh, cycle forward or backward |
| Q then 1 / 2 / 3 | Toggle mesh editing and select points, edges or faces. Shift adds to the selection |
| G, X/Y/Z, number, Enter | Grab, constrain and confirm. Esc cancels. Drag the gimbal centre, axis handles or rotation rings directly |
| 0 | Set the pivot at the surface under the pointer |
| R / S in Q | Rotate / scale the selection. Add an axis and numeric value if needed |
| E | Toggle selected mesh edges. In Q face mode extrude the selected face |
| M / V outside Q | Place a box / connect two surface hits with a bar |
| P / I | Open palette / sample a face. Edit colour, metal, roughness, opacity, emission or smoothing |
| Shift+click with palette open | Paint a face. Use OBJECT to paint the mesh |
| Shift+X / Delete, U | Delete geometry or a mesh, undo up to 16 changes |
| Space, L | Toggle turntable in orbit mode, toggle light |
| Enter or / | Command line. Type `/help` for a summary |
| Cmd+S / Ctrl+S | Write a new timestamped copy in the working directory or download in the browser |

Commands include `/new`, `/last`, `/models car`, `/load NAME`, `/save NAME`,
`/select 0`, `/move x 0.1`, `/rotate y 45`, `/extrude 0.05`,
`/paint #be253f` (new), `/color #242d40`, `/material metal 0.8`,
`/home`, `/weather`, `/play` and `/undo`. Repeat a scene replacement to
discard unsaved edits. Desktop saves refuse to overwrite existing files.

One unit represents a metre. `/scale 1:10 * 2` applies a combined factor of
0.2 around the pivot. `/size 1:5 * 50cm` sets the longest bounding-box
dimension of the whole object to 10 cm. Factors bake into vertex coordinates
in one undo step. There is no live parent-child constraint between objects.

This first subset edits explicit v3 polygon meshes. It preserves other
document fields without interpreting instance graphs, mechanical constraints
or animation tracks. Work on copies. The editor operates on individual meshes,
including members of groups. It uses the existing studio lighting and omits
embedded pages, area and planet modes, foreign import, SVG and GIF output.

### Portable editor page

```sh
node editor/web.mjs ../3draft-models/spider-fly-car.3draft car-editor.html
```

Open the new HTML file directly. Its initial model and controls work offline.
The browser catalog uses GitHub. `/last` depends on available local storage.
The ordinary `--view` export remains a presentation viewer. These editor
tools are part of the checkout and are excluded from the published npm CLI.

### Local MCP

After building Studio, register the local server from the repo root.

```sh
codex mcp add bloo3d-ray -- node "$PWD/editor/host.mjs" --mcp
```

The stdio server opens its own live editor window on the graphical desktop.
Append a local .3draft path after `--mcp` to choose a startup model.
Use `scene` to inspect the selection, `models` with an optional `filter`
and `command` with a `line` such as `/move x 1`. Commands can edit the scene,
read catalog models and write new .3draft files in the process working directory.
No HTTP service is started. Closing the window ends the session.

## Native Studio

Build from this checkout with Blood 0.0.25, Node 18+, a C compiler and SDL2.
On Apple Silicon install Xcode Command Line Tools and run the following from the repo root.
On Debian or Ubuntu replace the Homebrew step with `sudo apt install libsdl2-dev libgl-dev`.

```sh
brew install sdl2
npm run build:studio
./bloo3d-ray --studio ../3draft-models/spider-fly-car.3draft
```

![Native Studio with the flying car and toolbar](https://raw.githubusercontent.com/Pengeszikra/bloo3D-ray/main/native/preview.jpg)

Drag to orbit and tilt, scroll to zoom. Hover over the toolbar for hints in the window title.

| Key | Action |
| --- | --- |
| Space | Pause or resume rotation |
| − / + | Change rotation speed |
| [ / ] | Adjust exposure |
| , / . | Adjust global surface roughness |
| W | Cycle studio, night and screen-space rain |
| R | Reset the stage |
| P | Start a progressive CPU still or return to live view |
| S | Save the current image without controls as the next available `studio-N.png` |
| Esc | Quit |

The CPU still refines 800×450 pixels up to 16 samples per pixel. Save after the first pass.
It uses the camera controls and exposure with its own studio lighting. Weather and
roughness overrides apply only to the OpenGL preview.

Append a PNG path to capture a single OpenGL frame in a hidden window.
This still requires an OpenGL context (3.3 core on Linux, 4.1 core on macOS).

```sh
./bloo3d-ray --studio spider-fly-car.3draft frame.png
```

Studio includes the regular CLI modes. A plain Blood build replaces the executable
with the CLI-only version. The npm WebAssembly package excludes Studio.
Tested with Linux Mesa software rendering. Apple Silicon verification is pending.

## Native build

Use [Blood 0.0.25](https://github.com/anomalyco/blood/releases/tag/v0.0.25).
The compiler is pre-alpha. This snapshot was tested on Linux x86-64 with
Clang 19. For Apple Silicon use macOS 15+ and Xcode Command Line Tools.

```sh
blood --version
blood build --release -o bloo3d-ray
curl -fL https://raw.githubusercontent.com/Pengeszikra/3draft-models/aa37903406a64712fdf2231a925bfc7cca6d2332/spider-fly-car.3draft -o spider-fly-car.3draft
./bloo3d-ray spider-fly-car.3draft proof.png 480 2
./bloo3d-ray --view spider-fly-car.3draft car.html
```

If the model library is already checked out next door, skip the download
and pass `../3draft-models/spider-fly-car.3draft` directly.

## Live turntable

Open `car.html` in a WebGL 2 browser. On macOS, run `open car.html`.
The HTML contains the geometry, shaders and controls. You can move it to
another machine without Blood, a server or the source model. Share it only
if you intend to distribute the mesh too.

- Playback starts automatically unless the OS requests reduced motion.
  Use Play/Pause or Space. At 1× a revolution takes about 24 seconds.
- Drag to rotate and tilt, scroll to zoom, and use Reset to restore framing.
- The FPS counter measures browser frame callbacks. Internal resolution
  adjusts during playback. A browser may use software rendering.
- PNG saves the current WebGL canvas without the controls. For a ray-traced
  still use the CPU command below.

Blood prepares each mesh once. The browser uploads an interleaved buffer
and rotates the model under fixed studio lights. GLSL rasterization uses a
projected soft shadow and a mirrored pass for the floor. Glass uses alpha
blending without depth sorting. The preview has no ray-traced self-reflections
or offline bloom. It runs independently of CPU renders.

## CPU stills

```sh
# Front and rear studio shots
./bloo3d-ray spider-fly-car.3draft spider.png 1280 48 36 7
./bloo3d-ray spider-fly-car.3draft paint.png 960 24 148 10
```

| Positional argument | Default | Meaning |
| --- | --- | --- |
| Input | required | Local v3 scene |
| Output | required | PNG path, replaced on success |
| Width | 960 | 16–8192 pixels. Height is floor(width × 9/16) |
| Samples | 8 | 1–4096 per pixel. Higher values reduce noise |
| Yaw | 36 | Degrees from +Z towards +X, ±3600 |
| Pitch | 9 | Degrees above horizontal, strictly between 0 and 90 |

Use the release build for renders. Time scales roughly with pixel count
and sample count. Large images need memory for a linear RGB frame and bloom.
The camera fits the geometry and centers its projected bounds. Lighting and
floor stay in world space as the camera moves. Pixel seeds are fixed.

## Pipeline

- `main.blood` decodes the scene and resolves each mesh's local material
  runs against the palette. Hex colors are converted from sRGB to linear RGB.
  A direct face color can override a slot or supply color for slot -1.
- `geometry.blood` builds a preorder bounding volume hierarchy with subtree
  skip indices and traces double-sided triangles. Normals are interpolated
  across shallow angles while steep creases stay sharp.
- `studio.blood` renders scanlines in a Blood task pool. A warm key, cool rim,
  strip reflections, soft shadows and a reflective floor form the studio.
  The shader uses Fresnel weighting, metalness, roughness, emission and
  straight-through transparency. Highlight bloom runs before tone mapping.
- `png.blood` encodes RGB8 using stored DEFLATE blocks. Files are large by design.

## Supported scenes

Both modes accept trusted, explicit world-space
`objects[].mesh` geometry in `3draft-scene` v3. It expects packed XYZ positions,
polygon index arrays, local material names and run-length `faceMats`.
Fan triangulation assumes convex polygons. Instances, prototype assets,
transforms, curves, textures, animation, saved camera settings and scene
lights are unsupported. Unknown fields are ignored. Missing mesh data or
invalid indices fail the render. Glass has no refraction, emissive surfaces
do not illuminate nearby objects and secondary rays have a bounded depth.
Weather and full global illumination are outside this version.

## Release from main

Use the same local calendar as Spider-Paint. On 27 December 2026 the first
release is `26.12.27001` (displayed as `26.12.27.001`), then `26.12.27002`.
The daily counter resets to 001 at local midnight and stops at 999.

```sh
npm run release -- --dry-run  # print the next version without writing anything
npm run release              # test, bump, publish to npm, commit and push main
```

Start from a clean, current main with npm publish and Git push access.
If the fast-forward pull brings changes, review them and rerun. The release
updates package.json and package.blood together. A date bump alone needs
no compiler. Direct npm publish is guarded. If publishing fails, local
version files are restored. If Git fails after publication, finish the
commit or push without running release again.

## npm maintenance

The package includes `ray.wasm`. After changing the engine, use
Blood 0.0.25 and wasm-ld to run `npm run build:wasm`. Commit the updated
binary and `npm/wasm.json` with the sources. The build reuses the native
scene loader and substitutes an in-memory entry point for the native CLI.
Run `npm pack --dry-run` before publishing. The prepack hook verifies both
hashes and runs the Node tests. Publishing an unchanged checkout needs
only Node and npm. Blood notices are in [npm/blood](https://github.com/Pengeszikra/bloo3D-ray/tree/main/npm/blood).

## Verification

```sh
blood check
blood lint
blood test --release
```

The pinned car has 142 objects, 31,752 faces and 69,086 nondegenerate
triangles after import. The preview is a JPEG conversion of the front PNG.
The original [model](https://github.com/Pengeszikra/3draft-models/blob/aa37903406a64712fdf2231a925bfc7cca6d2332/spider-fly-car.3draft)
stays in the model library.

## Tüskék és Gyökerek

Bloo3D-Ray is part of [Tüskék és Gyökerek](https://tuskek-es-gyokerek.vercel.app/?lang=en), the independent software workshop behind 3Draft, HEXAW, Spider Paint, Five Percent and spi3der.

<p align="center">
  <a href="https://tuskek-gyokerek.petervivo.chatgpt.site/">
    <img src="https://raw.githubusercontent.com/Pengeszikra/spi3derr/main/assets/tgy-logo.webp" alt="Tüskék és Gyökerek" width="220">
  </a>
</p>

## License

[MIT](LICENSE) © 2026 Vívó Péter

## Content responsibility

**We provide the tools. You create the worlds. You are responsible for what you create.**
(*Mi biztosítjuk az eszközöket. Te teremted a világokat. Te felelsz azért, amit létrehozol.*)

See the [content disclaimer in English](DISCLAIMER.md) or [Hungarian](DISCLAIMER.hu.md). It does not change the [MIT license](LICENSE).
