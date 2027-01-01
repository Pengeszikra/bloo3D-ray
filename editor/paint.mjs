// Draws the Spider-Paint HUD: the page's own elements (their text, classes and values), at the places
// and in the colours its stylesheet gives them, as triangles and glyphs for the native window.
// What is drawn is also what can be clicked: every element drawn leaves its rectangle in `rects`.
export let INK = '#f2ead3', BAR = 'rgba(11,11,10,0.62)' // (the page picks them for its sky)
export const BLOOD = '#dc1f3a' // the red of the web viewer's spider
export const TEAL = '#2fb8c0', PALETTE_W = 340
const ADVANCE = 0.6016 // SF Mono: every glyph is this wide, in ems
const CELL = 64, ATLAS = 2048, SLOTS = 1024

const colors = new Map()
export function color(text) {
  if (Array.isArray(text)) return text
  let c = colors.get(text)
  if (c) return c
  let m
  if (/^#[0-9a-f]{3,4}$/i.test(text)) text = '#' + [...text.slice(1)].map((x) => x + x).join('')
  if (/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(text)) c = [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16)).concat(text.length === 9 ? parseInt(text.slice(7), 16) : 255)
  else if ((m = /^rgba?\(([^)]*)\)$/.exec(text ?? ''))) ((c = m[1].split(',').map(Number)), (c[3] = Math.round((c[3] ?? 1) * 255)))
  else c = text === 'none' || text === 'transparent' ? [0, 0, 0, 0] : [255, 255, 255, 255]
  colors.set(text, c)
  return c
}
export const fade = (c, k) => ((c = color(c)), [c[0], c[1], c[2], Math.round(c[3] * k)])
export const hsl = (h) => [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return Math.round(255 * (0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))) }).concat(255)

// The outline of an SVG path as lists of points.
export function outline(d) {
  const out = []
  let run = null, x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, last = ''
  const t = (d ?? '').match(/[a-z]|-?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) ?? []
  let i = 0, op = ''
  const n = () => Number(t[i++])
  const to = (a, b) => (run || out.push((run = [[x, y]])), run.push([a, b]), (x = a), (y = b))
  const bez = (x1, y1, x2, y2, x3, y3) => {
    const x0 = x, y0 = y
    for (let k = 1; k <= 12; k++) {
      const s = k / 12, r = 1 - s
      to(r * r * r * x0 + 3 * r * r * s * x1 + 3 * r * s * s * x2 + s * s * s * x3, r * r * r * y0 + 3 * r * r * s * y1 + 3 * r * s * s * y2 + s * s * s * y3)
    }
  }
  while (i < t.length) {
    if (/[a-z]/i.test(t[i])) op = t[i++]
    const rel = op === op.toLowerCase(), o = op.toUpperCase(), bx = rel ? x : 0, by = rel ? y : 0
    if (o === 'M') ((x = bx + n()), (y = by + n()), (sx = x), (sy = y), out.push((run = [[x, y]])), (op = rel ? 'l' : 'L'))
    else if (o === 'L') to(bx + n(), by + n())
    else if (o === 'H') to(bx + n(), y)
    else if (o === 'V') to(x, by + n())
    else if (o === 'Z') (run && run.push([sx, sy]), (x = sx), (y = sy), (run = null))
    else if (o === 'C') { const a = [bx + n(), by + n(), bx + n(), by + n(), bx + n(), by + n()]; ((cx = a[2]), (cy = a[3]), bez(...a)) }
    else if (o === 'S') { const px = /[CS]/i.test(last) ? 2 * x - cx : x, py = /[CS]/i.test(last) ? 2 * y - cy : y, a = [bx + n(), by + n(), bx + n(), by + n()]; ((cx = a[0]), (cy = a[1]), bez(px, py, ...a)) }
    else if (o === 'Q' || o === 'T') {
      let qx, qy
      if (o === 'Q') ((qx = bx + n()), (qy = by + n()))
      else ((qx = /[QT]/i.test(last) ? 2 * x - cx : x), (qy = /[QT]/i.test(last) ? 2 * y - cy : y))
      const ex = bx + n(), ey = by + n()
      ;((cx = qx), (cy = qy), bez(x + ((qx - x) * 2) / 3, y + ((qy - y) * 2) / 3, ex + ((qx - ex) * 2) / 3, ey + ((qy - ey) * 2) / 3, ex, ey))
    } else if (o === 'A') {
      let rx = Math.abs(n()), ry = Math.abs(n())
      const turn = (n() * Math.PI) / 180, large = n(), sweep = n(), ex = bx + n(), ey = by + n()
      const c = Math.cos(turn), s = Math.sin(turn), dx = (x - ex) / 2, dy = (y - ey) / 2, px = c * dx + s * dy, py = -s * dx + c * dy
      const grow = (px * px) / (rx * rx) + (py * py) / (ry * ry)
      if (grow > 1) ((rx *= Math.sqrt(grow)), (ry *= Math.sqrt(grow)))
      const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px) / (rx * rx * py * py + ry * ry * px * px || 1)))
      const ux = (k * rx * py) / ry, uy = (-k * ry * px) / rx, mx = c * ux - s * uy + (x + ex) / 2, my = s * ux + c * uy + (y + ey) / 2
      const a0 = Math.atan2((py - uy) / ry, (px - ux) / rx)
      let da = Math.atan2((-py - uy) / ry, (-px - ux) / rx) - a0
      if (sweep && da < 0) da += 2 * Math.PI
      if (!sweep && da > 0) da -= 2 * Math.PI
      const steps = Math.max(4, Math.ceil(Math.abs(da) * 6))
      for (let j = 1; j <= steps; j++) { const w = a0 + (da * j) / steps; to(mx + c * rx * Math.cos(w) - s * ry * Math.sin(w), my + s * rx * Math.cos(w) + c * ry * Math.sin(w)) }
    } else i++
    last = op
  }
  return out
}

