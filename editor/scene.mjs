// The page's renderer, as the native window wants it: the scene as normalised vertices, the page's
// camera as an eye and a basis, and the crease lines. The page calls it as its GPU backend.
import { readdirSync } from 'node:fs'
const dir = new URL('./spider/engine/', import.meta.url)
const engine = new URL(readdirSync(dir)[0] + '/', dir)
const { makeCamera } = await import(new URL('camera.js', engine))
const { triangulate } = await import(new URL('triangulate.js', engine))
const { sceneLights, defaultMaterial } = await import(new URL('gpu.js', engine))
const { shadowOf, shadowFrame } = await import(new URL('shadow.js', engine))
const { fogOf } = await import(new URL('cull.js', engine))

const linear = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
const byte = (x) => Math.round(Math.max(0, Math.min(1, x)) * 255)
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const HEX = /^#[0-9a-f]{6}$/i

// A material as the 8 bytes of a vertex: colour (square root of linear), alpha, metal, rough, emission, soft.
export function surface(m, color) {
  const hex = HEX.test(m?.color) ? m.color : HEX.test(color) ? color : '#aaaaaa'
  return Uint8Array.from([...rgb(hex).map((c) => byte(Math.sqrt(linear(c)))), byte(m?.alpha ?? 1), byte(m?.metal ?? 0), byte(m?.rough ?? 0.7), byte((m?.emit ?? 0) / 16), byte(m?.soft ?? 0)])
}

const SPAN = 3072 // vertices drawn (or skipped, when out of the picture) together
// The parts of a run of vertices, each with its box: [first, count, see-through, lo, hi].
function spans(floats, from, to, clear, out) {
  for (let a = from; a < to; a += SPAN) {
    const b = Math.min(to, a + SPAN)
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
    for (let i = a * 8; i < b * 8; i += 8) {
      const x = floats[i], y = floats[i + 1], z = floats[i + 2]
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      if (z < z0) z0 = z
      if (z > z1) z1 = z
    }
    out.push([a, b - a, clear, x0, y0, z0, x1, y1, z1])
  }
  return out
}
const FANS = []
const fan = (n) => (FANS[n] ??= Array.from({ length: Math.max(0, n - 2) }, (_, j) => [0, j + 1, j + 2]))
// A flat quad whose corners all turn the same way is a fan; the engine cuts everything else.
export function cut(v, positions) {
  if (v.length < 4) return fan(v.length)
  if (v.length === 4) {
    const [a, b, c, d] = [positions[v[0]], positions[v[1]], positions[v[2]], positions[v[3]]]
    const px = c[0] - a[0], py = c[1] - a[1], pz = c[2] - a[2], qx = d[0] - b[0], qy = d[1] - b[1], qz = d[2] - b[2]
    const nx = py * qz - pz * qy, ny = pz * qx - px * qz, nz = px * qy - py * qx
    const e = 1e-6 * (nx * nx + ny * ny + nz * nz)
    const turn = (s, t, u) => {
      const ex = t[0] - s[0], ey = t[1] - s[1], ez = t[2] - s[2], fx = u[0] - t[0], fy = u[1] - t[1], fz = u[2] - t[2]
      return (ey * fz - ez * fy) * nx + (ez * fx - ex * fz) * ny + (ex * fy - ey * fx) * nz
    }
    if (e > 0 && turn(a, b, c) > e && turn(b, c, d) > e && turn(c, d, a) > e && turn(d, a, b) > e) return fan(4)
  }
  return triangulate(v.map((i) => positions[i]))
}

