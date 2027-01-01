// The Spider-Paint page without a browser: its elements, its storage and files on this machine,
// and the window's mouse and keyboard as the events the page listens for.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { execFile, spawnSync } from 'node:child_process'
import { basename, join } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { Worker as Thread } from 'node:worker_threads'
import { installDom, Element, Event, InputEvent, KeyboardEvent, MouseEvent, PointerEvent, WheelEvent } from './spider/bin/headless-dom.mjs'
import { PALETTE_W, side } from './paint.mjs'
import { Preview } from './preview.mjs'

export const home = process.env.BLOO3D_HOME || join(homedir(), '.bloo3d-ray')
export const downloads = process.env.BLOO3D_DOWNLOADS || join(homedir(), 'Downloads')
const SAVED = '3draft.scenes'

// localStorage as one file per key, kept between runs.
export function storage(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const map = new Map(readdirSync(dir).filter((f) => !f.endsWith('.tmp')).map((f) => [decodeURIComponent(f), readFileSync(join(dir, f), 'utf8')]))
  const file = (k) => join(dir, encodeURIComponent(k).replace(/^\./, '%2E'))
  return {
    get length() { return map.size },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(String(k)) ?? null,
    setItem(k, v) {
      k = String(k)
      v = String(v)
      if (map.get(k) === v) return
      const before = map.get(k)
      writeFileSync(file(k) + '.tmp', v, { mode: 0o600 })
      renameSync(file(k) + '.tmp', file(k))
      map.set(k, v)
      this.changed?.(k, v, before)
    },
    removeItem(k) { map.delete(String(k)) && rmSync(file(String(k)), { force: true }) },
    clear() { for (const k of [...map.keys()]) this.removeItem(k) },
  }
}

// A file for the user, in Downloads. A file this program did not write itself is never replaced:
// the name gets a number, as a browser does. `again` allows replacing an earlier save of the same scene.
export async function handOver(name, data, again = false) {
  await mkdir(downloads, { recursive: true })
  const list = join(home, 'written.json')
  const written = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : []
  name = basename(name).replace(/[\0/:]/g, '-').replace(/^\.+/, '') || 'scene.3draft'
  const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, end = dot > 0 ? name.slice(dot) : ''
  for (let n = 0; ; n++) {
    const path = join(downloads, n ? `${stem} (${n})${end}` : name)
    const mine = again && written.includes(path)
    try {
      await writeFile(path, data, { flag: mine ? 'w' : 'wx' })
    } catch (err) {
      if (err.code === 'EEXIST') continue
      throw err
    }
    if (again && !mine) writeFileSync(list, JSON.stringify([...written, path]), { mode: 0o600 })
    return path
  }
}

const HID = { 40: 'Enter', 41: 'Escape', 42: 'Backspace', 43: 'Tab', 44: 'Space', 45: 'Minus', 46: 'Equal', 47: 'BracketLeft', 48: 'BracketRight', 49: 'Backslash', 50: 'IntlHash', 51: 'Semicolon', 52: 'Quote', 53: 'Backquote', 54: 'Comma', 55: 'Period', 56: 'Slash', 57: 'CapsLock', 73: 'Insert', 74: 'Home', 75: 'PageUp', 76: 'Delete', 77: 'End', 78: 'PageDown', 79: 'ArrowRight', 80: 'ArrowLeft', 81: 'ArrowDown', 82: 'ArrowUp', 84: 'NumpadDivide', 85: 'NumpadMultiply', 86: 'NumpadSubtract', 87: 'NumpadAdd', 88: 'NumpadEnter', 98: 'Numpad0', 99: 'NumpadDecimal', 100: 'IntlBackslash', 224: 'ControlLeft', 225: 'ShiftLeft', 226: 'AltLeft', 227: 'MetaLeft', 228: 'ControlRight', 229: 'ShiftRight', 230: 'AltRight', 231: 'MetaRight' }
export const codeOf = (s) => (s >= 4 && s <= 29 ? 'Key' + String.fromCharCode(61 + s) : s >= 30 && s <= 39 ? 'Digit' + ((s - 29) % 10) : s >= 58 && s <= 69 ? 'F' + (s - 57) : s >= 89 && s <= 97 ? 'Numpad' + (s - 88) : HID[s] ?? '')
// The key's name when it types nothing.
const named = (code) => (/^(Control|Shift|Alt|Meta)/.test(code) ? code.replace(/Left|Right/, '') : code === 'NumpadEnter' ? 'Enter' : code === 'Space' ? ' ' : /^(Enter|Escape|Backspace|Tab|CapsLock|Insert|Home|Page|Delete|End|Arrow|F\d)/.test(code) ? code : null)

