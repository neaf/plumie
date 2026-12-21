// A terminal's Claude Code holds the chat (one writer): the chat is read-only (yielded) while it does. Your message
// then waits in the box and takes the chat back: once the terminal's CLI is idle, it is ended with a note on its tty
// (cli-terminals.ts `end`), and the message goes as any other. Esc or an edit in the box cancels the wait. The
// chat's process side of a yield (its process ends) is session.ts's `yieldTo`.
import { APP } from './identity.ts';
import { takeoverNote } from './cli-terminals.ts';
import type { Terminal } from './cli-terminals.ts';
import type { SessionStatus } from './status.ts';
import type { Transcripts } from './transcripts.ts';
import type { Log } from './log.ts';
import type { By, Phase, Prompt, SendResult, TerminalSource } from './session-types.ts';

// What the take-over reads of its chat (session.ts): its current fields, never a copy.
export type TakeoverCore = {
  id: () => string;
  placeholder: () => boolean;
  closed: () => boolean;
  phase: () => Phase;
  setPhase: (p: Phase) => void;
  status: SessionStatus;
  terminals: TerminalSource | null;
  transcripts: Transcripts;
  log: Log;
  now: () => number;
  toast: (text: string, to: By) => void;
  deliver: (m: Prompt) => SendResult; // the message goes, as any other
  yieldTo: (t: Terminal) => void; // a terminal took the chat: its process ends
  feedRunning: () => void; // what runs by the transcript, read again
};

export class Takeover {
  private c: TakeoverCore;
  private held: Terminal | null = null; // the terminal's CLI that holds the chat (read-only while set)
  private waiting: Prompt | null = null; // your message that takes it back

  constructor(core: TakeoverCore) {
    this.c = core;
  }

  get terminal(): Terminal | null {
    return this.held;
  }

  // A terminal holds it, or a message of yours waits to take it back: a send stays in the box.
  get holds(): boolean {
    return Boolean(this.held || this.waiting);
  }

  // A terminal holds the chat (at open, or it appeared): true when one held it already.
  took(t: Terminal): boolean {
    const had = this.held !== null;
    this.held = t;
    this.c.status.setTerminal(t.pid);
    return had;
  }

  // Your message stays in the box (the page keeps it) until the take-over is done. A newer one replaces it while it
  // waits.
  queue(m: Prompt): SendResult {
    if (this.c.phase() === 'takingOver') return { ok: false, error: `${APP.name} is already taking it back from the terminal.` };
    this.waiting = { ...m, inBox: true };
    this.c.status.setTakeover('waiting');
    this.c.log('takeover.queued', { sid: this.c.id(), pid: this.held?.pid ?? null });
    this.try();
    return { ok: true, sid: this.c.id() };
  }

  // Esc or an edit in the box: the message no longer waits for the terminal.
  cancel(): SendResult {
    if (!this.waiting || this.c.phase() === 'takingOver') return { ok: true, sid: this.c.id() };
    this.waiting = null;
    this.c.status.setTakeover(null);
    this.c.log('takeover.cancelled', { sid: this.c.id() });
    return { ok: true, sid: this.c.id() };
  }

  // The terminals changed (sessions.ts passes this chat's holder): a terminal appeared (yield), its status changed
  // (a waiting take-over may go now), or it exited (Plumie's again, quietly).
  changed(t: Terminal | null): void {
    if (this.c.placeholder() || this.c.phase() === 'takingOver') return;
    if (t && !this.held) this.c.yieldTo(t);
    else if (t && this.held) {
      this.took(t);
      this.try();
    } else if (!t && this.held) {
      this.held = null;
      this.c.setPhase('idle');
      this.c.status.setTerminal(0);
      this.c.log('terminal.gone', { sid: this.c.id() });
      this.c.feedRunning();
      this.try();
    } else this.c.feedRunning(); // the first scan: now it is known that no terminal holds it
  }

  // The take-back goes once the terminal's CLI is idle (also after its turn ends in the transcript).
  try(): void {
    if (!this.waiting || this.c.phase() === 'takingOver') return;
    const t = this.held;
    if (!t) { this.finish(); return; } // it exited by itself
    if (!this.terminalIdle(t)) return; // waits for it
    this.c.setPhase('takingOver');
    this.c.status.setTakeover('taking');
    void this.run(t);
  }

  // The CLI runs nothing: idle by its pid file, and no turn, card, subagent or background work in the transcript.
  private terminalIdle(t: Terminal): boolean {
    const { transcripts } = this.c, sid = this.c.id();
    const r = transcripts.running(sid);
    return t.status === 'idle' && !r.turn && !r.ask && r.agents === 0 && !transcripts.facts(sid)?.working;
  }

  private async run(seen: Terminal): Promise<void> {
    const { terminals, status } = this.c, sid = this.c.id();
    const fresh = terminals ? terminals.recheck(sid) : null;
    if (fresh && (fresh.pid !== seen.pid || !this.terminalIdle(fresh))) {
      // the race: it became busy (or another CLI took it) at the last check
      this.held = fresh;
      this.c.setPhase('yielded');
      status.setTerminal(fresh.pid);
      status.setTakeover('waiting');
      this.c.log('takeover.raced', { sid, pid: fresh.pid });
      return;
    }
    if (fresh && terminals) {
      this.c.log('takeover.end', { sid, pid: fresh.pid });
      const ok = await terminals.end(fresh, takeoverNote(sid, new Date(this.c.now())), sid);
      if (this.c.closed()) return;
      if (!ok) {
        const waitingBy = this.waiting?.by ?? null;
        this.waiting = null;
        this.c.setPhase('yielded');
        status.setTakeover(null);
        this.c.log('takeover.noExit', { sid: this.c.id(), pid: fresh.pid });
        this.c.toast(`The terminal's Claude Code (pid ${fresh.pid}) didn't exit, so ${APP.name} left it running. Your message is still in the box.`, waitingBy);
        return;
      }
    }
    this.held = null;
    this.c.setPhase('idle');
    status.setTerminal(0);
    this.finish();
  }

  // The terminal is gone: the message goes, as any other. The take-over mark clears after the send, so the page sees
  // the turn start and the mark go together (and then clears the box).
  private finish(): void {
    const m = this.waiting;
    if (!m) return;
    this.waiting = null;
    const r = this.c.deliver(m);
    if (this.waiting) return; // back to waiting: another terminal took it at the last check
    this.c.status.setTakeover(null);
    this.c.log('takeover.done', { sid: this.c.id(), ok: r.ok });
    if (!r.ok) this.c.toast(r.error, m.by ?? null);
  }
}
