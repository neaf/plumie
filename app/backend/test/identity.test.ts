import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APP } from '../src/identity.ts';
import * as identity from '../src/identity.ts';
import { MARK } from '../src/detached.ts';
import { LOGIN_ENV_FLAG } from '../src/login-env.ts';
import { SERVER } from '../src/own-tools.ts';
import { CHOICES } from '../src/store.ts';
import { EXIT } from '../src/daemon-files.ts';

test('identity: Plumie\'s names, as constants, with no switch', () => {
  assert.deepEqual(APP, {
    name: 'Plumie', id: 'plumie',
    stateDir: '~/Library/Application Support/Plumie', logFile: '~/Library/Logs/Plumie/backend.log',
    mark: 'PLUMIE_SESSION', loginEnvFlag: 'PLUMIE_LOGIN_ENV', envBegin: '__PLUMIE_ENV_BEGIN__',
    mcpServer: 'plumie', tempPrefix: 'plumie-', defaultMode: 'auto',
  });
  assert.deepEqual([MARK, LOGIN_ENV_FLAG, SERVER], ['PLUMIE_SESSION', 'PLUMIE_LOGIN_ENV', 'plumie'], 'the modules take their names from it');
  assert.deepEqual(CHOICES, ['plumie', 'mine', 'merged']);
  assert.deepEqual(Object.keys(identity).sort(), ['APP'], 'nothing derives an identity from a name');
  assert.ok(Object.isFrozen(APP));
});

test('identity: the removed switches are unknown flags (exit 2), named on stderr', () => {
  const state = mkdtempSync(join(tmpdir(), 'plumie-identity-'));
  try {
    for (const flag of [['--app', 'Plumie'], ['--app=Synopia'], ['--fake'], ['--dry-open']]) {
      const r = spawnSync(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning',
        new URL('../src/main.ts', import.meta.url).pathname, '--no-parent', '--state-dir', state, ...flag], { encoding: 'utf8', timeout: 60_000 });
      assert.equal(r.status, EXIT.badArgs, flag.join(' '));
      assert.match(r.stderr, new RegExp(`^Plumie backend: .*${flag[0].split('=')[0]}`), flag.join(' '));
    }
  } finally {
    rmSync(state, { recursive: true, force: true });
  }
});

test('flags: a bad test-only duration or --after value is a bad argument (exit 2), named on stderr', () => {
  const state = mkdtempSync(join(tmpdir(), 'plumie-identity-'));
  try {
    for (const flag of [['--idle-ms', 'abc'], ['--exit-idle-ms', '0'], ['--update-read-ms=-5'], ['--successor-ms', ''], ['--after', 'abc'], ['--after=1.5']]) {
      const r = spawnSync(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning',
        new URL('../src/main.ts', import.meta.url).pathname, '--no-parent', '--state-dir', state, ...flag], { encoding: 'utf8', timeout: 60_000 });
      assert.equal(r.status, EXIT.badArgs, flag.join(' '));
      assert.match(r.stderr, new RegExp(`^Plumie backend: bad ${flag[0].split('=')[0]} `), flag.join(' '));
    }
  } finally {
    rmSync(state, { recursive: true, force: true });
  }
});
