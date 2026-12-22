import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLog } from '../src/log.ts';

const tmp = () => mkdtempSync(join(tmpdir(), 'plumie-log-'));
const mode = (p: string) => statSync(p).mode & 0o777;

test('backend.log is the user\'s alone: 0600 in a 0700 folder, under any umask', () => {
  const was = process.umask(0o022);
  try {
    const dir = join(tmp(), 'Logs', 'Plumie');
    const file = join(dir, 'backend.log');
    const log = openLog(file);
    assert.equal(mode(dir), 0o700);
    assert.equal(mode(file), 0o600);
    log('store.loaded', { n: 1 });
    assert.match(readFileSync(file, 'utf8'), / store\.loaded n=1\n$/);
  } finally {
    process.umask(was);
  }
});

test('a log and folder made before with open modes are made private at open, the lines kept', () => {
  const dir = join(tmp(), 'old');
  mkdirSync(dir);
  chmodSync(dir, 0o755);
  const file = join(dir, 'backend.log');
  writeFileSync(file, 'earlier\n');
  chmodSync(file, 0o644);
  openLog(file)('backend.start');
  assert.equal(mode(dir), 0o700);
  assert.equal(mode(file), 0o600);
  assert.match(readFileSync(file, 'utf8'), /^earlier\n.* backend\.start\n$/);
});
