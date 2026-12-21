// A daemon whose stop never finishes, for daemon.test.ts's watchdog: the lifecycle of daemon.ts with
// made-up parts whose `close` never settles (a socket or listener that never closes). Prints `ready`
// once it is ready; the test sends SIGTERM. Its events go to <state>/backend.log.
import { join } from 'node:path';
import { startDaemon } from '../../src/daemon.ts';
import { openLog } from '../../src/log.ts';

const [stateDir, watchdogMs] = process.argv.slice(2);
const log = openLog(join(stateDir, 'backend.log'));
const daemon = await startDaemon({
  stateDir, log, backendDir: new URL('../..', import.meta.url).pathname, parent: false, stopWatchdogMs: Number(watchdogMs),
});
await daemon.ready({
  busy: () => false, pages: () => 0, broadcast: () => {}, refuse: () => {}, stop: () => {},
  flush: () => log('test.flushed'),
  close: () => new Promise(() => {}),
}, { port: 1, token: 'a'.repeat(64), version: '0.0.0', v: 1 });
setInterval(() => {}, 1000); // the server a real daemon has, keeping it up
process.stdout.write('ready\n');
