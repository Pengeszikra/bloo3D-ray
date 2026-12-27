import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Editor, factor } from '../editor/state.mjs'
import { blank, box, slots, check } from '../editor/mesh.mjs'
import { hud, input } from '../editor/hud.mjs'
import { rpc } from '../editor/mcp.mjs'
import { render } from '../npm/index.cjs'
function fixture() {
  const s = blank()
  s.objects.push({ ...box('cube', [0, 0, 0], 2, 'paint0'), group: 'test' })
  const e = new Editor({}, s)
  e.refresh()
  return e
}
test('mesh stream and camera agree, Q selects points, edges and faces', () => {
  const e = fixture()
  assert.equal(e.gpu.bytes.length, 36 * 32)
  e.key('q')
  for (const [k, n] of [
    ['1', 1],
    ['2', 2],
    ['3', 4],
  ]) {
    e.key(k)
    e.choose(e.hit())
    assert.equal(e.ids.length, n)
  }
  e.key('e')
  assert.equal(e.m.faces.length, 10)
  e.refresh()
  assert.equal(e.gpu.opaque, 60)
  e.mat = 1
  e.apply(false)
  assert.equal(slots(e.m)[e.face], 1)
  assert.equal(render(e.scene, { width: 48, samples: 1 }).subarray(1, 4).toString(), 'PNG')
  e.undo()
  e.undo()
  assert.equal(e.m.faces.length, 6)
  assert.equal(e.scene.objects[0].group, 'test')
})
test('numeric axis grab, chained scale, pivot, rotate and cancel', async () => {
  const e = fixture()
  for (const k of ['g', 'x', '2', 'Enter']) e.key(k)
  assert.equal(e.m.pos[0], 1)
  e.pivot = [0, 0, 0]
  await e.command('/scale 1:10 * 2 * 50cm')
  assert.equal(e.m.pos[0], 0.1)
  assert.throws(() => factor('1:0'))
  await e.command('/rotate z 90')
  assert.ok(Math.abs(e.m.pos[1] - 0.1) < 1e-8)
  const before = e.m.pos.slice()
  for (const k of ['g', 'z', '1', 'Escape']) e.key(k)
  assert.deepEqual(e.m.pos, before)
})
test('HUD joysticks release and actions use the same event path', () => {
  const e = fixture()
  assert.ok(hud(e).length > 100)
  for (const x of [86, 1194]) {
    input(e, [2, x, 586])
    input(e, [1, x + 20, 566])
    e.tick(0.05)
    input(e, [3, x, 586])
    assert.deepEqual(e.sticks, [
      [0, 0],
      [0, 0],
    ])
  }
  assert.notEqual(e.yaw, 36)
  assert.notEqual(e.pitch, 12)
  input(e, [5, 112])
  assert.ok(e.panel)
  input(e, [5, 47])
  input(e, [7, 47])
  input(e, [7, 98])
  assert.equal(e.cmd, 'b')
})
test('MCP operates on the live scene and validates commands', async () => {
  const e = fixture()
  const call = (line) =>
    rpc(e, { id: 5, method: 'tools/call', params: { name: 'command', arguments: { line } } })
  assert.equal((await call('/box')).result.isError, undefined)
  assert.equal(e.scene.objects.length, 2)
  await call('/move x 3')
  assert.ok(e.center()[0] > 2)
  assert.equal((await call('/scale bogus')).result.isError, true)
  e.remove()
  check(e.scene)
  e.undo()
  assert.equal(e.scene.objects.length, 2)
})
test('local catalog, metadata, remember and never overwrite', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ray-check-')),
    cwd = process.cwd()
  try {
    process.env.BLOO3D_HOME = dir
    process.env.BLOO3D_MODELS = dir
    process.chdir(dir)
    const { files } = await import('../editor/files.mjs')
    const s = fixture().scene
    await writeFile('cube.3draft', JSON.stringify(s))
    assert.deepEqual(await files.list('cub'), ['cube.3draft'])
    const e = new Editor(files, await files.load('cube'))
    await e.command('/material metal 0.9')
    await e.command('/save copy')
    assert.equal((await files.initial()).palette[0].metal, 0.9)
    assert.equal(JSON.parse(await readFile('cube.3draft')).palette[0].metal, 0.15)
    await assert.rejects(files.save(s, 'copy'))
    await assert.rejects(files.save(s, '../bad'))
  } finally {
    process.chdir(cwd)
    await rm(dir, { recursive: true })
  }
})
test('linked units resize a mesh and free flight holds eye when turning', async () => {
  const e = fixture()
  await e.command('/size 1:5 * 50cm')
  assert.equal(e.m.pos[0], -0.05)
  await e.command('/fly')
  const old = e.focus.map((x, i) => x - e.cam.forward[i] * e.distance)
  e.look(45, 34)
  e.refresh()
  assert.ok(e.focus.every((x, i) => Math.abs(x - e.cam.forward[i] * e.distance - old[i]) < 1e-10))
  e.key('w')
  e.tick(0.05)
  assert.notEqual(e.focus[0], 0)
})