export class Painter {
  slots = new Map()
  hits = [] // (the mouse may come before the first frame)
  rects = new Map()
  begin(w, h, scale) {
    Object.assign(this, { w, h, scale, orders: [], rects: new Map(), hits: [], batches: [], verts: 0, alpha: 1 })
    this.grow ??= new ArrayBuffer(1 << 20)
    this.f = new Float32Array(this.grow)
    this.u = new Uint32Array(this.grow)
    if (this.slots.size > SLOTS - 200) this.slots.clear()
    this.clip()
  }
  clip(x = 0, y = 0, w = this.w, h = this.h) {
    this.area = [x, y, w, h]
    this.batches.push([Math.round(x), Math.round(y), Math.round(w), Math.round(h), 0])
  }
  vertex(x, y, u, v, c) {
    if ((this.verts + 1) * 20 > this.grow.byteLength) {
      const next = new ArrayBuffer(this.grow.byteLength * 2)
      new Uint8Array(next).set(new Uint8Array(this.grow))
      this.grow = next
      this.f = new Float32Array(next)
      this.u = new Uint32Array(next)
    }
    const i = this.verts++ * 5
    this.f[i] = x
    this.f[i + 1] = y
    this.f[i + 2] = u
    this.f[i + 3] = v
    this.u[i + 4] = c[0] | (c[1] << 8) | (c[2] << 16) | (Math.round(c[3] * this.alpha) << 24)
    this.batches[this.batches.length - 1][4]++
  }
  tri(a, b, d, ca, cb = ca, cd = ca) {
    this.vertex(a[0], a[1], -1, -1, ca)
    this.vertex(b[0], b[1], -1, -1, cb)
    this.vertex(d[0], d[1], -1, -1, cd)
  }
  quad(a, b, c, d, col) {
    this.tri(a, b, c, col)
    this.tri(a, c, d, col)
  }
  round(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2)
    if (r < 0.5) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
    const out = [], n = Math.max(4, Math.min(24, Math.ceil(r * 0.8)))
    for (const [cx, cy, a] of [[x + w - r, y + r, -1], [x + w - r, y + h - r, 0], [x + r, y + h - r, 1], [x + r, y + r, 2]])
      for (let i = 0; i <= n; i++) { const t = ((a + i / n) * Math.PI) / 2; out.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]) }
    return out
  }
  box(x, y, w, h, { fill, r = 0, stroke, sw = 1, dash } = {}) {
    if (fill) this.convex(this.round(x, y, w, h, r), color(fill))
    if (stroke) {
      const p = this.round(x + sw / 2, y + sw / 2, w - sw, h - sw, r - sw / 2)
      this.line([...p, p[0]], sw, stroke, dash)
    }
  }
  convex(p, col) {
    for (let i = 2; i < p.length; i++) this.tri(p[0], p[i - 1], p[i], col)
  }
  gradient(x, y, w, h, stops, down = false) {
    stops.slice(1).forEach((b, i) => {
      const a = stops[i], n = stops.length - 1, ca = color(a), cb = color(b)
      const q = down ? [[x, y + (h * i) / n], [x + w, y + (h * i) / n], [x + w, y + (h * (i + 1)) / n], [x, y + (h * (i + 1)) / n]] : [[x + (w * i) / n, y + h], [x + (w * i) / n, y], [x + (w * (i + 1)) / n, y], [x + (w * (i + 1)) / n, y + h]]
      this.tri(q[0], q[1], q[2], ca, ca, cb)
      this.tri(q[0], q[2], q[3], ca, cb, cb)
    })
  }
  disc(x, y, r, col) {
    this.convex(this.round(x - r, y - r, 2 * r, 2 * r, r), color(col))
  }
  ring(x, y, r, sw, col) {
    this.box(x - r - sw / 2, y - r - sw / 2, 2 * r + sw, 2 * r + sw, { r: r + sw / 2, stroke: col, sw })
  }
  line(points, width, col, dash) {
    const c = color(col), h = width / 2
    let run = 0, on = true, left = dash ? dash[0] : Infinity
    for (let i = 1; i < points.length; i++) {
      let [x, y] = points[i - 1]
      const [X, Y] = points[i], l = Math.hypot(X - x, Y - y)
      if (l < 1e-6) continue
      const ux = (X - x) / l, uy = (Y - y) / l
      if (l > 20000) continue
      for (let at = 0; at < l; ) {
        const step = Math.min(left, l - at)
        if (on) {
          const x1 = x + ux * step, y1 = y + uy * step
          this.quad([x - uy * h, y + ux * h], [x1 - uy * h, y1 + ux * h], [x1 + uy * h, y1 - ux * h], [x + uy * h, y - ux * h], c)
          if (!dash && width >= 2 && i > 1 && at === 0) this.disc(x, y, h, c)
        }
        ;((x += ux * step), (y += uy * step), (at += step), (left -= step))
        if (dash && left <= 1e-6) ((run = (run + 1) % dash.length), (left = dash[run]), (on = !on))
      }
    }
  }
  // Even-odd fill of any outline, cut into bands between its corners.
  fill(runs, col) {
    const c = color(col), edges = []
    for (const r of runs) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if (a[1] !== b[1]) edges.push(a[1] < b[1] ? [a, b] : [b, a]) }
    const ys = [...new Set(edges.flatMap(([a, b]) => [a[1], b[1]]))].sort((a, b) => a - b)
    const at = ([a, b], y) => a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])
    for (let i = 1; i < ys.length; i++) {
      const y0 = ys[i - 1], y1 = ys[i], mid = (y0 + y1) / 2
      const cross = edges.filter(([a, b]) => a[1] < mid && b[1] > mid).sort((p, q) => at(p, mid) - at(q, mid))
      for (let k = 0; k + 1 < cross.length; k += 2) this.quad([at(cross[k], y0), y0], [at(cross[k + 1], y0), y0], [at(cross[k + 1], y1), y1], [at(cross[k], y1), y1], c)
    }
  }
  width(text, size, spacing = 0) {
    let n = 0
    for (const ch of text) if (ch !== '\u20d7') n++
    return n * (size * ADVANCE + spacing)
  }
  // Text centred on the line y; returns where it ends.
  text(text, x, y, { size = 13, weight = 500, col = INK, align = 'left', spacing = 0, max = Infinity } = {}) {
    text = String(text)
    const one = size * ADVANCE + spacing
    if (this.width(text, size, spacing) > max) text = [...text].slice(0, Math.max(0, Math.floor(max / one) - 1)).join('') + '…'
    const w = this.width(text, size, spacing)
    if (align === 'center') x -= (w - spacing) / 2
    if (align === 'right') x -= w
    const c = color(col), s = this.scale, px = Math.round(size * s), base = Math.round((y + size * 0.355) * s), q = CELL / ATLAS
    for (const ch of text) {
      if (ch === '\u20d7') continue
      if (ch !== ' ' && ch !== '\u00a0') {
        const cp = ch.codePointAt(0), key = `${cp}|${px}|${weight}`
        let slot = this.slots.get(key)
        if (slot === undefined) {
          slot = this.slots.size
          this.slots.set(key, slot)
          this.orders.push(slot, cp, px, weight)
        }
        const u = (slot % 32) * q, v = Math.floor(slot / 32) * q
        const x0 = (Math.round(x * s) - 8) / s, y0 = (base - 44) / s, d = CELL / s
        this.vertex(x0, y0, u, v, c), this.vertex(x0 + d, y0, u + q, v, c), this.vertex(x0 + d, y0 + d, u + q, v + q, c)
        this.vertex(x0, y0, u, v, c), this.vertex(x0 + d, y0 + d, u + q, v + q, c), this.vertex(x0, y0 + d, u, v + q, c)
      }
      x += one
    }
    return x
  }
  // An element was drawn here: it answers clicks there, inside the clip.
  hit(el, x, y, w, h, solid = true) {
    if (!el) return
    this.rects.set(el, { x, y, width: w, height: h })
    if (solid) this.hits.push([el, Math.max(x, this.area[0]), Math.max(y, this.area[1]), Math.min(x + w, this.area[0] + this.area[2]), Math.min(y + h, this.area[1] + this.area[3])])
  }
  at(x, y) {
    for (let i = this.hits.length; i--; ) { const [el, x0, y0, x1, y1] = this.hits[i]; if (x >= x0 && x < x1 && y >= y0 && y < y1) return el }
    return null
  }
  // An SVG element tree; `style(el)` gives { fill, stroke, width, dash, size, weight } or null (not drawn).
  svg(root, style, map = [1, 1, 0, 0]) {
    const on = (m, [x, y]) => [x * m[0] + m[2], y * m[1] + m[3]]
    const num = (el, k) => Number(el.getAttribute(k) ?? 0)
    const walk = (el, m, hidden) => {
      const v = el.getAttribute('visibility')
      hidden = v === 'hidden' || (v !== 'visible' && hidden)
      if (el.style.display === 'none') return
      const t = /translate\(\s*([-\d.e]+)[ ,]+([-\d.e]+)/.exec(el.getAttribute('transform') ?? '')
      if (t) m = [m[0], m[1], m[2] + Number(t[1]) * m[0], m[3] + Number(t[2]) * m[1]]
      const s = hidden ? null : style(el)
      if (s) {
        let runs = null
        const tag = el.localName
        if (tag === 'path') runs = outline(el.getAttribute('d')).map((r) => r.map((p) => on(m, p)))
        else if (tag === 'line') runs = [[on(m, [num(el, 'x1'), num(el, 'y1')]), on(m, [num(el, 'x2'), num(el, 'y2')])]]
        else if (tag === 'rect') { const [x, y] = on(m, [num(el, 'x'), num(el, 'y')]); runs = [this.round(x, y, num(el, 'width') * m[0], num(el, 'height') * m[1], num(el, 'rx') * m[0])]; runs[0].push(runs[0][0]) }
        else if (tag === 'circle') { const [x, y] = on(m, [num(el, 'cx'), num(el, 'cy')]), r = (s.r ?? num(el, 'r')) * m[0]; runs = [this.round(x - r, y - r, 2 * r, 2 * r, r)]; runs[0].push(runs[0][0]) }
        else if (tag === 'text') { const [x, y] = on(m, [num(el, 'x'), num(el, 'y')]); if (s.halo) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) this.text(el.textContent, x + a, y + b, { size: s.size, weight: s.weight, col: s.halo, align: 'center' }); this.text(el.textContent, x, y, { size: s.size, weight: s.weight, col: s.fill, align: 'center' }) }
        if (runs) {
          if (s.fill && s.fill !== 'none') this.fill(runs, s.fill)
          if (s.stroke && s.stroke !== 'none') {
            const dash = s.dash
            if (s.shade) for (const r of runs) this.line(r, s.width + 2.4, 'rgba(0,0,0,0.38)', dash)
            for (const r of runs) this.line(r, s.width, s.stroke, dash)
          }
        }
      }
      for (const c of el.children) walk(c, m, hidden)
    }
    walk(root, map, false)
  }
}

// ---- the page
const has = (el, c) => (el?.getAttribute('class') ?? '').split(/\s+/).includes(c)
const shown = (el) => Boolean(el && !el.hidden && el.style.display !== 'none' && el.style.visibility !== 'hidden')
const inline = (el, k) => new RegExp(`(?:^|;)\\s*${k}\\s*:\\s*([^;]+)`).exec(el.getAttribute('style') ?? '')?.[1].trim()
const own = (el) => el.childNodes.filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim()
const PIPETTE = outline('M14.5 4.5l5 5M17 2.5a2.1 2.1 0 0 1 3 3l-2.5 2.5-3-3zM14.5 5.5l-9 9-1 4.5 4.5-1 9-9')

