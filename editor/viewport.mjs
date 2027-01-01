// /preview: the realistic picture in the view itself, getting better while nothing moves. When the view or the
// scene changes, the usual picture comes back at once, and the work starts anew as soon as it stands still.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { constants, setPriority, tmpdir } from 'node:os'
import { join } from 'node:path'
import { PROGRAM, checked, drawn, lens } from './photo.mjs'

const STILL = 250 // ms without a change before the work starts

// The program's answers, cut out of its output: [{ step }] and [{ width, height, step, rgb }].
export function* answers(held, data) {
  held.data = held.data?.length ? Buffer.concat([held.data, data]) : data
  for (;;) {
    const end = held.data.indexOf(10)
    if (end < 0) return
    const [word, ...n] = held.data.toString('latin1', 0, end).split(' '), [width, height, step] = n.map(Number)
    if (word === 'picture') {
      const size = width * height * 3
      if (held.data.length < end + 1 + size) return
      yield { width, height, step, rgb: held.data.subarray(end + 1, end + 1 + size) }
      held.data = held.data.subarray(end + 1 + size)
    } else {
      if (word === 'step') yield { step: width }
      held.data = held.data.subarray(end + 1)
    }
  }
}

export class Viewport {
  on = false
  shown = false // a picture of this very view is there
  news = null // for the window: [width, height] and the rows
  done = 0
  error = null
  constructor(fail) {
    this.fail = fail
    process.on('exit', () => this.close())
  }
  start(wish = {}) {
    const { samples = 64 } = wish
    this.args = checked({ ...wish, samples })
    Object.assign(this, { on: true, wish, samples, was: null, parts: null, since: performance.now() })
    this.rest()
  }
  stop() {
    this.on = false
    this.rest()
  }
  // Lets go of the work that is under way.
  rest() {
    this.child?.kill()
    Object.assign(this, { child: null, turn: (this.turn ?? 0) + 1, shown: false, news: null, done: 0, began: false })
  }
  close() {
    this.rest()
    if (this.dir) rmSync(this.dir, { recursive: true, force: true })
    this.dir = null
  }
  // Once a frame.
  tick(renderer, stage) {
    if (!this.on || !renderer.last) return
    const { eye, r, u, f, k } = renderer.last.camera, now = [...eye, ...r, ...u, ...f, k, ...stage]
    const { parts, palette } = renderer, same = parts.length === this.parts?.length && palette === this.palette && parts.every((m, i) => m === this.parts[i])
    if (!same || !this.was || now.some((x, i) => Math.abs(x - this.was[i]) > 1e-9 * Math.max(1, Math.abs(x)))) {
      if (!same) this.file = null
      Object.assign(this, { was: now, parts: [...parts], palette, since: performance.now() })
      this.rest()
    } else if (!this.began && performance.now() - this.since > STILL) {
      this.began = true
      this.work(renderer, stage).catch((e) => (this.stop(), this.fail(e)))
    }
  }
  async work(renderer, [, , w, h]) {
    const turn = this.turn, width = Math.max(16, Math.min(1600, Math.round(w))), height = Math.max(16, Math.round((width * h) / w))
    const scene = this.file ? null : drawn(renderer), camera = renderer.last.camera
    if (scene && !scene.objects.length) return // (nothing there yet)
    this.dir ??= mkdtempSync(join(tmpdir(), 'bloo3d-view-'))
    const file = this.file ?? join(this.dir, `${turn}.3draft`)
    if (scene) await writeFile(file, JSON.stringify(scene), { mode: 0o600 })
    if (turn !== this.turn) return void (scene && rmSync(file, { force: true }))
    if (scene && this.old) rmSync(this.old, { force: true })
    this.file = this.old = file
    const child = (this.child = spawn(PROGRAM, ['--path', file, 'view.png', width, this.samples, ...this.args, '--live', height, '--from', ...lens(camera, w, h, w / h)].map(String), { stdio: ['ignore', 'pipe', 'pipe'] }))
    try { setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL) } catch {} // (the window goes first)
    const held = {}
    let said = ''
    child.stderr.on('data', (d) => (said += d))
    child.stdout.on('data', (d) => {
      if (turn !== this.turn) return
      for (const a of answers(held, d)) {
        this.done = Math.max(this.done, a.step / this.samples)
        if (a.rgb) ((this.shown = true), (this.news = Buffer.concat([Buffer.from(Int32Array.of(a.width, a.height).buffer), a.rgb])))
      }
    })
    await new Promise((done, fail) => {
      child.on('error', fail)
      child.on('close', (code) => (turn !== this.turn || code === 0 ? done() : fail(Error(said.trim() || `the renderer stopped (${code})`))))
    })
  }
}
