// Which faces a ray can meet: faces in runs of 32, each run with its box, kept per mesh. The engine's pick() looks
// only into the runs whose box the ray goes through (sync-editor.mjs puts this in), so its answer stays the same.
const RUN = 32, SMALL = 64
const kept = new WeakMap()
function boxes(mesh) {
  const { positions, faces } = mesh
  let b = kept.get(mesh)
  if (b && b.positions === positions && b.faces === faces && b.n === faces.length) return b.box
  const box = new Float64Array(Math.ceil(faces.length / RUN) * 6)
  for (let r = 0, at = 0; r < faces.length; r += RUN, at += 6) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
    for (let i = r, end = Math.min(faces.length, r + RUN); i < end; i++) {
      const v = faces[i].v
      for (let k = 0; k < v.length; k++) {
        const p = positions[v[k]], x = p[0], y = p[1], z = p[2]
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
        if (z < z0) z0 = z
        if (z > z1) z1 = z
      }
    }
    // (a little more than the box: a flat run has no thickness)
    const e = 1e-9 * (Math.abs(x0) + Math.abs(x1) + Math.abs(y0) + Math.abs(y1) + Math.abs(z0) + Math.abs(z1))
    box.set([x0 - e, y0 - e, z0 - e, x1 + e, y1 + e, z1 + e], at)
  }
  kept.set(mesh, { positions, faces, n: faces.length, box })
  return box
}
export function near(mesh, origin, dir, visit) {
  const { faces } = mesh
  if (faces.length <= SMALL) return faces.forEach(visit)
  const box = boxes(mesh)
  for (let r = 0, at = 0; r < faces.length; r += RUN, at += 6) {
    let from = 0, to = Infinity
    for (let i = 0; i < 3 && from <= to; i++) {
      const lo = box[at + i] - origin[i], hi = box[at + 3 + i] - origin[i], d = dir[i]
      if (d === 0) {
        if (lo > 0 || hi < 0) to = -1
      } else {
        const a = lo / d, b = hi / d
        from = Math.max(from, Math.min(a, b))
        to = Math.min(to, Math.max(a, b))
      }
    }
    if (from <= to * (1 + 1e-12)) for (let i = r, end = Math.min(faces.length, r + RUN); i < end; i++) visit(faces[i], i)
  }
}
