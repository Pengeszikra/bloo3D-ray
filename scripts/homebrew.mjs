// The Homebrew half of the release is shared: it lives in the tap, which is checked out beside this project.
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const tap = resolve(process.env.HOMEBREW_TAP_DIR || '../homebrew-tap');
if (!existsSync(tap)) {
  execFileSync('git', ['clone', '-q', 'https://github.com/Pengeszikra/homebrew-tap.git', tap], {stdio: 'inherit'});
}
export default await import(pathToFileURL(join(tap, 'release/homebrew.mjs')));
