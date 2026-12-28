// A text model keeps its words and the frame they stand in, so they can be changed later. When a
// modelling step moves, turns or evenly scales the letters, the frame goes with them.
const sub = (a, b) => a.map((x, i) => x - b[i])
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const best = (list, score) => list.reduce((m, p, i) => (score(p) > score(list[m]) ? i : m), 0)

// The frame after the points went from `before` to `after`; null when that was not one move of the whole.
export function follow(frame, before, after) {
  if (before.length !== after.length || before.length < 4) return null
  const o = before[0], arm = (i) => sub(before[i], o)
  const a = best(before, (p) => Math.hypot(...sub(p, o))), b = best(before, (p) => Math.hypot(...cross(arm(a), sub(p, o))))
  const n = cross(arm(a), arm(b)), c = best(before, (p) => Math.abs(dot(n, sub(p, o)))), volume = dot(n, arm(c))
  if (Math.abs(volume) < 1e-18) return null
  const [A, B, C] = [arm(a), arm(b), arm(c)], [X, Y, Z] = [a, b, c].map((i) => sub(after[i], after[0]))
  const turn = (v) => { // v in terms of the three arms, put together again from where they are now
    const k = [dot(v, cross(B, C)) / volume, dot(v, cross(C, A)) / volume, dot(v, cross(A, B)) / volume]
    return [0, 1, 2].map((i) => k[0] * X[i] + k[1] * Y[i] + k[2] * Z[i])
  }
  const put = (p) => turn(sub(p, o)).map((x, i) => x + after[0][i])
  const right = turn(frame.right), up = turn(frame.up), normal = turn(frame.normal), size = Math.hypot(...up)
  const near = 1e-4 * size * Math.hypot(...A)
  if (!(size > 0) || before.some((p, i) => Math.hypot(...sub(put(p), after[i])) > near)) return null
  const even = [right, normal].every((v) => Math.abs(Math.hypot(...v) - size) < 1e-3 * size)
  const square = [[right, up], [up, normal], [normal, right]].every(([p, q]) => Math.abs(dot(p, q)) < 1e-3 * size * size)
  if (!even || !square || dot(cross(right, up), normal) < 0) return null // stretched or mirrored: only a mesh now
  const unit = (v) => v.map((x) => x / Math.hypot(...v))
  return { ...frame, origin: put(frame.origin), right: unit(right), up: unit(up), normal: unit(normal), height: frame.height * size }
}
// Upright axes for letters that face along `normal`.
export function facing(normal = [0, 0, 1], up) {
  const n = normal.map((x) => x / Math.hypot(...normal))
  let u = up ?? (Math.abs(n[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0])
  u = u.map((x, i) => x - n[i] * dot(u, n))
  if (!n.every(Number.isFinite) || Math.hypot(...u) < 1e-6) throw Error('normal must have a length, and up another direction')
  u = u.map((x) => x / Math.hypot(...u))
  return { right: cross(u, n), up: u, normal: n }
}