export function gizmoStyle(el) {
  const up = (c) => { for (let n = el; n?.getAttribute; n = n.parentNode) if (has(n, c)) return true; return false }
  if (has(el, 'gg-hit') || has(el, 'gg-hitc')) return null
  const ink = up('gg-x') ? '#ff6b6b' : up('gg-y') ? '#69db7c' : up('gg-z') ? '#74c0fc' : INK
  if (up('gg-key')) return el.localName === 'text' ? { fill: ink, size: 14, weight: 600 } : el.localName === 'circle' ? { fill: 'rgba(0,0,0,0.45)', stroke: ink, width: up('hot') ? 3.2 : 1.8 } : null
  if (has(el, 'gg-line')) return { stroke: ink, width: up('lock') ? 4.2 : up('hot') ? 3.6 : has(el, 'gg-dash') ? 1.8 : 2.2, dash: has(el, 'gg-dash') ? [7, 6] : null, shade: true }
  if (has(el, 'gg-fill') || has(el, 'gg-dot')) return { fill: ink, ...(has(el, 'gg-dot') ? { r: has(el, 'hot') ? 9.5 : 7 } : {}) }
  return null
}
export function rulerStyle(el) {
  const up = (c) => { for (let n = el; n?.getAttribute; n = n.parentNode) if (has(n, c)) return true; return false }
  const ink = up('gg-x') ? '#ff6b6b' : up('gg-y') ? '#69db7c' : up('gg-z') ? '#74c0fc' : '#ffd43b'
  if (up('rl-band')) return { fill: `rgba(255,212,59,${up('hot') ? 0.3 : 0.16})`, stroke: 'rgba(255,212,59,0.55)', width: 1 }
  if (up('rl-edge')) return { stroke: ink, width: 2.4, shade: true }
  if (up('rl-stub')) return { stroke: ink, width: 2.2, shade: true }
  if (up('rl-tick')) return { stroke: ink, width: 1.6, shade: true }
  if (up('rl-end')) return { fill: has(el, 'stuck') ? ink : '#1b1b14', stroke: ink, width: 2.4, ...(has(el, 'hot') && el.localName === 'circle' ? { r: 10 } : {}) }
  if (el.localName === 'text') return up('rl-dim') ? { fill: ink, size: 12, weight: 700, halo: 'rgba(0,0,0,0.8)' } : up('rl-pill') ? { fill: ink, size: 13, weight: 700 } : { fill: ink, size: 11, weight: 600, halo: 'rgba(0,0,0,0.75)' }
  if (up('rl-pill')) return el.localName === 'rect' ? { fill: 'rgba(20,20,14,0.82)', stroke: ink, width: 1.2 } : null
  if (up('rl-dim')) return el.localName === 'path' ? { stroke: ink, width: 2.2, dash: [6, 4], shade: true } : el.localName === 'circle' ? { fill: ink } : null
  return null
}

// The marks the page hands its GPU (cross, target, origin, selection): screen lines over the picture.
export function marks(P, list, cam, x0, y0, fallback) {
  const near = 1e-6
  const see = (p) => { const d = [p[0] - cam.eye[0], p[1] - cam.eye[1], p[2] - cam.eye[2]]; const dot = (v) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2]; return [dot(cam.r), dot(cam.u), dot(cam.f)] }
  const put = (v) => [x0 + cam.size / 2 + (v[0] / v[2]) * cam.k, y0 + cam.size / 2 - (v[1] / v[2]) * cam.k]
  for (const m of list) {
    const c = fade(m.color ?? fallback, m.opacity ?? 1), w = m.width ?? 2
    if (!c[3]) continue
    for (const [p, q] of m.lines) {
      let a = see(p), b = see(q)
      const n = Math.max(near, 1e-4 * Math.max(Math.abs(a[2]), Math.abs(b[2])))
      if (a[2] < n && b[2] < n) continue
      const cut = (s, t) => { const k = (n - s[2]) / (t[2] - s[2]); return [s[0] + (t[0] - s[0]) * k, s[1] + (t[1] - s[1]) * k, n] }
      if (a[2] < n) a = cut(a, b)
      else if (b[2] < n) b = cut(b, a)
      const A = put(a), B = put(b)
      if (Math.hypot(A[0] - B[0], A[1] - B[1]) < 0.3) { if (p === q || (p[0] === q[0] && p[1] === q[1] && p[2] === q[2])) P.disc(A[0], A[1], w / 2, c); continue }
      // a line far past the window's edge is cut to it, so its direction stays exact
      const seg = inside(A, B, P.w, P.h)
      if (seg) P.line(seg, w, c)
    }
  }
}
export function inside([ax, ay], [bx, by], w, h) {
  let t0 = 0, t1 = 1
  const dx = bx - ax, dy = by - ay
  for (const [p, q] of [[-dx, ax + 60], [dx, w + 60 - ax], [-dy, ay + 60], [dy, h + 60 - ay]]) {
    if (p === 0) { if (q < 0) return null } else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r) }
  }
  return t0 <= t1 ? [[ax + dx * t0, ay + dy * t0], [ax + dx * t1, ay + dy * t1]] : null
}

// Runs of text with their looks, for the readouts (b, i, small and span inside a row).
function runs(el, look, rule, out = []) {
  for (const n of el.childNodes) {
    if (n.nodeType === 3) n.data.replace(/\s+/g, ' ') && out.push([n.data.replace(/[ \n\t]+/g, ' '), look])
    else if (n.nodeType === 1 && !n.hidden && n.style.display !== 'none') runs(n, rule(n, look), rule, out)
  }
  return out
}
const wide = (P, list) => list.reduce((t, [s, l]) => t + P.width(s, l.size), 0)
const write = (P, list, x, y, max = Infinity) => { for (const [s, l] of list) { const left = max - x; if (left <= 0) break; x = P.text(s, x, y, { ...l, max: left }) } return x }

// The panel in the column at the right, when one is open.
export const side = (doc) => (has(doc.body, 'pal') ? ['palette', 'charPanel'].map((id) => doc.getElementById(id)).find(shown) ?? null : null)