// One mesh: vertices (opaque, then see-through), their parts and what its crease lines need, in the frame's coordinates.
// Edges are smoothed as in Spider-Paint: a material's soft says how far (0: not at all), points in one place count as one,
// large faces weigh more. `round`: the showroom's way, where also a material without soft is smooth over small angles.
export function compile({ positions, faces }, frame, palette, smooth, round = false) {
  const k = 2 / frame.size, [ox, oy, oz] = frame.center, count = positions.length
  const P = new Float64Array(count * 3)
  for (let i = 0; i < count; i++) {
    const p = positions[i]
    P[i * 3] = (p[0] - ox) * k
    P[i * 3 + 1] = (p[1] - oy) * k
    P[i * 3 + 2] = (p[2] - oz) * k
  }
  const paints = new Map()
  const paint = (f) => {
    const m = palette?.[f.mat], key = m ? f.mat : `#${f.color}`
    let p = paints.get(key)
    if (!p) {
      const alpha = m?.alpha ?? 1, k = Math.min(1, 2 * (m?.soft ?? 0))
      const limit = !smooth ? 1 : round ? Math.min(Math.cos((smooth * Math.PI) / 180), 1 - 0.36 * (m?.soft ?? 0.5)) : k > 0 ? Math.cos((smooth * k * Math.PI) / 180) - 1e-9 : 1
      paints.set(key, (p = { words: new Uint32Array(surface(m, f.color).buffer), alpha, limit }))
    }
    return p
  }
  const list = [], looks = [], cuts = [], N = new Float64Array(faces.length * 3), L = new Float64Array(faces.length), start = new Uint32Array(count + 1)
  let solid = 0, total = 0
  for (const f of faces) {
    const v = f.v, p = paint(f), a = v[0] * 3
    if (!(a < P.length) || p.alpha <= 0) continue
    let nx = 0, ny = 0, nz = 0
    for (let i = 2; i < v.length; i++) {
      const b = v[i - 1] * 3, c = v[i] * 3
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2]
      nx += uy * wz - uz * wy
      ny += uz * wx - ux * wz
      nz += ux * wy - uy * wx
    }
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1, at = list.length * 3
    N[at] = nx / l
    N[at + 1] = ny / l
    N[at + 2] = nz / l
    L[list.length] = round ? 1 : l
    const tri = cut(v, positions)
    list.push(v)
    looks.push(p)
    cuts.push(tri)
    total += tri.length * 3
    if (p.alpha >= 1) solid += tri.length * 3
  }
  // the faces round every point, one after the other
  const same = round || !looks.some((p) => p.limit < 1) ? null : welded(P)
  const id = same ? (i) => same[i] : (i) => i
  for (const v of list) for (let i = 0; i < v.length; i++) start[id(v[i]) + 1]++
  for (let i = 0; i < count; i++) start[i + 1] += start[i]
  const around = new Uint32Array(start[count]), next = start.slice()
  list.forEach((v, f) => { for (let i = 0; i < v.length; i++) around[next[id(v[i])]++] = f * 3 })
  const bytes = new Uint8Array(total * 32), floats = new Float32Array(bytes.buffer), words = new Uint32Array(bytes.buffer)
  let a = 0, b = solid, normals = new Float64Array(64)
  for (let f = 0; f < list.length; f++) {
    const v = list[f], p = looks[f], x0 = N[f * 3], y0 = N[f * 3 + 1], z0 = N[f * 3 + 2], limit = p.limit
    if (v.length * 3 > normals.length) normals = new Float64Array(v.length * 6)
    for (let j = 0; j < v.length; j++) {
      let x = 0, y = 0, z = 0
      if (limit < 1)
        for (let w = id(v[j]), e = start[w], end = start[w + 1]; e < end; e++) {
          const m = around[e], g = m / 3, mx = N[m], my = N[m + 1], mz = N[m + 2]
          // (between two materials the harder one says; the showroom asks only this face's)
          if (mx * x0 + my * y0 + mz * z0 > (round ? limit : Math.max(limit, looks[g].limit)) || (g === f && !round)) ((x += mx * L[g]), (y += my * L[g]), (z += mz * L[g]))
        }
      const l = Math.sqrt(x * x + y * y + z * z)
      normals[j * 3] = l ? x / l : x0
      normals[j * 3 + 1] = l ? y / l : y0
      normals[j * 3 + 2] = l ? z / l : z0
    }
    const w0 = p.words[0], w1 = p.words[1]
    for (const t of cuts[f])
      for (let c = 0; c < 3; c++) {
        const j = t[c], i = (p.alpha >= 1 ? a++ : b++) * 8, q = v[j] * 3
        floats[i] = P[q]
        floats[i + 1] = P[q + 1]
        floats[i + 2] = P[q + 2]
        floats[i + 3] = normals[j * 3]
        floats[i + 4] = normals[j * 3 + 1]
        floats[i + 5] = normals[j * 3 + 2]
        words[i + 6] = w0
        words[i + 7] = w1
      }
  }
  return { bytes, solid, list, N, P, spans: spans(floats, solid, total, 1, spans(floats, 0, solid, 0, [])) }
}
// For every point the first one at the same place.
function welded(P) {
  const first = new Map(), out = new Uint32Array(P.length / 3)
  for (let i = 0; i < out.length; i++) {
    const key = `${Math.round(P[i * 3] * 1e6)},${Math.round(P[i * 3 + 1] * 1e6)},${Math.round(P[i * 3 + 2] * 1e6)}`
    const w = first.get(key)
    if (w === undefined) first.set(key, i)
    out[i] = w ?? i
  }
  return out
}
// The same mesh somewhere else (a drag): its vertices moved, nothing worked out again. Null when it is not that.
export function moved(c, from, to, frame) {
  const n = to.positions.length
  if (!c?.bytes || from.faces !== to.faces || from.positions.length !== n || !n) return null
  const A = from.positions, B = to.positions, d = [0, 1, 2].map((i) => B[0][i] - A[0][i]), e = 1e-9 * frame.size
  for (let i = 0; i < n; i++) {
    const p = A[i], q = B[i]
    if (Math.abs(q[0] - p[0] - d[0]) > e || Math.abs(q[1] - p[1] - d[1]) > e || Math.abs(q[2] - p[2] - d[2]) > e) return null
  }
  const [x, y, z] = d.map((v) => (v * 2) / frame.size), k = 2 / frame.size, P = new Float64Array(n * 3)
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) P[i * 3 + j] = (B[i][j] - frame.center[j]) * k
  const bytes = c.bytes.slice(), floats = new Float32Array(bytes.buffer)
  for (let i = 0; i < floats.length; i += 8) ((floats[i] += x), (floats[i + 1] += y), (floats[i + 2] += z))
  return { bytes, solid: c.solid, list: c.list, N: c.N, P, steps: (c.steps ?? 0) + 1, spans: spans(floats, c.solid, floats.length / 8, 1, spans(floats, 0, c.solid, 0, [])) }
}
// The lines of a mesh: its open edges and those where the surface turns by more than 20 degrees.
export function creases({ list, N, P }) {
  const seen = new Map(), names = [], ids = new Map()
  for (let i = 0; i < P.length; i += 3) {
    const key = `${Math.round(P[i] * 1e5)},${Math.round(P[i + 1] * 1e5)},${Math.round(P[i + 2] * 1e5)}`
    let id = ids.get(key)
    if (id === undefined) ids.set(key, (id = ids.size))
    names.push(id)
  }
  list.forEach((v, f) => {
    for (let k = 0; k < v.length; k++) {
      const i = v[k], j = v[(k + 1) % v.length], a = names[i], b = names[j], id = a < b ? a * 67108864 + b : b * 67108864 + a
      const e = seen.get(id)
      if (!e) seen.set(id, { i, j, f, sharp: true })
      else if (e.sharp) e.sharp = N[e.f * 3] * N[f * 3] + N[e.f * 3 + 1] * N[f * 3 + 1] + N[e.f * 3 + 2] * N[f * 3 + 2] < 0.94
    }
  })
  const out = []
  for (const { i, j, sharp } of seen.values()) if (sharp) out.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], P[j * 3], P[j * 3 + 1], P[j * 3 + 2])
  return Float32Array.from(out)
}

