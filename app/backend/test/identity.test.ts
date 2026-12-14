import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP, APP_ERROR, identityFrom, identityOf } from '../src/identity.ts';
import { MARK } from '../src/detached.ts';
import { LOGIN_ENV_FLAG } from '../src/login-env.ts';
import { SERVER } from '../src/agent-tools.ts';
import { CHOICES } from '../src/store.ts';

test('identity: without --app it is Synopia, with exactly the names Synopia always had', () => {
  assert.equal(APP_ERROR, null);
  assert.deepEqual(APP, {
    name: 'Synopia', id: 'synopia', env: 'SYNOPIA_',
    stateDir: '~/Library/Application Support/Synopia', logFile: '~/Library/Logs/Synopia/backend.log',
    mark: 'SYNOPIA_SESSION', loginEnvFlag: 'SYNOPIA_LOGIN_ENV', envBegin: '__SYNOPIA_ENV_BEGIN__',
    mcpServer: 'synopia', tempPrefix: 'synopia-', defaultMode: null,
  });
  assert.deepEqual([MARK, LOGIN_ENV_FLAG, SERVER], ['SYNOPIA_SESSION', 'SYNOPIA_LOGIN_ENV', 'synopia'], 'the modules take their names from it');
  assert.deepEqual(CHOICES, ['synopia', 'mine', 'merged']);
});

test('identity: --app <Name> names everything after it, in both flag forms', () => {
  const want = identityOf('Plumie');
  assert.deepEqual(identityFrom(['--port', '0', '--app', 'Plumie']), { app: want, error: null });
  assert.deepEqual(identityFrom(['--app=Plumie']), { app: want, error: null });
  assert.equal(want.stateDir, '~/Library/Application Support/Plumie');
  assert.equal(want.logFile, '~/Library/Logs/Plumie/backend.log');
  assert.equal(want.defaultMode, 'auto', 'a new Plumie chat starts in auto (decision 58)');
  assert.deepEqual([want.mark, want.loginEnvFlag, want.envBegin, want.mcpServer, want.tempPrefix],
    ['PLUMIE_SESSION', 'PLUMIE_LOGIN_ENV', '__PLUMIE_ENV_BEGIN__', 'plumie', 'plumie-']);
});

test('identity: a bad --app is an error (main.ts exits with a bad argument), the default stays', () => {
  for (const argv of [['--app', 'plumie'], ['--app', 'My App'], ['--app', '../x'], ['--app'], ['--app=']]) {
    const r = identityFrom(argv);
    assert.ok(r.error, argv.join(' '));
    assert.equal(r.app.name, 'Synopia');
  }
});
