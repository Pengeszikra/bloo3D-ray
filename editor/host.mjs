import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { Editor } from './state.mjs'
import { hud, input } from './hud.mjs'
import { files } from './files.mjs'
import { serve } from './mcp.mjs'
const [arg, path] = process.argv.slice(2)
const mcp = arg === '--mcp'
const editor = new Editor(files, await files.initial(mcp ? path : arg))
const win = spawn(fileURLToPath(new URL('../bloo3d-ray', import.meta.url)), ['--canvas'], {
  stdio: ['pipe', 'pipe', 'inherit'],
})
if (mcp)
  serve(editor, () => {
    const stop = Buffer.alloc(16)
    stop.writeInt32LE(-2)
    win.stdin.end(stop)
  })
win.stdin.on('error', (err) => {
  if (err.code !== 'EPIPE') throw err
})
win.on('exit', (code) => process.exit(code ?? 1))
let last = performance.now()
for await (const line of createInterface({ input: win.stdout })) {
  const [w, h, ...events] = JSON.parse(line)
  editor.w = Math.max(1, w)
  editor.h = Math.max(1, h)
  editor.refresh()
  for (const event of events) input(editor, event)
  const now = performance.now()
  editor.tick(Math.min(0.08, (now - last) / 1000))
  last = now
  editor.refresh()
  const overlay = hud(editor),
    mesh = editor.gpu,
    header = Buffer.alloc(48)
  new Int32Array(header.buffer, header.byteOffset, 4).set([
    editor.upload ? mesh.bytes.length : -1,
    overlay.length,
    mesh.opaque,
    editor.weather,
  ])
  new Float32Array(header.buffer, header.byteOffset + 16, 8).set([
    editor.yaw,
    editor.pitch,
    editor.distance,
    ...editor.focus,
    mesh.ground,
    editor.light,
  ])
  if (win.stdin.writableEnded) break
  win.stdin.cork()
  win.stdin.write(header)
  if (editor.upload) win.stdin.write(mesh.bytes)
  // The next event packet arrives only after SDL has consumed the entire frame.
  win.stdin.write(overlay)
  win.stdin.uncork()
  editor.upload = false
}
