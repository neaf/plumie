// Bash mode: a chat's `!` commands (bang.ts runs each). One runs in the foreground at a time; one sent to the
// background goes on beside it. Once a command ends, the command and its output go to Claude as a turn, queued behind
// a running one (share); one you typed into goes as one line of context instead (note). The page shows the
// foreground run until its records land, and the panel lists the last BANGS_KEPT runs and every one still running.
// Not in a chat a terminal holds (one writer). The chat's input hub (session.ts) takes what goes to Claude.
import { randomUUID } from 'node:crypto';
import { Bang } from './bang.ts';
import type { BangRun } from './bang.ts';
import { bashInput, bashNote, bashOutput } from './claude-jsonl.ts';
import type { Terms } from './terms.ts';
import type { Log } from './log.ts';
import type { Item } from './transcript-types.ts';
import { UUID } from './session-types.ts';
import type { BangEnd, BangMeta, By, Context, Input, SendResult, ShownBang } from './session-types.ts';

export const BANGS_KEPT = 10;
const BANG_TAIL = 3; // lines of stdout and of stderr a background run's row draws from (BangMeta `tail`)
const lastLines = (t: string, n: number) => t.replace(/\n+$/, '').split('\n').slice(-n).join('\n');

// What bash mode reads of its chat (session.ts): its current fields, never a copy.
export type BashCore = {
  id: () => string;
  cwd: () => string;
  now: () => number;
  terms?: Terms;
  log: Log;
  changed: () => void; // its run row, card and list (publisher.changed)
  toast: (text: string, to: By) => void;
  recentItems: () => Item[]; // the transcript's last items: a run's records may be in already
  // Why no command can start now: a terminal holds the chat, or another process runs its turn; '' when it can.
  refusal: () => string;
  folderGone: () => boolean; // its folder was checked and isn't there, or it has none
  tilde: (p: string) => string;
  terminalHolds: () => boolean;
  idle: () => boolean; // no process runs or starts (Phase 'idle')
  start: () => string; // a process starts, or why not ('terminal': a terminal holds it)
  cardsWait: () => boolean; // a card waits on you: a command's end goes with the held messages
  turnQueues: () => boolean; // a turn runs: what comes now is queued behind it (status.ts queuesBehind)
  input: (list: Input[]) => void; // the chat's one way into the process
};

export class BashMode {
  private c: BashCore;
  private fg: Bang | null = null; // the command that runs or ran last in the foreground: one at a time
  private bg = new Map<string, Bang>(); // the commands you sent to the background that still run
  private shownRun: ShownBang | null = null; // the run the page shows, until its records land
  private runs: ShownBang[] = []; // the runs the panel lists, the shown one last while it is there
  private by: By = null; // the page that ran the foreground one
  private notes: Context[] = []; // the lines for commands you typed into that ended during a turn (note)
  private held: BangEnd[] = []; // commands that ended while a card waits: they go with the held messages

  constructor(core: BashCore) {
    this.c = core;
  }

  // The run the page shows at the end of the transcript.
  get shown(): ShownBang | null {
    return this.shownRun;
  }

  // A command runs: the foreground one, or one in the background.
  get running(): boolean {
    return Boolean(this.fg?.run.running) || this.bg.size > 0;
  }

  get hasHeld(): boolean {
    return this.held.length > 0;
  }

  run(cmd: string, uuid?: string, by: By = null): SendResult {
    const sid = this.c.id();
    if (!cmd.trim()) return { ok: false, error: 'Type a shell command after the !.' };
    const refused = this.c.refusal();
    if (refused) return { ok: false, error: refused };
    if (this.fg?.run.running) return { ok: false, error: 'A shell command is still running in this session. Wait for it, send it to the background, or press Ctrl-C in its shell view.' };
    if (this.c.folderGone()) return { ok: false, error: `Folder ${this.c.tilde(this.c.cwd())} no longer exists` };
    const id = uuid && UUID.test(uuid) ? uuid : randomUUID();
    const bang = new Bang({
      id, cmd, cwd: this.c.cwd(), now: this.c.now, terms: this.c.terms,
      onUpdate: (run) => {
        if (this.fg === bang) this.show(run);
        else if (this.bg.get(run.id) === bang) this.c.changed(); // its row and card (list)
      },
      onDone: (run) => {
        const fg = this.fg === bang;
        if (!fg && !this.bg.delete(run.id)) return; // the chat closed or quit meanwhile (end)
        this.c.log('bang.done', { sid: this.c.id(), exit: run.exit, interrupted: run.interrupted, cut: run.cut, chars: run.out.length + run.err.length, failed: Boolean(run.error), bg: !fg });
        if (run.error) this.c.toast(run.error, this.by); // it couldn't start
        else if (run.typed) this.note(run);
        else this.share(run, bang.cap); // in the background too: the same rule
        if (fg) this.show(run);
        else this.c.changed();
      },
    });
    this.fg = bang;
    this.by = by;
    // the last BANGS_KEPT, and every one still running in the background (its card and Stop stay)
    const all = [...this.runs, bang.run], from = all.length - BANGS_KEPT;
    this.runs = all.filter((r, i) => i >= from || r.running);
    this.c.log('bang.start', { sid });
    this.show(bang.run);
    return { ok: true, sid };
  }

  // Stop a running command: SIGTERM to its group, SIGKILL 3 s later (bang.ts). What you type goes to its terminal
  // instead (terms.ts), Ctrl-C too.
  stop(id: string): SendResult {
    const bang = this.fg?.run.id === id ? this.fg : this.bg.get(id);
    if (!bang?.run.running) return { ok: false, error: 'That shell command isn\'t running.' };
    this.c.log('bang.stop', { sid: this.c.id(), bg: bang !== this.fg });
    bang.kill();
    return { ok: true, sid: this.c.id() };
  }