export const LOOK = { FLAT: 1, EDGES: 2, SHADOW: 128, CORNERS: 256, BLOOM: 512, DARK: 1024, SHOWROOM: 2048 }
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l) }
const named = new WeakMap() // the materials of a list of faces
const mats = (m) => named.get(m.faces) ?? (named.set(m.faces, [...new Set(m.faces.map((f) => f.mat))]), named.get(m.faces))

export class Renderer {
  frame = { center: [0, 0, 0], size: 2 }
  ground = -1.09
  chunks = new WeakMap()
  last = null // the page's latest picture: { camera, marks, size, unlit, edges }
  mesh = null // what the window has to change: { size (a new buffer, bytes) or -1, patches: [{ at, bytes }], spans }
  places = new Map() // chunk -> { at, bytes }: where its vertices are in the window's buffer
  free = new Map() // length -> places given up
  room = 0
  top = 0
  lines = null
  parts = []
  drawn = 0
  device = { lost: new Promise(() => {}) }
  pixels() {
    return null
  }
  // Keep the frame while the scene stays about its size, so a drag never rescales the picture.
  fit(parts) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (const m of parts) {
      let b = this.boxes.get(m)
      if (!b) {
        b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
        for (const p of m.positions) for (let i = 0; i < 3; i++) ((b[i] = Math.min(b[i], p[i])), (b[i + 3] = Math.max(b[i + 3], p[i])))
        this.boxes.set(m, b)
      }
      for (let i = 0; i < 3; i++) ((lo[i] = Math.min(lo[i], b[i])), (hi[i] = Math.max(hi[i], b[i + 3])))
    }
    if (!Number.isFinite(lo[0])) return
    const size = Math.max(...hi.map((h, i) => h - lo[i])) || 2
    const center = lo.map((l, i) => (l + hi[i]) / 2)
    const f = this.frame
    const off = Math.max(...center.map((c, i) => Math.abs(c - f.center[i])))
    if (this.first || size > f.size * 1.6 || size < f.size * 0.4 || off > f.size * 0.6) ((this.frame = { center, size }), (this.first = false))
    this.ground = ((lo[1] - this.frame.center[1]) * 2) / this.frame.size - 0.09
  }
  first = true
  boxes = new WeakMap()
  render(scene, view, opts) {
    const { size, fit, marks, palette, parts, instances, smooth, edges, unlit, background } = opts, round = opts.look === 'showroom'
    const source = (parts?.length ? parts : [scene]).filter((m) => m.faces?.length)
    const flying = instances?.data?.length ? instances.data : null
    const same = !flying && !this.flying && source.length === this.parts.length && palette === this.palette && smooth === this.smooth && round === this.round && source.every((m, i) => m === this.parts[i])
    const wasEdges = this.edges
    this.edges = Boolean(edges)
    if (!same || (this.edges && !wasEdges)) this.build(source, palette, smooth, instances, round)
    this.flying = Boolean(flying)
    this.last = { camera: makeCamera(view, scene, size, fit), marks: marks ?? [], size, unlit: Boolean(unlit), edges: this.edges, background, fit, opts, scene }
    this.drawn++
  }
  build(source, palette, smooth, instances, round = false) {
    this.fit(source)
    if (!source.length) this.first = true
    if (palette !== this.palette || smooth !== this.smooth || round !== this.round || this.builtFor !== this.frame) this.look = JSON.stringify([smooth, round, this.frame])
    this.builtFor = this.frame
    if (palette !== this.palette) this.stamps = new Map(Object.entries(palette ?? {}).map(([k, m]) => [k, JSON.stringify(m)]))
    const before = this.parts
    Object.assign(this, { parts: source, palette, smooth, round })
    const chunks = source.map((m, i) => {
      let c = this.chunks.get(m)
      if (!c) this.chunks.set(m, (c = { mats: mats(m) }))
      const stamp = this.look + c.mats.map((n) => this.stamps.get(n)).join()
      if (c.stamp !== stamp) {
        // (after many small steps it is worked out afresh, so rounding never adds up)
        const old = before.length === source.length && before[i] !== m ? this.chunks.get(before[i]) : null
        const same = old?.stamp === stamp && !(old.steps > 200) ? moved(old, before[i], m, this.frame) : null
        Object.assign(c, same ?? compile(m, this.frame, palette, smooth, round), { stamp, lines: null })
      }
      if (this.edges) c.lines ??= creases(c)
      return c
    })
    if (instances?.data?.length) for (const m of thrown(instances)) chunks.push(compile(m, this.frame, palette, smooth, round))
    this.place(chunks)
    if (this.edges) {
      const lines = new Float32Array(chunks.reduce((t, c) => t + (c.lines?.length ?? 0), 0))
      let at = 0
      for (const c of chunks) if (c.lines) (lines.set(c.lines, at), (at += c.lines.length))
      this.lines = lines
    }
  }
  // Only what is new goes to the window; the rest stays where it is in the window's buffer.
  place(chunks) {
    const change = (this.mesh ??= { size: -1, patches: [], spans: null }), now = new Set(chunks)
    const release = (at, n) => n && (this.free.get(n) ?? this.free.set(n, []).get(n)).push(at)
    for (const [c, p] of this.places) if (!now.has(c)) (this.places.delete(c), release(p.at, p.bytes.length))
    let fits = true
    const fresh = []
    for (const c of now) {
      const p = this.places.get(c), n = c.bytes.length
      if (p?.bytes === c.bytes) continue
      let at = p?.bytes.length === n ? p.at : undefined
      if (at === undefined) {
        if (p) release(p.at, p.bytes.length)
        at = n ? this.free.get(n)?.pop() : 0
        if (at === undefined) ((at = this.top), (this.top += n))
        if (this.top > this.room) fits = false
      }
      this.places.set(c, { at, bytes: c.bytes })
      fresh.push(c)
    }
    if (!fits) {
      // a new buffer, with room for what comes
      this.free.clear()
      this.top = 0
      for (const c of now) (this.places.set(c, { at: this.top, bytes: c.bytes }), (this.top += c.bytes.length))
      this.room = Math.max(this.top, Math.min(2 ** 30, Math.ceil((this.top * 1.25) / 96) * 96 + 960000))
      Object.assign(change, { size: this.room, patches: [] })
      fresh.splice(0, fresh.length, ...now)
    }
    for (const c of fresh) if (c.bytes.length) change.patches.push({ at: this.places.get(c).at, bytes: c.bytes })
    const all = chunks.flatMap((c) => (c.bytes.length ? [[c, this.places.get(c).at / 32]] : []))
    const n = all.reduce((t, [c]) => t + c.spans.length, 0), ints = new Int32Array(n * 9), floats = new Float32Array(ints.buffer)
    let i = 0
    for (const clear of [0, 1])
      for (const [c, first] of all)
        for (const s of c.spans)
          if (s[2] === clear) {
            ints[i] = s[0] + first
            ints[i + 1] = s[1]
            ints[i + 2] = clear
            for (let j = 3; j < 9; j++) floats[i + j] = s[j]
            i += 9
          }
    change.spans = ints
  }
  // How the window lights the scene: the switches as bits, and Spider-Paint's light in the window's coordinates (light
  // directions and strengths, material, tone mapping, fog, the shadow's view, the lamps of the scene): 172 numbers.
  light() {
    const out = new Float32Array(172), last = this.last
    if (!last) return { flags: 0, floats: out }
    const { camera: cam, opts: o, unlit, edges, background } = last, k = 2 / this.frame.size, [ox, oy, oz] = this.frame.center
    const flat = !unlit && o.look === 'flat', room = !unlit && o.look === 'showroom', own = !flat && !room
    let flags = (edges ? LOOK.EDGES : 0) | (flat ? LOOK.FLAT : 0) | (room ? LOOK.SHOWROOM : 0) | (unlit ? LOOK.DARK : 0)
    if (!own) return { flags, floats: out }
    if (o.corners && !unlit) flags |= LOOK.CORNERS
    if (o.bloom) flags |= LOOK.BLOOM
    const rig = (f, r, u) => unit([0, 1, 2].map((i) => -cam.f[i] * f + cam.r[i] * r + cam.u[i] * u))
    const size = 2048, sun = unit(o.light?.direction ?? [0.5, 0.8, 0.6]), shadow = unlit ? null : shadowOf(o.shadow), m = { ...defaultMaterial, ...o.material }
    const map = shadow && shadowFrame(this.sphere(), cam, last.fit, sun, size)
    out.set([...(o.studio && !map ? rig(0.7, -0.5, 0.6) : sun), unlit ? 1 : 0, ...rig(0.6, 0.8, 0.1), 0.4, ...rig(-0.8, 0.3, 0.5), 1, m.ambient, m.diffuse, m.specular, m.shininess])
    const lamps = o.glow ? sceneLights(last.scene, this.parts, this.palette) : []
    const film = o.tonemap ? { exposure: 1, emit: 3, ...(o.tonemap === true ? {} : o.tonemap) } : null
    out.set([film?.exposure ?? 0, film?.emit ?? 0, lamps.length / 8, o.studio ? 1 : 0], 16)
    const fog = fogOf(o.fog, background ?? [0, 0, 0])
    out.set([fog[0], fog[1], fog[2], fog[3] * k], 20)
    if (map) {
      flags |= LOOK.SHADOW
      const a = map.matrix
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 3; j++) out[24 + j * 4 + i] = a[j * 4 + i] / k
        out[36 + i] = a[i] * ox + a[4 + i] * oy + a[8 + i] * oz + a[12 + i]
      }
      out.set([1 / size, map.texel * k, shadow.step, shadow.strength], 40)
    }
    for (let i = 0; i < lamps.length; i += 8) out.set([(lamps[i] - ox) * k, (lamps[i + 1] - oy) * k, (lamps[i + 2] - oz) * k, lamps[i + 3] * k, lamps[i + 4], lamps[i + 5], lamps[i + 6], 0], 44 + i)
    return { flags, floats: out }
  }
  // round everything in the scene
  sphere() {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (const m of this.parts) {
      const b = this.boxes.get(m)
      if (b) for (let i = 0; i < 3; i++) ((lo[i] = Math.min(lo[i], b[i])), (hi[i] = Math.max(hi[i], b[i + 3])))
    }
    return { c: lo.map((l, i) => (l + hi[i]) / 2), r: Math.hypot(...hi.map((h, i) => h - lo[i])) / 2 }
  }
  // the camera in the window's coordinates
  camera(stage) {
    const c = this.last?.camera
    if (!c) return null
    const k = 2 / this.frame.size
    return { eye: c.eye.map((x, i) => (x - this.frame.center[i]) * k), right: c.r, up: c.u, forward: c.f, lens: [stage[2] / 2 / c.k, stage[3] / 2 / c.k] }
  }
}
// Prisms in the air (M over nothing): the engine's instance records, 15 numbers each.
export function thrown({ mesh, data }) {
  const out = []
  for (let k = 0; k + 14 < data.length; k += 15) {
    const [x, y, z, a, b, c, d, e, f, g, h, i, r, gg, bb] = data.subarray(k, k + 15)
    const hex = `#${[r, gg, bb].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`
    out.push({
      positions: mesh.positions.map(([p, q, s]) => [x + a * p + d * q + g * s, y + b * p + e * q + h * s, z + c * p + f * q + i * s]),
      faces: mesh.faces.map((face) => ({ v: face.v, color: hex })),
    })
  }
  return out
}
