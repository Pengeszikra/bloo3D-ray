// Pins the Spider-Paint editor into editor/spider: the page's own module, its engine and markup, run
// headless by editor/native.mjs. The source checkout is only read. Every patch must match exactly
// once, so a change upstream stops the sync instead of silently changing the native program.
//   node scripts/sync-editor.mjs [path to Spider-Paint]
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, relative, resolve } from 'node:path'

const from = resolve(process.argv[2] ?? '../Spider-Paint')
const to = resolve('editor/spider')
if (!existsSync(join(from, 'index.html'))) throw Error(`No Spider-Paint checkout at ${from}`)
const read = (file) => readFileSync(join(from, file), 'utf8')
const once = (text, find, put) => {
  const parts = text.split(find)
  if (parts.length !== 2) throw Error(`Patch matches ${parts.length - 1} times: ${find.slice(0, 90)}`)
  return parts.join(put)
}

const html = read('index.html')
const open = '<script type="module">'
const start = html.indexOf(open) + open.length
const end = html.indexOf('</script>', start)
let app = html.slice(start, end)
let page = html.slice(0, start) + html.slice(end)

// What this program leaves out: star maps, vehicles, VR, VV, the blade,
// screens and shaders. A file that holds them still opens, and what the page knows is saved again.
const off = (name, args) => (app = once(app, `const ${name} = (${args}) => {\n`, `const ${name} = (${args}) => {\n      return;\n`))
app = once(app, 'createGpu, createGl,', '')
app = once(app, 'const toggleMode = () => {', 'const toggleMode = () => {\n      return;')
off('enterPose', '')
off('ggHumanHere', '')
off('bladeOn', '')
off('vvSet', 'on')
// the character panel's figure: drawn by this program (editor/preview.mjs), not a second GPU view
app = once(app, 'const charGlReady = () => {', 'const charGlReady = () => {\n      return (charGl.gl ??= globalThis.__bridge.preview(charGl.canvas));')
app = once(app, 'const setVehicle = (v) => {', 'let keptVehicle = null;\n    const setVehicle = (v) => {\n      return void (keptVehicle = v ?? null);')
app = once(app, '...(vehicle ? { vehicle } : {}),\n        ...(protos.size', '...(keptVehicle ? { vehicle: keptVehicle } : {}),\n        ...kept,\n        ...(protos.size')
// a drag changes one object: only its points and faces are written into the merged scene, and a mesh is asked once whether it is thick
app = once(app, '} else scene = merge(nothing, ...sceneParts);', `} else if (!growing && before.length === sceneParts.length && scene.parts === before && before.every((m, k) => m === sceneParts[k] || (m.positions.length === sceneParts[k].positions.length && m.faces.length === sceneParts[k].faces.length))) {
        let at = 0, face = 0;
        const { positions, faces } = scene;
        sceneParts.forEach((m, k) => {
          if (m !== before[k]) {
            for (let i = 0; i < m.positions.length; i++) positions[at + i] = m.positions[i];
            if (m.faces !== before[k].faces) m.faces.forEach((f, i) => (faces[face + i] = { ...f, v: f.v.map((j) => j + at) }));
          }
          at += m.positions.length;
          face += m.faces.length;
        });
        scene = { positions, faces, parts: sceneParts };
      } else scene = { ...merge(nothing, ...sceneParts), parts: sceneParts };`)
app = once(app, 'if (!needsThick(o.mesh, paletteMap)) return { mesh: o.mesh, src: null };', `let asked = thinCache.get(o.mesh.faces);
      if (o.mesh.edges?.length || o.mesh.points?.length) asked = { thick: true };
      else if (asked?.sig !== thickSig) thinCache.set(o.mesh.faces, (asked = { sig: thickSig, thick: needsThick(o.mesh, paletteMap) }));
      if (!asked.thick) return { mesh: o.mesh, src: null };`)
