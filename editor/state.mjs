import {
  add,
  sub,
  mul,
  cross,
  unit,
  pt,
  slots,
  runs,
  box,
  blank,
  bounds,
  check,
  compile,
  camera,
  clamp,
} from './mesh.mjs'

export function factor(raw) {
  const values = raw
    .trim()
    .split(/[*>\s×]+/)
    .map((x) => {
      const m = /^(\d*\.?\d+)(?::(\d*\.?\d+))?(mm|cm|m|km)?$/.exec(x)
      if (!m) throw Error('Use 1:10 * 2 * 50cm')
      return (+m[1] / +(m[2] || 1)) * ({ mm: 0.001, cm: 0.01, m: 1, km: 1000 }[m[3]] ?? 1)
    })
  const n = values.reduce((a, b) => a * b, 1)
  if (!Number.isFinite(n) || n < 1e-12 || n > 1e12) throw Error('Scale outside range')
  return n
}
const axes = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
]
export class Editor {
  constructor(io, scene = blank()) {
    this.io = io
    this.w = 1280
    this.h = 720
    this.x = 640
    this.y = 360
    this.keys = new Set()
    this.sticks = [
      [0, 0],
      [0, 0],
    ]
    this.hot = []
    this.note = 'ENTER /HELP'
    this.open(scene)
  }
  open(scene) {
    const frame = bounds(check(scene).objects),
      cache = new WeakMap(),
      gpu = compile(scene, frame, cache)
    Object.assign(this, {
      scene,
      frame,
      cache,
      gpu,
      upload: true,
      object: scene.objects.length ? 0 : -1,
      face: 0,
      edit: false,
      mode: 3,
      ids: [],
      mat: 0,
      page: 0,
      panel: false,
      history: [],
      weather: 0,
      light: 1,
      drag: null,
      cmd: null,
      edges: false,
      pivot: null,
      changed: false,
      spin: false,
    })
    this.dirty = false
    this.models = null
    this.bar = null
    this.confirm = null
    this.help = false
    this.keys.clear()
    this.home()
  }
  home() {
    this.fly = false
    this.focus = [0, 0, 0]
    this.distance = 5.8
    this.yaw = 36
    this.pitch = 12
  }
  get m() {
    return this.scene.objects[this.object]?.mesh
  }
  get paint() {
    return this.scene.palette[this.mat]
  }
  get title() {
    return String(this.scene.objects[this.object]?.name ?? 'EMPTY')
  }
  norm(p) {
    return mul(sub(p, this.frame.center), 2 / this.frame.size)
  }
  world(p) {
    return add(this.frame.center, mul(p, this.frame.size / 2))
  }
  snap() {
    this.revision = (this.revision || 0) + 1
    this.confirm = null
    this.history.push(JSON.stringify(this.scene))
    if (this.history.length > 16) this.history.shift()
    this.dirty = this.changed = true
  }
  refresh() {
    if (this.dirty) {
      this.cache.delete(this.m)
      this.gpu = compile(this.scene, this.frame, this.cache)
      this.upload = true
      this.dirty = false
    }
    this.cam = camera(this)
  }
  select(i) {
    if (!this.scene.objects[i]) throw Error('Unknown object')
    this.object = i
    this.face = 0
    this.ids = []
    this.pivot = null
  }
  center() {
    if (this.pivot) return this.pivot
    if (!this.m) return this.world(this.focus)
    if (!this.edit || !this.ids.length) return bounds([this.scene.objects[this.object]]).center
    return mul(
      this.ids.reduce((p, i) => add(p, pt(this.m, i)), [0, 0, 0]),
      1 / this.ids.length,
    )
  }
  hit() {
    return this.cam.pick(this.x, this.y)
  }
  choose(h, shift = false, double = false) {
    if (!h) return
    if (this.edit && this.object !== h.object) return
    if (this.object !== h.object) this.select(h.object)
    this.face = h.index
    if (shift && this.panel) {
      this.apply(double)
      return
    }
    if (!this.edit) return
    let ids = h.face
    if (this.mode < 3) {
      const xy = h.vertices.map(this.cam.screen)
      let best = Infinity
      xy.forEach(([x, y], i) => {
        const j = (i + 1) % xy.length,
          dx = xy[j][0] - x,
          dy = xy[j][1] - y
        const k =
          this.mode === 1 ? 0 : clamp(((this.x - x) * dx + (this.y - y) * dy) / (dx * dx + dy * dy || 1))
        const dist = Math.hypot(x + k * dx - this.x, y + k * dy - this.y)
        if (dist < best) {
          best = dist
          ids = this.mode === 1 ? [h.face[i]] : [h.face[i], h.face[j]]
        }
      })
    }
    if (!shift) this.ids = []
    const remove = ids.every((i) => this.ids.includes(i))
    this.ids = remove ? this.ids.filter((i) => !ids.includes(i)) : [...new Set([...this.ids, ...ids])]
  }
  apply(all) {
    if (!this.m || !this.paint) return
    this.snap()
    const m = this.m,
      a = slots(m)
    m.mats ??= []
    if (!m.mats.includes(this.paint.name)) m.mats.push(this.paint.name)
    for (let i = 0; i < a.length; i++)
      if (all || i === this.face) {
        a[i] = m.mats.indexOf(this.paint.name)
        if (m.faceColors) delete m.faceColors[i]
      }
    m.faceMats = runs(a)
  }
  transform(kind, value, axis = -1, original = this.m.pos, pivot = this.center()) {
    const m = this.m,
      set = this.edit ? new Set(this.ids) : null
    if (!Number.isFinite(value)) throw Error('Invalid transform')
    for (let i = 0; i < original.length; i += 3) {
      if (set && !set.has(i / 3)) continue
      const p = original.slice(i, i + 3)
      if (kind === 'g') p[axis] += value
      if (kind === 's')
        for (let k = 0; k < 3; k++) if (axis < 0 || axis === k) p[k] = pivot[k] + (p[k] - pivot[k]) * value
      if (kind === 'r') {
        const j = (axis + 1) % 3,
          k = (axis + 2) % 3,
          x = p[j] - pivot[j],
          y = p[k] - pivot[k],
          a = (value * Math.PI) / 180
        p[j] = pivot[j] + x * Math.cos(a) - y * Math.sin(a)
        p[k] = pivot[k] + y * Math.cos(a) + x * Math.sin(a)
      }
      for (let j = 0; j < 3; j++) m.pos[i + j] = p[j]
    }
    this.dirty = true
  }
  begin(kind, axis = -1) {
    if (!this.m || (this.edit && !this.ids.length)) throw Error('Select geometry first')
    this.snap()
    this.drag = {
      kind,
      axis,
      x: this.x,
      y: this.y,
      original: this.m.pos.slice(),
      pivot: this.center(),
      input: '',
    }
    this.updateDrag()
  }
  updateDrag() {
    const d = this.drag,
      axis = d.axis < 0 ? (d.kind === 'r' ? 1 : 0) : d.axis
    const a = this.cam.screen(this.norm(d.pivot)),
      b = this.cam.screen(add(this.norm(d.pivot), axes[axis]))
    const dx = this.x - d.x,
      dy = this.y - d.y
    const delta =
      (dx * (b[0] - a[0]) + dy * (b[1] - a[1])) / Math.max(1, (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2)
    let v =
      d.kind === 'g' ? (delta * this.frame.size) / 2 : d.kind === 'r' ? dx - dy : Math.exp((dx - dy) * 0.008)
    if (d.input && isFinite(+d.input)) v = +d.input
    if (d.kind === 'g' && d.axis < 0 && !d.input) {
      const k = (this.cam.screen(this.norm(d.pivot))[2] * this.frame.size) / 2 / this.cam.lens
      const diff = mul(sub(mul(this.cam.right, dx), mul(this.cam.up, dy)), k)
      const set = this.edit ? new Set(this.ids) : null
      for (let i = 0; i < d.original.length; i++)
        if (!set || set.has(Math.floor(i / 3))) this.m.pos[i] = d.original[i] + diff[i % 3]
      this.dirty = true
      this.note = 'GRAB / X Y Z'
      return
    }
    this.transform(d.kind, v, d.kind === 's' ? d.axis : axis, d.original, d.pivot)
    this.note = d.kind + ' ' + ('XYZ'[d.axis] || '') + ' ' + (d.input || v.toFixed(3))
  }
  undo() {
    if (!this.history.length) return
    this.revision = (this.revision || 0) + 1
    this.confirm = null
    this.scene = JSON.parse(this.history.pop())
    this.object = this.scene.objects.length ? clamp(this.object, 0, this.scene.objects.length - 1) : -1
    this.mat = clamp(this.mat, 0, Math.max(0, this.scene.palette.length - 1))
    this.drag = null
    this.ids = []
    this.face = 0
    this.dirty = this.changed = true
    if (!this.m) this.edit = false
  }
  remove() {
    if (!this.m) return
    this.snap()
    if (this.edit && this.ids.length) {
      const m = this.m,
        a = slots(m),
        ids = [],
        faces = [],
        colors = {}
      m.faces.forEach((f, i) => {
        const drop =
          this.mode === 1
            ? f.some((id) => this.ids.includes(id))
            : this.mode === 2
              ? f.some((id, j) => this.ids.includes(id) && this.ids.includes(f[(j + 1) % f.length]))
              : f.every((id) => this.ids.includes(id))
        if (!drop) {
          if (m.faceColors?.[i]) colors[faces.length] = m.faceColors[i]
          faces.push(f)
          ids.push(a[i])
        }
      })
      const used = [...new Set(faces.flat())],
        remap = new Map(used.map((id, i) => [id, i]))
      m.faces = faces.map((f) => f.map((id) => remap.get(id)))
      m.faceMats = runs(ids)
      m.faceColors = colors
      m.pos = used.flatMap((id) => pt(m, id))
      this.ids = []
      this.face = 0
      if (faces.length) return
    }
    this.scene.objects.splice(this.object, 1)
    this.edit = false
    this.object = -1
    this.pivot = null
    if (this.scene.objects.length) this.select(0)
  }
  connect() {
    const h = this.hit()
    if (!h) return
    const end = this.world(h.pos)
    if (!this.bar) {
      this.bar = end
      this.note = 'V / PICK END'
      return
    }
    const start = this.bar
    this.bar = null
    const delta = sub(end, start),
      len = Math.hypot(...delta)
    if (!len || !this.paint) return
    const d = unit(delta),
      r = this.frame.size * 0.004
    const a = unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      b = cross(d, a)
    const obj = box('Bar', start, 1, this.paint.name)
    obj.mesh.pos = []
    for (let i = 0; i < 8; i++)
      obj.mesh.pos.push(...add(i & 4 ? end : start, add(mul(a, i & 1 ? r : -r), mul(b, i & 2 ? r : -r))))
    this.snap()
    this.scene.objects.push(obj)
    this.select(this.scene.objects.length - 1)
    this.note = len.toPrecision(5) + ' M'
  }
  extrude(n) {
    const m = this.m,
      f = m?.faces[this.face]
    if (!this.edit || !f || this.mode !== 3 || !f.every((i) => this.ids.includes(i)))
      throw Error('Q 3 select a face')
    const normal = this.gpu.faces.find((x) => x.object === this.object && x.index === this.face).n
    this.snap()
    const a = slots(m),
      top = f.map((i) => {
        m.pos.push(...add(pt(m, i), mul(normal, n)))
        return m.pos.length / 3 - 1
      })
    for (let i = 0; i < f.length; i++) {
      const j = (i + 1) % f.length
      m.faces.push([f[i], f[j], top[j], top[i]])
      a.push(a[this.face])
      if (m.faceColors?.[this.face]) m.faceColors[a.length - 1] = m.faceColors[this.face]
    }
    m.faces[this.face] = top
    m.faceMats = runs(a)
    this.ids = top
  }
  async command(line) {
    const [verb, ...args] = line.trim().replace(/^\//, '').split(/\s+/),
      arg = args.join(' '),
      name = verb.toLowerCase()
    const n = +args.at(-1),
      axis = 'xyz'.indexOf(args[0]?.toLowerCase())
    this.note = ''
    if (['move', 'rotate', 'scale'].includes(name) && this.edit && !this.ids.length)
      throw Error('Select geometry first')
    switch (name) {
      case 'load':
      case 'last':
      case 'new': {
        if (this.changed && this.confirm !== line) {
          this.confirm = line
          this.note = 'UNSAVED - REPEAT TO REPLACE'
          return
        }
        const rev = this.revision,
          request = (this.request = Symbol())
        const s = name === 'new' ? blank() : await this.io.load(name === 'last' ? '' : arg)
        if (rev !== this.revision || request !== this.request || this.drag)
          throw Error('Scene changed during load')
        this.open(s)
        this.confirm = null
        this.note = s.name || arg
        break
      }
      case 'models':
        this.models = await this.io.list(arg)
        this.pageModel = 0
        break
      case 'save': {
        const rev = this.revision
        this.note = await this.io.save(this.scene, arg)
        if (rev === this.revision) this.changed = false
        break
      }
      case 'select':
        this.select(/^\d+$/.test(arg) ? +arg : this.scene.objects.findIndex((o) => o.name === arg))
        break
      case 'move':
      case 'rotate':
        if (!this.m || !/^[xyz]$/i.test(args[0]) || args.length !== 2 || !isFinite(n))
          throw Error('/move x 1')
        this.snap()
        this.transform(name === 'move' ? 'g' : 'r', n, axis)
        break
      case 'size': {
        if (!this.m || this.edit) throw Error('Select whole object')
        const size = factor(arg),
          k = size / bounds([this.scene.objects[this.object]]).size
        this.snap()
        this.transform('s', k)
        this.note = size + ' M'
        break
      }
      case 'scale': {
        if (!this.m) throw Error('No selection')
        const k = factor(arg)
        this.snap()
        this.transform('s', k)
        this.note = 'X ' + k
        break
      }
      case 'extrude':
        if (!isFinite(n)) throw Error('Distance?')
        this.extrude(n)
        break
      case 'color':
      case 'paint': {
        if (!/^#[\da-f]{6}$/i.test(arg)) throw Error('/color #ff0022')
        this.snap()
        if (name === 'paint' || !this.paint) {
          this.mat = this.scene.palette.length
          this.scene.palette.push({ ...blank().palette[0], name: 'ray-' + Date.now(), color: arg })
          this.page = Math.floor(this.mat / 12)
        } else this.paint.color = arg
        this.panel = true
        break
      }
      case 'material': {
        if (!this.paint || !['metal', 'rough', 'alpha', 'emit', 'soft'].includes(args[0]) || !isFinite(n))
          throw Error('/material metal 0.9')
        this.snap()
        this.paint[args[0]] = clamp(n, 0, args[0] === 'emit' ? 16 : 1)
        break
      }
      case 'weather':
        this.weather = (this.weather + 1) % 3
        break
      case 'help':
        this.help = !this.help
        break
      case 'fly':
        this.fly = !this.fly
        this.spin = false
        this.note = this.fly ? 'FLY' : 'ORBIT'
        break
      case 'home':
        this.home()
        break
      case 'undo':
        this.undo()
        break
      case 'box':
      case 'target':
      case 'edit':
      case 'play':
      case 'palette':
        this.key({ box: 'm', target: 't', edit: 'q', play: ' ', palette: 'p' }[name])
        break
      default:
        throw Error('Unknown command - /help')
    }
    this.refresh()
  }
  run(line) {
    this.command(line).catch((e) => {
      this.note = e.message
    })
  }
  key(k, shift = false, ctrl = false) {
    if (this.cmd != null) {
      if (k === 'Escape') this.cmd = null
      if (k === 'Backspace') this.cmd = this.cmd.slice(0, -1)
      if (k === 'Enter') {
        const s = this.cmd
        this.cmd = null
        if (s) this.run(s)
      }
      return
    }
    if (ctrl && k === 's') {
      this.run('/save')
      return
    }
    if (k === 'Escape') {
      if (this.drag?.original) this.undo()
      else if (this.models) this.models = null
      else if (this.help) this.help = false
      else if (this.panel) this.panel = false
      else if (this.edit) this.edit = false
      else this.spin = false
      this.drag = null
      this.bar = null
      this.keys.clear()
      return
    }
    if (this.drag?.original) {
      if (k === 'Enter') {
        this.drag = null
        return
      }
      if (/^[xyz]$/.test(k)) this.drag.axis = 'xyz'.indexOf(k)
      if (/^[0-9.-]$/.test(k)) this.drag.input += k
      if (k === 'Backspace') this.drag.input = this.drag.input.slice(0, -1)
      this.updateDrag()
      return
    }
    if (k === 'Enter' || k === '/') {
      this.keys.clear()
      this.cmd = ''
      return
    }
    if (k === 'Tab' && this.scene.objects.length) {
      const n = this.scene.objects.length
      this.select((this.object + (shift ? -1 : 1) + n) % n)
      return
    }
    if (k === 'q' && this.m) {
      if (!this.edit) {
        const h = this.hit()
        if (h) this.select(h.object)
      }
      this.edit = !this.edit
      this.mode = 3
      this.ids = []
      this.spin = false
    }
    if (this.edit && /^[123]$/.test(k)) {
      this.mode = +k
      this.ids = []
    }
    if (k === 'p') {
      if (!this.paint) {
        this.snap()
        this.scene.palette.push(...blank().palette)
      }
      this.panel = !this.panel
    }
    if (k === 'i') {
      const h = this.hit()
      if (h) {
        const m = this.scene.objects[h.object].mesh
        this.mat = Math.max(
          0,
          this.scene.palette.findIndex((p) => p.name === m.mats?.[slots(m)[h.index]]),
        )
        this.page = Math.floor(this.mat / 12)
        this.panel = true
      }
    }
    if (k === 'v' && !this.edit) this.connect()
    if (k === 'Delete' || (shift && k === 'x')) this.remove()
    if (k === 'u' || k === 'Backspace' || (ctrl && k === 'z')) this.undo()
    if (k === 'e') {
      if (this.edit) this.extrude(this.frame.size * 0.04)
      else this.edges = !this.edges
    }
    if (k === 'm' && !this.edit) {
      this.snap()
      const h = this.hit(),
        size = this.frame.size * 0.12
      if (!this.paint) this.scene.palette.push(blank().palette[0])
      this.scene.objects.push(
        box(
          'Box ' + this.scene.objects.length,
          h ? add(this.world(h.pos), mul(h.n, size / 2)) : this.world(this.focus),
          size,
          this.paint.name,
        ),
      )
      this.select(this.scene.objects.length - 1)
    }
    if (k === '0') {
      const h = this.hit()
      this.pivot = h ? this.world(h.pos) : null
    }
    if (k === 't' && this.m) {
      this.fly = false
      const h = this.hit()
      if (h && !this.edit) this.select(h.object)
      this.focus = this.norm(this.center())
      this.distance = Math.max(0.15, (6 * bounds([this.scene.objects[this.object]]).size) / this.frame.size)
    }
    if (k === 'l') this.light = this.light === 1 ? 0.2 : 1
    if (k === ' ') {
      this.spin = !this.fly && !this.spin
      this.keys.clear()
    }
    if (k === 'g' || (this.edit && (k === 's' || k === 'r'))) this.begin(k)
    else if (/^[wasdrf\[\]]$/.test(k)) this.keys.add(k)
  }
  look(yaw, pitch) {
    const old = camera(this).forward
    this.yaw = yaw
    this.pitch = pitch
    if (this.fly) this.focus = add(this.focus, mul(sub(camera(this).forward, old), this.distance))
  }
  tick(dt) {
    const held = (k) => +this.keys.has(k),
      [[x, y], [z, v]] = this.sticks
    if (this.fly) {
      const forward = held('w') - held('s') - y,
        side = held('d') - held('a') + x
      const step = add(mul(this.cam.forward, forward), mul(this.cam.right, side))
      step[1] += held('r') - held('f') - v
      this.focus = add(this.focus, mul(step, dt * this.distance * 0.32))
      this.look(this.yaw + dt * 65 * (z + held(']') - held('[')), this.pitch)
      return
    }
    this.yaw += dt * (70 * (held('d') - held('a') + x) + 15 * +this.spin)
    this.pitch = clamp(this.pitch + dt * 60 * (held('r') - held('f') - v), -85, 85)
    this.distance = clamp(this.distance * Math.exp(dt * (held('s') - held('w') + y)), 0.055, 65)
    this.focus = add(this.focus, mul(this.cam.right, dt * this.distance * 0.32 * (z + held(']') - held('['))))
  }
}
