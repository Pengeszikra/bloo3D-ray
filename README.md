# Bloo3D-Ray

Bloo3D-Ray is the standalone CPU ray tracer in the [3Draft](https://github.com/Pengeszikra/3Draft) ecosystem, written in Blood.
Create a scene in [Spider-Paint](https://github.com/Pengeszikra/Spider-Paint) or choose one from the [shared model library](https://github.com/Pengeszikra/3draft-models).
Bloo3D-Ray reads the same local `.3draft` file and renders a 16:9 PNG, leaving the original scene untouched.

Rendering runs offline without a graphics driver or an external renderer.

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
```

If the model library is already checked out next door, skip the download
and pass `../3draft-models/spider-fly-car.3draft` directly.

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

## Scope of 0.1

This is a fixed studio still renderer for trusted, explicit world-space
`objects[].mesh` geometry in `3draft-scene` v3. It expects packed XYZ positions,
polygon index arrays, local material names and run-length `faceMats`.
Fan triangulation assumes convex polygons. Instances, prototype assets,
transforms, curves, textures, animation, saved camera settings and scene
lights are unsupported. Unknown fields are ignored. Missing mesh data or
invalid indices fail the render. Glass has no refraction, emissive surfaces
do not illuminate nearby objects and secondary rays have a bounded depth.
There is no GPU preview, weather or full global illumination yet.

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
