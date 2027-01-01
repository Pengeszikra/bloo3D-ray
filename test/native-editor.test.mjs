// The Spider-Paint editor as the native window runs it, without the window: real events in, state out.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = mkdtempSync(join(tmpdir(), 'bloo3d-editor-'))
Object.assign(process.env, { BLOO3D_HOME: home, BLOO3D_DOWNLOADS: join(home, 'Downloads'), BLOO3D_MODELS: home })
const { Painter, marks, page: draw, outline } = await import('../editor/paint.mjs')
const { Renderer, compile, moved, LOOK } = await import('../editor/scene.mjs')
const { near } = await import('../editor/near.mjs')
const { Page, codeOf, handOver } = await import('../editor/page.mjs')
const { Live } = await import('../editor/live.mjs')
const painter = new Painter(), renderer = new Renderer(), page = new Page()
const live = new Live({ page, renderer, shot: async () => Buffer.from('png') })
let clock, id = 0

const frame = () => {
  page.tick()
  painter.begin(1280, 720, 2)
  if (renderer.last) marks(painter, renderer.last.marks, renderer.last.camera, 0, -280, '#2fb8c0')
  draw(painter, document, { scroll: page.scroll, focus: page.field(), list: page.list, caret: true })
}
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms))
const send = async (...events) => { for (const e of events) (page.input(Array.isArray(e[0]) ? e : [e]), await wait(20)) }
const press = (c, scan, mods = 0) => send([[5, c.toLowerCase().charCodeAt(0), scan, mods, 0], [7, ...Buffer.from(c)]], [6, c.toLowerCase().charCodeAt(0), scan, mods, 0])
const escape = () => send([5, 27, 41, 0, 0], [6, 27, 41, 0, 0])
const drag = (a, b) => send([1, ...a, 0, 0], [2, ...a, 0, 1, 1], ...Array.from({ length: 8 }, (_, i) => [1, ...a.map((v, k) => Math.round(v + ((b[k] - v) * (i + 1)) / 8)), 0, 1]), [3, ...b, 0, 1, 1])
const call = async (name, args = {}) => {
  const { result } = await live.queue({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })
  const text = result.content[0].text
  if (result.isError) throw Error(text)
  try { return JSON.parse(text) } catch { return text }
}
const box = async (name) => (await call('list')).objects.find((o) => o.name === name)

before(async () => {
  await page.open(painter, renderer)
  page.input([[1, 200, 200, 0, 0], [2, 200, 200, 0, 1, 1], [3, 200, 200, 0, 1, 1]]) // (before the first frame)
  assert.equal(globalThis.__domErrors.length, 0, String(globalThis.__domErrors[0]?.stack))
  clock = setInterval(frame, 8)
  await wait()
  await call('add_box', { name: 'box', size: [1, 1, 1], at: [0, 0.5, 0], color: '#c05030' })
  await call('camera', { eye: [2.5, 2, 4], look_at: [0, 0.5, 0] })
  await send([1, 640, 360, 0, 0], [1, 642, 362, 0, 0])
})
after(() => (clearInterval(clock), rmSync(home, { recursive: true, force: true }), setTimeout(() => process.exit(process.exitCode ?? 0), 50)))

