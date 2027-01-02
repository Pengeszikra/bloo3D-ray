// Build an optional desktop executable without adding SDL to the CLI or WASM.
import {readFileSync,writeFileSync,mkdtempSync,rmSync,copyFileSync,renameSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

if (!['linux','darwin'].includes(process.platform)) throw Error('Studio supports macOS and Linux');
const read = file => readFileSync(file, 'utf8');
const cwd = mkdtempSync(join(tmpdir(),'bloo3d-studio-'));
const write = (name,src) => writeFileSync(join(cwd,name),src);

// Extract the existing six GLSL stages, never execute viewer JavaScript.
function shaders() {
  const src = read('turntable.blood');
  const chunks = {};
  for (const [,name,body] of src.matchAll(/const (transform|camera)=`([^`]+)`;/g)) chunks[name]=body;
  function stage(expr, body) {
    const prefix = expr.split('+').filter(Boolean).map(name=>{
      if(!chunks[name]) throw Error('Unknown shader fragment: '+name);
      return chunks[name];
    }).join('');
    let shader=prefix+body;
    if (shader.includes('float metal=params.x')) {
      shader = 'uniform float exposure, finish; uniform vec3 tint;\n'+shader
        .replace('rough=params.y','rough=clamp(params.y+finish,0.,1.)')
        .replace('c=clamp(c*','c*=exposure*tint; c=clamp(c*');
    }
    if (shader.includes('uniform sampler2D reflection')) {
      shader = 'uniform float exposure; uniform vec3 tint;\n'+shader
        .replace('pixel=vec4(c,1.)','pixel=vec4(c*sqrt(exposure)*tint,1.)');
    }
    // The editor looks from anywhere (inside a room, under the floor, a kilometre away): depth in slabs (paint.c),
    // no floor from below, and the page's light switch and background colour.
    if (shader.includes('1.001*view.z-.08')) {
      shader = shader.replace('1.001*view.z-.08','hosted?slab.x*view.z-slab.y:1.001*view.z-.08')
        .replace('void main(){','uniform bool hosted;uniform vec2 slab;\n    void main(){');
    }
    if (shader.includes('float metal=params.x')) {
      shader = shader.replace('void main(){\n      vec3 view=eye','uniform bool unlit;\n    void main(){\n      vec3 view=eye')
        .replace('pixel=vec4(pow(c','if(unlit)c=albedo.rgb;\n      pixel=vec4(pow(c');
      if(!shader.includes('bool unlit')||!shader.includes('if(unlit)'))throw Error('Model shader changed');
    }
    if (shader.includes('uniform sampler2D reflection')) {
      shader = shader.replace('void main(){','uniform vec4 sky;\n    void main(){').replace('if(ray.y<-.00001)','if(ray.y<-.00001&&eye.y>ground)')
        .replace(/}\s*$/,'  if(sky.a>0.)pixel=vec4(sky.rgb,1.);\n    }');
    }
    return JSON.stringify('#version 330 core\n'+shader);
  }
  let header='';
  for(const name of ['model','floor','shadow']){
    const source=src.split('const '+name+'=program(')[1];
    const parts=source?.match(/^([a-z+]*?)`([^`]+)`,([a-z+]*?)`([^`]+)`\);/);
    if(!parts)throw Error('Missing GLSL stages for '+name);
    header+='static const char *'+name+'_vs='+stage(parts[1],parts[2])+';\n';
    header+='static const char *'+name+'_fs='+stage(parts[3],parts[4])+';\n';
  }
  for(const name of ['rain','toolbar','proof'])
    header+='static const char *'+name+'_fs='+JSON.stringify(read('native/'+name+'.glsl'))+';\n';
  for(const name of ['spider_vert','spider_frag','cast_vert','cast_frag','corners_frag','bloom_frag','finish_frag'])
    header+='static const char *'+name+'='+JSON.stringify(read('native/'+name+'.glsl'))+';\n';
  return header;
}

try {
  for(const name of ['geometry','png','studio','path','glass','worn','sky','clean','turntable','view','kit','tests'])
    copyFileSync(name+'.blood',join(cwd,name+'.blood'));
  const manifest=read('package.blood').trim().slice(0,-1);
  write('package.blood',manifest+`
    ffi: .Some { value: Ffi {
      symbols: ["br_*"]
      macos: Link {
        c_sources: ["window.c"]
        c_flags: ["-I/opt/homebrew/include", "-I/usr/local/include"]
        ld_flags: ["-L/opt/homebrew/lib", "-L/usr/local/lib"]
        libs: ["SDL2"]
        frameworks: ["OpenGL", "CoreText", "CoreGraphics", "CoreFoundation"]
      }
      linux: Link { c_sources: ["window.c"], libs: ["SDL2","GL","m"] }
    } }
}
`);
  const cli=read('main.blood');
  const hook='let args = std.os.args()';
  if(!cli.includes(hook))throw Error('Missing CLI entry point');
  write('main.blood',cli.replace(hook,hook+'\n'+read('native/dispatch.blood.in').replace('@VERSION@',JSON.parse(read('package.json')).version)));
  write('desktop.blood',read('native/desktop.blood.in'));
  write('window.c',shaders()+read('native/window.c')+'\n'+read('native/canvas.c')+'\n'+read('native/paint.c'));
  const blood=(...args)=>execFileSync('blood',args,{cwd,stdio:'inherit'});
  blood('check');
  blood('test','--release');
  blood('build','--release','-o',join(cwd,'bloo3d-ray'));
  // A new file in place of the old one: macOS kills a program whose file was overwritten while it ran.
  copyFileSync(join(cwd,'bloo3d-ray'),resolve('.bloo3d-ray.new'));
  renameSync(resolve('.bloo3d-ray.new'),resolve('bloo3d-ray'));
} finally {
  rmSync(cwd,{recursive:true,force:true});
}
