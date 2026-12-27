// Bundle the same input, geometry and HUD modules into a portable page.
// Only shader and render code from the trusted local turntable is included.
import { readFileSync, writeFileSync } from 'node:fs'
import { check, blank } from './mesh.mjs'
const [path, out = 'edit.html'] = process.argv.slice(2)
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const source = read('../turntable.blood')
function between(a, b) {
  const start = source.indexOf(a),
    end = source.indexOf(b, start)
  if (start < 0 || end <= start) throw Error('Missing turntable section ' + a)
  return source.slice(start, end)
}
const core = ['mesh', 'state', 'hud', 'browser']
  .map((n) =>
    read(n + '.mjs')
      .replace(/^import [^;]*? from '[^']+';?/gm, '')
      .replace(/^export /gm, ''),
  )
  .join('\n')
const scene = path ? check(JSON.parse(readFileSync(path, 'utf8'))) : blank()
const code = core
  .replace('/* GL setup */', () => between('  const canvas=', "  const mesh=byId('mesh')"))
  .replace('/* GL draw */', () =>
    between('    function bind(pass)', "    byId('progress').style").replace(
      'u.eye,0,distance*sp,distance*cp',
      'u.eye,c*x-s*z,y+distance*sp,s*x+c*z+distance*cp',
    ),
  )
  .replace('RAIN_SOURCE', () => JSON.stringify(read('../native/rain.glsl').split('\n').slice(1).join('\n')))
  .replaceAll('out vec4 pixel;', 'uniform vec3 lighting; out vec4 pixel;')
  .replace('c=clamp(c*', 'c*=lighting; c=clamp(c*')
  .replace('pixel=vec4(c,1.)', 'pixel=vec4(c*lighting,1.)')
  .replace(
    'const u=pass.u;',
    'const u=pass.u; if(u.lighting){const l=editor.light*[1,.24,.61][editor.weather];gl.uniform3f(u.lighting,editor.weather?.60*l:l,editor.weather?.82*l:l,editor.weather?1.22*l:l)}',
  )
if (!out.endsWith('.html')) throw Error('Output must be HTML')
writeFileSync(
  out,
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bloo3D-Ray Editor</title>
<style>body{margin:0;background:#141926;color:white}canvas{display:block;width:100vw;height:100vh;touch-action:none}</style>
<canvas></canvas><script type=module>
const initial=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob('${Buffer.from(JSON.stringify(scene)).toString('base64')}'),x=>x.charCodeAt(0))))
${code}
</script>`,
  { flag: 'wx' },
)
console.log('Open ' + out)
