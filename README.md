# Bloo3D-Ray

Bloo3D-Ray is a standalone renderer in the [3Draft](https://github.com/Pengeszikra/3Draft) ecosystem, written in Blood.
Create a scene in [Spider-Paint](https://github.com/Pengeszikra/Spider-Paint) or choose one from the [shared model library](https://github.com/Pengeszikra/3draft-models).
Bloo3D-Ray reads the same local `.3draft` file and exports an interactive turntable or renders a 16:9 PNG, leaving the original scene untouched.

Both modes work offline. The live view uses WebGL 2. The CPU ray tracer needs no graphics driver.

![Spider flying car in the virtual studio](preview.jpg)

## First frame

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

## Live turntable · 0.2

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
