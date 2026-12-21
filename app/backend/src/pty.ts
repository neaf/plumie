// A command run in one pseudo-terminal for its whole run, its output read live and what you type sent to
// it as typed: a terminal. bang.ts runs your `!` commands
// with it. macOS's script(1) gives the pty. Its stdin can't be Node's own pipe, a socket
// ("tcgetattr/ioctl: Operation not supported on socket"), so `cat` copies Node's pipe into a real one
// (sh's `|`), which script takes (tcgetattr there is ENOTTY, which it allows) and writes on to the pty; the
// pty's line discipline then does what a terminal does with it (its echo, Ctrl-C as SIGINT to the
// foreground group, Backspace). Inside the pty a small /bin/sh (the session leader) names the terminal, sets
// its size and turns on job control, so the command runs in a process group of its own, the terminal's
// foreground group: Ctrl-C reaches it, and the sh lives on to write the command's exit code to fd 3. Then
// Node ends cat's input. stop() ends the tree under that sh (reap.ts), stopped processes and children that
// left the group included. resize() sets the terminal's size on its device (stty -f), and
// the kernel sends the command SIGWINCH. With `onErr`, the command's stderr goes to its own pipe (fd 4)
// instead of the terminal. The output is only handed to `onData` and `onErr`: never logged nor stored here
// (a sign-in's can hold a code or a URL). Facts: docs/Claude Code terminals.md, "A command in a pseudo-terminal".
import { execFile, spawn } from 'node:child_process';
import { reaper } from './reap.ts';
import type { Reaper } from './reap.ts';

// `code`: the command's exit code (128 + the signal's number when a signal ended it); null when it timed
// out or never ran. `killed`: stop() was called. `error`: it couldn't start (a folder that is gone).
export type PtyEnd = { code: number | null; timedOut: boolean; killed: boolean; error?: string };
export type PtyRun = {
  write(text: string): void; // to the terminal as typed: "\x03" is Ctrl-C, "\r" Enter
  resize(cols: number, rows: number): void; // the terminal's size: the command gets SIGWINCH
  // Its stop: the command's whole tree ends (reap.ts: SIGCONT to what is stopped, SIGTERM leaves first,
  // SIGKILL after `graceMs`, 3 s by default). One asked before the pty reported the group runs then.
  stop(graceMs?: number): void;
  group(): number | null; // the command's group id (the inner sh's pid), once the pty reported it
  done: Promise<PtyEnd>;
};
export type PtyOptions = {
  cwd: string;
  onData: (text: string) => void; // the terminal: stdout (and stderr without onErr), the echo of what was typed
  onErr?: (text: string) => void; // stderr apart, not a terminal
  timeoutMs?: number; // none by default
  shell?: string; // default /bin/zsh
  login?: boolean; // `-lc` (default) or `-c`
  env?: NodeJS.ProcessEnv; // default: the daemon's
  cols?: number; rows?: number; // the terminal's size at the start (default: script's, 0 x 0)
  reaper?: Reaper; // what ends its tree (reap.ts); default the daemon's
};
export type PtyStart = (command: string, o: PtyOptions) => PtyRun;

const SCRIPT = '/usr/bin/script';
const STTY = '/bin/stty';
const GRACE_MS = 500; // a child left holding the pipes after the command ended doesn't hold the run open
// The command's start: a sh that writes the group's id ($1) to fd 3 once it runs, then execs the command,
// its stderr to fd 4 (its own pipe) or 5 (the terminal).
const LEAD = (fd: 4 | 5) => `echo "pid $1" >&3; shift; exec "$@" 2>&${fd} 3>&- 4>&- 5>&-`;
// Inside the pty, the session leader and so the terminal's foreground group: $0 shell, $1 -c or -lc, $2 the
// command, $3 1 when stderr goes to fd 4, $4 $5 rows and cols (0: left as script made them). Its own stderr
// goes nowhere. `tty` names the terminal (resize sets the size there). Ctrl-Z is off: a stopped command
// would hold the run with nothing to resume it. The command runs in the foreground, not as a `&` list,
// which ignores SIGINT (POSIX, with job control off), so Ctrl-C reaches it. The sh traps INT and TERM
// with a handler, which the command doesn't inherit: it outlives either and writes the command's exit
// code. The group's id comes from the command's own start, so a kill sent once it is known reaches the
// command (one that came before is held until then).
const INNER = `exec 5>&2 2>/dev/null; trap : INT TERM; echo "tty $(tty)" >&3; if [ "$4" -gt 0 ] && [ "$5" -gt 0 ]; then ${STTY} rows "$4" cols "$5"; fi; ${STTY} susp undef;`
  + ` if [ "$3" = 1 ]; then /bin/sh -c '${LEAD(4)}' sh "$$" "$0" "$1" "$2"; else /bin/sh -c '${LEAD(5)}' sh "$$" "$0" "$1" "$2"; fi; echo "exit $?" >&3`;
