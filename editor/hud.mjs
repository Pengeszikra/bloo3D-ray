import { add, clamp, pt } from './mesh.mjs'
const font = {
  A: '699f99',
  B: 'e9e99e',
  C: '788887',
  D: 'e9999e',
  E: 'f8e88f',
  F: 'f8e888',
  G: '78b997',
  H: '99f999',
  I: 'e4444e',
  J: '711196',
  K: '9acaa9',
  L: '88888f',
  M: '9ff999',
  N: '9ddbb9',
  O: '699996',
  P: 'e99e88',
  Q: '6999b7',
  R: 'e99ea9',
  S: '78611e',
  T: 'e44444',
  U: '999996',
  V: '999966',
  W: '999ff9',
  X: '996699',
  Y: '996444',
  Z: 'f1248f',
  0: '69bd96',
  1: '4c444e',
  2: '69168f',
  3: 'e1611e',
  4: '99f111',
  5: 'f8e11e',
  6: '68e996',
  7: 'f12244',
  8: '696996',
  9: '699716',
  '-': '000f00',
  '+': '044e40',
  '.': '000004',
  '/': '112488',
  ':': '040040',
  '#': '5f55fa',
  _: '00000f',
  '?': '691404',
  '>': '842248',
  '<': '124421',
  '*': '096900',
  '[': '644446',
  ']': '622226',
}
const ink = 0xfff1ebe2,
  dim = 0xffbaaa9c,
  bg = 0xf01c1511,
  button = 0xf0382d26,
  red = 0xff4930ea,
  accent = 0xffcada54
const pack = (h) =>
  0xff000000 |
  (parseInt(h.slice(5), 16) << 16) |
  (parseInt(h.slice(3, 5), 16) << 8) |
  parseInt(h.slice(1, 3), 16)