  // Send to background: the running command leaves the chat's one foreground slot, so the box can run the next one,
  // and goes on as one of the chat's background commands: the same process (its pid), terminal and output, its card
  // and Stop. Nothing is signalled or restarted. Its end follows the rule of any `!` command (onDone).
  background(id: string): SendResult {
    const bang = this.fg;
    if (!bang?.run.running || bang.run.id !== id) return { ok: false, error: 'That shell command isn\'t running in the foreground.' };
    this.fg = null;
    this.shownRun = null; // its row draws from the panel's list now (list's `tail`)
    this.bg.set(id, bang);
    bang.toBackground();
    this.c.log('bang.background', { sid: this.c.id() });
    this.c.changed();
    return { ok: true, sid: this.c.id() };
  }

  // The panel's list of runs.
  list(): BangMeta[] {
    return this.runs.map((r) => {
      const landed = this.shownRun?.id === r.id ? this.shownRun.landed : r.landed;
      const tail = r.bg !== null && !landed ? { tail: { out: lastLines(r.out, BANG_TAIL), err: lastLines(r.err, BANG_TAIL), cut: r.cut } } : {};
      return { id: r.id, cmd: r.cmd, at: r.at, end: r.end, running: r.running, exit: r.exit, interrupted: r.interrupted, waiting: r.waiting, quiet: r.quiet, cardAt: r.cardAt, typed: r.typed, bg: r.bg, ...tail, ...(landed ? { landed } : {}) };
    });
  }

  // One run's output, for its shell view (output-views.ts).
  output(id: string): { cmd: string; out: string; err: string; running: boolean } | null {
    const r = this.runs.find((b) => b.id === id);
    return r ? { cmd: r.cmd, out: r.out, err: r.err, running: r.running } : null;
  }

  // The lines for commands you typed into, which go with your next message.
  takeNotes(): Context[] {
    return this.notes.splice(0);
  }

  // The ends held behind a card: they go with the held messages, or as context when the card ends unanswered.
  takeHeld(): BangEnd[] {
    return this.held.splice(0);
  }

  // A run that landed in an earlier flush goes (the page has its item by now); a finished one lands as the bash item
  // of its uuid, or of its command written no earlier than it started.
  settle(items: Item[]): void {
    const b = this.shownRun;
    if (!b || b.running) return;
    if (b.landed && !items.some((i) => i.id === b.landed)) { this.shownRun = null; return; }
    for (const it of items) {
      if (it.k !== 'bang' || !it.sh) continue;
      const ts = it.ts ? Date.parse(it.ts) : NaN;
      if (it.id === b.id || (it.cmd === b.cmd && !(ts < b.at - 2000))) {
        b.landed = it.id;
        const r = this.runs.find((x) => x.id === b.id);
        if (r) r.landed = it.id; // the panel's row keeps it after the shown run goes
        return;
      }
    }
  }

  // Close and quit: every command ends with its tree (its background ones are the chat's background work), and
  // their ends go nowhere: no process starts for them.
  end(): void {
    this.fg?.kill();
    this.fg = null;
    for (const b of this.bg.values()) b.kill();
    this.bg.clear();
    this.notes = [];
    this.held = [];
  }

  // The foreground run, while it runs and until its records land.
  private show(run: BangRun): void {
    this.shownRun = { ...run };
    this.settle(this.c.recentItems());
    this.c.changed();
  }

  // The command and its output go to Claude in the CLI's format, as one message that starts a turn: Claude reacts to
  // it without your follow-up. During a turn it is queued as your message is; behind a waiting card it goes with the
  // held messages. Into the running process, after the ending one, or a process started for it. It has no band of
  // its own (no outbox entry): the page shows its run row only.
  private share(run: BangRun, cap: number): void {
    if (this.c.terminalHolds()) { run.error = 'Not shared with Claude: a terminal took the session meanwhile.'; return; }
    const fresh = this.c.idle();
    if (fresh && !this.started(run)) return;
    const m: BangEnd = { kind: 'bang', text: `${bashInput(run.cmd)}\n${bashOutput(run, cap)}`, uuid: run.id };
    const held = this.c.cardsWait();
    if (held) this.held.push(m);
    else this.c.input([m]);
    this.c.log('bang.shared', { sid: this.c.id(), newProcess: fresh, held });
  }

  // A command you typed into is yours: its end wakes no one. Claude gets one line in place of its command and output
  // (claude-jsonl.ts bashNote) as `shouldQuery: false` context, which the CLI writes at once and joins to your next
  // message (docs/Agent SDK.md, "A `!` command you typed into"). With no turn running it goes now, into a process
  // started for it if none runs; during a turn or behind a card it waits for the turn's end or your next message,
  // never into the running turn.
  private note(run: BangRun): void {
    if (this.c.terminalHolds()) { run.error = 'Not shared with Claude: a terminal took the session meanwhile.'; return; }
    const m: Context = { kind: 'context', text: bashNote(run), uuid: run.id };
    if (this.c.cardsWait() || this.c.turnQueues()) {
      this.notes.push(m);
      this.c.log('bang.noted', { sid: this.c.id(), later: true });
      return;
    }
    if (this.c.idle() && !this.started(run)) return;
    this.c.input([m]);
    this.c.log('bang.noted', { sid: this.c.id(), later: false });
  }

  // A process starts for a command's end; false (and the run says why) when none can.
  private started(run: BangRun): boolean {
    const why = this.c.start();
    if (why) run.error = `Not shared with Claude: ${why === 'terminal' ? 'a terminal holds this session' : why}.`;
    return !why;
  }
}
