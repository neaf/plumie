// Runs one child command to a settled end, so no caller waits for ever (docs/macOS.md "Child commands"):
// - a spawn that fails (a missing file) resolves with `error`;
// - past `timeoutMs`, or when `signal` aborts, the child gets SIGTERM, then SIGKILL after `graceMs`;
// - a child that exited while something it started still holds its stdout open resolves `graceMs` after its exit;
// - each stream keeps at most `maxBytes`, checked per chunk; what is cut sets `cut`.
// Every child the backend runs goes through here except: the CLI (sdk.ts) and the pty (pty.ts), each with its own
// end; the successor daemon (daemon.ts, detached with an IPC channel), the login shell (login-env.ts, its own
// process group killed at its timeout), `open` (open.ts, execFile with a 10 s timeout), the pty's `stty`
// (pty.ts, a resize, no timeout) and the process listing at a crash exit (macos.ts, synchronous).
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';

export const GRACE_MS = 1000;
export const MAX_BYTES = 64 * 1024 * 1024;

export type ChildOptions = {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number; // 0: none
  graceMs?: number;
  maxBytes?: number; // per stream
  input?: string; // written to stdin, which then closes; stdin is ignored without it
  signal?: AbortSignal; // ends the child as the timeout does (a Cancel)
};

// `code` the exit code, `signal` the signal that ended it (null each when it never ran or never ended);
// `error` the spawn's error message; `timedOut` it ran past `timeoutMs`; `cut` a stream passed `maxBytes`.
export type ChildResult = { code: number | null; signal: NodeJS.Signals | null; out: string; err: string; error: string | null; timedOut: boolean; cut: boolean };

export function runChild(bin: string, args: string[], o: ChildOptions = {}): Promise<ChildResult> {
  return new Promise((done) => {
    const max = o.maxBytes ?? MAX_BYTES, grace = o.graceMs ?? GRACE_MS;
    const out: Buffer[] = [], err: Buffer[] = [];
    let outBytes = 0, errBytes = 0, cut = false, timedOut = false, settled = false;
    let code: number | null = null, signal: NodeJS.Signals | null = null;
    const timers: NodeJS.Timeout[] = [];
    const later = (ms: number, f: () => void) => { const h = setTimeout(f, ms); h.unref?.(); timers.push(h); };
    let p: ChildProcess;
    let stopping = false;
    const stop = () => {
      if (stopping || settled) return;
      stopping = true;
      kill(p, 'SIGTERM');
      later(grace, () => { kill(p, 'SIGKILL'); later(grace, () => finish(null)); });
    };
    const onAbort = () => stop();
    const finish = (error: string | null) => {
      if (settled) return;
      settled = true;
      for (const h of timers) clearTimeout(h);
      o.signal?.removeEventListener('abort', onAbort);
      p?.stdout?.destroy();
      p?.stderr?.destroy();
      done({ code, signal, out: Buffer.concat(out).toString('utf8'), err: Buffer.concat(err).toString('utf8'), error, timedOut, cut });
    };
    try {
      p = spawn(bin, args, { cwd: o.cwd, env: o.env ?? process.env, stdio: [o.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    } catch (e) {
      return finish((e as Error).message);
    }
    const keep = (into: Buffer[], n: number, chunk: Buffer): number => {
      if (n >= max) { cut = true; return n; }
      const part = n + chunk.length > max ? chunk.subarray(0, max - n) : chunk;
      if (part !== chunk) cut = true;
      into.push(part);
      return n + part.length;
    };
    p.stdout?.on('data', (c: Buffer) => { outBytes = keep(out, outBytes, c); });
    p.stderr?.on('data', (c: Buffer) => { errBytes = keep(err, errBytes, c); });
    // Node emits `error` without `close` when the spawn itself fails; after a start, `error` is a failed kill
    p.on('error', (e) => { if (p.pid === undefined) finish(e.message); });
    p.on('exit', (c, s) => { code = c; signal = s; later(grace, () => finish(null)); });
    p.on('close', (c, s) => { code = c ?? code; signal = s ?? signal; finish(null); });
    if (o.input !== undefined) { p.stdin?.on('error', () => {}); p.stdin?.end(o.input); }
    const t = o.timeoutMs ?? 0;
    if (t > 0) later(t, () => { timedOut = true; stop(); });
    if (o.signal?.aborted) stop();
    else o.signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function kill(p: ChildProcess, sig: NodeJS.Signals): void {
  try { p.kill(sig); } catch { /* gone */ }
}
