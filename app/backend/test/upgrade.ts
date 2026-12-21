// The one refused handover after the rename, for real (opt-in, slow: about 30 s; not in check.sh).
// Run: app/backend/test/upgrade.sh [<git ref of the old code>]
// A daemon of the pre-rename code (git archive into a temp folder, its node_modules a link to this
// tree's) runs on a temp state folder, started as the old shell started it: with `--app Plumie`. Then
// its checkout changes to this tree's code (app/backend/src, app/backend/dev, app/web), as a pull would.
// Its successor inherits `--app`, which this code no longer knows: it exits 2, and the old daemon stays,
// logs the failed handover and keeps serving. Then the recovery (docs/Daemon files.md, "The one refused
// handover after the rename"): the old daemon is stopped, as "Stop All Work…" does, and a fresh start
// with the new shell's flags runs this code and keeps state.json.
// Prints one pass or fail line; exits nonzero on a failure. Kills every daemon it started.
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, openSync, closeSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.argv[2] ?? 'rearch-base-2026-12-21';
const APP = fileURLToPath(new URL('../../', import.meta.url));
const REPO = join(APP, '..');
const root = mkdtempSync(join(tmpdir(), 'plumie-upgrade-'));
const old = join(root, 'checkout'), stateDir = join(root, 'state'), claudeDir = join(root, 'claude');
const SID = '9a9a9a9a-0000-4000-8000-000000000001';
const NODE = ['--disable-warning=ExperimentalWarning', '--experimental-strip-types'];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const readJson = (f: string): Record<string, unknown> | null => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const readText = (f: string): string => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
// Every node process whose command line names this run's state folder.
const daemons = (): number[] => execFileSync('ps', ['-ax', '-o', 'pid=,command='], { encoding: 'utf8' })
  .split('\n').filter((l) => l.includes(stateDir) && l.includes('main.ts')).map((l) => Number(l.trim().split(/\s+/)[0]));
async function until<T>(what: string, ms: number, f: () => T | null | undefined | false): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = f();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await sleep(100);
  }
}
const api = (i: Record<string, unknown>, path: string, init?: RequestInit) => fetch(`http://127.0.0.1:${i.port}/api/${path}?token=${i.token}`, init);
function check(ok: unknown, what: string): void {
  if (!ok) throw new Error(what);
}
// A daemon started as a shell starts one: detached, stdout and stderr on daemon.log.
function startDaemon(main: string, flags: string[]): number {
  const logFd = openSync(join(stateDir, 'daemon.log'), 'a', 0o600);
  const child = spawn(process.execPath, [...NODE, main, ...flags], { detached: true, stdio: ['ignore', logFd, logFd] });
  closeSync(logFd);
  child.unref();
  return child.pid as number;
}
// The shell's flags with the scripted SDK (PLUMIE_SDK_SCRIPT): no model call, and the seeded state.json kept.
const SHELL = ['--badge', 'needs', '--state-dir', stateDir, '--claude-dir', claudeDir, '--sdk-script', join(claudeDir, 'sdk-script.json')];

