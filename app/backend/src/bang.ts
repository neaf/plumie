// Bash mode, as `!` in the Claude Code CLI: a command typed
// after `!` runs in the session's folder through the user's shell (`$SHELL -c <command>`, the daemon's env,
// which login-env.ts merged at start), never interpolated into another shell string. It runs in one
// pseudo-terminal for its whole run (pty.ts), so it sees a terminal (isatty) and can read a line typed into
// it, with stderr on its own pipe. Its shell view is that terminal: terms.ts keeps the
// raw stream for the page's terminal emulator (stderr in red), and takes your keys and the view's size.
// TERM=xterm-256color, and PAGER=cat, so `git log` and the like print and end instead of waiting in a
// pager. Its output as plain text (pty.ts PlainText: no escape sequences, the pty's CRLF as LF), capped at
// 30,000 characters of that plain text (the Bash tool's default), is what the row, the preview and Claude
// get; past the cap only its terminal gets more. Ctrl-C typed in
// its terminal interrupts it (the pty's SIGINT to its group; an exit of 130 after it reads as stopped by
// you); kill() (its stop) ends its whole tree (pty.ts stop: SIGCONT to what is stopped, SIGTERM leaves
// first, SIGKILL 3 s later). It waits for input by
// pty.ts InputWatch's rule (docs/Claude Code terminals.md, "Waits for input"), which never makes the session
// need you (you started it and know it's there), and gets its panel card by runs.ts cardAt. The
// command and its output then go to the session in the CLI's format (`<bash-input>`, `<bash-stdout>`,
// `<bash-stderr>`), joined with "\n" into one user message that starts a turn (bash-mode.ts share,
// sdk.ts pushBang), so Claude reacts to it without a follow-up of yours. A command you typed into (a key
// of yours reached its terminal while it ran: `typed`) is yours instead: its end wakes no one, and Claude
// gets one line in place of it (bashNote), as context that goes with your next message (bash-mode.ts note). The record format itself (`bashInput`, `bashOutput`,
// `bashNote`, `splitBash`) is claude-jsonl.ts's.
import { InputWatch, PlainText, shellPty } from './pty.ts';
import type { PtyRun, PtyStart } from './pty.ts';
import { cardAt } from './runs.ts';
import type { Term, Terms } from './terms.ts';
import { BANG_CAP } from './claude-jsonl.ts';

export const KILL_AFTER_MS = 3000;
export const BANG_TICK_MS = 100; // the page gets the output at most this often while it runs

// One run, as the page shows it until its records land in the transcript. `exit`: the shell's exit
// code (128 + the signal's number when a signal ended it); null while it runs. `end`: when it ended (ms).
// `waiting`: it waits for input now (pty.ts InputWatch: a prompt-shaped last line, quiet); `quiet`: no
// output for a while without such a line, so it may wait (a hint only); `waitedAt`: when it first waited.
// `cardAt`: when its panel card shows (runs.ts), null for none. `typed`: a key of yours reached it while it
// ran (terms.ts Term.typedInto), set at its end: it is yours, and its end wakes no one.
// `bg`: when you sent it to the background (ms), null while it ties up the box:
// the same process goes on, only the session's one foreground slot is free (session.ts backgroundBang).
export type BangRun = {
  id: string; cmd: string; out: string; err: string; cut: boolean;
  running: boolean; exit: number | null; interrupted: boolean; at: number; end: number | null;
  waiting: boolean; quiet: boolean; waitedAt: number | null; cardAt: number | null; typed: boolean; bg: number | null;
  error?: string; // it couldn't start, or couldn't go to Claude
};

export type BangOptions = {
  id: string;
  cmd: string;
  cwd: string;
  env?: NodeJS.ProcessEnv; // default: the daemon's (with the login env merged)
  shell?: string; // default: $SHELL, else /bin/zsh
  cap?: number;
  killAfterMs?: number;
  tickMs?: number;
  promptMs?: number; // pty.ts PROMPT_QUIET_MS
  hintMs?: number; // pty.ts QUIET_HINT_MS
  now?: () => number;
  start?: PtyStart; // default: pty.ts shellPty
  terms?: Terms; // its terminal for the page (terms.ts); none in some tests
  onUpdate: (run: BangRun) => void; // throttled while it runs
  onDone: (run: BangRun) => void;
};

export class Bang {
  readonly run: BangRun;
  private pty: PtyRun | null = null;
  private term: Term | null = null;
  private opts: BangOptions;
  private tick: NodeJS.Timeout | null = null;
  private watch: InputWatch | null = null;
  private finished = false;
  // what the pty gave as plain text, before the cap; dropped once the cap is reached (`full`): nothing more is kept
  private plain: { out: PlainText; err: PlainText } | null = { out: new PlainText(), err: new PlainText() };
  private full = false;