// $0 INNER, then its six arguments
const WRAP = `cat 3>&- 4>&- | { ${SCRIPT} -q /dev/null /bin/sh -c "$0" "$1" "$2" "$3" "$4" "$5" "$6"; echo "end $?" >&3; }`;
const dim = (n: number | undefined): number => (Number.isInteger(n) && (n as number) > 0 && (n as number) < 10_000 ? n as number : 0);

export const shellPty: PtyStart = (command, o) => {
  const args = [WRAP, INNER, o.shell ?? '/bin/zsh', o.login === false ? '-c' : '-lc', command, o.onErr ? '1' : '0', String(dim(o.rows)), String(dim(o.cols))];
  const p = spawn('/bin/sh', ['-c', ...args], { cwd: o.cwd, env: o.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe', 'pipe', 'pipe'], detached: true });
  const reap = o.reaper ?? reaper;
  let pid: number | null = null, exit: number | null = null, end: number | null = null, tty: string | null = null;
  let timedOut = false, killed = false, over = false, error: string | undefined;
  let wanted: { graceMs?: number } | null = null; // a stop asked before the pty reported the group: it runs once it does
  let size: [number, number] | null = null, sizing = false; // a size asked before the terminal was named, or while one was set
  let resolve!: (e: PtyEnd) => void;
  const done = new Promise<PtyEnd>((r) => { resolve = r; });
  let grace: NodeJS.Timeout | null = null;
  const timer = o.timeoutMs ? setTimeout(() => { timedOut = true; stop(); }, o.timeoutMs) : null;
  timer?.unref?.();
  const finish = () => {
    if (over) return;
    over = true;
    if (pid !== null) reap.disown(pid);
    if (timer) clearTimeout(timer);
    if (grace) clearTimeout(grace);
    // no exit line: a signal took the inner sh too, and script's code is the signal's number
    const code = timedOut || error ? null : exit ?? (end === null ? null : end > 0 && end < 64 ? 128 + end : end);
    resolve(error ? { code, timedOut, killed, error } : { code, timedOut, killed });
  };
  // The tree under the inner sh (the group's leader): the command and all it started, with the sh, which
  // traps TERM and so lives on to write the exit code. script, cat and the outer sh end after it.
  function stop(graceMs?: number): void {
    if (over) return;
    killed = killed || !timedOut;
    if (pid === null) { wanted = { graceMs }; return; }
    void reap.endTree(pid, graceMs);
  }
  // One size at a time on the terminal's device; the last one asked meanwhile follows.
  function sizeNow(): void {
    if (over || !tty || !size || sizing) return;
    const [cols, rows] = size;
    size = null;
    sizing = true;
    execFile(STTY, ['-f', tty, 'rows', String(rows), 'cols', String(cols)], () => { sizing = false; sizeNow(); });
  }
  p.on('error', (e) => { error = String(e?.message ?? e); });
  p.stdin.on('error', () => { /* cat is gone */ });
  p.stdout.setEncoding('utf8').on('data', (d: string) => o.onData(d));
  p.stderr.setEncoding('utf8').on('data', (d: string) => o.onData(d)); // script's own complaints
  const err = p.stdio[4] as NodeJS.ReadableStream;
  err.setEncoding('utf8');
  err.on('data', (d: string) => (o.onErr ?? o.onData)(d));
  const status = p.stdio[3] as NodeJS.ReadableStream;
  status.setEncoding('utf8');
  let line = '';
  status.on('data', (d: string) => {
    line += d;
    for (let i = line.indexOf('\n'); i >= 0; i = line.indexOf('\n')) {
      const [word, n] = line.slice(0, i).trim().split(' ');
      line = line.slice(i + 1);
      if (word === 'tty') { if (/^\/dev\/tty\w+$/.test(n ?? '')) { tty = n; sizeNow(); } continue; }
      const v = Number(n);
      if (!Number.isInteger(v)) continue;
      if (word === 'pid') { pid = v; reap.own(v); if (wanted) stop(wanted.graceMs); }
      else if (word === 'exit') exit = v;
      else if (word === 'end') {
        end = v;
        p.stdin.end();
        grace = setTimeout(finish, GRACE_MS);
      }
    }
  });
  p.on('close', finish);
  return {
    write: (text) => { if (!over && p.stdin.writable) p.stdin.write(text); },
    resize: (cols, rows) => {
      if (!dim(cols) || !dim(rows)) return;
      size = [cols, rows];
      sizeNow();
    },
    stop,
    group: () => pid,
    done,
  };
};

// A pty's output as plain text, the one place its terminal quirks go: escape sequences (colours, cursor
// moves, titles) out, the pty's CRLF as LF, a line a carriage return rewrote (a progress bar) as it ended,
// other control characters out, and the terminal's echo of a typed Ctrl-D (docs/macOS.md, "Quirk: the echo
// of a typed Ctrl-D"); a literal "^D" in the output stays.
export function plainText(s: string): string {
  const p = new PlainText();
  p.push(s);
  return p.text();
}

// The longest escape sequence waited for: past it, what began as one is text (an OSC title that never ends).
const ESC_MAX = 4096;
const OPEN = -1, BAD = -2, BAD_OSC = -3;
// Where the escape sequence at s[i] ends: CSI (ESC [ params, intermediates, a final byte), OSC (ESC ], ended by
// BEL or ESC \), or ESC and one byte. OPEN: it may still end in what comes. BAD: no sequence, the ESC is a control
// character. BAD_OSC: an OSC that never ends: its ESC ] go, its body is text.
function escEnd(s: string, i: number): number {
  const open = s.length - i <= ESC_MAX;
  const n = s.charCodeAt(i + 1);
  if (Number.isNaN(n)) return OPEN;
  if (n === 0x5b) {
    let j = i + 2;
    while (j < s.length && s.charCodeAt(j) >= 0x30 && s.charCodeAt(j) <= 0x3f) j++;
    while (j < s.length && s.charCodeAt(j) >= 0x20 && s.charCodeAt(j) <= 0x2f) j++;
    if (j === s.length) return open ? OPEN : BAD;
    const f = s.charCodeAt(j);
    return f >= 0x40 && f <= 0x7e ? j + 1 : BAD;
  }
  if (n === 0x5d) {
    const stop = /[\x07\x1b]/g;
    stop.lastIndex = i + 2;
    const k = stop.exec(s)?.index ?? -1;
    if (k < 0 || (s[k] === '\x1b' && k + 1 === s.length)) return open ? OPEN : BAD_OSC;
    if (s[k] === '\x07') return k + 1;
    return s[k + 1] === '\\' ? k + 2 : BAD_OSC;
  }
  return (n >= 0x40 && n <= 0x5a) || (n >= 0x5c && n <= 0x5f) ? i + 2 : BAD;
}

const codePoints = (s: string): number => {
  let n = s.length;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c >= 0xdc00 && c < 0xe000) n--; }
  return n;
};
// what stays of an ended line's backspaces: the echo of a typed Ctrl-D goes whole, other backspaces alone
const clean = (s: string): string => (s.includes('\b') ? s.replace(/\^D\x08\x08/g, '').replace(/\x08/g, '') : s);