let failed: unknown = null;
try {
  // The old checkout: the base's app/, its node_modules this tree's (every package the base pins, at its version).
  mkdirSync(old);
  execFileSync('sh', ['-c', `git -C "$1" archive "$2" app | tar -x -C "$3"`, 'sh', REPO, BASE, old]);
  const oldBackend = join(old, 'app', 'backend');
  const pins = (f: string) => (JSON.parse(readFileSync(f, 'utf8')) as { packages: Record<string, { version?: string }> }).packages;
  const was = pins(join(oldBackend, 'package-lock.json')), now = pins(join(APP, 'backend', 'package-lock.json'));
  const moved = Object.keys(was).filter((k) => k !== '' && now[k]?.version !== was[k].version);
  check(moved.length === 0, `the base pins other versions, the linked node_modules would not be its own: ${moved.join(', ')}`);
  symlinkSync(join(APP, 'backend', 'node_modules'), join(oldBackend, 'node_modules'));

  // A state folder with something to keep, and an empty claude folder (the script runs nothing).
  mkdirSync(join(claudeDir, 'projects'), { recursive: true });
  mkdirSync(stateDir, { mode: 0o700 });
  const seeded = {
    version: 1,
    open: [{ id: SID, cwd: root, openedAt: 1, closedAt: null }],
    layout: { groups: [{ id: 'g1', name: 'Kept', ids: [SID] }], others: [] },
    reviewed: ['agent-kept'],
    models: { [SID]: { model: 'haiku', effort: null } },
    settings: { writerModel: 'haiku' },
  };
  writeFileSync(join(stateDir, 'state.json'), JSON.stringify(seeded));

  // The old daemon as the old shell started it, `--app Plumie` included.
  const oldPid = startDaemon(join(oldBackend, 'src', 'main.ts'), ['--app', 'Plumie', ...SHELL]);
  const before = await until('the old daemon.json', 30_000, () => {
    const i = readJson(join(stateDir, 'daemon.json'));
    return i && i.pid === oldPid ? i : null;
  });
  check((await (await api(before, 'ping')).json() as { pid?: number }).pid === oldPid, 'the old daemon answers /api/ping');

  // The checkout moves to this tree's code.
  for (const dir of ['backend/src', 'backend/dev', 'web']) {
    rmSync(join(old, 'app', dir), { recursive: true, force: true });
    cpSync(join(APP, dir), join(old, 'app', dir), { recursive: true });
  }

  // Two code readings 10 s apart, then the handover: the successor refuses `--app`, the old daemon stays.
  await until('the failed handover in backend.log', 60_000, () => /handover\.failed/.test(readText(join(stateDir, 'backend.log'))));
  check(/Plumie backend: .*'--app'/.test(readText(join(stateDir, 'daemon.log'))), 'daemon.log names the refused --app');
  check(alive(oldPid), 'the old daemon stays');
  check(readJson(join(stateDir, 'daemon.json'))?.pid === oldPid, 'daemon.json still names the old daemon');
  check((await (await api(before, 'ping')).json() as { pid?: number }).pid === oldPid, 'the old daemon still answers /api/ping');
  const running = daemons();
  check(running.length === 1 && running[0] === oldPid, `only the old daemon runs: ${running.join(', ') || 'none'}`);

  // The recovery: "Stop All Work…" stops it, and the rebuilt app starts a fresh daemon with its own flags.
  check((await api(before, 'stop', { method: 'POST' })).ok, 'stop the old daemon');
  await until('the old daemon gone', 15_000, () => !alive(oldPid));
  const newPid = startDaemon(join(APP, 'backend', 'src', 'main.ts'), SHELL);
  const after = await until('the new daemon.json', 30_000, () => {
    const i = readJson(join(stateDir, 'daemon.json'));
    return i && i.pid === newPid ? i : null;
  });
  const ping = await (await api(after, 'ping')).json() as { pid?: number; code?: string };
  check(ping.pid === newPid && ping.code === after.code, `ping ${JSON.stringify(ping)}`);
  check(after.code !== before.code, 'a new code hash');
  const st = readJson(join(stateDir, 'state.json')) as typeof seeded | null;
  check(st?.open.some((e) => e.id === SID && e.cwd === root), 'state.json keeps the open list');
  check(st?.layout.groups.some((g) => g.name === 'Kept' && g.ids.includes(SID)), 'state.json keeps the layout');
  check(st?.reviewed.includes('agent-kept'), 'state.json keeps the reviewed marks');
  check(st?.models[SID]?.model === 'haiku', 'state.json keeps the model choice');
  check((await api(after, 'stop', { method: 'POST' })).ok, 'stop');
  await until('the new daemon gone', 15_000, () => !alive(newPid));
} catch (e) {
  failed = e;
}
for (const pid of daemons()) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }
if (failed) {
  console.log(`upgrade: fail (${(failed as Error).message ?? failed})`);
  console.log(`  kept for a look: ${root}`);
  process.exit(1);
}
rmSync(root, { recursive: true, force: true });
console.log(`upgrade: pass (${BASE} daemon's successor refused, the old daemon stayed; a fresh start kept state.json)`);
