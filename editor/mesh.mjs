// Keep the source document in its own coordinates. Normalise only the GPU copy.
export const add = (a, b) => a.map((x, i) => x + b[i]),
  sub = (a, b) => a.map((x, i) => x - b[i])
export const mul = (a, k) => a.map((x) => x * k),
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u]
export const unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1)),
  clamp = (v, l = 0, h = 1) => Math.max(l, Math.min(h, v))
export const pt = (m, i) => m.pos.slice(i * 3, i * 3 + 3)
export function bounds(objects) {
  const lo = [Infinity, Infinity, Infinity],
    hi = lo.map((x) => -x)
  for (const { mesh: m } of objects)
    for (let i = 0; i < m.pos.length; i++) {
      const j = i % 3
      lo[j] = Math.min(lo[j], m.pos[i])
      hi[j] = Math.max(hi[j], m.pos[i])
    }
  return isFinite(lo[0])
    ? { center: mul(add(lo, hi), 0.5), size: Math.max(...sub(hi, lo)) || 2 }
    : { center: [0, 0, 0], size: 2 }
}
export function slots(m) {
  const out = []
  for (let i = 0; i < m.faceMats.length; i += 2) {
    const id = m.faceMats[i],
      n = m.faceMats[i + 1]
    if (
      !Number.isInteger(id) ||
      id < -1 ||
      id >= (m.mats?.length || 0) ||
      !Number.isInteger(n) ||
      n < 0 ||
      out.length + n > m.faces.length
    )
      throw Error('Invalid faceMats')
    for (let j = 0; j < n; j++) out.push(id)
  }
  if (out.length !== m.faces.length) throw Error('Material count')
  return out
}
export function runs(ids) {
  const a = []
  for (const i of ids)
    if (a.at(-2) === i) a[a.length - 1]++
    else a.push(i, 1)
  return a
}
export function check(s) {
  if (
    s?.format !== '3draft-scene' ||
    s.version !== 3 ||
    !Array.isArray(s.objects) ||
    !Array.isArray(s.palette)
  )
    throw Error('Expected 3draft scene v3')
  for (const p of s.palette)
    if (typeof p.name !== 'string' || !/^#[0-9a-f]{6}$/i.test(p.color)) throw Error('Invalid palette')
  for (const { mesh: m } of s.objects) {
    if (
      !m ||
      !Array.isArray(m.pos) ||
      m.pos.length % 3 ||
      !m.pos.every(Number.isFinite) ||
      !Array.isArray(m.faces) ||
      !Array.isArray(m.faceMats)
    )
      throw Error('Expected polygon mesh')
    slots(m)
    for (const f of m.faces)
      if (
        !Array.isArray(f) ||
        f.length < 3 ||
        !f.every((i) => Number.isInteger(i) && i >= 0 && i < m.pos.length / 3)
      )
        throw Error('Invalid polygon')
  }
  return s
}
export function box(name, c, size, paint) {
  const pos = []
  for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) pos.push(c[j] + (i & (1 << j) ? 0.5 : -0.5) * size)
  return {
    name,
    mesh: {
      pos,
      faces: [
        [0, 2, 3, 1],
        [4, 5, 7, 6],
        [0, 4, 6, 2],
        [1, 3, 7, 5],
        [0, 1, 5, 4],
        [2, 6, 7, 3],
      ],
      mats: [paint],
      faceMats: [0, 6],
      faceColors: {},
    },
  }
}
export function blank() {
  return {
    format: '3draft-scene',
    version: 3,
    name: 'Studio',
    objects: [],
    palette: ['#becad9', '#ec2548', '#36c6bf', '#ffc767', '#252f41'].map((color, i) => ({
      name: 'paint' + i,
      color,
      rough: 0.36,
      metal: 0.15,
      alpha: 1,
      soft: 0.5,
      emit: 0,
    })),
  }
}
// Rebuild only the active mesh during a grab. Palette edits invalidate
// every mesh that refers to the modified swatch.
export function compile(scene, frame, cache = new WeakMap()) {
  const paint = new Map(scene.palette.map((p) => [p.name, JSON.stringify(p)]))
  const parts = scene.objects.map((item, object) => {
    const m = item.mesh,
      stamp = (m.mats || []).map((name) => paint.get(name)).join('|')
    let chunk = cache.get(m)
    if (!chunk || chunk.stamp !== stamp || chunk.object !== object) {
      chunk = compilePart({ objects: [item], palette: scene.palette }, frame)
      chunk.object = object
      chunk.stamp = stamp
      for (const f of chunk.faces) f.object = object
      cache.set(m, chunk)
    }
    return chunk
  })
  let opaque = 0,
    size = 0,
    ground = -0.09
  const faces = []
  for (const p of parts) {
    size += p.bytes.length
    opaque += p.opaque
    ground = Math.min(ground, p.ground)
    for (const f of p.faces) faces.push(f)
  }
  const bytes = new Uint8Array(size)
  let a = 0,
    b = opaque * 32
  for (const p of parts) {
    const end = p.opaque * 32
    bytes.set(p.bytes.subarray(0, end), a)
    a += end
    bytes.set(p.bytes.subarray(end), b)
    b += p.bytes.length - end
  }
  return { bytes, opaque, ground, faces }
}
function compilePart(scene, frame) {
  const palette = new Map(scene.palette.map((p) => [p.name, p])),
    faces = []
  let total = 0,
    opaque = 0,
    ground = 0
  for (const [object, { mesh: m }] of scene.objects.entries()) {
    const points = [],
      adj = [],
      ids = slots(m)
    for (let i = 0; i < m.pos.length / 3; i++) {
      const p = mul(sub(pt(m, i), frame.center), 2 / frame.size)
      points.push(p)
      adj.push([])
      ground = Math.min(ground, p[1])
    }
    for (const [index, face] of m.faces.entries()) {
      const vertices = face.map((i) => points[i]),
        a = vertices[0]
      let n = [0, 0, 0]
      for (let j = 2; j < face.length; j++) n = add(n, cross(sub(vertices[j - 1], a), sub(vertices[j], a)))
      n = unit(n)
      for (const i of face) adj[i].push(n)
      const paint = palette.get(m.mats?.[ids[index]]) || {},
        color = m.faceColors?.[index] || paint.color || '#aaaaaa'
      const bytes = [1, 3, 5].map((i) => {
        const x = parseInt(color.slice(i, i + 2), 16) / 255
        return Math.sqrt(x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
      })
      const alpha = clamp(paint.alpha ?? 1),
        count = (face.length - 2) * 3
      bytes.push(alpha, paint.metal ?? 0, paint.rough ?? 0.5, (paint.emit ?? 0) / 16, 0)
      faces.push({
        object,
        index,
        vertices,
        n,
        adj,
        face,
        solid: alpha === 1,
        bytes: bytes.map((x) => Math.round(clamp(x) * 255)),
        soft: paint.soft ?? 0.5,
      })
      total += count
      if (alpha === 1) opaque += count
    }
  }
  const bytes = new Uint8Array(total * 32),
    floats = new Float32Array(bytes.buffer)
  let a = 0,
    b = opaque
  for (const f of faces) {
    const normals = f.face.map((i) =>
      f.soft
        ? unit(f.adj[i].reduce((r, n) => (dot(n, f.n) > 1 - 0.36 * f.soft ? add(r, n) : r), [0, 0, 0]))
        : f.n,
    )
    for (let j = 2; j < f.face.length; j++)
      for (const k of [0, j - 1, j]) {
        const i = f.solid ? a++ : b++
        floats.set(f.vertices[k], i * 8)
        floats.set(normals[k], i * 8 + 3)
        bytes.set(f.bytes, i * 32 + 24)
      }
    delete f.adj
  }
  return { bytes, opaque, ground: ground - 0.09, faces }
}
export function camera(e) {
  const a = (e.yaw * Math.PI) / 180,
    b = (e.pitch * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a),
    p = Math.sin(b),
    q = Math.cos(b)
  const right = [c, 0, -s],
    up = [-s * p, q, -c * p],
    forward = [-s * q, -p, -c * q]
  const eye = sub(e.focus, mul(forward, e.distance)),
    lens = e.h / 0.47
  function screen(x) {
    const v = sub(x, eye),
      z = dot(v, forward)
    return [e.w / 2 + (lens * dot(v, right)) / z, e.h / 2 - (lens * dot(v, up)) / z, z]
  }
  function pick(x, y) {
    const ray = add(forward, add(mul(right, (x - e.w / 2) / lens), mul(up, (e.h / 2 - y) / lens)))
    let hit = null,
      best = Infinity
    for (const f of e.gpu.faces) {
      const vs = f.vertices,
        a = vs[0],
        d = dot(ray, f.n)
      if (Math.abs(d) < 1e-10) continue
      const t = dot(sub(a, eye), f.n) / d
      if (t < 0.04 || t >= best) continue
      const pos = add(eye, mul(ray, t)),
        v = sub(pos, a)
      for (let i = 2; i < vs.length; i++) {
        const r = sub(vs[i - 1], a),
          l = sub(vs[i], a),
          det = dot(cross(r, l), f.n)
        const u = dot(cross(v, l), f.n) / det,
          w = dot(cross(r, v), f.n) / det
        if (u >= 0 && w >= 0 && u + w <= 1) {
          hit = { ...f, pos }
          best = t
          break
        }
      }
    }
    return hit
  }
  return { right, up, forward, screen, pick, lens }
}
