// The quad boolean on its own: closed solids, exact volumes, and no triangles where the two were cut.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
const dir = new URL('../editor/spider/engine/', import.meta.url)
const { boolean, validate } = await import(new URL(`${readdirSync(dir)[0]}/index.js`, dir))
const { quadBoolean } = await import('../editor/boolean.mjs')

const sound = (m) => { const v = validate(m); return !m.faces.length || (v.closed && !v.inside_out) }
const move = (m, at) => ({ ...m, positions: m.positions.map((p) => p.map((c, i) => c + at[i])) })
const tilt = (m, a) => ({ ...m, positions: m.positions.map(([x, y, z]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z]) })
const prism = (ring, h, color = '#aaaaaa') => {
  const n = ring.length, id = ring.map((_, i) => i)
  return { positions: [-h / 2, h / 2].flatMap((z) => ring.map(([x, y]) => [x, y, z])), faces: [[...id].reverse(), id.map((i) => i + n), ...id.map((i) => [i, (i + 1) % n, ((i + 1) % n) + n, i + n])].map((v) => ({ v, color })) }
}
const round = (r, n) => Array.from({ length: n }, (_, i) => [r * Math.cos((i / n) * 2 * Math.PI), r * Math.sin((i / n) * 2 * Math.PI)])
const box = (x, y, z, color) => prism([[-x / 2, -y / 2], [x / 2, -y / 2], [x / 2, y / 2], [-x / 2, y / 2]], z, color)
const torus = (R, r, n, m) => {
  const k = (i, j) => (i % n) * m + (j % m), id = Array.from({ length: n * m }, (_, i) => [Math.floor(i / m), i % m])
  return { positions: id.map(([i, j]) => { const a = (i / n) * 2 * Math.PI, b = (j / m) * 2 * Math.PI; return [(R + r * Math.cos(b)) * Math.cos(a), (R + r * Math.cos(b)) * Math.sin(a), r * Math.sin(b)] }), faces: id.map(([i, j]) => ({ v: [k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j + 1)], color: '#44aa66' })) }
}
const volume = (m) => m.faces.reduce((s, f) => { const [o, ...p] = f.v.map((k) => m.positions[k]); for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i], p[i + 1]]; s += (o[0] * (a[1] * b[2] - a[2] * b[1]) + o[1] * (a[2] * b[0] - a[0] * b[2]) + o[2] * (a[0] * b[1] - a[1] * b[0])) / 6 } return s }, 0)

const cases = {
  'a corner in a corner': [box(2, 2, 2), move(box(2, 2, 2), [1, 1, 1])],
  'the same box twice': [box(2, 2, 2), box(2, 2, 2)],
  'side by side': [box(2, 2, 2), move(box(2, 2, 2), [2, 0, 0])],
  'touching along an edge': [box(2, 2, 2), move(box(2, 2, 2), [2, 2, 0])],
  'a door, flush with the floor': [box(6, 4, 0.3), move(box(1, 2, 0.3), [0, -1, 0])],
  'a round hole': [box(4, 4, 1), prism(round(1, 24), 3)],
  'a round hole that touches the sides': [box(2, 2, 1), prism(round(1, 24), 3)],
  'a notch in an L': [prism([[0, 0], [3, 0], [3, 1], [1, 1], [1, 3], [0, 3]], 1), move(box(1, 0.5, 3), [2, 1, 0])],
  'two rings through each other': [torus(2, 0.6, 32, 16), move(torus(2, 0.6, 32, 16), [2, 0, 0])],
  'a ring and a tilted box': [torus(2, 0.6, 32, 16), move(tilt(box(2, 2, 2), 0.4), [2, 0.1, 0.2])],
}
for (const [name, [a, b]] of Object.entries(cases)) test(name, () => {
  const [u, s, i] = ['union', 'subtract', 'intersect'].map((op) => { const r = quadBoolean(a, b, op, sound); assert.ok(r, op); assert.ok(sound(r), op); return r })
  const all = volume(a) + volume(b), is = (x, y) => assert.ok(Math.abs(x - y) < 1e-6 * all, `${x} is not ${y}`)
  is(volume(u) + volume(i), all)
  is(volume(s) + volume(i), volume(a))
  for (const r of [u, s, i]) assert.equal(r.faces.filter((f) => f.v.length === 3).length, 0)
})
test('what the other solid does not touch stays as it was', () => {
  const s = boolean(box(4, 4, 1), move(prism(round(0.5, 12), 1, '#cc4444'), [0, 0, 0.5]), 'subtract')
  assert.ok(s.faces.some((f) => f.v.length === 4 && f.v.every((k) => s.positions[k][2] === -0.5)))
  assert.ok(s.faces.some((f) => f.color === '#cc4444')) // the hole has the colour of what cut it
})
test('twenty-four cuts, one after the other', () => {
  let m = prism(round(2, 48), 0.5)
  for (let i = 0; i < 24; i++) m = boolean(m, tilt(move(box(0.4, 0.25, 1), [2, 0, 0]), (i / 24) * 2 * Math.PI), 'subtract')
  assert.ok(sound(m))
  assert.ok(m.faces.every((f) => f.v.length === 4))
})