export function hud(e) {
  const { w, h, cam } = e,
    hot = (e.hot = [])
  let n = 0
  const buf = (e.buffer ??= new ArrayBuffer(4 * 1024 * 1024)),
    f = new Float32Array(buf),
    u = new Uint32Array(buf)
  function vertex(x, y, c) {
    f[n++] = (2 * x) / w - 1
    f[n++] = 1 - (2 * y) / h
    u[n++] = c
  }
  function quad(a, b, c, d, color) {
    if (n + 18 > f.length) return
    for (const p of [a, b, c, a, c, d]) vertex(...p, color)
  }
  function rect(x, y, l, t, c) {
    quad([x, y], [x + l, y], [x + l, y + t], [x, y + t], c)
  }
  function line([x, y], [a, b], c, d = 2) {
    const k = d / 2 / (Math.hypot(a - x, b - y) || 1),
      p = (y - b) * k,
      q = (a - x) * k
    quad([x + p, y + q], [x - p, y - q], [a - p, b - q], [a + p, b + q], c)
  }
  function ring(x, y, r, c) {
    let last = [x + r, y]
    for (let j = 1; j <= 48; j++) {
      const a = (j * Math.PI) / 24,
        to = [x + r * Math.cos(a), y + r * Math.sin(a)]
      line(last, to, c)
      last = to
    }
  }
  function text(x, y, s, c = ink, z = 2) {
    for (const ch of String(s)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()) {
      const rows = font[ch] || ''
      for (let j = 0; j < rows.length; j++)
        for (let i = 0; i < 4; i++) if (parseInt(rows[j], 16) & (8 >> i)) rect(x + i * z, y + j * z, z, z, c)
      x += z * 5
      if (x > w) break
    }
  }
  function hit(x, y, l, t, action) {
    hot.push({ x, y, l, t, action })
  }
  function btn(x, y, l, label, fn, on = false) {
    rect(x, y, l, 28, on ? red : button)
    text(x + l / 2 - label.length * 5, y + 8, label)
    hit(x, y, l, 28, fn)
  }
  if (e.bar) {
    const p = cam.screen(e.norm(e.bar))
    line(p, [e.x, e.y], accent)
  }
  if (e.m) {
    if (e.edges || e.edit) {
      let edges = 0
      for (const face of e.gpu.faces) {
        if (face.object !== e.object) continue
        const p = face.vertices.map(cam.screen)
        for (let j = 0; j < p.length; j++) {
          const a = p[j],
            b = p[(j + 1) % p.length]
          if (a[2] > 0.04 && b[2] > 0.04) line(a, b, 0x68edd9bd, 1)
        }
        if ((edges += p.length) > 12000) break
      }
    }
    if (e.edit)
      for (const id of e.ids) {
        const [x, y] = cam.screen(e.norm(pt(e.m, id)))
        rect(x - 4, y - 4, 8, 8, accent)
      }
    const center = e.norm(e.center()),
      p = cam.screen(center)
    if (p[2] > 0.04) {
      for (let j = 0; j < 3; j++) {
        const q = cam.screen(
            add(
              center,
              [0, 1, 2].map((i) => (i === j ? 0.01 : 0)),
            ),
          ),
          len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
        const x = p[0] + (66 * (q[0] - p[0])) / len,
          y = p[1] + (66 * (q[1] - p[1])) / len,
          c = [red, 0xff85e16b, 0xffffac65][j]
        line(p, [x, y], c, 3)
        rect(x - 10, y - 10, 20, 20, bg)
        text(x - 4, y - 6, 'XYZ'[j], c)
        hit(x - 12, y - 12, 24, 24, () => {
          e.begin('g', j)
          e.drag.handle = true
        })
        const arc = []
        for (let i = 0; i <= 32; i++) {
          const angle = (i * Math.PI) / 16,
            offset = [0, 0, 0]
          offset[(j + 1) % 3] = (Math.sin(angle) * p[2] * 40) / cam.lens
          offset[(j + 2) % 3] = (Math.cos(angle) * p[2] * 40) / cam.lens
          const v = cam.screen(add(center, offset))
          if (i) line(arc[i - 1], v, c, 1.3)
          arc.push(v)
          hit(v[0] - 4, v[1] - 4, 8, 8, () => {
            e.begin('r', j)
            e.drag.handle = true
          })
        }
      }
      ring(p[0], p[1], 6, ink)
      hit(p[0] - 7, p[1] - 7, 14, 14, () => {
        e.begin('g')
        e.drag.handle = true
      })
    }
  }
  rect(12, 12, Math.min(368, w - 24), 60, bg)
  text(
    24,
    22,
    (e.edit ? 'Q ' + ['', 'POINT', 'EDGE', 'FACE'][e.mode] : 'RAY') +
      ' / ' +
      e.title.slice(0, 20) +
      (e.changed ? ' *' : ''),
    e.edit ? accent : ink,
  )
  text(24, 47, String(e.note).slice(0, 34), dim)
  const panel = e.panel && e.paint
  const side = panel ? 212 : 0,
    r = Math.min(62, (w - side) / 5, h * 0.12)
  for (let i = 0; i < 2; i++) {
    const x = i ? w - r - 24 - side : r + 24,
      y = h - r - 72,
      [a, b] = e.sticks[i]
    text(x - 34, y - r - 23, i ? 'R F [ ]' : 'W A S D', dim)
    ring(x, y, r, 0x9fe5d6cd)
    ring(x + a * r * 0.7, y + b * r * 0.7, r * 0.32, accent)
    hit(x - r, y - r, r * 2, r * 2, () => {
      e.drag = { kind: 'joy', i, x, y, r }
      motion(e)
    })
  }
  const buttons = ['Q', '1', '2', '3', 'G', 'V', 'M', 'E', 'P', 'T', '0', 'U', '/', 'SAVE']
  const width = Math.min(43, (w - 12) / 15)
  let left = (w - width * 15) / 2
  for (const k of buttons) {
    const l = k === 'SAVE' ? width * 2 : width
    btn(
      left,
      h - 42,
      l - 3,
      k,
      () => (k === 'SAVE' ? e.run('/save') : e.key(k.toLowerCase())),
      (k === 'Q' && e.edit) || (k === 'P' && e.panel) || (e.edit && +k === e.mode),
    )
    left += l
  }
  if (panel) {
    const x = w - 210,
      y = 12,
      p = e.paint,
      d = Math.min(36, (h - 242) / 5)
    rect(x, y, 198, h - 64, bg)
    hit(x, y, 198, h - 64, () => {})
    btn(x + 8, 20, 30, '<', () => (e.page = Math.max(0, e.page - 1)))
    text(x + 49, 28, 'MATERIAL')
    btn(
      x + 158,
      20,
      30,
      '>',
      () => (e.page = Math.min(Math.floor((e.scene.palette.length - 1) / 12), e.page + 1)),
    )
    e.scene.palette.slice(e.page * 12, e.page * 12 + 12).forEach((mat, i) => {
      const a = x + 10 + (i % 6) * 30,
        b = 57 + Math.floor(i / 6) * 29,
        j = e.page * 12 + i
      if (j === e.mat) rect(a - 2, b - 2, 28, 27, ink)
      rect(a, b, 24, 23, pack(mat.color))
      hit(a, b, 24, 23, () => (e.mat = j))
    })
    text(x + 10, 118, p.name.slice(0, 17), accent)
    btn(x + 10, 138, 99, p.color, () => (e.cmd = 'color ' + p.color))
    btn(x + 115, 138, 72, '+ NEW', () => (e.cmd = 'paint ' + p.color))
    ;['metal', 'rough', 'alpha', 'emit', 'soft'].forEach((key, i) => {
      const b = 175 + i * d,
        max = key === 'emit' ? 16 : 1,
        value = Number(p[key] ?? { alpha: 1, rough: 0.5, soft: 0.5 }[key] ?? 0)
      text(x + 10, b, key + ' ' + value.toFixed(2), ink, d < 26 ? 1 : 2)
      rect(x + 10, b + d - 10, 174, 6, button)
      rect(x + 10, b + d - 10, (174 * value) / max, 6, accent)
      hit(x + 8, b, 180, d, () => {
        e.snap()
        e.drag = { kind: 'slider', key, max, x: x + 10 }
        motion(e)
      })
    })
    btn(x + 10, 176 + 5 * d, 82, 'FACE', () => e.apply(false))
    btn(x + 98, 176 + 5 * d, 88, 'OBJECT', () => e.apply(true))
  }
  if (e.help || e.models) {
    const x = w / 2 - 195,
      y = Math.max(10, h / 2 - 145)
    rect(x, y, 390, 290, bg)
    hit(x, y, 390, 290, () => {})
    if (e.models) {
      text(x + 12, y + 12, '3DRAFT-MODELS / ' + e.models.length, accent)
      e.models.slice(e.pageModel * 7, e.pageModel * 7 + 7).forEach((s, i) =>
        btn(x + 10, y + 34 + i * 31, 370, s.slice(0, 35), () => {
          e.models = null
          e.run('/load ' + s)
        }),
      )
      btn(x + 10, y + 254, 70, '<', () => (e.pageModel = Math.max(0, e.pageModel - 1)))
      btn(x + 310, y + 254, 70, '>', () => {
        if ((e.pageModel + 1) * 7 < e.models.length) e.pageModel++
      })
    } else
      [
        'BLOO3D / EDIT',
        'Q  1 POINT  2 EDGE  3 FACE',
        'G R S + X Y Z + NUMBER + ENTER',
        'M BOX   E EXTRUDE   U UNDO',
        'P MATERIAL  I PICK  SHIFT PAINT',
        'T TARGET  0 PIVOT  TAB NEXT',
        '/MODELS   /LOAD NAME   /LAST',
        '/NEW   /SAVE NAME   /WEATHER',
        '/SCALE 1:10 * 2   /MOVE X 1',
        '/ROTATE Y 45   /EXTRUDE 0.1',
        '/HOME   /FLY   /PLAY   ESC CLOSE',
      ].forEach((s, i) => text(x + 14, y + 14 + i * 24, s, i ? ink : accent))
  }
  if (e.cmd != null) {
    const l = Math.min(560, w - 20)
    rect((w - l) / 2, h / 2 - 24, l, 48, bg)
    text((w - l) / 2 + 12, h / 2 - 6, '/ ' + e.cmd.slice(-Math.floor(l / 10) + 6) + '_', accent)
  }
  return new Uint8Array(buf, 0, n * 4)
}
function motion(e) {
  const d = e.drag
  if (!d) return
  if (d.kind === 'joy') {
    const x = (e.x - d.x) / d.r,
      y = (e.y - d.y) / d.r
    e.sticks[d.i] = [x, y].map((v) => v / Math.max(1, Math.hypot(x, y)))
  } else if (d.kind === 'slider') {
    e.paint[d.key] = clamp((e.x - d.x) / 174) * d.max
    e.dirty = true
  } else if (d.kind === 'orbit') {
    e.look(d.yaw + (e.x - d.x) * 0.35, clamp(d.pitch + (e.y - d.y) * 0.3, -85, 85))
  } else e.updateDrag()
}
const codes = {
  127: 'Delete',
  8: 'Backspace',
  9: 'Tab',
  13: 'Enter',
  27: 'Escape',
  1073741904: 'a',
  1073741903: 'd',
  1073741906: 'r',
  1073741905: 'f',
}
export function input(e, [type, x, y, shift, clicks, ...rest]) {
  try {
    if (type <= 3) {
      e.x = x
      e.y = y
    }
    if (type === 1) motion(e)
    if (type === 2) {
      if (e.cmd != null) return
      if (e.drag?.original) {
        e.drag = null
        return
      }
      const b = e.hot.findLast((b) => x >= b.x && x <= b.x + b.l && y >= b.y && y <= b.y + b.t)
      if (b) b.action()
      else e.drag = { kind: 'orbit', x, y, yaw: e.yaw, pitch: e.pitch, shift, clicks }
    }
    if (type === 3 && e.drag) {
      const d = e.drag
      if (d.kind === 'orbit' && Math.hypot(x - d.x, y - d.y) < 4) e.choose(e.hit(), d.shift, d.clicks >= 2)
      if (d.kind === 'joy') e.sticks[d.i] = [0, 0]
      if (!d.original || d.handle) e.drag = null
    }
    if (type === 4) e.distance = clamp(e.distance * Math.exp(-x * 0.09), 0.055, 65)
    if (type === 5 && !clicks) e.key(codes[x] || String.fromCharCode(x).toLowerCase(), y, shift)
    if (type === 6) e.keys.delete(codes[x] || String.fromCharCode(x).toLowerCase())
    if (type === 7 && e.cmd != null) {
      const text = new TextDecoder().decode(
        new Uint8Array([x, y, shift, clicks, ...rest].filter((v) => v !== undefined)),
      )
      if (e.cmd || text !== '/') e.cmd += text
    }
    if (type === 8) {
      e.keys.clear()
      e.sticks = [
        [0, 0],
        [0, 0],
      ]
      e.drag = null
    }
  } catch (err) {
    e.note = err.message
  }
}
