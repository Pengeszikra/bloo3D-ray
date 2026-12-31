// A small model in a panel (the character panel's figure): flat faces in the light of a studio, far to near.
// The page calls it as its GPU; the painter draws what `triangles` holds.
import { readdirSync } from 'node:fs'
const dir = new URL('./spider/engine/', import.meta.url)
const engine = new URL(readdirSync(dir)[0] + '/', dir)
const { makeCamera } = await import(new URL('camera.js', engine))
const { triangulate } = await import(new URL('triangulate.js', engine))

const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l) }
const LAMP = unit([-0.45, 0.6, 0.65]), FILL = unit([0.8, 0.1, 0.45]) // (right, up, towards the eye)
const HEX = /^#[0-9a-f]{6}$/i
const GRID = 320 // cells a side, for what is hidden

export class Preview {
  triangles = [] // [a, b, c, colour], points 0..1 from the top left
  render(mesh, view, { size, fit, palette = {} }) {
    const cam = makeCamera(view, mesh, size, fit)
    const seen = mesh.positions.map((p) => {
      const d = p.map((v, i) => v - cam.eye[i]), dot = (a) => d[0] * a[0] + d[1] * a[1] + d[2] * a[2], z = dot(cam.f), k = cam.ortho ? cam.k : cam.k / z
      return [0.5 + (dot(cam.r) * k) / size, 0.5 - (dot(cam.u) * k) / size, z]
    })
    const list = []
    for (const face of mesh.faces) {
      const m = palette[face.mat], hex = HEX.test(m?.color) ? m.color : HEX.test(face.color) ? face.color : '#aaaaaa'
      const base = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
      for (const corners of triangulate(face.v.map((i) => mesh.positions[i]))) {
        const t = corners.map((i) => face.v[i])
        const [a, b, c] = t.map((i) => seen[i])
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= 0) continue // (turned away)
        const [p, q, r] = t.map((i) => mesh.positions[i]), u = q.map((v, i) => v - p[i]), w = r.map((v, i) => v - p[i])
        const n = unit([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]])
        const on = (v) => n[0] * v[0] + n[1] * v[1] + n[2] * v[2], look = [on(cam.r), on(cam.u), -on(cam.f)]
        const lit = (l) => Math.max(0, look[0] * l[0] + look[1] * l[1] + look[2] * l[2])
        const light = 0.42 + 0.66 * lit(LAMP) + 0.18 * lit(FILL) + (m?.emit ? 0.5 : 0)
        list.push([a, b, c, [...base.map((v) => Math.round(Math.min(255, v * light))), 255]])
      }
    }
    // what other faces hide is left out: sorted by depth alone, skin would show through the clothes over it
    const depth = new Float32Array(GRID * GRID).fill(Infinity), owner = new Int32Array(GRID * GRID).fill(-1)
    list.forEach(([a, b, c], i) => {
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), span = (k) => [Math.max(0, Math.floor(Math.min(a[k], b[k], c[k]) * GRID)), Math.min(GRID - 1, Math.ceil(Math.max(a[k], b[k], c[k]) * GRID))]
      if (!area) return
      const [x0, x1] = span(0), [y0, y1] = span(1)
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const px = (x + 0.5) / GRID, py = (y + 0.5) / GRID
          const s = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area, t = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area
          if (s < 0 || t < 0 || s + t > 1) continue
          const z = s * a[2] + t * b[2] + (1 - s - t) * c[2], at = y * GRID + x
          if (z < depth[at]) ((depth[at] = z), (owner[at] = i))
        }
    })
    const open = new Set(owner), far = (t) => t[0][2] + t[1][2] + t[2][2]
    this.triangles = list.filter((_, i) => open.has(i)).sort((p, q) => far(q) - far(p))
  }
}
