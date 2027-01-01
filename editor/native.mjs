// The Spider-Paint editor in the native window: Node runs the page's own code, Blood and C draw.
//   node editor/native.mjs [scene.3draft]     the editor
//   node editor/native.mjs --mcp [scene]      an MCP server (stdio) on the open editor, or a new one
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { deflateSync, crc32 } from 'node:zlib'
import { readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
if (args[0] === '--mcp') {
  const { proxy } = await import('./live.mjs')
  await proxy(args[1] && resolve(args[1]))
  process.exit(0)
}

const { Painter, marks, page: drawPage, progress, fade } = await import('./paint.mjs')
const { Renderer } = await import('./scene.mjs')
const { Page } = await import('./page.mjs')
const { listen } = await import('./live.mjs')
const { photograph, asked, working } = await import('./photo.mjs')
const { Viewport } = await import('./viewport.mjs')

const raw = join(tmpdir(), `bloo3d-${process.pid}.rgb`)
const win = spawn(process.env.BLOO3D_BINARY || fileURLToPath(new URL('../bloo3d-ray', import.meta.url)), ['--paint'], {
  stdio: ['pipe', 'pipe', 'inherit'],
  env: { ...process.env, BLOO3D_CAPTURE: raw, BLOO3D_SCREEN: raw },
})
win.stdin.on('error', (err) => {
  if (err.code !== 'EPIPE') throw err
})
const leave = (code) => {
  live?.close()
  process.exit(code ?? 1)
}
win.on('error', (err) => (console.error(`${err.message} (build it with: node native/build.mjs)`), process.exit(1)))
win.on('exit', leave)

const painter = new Painter(), renderer = new Renderer(), page = new Page()
const view = new Viewport((e) => page.api.toast('err', `preview: ${e.message}`))
let live = null, shots = [], waiting = null, quiet = 0
const ready = page.open(painter, renderer).then(async () => {
  if (args[0]) await page.openFile(resolve(args[0]))
  while (!page.api.idle) await new Promise((r) => setTimeout(r, 30))
  page.keep()
  page.api.preview = (text) => {
    if (view.on && !text?.trim()) return void view.stop()
    try {
      const { name, width, ...wish } = asked(text)
      if (name || (width && wish.samples)) throw Error('/preview takes the paths a pixel, then the light: /preview 128 --sun 30 70')
      view.start(width ? { ...wish, samples: width } : wish)
    } catch (e) { page.api.toast('err', `preview: ${e.message}`) }
  }
  page.api.photo = (text) => {
    let wish
    // (the light of the picture on screen, when none is named)
    try { wish = asked(text); if (view.on && !/\s--/.test(` ${text}`)) wish = { ...view.wish, ...wish } } catch (e) { return page.api.toast('err', `render: ${e.message}`) }
    photograph({ page, renderer, ...wish }).then((p) => page.api.toast('ok', `Downloads / ${p.file} (${p.seconds} s)`), (e) => page.api.toast('err', `render: ${e.message}`))
    return 'rendering: go on working, a note comes when it is in Downloads'
  }
  page.api.quit = () => void (page.leaving = true)
  live = await listen({ page, renderer, shot })
})
ready.catch((err) => (console.error(err.message), win.kill(), process.exit(1)))

export function png(w, h, rgb) {
  // rows arrive bottom first
  const rows = Buffer.alloc(h * (w * 3 + 1))
  for (let y = 0; y < h; y++) rgb.copy(rows, y * (w * 3 + 1) + 1, (h - 1 - y) * w * 3, (h - y) * w * 3)
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w)
  head.writeUInt32BE(h, 4)
  head.set([8, 2], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}
// A PNG of the window: the picture alone, or (screen) with everything drawn over it.
function shot(screen = false) {
  return new Promise((done, fail) => shots.push({ screen, done, fail }))
}
async function finish({ done, fail }) {
  try {
    const data = await readFile(raw), end = data.indexOf(10), [w, h] = data.subarray(0, end).toString().split(' ').map(Number)
    await rm(raw, { force: true })
    done(png(w, h, data.subarray(end + 1)))
  } catch (err) {
    fail(err)
  }
}

const head = Buffer.alloc(136)
const i32 = new Int32Array(head.buffer, head.byteOffset, 8), f32 = new Float32Array(head.buffer, head.byteOffset + 32, 26)
const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
for await (const line of createInterface({ input: win.stdout })) {
  let said
  try {
    said = JSON.parse(line)
  } catch {
    break // (the window closed in the middle of its line; its exit ends the program)
  }
  const [w, h, dpr, ...events] = said
  if (events.some((e) => e[0] === 9) && waiting) {
    const s = waiting
    waiting = null
    await finish(s)
  }
  page.size(Math.max(1, w), Math.max(1, h))
  // Esc takes the preview away, when nothing else waits for it
  if (view.on && page.free) {
    const at = events.findIndex((e) => e[0] === 5 && e[2] === 41)
    if (at >= 0) (events.splice(at, 1), view.stop())
  }
  if (page.api) page.input(events)
  const before = renderer.drawn
  page.tick()
  painter.begin(page.width, page.height, dpr)
  const stage = page.api ? page.stage() : [0, 0, page.width, page.height]
  if (page.api) view.tick(renderer, stage)
  if (page.api) {
    const last = renderer.last
    if (last && !view.shown) marks(painter, last.marks, last.camera, (stage[2] - last.size) / 2, (stage[3] - last.size) / 2, '#2fb8c0')
    drawPage(painter, document, { scroll: page.scroll, focus: page.field(), list: page.list, caret: performance.now() % 1000 < 550 })
    if (view.on) progress(painter, stage[2], view.shown, view.done)
    else if (working()) progress(painter, stage[2], true, null)
  }
  const light = renderer.light()
  let flags = light.flags | (view.shown ? 4096 : 0)
  if (!waiting && shots.length) ((waiting = shots.shift()), (flags |= waiting.screen ? 16 : 8))
  // nothing going on: a slower beat, until the window has something to say
  quiet = events.length || renderer.mesh || renderer.drawn !== before || shots.length || waiting || page.leaving || (view.on && view.done < 1) || working() ? 0 : quiet + 1
  if (quiet > 90) flags |= 32
  // the window wants to close: at once, or after asking when something would be lost
  if (page.leaving || events.some((e) => e[0] === 11)) flags |= page.unsaved ? 64 : 4
  page.leaving = false
  const picture = view.news ? [{ at: -2, bytes: view.news }] : []
  view.news = null
  const { mesh, lines } = renderer, batches = Int32Array.from(painter.batches.slice(0, 512).flat()), orders = Int32Array.from(painter.orders)
  renderer.mesh = renderer.lines = null
  const hud = Buffer.from(painter.grow, 0, painter.verts * 20)
  i32.set([mesh?.size ?? -1, (mesh?.patches.length ?? 0) + 1 + picture.length, lines ? lines.byteLength : -1, orders.byteLength, batches.byteLength, hud.length, flags, page.api ? page.cursor() : 0])
  const cam = renderer.camera(stage) ?? { eye: [0, 0, 4], right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1], lens: [0.5, 0.5] }
  // (only the showroom has a floor of its own, when no background colour is chosen)
  const sky = page.api?.sky, back = light.flags & 2048 || !renderer.last?.background ? (sky ? fade(sky, 1).slice(0, 3).map((c) => c / 255) : null) : renderer.last.background
  f32.set([...cam.eye, ...cam.right, ...cam.up, ...cam.forward, ...cam.lens, ...stage, renderer.ground, 1, 1e-5, ...(back ? [...back, 1] : [0, 0, 0, 0])])
  head.writeInt32LE(mesh ? mesh.spans.length / 9 : -1, 132)
  if (win.stdin.writableEnded) break
  win.stdin.cork()
  win.stdin.write(Buffer.from(head))
  // (the light goes as a patch at -1, a finished picture at -2: the head keeps its length, which 3draft-nexus counts with)
  for (const { at, bytes: data } of [{ at: -1, bytes: light.floats }, ...picture, ...(mesh?.patches ?? [])]) {
    win.stdin.write(bytes(Int32Array.of(at, data.byteLength)))
    win.stdin.write(bytes(data))
  }
  if (mesh) win.stdin.write(bytes(mesh.spans))
  if (lines) win.stdin.write(bytes(lines))
  win.stdin.write(bytes(orders))
  win.stdin.write(bytes(batches))
  win.stdin.write(Buffer.from(hud)) // (a copy: the painter reuses its memory)
  win.stdin.uncork()
}
