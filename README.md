# Bloo3D-Ray

Bloo3D-Ray is a standalone renderer in the [3Draft](https://github.com/Pengeszikra/3Draft) ecosystem, written in Blood.
Create a scene in [Spider-Paint](https://github.com/Pengeszikra/Spider-Paint) or choose one from the [shared model library](https://github.com/Pengeszikra/3draft-models).
Bloo3D-Ray reads the same local `.3draft` file and exports an interactive turntable or renders a 16:9 PNG, leaving the original scene untouched.

All modes work offline. The optional native Studio opens an SDL2/OpenGL window. The live view uses WebGL 2. The CPU ray tracer needs no graphics driver.

![Spider flying car in the virtual studio](https://raw.githubusercontent.com/Pengeszikra/bloo3D-ray/main/preview.jpg)

## Homebrew

The complete native Studio with the editor, ready to run on a Mac with Apple silicon (macOS 15 or newer), without a compiler:

```sh
brew install pengeszikra/tap/bloo3d-ray
bloo3d-ray --edit scene.3draft
```

[Afenestra](https://github.com/Pengeszikra/afenestra) opens scenes in this editor when both are installed.
Where this page says `./bloo3d-ray`, type `bloo3d-ray`.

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

## Editor

The desktop editor works like [Spider-Paint](https://github.com/Pengeszikra/Spider-Paint), in a native window started from the command line.
Its HUD, keys, gizmos, target and origin are Spider-Paint's own code, run by Node 22+ without a browser. Blood and C own the window and draw the picture with the Studio renderer.
Build Studio once as described below and keep the executable beside `editor/`.

```sh
npm run build:studio
./bloo3d-ray --edit ../3draft-models/spider-fly-car.3draft
./bloo3d-ray --edit
```

![Native editor](https://raw.githubusercontent.com/Pengeszikra/bloo3D-ray/main/editor/preview.jpg)

| Input | Action |
| --- | --- |
| Drag, WASD, RF, [ ], the two sticks | Look round and fly |
| T, Tab, Esc | Target what is under the cross, the next one, let go |
| 0 | Origin and orbit |
| G, `\` | The gizmo on the model, the standing or the free one. `'` turns and sizes |
| G G | Move freely |
| Q, then 1 / 2 / 3 | Edit the mesh: points, lines, faces. The tools are at the left edge |
| M / V, B, K | Prisms, select an area, ruler |
| N N, `/text WORDS` | Solid block letters on the face under the cross, or before the camera; Shift+Enter in the box starts a new line, Q and T change the words later |
| P, I, `,` | Material panel, pipette, wall thickness |
| U, L, E | Undo, light, edges |
| Enter | Find an object, or type `/` for a command |
| L | Light off: black, only lamps and lines show |
| Ctrl+L, `/film` | The film look: tone mapping with shadows, corner shading and bloom |
| `/shadow`, `/corners`, `/bloom` | Each of those three alone, on or off |
| `/flat` | Plain colours, no light at all; again: back |
| `/showroom` | Light strips and a shining floor, for cars and metal; again: back |
| `/characters` | The character panel: a person from lists or in words, turned by dragging; Place puts it in the scene |
| `/quit` | Close the program; it asks first when something is not saved |
| ? | The help, with every key |

The usual light is Spider-Paint's own, so a model looks the same in both programs. The look is saved with the scene.
While the view moves on a Retina screen, corner shading and bloom are worked out at two thirds of the size; a still picture is drawn in full.

### Files

| Command | What it does |
| --- | --- |
| `/open` or a dropped file | Opens a `.3draft` file from this machine |
| `/save NAME` | Writes `NAME.3draft` into Downloads and into the `/load` list. A later save replaces that file. Files the editor did not write are never replaced |
| `/download` | Writes another copy into Downloads |
| `/load NAME`, `/l` | Saved scenes and the model library |
| `/preview`, `/preview 128 --sun 30 70` | The path-traced picture in the view itself. It gets better while nothing moves and starts anew after a change; Esc or `/preview` takes it away. A `/render` from here keeps its light |
| `/render NAME 1920 256` | A path-traced picture of the view into Downloads: name, width, paths a pixel, then `--sun 30 70`, `--hdri FILE`, `--light 0.5`, `--worn 0.5`, all optional |
| `/area PLACE` | A real place: terrain, roads and buildings from OpenStreetMap and Copernicus DEM. Sends the place name to those services |

The library is the sibling `../3draft-models` checkout, `BLOO3D_MODELS`, or the public one on the web.
Closing the window asks first when something has changed since the last save.
Settings and saved scenes live in `~/.bloo3d-ray`.

Left out: web page textures, shader materials, stories, sky scenes, VR and import of foreign formats.
Materials of those kinds show their base colour and are kept when the scene is saved.
Linux still opens the earlier, smaller editor (`editor/host.mjs`).

`node scripts/sync-editor.mjs` refreshes `editor/spider/` from a sibling Spider-Paint checkout. Do not edit that folder by hand.

### Portable editor page

The earlier editor as one HTML file:

```sh
node editor/web.mjs ../3draft-models/spider-fly-car.3draft car-editor.html
```

Open the new HTML file directly. Its initial model and controls work offline.
The browser catalog uses GitHub. `/last` depends on available local storage.
The ordinary `--view` export remains a presentation viewer. These editor
tools are part of the checkout and the Homebrew package, and are excluded from the published npm CLI.

### Local MCP

Any MCP client can work in the open editor window over stdio.

```sh
codex mcp add bloo3d-ray -- "$PWD/bloo3d-ray" --edit --mcp
```

The server joins the window that is already open, or opens one. The window stays open when the client leaves.
Tools: Spider-Paint's modelling steps (`add_box`, `add_mesh`, `extrude_face`, `boolean`, `material`, ...) and its people (`add_character`, `character_words`), each one undo step in the window, and `state`, `command`, `camera`, `render` (PNG), `photo` (a path-traced PNG in Downloads), `text` (words as a model: place, size, direction, colour), `area`, `open` and `save`.
The connection is a private socket in `~/.bloo3d-ray`. There is no network service.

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

## Models from text

`--build` makes a `.3draft` scene from a short recipe: solids, loops, pieces of one's own, mirrors. It is Blood alone and works in the plain CLI build. [KIT.md](KIT.md) lists the words.

```sh
./bloo3d-ray --build station.kit station.3draft
```

## People

The figure generator in `editor/figures` began as Spider-Paint's and is now this project's own: bodies of large flat planes, one plain colour for each piece, hair that is the skull itself moved outward. It makes scenes the renderer reads. `scripts/sync-editor.mjs` leaves it alone.

```sh
node editor/figure.mjs 'burly bomber-olive jeans pose-crossed' guard.3draft
node editor/figure.mjs 'woman hair-bob wear-pilot yoke-teal-700' pilot.3draft
node editor/figure.mjs --cast cast.json people --rig
node editor/figure.mjs --words
```

Whole outfits: `wear-pilot`, `wear-officer`, `wear-engineer`, `wear-medic`, `wear-eva`, `wear-navigator`, `wear-dockhand`, `wear-suit` (with a necktie), `wear-costume` (jacket and skirt), `wear-redneck`, `wear-farmer`, `wear-casual`, `wear-weekend`. Words after one change a part of it.

`cast.json` holds `{ "name": "words" }`. `--rig` writes the skeleton and the weights of every point into `metadata.rig`, for programs that move a `pose-stand` figure.

## Path tracing

`--path` follows light as it travels: surfaces light each other, glowing materials are lamps, roughness is the GGX microfacet model.

```sh
./bloo3d-ray --path spider-fly-car.3draft car.png 1280 64
./bloo3d-ray --path spider-fly-car.3draft night.png 1280 256 --light 0.02
./bloo3d-ray --path spider-fly-car.3draft sunset.png 1280 64 --sun 4 150
./bloo3d-ray --path spider-fly-car.3draft old.png 1280 64 --worn 0.4
./bloo3d-ray --path spider-fly-car.3draft place.png 1280 64 --hdri place.hdr --turn 90
```

The numbers are width (960), paths a pixel (64), yaw and pitch as for the CPU stills. Four times the paths halve the noise.
`--light N` sets the light from outside (1). Near 0 only what glows gives light.
`--sun HEIGHT DIRECTION` puts the scene under an open sky, in degrees: height -5 to 90 (4 is sunset, -4 dusk), direction 0 is +Z and 90 is +X.
`--hdri FILE` lights it with a Radiance `.hdr` picture all round (equirectangular). The ground of the picture takes the shadows. `--turn` rotates it.
`--worn N` (0 to 1, 0 is new) makes things look used: metal gets bare edges, scratches and an uneven shine, and dust lies on everything that looks up. It follows the shape of the model, without textures, and takes one unit as a metre. A material can say it itself with `wear`, `scratch` and `dust` (0 to 1), which goes before `--worn`: `"dust": 0` keeps it clean. Glass and lamps stay clean.
A denoiser cleans the picture, guided by paint, direction and place. `--raw` leaves it out. Pictures wider than 4096 are always raw.
`--from EYE_X EYE_Y EYE_Z LOOK_X LOOK_Y LOOK_Z FOV` puts the camera anywhere.
In the editor `/render NAME WIDTH PATHS` makes the picture from the window's view into Downloads, with the same options after it (`--sun 30 70`), and MCP clients have `photo`.
On an Apple M1 the car takes about 30 s at 800×450 with 64 paths, 41 s with `--worn 0.4`. The npm build has `--path`, `--light`, `--sun`, `--worn` and `--raw`, on one core.

See-through paint with `rough` below 0.4 is real glass (or water). A closed body bends light and colours it by the way made inside, so thick parts are darker; a single sheet is a thin pane.
`alpha` says how deep the colour goes: near 0 clear, near 1 the full colour and more and more painted. The optional `ior` of a material is its index of refraction (1.5; water is 1.33). Rougher see-through paint, as steam, stays a veil.

Not here yet: bright spots of light focused by glass (caustics), and clouds. The shadow of glass is tinted but plain.
Very bright indirect samples are cut at 25, or they would stay as white dots.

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
npm run release -- --dry-run   # test, build the Homebrew package into dist/ and show it, publish nothing
npm run release                # test, package, npm, commit, tag, push, GitHub release, Homebrew formula
npm run release -- --homebrew  # finish or repair what comes after npm; a VERSION after it names an older one
```

The Homebrew half is in [homebrew-tap](https://github.com/Pengeszikra/homebrew-tap#releases), which is expected beside
this folder and is cloned there when it is missing. It needs Blood 0.0.25, SDL2 and a logged in `gh`.

Start from a clean, current main with npm publish and Git push access.
If the fast-forward pull brings changes, review them and rerun. The release
updates package.json and package.blood together. Direct npm publish is guarded.
If publishing fails, local version files are restored. If anything fails after
npm has the version, `npm run release -- --homebrew` does the rest.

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
