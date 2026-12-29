import { test } from 'node:test'
import assert from 'node:assert/strict'
import { figureFile } from '../editor/figure.mjs'
import { DEFAULTS, OPTIONS, figureParts } from '../editor/figures/figure.mjs'

test('a person becomes a version 3 scene, with a skeleton that holds every point', () => {
  const s = figureFile('burly bomber-olive jeans pose-stand', { name: 'guard', rig: true })
  assert.equal(s.version, 3)
  assert.equal(s.metadata.rig.joints.length, 15)
  const names = new Set(s.palette.map((m) => m.name))
  for (const [i, o] of s.objects.entries()) {
    const skin = s.metadata.rig.skin[i]
    assert.equal(skin.object, o.name)
    assert.equal(skin.joints.length, o.mesh.pos.length)
    assert.equal(o.mesh.faceMats.filter((_, k) => k % 2).reduce((a, b) => a + b, 0), o.mesh.faces.length)
    assert.ok(o.mesh.mats.every((m) => names.has(m)))
    for (let k = 0; k < skin.weights.length; k += 3) assert.ok(Math.abs(skin.weights[k] + skin.weights[k + 1] + skin.weights[k + 2] - 1) < 0.03)
  }
  assert.throws(() => figureFile('burly pose-crossed', { rig: true }), /pose-stand/)
})

// The skull must never come through the hair. From the middle of the head we look out in every direction: where there is hair
// (or a hat), the outermost thing in that direction has to be the hair, by a clear margin; and over the hairline there has to be some.
test('no skull comes through any hair, from any side, with or without a hat', () => {
  const hits = (o, d, tris) => { // the farthest hit of a ray
    let far = 0
    for (const [a, e1, e2] of tris) {
      const px = d[1] * e2[2] - d[2] * e2[1], py = d[2] * e2[0] - d[0] * e2[2], pz = d[0] * e2[1] - d[1] * e2[0], det = e1[0] * px + e1[1] * py + e1[2] * pz
      if (Math.abs(det) < 1e-14) continue
      const tx = o[0] - a[0], ty = o[1] - a[1], tz = o[2] - a[2], u = (tx * px + ty * py + tz * pz) / det
      if (u < -1e-6 || u > 1 + 1e-6) continue
      const qx = ty * e1[2] - tz * e1[1], qy = tz * e1[0] - tx * e1[2], qz = tx * e1[1] - ty * e1[0], v = (d[0] * qx + d[1] * qy + d[2] * qz) / det
      if (v < -1e-6 || u + v > 1 + 1e-6) continue
      far = Math.max(far, (e2[0] * qx + e2[1] * qy + e2[2] * qz) / det)
    }
    return far
  }
  const trianglesOf = (parts) => parts.flatMap(({ positions: p, faces }) => faces.flatMap(({ v }) => v.slice(2).map((c, i) => [p[v[0]], v[i + 1], c].map((q) => (typeof q === 'number' ? p[q] : q)))))
    .map(([a, b, c]) => [a, b.map((q, i) => q - a[i]), c.map((q, i) => q - a[i])])
  // a shell of hair begins with a ring of twenty points under the skin: the rim and the lid that hang on it are never seen
  const outside = (p) => (p.name === 'hair' || p.name === 'hood' ? { ...p, faces: p.faces.filter(({ v }) => v.every((i) => i >= 20)) } : p)
  const people = [{ type: 'broad-slim', femme: 0 }, { type: 'amazon', femme: 1 }, { type: 'young-girl', femme: 1 }, { type: 'lanky-old', femme: 0, features: { jaw: 1, cheeks: 1, chin: 1 } }, { type: 'broad-slim', shape: { weight: 1 }, features: { cheeks: 1 } }]
  const faults = []
  let looked = 0
  for (const hair of OPTIONS.hair) for (const [i, who] of people.entries()) for (const hat of i < 2 ? OPTIONS.hat : ['none']) {
    if (hair === 'bald') continue
    const { parts } = figureParts({ ...DEFAULTS, ...who, hair, hat }), head = parts.find((p) => p.name === 'head')
    const cover = trianglesOf(parts.filter((p) => /^(hair|hat|hood)/.test(p.name) && p.name !== 'hood_down').map(outside)), skull = trianglesOf([head])
    const lo = [0, 1, 2].map((c) => Math.min(...head.positions.map((p) => p[c]))), hi = [0, 1, 2].map((c) => Math.max(...head.positions.map((p) => p[c]))), o = lo.map((v, c) => (v + hi[c]) / 2), size = hi[1] - lo[1]
    let worst = null
    for (let el = -30; el <= 89; el += 7) for (let az = 0; az < 360; az += 7) {
      const e = (el * Math.PI) / 180, a = (az * Math.PI) / 180, d = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)], out = hits(o, d, cover), bone = hits(o, d, skull)
      looked++
      const bareCrown = hair === 'fringe' || hair === 'mohawk'; // these show the skull on purpose
      const needed = !bareCrown && el > (Math.cos(a) > 0 ? 50 : 20)
      if (out ? !bareCrown && out < bone + 0.012 * size : needed) worst ??= `${hair} / ${who.type} / ${hat}: azimuth ${az}, elevation ${el}, ${out ? `${((bone - out) / size).toFixed(3)} of a head` : 'no hair there'}`
    }
    if (worst) faults.push(worst)
  }
  assert.ok(looked > 100000)
  assert.deepEqual(faults, [])
})
