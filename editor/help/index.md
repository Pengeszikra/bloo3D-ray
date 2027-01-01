# bloo3D-ray

A 3D editor and renderer for `.3draft` scenes. It is an experiment: what can the [Blood](https://github.com/anomalyco/blood) language do today? Blood was announced on 22 December 2026 and this program was made on Blood 0.0.25, a pre-alpha, so take it as a study and keep copies of your scenes.

The editor is [Spider-Paint](https://github.com/Pengeszikra/Spider-Paint): fly through a scene, build with solid prisms, and edit them like a woodworker: saw, move, scale, extrude.

The chapters are above the text. ↑ ↓ (j k) a line, Space / PgDn / PgUp a page, g / G the top and the end, ← → (Tab, h l) the chapters, Esc, q or ? back to the view.

**/preview** (in the Enter box) shows the realistic picture in the view itself: rough at once, then better and better while nothing moves. Move or change something and it starts anew. Esc or `/preview` again goes back. It takes the paths a pixel and the light as `/render` does: `/preview 128 --sun 30 70`.

**/render** (in the Enter box) makes a realistic picture of the view into Downloads: `/render my car 1920 256`. Add `--sun 30 70` (height and direction of the sun) or `--hdri FILE` for outdoor light, and `--worn 0.4` for scratches, dust and bare edges.

**The light** is Spider-Paint's. **L** switches it off: black, only lamps and lines show. **Ctrl+L** or `/film` is the film look, with shadows, corner shading and bloom; `/shadow`, `/corners` and `/bloom` switch each of them alone. `/flat` shows plain colours without light. `/showroom` has light strips and a shining floor, for cars and metal. The same command again goes back.

**/characters** opens the character panel: a person from lists or in words, turned by dragging, then **Place** puts it in the scene. The same command closes it.

**/quit** closes the program. It asks first when something is not saved.

[Open the keyboard map](#keys)

## Sections

- [The screen](screen.md)
- [Flying and looking](flying.md)
- [Commands (Enter, then /)](commands.md)
- [Building](building.md)
- [Edit mode](edit.md)
- [Saving and exporting](saving.md)
- [Games and keys](more.md)
- [Legal](DISCLAIMER.md)

## What runs in what

| Part | Language | Lines |
| --- | --- | --- |
| Ray and path tracer, scene loader, PNG, command line | Blood | 2 500 |
| Window, OpenGL, glyphs | C and GLSL, called from Blood | 800 |
| Scene, HUD drawing, files, MCP | JavaScript, run by Node | 2 100 |
| The editor itself | JavaScript, from Spider-Paint | 33 600 |

So this is not an editor written in Blood. Blood starts the program, ray traces the final picture and calls the window. The editor's logic was kept in JavaScript on purpose, so that it behaves exactly as in Spider-Paint.

## Notes from the development

Two AI models wrote the code, directed by Peter Vivo. ChatGPT began: the ray tracer, the browser view, the npm package, the native Studio and a first editor. Claude (Opus 5.6) went on: the Spider-Paint editor in the native window, MCP on the open window, and speed. These are Claude's notes.

### Blood

- **Checking is quick.** `blood check` takes 0.8 s on this program. Check, 8 tests, a release build and the C part together take about 5 s.
- **Calling C is simple.** One line declares a C function, and every Blood function that touches the window says so in its signature (`needs { Desktop }`).
- **It was steady.** The compiler never got in the way here, but most of my work was C and JavaScript, so this says little about large Blood programs.
- **It is young.** The version is pinned, because the language may still change at any time.

### What was hard

- **Speed.** The first version drew a scene of 560 000 faces in about 38 ms a frame while flying, now in 10 ms. The largest single cause was one shader line that wrote its own depth: it made the GPU shade every hidden pixel.
- **Dragging.** Every step rebuilt the whole scene. Now only the object that moved is sent to the GPU.
- **Two bugs the tests missed.** The editor stopped when the mouse moved before the first frame, and it printed an error when its window was closed. Peter found both by simply using it.

### Time and tokens

| | ChatGPT, first part | Claude, this part |
| --- | --- | --- |
| Source | its own estimate | the session's log |
| Active time | 70–115 min | about 65 min |
| Tokens | 150–300 thousand | 240 thousand written |
| | | 1.2 million read for the first time |
| | | 33 million read again from cache |

The two columns do not compare: one is a guess, the other a count. A model reads the whole conversation again at every step, which is where the large last number comes from. ChatGPT estimated its parts like this:

| Part | Active time |
| --- | --- |
| Blood ray tracer and 3Draft loader | 15–25 min |
| GPU rendering, browser view | 15–25 min |
| npm, versions, look | 10–15 min |
| Native Studio | 15–25 min |
| Shared UI, editor, MCP | 15–25 min |

From the idea to an editor with its own renderer, all of it happened within one day, 27 December 2026.