app = once(app, 'const thickCache = new WeakMap();', 'const thickCache = new WeakMap(), thinCache = new WeakMap();')
// letters turned or sized by hand take their frame along too: other words later stand where these do
app = once(app, 'obj.textFrame = { ...obj.textFrame, origin: obj.textFrame.origin.map((c, i) => c + d[i]) };', 'obj.textFrame = { ...obj.textFrame, origin: obj.textFrame.origin.map((c, i) => c + d[i]) };\n        else obj.textFrame = follow(obj.textFrame, obj.mesh.positions, mesh.positions) ?? obj.textFrame;')
// /text with the pointer outside the view (a command over MCP): the middle of the picture
app = once(app, 'const textFrameHere = () => {', 'const textFrameHere = () => textFrameOf(cam ?? (gcam && { ...gcam, at: { x: gcam.size / 2, y: gcam.size / 2 } }));\n    const textFrameOf = (cam) => {')
// a demo or a tour opens as a plain scene; what marks it as one is kept for the save
app = once(app, 'const alone = replace || !merge || !had;', "const alone = replace || !merge || !had;\n        if (alone) kept = Object.fromEntries(['demo', 'tour', 'start'].filter((k) => data?.[k] !== undefined).map((k) => [k, data[k]]));")
app = once(app, '(data.demo === true && (replace', '(false && (replace')
app = once(app, 'const loadScene = async (data, replace', 'let kept = {};\n    const loadScene = async (data, replace')
app = once(app, 'const listScenes = (scenes) => void sceneList.push(...scenes.filter((x) => x?.value));', "const listScenes = (scenes) => void sceneList.push(...scenes.filter((x) => x?.value && !/^(story|game|sky):|deep-?sky/.test(x.value)));")
app = once(app, 'const toggleXr = (...a) => (vrApi', 'const toggleXr = (...a) => true ? undefined : (vrApi')

// the looks (editor/scene.mjs light()): flat and showroom beside Spider-Paint's light, and its shadow, corners and bloom, with the film look or alone
for (const [find, put] of [
  ["edges: false, merge: true },\n      render:", "edges: false, merge: true, look: null, shadow: null, corners: null, bloom: null },\n      render:"],
  ["shadow: ui.view.film && !space() && !vr && !xrState.session,", "look: ui.view.look, corners: ui.view.corners ?? ui.view.film, bloom: ui.view.bloom ?? ui.view.film,\n            shadow: (ui.view.shadow ?? ui.view.film) && !space() && !vr && !xrState.session,"],
  ["      ui.view.film = on;\n", "      Object.assign(ui.view, { film: on, shadow: null, corners: null, bloom: null }, on ? { look: null } : {});\n"],
  ["...(ui.view.film ? { film: true } : {}),\n", "...(ui.view.film ? { film: true } : {}),\n      ...(ui.view.look ? { look: ui.view.look } : {}),\n      ...Object.fromEntries(['shadow', 'corners', 'bloom'].filter((k) => ui.view[k] !== null).map((k) => [k, ui.view[k]])),\n"],
  ["      if (typeof v.film === 'boolean') ui.view.film = v.film;\n", "      ui.view.film = v.film === true;\n      ui.view.look = ['flat', 'showroom'].includes(v.look) ? v.look : null;\n      for (const k of ['shadow', 'corners', 'bloom']) ui.view[k] = typeof v[k] === 'boolean' ? v[k] : null;\n"],
]) app = once(app, find, put)