// The page's workers for curved and organic surfaces, as threads. The others have a way of their own without one.
const SHIM = `const { parentPort, workerData } = require('node:worker_threads')
const waiting = [], on = []
globalThis.self = globalThis
globalThis.postMessage = (m, t) => parentPort.postMessage(m, Array.isArray(t) ? t : t?.transfer)
globalThis.addEventListener = (type, fn) => type === 'message' && on.push(fn)
let ready = false
const hear = (data) => { globalThis.onmessage?.({ data }); for (const fn of on) fn({ data }) }
parentPort.on('message', (data) => ready ? hear(data) : waiting.push(data))
import(workerData).then(() => { ready = true; waiting.splice(0).forEach(hear) })`
class PageWorker {
  constructor(url) {
    if (!/\/src\/(organic|derive)\/worker\.js$/.test(String(url))) throw Error('no worker for this')
    this.thread = new Thread(SHIM, { eval: true, workerData: String(url) })
    this.thread.unref()
    this.thread.on('message', (data) => this.onmessage?.({ data }))
    this.thread.on('error', (error) => this.onerror?.({ error, message: error.message }))
  }
  postMessage(m, t) {
    this.thread.postMessage(m, Array.isArray(t) ? t : t?.transfer)
  }
  terminate() {
    this.thread.terminate()
  }
}

export class Page {
  width = 1280
  height = 720
  captured = null
  downAt = null
  over = null
  mouse = { x: 0, y: 0, buttons: 0 }
  keys = new Map() // scancode -> the key it went down as
  frames = new Map()
  serial = 0
  scrolls = new Map()
  watchers = new Set()

