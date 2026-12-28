import { test } from 'node:test'
import assert from 'node:assert/strict'
import { figureFile } from '../editor/figure.mjs'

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