export function page(P, doc, { scroll, focus, caret, list }) {
  const $ = (id) => doc.getElementById(id), sky = doc.documentElement.style
  INK = sky.getPropertyValue?.('--hudInk') || '#f2ead3'
  BAR = sky.getPropertyValue?.('--hudBar') || 'rgba(11,11,10,0.62)'
  const body = doc.body, on = (c) => has(body, c)
  const pal = side(doc), W = pal ? P.w - PALETTE_W : P.w, H = P.h
  const hud = $('gameHud'), q = (s) => hud.querySelector(s), editing = has(hud, 'editing')
  const stage = $('stage')
  P.hit(stage, 0, 0, W, H)
  if (on('zen')) {
    // the sleeping spider: back out of zen
    const el = $('zenOff')
    overlay(P, doc)
    P.alpha = 0.8
    const s = el.querySelector('svg')
    if (s) P.svg(s, (n) => (n.localName === 'path' ? { fill: INK } : null), [38 / 162, 38 / 162, W - 50 - 8 * (38 / 162), 14])
    P.alpha = 1
    P.hit(el, W - 58, 8, 50, 40)
  } else {
    if (!shown($('loader'))) spider(P, $('startSpider'), W, H)
    overlay(P, doc)
    readouts(P, doc, W, H, editing, pal)
    if (on('hud')) keys(P, hud, q, W, H, editing, pal)
  }
  if (pal) (pal.id === 'palette' ? palette : characters)(P, doc, W, H, scroll, focus, caret)
  thickness(P, doc, focus, caret)
  const ask = $('ggAsk')
  if (shown(ask) && ask.parentNode) {
    const x = parseFloat(ask.style.left) || 0, y = parseFloat(ask.style.top) || 0
    P.box(x, y, 196, 30, { fill: 'rgba(0,0,0,0.72)', r: 6, stroke: has(ask, 'bad') ? '#ff6b6b' : INK, sw: 1.5 })
    P.text(ask.value + (focus === ask && caret ? '▏' : ''), x + 9, y + 15, { size: 14 })
    P.hit(ask, x, y, 196, 30)
  }
  const words = $('textBox')
  if (shown(words)) {
    // the words of a text model: the box grows with its lines
    const w = Math.min(530, W * 0.8), say = words.value + (focus === words && caret ? '▏' : '')
    const lines = say.split('\n').flatMap((l) => (l ? wrap(P, l, 14, w - 24) : [''])), h = Math.max(1, lines.length) * 19 + 16, x = (W - w) / 2, y = H - 96 - h
    P.box(x, y, w, h, { fill: '#14160f', r: 6, stroke: TEAL, sw: 1.5 })
    if (!words.value) P.text(words.placeholder, x + 12, y + 17.5, { size: 13, col: '#757575', max: w - 24 })
    lines.forEach((l, i) => P.text(l, x + 12, y + 17.5 + i * 19, { size: 14 }))
    P.hit(words, x, y, w, h)
  }
  const bool = $('boolq')
  if (shown(bool)) panel(P, bool, W / 2 - 230, H - 72 - 104, 460, { fill: '#121210', line: '#3a382d', r: 6, pad: 10, flex: true })
  finder(P, doc, W, H, focus, caret)
  if (list && P.rects.has(list)) options(P, list, H, scroll)
  for (const id of ['helpPanel', 'keypanel']) if (shown($(id))) reader(P, $(id), scroll)
  const toast = $('cmdToast')
  if (toast) {
    const look = { busy: ['#24303a', '#cfe6f0'], ok: ['#1d3a26', '#c9f2d4'], info: ['#33332c', '#e6e2d0'], err: ['#5a1c10', '#ffd9cc'] }[toast.className] ?? ['#33332c', '#e6e2d0']
    const lines = wrap(P, toast.textContent, 14, Math.min(612, W * 0.92 - 28)), w = Math.max(...lines.map((l) => P.width(l, 14))) + 28, h = lines.length * 20 + 16
    P.box((P.w - w) / 2, H - 150 - h, w, h, { fill: look[0], r: 6 })
    lines.forEach((l, i) => P.text(l, (P.w - w) / 2 + 14, H - 150 - h + 18 + i * 20, { size: 14, col: look[1] }))
  }
  const load = $('loader')
  if (shown(load)) {
    const a = load.querySelector('span')?.textContent.toUpperCase() ?? '', b = load.querySelector('em')?.textContent ?? ''
    const w = Math.max(P.width(a, 12, 1.9), P.width(b, 11), 96) + 40, y = H / 2 + 4
    P.box(W / 2 - w / 2, H / 2 - 62, w, 120, { fill: '#0a0b09cc', r: 14 })
    wheel(P, W / 2, H / 2 - 26, 20, has(load, 'busy') ? null : Number($('loaderWeb')?.style.getPropertyValue('--p')) || 0)
    P.text(a, W / 2, y + 16, { size: 12, weight: 600, col: '#efe6cf', align: 'center', spacing: 1.9 })
    P.text(b, W / 2, y + 35, { size: 11, col: '#b4b7a9', align: 'center' })
  }
}
// The one sign that something is being made: a thin ring. `done` is 0..1, or null when it is not known.
export function wheel(P, x, y, r, done, now = performance.now()) {
  const arc = (from, to) => Array.from({ length: 49 }, (_, i) => { const a = (from + ((to - from) * i) / 48 - 0.25) * 2 * Math.PI; return [x + Math.cos(a) * r, y + Math.sin(a) * r] })
  const sw = r > 12 ? 2.5 : 2, turn = (now / 1100) % 1, end = (p, c) => P.disc(...p, sw / 2, c)
  P.line(arc(0, 1), sw, '#3b3c35')
  const line = done === null ? arc(turn, turn + 0.24) : arc(0, Math.max(0.002, Math.min(1, done)))
  P.line(line, sw, TEAL)
  end(line[0], TEAL)
  end(line.at(-1), TEAL)
}
// The realistic picture on its way: a ring in the middle until there is something to see, then a small one at the top.
export function progress(P, W, shown, done) {
  if (!shown) {
    P.disc(W / 2, P.h / 2, 38, '#0a0b09b8')
    return wheel(P, W / 2, P.h / 2, 20, null)
  }
  const full = done !== null && done >= 1, say = done === null ? 'rendering to Downloads' : full ? 'rendered · Esc' : `rendering ${Math.floor(done * 100)}%`
  const w = P.width(say, 11) + (full ? 24 : 46), x = (W - w) / 2
  P.box(x, 12, w, 26, { fill: '#0a0b09b8', r: 13 })
  if (!full) wheel(P, x + 16, 25, 6, done)
  P.text(say, x + (full ? 12 : 30), 25, { size: 11, col: '#efe6cf' })
}
function overlay(P, doc) {
  const $ = (id) => doc.getElementById(id)
  const area = $('selArea')
  if (area) P.svg(area, (el) => (el.localName === 'path' ? { fill: 'rgba(34,184,207,0.12)', stroke: '#22b8cf', width: 1.5, dash: [5, 4] } : null))
  if (shown($('ruler'))) P.svg($('ruler'), rulerStyle)
  if (shown($('ggGizmo'))) P.svg($('ggGizmo'), gizmoStyle)
}
function spider(P, el, W, H) {
  if (!shown(el) || has(el, 'gone')) return
  const w = Math.min(W * 0.36, 220)
  emblem(P, el, W / 2, H * 0.46 - (w * 122) / 162 / 2, w)
}
// The spider in Blood's red, under it the version and what drives it.
function emblem(P, el, cx, top, w) {
  const svg = el.querySelector('svg'), ver = el.querySelector('.logoVer')
  const v = (svg?.getAttribute('viewBox') ?? '8 2 162 122').split(/\s+/).map(Number), k = w / v[2], h = v[3] * k
  if (svg) P.svg(svg, (n) => (n.localName === 'path' ? { fill: BLOOD } : null), [k, k, cx - w / 2 - v[0] * k, top - v[1] * k])
  if (!ver) return
  const words = `${ver.textContent} powered by `.trimStart(), y = top + h + 18, x = cx - (P.width(words, 15) + 19) / 2
  P.alpha = 0.6
  P.text(words, x, y, { size: 15 })
  P.alpha = 1
  P.text('🩸', x + P.width(words, 15), y, { size: 15, col: BLOOD })
}
function readouts(P, doc, W, H, editing, pal) {
  const $ = (id) => doc.getElementById(id)
  const plain = has(doc.body, 'pale-sky') ? '#15171a' : has(doc.body, 'vivid-sky') ? '#ffffff' : null, ink = plain ?? '#e6e6e6'
  const rule = (el, l) => (el.localName === 'b' ? { ...l, weight: 600, col: plain ?? '#e4dfbc' } : has(el, 'cat') ? { ...l, col: fade(l.col, 0.6) } : l)
  if (!editing) {
    // what is under the cross, top left
    let y = 44 + 8.7
    for (const row of $('hud').children) {
      const lock = has(row, 'lock'), look = { size: 12, weight: 500, col: lock ? '#4dabf7' : ink }, kids = row.children
      if (has(row, 'info')) { for (const l of wrap(P, row.textContent, 11, 300)) (P.text(l, 14, y, { ...look, size: 11, col: fade(ink, 0.75) }), (y += 15)); continue }
      if (kids[0]) {
        const right = kids.length > 1 ? runs(kids[1], rule(kids[1], look), rule) : []
        const rw = wide(P, right)
        write(P, runs(kids[0], rule(kids[0], look), rule), 14, y, 14 + (kids.length > 1 ? 220 - rw - 14 : 420))
        if (right.length) write(P, right, 234 - rw, y)
      }
      y += 20.4
    }
    // the flight, top right
    y = 62 + 8.7
    for (const row of $('flight').children) {
      const vec = has(row, 'vec'), small = (el, l) => (el.localName === 'small' ? { ...l, size: 10, weight: 400, col: fade(l.col, 0.65) } : rule(el, l))
      const list = runs(row, { size: vec ? 10.8 : 12, weight: 500, col: has(row, 'lock') ? '#4dabf7' : fade(ink, vec ? 0.75 : 1) }, small)
      write(P, list, (pal ? W - 44 : W - 66) - wide(P, list), y)
      y += 17.4
    }
  }
  const bar = $('editbar')
  if (shown(bar)) {
    const text = [...bar.children].filter((c) => !has(c, 'modes') && shown(c)).map((c) => c.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join('  ')
    const lines = wrap(P, text, 12, Math.max(260, W - 440))
    lines.forEach((l, i) => P.text(l, W / 2 + 30 - (pal ? 0 : 0), H - 146 - (lines.length - 1 - i) * 17, { size: 12, align: 'center' }))
  }
  // the strip along the bottom: the note, the surface, objects, faces
  const read = doc.querySelector('footer.console .read')
  const strip = []
  for (const s of read?.children ?? []) {
    if (s.hidden || s.querySelector('#yaw, #pitch, #speed, #pick') || /webgpu|webgl/i.test(s.textContent)) continue
    const live = s.querySelector('#live')
    if (live && !live.textContent) continue
    const list = runs(s, { size: 9, weight: 500, col: INK, up: !live }, (el, l) => (el.localName === 'b' ? { ...l, size: 10, weight: 600, up: false } : l)).map(([t, l]) => [l.up ? t.toUpperCase() : t, l])
    strip.push([live ? -2 : has(s, 'surface') ? -1 : 0, list])
  }
  strip.sort((a, b) => a[0] - b[0])
  const total = strip.reduce((t, [, l]) => t + wide(P, l) + 12, -12)
  let x = Math.max(8, (W - total) / 2)
  for (const [, l] of strip) x = write(P, l, x, H - 9) + 12
}

// one key of the HUD: its label, the small word under it, teal and underlined while it is on
function key(P, el, x, y, w, h, { size = 13, weight = 600, bar, r = 7, on = has(el, 'on'), spacing = 0, col = INK } = {}) {
  if (bar) P.box(x, y, w, h, { fill: BAR, r: bar })
  if (P.down === el) P.box(x, y, w, h, { fill: fade(INK, 0.18), r })
  const small = el.querySelector('small'), c = on ? TEAL : col
  P.text(own(el), x + w / 2, y + h / 2 - (small ? 4 : 0), { size, weight, col: c, align: 'center', spacing })
  if (small) P.text(small.textContent, x + w / 2, y + h / 2 + 6.5, { size: 8, weight: 500, col: fade(c, 0.75), align: 'center' })
  if (on) P.box(x, y + h - 2, w, 2, { fill: TEAL })
  P.hit(el, x, y, w, h)
}
const pencil = (P, x, y, s, col) => { for (const r of PIPETTE) P.line(r.map(([a, b]) => [x + (a * s) / 24, y + (b * s) / 24]), (1.8 * s) / 24, col) }
function keys(P, hud, q, W, H, editing, pal) {
  const closed = has(hud, 'botclosed'), stick = Math.max(110, Math.min(170, Math.min(P.w, H) * 0.3))
  // top right: zen, Enter
  let x = W - 10 - 6
  const top = [q('.enter'), q('.zen')]
  const sizes = top.map((el) => P.width(own(el), 13) + 20)
  P.box(W - 10 - 12 - 2 - sizes[0] - sizes[1], 10, sizes[0] + sizes[1] + 14, 40, { fill: BAR, r: 10 })
  top.forEach((el, i) => ((x -= sizes[i]), key(P, el, x, 14, sizes[i], 32), (x -= 2)))
  // top left: the modes that are on, then the edit's select modes and axis locks
  x = 10
  for (const m of q('.modes').children) {
    const t = m.textContent, w = Math.max(26, P.width(t, 12) + 10), y = editing || has(hud, 'ggfree') ? 19 : 10
    P.box(x, y, w, 26, { fill: inline(m, '--m') ?? '#fff', r: 6 })
    P.text(t, x + w / 2, y + 13, { size: 12, weight: 700, col: inline(m, 'color') ?? '#111', align: 'center' })
    P.hit(m, x, y, w, 26)
    x += w + 4
  }
  x += 2
  const free = has(hud, 'ggfree') && !editing, folded = has(hud, 'toolsclosed')
  if (editing) (key(P, q('.fold.tools'), x, 19, 22, 26, { size: 12, bar: 7 }), (x += 28))
  if ((editing && !folded) || free) {
    const list = q('.etop').children.filter((el) => !free || el.getAttribute('data-axis'))
    const w = list.reduce((t, el) => t + (el.localName === 'i' ? 11 : 38) + 2, 10)
    P.box(x, 10, w, 44, { fill: BAR, r: 10 })
    let at = x + 6
    for (const el of list) {
      if (el.localName === 'i') (P.box(at + 5, 22, 1, 20, { fill: fade(INK, 0.35) }), (at += 13))
      else (key(P, el, at, 14, 38, 36, { size: 12 }), (at += 40))
    }
  }
  if (editing && !folded) {
    const rows = Math.max(1, Math.floor((H - 52 - stick - 60 + 6) / 46))
    q('.etools').children.forEach((el, i) => key(P, el, 10 + Math.floor(i / rows) * 50, 62 + (i % rows) * 46, 42, 40, { size: 12, bar: 8, r: 8 }))
  }
  // the sticks
  if (!closed)
    for (const [cls, cx] of [['l', 14], ['r', W - 14 - stick]]) {
      const el = q(`.stick.${cls}`), y = H - 14 - 18 - stick, c = cx + stick / 2, cy = y + stick / 2
      const t = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(el.querySelector('i').style.transform ?? '')
      P.ring(c, cy, stick / 2 - 0.75, 1.5, INK)
      const kx = c + (t ? Number(t[1]) : 0), ky = cy + (t ? Number(t[2]) : 0), r = stick * 0.19
      if (has(el, 'held')) P.disc(kx, ky, r, fade(INK, 0.18))
      P.ring(kx, ky, r, 1.5, INK)
      P.text(el.querySelector('b').textContent, c, y - 9, { size: 10, weight: 600, col: fade(INK, 0.8), align: 'center' })
      P.hit(el, cx, y, stick, stick)
    }
  // the keys between them
  const mid = q('.mid'), open = has(mid, 'open'), gg = has(q('.ggkey'), 'on')
  const list = mid.children.filter((el) => {
    if (el.style.display === 'none' || el.hidden) return false
    if (closed) return has(el, 'fold')
    if (has(el, 'charkey') || has(el, 'bladekey') || has(el, 'vvkey') || el.getAttribute('data-key') === 'H') return false
    if (editing && (has(el, 'lightkey') || has(el, 'edgekey'))) return false
    return !has(el, 'x') || open || (gg && has(el, 'dkey'))
  })
  const size = (el) => (has(el, 'sep') ? 11 : has(el, 'fold') ? 28 : Math.max(34, P.width(own(el), 13, 0.52) + 18))
  const w = list.reduce((t, el) => t + size(el) + 2, 10)
  x = W / 2 - w / 2
  P.box(x, H - 28 - 40, w, 40, { fill: BAR, r: 10 })
  x += 6
  for (const el of list) {
    const s = size(el)
    if (has(el, 'sep')) P.box(x + 5, H - 57, 1, 18, { fill: fade(INK, 0.35) })
    else key(P, el, x, H - 64, s, 32, { spacing: 0.52, col: has(el, 'fold') ? fade(INK, 0.7) : has(el, 'morekey') && open ? TEAL : INK, size: has(el, 'fold') ? 12 : 13 })
    x += s + 2
  }
  // the materials, right
  if (!pal) {
    key(P, q('.fold.side'), W - 56, 58, 46, 28, { size: 12, bar: 8 })
    if (!has(hud, 'swclosed')) {
      const s = H <= 820 ? 26 : 34, gap = H <= 820 ? 4 : 6, pad = H <= 820 ? 5 : 6, all = q('.swatches').children
      const h = all.length * (s + gap) - gap + 2 * pad, x0 = W - 12 - s - 2 * pad
      P.box(x0, 92, s + 2 * pad, h, { fill: BAR, r: 10 })
      let y = 92 + pad
      for (const el of all) {
        if (has(el, 'more')) P.text('…', x0 + pad + s / 2, y + s / 2, { size: 12, weight: 600, align: 'center' })
        else if (has(el, 'pip')) { if (has(el, 'on')) P.box(x0 + pad, y, s, s, { fill: fade(INK, 0.26), r: 6 }); pencil(P, x0 + pad + s / 2 - 8, y + s / 2 - 8, 16, INK) }
        else {
          if (has(el, 'on')) P.box(x0 + pad - 4, y - 4, s + 8, s + 8, { stroke: INK, sw: 2, r: 9 })
          P.box(x0 + pad, y, s, s, { fill: inline(el, '--c') ?? '#888', r: 6 })
        }
        P.hit(el, x0 + pad, y, s, s)
        y += s + gap
      }
    }
  }
}

function slider(P, el, x, y, w, { track = 3, knob = 7.5, hue = false } = {}) {
  const lo = Number(el.min || 0), hi = Number(el.max || 100), t = Math.max(0, Math.min(1, (Number(el.value) - lo) / (hi - lo || 1)))
  const k = el.disabled ? 0.35 : 1, at = x + knob + t * (w - 2 * knob)
  if (hue) {
    const h = knob * 2
    P.gradient(x + h / 2, y - h / 2, w - h, h, ['#f00', '#ff0', '#0f0', '#0ff', '#00f', '#f0f', '#f00'])
    P.disc(x + h / 2, y, h / 2, '#f00')
    P.disc(x + w - h / 2, y, h / 2, '#f00')
    P.disc(at, y, knob, '#000')
    P.disc(at, y, knob - 2, '#fff')
  } else {
    P.box(x, y - track / 2, w, track, { fill: fade('#3a3d42', k), r: track / 2 })
    P.disc(at, y, knob, fade(TEAL, k))
  }
  P.hit(el, x, y - 9, w, 18)
}
function toggle(P, el, x, y, w = 34, h = 18) {
  const on = el.checked, r = h / 2 - 3
  P.box(x, y - h / 2, w, h, { fill: on ? TEAL : '#3a3d42', r: h / 2 })
  P.disc(on ? x + w - h / 2 : x + h / 2, y, r, on ? '#fff' : '#9aa0a6')
  P.hit(el, x, y - h / 2, w, h)
}
function field(P, el, x, y, w, focus, caret, { size = 13, align = 'right' } = {}) {
  const text = el.value, tail = focus === el && caret ? '▏' : ''
  if (text || tail) P.text(text + tail, align === 'right' ? x + w : x, y, { size, col: '#f2f2f2', align })
  else P.text(el.placeholder, align === 'right' ? x + w : x, y, { size, col: '#757575', align })
  P.box(x, y + size * 0.85, w, 1, { fill: focus === el ? TEAL : '#3a3d42' })
  P.hit(el, x, y - 10, w, 22)
}
function patch(P, m, x, y, w, h, r) {
  // a material's square: over a checker when see-through, with a sheen when metal
  const [hex, alpha, metal] = m
  if (alpha < 1) {
    P.box(x, y, w, h, { fill: '#cccccc', r })
    for (let j = 0; j * 4 < h; j++) for (let i = j % 2; i * 4 < w; i += 2) if (i * 4 + 4 <= w && j * 4 + 4 <= h && !(r && (i === 0 || i * 4 + 4 >= w) && (j === 0 || j * 4 + 4 >= h))) P.box(x + i * 4, y + j * 4, 4, 4, { fill: '#888888' })
  }
  P.box(x, y, w, h, { fill: fade(hex, alpha), r })
  if (metal) {
    const c = P.round(x, y, w, h, r), shade = ([, b]) => { const t = (b - y) / h; return t < 0.45 ? [255, 255, 255, Math.round(102 * (1 - t / 0.45))] : [0, 0, 0, Math.round((64 * (t - 0.45)) / 0.55)] }
    const mid = [x + w / 2, y + h * 0.45]
    c.forEach((p, i) => { const n = c[(i + 1) % c.length]; P.tri(mid, p, n, [255, 255, 255, 0], shade(p), shade(n)) })
  }
}
// the page writes a swatch's look into its background: the colour, a checker under it, a sheen over it
const swatch = (el) => {
  const b = el.style.background ?? '', hex = /linear-gradient\((#[0-9a-f]{8}),/i.exec(b)?.[1]
  return [hex ? hex.slice(0, 7) : /#[0-9a-f]{6}(?![0-9a-f])(?=[^#]*$)/i.exec(b)?.[0] ?? '#888888', hex ? parseInt(hex.slice(7), 16) / 255 : 1, b.includes('160deg')]
}
function palette(P, doc, X, H, scroll, focus, caret) {
  const $ = (id) => doc.getElementById(id), el = $('palette'), bodyEl = el.querySelector('.palbody')
  P.box(X, 0, PALETTE_W, H, { fill: '#0e0f10' })
  P.box(X, 0, 1, H, { fill: '#ffffff1a' })
  P.hit(el, X, 0, PALETTE_W, H)
  const L = X + 21, R = X + PALETTE_W - 20, w = R - L
  P.text('Material', L, 34, { size: 19, weight: 600, col: '#f2f2f2', spacing: 0.38 })
  P.text('✕', R - 16, 34, { size: 20, col: '#e8e8e8', align: 'center' })
  P.hit($('palClose'), R - 32, 18, 32, 32)
  const foot = H - 66, top = 58
  P.clip(X, top, PALETTE_W, foot - top)
  P.hit(bodyEl, X, top, PALETTE_W, foot - top)
  let y = top + 6 - scroll(bodyEl)
  const start = y
  P.disc(L + 8, y + 18, 8, $('curDot').style.background ?? '#888')
  P.text($('current').textContent, L + 26, y + 18, { size: 13, col: '#e8e8e8', max: w - 70 })
  const pick = $('pickMat')
  if (has(pick, 'on')) P.box(R - 32, y + 2, 32, 32, { fill: TEAL, r: 8 })
  pencil(P, R - 26, y + 8, 20, has(pick, 'on') ? '#04181a' : '#e8e8e8')
  P.hit(pick, R - 32, y + 2, 32, 32)
  y += 48
  const cell = (w - 40) / 6
  $('swatches').children.forEach((b, i) => {
    const x = L + (i % 6) * (cell + 8), t = y + Math.floor(i / 6) * (cell + 8)
    if (has(b, 'add')) (P.box(x, t, cell, cell, { stroke: '#ffffff30', r: 6, dash: [3, 3] }), P.text('+', x + cell / 2, t + cell / 2, { size: 16, weight: 600, col: '#c9ccd1', align: 'center' }))
    else patch(P, swatch(b), x, t, cell, cell, 6)
    if (has(b, 'on')) (P.disc(x + cell / 2, t + cell / 2, 10, TEAL), P.text('✓', x + cell / 2, t + cell / 2, { size: 12, weight: 700, col: '#04181a', align: 'center' }))
    P.hit(b, x, t, cell, cell)
  })
  y += Math.ceil($('swatches').children.length / 6) * (cell + 8) - 8 + 24
  const head = (t) => (P.text(t, L, y + 8, { size: 16, weight: 600, col: '#f2f2f2', spacing: 0.32 }), (y += 26))
  const label = (t) => P.text(t, L, y + 9, { size: 13, col: '#d5d7da' })
  const value = (id, k = 1) => P.text($(id).textContent, R, y + 9, { size: 13, col: fade('#d5d7da', k), align: 'right' })
  head('Surface')
  for (const k of ['metal', 'rough', 'alpha', 'emit']) (label(k[0].toUpperCase() + k.slice(1)), slider(P, $(`p-${k}`), L + 84, y + 9, w - 134), value(`v-${k}`), (y += 28))
  y += 14
  head('Geometry')
  label('Soft'), slider(P, $('p-soft'), L + 84, y + 9, w - 134), value('v-soft'), (y += 28)
  label('Wall'), slider(P, $('p-thick'), L + 84, y + 11, w - 156), field(P, $('t-thick'), R - 62, y + 10, 62, focus, caret), (y += 30)
  label('Frame'), toggle(P, $('p-frame'), L + 84, y + 9), (y += 28)
  label('Organic'), toggle(P, $('p-org'), L + 84, y + 9), slider(P, $('p-blend'), L + 124, y + 9, w - 174), value('v-blend'), (y += 28)
  label('Curve'), toggle(P, $('p-curve'), L + 84, y + 9), slider(P, $('p-curvek'), L + 124, y + 9, w - 174), value('v-curvek'), (y += 42)
  head('Colour')
  const sv = $('pickSV'), hue = hsl(Number($('pickHue').value))
  // saturation to the right, brightness up
  const n = 16
  for (let i = 0; i < n; i++) {
    const mix = (t) => [0, 1, 2].map((k) => Math.round(255 + (hue[k] - 255) * t)).concat(255), a = mix(i / n), b = mix((i + 1) / n), x0 = L + (w * i) / n, x1 = L + (w * (i + 1)) / n, dark = [0, 0, 0, 255]
    P.tri([x0, y], [x1, y], [x1, y + 120], a, b, dark)
    P.tri([x0, y], [x1, y + 120], [x0, y + 120], a, dark, dark)
  }
  P.hit(sv, L, y, w, 120)
  const dot = $('pickDot'), dx = parseFloat(dot.style.left) || 0, dy = parseFloat(dot.style.top) || 0
  const px = L + (String(dot.style.left).includes('%') ? (dx / 100) * w : dx), py = y + (String(dot.style.top).includes('%') ? (dy / 100) * 120 : dy)
  P.ring(px, py, 8, 1, '#000')
  P.ring(px, py, 7, 2, '#fff')
  y += 128
  slider(P, $('pickHue'), L, y + 9, w, { knob: 9, hue: true })
  y += 30
  field(P, $('custom'), L, y + 10, w, focus, caret, { align: 'left' })
  y += 40
  scroll(bodyEl, y - start + 6 - (foot - top))
  P.clip()
  P.box(X + 1, foot, PALETTE_W - 1, 1, { fill: '#ffffff12' })
  const bake = $('p-bake')
  P.text('Bake', X + PALETTE_W / 2, foot + 30, { size: 19, weight: 600, col: fade(TEAL, bake.disabled ? 0.35 : 1), align: 'center', spacing: 0.76 })
  P.hit(bake, L, foot + 10, w, 40)
}

// ---- the character panel
const Said = (t) => t.charAt(0).toUpperCase() + t.slice(1)
function push(P, el, x, y, w, h = 28) {
  const red = has(el, 'red'), k = el.disabled ? 0.35 : 1
  P.box(x, y, w, h, has(el, 'teal') ? { stroke: fade(TEAL, k), r: 8 } : { fill: fade(red ? TEAL : '#1d2023', k), r: 8 })
  if (P.down === el && k === 1) P.box(x, y, w, h, { fill: '#ffffff26', r: 8 })
  P.text(Said(el.textContent.trim()), x + w / 2, y + h / 2, { size: 12, weight: 600, col: fade(red ? '#04181a' : has(el, 'teal') ? TEAL : '#e8e8e8', k), align: 'center', max: w - 12 })
  P.hit(el, x, y, w, h)
}
function select(P, el, x, y, w) {
  P.box(x, y - 12, w, 24, { fill: '#1d2023', r: 6 })
  P.text(el.options[el.selectedIndex]?.textContent ?? '', x + 9, y, { size: 12, col: '#e8e8e8', max: w - 30 })
  P.line([[x + w - 17, y - 2], [x + w - 13, y + 2.5], [x + w - 9, y - 2]], 1.5, '#9aa0a6')
  P.hit(el, x, y - 12, w, 24)
}
// An open select's list, over everything: under its box, or above it where there is more room.
function options(P, el, H, scroll) {
  const at = P.rects.get(el), all = el.options, row = 24, room = Math.max(at.y, H - at.y - at.height) - 12
  const w = Math.max(at.width, 150), h = Math.min(all.length * row, 12 * row, room), x = Math.min(at.x, P.w - w - 8), below = H - at.y - at.height - 12 >= h
  const top = below ? at.y + at.height + 4 : at.y - 4 - h
  P.box(x - 1, top - 1, w + 2, h + 2, { fill: '#14160f', stroke: TEAL, r: 6 })
  P.clip(x, top, w, h)
  const y = top - scroll(el, all.length * row - h)
  all.forEach((o, i) => {
    const t = y + i * row
    if (t + row <= top || t >= top + h) return
    if (i === el.selectedIndex) P.box(x, t, w, row, { fill: '#2fb8c033' })
    P.text(o.textContent, x + 10, t + row / 2, { size: 12, col: i === el.selectedIndex ? TEAL : '#e8e8e8', max: w - 20 })
    P.hit(o, x, t, w, row)
  })
  P.clip()
}
function characters(P, doc, X, H, scroll, focus, caret) {
  const $ = (id) => doc.getElementById(id), el = $('charPanel'), top = 58
  P.box(X, 0, PALETTE_W, H, { fill: '#0e0f10' })
  P.box(X, 0, 1, H, { fill: '#ffffff1a' })
  P.hit(el, X, 0, PALETTE_W, H)
  const L = X + 21, R = X + PALETTE_W - 20, w = R - L
  P.text('Character', L, 34, { size: 19, weight: 600, col: '#f2f2f2', spacing: 0.38 })
  P.text('✕', R - 16, 34, { size: 20, col: '#e8e8e8', align: 'center' })
  P.hit($('charClose'), R - 32, 18, 32, 32)
  P.clip(X, top, PALETTE_W, H - top)
  let y = top + 4 - scroll(el)
  const start = y
  push(P, $('charPlace'), L, y, 108)
  push(P, $('charPick'), L + 114, y, w - 114)
  y += 34
  push(P, $('charApply'), L, y, w)
  y += 38
  const note = $('charNote').textContent
  if (note) { for (const l of wrap(P, note, 11, w)) (P.text(l, L, y + 6, { size: 11, col: '#c9cbbf', max: w }), (y += 15)); y += 6 }
  // the figure
  const view = $('charView'), h = Math.min(300, Math.max(180, H * 0.34)), made = view.querySelector('canvas')?.preview, s = Math.min(w, h)
  P.box(L, y, w, h, { fill: '#1b1c17', r: 10 })
  P.hit(view, L, y, w, h)
  const seen = P.area, y0 = Math.max(top, y), y1 = Math.min(H, y + h)
  if (made && y1 > y0) {
    P.clip(L, y0, w, y1 - y0)
    const on = (p) => [L + (w - s) / 2 + p[0] * s, y + (h - s) / 2 + p[1] * s]
    for (const [a, b, c, col] of made.triangles) P.tri(on(a), on(b), on(c), col)
    P.clip(...seen)
  }
  y += h + 10
  push(P, $('charRandom'), L, y, w)
  y += 38
  const words = $('charWords'), lines = wrap(P, words.value + (focus === words && caret ? '▏' : ''), 12, w - 18), wh = Math.max(4, lines.length) * 17 + 12
  P.box(L, y, w, wh, { fill: '#16181a', stroke: focus === words ? TEAL : '#2a2d31', r: 6 })
  lines.forEach((l, i) => P.text(l, L + 9, y + 14.5 + i * 17, { size: 12, col: '#e8e8e8', max: w - 18 }))
  P.hit(words, L, y, w, wh)
  y += wh + 16
  for (const group of $('charControls').children) {
    P.text(Said(group.querySelector('b').textContent), L, y + 8, { size: 16, weight: 600, col: '#f2f2f2', spacing: 0.32 })
    y += 30
    group.querySelectorAll('.pair').forEach((pair) => {
      P.text(Said(pair.previousElementSibling.textContent), L, y + 9, { size: 12, col: '#d5d7da', max: 104 })
      const [x, end] = [L + 106, R], paint = pair.querySelector('input[type=color]'), to = paint ? end - 38 : end
      for (const c of pair.children) {
        if (c === paint) (P.box(end - 30, y - 3, 30, 24, { fill: c.value, stroke: '#2a2d31', r: 6 }), P.hit(c, end - 30, y - 3, 30, 24))
        else if (c.localName === 'select') select(P, c, x, y + 9, to - x)
        else if (c.type === 'range') slider(P, c, x, y + 9, to - x)
        else if (c.type === 'checkbox') toggle(P, c, x, y + 9)
      }
      y += 30
    })
    y += 10
  }
  field(P, $('charName'), L, y + 10, w - 80, focus, caret, { align: 'left' })
  push(P, $('charSave'), R - 70, y - 4, 70)
  y += 36
  select(P, $('charLib'), L, y + 10, w - 80)
  push(P, $('charForget'), R - 70, y - 4, 70)
  y += 44
  scroll(el, y - start + 6 - (H - top))
  P.clip()
}

// the little material popup (,): the pipette's chip, the wall, and the setter it opens
function thickness(P, doc, focus, caret) {
  const el = doc.getElementById('thickPop')
  if (!shown(el) || !el.childNodes.length) return
  const x = parseFloat(el.style.left) || 0, y0 = parseFloat(el.style.top) || 0, edit = el.querySelector('.matedit'), open = has(el, 'open') && shown(edit)
  const form = el.querySelector('.tp-form'), row = el.querySelector('.tp-row')
  const labels = open ? edit.querySelectorAll('label').filter((l) => !has(l, 'mproc') && !l.querySelector('[data-pp]')) : []
  const bw = 220
  const width = open ? 240 : Math.max(150, row ? row.children.reduce((t, c) => t + (has(c, 'tp-chip') ? 22 : P.width(c.textContent, 11) + (c.localName === 'button' ? 22 : 6)), 26) : 150)
  const height = open ? 40 + 26 + 90 + 10 + labels.length * 26 + 36 : 48 + (shown(form) ? 30 : 0)
  const oy = P.rects.size ? y0 : 0
  P.box(x, oy, width, height, { fill: 'rgba(14,15,16,0.94)', stroke: '#ffffff1a', r: 12 })
  P.hit(el, x, oy, width, height)
  const head = el.querySelector('.tp-head')
  let y = oy + 14
  P.box(x + 10, y - 1.5, 18, 3, { fill: '#ffffff30', r: 1.5 })
  if (head) (P.text(head.textContent.replace(/\s+/g, ' ').trim(), x + 34, y, { size: 11, col: '#8a9097', max: width - 44 }), P.hit(head, x, oy, width, 24))
  y += 20
  if (!open) {
    let at = x + 10
    for (const c of row?.children ?? []) {
      if (has(c, 'tp-chip')) (P.disc(at + 8, y, 8, inline(c, '--c') ?? c.style['--c'] ?? '#888'), P.hit(c, at, y - 8, 16, 16), (at += 22))
      else if (c.localName === 'button') { const w = P.width(c.textContent, 11) + 16; (P.box(at, y - 9, w, 18, { fill: '#ffffff0d', r: 6 }), P.text(c.textContent, at + 8, y, { size: 11, col: TEAL }), P.hit(c, at, y - 9, w, 18), (at += w + 6)) }
      else at = P.text(c.textContent, at, y, { size: 11, weight: 600, col: '#f2f2f2' }) + 6
    }
    if (shown(form)) {
      const input = form.querySelector('input'), b = form.querySelector('button')
      field(P, input, x + 10, y + 26, width - 70, focus, caret, { size: 11, align: 'left' })
      if (b) (P.box(x + width - 50, y + 17, 40, 18, { fill: '#ffffff0d', r: 6 }), P.text(b.textContent, x + width - 30, y + 26, { size: 11, col: TEAL, align: 'center' }), P.hit(b, x + width - 50, y + 17, 40, 18))
    }
    return
  }
  const L = x + 10, R = L + bw
  for (const [i, b] of edit.querySelectorAll('.mh button').entries()) (P.text(b.textContent, R - 36 + i * 24, y, { size: 13, col: '#c9ccd1', align: 'center' }), P.hit(b, R - 48 + i * 24, y - 11, 24, 22))
  P.text(edit.querySelector('.mname')?.textContent ?? '', L, y, { size: 11, weight: 600, col: '#f2f2f2', max: bw - 54 })
  y += 16
  const s = (bw - 21) / 8
  edit.querySelectorAll('.mall button').forEach((b, i) => {
    const bx = L + (i % 8) * (s + 3), by = y + Math.floor(i / 8) * (s + 3)
    P.box(bx, by, s, s, { fill: inline(b, '--c') ?? b.style['--c'] ?? '#888', r: 3 })
    if (has(b, 'on')) P.box(bx - 2, by - 2, s + 4, s + 4, { stroke: '#d5d7da', sw: 2, r: 5 })
    P.hit(b, bx, by, s, s)
  })
  y += 3 * (s + 3) + 3
  const chip = edit.querySelector('.chip')
  P.box(L, y, bw, 6, { fill: chip.style['--c'] ?? inline(chip, '--c') ?? '#888', r: 3 })
  y += 10
  for (const l of labels) {
    const cy = y + 11, box = l.querySelector('input[type=checkbox]'), range = l.querySelector('input[type=range]'), text = l.querySelector('input[type=text]'), tail = l.children.at(-1)
    P.text(own(l), L, cy, { size: 11, col: '#b9bdc2' })
    if (box) toggle(P, box, L + 56, cy, 26, 14)
    if (range) slider(P, range, L + (box ? 88 : 56), cy, bw - (box ? 88 : 56) - (text ? 60 : 34), { track: 2, knob: has(l, 'hue') ? 5 : 6, hue: has(l, 'hue') })
    if (text) field(P, text, R - 54, cy, 54, focus, caret, { size: 11 })
    else if (range && tail?.localName === 'span' && !has(tail, 'orgctl')) P.text(tail.textContent, R, cy, { size: 11, col: '#8a9097', align: 'right' })
    y += 26
  }
  const bake = edit.querySelector('.mbake')
  if (bake) (P.text(bake.textContent, x + width / 2, y + 14, { size: 11, weight: 600, col: fade(TEAL, bake.disabled ? 0.35 : 1), align: 'center' }), P.hit(bake, L, y, bw, 26))
}

function finder(P, doc, W, H, focus, caret) {
  const box = doc.getElementById('findBox')
  if (!shown(box)) return
  const input = doc.getElementById('findInput'), slash = doc.getElementById('findSlash'), list = doc.getElementById('findList')
  const w = Math.min(420, P.w - 32), rows = list.children, h = 42 + (rows.length ? 4 + rows.length * 27 : 0), x = (P.w - w) / 2, y = Math.max(8, H * 0.38 - h / 2)
  P.hit(box, x, y, w, h)
  P.box(x, y, w, 42, { fill: '#14160f', r: 8, stroke: '#e4dfbc' })
  P.box(x + 6, y + 6, 30, 30, { fill: TEAL, r: 6 })
  P.text('/', x + 21, y + 21, { size: 16, weight: 700, col: '#04181a', align: 'center' })
  const text = input.value
  if (text) P.text(text, x + 44, y + 21, { size: 15, weight: 600, col: '#e4dfbc', max: w - 60 })
  else P.text(input.placeholder, x + 44, y + 21, { size: 15, weight: 600, col: '#757575', max: w - 60 })
  if (focus === input && caret) P.box(x + 44 + Math.min(w - 60, P.width(text, 15)), y + 11, 1.5, 20, { fill: '#e4dfbc' })
  P.hit(input, x, y, w, 42)
  P.hit(slash, x + 6, y + 6, 30, 30)
  if (!rows.length) return
  P.box(x, y + 46, w, rows.length * 27, { fill: '#14160fee', r: 8 })
  P.hit(list, x, y + 46, w, rows.length * 27)
  rows.forEach((row, i) => {
    const t = y + 46 + i * 27, sel = has(row, 'sel'), look = { size: 12, weight: 500, col: sel ? '#e4dfbc' : '#c9cbbf' }
    if (sel) P.box(x, t, w, 27, { fill: '#2fb8c033' })
    const [a, b] = row.children, right = b?.textContent ?? '', rw = P.width(right, 12)
    let at = x + 14
    const sw = a.querySelector('em.sw')
    if (sw) (P.box(at, t + 8, 10, 10, { fill: inline(sw, 'background') ?? '#888', r: 2 }), (at += 18))
    write(P, runs(a, look, (el, l) => (el.localName === 'b' ? { ...l, weight: 600, col: '#39ff14' } : el.localName === 'i' ? { ...l, size: 11, col: '#8a8d80' } : l)), at, t + 13.5, x + w - 26 - rw)
    P.text(right, x + w - 14, t + 13.5, { size: 12, col: '#8a8d80', align: 'right' })
    P.hit(row, x, t, w, 27)
  })
}

export function wrap(P, text, size, max) {
  const out = []
  let line = ''
  for (const word of String(text).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (line && P.width(next, size) > max) (out.push(line), (line = word))
    else line = next
  }
  return [...out, line]
}
// A small panel of text and buttons (the boolean question).
function panel(P, el, x, y, w, { fill, line, r, pad }) {
  const buttons = el.querySelectorAll('button').filter((b) => shown(b)), text = [...el.children].filter((c) => c.localName === 'span' || c.localName === 'i')
  P.box(x, y, w, 104, { fill, stroke: line, r })
  P.hit(el, x, y, w, 104)
  P.text(text[0]?.textContent ?? '', x + pad, y + 18, { size: 12, col: '#c9cbbf', max: w - 2 * pad })
  let at = x + pad
  for (const b of buttons) { const s = P.width(b.textContent, 11) + 14; (P.box(at, y + 34, s, 28, { stroke: fade(INK, 0.4), r: 6 }), P.text(b.textContent, at + s / 2, y + 48, { size: 11, weight: 600, align: 'center' }), P.hit(b, at, y + 34, s, 28), (at += s + 6)) }
  P.text(text[1]?.textContent ?? '', x + pad, y + 82, { size: 12, col: '#e8590c', max: w - 2 * pad })
}
// A page to read (the help, the keyboard map): blocks in a column, wrapped, scrolled.
function reader(P, el, scroll) {
  P.box(0, 0, P.w, P.h, { fill: '#0e0f10' })
  P.hit(el, 0, 0, P.w, P.h)
  const max = Math.min(720, P.w - 60), left = 24
  let y = 24 - scroll(el)
  const start = y
  const close = el.querySelector('#helpClose, #keyclose')
  const links = (el.querySelector('#helpNav') ?? { children: [] }).children.filter((b) => b.localName === 'button')
  let x = left
  for (const b of links) {
    const w = P.width(b.textContent, 12) + 18
    if (x + w > P.w - 60) ((x = left), (y += 30))
    if (has(b, 'on') || b.getAttribute('aria-current')) P.box(x, y, w, 26, { fill: '#ffffff14', r: 6 })
    P.text(b.textContent, x + 9, y + 13, { size: 12, col: has(b, 'on') ? TEAL : '#9aa0a6' })
    P.hit(b, x, y, w, 26)
    x += w + 2
  }
  if (links.length) y += 44
  const SIZE = { h1: 24, h2: 18, h3: 15, h4: 14 }
  const words = (node, look, out) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) for (const w of n.data.split(/(\s+)/)) w && out.push([/^\s+$/.test(w) ? ' ' : w, look])
      else if (n.nodeType === 1 && !n.hidden) words(n, { ...look, ...(/^(b|strong)$/.test(n.localName) ? { weight: 700, col: '#f2f2f2' } : /^(code|kbd)$/.test(n.localName) ? { col: '#8fc7ff' } : n.localName === 'a' ? { col: TEAL, el: n } : {}) }, out)
    }
    return out
  }
  const flow = (node, x0, w, look) => {
    let x = x0
    const lh = look.size * 1.6
    for (const [t, l] of words(node, look, [])) {
      const s = P.width(t, l.size)
      if (x > x0 && x + s > x0 + w) ((x = x0), (y += lh))
      if (t === ' ' && x === x0) continue
      if (y > -30 && y < P.h + 30) (P.text(t, x, y + lh / 2, l), l.el && P.hit(l.el, x, y, s, lh))
      x += s
    }
    y += lh
  }
  const block = (n, x, w) => {
    const tag = n.localName
    if (n.hidden || n === close || n.id === 'helpNav') return
    if (has(n, 'brand')) return (y > -200 && y < P.h && emblem(P, n, x + 126, y, 190), void (y += 190))
    if (SIZE[tag]) ((y += 12), flow(n, x, w, { size: SIZE[tag], weight: 600, col: '#f2f2f2' }), (y += 4))
    else if (tag === 'pre') { for (const l of n.textContent.split('\n')) (y > -30 && y < P.h + 30 && P.text(l, x + 10, y + 10, { size: 13, col: '#c9ccd1' }), (y += 19)); y += 8 }
    else if (tag === 'li') (P.text('•', x - 14, y + 11, { size: 14, col: '#8a9097' }), flow(n, x, w, { size: 14, weight: 500, col: '#c9ccd1' }))
    else if (tag === 'tr') { const cells = n.children, cw = w / cells.length, top = y; let low = y; cells.forEach((c, i) => ((y = top), flow(c, x + i * cw, cw - 14, { size: 13, weight: c.localName === 'th' ? 700 : 500, col: '#c9ccd1' }), (low = Math.max(low, y)))); y = low + 4 }
    else if (tag === 'button') (P.text(n.textContent, x, y + 11, { size: 13, weight: 600 }), P.hit(n, x, y, P.width(n.textContent, 13), 22), (y += 24))
    else if (n.children.some((c) => /^(p|h[1-6]|ul|ol|li|pre|table|thead|tbody|tr|div|section|blockquote|button|article)$/.test(c.localName))) { const d = /^(ul|ol)$/.test(tag) ? 22 : 0; for (const c of n.children) block(c, x + d, w - d); y += 6 }
    else if (n.textContent.trim()) (flow(n, x, w, { size: 14, weight: 500, col: '#c9ccd1' }), (y += 8))
  }
  for (const c of el.children) block(c, left, max)
  scroll(el, y - start + 60 - P.h)
  P.text('✕', P.w - 30, 26, { size: 18, col: '#e8e8e8', align: 'center' })
  if (close) P.hit(close, P.w - 48, 8, 36, 36)
}
