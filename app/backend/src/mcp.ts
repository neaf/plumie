// /mcp (R5.15): the MCP servers of a session Plumie runs, and what you can do to one: sign in,
// sign out, reconnect, enable or disable. The backend owns the panel's state: each session's rows,
// the action that runs on a server, and the last action's error, sent whole as one `mcp` frame to
// every page (protocol.js). The status and the control calls come from the session's process, or,
// while none runs, from an idle probe in its folder (sdk.ts mcpProbe): one per folder, shared by the
// panels of every session there, closed after a quiet while (NFR-10).
// Sign-in and sign-out run the bundled CLI's `claude mcp login|logout <name>` in the session's
// folder, as server config can be project-scoped. A sign-in runs under a pseudo-terminal (the CLI
// refuses one without a TTY); it opens your browser itself and ends when its flow does, or when the
// panel's Cancel kills it. Facts: docs/Agent SDK.md, "MCP servers: status, sign-in" (live runs MC-1, MC-2), and
// docs/Claude Code terminals.md, "claude mcp login and logout".
import { runChild } from './child.ts';
import { APP } from './identity.ts';
import type { McpServerStatus } from '@anthropic-ai/claude-agent-sdk';
import type { McpControl } from './sdk.ts';
import { bundledCli } from './sdk.ts';
import type { Log } from './log.ts';
import { nullLog } from './log.ts';

export const LOGIN_TIMEOUT_MS = 5 * 60_000; // the browser flow; the CLI waits for it
export const CLI_TIMEOUT_MS = 30_000; // logout
export const PROBE_IDLE_MS = 3 * 60_000; // a probe closes this long after the panel last asked
export const SETTLE_MS = 500; // the next read while a server connects, or the first read came back empty
export const SETTLE_TRIES = 20;
const OUT_CAP = 64 * 1024;
const SCRIPT = '/usr/bin/script';

// The words people see (FR-CONN-01: no "MCP" or "server"), as the panel's own (mcp-panel.js).
export const TERMINAL_NOTE = 'This chat is open in Terminal, so its connections are changed there.';
export const NO_CONTROL = `${APP.name} couldn't read this chat's connections.`;

export type Action = 'login' | 'logout' | 'reconnect' | 'enable' | 'disable';
export const MCP_ACTIONS: readonly Action[] = ['login', 'logout', 'reconnect', 'enable', 'disable'];
export type Kind = 'http' | 'sse' | 'ws' | 'stdio' | 'sdk' | 'claudeai-proxy' | 'other';
// What the page shows of one server: `signIn` for the kinds `claude mcp login` takes (HTTP, SSE, a
// claude.ai connector); `reconnect` not for an in-process server or a disabled one (MC-1). `raw`: a
// failed server's own status error, scrubbed; `fail`: the last action's error on this row, as data a page
// words itself (Fail), until the next action on that row. Both are additive: `error` keeps its sentence.
export type McpRow = { name: string; status: McpServerStatus['status']; kind: Kind; scope: string | null; signIn: boolean; reconnect: boolean; busy: Action | null; raw: string | null; fail?: Fail | null };
// An action's error as data: `failed` (why: the CLI's or the control call's sentence, may be ''), `timeout`
// (a sign-in past `minutes`), `noanswer` (the CLI didn't answer), `reconnect` (signed in, the reconnect
// after it failed: why), `unread` (no control call to make it with).
export type Fail = { action: Action; kind: 'failed' | 'timeout' | 'noanswer' | 'reconnect' | 'unread'; why: string; minutes?: number };
// What happened, for a client's diagnostic text (`events`): a server's status changed, or an action on it failed.
export type McpEvent = { cwd: string; name: string; status?: McpServerStatus['status']; action?: Action; kind?: Fail['kind']; raw: string | null };
export const RAW_CAP = 300;