app = `import { follow, facing } from '../frame.mjs';\nconst { createGpu, createGl } = globalThis.__bridge;\n` + app + `
    // ---- the native host's door (scripts/sync-editor.mjs)
    {
      const gone = new Set(${JSON.stringify(
        `demo demo-save tour-save svg gif anim gpu globe flat-earth cube vr sketch prev-sketch clear tint vv keycast cartune proc plot char vehicle walk drive-starship drive-car play seek rec replay import daily`.split(' '),
      )});
      for (let i = FIND_CMDS.length; i--; ) if (FIND_CMDS[i].names.some((n) => gone.has(n))) FIND_CMDS.splice(i, 1);
      for (const k of ['9', 'h', 'j']) delete KEYMAP[k];
      materials = materials.filter((m) => !m.url && !m.procedural);
      syncPalette();
      // the looks: Spider-Paint's own light is the usual one
      const lookAs = (look, text) => {
        ui.view.look = ui.view.look === look ? null : look;
        if (ui.view.look) ui.view.film = false;
        if (ui.view.look && !ui.view.light) turnLight();
        noteEdit(ui.view.look ? text : 'the usual light');
        redraw();
      };
      const lightAs = (k, text) => {
        const on = !(ui.view[k] ?? ui.view.film);
        ui.view[k] = on;
        if (on) ui.view.look = null;
        noteEdit(\`\${text} \${on ? 'on' : 'off'}\`);
        redraw();
      };
      FIND_CMDS.push(
        { names: ['flat'], hint: 'plain colours, no light at all; again: the usual light', run: () => lookAs('flat', 'flat: plain colours (/flat: back)') },
        { names: ['showroom'], hint: 'light strips and a shining floor, for cars and metal; again: the usual light', run: () => lookAs('showroom', 'showroom: light strips, shining floor (/showroom: back)') },
        { names: ['shadow', 'shadows'], hint: 'the key light casts shadows, on / off', run: () => lightAs('shadow', 'shadows') },
        { names: ['corners', 'ao'], hint: 'darker where things meet, on / off', run: () => lightAs('corners', 'corner shading') },
        { names: ['bloom'], hint: 'lamps and highlights shine over their edges, on / off', run: () => lightAs('bloom', 'bloom') },
        { names: ['film'], hint: 'the film look: tone mapping, shadows, corner shading and bloom together (Ctrl+L)', run: () => toggleFilm() },
      );
      FIND_CMDS.push({ names: ['quit', 'exit'], hint: 'close the program; it asks first when something is not saved', run: () => globalThis.__native.quit?.() });
      FIND_CMDS.push({ names: ['preview'], hint: 'the realistic picture here in the view, better and better while nothing moves; again or Esc: back. /preview 128 --sun 30 70 (paths a pixel, then the light as for /render)', free: true, bare: 'render in the view (64 paths a pixel)', run: (a) => globalThis.__native.preview?.(a) });
      FIND_CMDS.push({ names: ['render', 'photo'], hint: 'a realistic picture from here into Downloads: /render my car 1920 256 (name, width, paths a pixel), then --sun 30 70 (height, direction), --hdri FILE, --light 0.5, --worn 0.5 (scratches, dust, bare edges); all optional', free: true, bare: 'render this view (1280 wide, 64 paths a pixel)', run: (a) => globalThis.__native.photo?.(a) });
    }
    globalThis.__native = {
      get scene() { return sceneFile(nameEl.value.trim() || 'scene', { plain: true }); },
      get name() { return nameEl.value.trim(); },
      set name(v) { nameEl.value = v; },
      get edges() { return ui.view.edges; },
      get sky() { return ui.view.light ? bgColor : '#000000'; },
      get palette() { return materials.map((m) => ({ ...m })); },
      get mark() { return history[history.length - 1] ?? null; }, // (the last undo step: what was done since it)
      get idle() { return !xf && !loading; },
      get state() {
        const t = lockedObject(), o = hitObj(), deg = (a) => +((a * 180) / Math.PI).toFixed(2);
        return { name: nameEl.value.trim(), objects: allObjects().length, faces: scene.faces.length, editing: editing?.name ?? null, target: t ? unitPath(t) || t.name : null, origin: pin ? pin.by ?? true : null, under: o?.name ?? null, selected: pickedObjs().map((x) => x.name), material: materials[ui.paint.current]?.name, eye: eyeNow().map((v) => +v.toFixed(4)), yaw: deg(yaw), pitch: deg(pitch), note: liveEl.textContent };
      },
      load: (data, replace = true) => loadScene(data, replace),
      command: (line) => globalThis.spiderCommand(line),
      note: (text) => sceneNote(text),
      toast: (state, text) => cmdToast(state, text),
      redraw: () => redraw(),
      camera: ({ eye, yaw: y = 0, pitch: p = 0 }) => (letGo(), lookFrom(eye, y, p), redraw()),
      // words as a model, their middle at the point given; the name of a text model that is there: other words, looks or place for it
      text: ({ words, at, normal, up, height, name, material, color }) => {
        const m = material === undefined ? null : materials.find((x) => x.name === material);
        if (material !== undefined && !m) throw Error(\`no material "\${material}"\`);
        if (editing) leaveEdit();
        const o = name === undefined ? undefined : allObjects().find((x) => x.name === name);
        if (o && (o.text === undefined || !o.textFrame)) throw Error(\`"\${name}" is there, and is not a text\`);
        const text = words.replace(/[ \\t]+$/gm, '').replace(/^\\n+|\\n+$/g, ''), was = o?.textFrame;
        const axes = normal || up || !was ? facing(normal ?? was?.normal, up) : { right: was.right, up: was.up, normal: was.normal };
        const flat = { ...axes, origin: [0, 0, 0], height: height ?? was?.height ?? 1, centered: true };
        const middle = at ?? (was ? textShift(was, textMiddle(o.text, was)).origin : [0, 0, 0]);
        const frame = { ...textShift(flat, textMiddle(text, flat).map((c) => -c)) };
        frame.origin = frame.origin.map((c, i) => c + middle[i]);
        const old = o?.mesh.faces[0], look = m ? { mat: m.name, color: m.color } : color ? { color } : old ? { ...(old.mat ? { mat: old.mat } : {}), color: old.color } : { mat: materials[ui.paint.current].name, color: materials[ui.paint.current].color };
        const mesh = textLines(text, frame, look);
        if (!mesh.faces.length) throw Error('no letters in the words: A-Z, 0-9, Hungarian accents and . , : ! ? - _ + / \\' are known');
        if (o) {
          const before = { mesh: o.mesh, text: o.text, textFrame: o.textFrame };
          change(o, mesh);
          Object.assign(live(o) ?? o, { text, textFrame: frame });
          history.push(() => has(o) && (change(o, before.mesh), Object.assign(live(o) ?? o, { text: before.text, textFrame: before.textFrame })));
        } else {
          const made = create(name ?? \`text-\${shortId()}\`, mesh);
          Object.assign(live(made) ?? made, { text, textFrame: frame });
        }
        redraw();
        const box = [0, 1, 2].map((i) => mesh.positions.map((q) => q[i])), round = (x) => +x.toFixed(4);
        return { name: o?.name ?? allObjects().find((x) => x.textFrame === frame)?.name, words: text, faces: mesh.faces.length, min: box.map((b) => round(b.reduce((a, x) => Math.min(a, x)))), max: box.map((b) => round(b.reduce((a, x) => Math.max(a, x)))) };
      },
      // objects by name, as one undo step: { remove: [names], put: [{ name, mesh, group? }], palette }
      change: ({ remove = [], put = [], palette = [] }) => {
        let fresh = false;
        for (const m of palette) {
          const i = materials.findIndex((x) => x.name === m.name);
          if (i < 0) (materials.push({ ...m }), (fresh = true));
          else if (JSON.stringify(materials[i]) !== JSON.stringify({ ...materials[i], ...m })) (Object.assign(materials[i], m), (fresh = true));
        }
        if (fresh) syncPalette();
        if (editing) leaveEdit();
        const names = new Set([...remove, ...put.map((o) => o.name)]);
        asOneStep(() => {
          const old = new Map();
          for (const o of allObjects().slice()) if (names.has(o.name)) {
            old.set(o.name, o);
            erase(o);
            history.push(() => has(o) || restore(o));
          }
          for (const { name, mesh, group, figure } of put) {
            const before = old.get(name);
            const { inst: _i, id, ...kept } = before ?? {};
            const o = { ...kept, id: id ?? uid(name), name, mesh };
            if (group) o.group = group; else delete o.group;
            if (o.textFrame) {
              const textFrame = follow(o.textFrame, before.mesh.positions, mesh.positions);
              if (textFrame) o.textFrame = textFrame; else (delete o.text, delete o.textFrame);
            }
            if (figure) o.figure = figure;
            restore(o);
            history.push(() => erase(o));
          }
        });
        redraw();
      },
    };
`
for (const [find, put] of [
  ['<label class="shader"', '<label class="shader" hidden'],
  ['<label class="plot"', '<label class="plot" hidden'],
  ['<label class="url"', '<label class="url" hidden'],
  ['<button type="button" id="charDesigner"', '<button type="button" id="charDesigner" hidden'], // (a web page of its own)
])
  page = once(page, find, put)

