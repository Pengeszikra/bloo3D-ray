// MCP for the open editor. The window listens on a socket in ~/.bloo3d-ray; `--mcp` joins a client's
// stdio to it, and opens a window first when there is none. One JSON-RPC message per line.
import { connect, createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { chmodSync, mkdirSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { basename, join } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

const home = process.env.BLOO3D_HOME || join(homedir(), '.bloo3d-ray')
const address = join(home, 'live.sock')
const reach = () => new Promise((done) => {
  const s = connect(address)
  s.once('connect', () => done(s))
  s.once('error', () => done(null))
})

export async function proxy(path) {
  let socket = await reach()
  if (!socket) {
    spawn(process.execPath, [fileURLToPath(new URL('./native.mjs', import.meta.url)), ...(path ? [path] : [])], { detached: true, stdio: 'ignore' }).unref()
    for (let i = 0; !socket && i < 120; i++) (await new Promise((r) => setTimeout(r, 250)), (socket = await reach()))
    if (!socket) throw Error('The editor window did not open')
  } else if (path) console.error(`Bloo3D-Ray is already open: joined it, ${path} was not loaded (use the open tool)`)
  process.stdin.pipe(socket)
  socket.pipe(process.stdout)
  await new Promise((done) => socket.once('close', done))
}

// ---- the tools
// (style_character needs the instances a model step does not keep here: add_character with replace: true does its work)
const MODEL = 'add_box add_extrusion add_mesh transform instance place_on group ungroup get_mesh extrude_face move_vertices boolean recolor material thicken crease curve_edges bake_thickness remove clear list inspect sense sensing add_character character_words'.split(' ')
const schema = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
const string = (description) => ({ type: 'string', description })
const vector = (description) => ({ type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description })
const OWN = [
  ['state', 'What the open window shows now: scene name, object and face counts, the target, the origin, the selection, the camera, the last note.', schema(), true],
  ['command', 'Run one command of the Enter box, as the user would type it: /load NAME, /new, /fit, /bg sky, /fog 2k, /mat NAME, /go PLACE ...', schema({ line: string('the command') }, ['line'])],
  ['camera', 'Put the camera at `eye`, looking by `yaw` and `pitch` (degrees; 0, 0 looks along -z, positive yaw turns right, positive pitch looks down), or along `look_at`.', schema({ eye: vector('where the camera stands'), look_at: vector('the point it looks at'), yaw: { type: 'number' }, pitch: { type: 'number' } }, ['eye'])],
  ['render', 'A PNG of the view. With hud: true the whole window as the user sees it.', schema({ hud: { type: 'boolean' } }), true],
  ['photo', 'Render the view realistically with the path tracer (light between surfaces, glowing materials as lamps, soft shadows) and write it to Downloads as a PNG. Takes from seconds to minutes; answers when it is done.', schema({ name: string('the file name, without extension'), width: { type: 'integer', minimum: 16, maximum: 8192, description: '16:9 picture, 1280 unless given' }, samples: { type: 'integer', minimum: 1, maximum: 65536, description: 'light paths a pixel, 64 unless given: 4 times as many halve the noise' }, light: { type: 'number', minimum: 0, maximum: 100, description: 'the strength of the studio light, 1 unless given; near 0 only what glows gives light' }, sun: { type: 'object', description: 'open sky in place of the studio', properties: { height: { type: 'number', minimum: -5, maximum: 90, description: 'degrees above the horizon: 3 is sunset, -4 dusk' }, direction: { type: 'number', description: 'degrees, 0 is +z, 90 is +x' } }, required: ['height'], additionalProperties: false }, hdri: string('absolute path of a Radiance .hdr picture all round, in place of the studio'), turn: { type: 'number', description: 'degrees to turn the hdri picture' }, worn: { type: 'number', minimum: 0, maximum: 1, description: 'how used things look: bare metal edges, scratches, dust; 0 (new) unless given. A material can say it itself with wear, scratch and dust' }, raw: { type: 'boolean', description: 'without the denoiser' } })],
  ['text', 'Put words down as a model of solid block letters (capitals, digits, Hungarian accents, . , : ! ? - _ + / and the apostrophe; a line break starts a new, centred line). They face along `normal` (0, 0, 1 unless given: read from +z). With the name of a text that is there, that one changes: what is not given stays.', schema({ words: string('what it says'), at: vector('the middle of the words'), height: { type: 'number', exclusiveMinimum: 0, description: 'letter height in metres, 1 unless given; the letters are a fifth of it deep' }, normal: vector('the direction they are read from'), up: vector('the way up; the sky unless given'), material: string('a material of the scene; the chosen one unless given'), color: string('#rrggbb, in place of a material'), name: string('the name of the model') }, ['words'])],
  ['area', 'Load a real place (terrain, roads and buildings from OpenStreetMap and Copernicus DEM) into the scene, in metres. The place name goes to those services.', schema({ place: string('the place, and optionally its size, as after /area') }, ['place'])],
  ['open', 'Open a .3draft file in place of the current scene. Unsaved changes are lost unless undone.', schema({ path: string('an absolute path') }, ['path'])],
  ['save', 'Save the scene as the /save command does: into Downloads as NAME.3draft, and into the /load list.', schema({ name: string('the name, without extension') })],
].map(([name, description, inputSchema, readOnlyHint]) => ({ name, description, inputSchema, ...(readOnlyHint ? { annotations: { readOnlyHint } } : {}) }))

export function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}
// What a modelling step changed: the objects to take out, and those to put in.
export function difference(before, after) {
  const old = new Map(before.objects.map((o) => [o.name, o])), now = new Set(after.objects.map((o) => o.name))
  const counts = new Map()
  for (const o of before.objects) counts.set(o.name, (counts.get(o.name) ?? 0) + 1)
  const put = after.objects.filter((o) => !old.has(o.name) || !same(old.get(o.name).mesh, o.mesh) || (old.get(o.name).group ?? '') !== (o.group ?? '') || !same(old.get(o.name).figure, o.figure)).map(({ name, mesh, group, figure }) => ({ name, mesh, group, figure }))
  const remove = [...old.keys()].filter((n) => !now.has(n))
  const twice = [...remove, ...put.map((o) => o.name)].find((n) => counts.get(n) > 1)
  if (twice) throw Error(`two objects are named "${twice}": rename one first`)
  return { put, remove }
}

export class Live {
  constructor({ page, renderer, shot }) {
    Object.assign(this, { page, renderer, shot, tail: Promise.resolve() })
  }
  get api() {
    return this.page.api
  }
  async idle() {
    for (let i = 0; i < 600; i++) {
      if (this.api.idle && !this.page.mouse.buttons) return
      await new Promise((r) => setTimeout(r, 50))
    }
    throw Error('the editor is busy')
  }
  async tools() {
    this.make ??= (await import('./spider/mcp/scene.js')).createScene
    const model = this.make().list().filter((t) => MODEL.includes(t.name))
    return [...OWN, ...model]
  }
  // A command, as from the Enter box; what it says in red is an error here.
  async run(line) {
    document.getElementById('cmdToast')?.remove()
    await this.api.command(line)
    await this.idle()
    const said = document.getElementById('cmdToast')
    if (said?.className === 'err') throw Error(said.textContent)
    return { ...this.api.state, ...(said ? { said: said.textContent } : {}) }
  }
  async call(name, a = {}) {
    if (!(await this.tools()).some((t) => t.name === name)) throw Error(`unknown tool "${name}"`)
    await this.idle()
    const need = (k, type = 'string') => { if (typeof a[k] !== type || a[k] === '') throw Error(`${k} is required`); return a[k] }
    if (name === 'state') return this.api.state
    if (name === 'command') return this.run(need('line'))
    if (name === 'area') return this.run(`/area ${need('place')}`)
    if (name === 'open') {
      const data = JSON.parse(await readFile(need('path'), 'utf8'))
      if (!Array.isArray(data?.objects)) throw Error('this is not a scene file')
      this.api.name = data.name ?? basename(a.path).replace(/\.(3draft|json)$/i, '')
      await this.api.load(data, true)
      return (await this.idle(), this.api.state)
    }
    if (name === 'save') {
      if (a.name !== undefined) this.api.name = need('name')
      this.page.saving = null
      await this.api.command('/save')
      const path = await this.page.saving
      return path ? { saved: path } : { note: this.api.state.note }
    }
    if (name === 'camera') {
      const ok = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
      if (!ok(a.eye) || (a.look_at !== undefined && !ok(a.look_at))) throw Error('eye and look_at are [x, y, z]')
      let yaw = a.yaw ?? 0, pitch = a.pitch ?? 0
      if (a.look_at) {
        const [x, y, z] = a.look_at.map((v, i) => v - a.eye[i])
        ;((yaw = (Math.atan2(x, -z) * 180) / Math.PI), (pitch = (Math.atan2(-y, Math.hypot(x, z)) * 180) / Math.PI))
      }
      this.api.camera({ eye: a.eye, yaw, pitch })
      return this.api.state
    }
    if (name === 'text') {
      const point = (k) => { if (a[k] !== undefined && !(Array.isArray(a[k]) && a[k].length === 3 && a[k].every(Number.isFinite))) throw Error(`${k} is [x, y, z]`) }
      ;['at', 'normal', 'up'].forEach(point)
      if (!need('words').trim() || a.words.length > 400) throw Error('words: 1 to 400 characters')
      if (a.height !== undefined && !(a.height > 0 && a.height < Infinity)) throw Error('height is more than 0')
      if (a.color !== undefined && !/^#[0-9a-f]{6}$/i.test(a.color)) throw Error('color is #rrggbb')
      if (a.name !== undefined) need('name')
      return this.api.text(a)
    }
    if (name === 'photo') {
      const { photograph } = await import('./photo.mjs')
      return photograph({ page: this.page, renderer: this.renderer, name: a.name, width: a.width, samples: a.samples, light: a.light, sun: a.sun && [a.sun.height, a.sun.direction ?? 0], hdri: a.hdri, turn: a.turn, worn: a.worn, raw: a.raw })
    }
    if (name === 'render') {
      const seen = this.renderer.drawn
      this.api.redraw()
      for (let i = 0; i < 40 && this.renderer.drawn === seen; i++) await new Promise((r) => setTimeout(r, 25))
      return { image: await this.shot(a.hud === true) }
    }
    // a modelling step: on a copy of the scene, then what it changed goes into the window as one undo step
    const scene = this.make(), start = { ...JSON.parse(JSON.stringify(this.api.scene)), palette: this.api.palette }
    const loaded = scene.call('import', { json: JSON.stringify(start) })
    if (loaded.isError) throw Error(loaded.text)
    const before = scene.data(), step = scene.call(name, a)
    if (step.isError) throw Error(step.text)
    const after = scene.data(), { put, remove } = difference(before, after)
    const used = new Set(put.flatMap((o) => [...o.mesh.faces, ...(o.mesh.edges ?? []), ...(o.mesh.points ?? [])].map((f) => f.mat)))
    const palette = (after.palette ?? []).filter((m) => used.has(m.name) && !same(m, (before.palette ?? []).find((x) => x.name === m.name)))
    if (name === 'material') {
      const { faces: _f, ...m } = JSON.parse(step.text)
      if (!palette.some((x) => x.name === m.name)) palette.push(m)
    }
    if (put.length || remove.length || palette.length) this.api.change({ put, remove, palette })
    return step.text
  }
  // One JSON-RPC message; null when it wants no answer.
  async rpc({ method, params = {}, id }) {
    if (id === undefined) return null
    const answer = (result) => ({ jsonrpc: '2.0', id, result })
    if (method === 'initialize')
      return answer({
        protocolVersion: ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'].includes(params.protocolVersion) ? params.protocolVersion : '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'bloo3d-ray', version: '1.0.0' },
        instructions: 'The live Bloo3D-Ray editor window. Units are metres, y is up. Every modelling step appears in the window at once and is one undo step there. Look with render after a few steps.',
      })
    if (method === 'ping') return answer({})
    if (method === 'tools/list') return answer({ tools: await this.tools() })
    if (method !== 'tools/call') return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Unknown method' } }
    try {
      const out = await this.call(params.name, params.arguments ?? {})
      return answer({ content: [out?.image ? { type: 'image', data: out.image.toString('base64'), mimeType: 'image/png' } : { type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out) }] })
    } catch (err) {
      return answer({ isError: true, content: [{ type: 'text', text: String(err?.message ?? err) }] })
    }
  }
  // Messages are answered one after the other, whoever sent them.
  queue(message) {
    return (this.tail = this.tail.then(() => this.rpc(message), () => this.rpc(message)))
  }
}

export async function listen(parts) {
  const live = new Live(parts)
  const other = await reach()
  if (other) return (other.destroy(), console.error('Another Bloo3D-Ray window has the MCP connection'), { live, close() {} })
  mkdirSync(home, { recursive: true, mode: 0o700 })
  rmSync(address, { force: true })
  const server = createServer(async (socket) => {
    socket.on('error', () => {})
    for await (const line of createInterface({ input: socket })) {
      let message
      try {
        message = JSON.parse(line)
        if (!message || typeof message !== 'object' || Array.isArray(message)) throw 0
      } catch {
        socket.write('{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}\n')
        continue
      }
      const out = await live.queue(message)
      if (out) socket.write(JSON.stringify(out) + '\n')
    }
  })
  await new Promise((done, fail) => server.once('error', fail).listen(address, done))
  chmodSync(address, 0o600)
  return { live, close() { server.close(); rmSync(address, { force: true }) } }
}
