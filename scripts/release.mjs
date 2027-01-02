import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {nextVersion, displayVersion, plan} from './version.mjs';
import homebrew from './homebrew.mjs';

const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
const run = (cmd, args, env = process.env) => execFileSync(cmd, args, {stdio:'inherit', env});
const npm = (args, env) => run(process.execPath, [process.env.npm_execpath, ...args], env);

// The WebAssembly in the npm package must be the one of these sources.
function test() {
  run(process.execPath, ['npm/build.mjs','--check']);
  npm(['test']);
}

function checkTree() {
  if (git('branch','--show-current') !== 'main') throw Error('Run release on main.');
  if (git('status','--porcelain','--untracked-files=no')) throw Error('Commit or stash tracked changes first.');
  const tracked = new Set(git('ls-files','-z').split('\0'));
  const [pkg] = JSON.parse(execFileSync(process.execPath,
    [process.env.npm_execpath, 'pack','--dry-run','--json','--ignore-scripts'], {encoding:'utf8'}));
  for (const {path} of pkg.files) {
    if (!tracked.has(path)) throw Error('Untracked npm package file: ' + path);
  }
  return tracked;
}

async function release() {
  const args = process.argv.slice(2);
  const {name, version} = JSON.parse(readFileSync('package.json','utf8'));
  if (args[0] === '--homebrew' && args.length < 3 && !args[1]?.startsWith('-')) {
    // Finishes or repairs what follows npm, for the version here or the one named.
    return homebrew.repair({name, version: args[1] ?? version, paths: plan(version, version).map(f => f.path)});
  }
  if (args.some(arg => arg !== '--dry-run')) throw Error('Usage: npm run release [-- --dry-run | --homebrew [VERSION]]');
  const dry = args.includes('--dry-run') || process.env.npm_config_dry_run === 'true';
  if (!dry) {
    checkTree();
    const before = git('rev-parse','HEAD');
    run('git',['pull','--ff-only','origin','main']);
    if (before !== git('rev-parse','HEAD')) throw Error('Updated main. Run npm run release again.');
  }

  const next = nextVersion(version);
  const files = plan(version, next);
  console.log(name + ': ' + version + ' -> ' + next + ' (' + displayVersion(next) + ')');
  if (dry) {
    test();
    return homebrew.preview(await homebrew.build({name, version: next, files, ref: homebrew.working()}));
  }

  npm(['whoami']);
  homebrew.ready(next);
  test();
  // Built before npm has the version, which cannot be taken back.
  const made = await homebrew.build({name, version: next, files});
  const tracked = checkTree();
  const paths = files.map(f => f.path).filter(path => tracked.has(path));
  try {
    for (const {path, after} of files) writeFileSync(path, after);
    // prepack runs npm test again against the new version.
    npm(['publish','--access=public'], {...process.env, BLOO3D_RELEASE_VERSION: next});
  } catch (error) {
    for (const {path, before} of files) writeFileSync(path, before);
    console.error('Restored local version files. Check the registry before retrying.');
    throw error;
  }

  console.log('Published ' + name + '@' + next + ' to npm.');
  try {
    homebrew.commit({name, version: next, paths});
    if (made) await homebrew.publish({name, version: next, made});
  } catch (error) {
    console.error('Already on npm. Finish the rest with: npm run release -- --homebrew');
    throw error;
  }
}

try { await release(); }
catch (error) {
  console.error('release: ' + error.message);
  process.exitCode = 1;
}
