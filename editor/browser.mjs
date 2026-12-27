import { Editor } from './state.mjs'
import { hud, input } from './hud.mjs'
import { check } from './mesh.mjs'
// Inline module in web.mjs
function fail(reason) {
  document.body.textContent = String(reason)
}
async function start() {
  /* GL setup */
  const rain = program(
    'out vec2 uv;void main(){uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);gl_Position=vec4(uv*2.-1.,0.,1.);}',
    RAIN_SOURCE,
  )
  const overlay = program(
    'layout(location=0)in vec2 p;layout(location=1)in vec4 color;out vec4 c;void main(){gl_Position=vec4(p,0,1);c=color;}',
    'in vec4 c;out vec4 pixel;void main(){pixel=c;}',
  )
  const sceneVAO = gl.createVertexArray(),
    uiVAO = gl.createVertexArray(),
    vbo = gl.createBuffer(),
    uiBuffer = gl.createBuffer()
  gl.bindVertexArray(sceneVAO)
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
  for (const [i, offset] of [0, 12, 24, 28].entries()) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, i < 2 ? 3 : 4, i < 2 ? gl.FLOAT : gl.UNSIGNED_BYTE, i >= 2, 32, offset)
  }
  gl.bindVertexArray(uiVAO)
  gl.bindBuffer(gl.ARRAY_BUFFER, uiBuffer)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 12, 8)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  let names
  const remember = (s) => {
    try {
      localStorage.setItem('ray.last', JSON.stringify(s))
    } catch {
      editor.note = 'LOCAL STORAGE FULL'
    }
  }
  const io = {
    async list(filter = '') {
      if (!names) {
        const r = await fetch(
          'https://api.github.com/repos/Pengeszikra/3draft-models/git/trees/main?recursive=1',
        )
        if (!r.ok) throw Error('Catalog HTTP ' + r.status)
        names = (await r.json()).tree
          .filter((t) => t.type === 'blob' && t.path.endsWith('.3draft'))
          .map((t) => t.path)
      }
      return names.filter((n) => n.toLowerCase().includes(filter.toLowerCase()))
    },
    async load(name) {
      if (!name) return check(JSON.parse(localStorage.getItem('ray.last')))
      const file = name.endsWith('.3draft') ? name : name + '.3draft'
      if (!(await this.list()).includes(file)) throw Error('Unknown model')
      const r = await fetch(
        'https://raw.githubusercontent.com/Pengeszikra/3draft-models/main/' +
          file.split('/').map(encodeURIComponent).join('/'),
      )
      if (!r.ok) throw Error('Model HTTP ' + r.status)
      const s = check(await r.json())
      remember(s)
      return s
    },
    async save(scene, name) {
      const a = document.createElement('a')
      a.download = (name || 'ray').replace(/\.3draft$/, '') + '.3draft'
      a.href = URL.createObjectURL(new Blob([JSON.stringify(check(scene))], { type: 'application/json' }))
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 10000)
      remember(scene)
      return 'Downloaded ' + a.download
    },
  }
  let initialScene = initial
  if (!initial.objects.length)
    try {
      initialScene = await io.load('')
    } catch {}
  const editor = new Editor(io, initialScene)
  editor.refresh()
  const touches = new Map()
  let lastTap = 0
  for (const [i, event] of ['pointermove', 'pointerdown', 'pointerup'].entries())
    canvas.addEventListener(event, (e) => {
      if (i === 1) canvas.setPointerCapture(e.pointerId)
      if (e.pointerType === 'touch') editor.drag = touches.get(e.pointerId) || null
      const now = performance.now()
      input(editor, [i + 1, e.clientX, e.clientY, e.shiftKey, now - lastTap < 320 ? 2 : 1])
      if (i === 1) lastTap = now
      if (e.pointerType === 'touch') {
        if (i === 2) touches.delete(e.pointerId)
        else if (editor.drag) touches.set(e.pointerId, editor.drag)
      }
    })
  addEventListener('blur', () => input(editor, [8]))
  canvas.onpointercancel = () => {
    touches.clear()
    input(editor, [8])
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    input(editor, [4, -Math.sign(e.deltaY)])
  }
  addEventListener('keydown', (e) => {
    const ctrl = e.ctrlKey || e.metaKey
    if (ctrl && !['s', 'z'].includes(e.key)) return
    if (e.key.length !== 1 && !['Escape', 'Delete', 'Tab', 'Backspace', 'Enter'].includes(e.key)) return
    e.preventDefault()
    if (editor.cmd != null && e.key.length === 1) editor.cmd += e.key
    else if (!e.repeat)
      try {
        editor.key(e.key.length === 1 ? e.key.toLowerCase() : e.key, e.shiftKey, ctrl)
      } catch (err) {
        editor.note = err.message
      }
  })
  addEventListener('keyup', (e) => editor.keys.delete(e.key.toLowerCase()))
  let last = performance.now()
  function frame(time) {
    editor.w = innerWidth
    editor.h = innerHeight
    editor.tick(Math.min(0.08, (time - last) / 1000))
    last = time
    editor.refresh()
    const ratio = Math.min(2, devicePixelRatio),
      width = Math.round(innerWidth * ratio),
      height = Math.round(innerHeight * ratio)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    const { bytes, opaque, ground } = editor.gpu,
      count = bytes.length / 32
    gl.bindVertexArray(sceneVAO)
    if (editor.upload) {
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
      gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW)
      editor.upload = false
    }
    const angle = (editor.yaw * Math.PI) / 180,
      pitch = (editor.pitch * Math.PI) / 180,
      s = Math.sin(angle),
      c = Math.cos(angle),
      sp = Math.sin(pitch),
      cp = Math.cos(pitch)
    const spin = [c, 0, s, 0, 1, 0, -s, 0, c],
      basis = [1, 0, 0, 0, cp, -sp, 0, -sp, -cp],
      sy = 0.235,
      sx = (sy * width) / height
    const distance = editor.distance,
      [x, y, z] = editor.focus
    /* GL draw */
    if (editor.weather === 2) {
      gl.enable(gl.BLEND)
      gl.useProgram(rain.p)
      gl.uniform1f(rain.u.seconds, time / 1000)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.disable(gl.BLEND)
    }
    const ui = hud(editor)
    gl.bindVertexArray(uiVAO)
    gl.bindBuffer(gl.ARRAY_BUFFER, uiBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, ui, gl.DYNAMIC_DRAW)
    gl.enable(gl.BLEND)
    gl.useProgram(overlay.p)
    gl.drawArrays(gl.TRIANGLES, 0, ui.length / 12)
    gl.disable(gl.BLEND)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
start().catch(fail)