export type RunResult = { code: number | null; stdout: string; stderr: string; timedOut?: boolean };
// `pty`: run it under a pseudo-terminal, as `claude mcp login` needs one (MC-2).
export type McpRunner = (args: string[], o: { cwd: string; timeoutMs: number; signal: AbortSignal; pty: boolean }) => Promise<RunResult>;
export type McpTarget = { id: string; cwd: string; terminal: boolean; control(): McpControl | null };
export type ProbeFn = (cwd: string) => { control: McpControl | null; close: () => void };
export type Result = { ok: true } | { ok: false; error: string };

export type McpDeps = {
  runner: McpRunner;
  probe: ProbeFn;
  send: (msg: object) => void; // to every page (publisher.broadcast)
  event?: (e: McpEvent) => void; // to the recent events (events.ts)
  log?: Log;
  settleMs?: number;
  loginTimeoutMs?: number;
  probeIdleMs?: number;
};

type Panel = {
  rows: McpRow[];
  busy: Map<string, Action>;
  runs: Map<string, AbortController>; // a server's running CLI, for Cancel
  fails: Map<string, Fail>; // each server's last action's error (McpRow.fail)
  seen: Map<string, string>; // each server's last status, for the events
  error: string | null;
  note: string | null;
  reading: boolean;
  probeCwd: string | null; // the folder whose shared probe this panel uses
  fresh: boolean; // the source is new: an empty first answer is read again (MC-1)
  seq: number;
};
// A folder's idle probe and the sessions whose panels use it; it closes PROBE_IDLE_MS after the last ask.
type Probe = { probe: { control: McpControl | null; close: () => void }; users: Set<string>; idle: NodeJS.Timeout | null };

const REMOTE: readonly Kind[] = ['http', 'sse', 'claudeai-proxy'];

export function kindOf(s: McpServerStatus): Kind {
  if (s.source === 'sdk') return 'sdk';
  const c = s.config as { type?: string; command?: string } | undefined;
  const t = c?.type ?? (c?.command ? 'stdio' : undefined);
  return t === 'http' || t === 'sse' || t === 'ws' || t === 'stdio' || t === 'sdk' || t === 'claudeai-proxy' ? t : 'other';
}

export function rowOf(s: McpServerStatus, busy: Action | null = null): McpRow {
  const kind = kindOf(s);
  const raw = s.status === 'failed' && typeof s.error === 'string' && s.error.trim() ? scrub(s.error).slice(0, RAW_CAP) : null;
  return { name: s.name, status: s.status, kind, scope: s.scope ?? null, signIn: REMOTE.includes(kind), reconnect: kind !== 'sdk' && s.status !== 'disabled', busy, raw };
}

// A raw error as it may be shown or copied, with no secret: no URL's query or fragment (a sign-in URL
// carries its state), no value after a word such as token or key, no long key-like word, no control characters.
export function scrub(text: string): string {
  return text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ' ')
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/[^\s?#]+)[?#]\S*/gi, '$1')
    .replace(/\b(bearer|token|key|secret|password|authorization)(\s*[:=]\s*|\s+)(bearer\s+)?\S+/gi, '$1$2$3…')
    .replace(/\b(sk|pk|rk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{8,}/g, '…')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '…')
    .replace(/\s+/g, ' ').trim();
}