  async open(painter, bridge) {
    this.painter = painter
    const root = new URL('./spider/', import.meta.url)
    const store = storage(join(home, 'store'))
    const quiet = console.log // the MCP side speaks on stdout; the page never does
    console.log = console.info = console.debug = () => {}
    this.print = quiet
    Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true, writable: true })
    process.env.MODELS_DIR ||= process.env.BLOO3D_MODELS || [new URL('../../3draft-models', import.meta.url)].map((u) => fileURLToPath(u)).find(existsSync) || ''
    globalThis.__bridge = { createGpu: async () => bridge, createGl: async () => bridge, preview: (canvas) => (canvas.preview = new Preview()) }
    globalThis.__domErrors = []
    globalThis.__domLog = Boolean(process.env.BLOO3D_DEBUG)
    // the page's own dark look goes into its first :root rule, the one the small DOM reads its variables from
    const html = await readFile(new URL('page.html', root), 'utf8')
    const look = /:root:root:root\s*\{([^}]*)\}/.exec(html)?.[1] ?? ''
    // (the place search refuses clients without a name of their own)
    const net = globalThis.fetch
    globalThis.fetch = (url, init = {}) => {
      const headers = new Headers(init.headers)
      if (!headers.has('user-agent')) headers.set('user-agent', '3draft-editor/1.0')
      return net(url, { ...init, headers })
    }
    installDom({
      html: html.replace('color-scheme: light;', look),
      url: 'http://127.0.0.1/',
      width: this.width,
      height: this.height,
      layout: (el) => this.layout(el),
      readFile: async (path) => {
        if (path === 'models/index.json') return JSON.stringify({ scenes: [], menu: ['empty'] })
        const u = new URL(path, root)
        // (the version under the spider and of /ver is this program's own)
        if (u.href === new URL('package.json', root).href) return JSON.stringify({ name: 'spider-paint', version: JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version })
        if (!u.href.startsWith(root.href)) throw Error('outside the editor')
        return readFile(u)
      },
    })
    const media = globalThis.matchMedia
    globalThis.matchMedia = (q) => ({ ...media(q), matches: /color-scheme: *dark/.test(q) || media(q).matches })
    this.files()
    store.changed = (k, v, before) => k === SAVED && this.saved(v, before)
    globalThis.requestAnimationFrame = (fn) => (this.frames.set(++this.serial, fn), this.serial)
    globalThis.cancelAnimationFrame = (id) => void this.frames.delete(id)
    globalThis.Worker = PageWorker
    const page = this, P = Element.prototype
    // panels scroll by keys too (the help); how far is known once they are drawn
    const tall = Object.getOwnPropertyDescriptor(P, 'scrollHeight').get
    Object.defineProperty(P, 'scrollHeight', { configurable: true, get() { return tall.call(this) + (page.scrolls.get(this) ?? 0) } })
    P.scrollTo = function (x, y) {
      const to = typeof x === 'object' ? x?.top : y
      if (page.scrolls.has(this) && Number.isFinite(to)) this.scrollTop = Math.max(0, Math.min(page.scrolls.get(this), to))
    }
    P.scrollBy = function (x, y) {
      this.scrollTo(0, this.scrollTop + ((typeof x === 'object' ? x?.top : y) ?? 0))
    }
    // the observers look once a frame: attributes and sizes are all the page asks about
    const watch = (read) => class {
      constructor(fn) { ((this.fn = fn), (this.on = new Map())) }
      observe(el, o) { (this.on.set(el, { o, was: read(el, o) }), page.watchers.add(this)) }
      unobserve(el) { this.on.delete(el) }
      disconnect() { (this.on.clear(), page.watchers.delete(this)) }
      takeRecords() { return [] }
      look() {
        const news = []
        for (const [target, w] of this.on) { const now = read(target, w.o); if (now !== w.was) ((w.was = now), news.push({ target, type: 'attributes', contentRect: page.layout(target) })) }
        if (news.length) this.fn(news, this)
      }
    }
    globalThis.MutationObserver = watch((el, o) => (o?.childList || o?.characterData ? el.outerHTML : (o?.attributeFilter ?? ['class', 'style', 'hidden']).map((k) => (k === 'hidden' ? el.hidden : el.getAttribute(k))).join('|')))
    globalThis.ResizeObserver = watch((el) => { const r = page.layout(el); return `${r.width}x${r.height}` })
    P.setPointerCapture = function () { page.captured = this }
    P.hasPointerCapture = function () { return page.captured === this }
    P.releasePointerCapture = function () { if (page.captured === this) page.captured = null }
    P.select = function () { page.all = this }
    const focus = P.focus
    P.focus = function (o) { page.typed = null; focus.call(this, o) }
    document.elementFromPoint = (x, y) => painter.rects ? painter.at(x, y) ?? document.body : document.body
    navigator.clipboard ??= {}
    try {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => void spawnSync('pbcopy', { input: String(t) }), readText: async () => this.paste() } })
    } catch {}
    await import(new URL('app.mjs', root))
    this.api = globalThis.__native
  }
  paste() {
    return spawnSync('pbpaste', { encoding: 'utf8' }).stdout ?? ''
  }
  stage() {
    return [0, 0, Math.max(1, this.width - (side(document) ? PALETTE_W : 0)), this.height]
  }
  layout(el) {
    const r = this.painter.rects?.get(el)
    if (el === document.body || el === document.documentElement) return { x: 0, y: 0, width: this.width, height: this.height }
    const stage = document.getElementById('stage')
    if (el === stage || (el.localName === 'canvas' && stage.contains(el))) return (([x, y, width, height]) => ({ x, y, width, height }))(this.stage())
    return r ?? { x: 0, y: 0, width: 0, height: 0 }
  }
  // Where a panel is scrolled; with `room`, how far it can go.
  scroll = (el, room) => {
    const at = Math.max(0, Math.min(el.scrollTop, room ?? el.scrollTop))
    if (room !== undefined) (this.scrolls.set(el, Math.max(0, room)), (el.scrollTop = at))
    return at
  }

  // ---- files
  files() {
    const blobs = new Map(), page = this
    URL.createObjectURL = (b) => { const u = `blob:bloo3d/${++this.serial}`; blobs.set(u, b); return u }
    URL.revokeObjectURL = (u) => void blobs.delete(u)
    const click = Element.prototype.click
    Element.prototype.click = function () {
      if (this.localName === 'input' && this.type === 'file') return void page.choose(this)
      if (this.localName === 'a' && this.hasAttribute('download') && blobs.has(this.getAttribute('href') ?? this.href)) {
        const name = this.getAttribute('download'), mark = page.api.mark
        return void blobs.get(this.getAttribute('href') ?? this.href).arrayBuffer()
          .then((b) => handOver(name, Buffer.from(b)))
          .then((path) => (/\.3draft$/.test(path) && (page.kept = mark), page.api.toast('ok', `Downloads / ${basename(path)}`)), (e) => page.api.toast('err', `download: ${e.message}`))
      }
      click.call(this)
    }
  }
  // /save: kept in this program's own list (for /load) and written to Downloads as a file.
  saved(now, before) {
    const was = before ? JSON.parse(before) : {}, mark = this.api.mark
    for (const [name, scene] of Object.entries(JSON.parse(now))) {
      if (JSON.stringify(was[name]) === JSON.stringify(scene)) continue
      this.saving = handOver(`${name}.3draft`, JSON.stringify(scene), true).then(
        (path) => ((this.kept = mark), this.api.toast('ok', `saved: Downloads / ${basename(path)}`), path),
        (e) => (this.api.toast('err', `could not save: ${e.message}`), null),
      )
    }
  }
  choose(input) {
    if (this.choosing) return
    this.choosing = true
    execFile('osascript', ['-e', 'activate', '-e', 'POSIX path of (choose file with prompt "Open a .3draft scene")'], (err, out) => {
      this.choosing = false
      const path = out?.replace(/\n$/, '')
      if (path) this.give(input, path).catch((e) => this.api.toast('err', `open: ${e.message}`))
      else if (err && !/-128/.test(err.message)) this.api.toast('err', 'open: no file chooser here')
    })
  }
  async give(input, path) {
    input.files = [new File([await readFile(path)], basename(path))]
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  openFile(path) {
    return this.give(document.getElementById('sceneFile'), path)
  }

  // ---- a select's list and a colour, which a browser would open itself
  set(el, value) {
    if (el.value === value) return
    el.value = value
    for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }))
  }
  // The open list; it goes with its panel.
  get list() {
    const gone = (n) => Boolean(n) && (n.hidden || gone(n.parentNode))
    if (gone(this.menu)) this.unlist()
    return this.menu ?? null
  }
  unlist() {
    this.scrolls.delete(this.menu)
    this.menu = null
  }
  listOf(el) {
    this.menu = el
    el.scrollTop = Math.max(0, el.selectedIndex - 4) * 24 // (the chosen one in sight)
  }
  chooseColor(el) {
    if (this.choosing) return
    this.choosing = true
    const from = [1, 3, 5].map((i) => parseInt(el.value.slice(i, i + 2), 16) * 257 || 0)
    execFile('osascript', ['-e', 'activate', '-e', `choose color default color {${from}}`], (err, out) => {
      this.choosing = false
      const c = out?.match(/\d+/g)
      if (c?.length === 3) this.set(el, `#${c.map((v) => Math.round(v / 257).toString(16).padStart(2, '0')).join('')}`)
      else if (err && !/-128/.test(err.message)) this.api.toast('err', 'colour: no colour chooser here')
    })
  }

  // ---- mouse
  mods(m) {
    return { shiftKey: Boolean(m & 1), ctrlKey: Boolean(m & 2), altKey: Boolean(m & 4), metaKey: Boolean(m & 8) }
  }
  target() {
    return this.captured?.isConnected !== false && this.captured ? this.captured : this.painter.at(this.mouse.x, this.mouse.y) ?? document.getElementById('stage')
  }
  fire(type, el, init = {}) {
    const C = type.startsWith('pointer') || type === 'lostpointercapture' ? PointerEvent : MouseEvent
    const e = new C(type, { bubbles: true, cancelable: true, isTrusted: true, clientX: this.mouse.x, clientY: this.mouse.y, pageX: this.mouse.x, pageY: this.mouse.y, screenX: this.mouse.x, screenY: this.mouse.y, buttons: this.mouse.buttons, pointerId: 1, pointerType: 'mouse', isPrimary: true, view: globalThis, ...init })
    el.dispatchEvent(e)
    return e
  }
  move(x, y, m, state) {
    const movementX = x - this.mouse.x, movementY = y - this.mouse.y
    this.mouse = { x, y, buttons: (state & 1) | ((state & 4) >> 1) | ((state & 2) << 1) }
    if (this.slide) return this.sliding(x)
    const el = this.target(), init = { ...this.mods(m), movementX, movementY, button: -1 }
    if (el !== this.over) {
      const old = this.over
      this.over = el
      if (old) (this.fire('pointerout', old, init), this.fire('pointerleave', old, { ...init, bubbles: false }), this.fire('mouseleave', old, { ...init, bubbles: false }))
      ;(this.fire('pointerover', el, init), this.fire('pointerenter', el, { ...init, bubbles: false }), this.fire('mouseenter', el, { ...init, bubbles: false }))
    }
    this.fire('pointermove', el, init)
    this.fire('mousemove', el, init)
  }
  button(down, x, y, m, sdl, clicks) {
    const button = { 1: 0, 2: 1, 3: 2 }[sdl] ?? sdl - 1, bit = { 0: 1, 1: 4, 2: 2 }[button] ?? 1 << button
    this.mouse = { x, y, buttons: down ? this.mouse.buttons | bit : this.mouse.buttons & ~bit }
    const el = this.target(), init = { ...this.mods(m), button, detail: clicks }
    if (down && button === 0) {
      const list = this.list
      if (list) {
        this.unlist()
        this.passed = true // (this press was the list's)
        if (el.localName === 'option' && el.closest('select') === list) this.set(list, el.value)
        return
      }
      if ((el.localName === 'select' || el.type === 'color') && !el.disabled) {
        this.focus(null)
        this.passed = true
        return void (el.localName === 'select' ? this.listOf(el) : this.chooseColor(el))
      }
    }
    if (!down && button === 0 && this.passed) return void (this.passed = false)
    if (down) {
      this.down ??= el
      this.painter.down = el
      const e = this.fire('pointerdown', el, init)
      const plain = !e.defaultPrevented && !this.fire('mousedown', el, init).defaultPrevented
      if (/^(input|textarea|select)$/.test(el.localName) && !el.disabled) {
        if (button === 0 && el.type === 'range') return ((this.slide = el), this.sliding(x))
        if (el.type !== 'checkbox') this.focus(el)
      } else if (plain && this.field()) this.focus(null)
      if (button === 2 || (button === 0 && m & 2)) this.fire('contextmenu', el, { ...init, button: 2 })
      return
    }
    if (this.slide) {
      const s = this.slide
      this.slide = this.down = this.painter.down = null
      return void s.dispatchEvent(new Event('change', { bubbles: true }))
    }
    this.fire('pointerup', el, init)
    this.fire('mouseup', el, init)
    const from = this.down
    this.painter.down = null
    if (!this.mouse.buttons) this.down = null
    if (this.captured) { const c = this.captured; ((this.captured = null), this.fire('lostpointercapture', c, init)) }
    if (from !== el || button !== 0 || (el.disabled ?? false)) return
    if (el.type === 'checkbox') return void (el.click(), el.dispatchEvent(new Event('input', { bubbles: true })), el.dispatchEvent(new Event('change', { bubbles: true })))
    this.fire('click', el, init)
    if (clicks === 2) this.fire('dblclick', el, init)
  }
  sliding(x) {
    const el = this.slide, r = this.layout(el), lo = Number(el.min || 0), hi = Number(el.max || 100), step = Number(el.step) || (el.step === 'any' ? 0 : 1)
    let v = lo + Math.max(0, Math.min(1, (x - r.x - 7) / Math.max(1, r.width - 14))) * (hi - lo)
    if (step) v = lo + Math.round((v - lo) / step) * step
    const text = String(+Math.min(hi, v).toFixed(6))
    if (text === el.value) return
    el.value = text
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  wheel(dx, dy, m) {
    // (SDL gives a tenth of a trackpad's pixels; up is positive there)
    const el = this.target(), init = { bubbles: true, cancelable: true, isTrusted: true, clientX: this.mouse.x, clientY: this.mouse.y, deltaX: dx * 10, deltaY: -dy * 10, deltaMode: 0, ...this.mods(m) }
    const e = new WheelEvent('wheel', init)
    for (let n = el; n; n = n.parentNode) if (this.scrolls.has(n)) { n.scrollTop = Math.max(0, Math.min(this.scrolls.get(n), n.scrollTop + e.deltaY)); return }
    el.dispatchEvent(e)
  }

  // ---- keyboard
  // Nothing open that Esc would close first.
  get free() {
    return !this.field() && !this.list && !side(document) && ['helpPanel', 'keypanel', 'findBox', 'textBox', 'loader'].every((id) => document.getElementById(id)?.hidden !== false)
  }
  field() {
    const el = document.activeElement
    return el && !el.disabled && ((el.localName === 'input' && !/^(range|checkbox|file|button|radio|color)$/.test(el.type)) || el.localName === 'textarea') ? el : null
  }
  focus(el) {
    this.commit()
    el ? el.focus() : document.activeElement?.blur?.()
  }
  commit() {
    const el = this.field()
    if (el && this.typed === el) ((this.typed = null), el.dispatchEvent(new Event('change', { bubbles: true })))
  }
  type(text) {
    const el = this.field()
    if (!el || el.readOnly) return
    const base = this.all === el ? '' : el.value
    this.all = null
    el.value = text === '\b' ? (this.whole ? '' : [...base].slice(0, -1).join('')) : base + (el.localName === 'input' ? text.replace(/[\r\n]+/g, ' ') : text)
    this.typed = el
    el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text === '\b' ? null : text, inputType: text === '\b' ? 'deleteContentBackward' : 'insertText' }))
  }
  key(down, sym, scan, m, repeat, text) {
    const code = codeOf(scan)
    let key = down ? named(code) : this.keys.get(scan) ?? named(code)
    if (!key) {
      const c = sym >= 32 && sym < 0x110000 ? String.fromCodePoint(sym) : 'Unidentified'
      key = text ?? (code.startsWith('Numpad') ? { NumpadDivide: '/', NumpadMultiply: '*', NumpadSubtract: '-', NumpadAdd: '+', NumpadDecimal: '.' }[code] ?? code.slice(6) : m & 1 ? c.toUpperCase() : c)
    }
    down ? this.keys.set(scan, key) : this.keys.delete(scan)
    if (down && this.list) {
      const el = this.menu, step = { ArrowDown: 1, ArrowUp: -1 }[key]
      if (step) { const o = el.options[el.selectedIndex + step]; if (o) (this.set(el, o.value), (el.scrollTop = Math.max(0, el.selectedIndex - 4) * 24)) }
      else if (/^(Escape|Enter|Tab)$/.test(key)) this.unlist()
      return
    }
    const el = document.activeElement?.isConnected === false ? document.body : document.activeElement ?? document.body
    const e = new KeyboardEvent(down ? 'keydown' : 'keyup', { bubbles: true, cancelable: true, isTrusted: true, key, code, repeat: Boolean(repeat), location: /Right$/.test(code) && !/^Arrow|^Bracket/.test(code) ? 2 : /Left$/.test(code) && !/^Arrow|^Bracket/.test(code) ? 1 : code.startsWith('Numpad') ? 3 : 0, ...this.mods(m) })
    el.dispatchEvent(e)
    if (!down || e.defaultPrevented || !this.field()) return
    if (m & 10) {
      if (code === 'KeyV') this.type(this.paste())
      else if (key.toLowerCase() === 'a') this.all = this.field()
      else if (key.toLowerCase() === 'c') spawnSync('pbcopy', { input: this.field().value })
      return
    }
    if (key === 'Backspace') this.type('\b')
    else if (key === 'Enter' && this.field().localName === 'textarea') this.type('\n')
    else if (key === 'Enter') this.commit()
    else if (text) this.type(text)
  }
  // What is saved, or just opened: from here on a change would be lost by closing.
  keep() {
    this.kept = this.api.mark
  }
  get unsaved() {
    return Boolean(this.api?.mark && this.api.mark !== this.kept)
  }
  // The window's events, in order; a key waits for the text it types. One that fails never takes the open scene with it.
  input(list) {
    for (let i = 0; i < list.length; i++) {
      try {
        i = this.event(list, i)
      } catch (err) {
        globalThis.__domErrors.push(err)
        console.error(err)
      }
    }
  }
  event(list, i) {
    const [t, ...a] = list[i]
    if (t === 1) { if (list[i + 1]?.[0] !== 1) this.move(...a) }
    else if (t === 2 || t === 3) this.button(t === 2, ...a)
    else if (t === 4) this.wheel(...a)
    else if (t === 5) {
      const next = list[i + 1]
      const text = next?.[0] === 7 ? Buffer.from(next.slice(1)).toString() : undefined
      if (text !== undefined) i++
      this.key(true, ...a, text)
    } else if (t === 6) this.key(false, ...a)
    else if (t === 7) this.type(Buffer.from(a).toString())
    else if (t === 8) ((this.keys.clear(), (this.captured = this.slide = this.down = this.painter.down = null)), dispatchEvent(new Event('blur')))
    else if (t === 10) this.openFile(Buffer.from(a).toString()).catch((e) => this.api.toast('err', `open: ${e.message}`))
    return i
  }
  size(w, h) {
    if (w === this.width && h === this.height) return
    ;((this.width = w), (this.height = h))
    Object.assign(globalThis, { innerWidth: w, innerHeight: h, outerWidth: w, outerHeight: h })
    Object.assign(globalThis.visualViewport, { width: w, height: h })
    dispatchEvent(new Event('resize'))
  }
  tick() {
    const now = [...this.frames.values()]
    this.frames.clear()
    now.push(...[...this.watchers].map((w) => () => w.look()))
    for (const fn of now)
      try {
        fn(performance.now())
      } catch (err) {
        globalThis.__domErrors.push(err)
        if (globalThis.__domLog) console.error(err)
      }
  }
  cursor() {
    const el = this.over
    if (!el) return 0
    if (/^(input|textarea)$/.test(el.localName) && !/^(range|checkbox|color)$/.test(el.type)) return 3
    if (el.id === 'stage') return { grab: 1, move: 1, 'ns-resize': 1, crosshair: 2, cell: 2, copy: 2 }[el.style.cursor] ?? 0
    return /^(button|label|li|a|input|select|option)$/.test(el.localName) || el.closest?.('button, li') ? 1 : 0
  }
}