// plainText a chunk at a time, for a run's output as it comes: each chunk costs work in proportion to its own
// length, as only the open line and an escape sequence not ended yet wait for what follows.
export class PlainText {
  private done = ''; // the ended lines, as plain text
  private doneSize = 0; // their code points
  private line = ''; // the open line: escapes and control characters out, a carriage return's rewrite done
  private crs = 0; // carriage returns at the open line's end: what comes next decides what they do
  private esc = ''; // an escape sequence that began and hasn't ended

  push(chunk: string): void {
    const s = this.esc + chunk;
    this.esc = '';
    const special = /[\x00-\x08\x0a-\x1f\x7f]/g;
    let i = 0;
    while (i < s.length) {
      special.lastIndex = i;
      const m = special.exec(s);
      const at = m ? m.index : s.length;
      if (at > i) this.add(s.slice(i, at));
      if (!m) break;
      const c = s[at];
      i = at + 1;
      if (c === '\x1b') {
        const e = escEnd(s, at);
        if (e === OPEN) { this.esc = s.slice(at); break; }
        if (e === BAD_OSC) i = at + 2;
        else if (e === BAD) this.control();
        else i = e;
      } else if (c === '\n') this.endLine();
      else if (c === '\r') this.crs++;
      else if (c === '\b') this.add('\b');
      else this.control();
    }
  }

  // the plain text so far, as if the output ended here
  text(): string {
    const p = this.ended();
    return p.done + clean(p.crs > 1 ? '' : p.line);
  }

  // text()'s code points
  size(): number {
    const p = this.ended();
    return p.doneSize + codePoints(clean(p.crs > 1 ? '' : p.line));
  }

  // at least size(), without the open line's work
  bound(): number {
    return this.doneSize + this.line.length + this.esc.length;
  }