// One sentence from what a CLI or a control call said: its last line, the first sentence of it, with
// no URL (a sign-in prints its authorization URL; the panel never shows one) and no echoed Ctrl-D: script(1)
// sends one when its stdin, /dev/null, ends, which the pty echoes as `^D` and two backspaces (docs/macOS.md).
// A literal "^D" in what the CLI says stays.
export function sentence(text: string): string {
  const lines = text.replace(/\^D\x08\x08/g, '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\x1b\][^\x07]*\x07/g, '').replace(/[\x00-\x08\x0b-\x1f]/g, '').replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const last = lines.pop() ?? '';
  const m = /^(.+?[.!?])(\s|$)/.exec(last);
  const s = (m ? m[1] : last).slice(0, 200);
  return s && !/[.!?]$/.test(s) ? s + '.' : s;
}

const VERB: Record<Action, string> = { login: 'Sign-in to', logout: 'Sign-out from', reconnect: 'Reconnecting', enable: 'Enabling', disable: 'Disabling' };
const failed = (a: Action, name: string, why: string) => `${VERB[a]} ${name} failed${why ? `: ${why.replace(/\.$/, '')}` : ''}.`;

export class Mcp {
  private d: McpDeps;
  private log: Log;
  private panels = new Map<string, Panel>();
  private probes = new Map<string, Probe>(); // by folder
  private aborts = new Set<AbortController>();

  constructor(d: McpDeps) {
    this.d = d;
    this.log = d.log ?? nullLog;
  }

  // The page opened the panel, or asks again: the rows, read now.
  async list(t: McpTarget): Promise<void> {
    const p = this.panel(t.id);
    if (t.terminal) { p.note = TERMINAL_NOTE; p.rows = []; this.publish(t.id); return; }
    p.note = null;
    p.error = null;
    await this.refresh(t, p);
  }

  // One action on one server. The ack is ok once it ran (its error shows in the panel); a refusal
  // (a terminal holds it, the server is busy) is the ack's error. `cancel` kills a running sign-in.
  async act(t: McpTarget, name: string, action: Action | 'cancel'): Promise<Result> {
    if (t.terminal) return { ok: false, error: TERMINAL_NOTE };
    if (action === 'cancel') return this.cancel(t.id, name);
    if (!MCP_ACTIONS.includes(action)) return { ok: false, error: `${APP.name} doesn't know that action for a connection.` };
    const p = this.panel(t.id);
    if (p.busy.has(name)) return { ok: false, error: `${name} is still busy. Wait for it to finish.` };
    p.busy.set(name, action);
    p.fails.delete(name);
    p.error = null;
    p.note = null;
    this.publish(t.id);
    this.log('mcp.action', { sid: t.id, action });
    let raw: string | null = null;
    try {
      const f = await this.run(t, p, name, action);
      p.error = f?.text ?? null;
      if (f) p.fails.set(name, f.fail);
    } catch (e) {
      const msg = String((e as Error)?.message ?? e), why = sentence(msg);
      p.error = failed(action, name, why);
      p.fails.set(name, { action, kind: 'failed', why });
      raw = scrub(msg).slice(0, RAW_CAP);
    } finally {
      p.busy.delete(name);
    }
    if (p.error) this.log('mcp.failed', { sid: t.id, action });
    const fail = p.fails.get(name);
    if (fail) this.d.event?.({ cwd: t.cwd, name, action, kind: fail.kind, raw });
    await this.refresh(t, p);
    return { ok: true };
  }

  // Cancel: the running CLI on that server is killed; its row goes back to what the status says.
  cancel(sid: string, name: string): Result {
    const run = this.panels.get(sid)?.runs.get(name);
    if (!run) return { ok: false, error: `Nothing runs on ${name}.` };
    this.log('mcp.cancel', { sid });
    run.abort();
    return { ok: true };
  }

  // The session closed: its probe and panel go.
  forget(sid: string): void {
    const p = this.panels.get(sid);
    if (!p) return;
    this.leaveProbe(sid, p);
    this.panels.delete(sid);
  }

  stop(): void {
    for (const a of this.aborts) a.abort();
    for (const sid of [...this.panels.keys()]) this.forget(sid);
    for (const cwd of [...this.probes.keys()]) this.closeProbe(cwd);
  }

  // what the page is sent
  frame(sid: string): object {
    const p = this.panel(sid);
    return { t: 'mcp', sid, servers: p.rows.map((r) => ({ ...r, busy: p.busy.get(r.name) ?? null, fail: p.fails.get(r.name) ?? null })), error: p.error, note: p.note, reading: p.reading };
  }

  private publish(sid: string): void {
    this.d.send(this.frame(sid));
  }

  private panel(sid: string): Panel {
    let p = this.panels.get(sid);
    if (!p) this.panels.set(sid, p = { rows: [], busy: new Map(), runs: new Map(), fails: new Map(), seen: new Map(), error: null, note: null, reading: false, probeCwd: null, fresh: true, seq: 0 });
    return p;
  }

  // The session's own process, else the probe of its folder, which panels of other sessions there share.
  private control(t: McpTarget, p: Panel): McpControl | null {
    const own = t.control();
    if (own) {
      if (p.probeCwd !== null) { this.leaveProbe(t.id, p); p.fresh = true; }
      return own;
    }
    if (p.probeCwd !== t.cwd) {
      this.leaveProbe(t.id, p);
      p.probeCwd = t.cwd;
      p.fresh = true;
    }
    let e = this.probes.get(t.cwd);
    if (!e) this.probes.set(t.cwd, e = { probe: this.d.probe(t.cwd), users: new Set(), idle: null });
    e.users.add(t.id);
    if (e.idle) clearTimeout(e.idle);
    const cwd = t.cwd, entry = e;
    e.idle = setTimeout(() => { entry.idle = null; this.closeProbe(cwd); }, this.d.probeIdleMs ?? PROBE_IDLE_MS);
    e.idle.unref?.();
    return e.probe.control;
  }

  // This panel no longer uses its folder's probe; the last panel to leave closes it.
  private leaveProbe(sid: string, p: Panel): void {
    const cwd = p.probeCwd;
    p.probeCwd = null;
    if (cwd === null) return;
    const e = this.probes.get(cwd);
    if (!e) return;
    e.users.delete(sid);
    if (!e.users.size) this.closeProbe(cwd);
  }

  // The probe of `cwd` closes; a panel that used it reads from a fresh one next time.
  private closeProbe(cwd: string): void {
    const e = this.probes.get(cwd);
    if (!e) return;
    this.probes.delete(cwd);
    if (e.idle) clearTimeout(e.idle);
    e.idle = null;
    for (const sid of e.users) { const p = this.panels.get(sid); if (p?.probeCwd === cwd) { p.probeCwd = null; p.fresh = true; } }
    e.probe.close();
  }

  // Reads the status; again while a server connects, or while a fresh source answers with none yet.
  private async refresh(t: McpTarget, p: Panel): Promise<void> {
    const seq = ++p.seq;
    p.reading = true;
    this.publish(t.id);
    const ms = this.d.settleMs ?? SETTLE_MS;
    for (let i = 0; i < SETTLE_TRIES; i++) {
      const c = this.control(t, p);
      if (!c) { p.error = NO_CONTROL; break; }
      let list: McpServerStatus[];
      try {
        list = await c.mcpServerStatus();
      } catch {
        p.error = NO_CONTROL;
        break;
      }
      if (seq !== p.seq) return; // a newer read runs
      const waitMore = (p.fresh && !list.length) || list.some((s) => s.status === 'pending');
      if (list.length) p.fresh = false;
      p.rows = list.filter((s) => s && typeof s.name === 'string').map((s) => rowOf(s)).sort((a, b) => a.name.localeCompare(b.name));
      this.statusEvents(t, p);
      if (!waitMore || i === SETTLE_TRIES - 1) break;
      this.publish(t.id);
      await new Promise((r) => setTimeout(r, ms));
      if (seq !== p.seq) return;
    }
    p.fresh = false;
    p.reading = false;
    this.publish(t.id);
  }

  // An event for each server whose status changed since the last read; a panel's first read gives only
  // the ones that need something (failed, needs-auth).
  private statusEvents(t: McpTarget, p: Panel): void {
    for (const r of p.rows) {
      const was = p.seen.get(r.name);
      p.seen.set(r.name, r.status);
      if (was === r.status || r.status === 'pending' || (was === undefined && r.status !== 'failed' && r.status !== 'needs-auth')) continue;
      this.d.event?.({ cwd: t.cwd, name: r.name, status: r.status, raw: r.raw });
    }
  }

  // The action; its error as a sentence (`error`) and as data (`fail`), or null.
  private async run(t: McpTarget, p: Panel, name: string, action: Action): Promise<{ text: string; fail: Fail } | null> {
    const out = (text: string, kind: Fail['kind'], why = '', minutes?: number) => ({ text, fail: { action, kind, why, ...(minutes ? { minutes } : {}) } });
    if (action === 'login' || action === 'logout') {
      const login = action === 'login';
      const r = await this.cli(p, name, ['mcp', action, name], t.cwd, login ? this.d.loginTimeoutMs ?? LOGIN_TIMEOUT_MS : CLI_TIMEOUT_MS, login);
      if (r.cancelled) return null;
      const minutes = Math.round((this.d.loginTimeoutMs ?? LOGIN_TIMEOUT_MS) / 60_000);
      if (r.timedOut) return action === 'login' ? out(`The sign-in to ${name} didn't finish within ${minutes} minutes.`, 'timeout', '', minutes) : out(failed(action, name, 'the CLI didn\'t answer'), 'noanswer');
      if (r.code !== 0) { const why = sentence(r.stderr || r.stdout); return out(failed(action, name, why || `the CLI ended with code ${r.code}`), 'failed', why); }
      // the running session picks the new credentials up on a reconnect (logout too: it drops the old ones)
      const c = this.control(t, p);
      try {
        await c?.reconnectMcpServer(name);
      } catch (e) {
        const why = sentence(String((e as Error)?.message ?? e));
        if (action === 'login') return out(`Signed in, but ${name} didn't reconnect: ${why.replace(/\.$/, '')}.`, 'reconnect', why);
      }
      return null;
    }
    const c = this.control(t, p);
    if (!c) return out(NO_CONTROL, 'unread');
    if (action === 'reconnect') await c.reconnectMcpServer(name);
    else await c.toggleMcpServer(name, action === 'enable');
    return null;
  }

  private async cli(p: Panel, name: string, args: string[], cwd: string, timeoutMs: number, pty: boolean): Promise<RunResult & { cancelled: boolean }> {
    const ac = new AbortController();
    this.aborts.add(ac);
    p.runs.set(name, ac);
    try {
      const r = await this.d.runner(args, { cwd, timeoutMs, signal: ac.signal, pty });
      return { ...r, cancelled: ac.signal.aborted };
    } finally {
      this.aborts.delete(ac);
      if (p.runs.get(name) === ac) p.runs.delete(name);
    }
  }
}

// The real runner: the bundled CLI, its output kept in memory for the error sentence and never
// logged (a sign-in's holds its authorization URL). With `pty` it runs under macOS's script(1)
// (`script -q /dev/null <cli> …`: a pseudo-terminal, the child's exit code as its own; its stdin
// /dev/null, as script refuses a socket there), else with no TTY. Through child.ts: ended at the timeout or
// on abort with SIGTERM, then SIGKILL; script's end hangs the pty up, which ends the CLI (MC-2). A spawn that
// fails (no script, no CLI) settles with its error as stderr; each stream keeps OUT_CAP bytes.
export function cliRunnerWith(cli: () => string | null, script = SCRIPT): McpRunner {
  return async (args, o) => {
    const file = cli();
    if (!file) return { code: 127, stdout: '', stderr: `${APP.name} can't find the Claude Code CLI that came with the Agent SDK.` };
    const [cmd, argv] = o.pty ? [script, ['-q', '/dev/null', file, ...args]] : [file, args];
    const r = await runChild(cmd, argv, { cwd: o.cwd, timeoutMs: o.timeoutMs, signal: o.signal, maxBytes: OUT_CAP });
    return { code: r.code, stdout: r.out, stderr: r.error ? `${r.err}${r.error}` : r.err, timedOut: r.timedOut };
  };
}
export const cliRunner: McpRunner = cliRunnerWith(bundledCli);
