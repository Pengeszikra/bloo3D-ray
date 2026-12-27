import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {nextVersion, displayVersion} from './version.mjs';

const read = file => readFileSync(file, 'utf8');
const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
const run = (cmd, args, env = process.env) => execFileSync(cmd, args, {stdio:'inherit', env});
const npm = (...args) => run(process.execPath, [process.env.npm_execpath, ...args]);
const pkg = () => JSON.parse(read('package.json'));

function preview() {
  const {name, version} = pkg();
  const next = nextVersion(version);
  console.log(name + ': ' + version + ' -> ' + next + ' (' + displayVersion(next) + ')');
  return next;
}

function checkTree() {
  if (git('branch', '--show-current') !== 'main') throw Error('Run release on main.');
  if (git('status', '--porcelain', '--untracked-files=no')) throw Error('Commit or stash tracked changes first.');
  const packed = JSON.parse(execFileSync(process.execPath,
    [process.env.npm_execpath, 'pack', '--dry-run', '--json', '--ignore-scripts'], {encoding:'utf8'}))[0];
  const tracked = new Set(git('ls-files', '-z').split('\0'));
  for (const {path} of packed.files) {
    if (!tracked.has(path)) throw Error('Untracked file in npm package: ' + path);
  }
}

function release() {
  const args = process.argv.slice(2);
  if (args.includes('--dry-run') || process.env.npm_config_dry_run === 'true') return preview();
  if (args.length) {
    throw Error('Use npm run release or npm run release -- --dry-run');
  }
  checkTree();
  const before = git('rev-parse', 'HEAD');
  run('git', ['pull', '--ff-only', 'origin', 'main']);
  if (before !== git('rev-parse', 'HEAD')) throw Error('Updated main. Run npm run release again with the new code.');
  run(process.execPath, ['npm/build.mjs','--check']);
  npm('test');
  checkTree();
  const version = preview();
  const {name} = pkg();
  const originals = new Map();
  const update = (path, text) => {
    originals.set(path, read(path));
    writeFileSync(path, text);
  };
  try {
    update('package.json', read('package.json').replace(/"version":\s*"[^"]+"/, '"version": "'+version+'"'));
    update('package.blood', read('package.blood').replace(/version: "[^"]+"/, 'version: "'+version+'"'));
    if (existsSync('package-lock.json')) {
      const lock = JSON.parse(read('package-lock.json'));
      lock.version = version;
      if (lock.packages?.['']) lock.packages[''].version = version;
      update('package-lock.json', JSON.stringify(lock,null,2)+'\n');
    }
    run(process.execPath, ['npm/build.mjs','--check']);
    run(process.execPath, [process.env.npm_execpath,'publish'], {
      ...process.env, BLOO3D_RELEASE_VERSION: version
    });
  } catch (error) {
    for (const [file, text] of originals) writeFileSync(file, text);
    console.error('Publication failed. Restored local version files.');
    throw error;
  }
  const label = name+'@'+version;
  console.log('Published '+label);
  try {
    const files = [...originals.keys()].filter(file => git('ls-files','--',file));
    run('git', ['commit','-m','release: '+label,'--',...files]);
    run('git', ['push','origin','main']);
  } catch (error) {
    console.error('Already published. Finish the version commit or push manually without republishing.');
    throw error;
  }
}

try { release(); }
catch (error) {
  console.error('release: '+error.message);
  process.exitCode = 1;
}
