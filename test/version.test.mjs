import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nextVersion, displayVersion, plan} from '../scripts/version.mjs';

test('Spider-Paint calendar versions use local dates and daily counters', () => {
  const today = new Date(2026, 11, 27);
  assert.equal(nextVersion('0.2.1', today), '26.12.27001');
  assert.equal(nextVersion('26.12.27001', today), '26.12.27002');
  assert.equal(nextVersion('26.12.26999', today), '26.12.27001');
  assert.equal(nextVersion('26.12.31001', new Date(2027, 0, 1)), '27.1.1001');
  assert.equal(displayVersion('27.1.1001'), '27.01.01.001');
  assert.throws(() => nextVersion('26.12.27999', today), /999/);
  assert.throws(() => nextVersion('26.12.28001', today), /backwards/);
});

test('one release moves the version in both files', () => {
  const {version} = JSON.parse(readFileSync('package.json', 'utf8'));
  const changes = plan(version, '99.12.31999');
  assert.deepEqual(changes.slice(0, 2).map(change => change.path), ['package.json', 'package.blood']);
  for (const {after} of changes) assert.ok(after.includes('"99.12.31999"'));
});