  // text after a carriage return replaces the line it rewrote
  private add(t: string): void {
    if (this.crs) { this.line = ''; this.crs = 0; }
    this.line += t;
  }

  // a control character goes, and ends a rewrite as text does
  private control(): void {
    if (this.crs) { this.line = ''; this.crs = 0; }
  }

  private endLine(): void {
    const t = clean(this.line);
    this.done += `${t}\n`;
    this.doneSize += codePoints(t) + 1;
    this.line = '';
    this.crs = 0;
  }

  // a copy whose open escape sequence is cut by the end: no sequence, its text stays
  private ended(): PlainText {
    if (!this.esc) return this;
    const p = Object.assign(new PlainText(), this);
    while (p.esc) {
      const s = p.esc;
      p.esc = '';
      if (s.startsWith('\x1b]')) p.push(s.slice(2));
      else { p.control(); p.push(s.slice(1)); }
    }
    return p;
  }
}

// ---------- waits for input ----------
// No signal says a command blocks reading its terminal: `ps` shows the same state (S+) and wait channel (-)
// for `read` as for `sleep`, `curl` or a timer (docs/Claude Code terminals.md, "Waits for input").
// Silence alone isn't one either: at any quiet time from 1 to 15 s most silent commands that don't wait
// (a build, a slow spec, a download) read as waiting. What proved reliable is the prompt's shape: the
// last line written, by the stream written last (Python writes input()'s prompt to stderr), is left open
// and ends in `:`, `?` or `>` ("Password: ", "Continue? [y/N] ", "> "), or names Enter or a yes/no choice
// ("Press Enter when done"), and nothing came for PROMPT_QUIET_MS. Then the run waits for input until
// output comes again: a quiet state of the run alone for your `!` command. A run quiet for QUIET_HINT_MS without such a line only may wait: a quiet hint.
export const PROMPT_QUIET_MS = 1000;
export const QUIET_HINT_MS = 10_000;
const TAIL_KEEP = 2048;

export function looksLikePrompt(text: string): boolean {
  const t = plainText(text);
  const open = t !== '' && !t.endsWith('\n');
  const last = t.replace(/\n+$/, '').split('\n').pop() ?? '';
  if (/\b(?:press|hit) (?:enter|return|any key)\b|[[(](?:y\/n|yes\/no)[\])]/i.test(last)) return true;
  return open && /[:?>]\s*$/.test(last);
}

export type InputState = { waiting: boolean; quiet: boolean; waitedAt: number | null };
export type InputWatchOptions = { promptMs?: number; hintMs?: number; now?: () => number; onChange: (s: InputState) => void };

// Watches one run's output for the rule above. take() each chunk as it comes; stop() at its end.
export class InputWatch {
  readonly state: InputState = { waiting: false, quiet: false, waitedAt: null };
  private o: InputWatchOptions;
  private tails = { out: '', err: '' };
  private last: 'out' | 'err' = 'out';
  private promptTimer: NodeJS.Timeout | null = null;
  private hintTimer: NodeJS.Timeout | null = null;
  private over = false;

  constructor(o: InputWatchOptions) {
    this.o = o;
    this.arm();
  }

  take(stream: 'out' | 'err', chunk: string): void {
    if (this.over) return;
    this.tails[stream] = (this.tails[stream] + chunk).slice(-TAIL_KEEP);
    this.last = stream;
    const was = this.state.waiting || this.state.quiet;
    this.state.waiting = false;
    this.state.quiet = false;
    this.arm();
    if (was) this.o.onChange(this.state);
  }

  stop(): void {
    this.over = true;
    for (const t of [this.promptTimer, this.hintTimer]) if (t) clearTimeout(t);
    this.state.waiting = false;
    this.state.quiet = false;
  }

  private arm(): void {
    for (const t of [this.promptTimer, this.hintTimer]) if (t) clearTimeout(t);
    this.promptTimer = setTimeout(() => {
      this.promptTimer = null;
      if (this.over || !looksLikePrompt(this.tails[this.last])) return;
      this.state.waiting = true;
      this.state.quiet = false;
      this.state.waitedAt ??= (this.o.now ?? Date.now)();
      this.o.onChange(this.state);
    }, this.o.promptMs ?? PROMPT_QUIET_MS);
    this.hintTimer = setTimeout(() => {
      this.hintTimer = null;
      if (this.over || this.state.waiting) return;
      this.state.quiet = true;
      this.o.onChange(this.state);
    }, this.o.hintMs ?? QUIET_HINT_MS);
    this.promptTimer.unref?.();
    this.hintTimer.unref?.();
  }
}
