// The idle end of a chat's process: a process with no turn ends this long after its last one. The chat in view
// (resources.ts `inView`, the one viewed last) at IDLE_MS, one not in view at IDLE_AWAY_MS, any under memory
// pressure at IDLE_PRESSED_MS; a shorter `idleMs` (tests) caps all three. A peer chat (it took part in
// cross-session messaging) has no idle end but the `forced` one: pressure at the kernel's critical level or the
// sessions above half the memory (resources.ts `forced`), at IDLE_PRESSED_MS, so other sessions keep reaching it.
// While the process has a scheduled task the idle end waits, as a task fires only while its process runs
// (docs/Agent SDK.md, "Scheduled tasks"). A turn, a card waiting on you, work in the transcript and a report the
// process still owes hold it too (the chat's `due` checks those last two when the time is up).
import type { Cron } from './sdk.ts';

export const IDLE_MS = 30 * 60 * 1000;
export const IDLE_AWAY_MS = 10 * 60 * 1000;
export const IDLE_PRESSED_MS = 2 * 60 * 1000;
export type IdleClass = 'view' | 'away' | 'pressed' | 'forced';
export function idleTime(idleMs: number, c: IdleClass): number {
  return c === 'pressed' || c === 'forced' ? Math.min(idleMs, IDLE_PRESSED_MS) : c === 'away' ? Math.min(idleMs, IDLE_AWAY_MS) : idleMs;
}

export type IdleOptions = {
  idleMs: number;
  now: () => number;
  cls: () => IdleClass; // which idle end applies to it now ('view' without resources.ts)
  peer: () => boolean; // a peer chat: only the forced end
  running: () => boolean; // a process of ours runs
  held: () => boolean; // a turn runs, or a card waits on you
  // The time is up: the chat ends its process, or arms again when the transcript still works.
  due: (cls: IdleClass) => void;
};

export class Idle {
  private o: IdleOptions;
  private timer: NodeJS.Timeout | null = null;
  private from = 0; // when the idle end was armed (its last turn's end), so a new idle time counts from there
  private armed = false; // with its timer, or held by the peer rule until pressure forces it
  private list: Cron[] = [];

  constructor(o: IdleOptions) {
    this.o = o;
  }

  // The process's scheduled tasks (the Stop hook's list, sdk.ts cronsOf), the one owner: shown as still lines in
  // the panel and the sidebar. Returns whether the list changed.
  setCrons(crons: Cron[]): boolean {
    const same = crons.length === this.list.length && crons.every((c, i) => JSON.stringify(c) === JSON.stringify(this.list[i]));
    if (same) return false;
    this.list = crons;
    if (crons.length) this.clear();
    else if (!this.armed && this.o.running() && !this.o.held()) this.arm();
    return true;
  }

  get crons(): Cron[] {
    return this.list;
  }

  // Armed after a turn's end (or a process start): the time is its class's, counted from `from`. A peer chat's is
  // held (armed, no timer) until pressure forces it.
  arm(from = this.o.now()): void {
    this.clear();
    if (!this.o.running() || this.list.length) return;
    this.from = from;
    this.armed = true;
    const cls = this.o.cls();
    if (this.o.peer() && cls !== 'forced') return;
    const wait = Math.max(0, idleTime(this.o.idleMs, cls) - (this.o.now() - from));
    this.timer = setTimeout(() => {
      this.timer = null;
      this.armed = false;
      if (this.list.length) return;
      this.o.due(cls);
    }, wait);
    this.timer.unref?.();
  }

  // Its idle class may have changed (the view moved, memory pressure began, ended or forces now), or it became a
  // peer chat: an armed idle end counts the new time from the same start.
  changed(): void {
    if (this.armed) this.arm(this.from);
  }

  clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.armed = false;
  }
}
