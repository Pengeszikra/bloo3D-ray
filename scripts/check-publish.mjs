import {readFileSync} from 'node:fs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
if (process.env.BLOO3D_RELEASE_VERSION !== pkg.version) {
  console.error('Use npm run release to assign a date-based version before publishing.');
  process.exitCode = 1;
}
