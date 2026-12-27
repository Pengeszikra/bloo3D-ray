import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const digest = value => createHash('sha256').update(value).digest('hex');
const sources = {};
for (const name of ['package','geometry','studio','path','glass','worn','sky','clean','png','view','turntable']) {
  sources[name + '.blood'] = read(name + '.blood');
}
// Reuse the native loader; replace only the filesystem entry point.
const main = read('main.blood');
const cut = main.indexOf('pub fn main()');
if (cut < 0) throw new Error('Cannot locate native entry point');
sources['main.blood'] = main.slice(0, cut) + read('npm/main.blood.in').replace(/^namespace ray\s*/, '');
if (!sources['package.blood'].includes('version: "' + JSON.parse(read('package.json')).version + '"')) {
  throw new Error('Align package.blood and package.json versions');
}
// The release number is metadata only. Keep all other Blood fields covered.
const engineSources = {...sources, 'package.blood':
  sources['package.blood'].replace(/version: "[0-9]+\.[0-9]+\.[0-9]+"/, 'version: "<release>"')};
const manifest = 'npm/wasm.json';
const hashes = () => ({
  source: digest(JSON.stringify(engineSources)),
  wasm: digest(readFileSync('ray.wasm'))
});
if (process.argv.includes('--check')) {
  if (JSON.stringify(hashes()) !== JSON.stringify(JSON.parse(read(manifest)))) {
    throw new Error('Stale ray.wasm. Run npm run build:wasm with Blood 0.0.25.');
  }
} else {
  const version = execFileSync('blood', ['--version'], {encoding:'utf8'});
  if (!/^blood 0\.0\.25\b/.test(version)) throw new Error('Use Blood 0.0.25');
  const cwd = mkdtempSync(join(tmpdir(), 'bloo3d-'));
  try {
    for (const [file, text] of Object.entries(sources)) writeFileSync(join(cwd,file),text);
    execFileSync('blood', ['build','ray.main','--release','--target','wasm32-wasip1','-o','ray.wasm'], {cwd,stdio:'inherit'});
    const bytes = readFileSync(join(cwd,'ray.wasm'));
    if (!WebAssembly.validate(bytes)) throw new Error('Invalid WebAssembly');
    writeFileSync('ray.wasm', bytes);
    writeFileSync(manifest, JSON.stringify(hashes(), null, 2) + '\n');
  } finally {
    rmSync(cwd, {recursive:true, force:true});
  }
}