  constructor(opts: BangOptions) {
    this.opts = opts;
    const at = this.now();
    this.run = { id: opts.id, cmd: opts.cmd, out: '', err: '', cut: false, running: true, exit: null, interrupted: false, at, end: null, waiting: false, quiet: false, waitedAt: null, cardAt: cardAt(at, null), typed: false, bg: null };
    const env: NodeJS.ProcessEnv = { ...(opts.env ?? process.env), TERM: 'xterm-256color', PAGER: 'cat', GIT_PAGER: 'cat' };
    const shell = opts.shell || env.SHELL || '/bin/zsh';
    this.term = opts.terms?.open(opts.id, { write: (d) => this.pty?.write(d), resize: (c, r) => this.pty?.resize(c, r) }) ?? null;
    const size = opts.terms?.size;
    try {
      this.pty = (opts.start ?? shellPty)(opts.cmd, { cwd: opts.cwd, env, shell, login: false, cols: size?.cols, rows: size?.rows, onData: (d) => this.take('out', d), onErr: (d) => this.take('err', d) });
    } catch (e) {
      // spawn throws for some arguments (a NUL byte in the command): the caller hears it after this
      // constructor returns, as for any other end, never from inside it
      queueMicrotask(() => this.fail(e));
      return;
    }
    this.watch = new InputWatch({ now: () => this.now(), promptMs: opts.promptMs, hintMs: opts.hintMs, onChange: (st) => {
      if (this.finished) return;
      this.sync();
      Object.assign(this.run, st);
      this.run.cardAt = cardAt(this.run.at, null, st.waitedAt);
      this.opts.onUpdate(this.run);
    } });
    void this.pty.done.then((end) => {
      if (end.error) { this.fail(end.error); return; }
      this.run.exit = end.code;
      this.finish();
    });
  }

  // Its stop: its whole tree ends (pty.ts stop, reap.ts: SIGCONT to what is stopped, SIGTERM leaves first,
  // SIGKILL after 3 s to what is still there with the same start).
  kill(): void {
    if (this.finished || !this.pty) return;
    this.run.interrupted = true;
    this.pty.stop(this.opts.killAfterMs ?? KILL_AFTER_MS);
  }

  // Sent to the background: a state change only. Its process, terminal and output go on as
  // they were; nothing is restarted or signalled. False once it ended, or when it is there already.
  toBackground(): boolean {
    if (this.finished || this.run.bg !== null) return false;
    this.sync();
    this.run.bg = this.now();
    this.opts.onUpdate(this.run);
    return true;
  }

  // Its process group (the inner shell's pid), once the pty reported it.
  get pid(): number | null {
    return this.pty?.group() ?? null;
  }

  // The cap the output is cut at, in characters (code points).
  get cap(): number {
    return this.opts.cap ?? BANG_CAP;
  }

  private now(): number {
    return (this.opts.now ?? Date.now)();
  }

  // The output as plain text (pty.ts PlainText, the one place the pty's CRLF and escapes go), out and err
  // together cut at the cap by code point (a cut never splits a surrogate pair). Each chunk costs work in
  // proportion to itself; the run's text is put together at its updates (sync).
  private take(which: 'out' | 'err', d: string): void {
    if (this.finished) return;
    this.watch?.take(which, d);
    if (which === 'out') this.term?.push(d);
    else this.term?.pushLines(`\x1b[31m${d}\x1b[39m`);
    if (this.full || !this.plain) { this.run.cut = true; return; }
    const p = this.plain;
    p[which].push(d);
    if (p.out.bound() + p.err.bound() > this.cap && p.out.size() + p.err.size() > this.cap) {
      const out = [...p.out.text()], err = [...p.err.text()];
      this.full = true;
      this.plain = null;
      this.run.cut = true;
      const keepOut = Math.min(out.length, this.cap);
      this.run.out = out.slice(0, keepOut).join('');
      this.run.err = err.slice(0, Math.max(0, this.cap - keepOut)).join('');
    }
    if (!this.tick) this.tick = setTimeout(() => { this.tick = null; if (!this.finished) { this.sync(); this.opts.onUpdate(this.run); } }, this.opts.tickMs ?? BANG_TICK_MS);
  }

  // the run's text from what came, before the run is handed on
  private sync(): void {
    if (!this.plain) return;
    this.run.out = this.plain.out.text();
    this.run.err = this.plain.err.text();
  }

  private fail(e: unknown): void {
    if (this.finished) return;
    this.run.error = `The command couldn't start: ${String((e as Error)?.message ?? e).slice(0, 200)}`;
    this.finish();
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    if (this.tick) clearTimeout(this.tick);
    this.sync();
    this.plain = null;
    this.watch?.stop();
    if (this.term?.ctrlC() && this.run.exit === 130) this.run.interrupted = true; // Ctrl-C typed in its terminal ended it
    this.run.typed = this.term?.typedInto ?? false;
    this.term?.end();
    this.run.running = false;
    this.run.waiting = false;
    this.run.quiet = false;
    this.run.end = this.now();
    this.run.cardAt = cardAt(this.run.at, this.run.end, this.run.waitedAt);
    this.opts.onDone(this.run);
  }
}
