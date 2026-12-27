import { readFile, writeFile, readdir, mkdir, rename } from 'node:fs/promises'
import { resolve, join, basename } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { check, blank } from './mesh.mjs'
const library = resolve(
  process.env.BLOO3D_MODELS || fileURLToPath(new URL('../../3draft-models', import.meta.url)),
)
const state = join(process.env.BLOO3D_HOME || join(homedir(), '.bloo3d-ray'), 'last.json')
let remote
async function catalog() {
  if (!remote) {
    const res = await fetch(
      'https://api.github.com/repos/Pengeszikra/3draft-models/git/trees/main?recursive=1',
      { signal: AbortSignal.timeout(12000) },
    )
    if (!res.ok) throw Error('Model catalog HTTP ' + res.status)
    remote = (await res.json()).tree
      .filter((t) => t.type === 'blob' && t.path.endsWith('.3draft'))
      .map((t) => t.path)
  }
  return remote
}
async function local(path = '', depth = 0) {
  const files = await readdir(join(library, path), { withFileTypes: true }).catch(() => []),
    result = []
  for (const entry of files) {
    const name = join(path, entry.name)
    if (entry.isDirectory() && !entry.name.startsWith('.') && depth < 6)
      result.push(...(await local(name, depth + 1)))
    if (entry.isFile() && name.endsWith('.3draft')) result.push(name)
  }
  return result
}
async function remember(source) {
  await mkdir(resolve(state, '..'), { recursive: true, mode: 0o700 })
  const tmp = state + '.' + process.pid
  await writeFile(tmp, JSON.stringify(source), { mode: 0o600 })
  await rename(tmp, state)
}
async function read(source) {
  if (source.path) {
    if (!source.path.endsWith('.3draft')) throw Error('Expected .3draft')
    return check(JSON.parse(await readFile(source.path, 'utf8')))
  }
  const res = await fetch(
    'https://raw.githubusercontent.com/Pengeszikra/3draft-models/main/' +
      source.model.split('/').map(encodeURIComponent).join('/'),
    { signal: AbortSignal.timeout(20000) },
  )
  if (!res.ok) throw Error('Model HTTP ' + res.status)
  return check(await res.json())
}
export const files = {
  async initial(path) {
    if (path) {
      const src = { path: resolve(path) },
        s = await read(src)
      await remember(src)
      return s
    }
    try {
      return await this.load('')
    } catch (err) {
      if (err.code !== 'ENOENT') console.error(err.message)
      return blank()
    }
  },
  async list(term = '') {
    const names = await local()
    return (names.length ? names : await catalog())
      .filter((n) => n.toLowerCase().includes(term.toLowerCase()))
      .sort()
  },
  async load(name) {
    if (!name) return read(JSON.parse(await readFile(state, 'utf8')))
    const file = name.endsWith('.3draft') ? name : name + '.3draft'
    let src
    if ((await local()).includes(file)) src = { path: join(library, file) }
    else if (
      basename(file) === file &&
      (await readFile(resolve(file)).then(
        () => true,
        () => false,
      ))
    )
      src = { path: resolve(file) }
    else if ((await catalog()).includes(file)) src = { model: file }
    else throw Error('Model not found')
    const s = await read(src)
    await remember(src)
    return s
  },
  async save(scene, arg = '') {
    const name = arg || 'ray-' + Date.now()
    if (name !== basename(name) || name.startsWith('.') || name.includes('\0')) throw Error('Use a filename')
    const path = resolve(name.endsWith('.3draft') ? name : name + '.3draft')
    await writeFile(path, JSON.stringify(check(scene)), { flag: 'wx' })
    await remember({ path })
    return 'Saved ' + basename(path)
  },
}
