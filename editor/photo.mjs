// /render: the scene as the window shows it (curves, walls and organic edges made), handed to the
// path tracer in Blood with the window's camera. The picture goes to Downloads.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cut } from './scene.mjs'
import { handOver } from './page.mjs'

const HEX = /^#[0-9a-f]{6}$/i
export const PROGRAM = fileURLToPath(new URL('../bloo3d-ray', import.meta.url))
const cap = (x, most) => Math.min(most, Math.max(0, Number.isFinite(x) ? x : 0))

// A version 3 scene of the parts on screen.
export function drawn({ parts, palette }) {
  const paints = new Map()
  const paint = (f) => {
    const m = palette?.[f.mat], name = m ? `m ${f.mat}` : `c ${f.color}`
    if (!paints.has(name)) paints.set(name, { name, color: [m?.color, f.color, '#aaaaaa'].find((c) => HEX.test(c)), metal: cap(m?.metal ?? 0, 1), rough: cap(m?.rough ?? 0.5, 1), alpha: cap(m?.alpha ?? 1, 1), emit: cap(m?.emit ?? 0, 16), ...Object.fromEntries(['ior', 'wear', 'scratch', 'dust'].filter((k) => Number.isFinite(m?.[k])).map((k) => [k, m[k]])) })
    return name
  }
  const objects = parts.map(({ positions, faces: polygons }) => {
    const faces = [], mats = [], faceMats = []
    for (const f of polygons) {
      if (f.v.length < 3 || f.v.some((i) => !positions[i])) continue
      const name = paint(f), cuts = cut(f.v, positions)
      let slot = mats.indexOf(name)
      if (slot < 0) slot = mats.push(name) - 1
      for (const t of cuts) faces.push(t.map((i) => f.v[i]))
      if (faceMats.at(-2) === slot) faceMats[faceMats.length - 1] += cuts.length
      else faceMats.push(slot, cuts.length)
    }
    return { mesh: { pos: positions.flat(), faces, mats, faceMats } }
  }).filter((o) => o.mesh.faces.length)
  return { format: '3draft-scene', version: 3, palette: [...paints.values()], objects }
}
// The window's camera for a picture (16:9, or of another shape) that holds all the window shows: eye, a point ahead, degrees across.
export function lens({ eye, f, k }, width, height, shape = 16 / 9) {
  const half = Math.max(width / 2, (height / 2) * shape) / k
  return [...eye, ...eye.map((x, i) => x + f[i]), Math.min(170, Math.max(1, (Math.atan(half) * 360) / Math.PI))]
}

let busy = null
process.on('exit', () => busy?.kill())
const number = (x, name, least, most) => {
  if (!(x >= least && x <= most)) throw Error(`${name} is ${least} to ${most}`)
  return String(x)
}
// What the program is told about the light, checked.
export function checked({ samples = 64, light = 1, sun, hdri, turn = 0, worn = 0, raw = false }) {
  number(samples, 'paths', 1, 65536)
  number(light, 'light', 0, 100)
  if (sun && hdri) throw Error('the sun or an hdri picture, not both')
  const sky = []
  if (sun) sky.push('--sun', number(sun[0], "the sun's height", -5, 90), number(sun[1], "the sun's direction", -3600, 3600))
  if (hdri) {
    const file = resolve(hdri.replace(/^~(?=\/)/, homedir()))
    if (!existsSync(file)) throw Error(`no such file: ${file}`)
    sky.push('--hdri', file, '--turn', number(turn, 'turn', -3600, 3600))
  }
  if (worn) sky.push('--worn', number(worn, 'worn', 0, 1))
  if (raw) sky.push('--raw')
  return ['--light', String(light), ...sky]
}
export const working = () => Boolean(busy)
export async function photograph({ page, renderer, name, width = 1280, samples = 64, ...rest }) {
  if (busy) throw Error('a picture is still being made')
  const sizes = [number(Math.round(width), 'width', 16, 8192), number(Math.round(samples), 'paths', 1, 65536)], lit = checked(rest)
  const scene = drawn(renderer)
  if (!scene.objects.length || !renderer.last) throw Error('nothing to render yet')
  const from = lens(renderer.last.camera, page.width, page.height).map(String)
  const dir = mkdtempSync(join(tmpdir(), 'bloo3d-photo-'))
  busy = { kill() {} }
  try {
    const input = join(dir, 'scene.3draft'), output = join(dir, 'photo.png')
    await writeFile(input, JSON.stringify(scene), { mode: 0o600 })
    const started = Date.now()
    await new Promise((done, fail) => {
      busy = spawn(PROGRAM, ['--path', input, output, ...sizes, ...lit, '--from', ...from], { stdio: ['ignore', 'ignore', 'pipe'] })
      let said = ''
      busy.stderr.on('data', (d) => (said += d))
      busy.on('error', fail)
      busy.on('exit', (code) => (code === 0 ? done() : fail(Error(said.trim() || `the renderer stopped (${code})`))))
    })
    const saved = await handOver(`${name || page.api.name || 'scene'}.png`, await readFile(output))
    return { saved, file: basename(saved), seconds: Math.round((Date.now() - started) / 100) / 10 }
  } finally {
    busy = null
    rmSync(dir, { recursive: true, force: true })
  }
}
// What follows /render: a name, the width and the paths a pixel, then what gives the light. All optional:
// my car 1920 256 --sun 30 70 --light 0.5    my car --hdri ~/Downloads/some place.hdr --turn 90 --worn 0.5
export function asked(text = '') {
  const [plain, ...rest] = ` ${text.trim()}`.split(/\s--(?=[a-z])/), out = {}
  const [, name, width, samples] = plain.trim().match(/^(.*?)(?:(?:^|\s+)(\d+)(?:\s+(\d+))?)?$/)
  Object.assign(out, { name: name.replace(/\.png$/i, '') }, width && { width: +width }, samples && { samples: +samples })
  for (const part of rest) {
    const [, word, value] = part.trim().match(/^([a-z]+)\s*(.*)$/), numbers = value.split(/\s+/).map(Number)
    if (word === 'raw' && !value) out.raw = true
    else if (word === 'hdri' && value) out.hdri = value.replace(/^(['"])(.*)\1$/, '$2')
    else if (word === 'sun' && value && numbers.length === 2 && numbers.every(Number.isFinite)) out.sun = numbers
    else if (['light', 'turn', 'worn'].includes(word) && value && Number.isFinite(numbers[0]) && numbers.length === 1) out[word] = numbers[0]
    else throw Error(`--${word} is not understood: --sun HEIGHT DIRECTION, --hdri FILE, --turn DEGREES, --light N, --worn 0..1, --raw`)
  }
  return out
}