test('a model reaches the window as triangles, the HUD as hits', async () => {
  assert.equal(page.api.state.under, 'box')
  assert.equal(renderer.parts.reduce((n, p) => n + p.faces.length, 0), 6)
  assert.ok(painter.hits.some(([el]) => el.getAttribute('data-key') === 'q'))
  assert.equal(globalThis.__domErrors.length, 0, String(globalThis.__domErrors[0]?.stack))
})
test('the version is this program\'s own', async () => {
  for (let i = 0; i < 200 && !document.querySelector('.logoVer'); i++) await wait(20) // (read from a file, after the start)
  const [yy, mm, n] = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version.split('.').map(Number)
  const two = (v) => String(v).padStart(2, '0')
  assert.equal(document.querySelector('.logoVer').textContent, `${yy}.${two(mm)}.${two(Math.floor(n / 1000))}.${String(n % 1000).padStart(3, '0')}`)
})
test('T targets, 0 sets the origin, Escape lets go', async () => {
  await press('t', 23)
  assert.equal(page.api.state.target, 'box')
  await press('0', 39)
  assert.equal(page.api.state.origin, 'key')
  await press('0', 39)
  await escape()
  assert.equal(page.api.state.target, null)
  assert.equal(page.api.state.origin, null)
})
test('Q edits the object under the cross', async () => {
  await call('camera', { eye: [2.5, 2, 4], look_at: [0, 0.5, 0] })
  await send([1, 640, 360, 0, 0], [1, 641, 361, 0, 0])
  await press('q', 20)
  assert.equal(page.api.state.editing, 'box')
  await escape()
  if (page.api.state.editing) await press('q', 20)
  assert.equal(page.api.state.editing, null)
})
test('the free gizmo moves along its axis, U takes it back', async () => {
  await call('camera', { eye: [2.5, 2, 4], look_at: [0, 0.5, 0] })
  await send([1, 640, 360, 0, 0], [1, 641, 361, 0, 0])
  await press('g', 10)
  await press('\\', 49)
  await wait(100)
  const line = document.querySelectorAll('#ggGizmo .gg-x .gg-line').find((el) => el.getAttribute('d'))
  const [[[ax, ay], [bx, by]]] = outline(line.getAttribute('d'))
  const from = [Math.round((ax + bx) / 2), Math.round((ay + by) / 2)]
  await drag(from, [from[0] + Math.round((bx - ax) / 2), from[1] + Math.round((by - ay) / 2)])
  const moved = await box('box')
  assert.ok(moved.min[0] > -0.4, `moved to ${moved.min}`)
  assert.deepEqual([moved.min[1], moved.min[2]], [0, -0.5])
  await escape()
  await press('u', 24)
  assert.deepEqual((await box('box')).min, [-0.5, 0, -0.5])
})
test('/text works before the mouse has been over the view', async () => {
  const { x, y } = page.mouse, stage = document.getElementById('stage')
  page.fire('pointerleave', stage, { bubbles: false })
  await wait()
  await call('command', { line: '/text Far' })
  const made = page.api.scene.objects.at(-1)
  assert.equal(made.text, 'Far')
  await call('remove', { name: made.name })
  await send([1, x + 1, y, 0, 0], [1, x, y, 0, 0])
})
test('modelling steps are undo steps, and errors change nothing', async () => {
  await call('material', { name: 'gilt', color: '#e0a030', metal: 1, rough: 0.2 })
  await call('recolor', { name: 'box', mat: 'gilt' })
  assert.equal(page.api.scene.palette.find((m) => m.name === 'gilt').metal, 1)
  await call('add_box', { name: 'two', size: [1, 1, 1], at: [2, 0, 0] })
  assert.equal(page.api.state.objects, 2)
  await assert.rejects(call('boolean', { a: 'box', b: 'nothing' }), /nothing/)
  await press('u', 24)
  assert.equal(page.api.state.objects, 1)
})
test('curved faces, organic edges and walls are shown as made', async () => {
  const drawn = () => renderer.parts.reduce((n, p) => n + p.faces.length, 0)
  const grown = async (what) => { for (let i = 0; i < 100 && drawn() <= 100; i++) await wait(); assert.ok(drawn() > 100, `${what}: ${drawn()} faces`) }
  await call('material', { name: 'curved', color: '#50a060', curve: 1 })
  await call('recolor', { name: 'box', mat: 'curved' })
  await grown('curve')
  await call('material', { name: 'soft', color: '#50a060', organic: true, thickness: 0.1 })
  await call('add_mesh', { name: 'rod', positions: [[3, 0, 0], [4, 0, 0], [4, 1, 0]], faces: [], edges: [{ v: [0, 1], mat: 'soft' }, { v: [1, 2], mat: 'soft' }] })
  await call('recolor', { name: 'box', mat: 'gilt' })
  await wait(100)
  await grown('organic')
  await call('remove', { name: 'rod' })
  await call('thicken', { name: 'box', thickness: 0.05 })
  await wait(100)
  assert.ok(drawn() >= 12, `${drawn()} faces`)
  assert.equal(page.api.state.faces >= 6, true)
})
test('/save writes to Downloads and replaces only its own files', async () => {
  const { saved } = await call('save', { name: 'minta' })
  assert.equal(saved, join(home, 'Downloads', 'minta.3draft'))
  assert.equal(JSON.parse(readFileSync(saved)).objects.length, 1)
  await call('add_box', { name: 'three', size: [1, 1, 1] })
  assert.equal(page.unsaved, true)
  assert.equal((await call('save')).saved, saved)
  assert.equal(page.unsaved, false)
  assert.equal(JSON.parse(readFileSync(saved)).objects.length, 2)
  writeFileSync(join(home, 'Downloads', 'theirs.3draft'), 'theirs')
  assert.match(await handOver('theirs.3draft', 'mine', true), /theirs \(1\)\.3draft$/)
  assert.equal(readFileSync(join(home, 'Downloads', 'theirs.3draft'), 'utf8'), 'theirs')
  await call('command', { line: '/new' })
  assert.equal(page.api.state.objects, 0)
  await call('command', { line: '/load minta' })
  assert.equal(page.api.state.objects, 2)
  assert.ok(existsSync(join(home, 'store')) && readdirSync(join(home, 'store')).length)
})
test('unsupported materials and a demo mark survive opening and saving', async () => {
  const mesh = { positions: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [{ v: [0, 1, 2], mat: 'page' }, { v: [2, 1, 0], mat: 'rust' }] }
  const palette = [{ name: 'page', color: '#112233', metal: 0, rough: 1, alpha: 1, emit: 0, url: 'https://example.com/' }, { name: 'rust', color: '#445566', metal: 0, rough: 1, alpha: 1, emit: 0, procedural: { kind: 'rust', scale: 2 } }]
  const path = join(home, 'odd.3draft')
  writeFileSync(path, JSON.stringify({ format: '3draft-scene', version: 1, name: 'odd', palette, demo: true, objects: [{ name: 'sheet', mesh }] }))
  await call('open', { path })
  const out = JSON.parse(readFileSync((await call('save', { name: 'odd' })).saved))
  assert.equal(out.demo, true)
  assert.equal(out.palette.find((m) => m.name === 'page').url, 'https://example.com/')
  assert.equal(out.palette.find((m) => m.name === 'rust').procedural.kind, 'rust')
})
// a wavy sheet of n x n quads
const sheet = (n, dx = 0) => ({ positions: Array.from({ length: (n + 1) ** 2 }, (_, i) => [(i % (n + 1)) + dx, Math.sin(i), Math.floor(i / (n + 1))]), faces: Array.from({ length: n * n }, (_, i) => { const a = i + Math.floor(i / n); return { v: [a, a + n + 1, a + n + 2, a + 1], color: '#808080' } }) })
test('a drag sends only the object that moved, as if it were made anew', () => {
  const r = new Renderer(), view = { dir: [0, 0, 1], up: [0, 1, 0] }, a = sheet(20), b = sheet(12), palette = {}
  const show = (parts) => { r.mesh = null; r.render(null, view, { size: 500, fit: { center: [0, 0, 0], radius: 5 }, palette, parts, smooth: 0 }); return r.mesh }
  const all = show([a, b])
  assert.ok(all.size > 0)
  assert.equal(all.patches.length, 2)
  assert.equal(show([a, b]), null)
  const to = { positions: b.positions.map(([x, y, z]) => [x + 0.25, y, z - 0.5]), faces: b.faces }, step = show([a, to])
  assert.equal(step.size, -1)
  assert.deepEqual(step.patches.map((p) => p.at), [all.patches[1].at])
  const fresh = new Float32Array(compile(to, r.frame, palette, 0).bytes.buffer), sent = new Float32Array(step.patches[0].bytes.buffer)
  assert.ok(fresh.every((v, i) => i % 8 > 5 || Math.abs(v - sent[i]) < 1e-5))
  assert.equal(moved(r.chunks.get(b), b, { ...b, positions: b.positions.map(([x, y, z]) => [x * 2, y, z]) }, r.frame), null)
  const bigger = show([a, to, sheet(30)])
  assert.equal(bigger.spans.length % 9, 0)
  let drawn = 0
  for (let i = 1; i < bigger.spans.length; i += 9) drawn += bigger.spans[i]
  assert.equal(drawn, (400 + 144 + 900) * 6)
})
test('the looks: the usual light, light off, flat, showroom, and the film look with its three parts', async () => {
  const flags = () => renderer.light().flags & ~LOOK.EDGES, line = async (l) => (await call('command', { line: l }), await wait(), flags())
  const all = LOOK.SHADOW | LOOK.CORNERS | LOOK.BLOOM
  await call('command', { line: '/new' })
  await call('add_box', { name: 'lit', size: [1, 1, 1], at: [0, 0.5, 0], color: '#c05030' })
  await wait()
  assert.equal(flags(), 0)
  assert.equal(await line('/light'), LOOK.DARK)
  assert.equal(page.api.sky, '#000000')
  assert.equal(await line('/flat'), LOOK.FLAT) // (and the light is on again)
  assert.equal(await line('/showroom'), LOOK.SHOWROOM)
  assert.equal(await line('/showroom'), 0)
  assert.equal(await line('/film'), all)
  assert.equal(await line('/bloom'), LOOK.SHADOW | LOOK.CORNERS)
  assert.equal(await line('/film'), 0)
  assert.equal(await line('/corners'), LOOK.CORNERS)
  const { saved } = await call('save', { name: 'look' })
  assert.equal(await line('/flat'), LOOK.FLAT)
  await call('open', { path: saved })
  await wait()
  assert.equal(flags(), LOOK.CORNERS)
  await line('/corners')
})
test('edges are smoothed as in Spider-Paint: by the material\'s soft', () => {
  // two faces that meet at 30 degrees, their shared points written twice
  const s = Math.sin(Math.PI / 6), c = Math.cos(Math.PI / 6), m = { positions: [[0, 0, 0], [0, 0, 1], [-1, 0, 1], [-1, 0, 0], [0, 0, 0], [0, 0, 1], [c, -s, 1], [c, -s, 0]], faces: [{ v: [0, 3, 2, 1], mat: 'm' }, { v: [4, 5, 6, 7], mat: 'm' }] }
  const normals = (soft, round) => { const f = new Float32Array(compile(m, { center: [0, 0, 0], size: 2 }, { m: { color: '#ffffff', soft } }, 40, round).bytes.buffer); return new Set(Array.from({ length: f.length / 8 }, (_, i) => f[i * 8 + 3].toFixed(3))).size }
  assert.equal(normals(undefined), 2)
  assert.equal(normals(0), 2)
  assert.equal(normals(0.5), 3)
})
test('the ray visits every face it could meet, and few others', () => {
  const m = sheet(40), seen = []
  near(m, [10.5, 50, 20.5], [0, -1, 0], (f, i) => seen.push(i))
  assert.ok(seen.includes(20 * 40 + 10))
  assert.ok(seen.length < 200, `${seen.length}`)
  assert.deepEqual(seen, [...seen].sort((a, b) => a - b))
})
test('an event that fails is reported and the next one still arrives', () => {
  const at = painter.at, log = console.error, before = globalThis.__domErrors.length
  painter.at = () => { throw Error('broken') }
  console.error = () => {}
  page.input([[1, 300, 300, 0, 0]])
  painter.at = at
  console.error = log
  page.input([[1, 310, 320, 0, 0]])
  assert.equal(globalThis.__domErrors.splice(before).length, 1)
  assert.deepEqual([page.mouse.x, page.mouse.y], [310, 320])
})
test('/render hands over what is on screen, with the window\'s camera', async () => {
  const { drawn, lens, asked, photograph } = await import('../editor/photo.mjs')
  assert.deepEqual(asked('my car 1920 256'), { name: 'my car', width: 1920, samples: 256 })
  assert.deepEqual(asked('car 2'), { name: 'car', width: 2 })
  assert.deepEqual(asked('800'), { name: '', width: 800 })
  assert.deepEqual(asked(''), { name: '' })
  assert.deepEqual(asked('car 800 --sun -3 70 --light 0.5 --worn 0.4 --raw'), { name: 'car', width: 800, sun: [-3, 70], light: 0.5, worn: 0.4, raw: true })
  assert.deepEqual(asked('--hdri ~/some place.hdr --turn 90'), { name: '', hdri: '~/some place.hdr', turn: 90 })
  assert.throws(() => asked('car --sun 3'), /--sun/)
  const face = { positions: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [{ v: [0, 1, 2], mat: 'tin' }] }
  const [tin] = drawn({ palette: { tin: { color: '#888888', metal: 1, wear: 0.7, dust: 0, ior: 1.4 } }, parts: [face] }).palette
  assert.deepEqual([tin.wear, tin.dust, tin.ior, 'scratch' in tin], [0.7, 0, 1.4, false])
  assert.throws(() => asked('car --moon'), /--moon/)
  const scene = drawn({ palette: { lamp: { color: '#ff8800', emit: 3 } }, parts: [{ positions: [[0, 0, 0], [2, 0, 0], [2, 2, 0], [1, 0.5, 0], [0, 2, 0]], faces: [{ v: [0, 1, 2, 3, 4], mat: 'lamp' }, { v: [0, 1, 2], color: '#112233' }] }] })
  const [{ mesh }] = scene.objects
  assert.deepEqual(mesh.faceMats, [0, 3, 1, 1])
  assert.equal(mesh.faces.length, 4)
  assert.deepEqual(scene.palette.map((p) => [p.color, p.emit]), [['#ff8800', 3], ['#112233', 0]])
  assert.deepEqual(lens({ eye: [1, 2, 3], f: [0, 0, -1], k: 800 }, 1600, 900).map((x) => Math.round(x)), [1, 2, 3, 1, 2, 2, 90])
  await assert.rejects(photograph({ page, renderer, width: 4 }), /width/)
  await assert.rejects(photograph({ page, renderer, sun: [95, 0] }), /height/)
  await assert.rejects(photograph({ page, renderer, hdri: '/nowhere.hdr' }), /no such file/)
  assert.ok((await live.tools()).some((t) => t.name === 'photo'))
})
test('/preview: the program\'s answers are cut out of its output, however it arrives', async () => {
  const { answers } = await import('../editor/viewport.mjs')
  const all = Buffer.concat([Buffer.from('picture 2 1 0\n'), Buffer.from([10, 2, 3, 4, 10, 6]), Buffer.from('step 2\npicture 1 1 2\n'), Buffer.from([7, 8, 9])])
  for (const size of [1, 5, 100]) {
    const held = {}, got = []
    for (let i = 0; i < all.length; i += size) got.push(...[...answers(held, all.subarray(i, i + size))].map((a) => (a.rgb ? [a.width, a.height, a.step, ...a.rgb] : a.step)))
    assert.deepEqual(got, [[2, 1, 0, 10, 2, 3, 4, 10, 6], 2, [1, 1, 2, 7, 8, 9]])
  }
})
test('/preview draws the view, lets go when the view changes, and starts anew', async () => {
  const { Viewport } = await import('../editor/viewport.mjs')
  const face = { positions: [[-1, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [{ v: [0, 1, 2], color: '#cc4422' }] }
  const camera = { eye: [0, 0.5, 3], r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, -1], k: 60 }, seen = { last: { camera }, parts: [face], palette: {} }
  const view = new Viewport((e) => assert.fail(e.message)), stage = [0, 0, 64, 40]
  const until = async (ok) => { for (let i = 0; i < 400 && !ok(); i++) (view.tick(seen, stage), await wait(20)); assert.ok(ok()) }
  assert.throws(() => view.start({ samples: 0 }), /paths/)
  view.start({ samples: 4 })
  await until(() => view.done >= 1)
  const [w, h] = new Int32Array(new Uint8Array(view.news).buffer, 0, 2)
  assert.deepEqual([w, h, view.news.length], [64, 40, 8 + 64 * 40 * 3])
  const at = 8 + (20 * 64 + 32) * 3
  assert.ok(view.news[at] > view.news[at + 2] * 1.5, 'the face is in the middle, red')
  seen.last = { camera: { ...camera, eye: [0, 0.5, 4] } }
  view.tick(seen, stage)
  assert.deepEqual([view.shown, view.news, view.done], [false, null, 0])
  await until(() => view.shown)
  view.close()
})
test('the help opens with this program, and keys scroll it', async () => {
  await escape()
  assert.equal(page.free, true) // (Esc is /preview's)
  await press('?', 56, 1)
  await wait(200)
  assert.equal(page.free, false)
  const help = document.getElementById('helpPanel')
  assert.equal(document.querySelector('#helpDoc h1').textContent, 'bloo3D-ray')
  assert.ok(document.querySelector('#helpDoc .brand svg'))
  await press(' ', 44)
  assert.ok(help.scrollTop > 100, `${help.scrollTop}`)
  await press('g', 10)
  assert.equal(help.scrollTop, 0)
  await escape()
  assert.equal(help.hidden, true)
})
const mid = (o) => o.mesh.positions.reduce(([lo, hi], p) => [lo.map((v, i) => Math.min(v, p[i])), hi.map((v, i) => Math.max(v, p[i]))], [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]]).reduce((a, b) => a.map((v, i) => (v + b[i]) / 2))
const words = (name) => page.api.scene.objects.find((o) => o.name === name)
test('/text puts words down, the box takes them, Shift+Enter breaks the line', async () => {
  const before = page.api.state.objects
  await call('command', { line: '/text Árvíz' })
  assert.equal(page.api.state.objects, before + 1)
  const made = page.api.scene.objects.at(-1)
  assert.equal(made.text, 'Árvíz')
  await call('command', { line: '/text' })
  const field = document.getElementById('textBox')
  assert.ok(!field.hidden && page.field() === field)
  for (const c of 'Hé') await send([[5, 97, 4, 0, 0], [7, ...Buffer.from(c)]], [6, 97, 4, 0, 0])
  await wait()
  assert.ok(painter.rects.get(field)?.width > 100)
  await send([5, 13, 40, 1, 0], [6, 13, 40, 1, 0])
  await press('B', 5, 1)
  await send([5, 13, 40, 0, 0], [6, 13, 40, 0, 0])
  assert.ok(field.hidden)
  assert.equal(page.api.scene.objects.at(-1).text, 'Hé\nB')
  // N N opens it too, Esc makes nothing
  const count = page.api.state.objects
  await press('n', 17), await press('n', 17), await wait()
  assert.ok(!field.hidden)
  await escape()
  assert.ok(field.hidden)
  assert.equal(page.api.state.objects, count)
  await call('remove', { name: page.api.scene.objects.at(-1).name })
  await call('remove', { name: made.name })
})
test('the text tool: place, size, other words, and the words go with the letters', async () => {
  const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-3, `${a} ~ ${b}`))
  const made = await call('text', { words: 'ONE\nTWO THREE', at: [3, 5, -2], height: 0.5, color: '#dc1f3a', name: 'title' })
  assert.equal(made.name, 'title')
  near(mid(words('title')).slice(0, 2), [3, 5])
  assert.ok(words('title').mesh.positions.every((p) => p[2] > -2.001))
  await call('transform', { name: 'title', rotate_y: 90, scale: [2, 2, 2], move: [0, 1, 0] })
  const turned = mid(words('title')), frame = words('title').textFrame
  assert.ok(Math.abs(frame.height - 1) < 1e-6)
  near(frame.normal, [1, 0, 0])
  await call('text', { words: 'FOUR', name: 'title' })
  assert.equal(words('title').text, 'FOUR')
  near(mid(words('title')).slice(1), turned.slice(1)) // (the same middle, still facing +x)
  assert.equal(words('title').mesh.positions.length > 0 && words('title').textFrame.height.toFixed(3), '1.000')
  await call('transform', { name: 'title', scale: [1, 3, 1] })
  assert.equal(words('title').text, undefined) // (stretched letters are a mesh)
  await call('add_box', { name: 'plain', size: [1, 1, 1], at: [9, 0, 0], color: '#808080' })
  await assert.rejects(call('text', { words: 'x', name: 'plain' }), /not a text/)
  await assert.rejects(call('text', { words: '€€' }), /no letters/)
  await assert.rejects(call('text', { words: 'x', material: 'nothing' }), /no material/)
  await call('remove', { name: 'title' }), await call('remove', { name: 'plain' })
})
test('a person in words stands in the scene, is dressed again, and leaves', async () => {
  const had = (await call('list')).objects.length
  const made = await call('add_character', { name: 'guard', class: 'burly bomber-olive jeans pose-crossed', at: [3, 0, 0] })
  assert.ok(made.members.length > 10 && made.height > 1.7)
  assert.equal(page.api.state.objects, had + made.members.length)
  const again = await call('add_character', { name: 'guard', class: 'burly hoodie-red-600 pose-stand', at: [3, 0, 0], replace: true })
  assert.match(again.class, /hoodie/)
  assert.equal(page.api.state.objects, had + again.members.length)
  assert.match(JSON.stringify(await call('character_words', { topic: 'pose' })), /crossed/)
  await call('remove', { name: 'guard' })
  assert.equal(page.api.state.objects, had)
})
const click = async (el) => {
  const r = painter.rects.get(el)
  const [x, y] = [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]
  assert.ok(painter.at(x, y) === el, `${el.id || el.localName} is under the pointer`)
  await send([1, x, y, 0, 0], [2, x, y, 0, 1, 1], [3, x, y, 0, 1, 1])
}
test('/characters: a person from the lists or in words, turned, placed and taken back', async () => {
  const $ = (id) => document.getElementById(id), panel = $('charPanel'), words = $('charWords'), had = page.api.state.objects
  await call('command', { line: '/characters' })
  for (let i = 0; i < 100 && !painter.rects.has($('charControls').querySelector('select')); i++) await wait(30)
  assert.ok(!panel.hidden && page.stage()[2] < page.width)
  const drawn = $('charView').querySelector('canvas').preview
  assert.ok(drawn.triangles.length > 300)
  // a list opens under its box; a choice changes the words
  const hair = $('charControls').querySelector('[data-key=hair]')
  const see = async (el) => { const r = painter.rects.get(el); if (r.y > 600) ((panel.scrollTop += r.y - 400), await wait()) }
  await see(hair)
  await click(hair)
  assert.ok(page.list === hair)
  const other = hair.options.find((o) => o.value === 'mohawk')
  hair.scrollTop = hair.options.indexOf(other) * 24
  await wait()
  await click(other)
  assert.ok(page.list === null)
  assert.match(words.value, /mohawk/)
  // Escape and a press elsewhere only close it
  await click(hair)
  await escape()
  assert.ok(page.list === null && !panel.hidden)
  // turned by dragging
  panel.scrollTop = 0
  await wait()
  const before = drawn.triangles, r = painter.rects.get($('charView')), at = [Math.round(r.x + 100), Math.round(r.y + 80)]
  await drag(at, [at[0] + 60, at[1]])
  assert.ok(drawn.triangles !== before)
  // typed words, a wrong one said
  await click(words)
  page.all = words
  page.input([[7, ...Buffer.from('woman dress-red-600 pose-stand')]])
  await wait()
  assert.equal($('charNote').textContent, '')
  page.input([[7, ...Buffer.from(' nonsense-word')]])
  await wait()
  assert.notEqual($('charNote').textContent, '')
  page.all = words
  page.input([[7, ...Buffer.from('woman dress-red-600 pose-stand')]])
  await wait()
  // placed: it floats, Enter keeps it, U takes it back; the same command closes the panel
  await click($('charPlace'))
  await send([5, 13, 40, 0, 0], [6, 13, 40, 0, 0])
  await wait()
  assert.ok(page.api.state.objects > had + 10)
  const made = page.api.scene.objects.find((o) => o.figure)
  assert.ok(/dress/.test(made.figure.class) && /red-600|dc2626/.test(made.figure.class), made.figure.class)
  await call('command', { line: '/characters' })
  assert.ok(panel.hidden && page.stage()[2] === page.width)
  await press('u', 24) // (where it was put)
  await press('u', 24) // (the person)
  assert.equal(page.api.state.objects, had)
  assert.equal(globalThis.__domErrors.length, 0, String(globalThis.__domErrors[0]?.stack))
})
test('/quit asks the window to close', async () => {
  let left = 0
  page.api.quit = () => void left++
  await call('command', { line: '/quit' })
  assert.equal(left, 1)
})
test('the left-out parts are not offered', async () => {
  const names = (await live.tools()).map((t) => t.name)
  for (const gone of ['style_character', 'sketch', 'set_screen', 'view_sky', 'export', 'import']) assert.ok(!names.includes(gone), gone)
  for (const line of ['/import x', '/char', '/proc rust', '/vr', '/daily']) await assert.rejects(call('command', { line }), /no such command/, line)
})
test('the Enter box takes typed text', async () => {
  await send([5, 13, 40, 0, 0], [6, 13, 40, 0, 0])
  assert.equal(document.activeElement.id, 'findInput')
  for (const c of 'árvíz') await send([[5, 97, 4, 0, 0], [7, ...Buffer.from(c)]], [6, 97, 4, 0, 0])
  assert.equal(document.getElementById('findInput').value, 'árvíz')
  await escape()
  await escape()
  assert.equal(codeOf(100), 'IntlBackslash')
})
test('a boolean leaves quads and a closed solid, one after the other', async () => {
  const mesh = async (name) => { const m = await call('get_mesh', { name }); return m.mesh ?? m }
  const corners = async (name) => (await mesh(name)).faces.map((f) => (f.v ?? f).length)
  await call('add_box', { name: 'wall', size: [4, 1, 4], at: [30, 0, 0] })
  await call('add_box', { name: 'window', size: [1, 3, 1], at: [30, 0, 0] })
  const wall = await call('boolean', { a: 'wall', b: 'window', op: 'subtract', name: 'framed' })
  assert.ok(wall.closed && wall.ok)
  assert.deepEqual(await corners('framed'), Array(16).fill(4)) // (four round the hole above and below, four sides, four in the hole)
  const ring = (r, n) => Array.from({ length: n }, (_, i) => [30 + 1.2 + r * Math.cos((i / n) * 2 * Math.PI), 1.2 + r * Math.sin((i / n) * 2 * Math.PI)])
  await call('add_extrusion', { name: 'drill', polygon: ring(0.4, 24), y: -2, height: 4 })
  const drilled = await call('boolean', { a: 'framed', b: 'drill', op: 'subtract', name: 'drilled' })
  assert.ok(drilled.closed && drilled.ok)
  assert.ok((await corners('drilled')).every((n) => n === 4))
  await call('delete', { name: 'drilled' }).catch(() => {})
})