// Copy what the page's static imports (and the parts it loads later) reach.
rmSync(to, { recursive: true, force: true })
mkdirSync(to, { recursive: true })
const put = (file, text) => {
  mkdirSync(dirname(join(to, file)), { recursive: true })
  writeFileSync(join(to, file), text)
}
const seen = new Set()
function follow(file) {
  if (seen.has(file)) return
  seen.add(file)
  let text = read(file)
  if (file === 'mcp/scene.js') text = text.replace("'./engine/index.js'", `'../${engine}'`)
  // (the live scene goes through import before every step: its rods, balls and creases stay)
  if (file === 'mcp/scene.js') text = once(text, '} else next.set(o.name, parseMesh(o.mesh?.positions, o.mesh?.faces));', '} else next.set(o.name, { ...parseMesh(o.mesh?.positions, o.mesh?.faces, undefined, { allowEmpty: true }), ...(o.mesh?.edges?.length ? { edges: structuredClone(o.mesh.edges) } : {}), ...(o.mesh?.points?.length ? { points: structuredClone(o.mesh.points) } : {}) });')
  // (a face with a round hole is in quads that bend in a little: that is how it should be, not a fault to repair)
  if (file === 'mcp/scene.js') text = once(text, 'closed: c.closed, ok: c.ok, notes: c.notes };', 'closed: c.closed, ok: c.ok || (c.closed && !c.inside_out && !c.degenerateFaces.length && !c.nonPlanarFaces.length), notes: c.notes };')
  // (a boolean cuts along the curve where the solids meet, into quads; the engine's own way is there for when that gives no solid)
  if (/^engine\/[^/]+\/csg\.js$/.test(file)) {
    put(file, once(text, '    const first = run0(a, b, op);\n', '    if (sound(a) && sound(b)) {\n        const quads = quadBoolean(a, b, op, sound);\n        if (quads)\n            return quads;\n    }\n    const first = run0(a, b, op);\n').replace(/^/, "import { quadBoolean } from '../../../boolean.mjs';\n"))
  } else
  // (the ray looks only into the faces near it)
  if (/^engine\/[^/]+\/pick\.js$/.test(file)) {
    put(file, once(text, 'mesh.faces.forEach((face, i) => {', 'near(mesh, origin, dir, (face, i) => {').replace(/^/, "import { near } from '../../../near.mjs';\n"))
  } else put(file, text)
  for (const [, spec] of text.matchAll(/(?:^|\n)\s*(?:import|export)\b[^;'"]*?\bfrom\s*['"](\.[^'"]+)['"]/g)) {
    const next = relative(from, resolve(from, dirname(file), spec))
    follow(next)
  }
}
const engine = `engine/${readdirSync(join(from, 'engine'))[0]}/index.js`
for (const [, spec] of app.matchAll(/(?:^|\n)\s*import\b[^;'"]*?\bfrom\s*['"]\.\/([^'"]+)['"]/g)) follow(spec)
for (const file of ['src/organic/worker.js', 'src/derive/worker.js', 'src/md/markdown.js', 'src/md/help.js', 'src/area/area.js', 'mcp/scene.js', 'bin/headless-dom.mjs']) follow(file)
// the people are this program's own (editor/figures): the page and the MCP server find them where Spider-Paint keeps its generator
for (const file of readdirSync(resolve('editor/figures'))) put(`src/figures/${file}`, `export * from '../../../figures/${file}';\n`)
put('app.mjs', app)
put('page.html', page)
// the help, without the chapters of what is not here
const chapters = /\b(vv|stories|space|vr|import|writing)\.md\b/
cpSync(join(from, 'help'), join(to, 'help'), { recursive: true, filter: (f) => !chapters.test(f) })
cpSync(resolve('editor/help'), join(to, 'help'), { recursive: true }) // (the first page is this program's own)
for (const file of ['DISCLAIMER.md', 'DISCLAIMER.hu.md', 'LICENSE']) if (existsSync(join(from, file))) cpSync(join(from, file), join(to, file))
const git = (...a) => execFileSync('git', ['-C', from, ...a], { encoding: 'utf8' }).trim()
put('source.json', JSON.stringify({ repository: 'Pengeszikra/Spider-Paint', commit: git('rev-parse', 'HEAD'), version: JSON.parse(read('package.json')).version, dirty: git('status', '--porcelain', '--untracked-files=no') !== '' }, null, 2) + '\n')
put('package.json', JSON.stringify({ name: 'spider-paint', version: JSON.parse(read('package.json')).version, type: 'module' }) + '\n')
console.log(`editor/spider: ${seen.size} modules from Spider-Paint ${git('rev-parse', '--short', 'HEAD')}`)
