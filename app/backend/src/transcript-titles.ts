// One main conversation's title items ("Retitled …" lines): a line when the title the header shows (your rename,
// else the writer's, else the CLI's ai-title) changes, placed among the records by time. Your rename's line
// waits for its `/rename` record (docs/Claude Code transcripts.md, "A /rename's records").
import type { ClaudeRecord } from './claude-jsonl.ts';
import type { ReadCore } from './task-ledger.ts';
import type { Item, WrittenTitle } from './transcript-types.ts';

// Bookkeeping records a held rename line waits through for its /rename record: the CLI writes agent-name and
// two queue-operation between them.
const HOLD_TITLE_FOR = 3;

const titleKey = (s: string): string => s.replace(/\s+/g, ' ').trim().toLowerCase();

// What the file says: a new one when the file is rewritten (TranscriptTitles.reset). The shown title's sources as
// read so far, in record and time order, the last shown one's key, whether a prompt came yet, and the writer's
// history entries already placed (by `at`).
class FileTitles {
  titles: { you: string; written: string; ai: string } = { you: '', written: '', ai: '' };
  shown: string | null = null;
  prompted = false;
  writtenAt = -Infinity;
  // Your rename's line, held until the next record shows whether a `/rename` caused it: the CLI writes the
  // custom-title record before the command's own.
  held: Item | null = null;
  heldFor = 0; // bookkeeping records read since it was held
}

export class TranscriptTitles {
  private f = new FileTitles();
  private core: ReadCore;
  private titlesOf: () => WrittenTitle[] | undefined;

  // `titlesOf`: the writer's title history.
  constructor(core: ReadCore, titlesOf: () => WrittenTitle[] | undefined) {
    this.core = core;
    this.titlesOf = titlesOf;
  }

  reset(): void {
    this.f = new FileTitles();
  }

  get held(): boolean { return this.f.held !== null; }

  // A prompt of yours came: title changes from now on are retitles.
  prompted(): void {
    this.f.prompted = true;
  }

  // A record was read: a held rename line stays through the few bookkeeping records the CLI writes between the two
  // (agent-name, two queue-operation) and the user records (transcript.ts user() decides); anything else places it.
  record(kind: ClaudeRecord['kind']): void {
    if (!this.f.held) return;
    const bookkeeping = kind === 'other' || kind === 'permission-mode';
    if (bookkeeping) this.f.heldFor++;
    if ((!bookkeeping && kind !== 'user') || this.f.heldFor > HOLD_TITLE_FOR) this.release();
  }

  // The writer's titles up to `ms` (inclusive) not placed yet, oldest first, as title items here.
  placeWritten(ms: number): void {
    if (this.core.sidechain) return;
    const f = this.f;
    const due = (this.titlesOf() ?? []).filter((h) => h.at > f.writtenAt && h.at <= ms).sort((a, b) => a.at - b.at);
    for (const h of due) {
      f.writtenAt = h.at;
      this.retitle('written', h.title, `title:${h.at}`, new Date(h.at).toISOString());
    }
  }

  // One source of the title changed ('' : that source has none now, as when you remove a rename).
  // A title item when the title the header shows (custom, else written, else ai) changes to one
  // that differs in more than case and spaces; none for the first title (it names the session,
  // nothing was retitled) nor before your first prompt.
  retitle(source: 'you' | 'written' | 'ai', title: string, id: string, ts: string | null): void {
    const f = this.f;
    const clean = title.replace(/\s+/g, ' ').trim();
    if (this.core.sidechain || (!clean && source !== 'you')) return;
    f.titles[source] = clean;
    const shown = f.titles.you || f.titles.written || f.titles.ai;
    if (!shown) return; // no title left: the header falls back to the first prompt
    const key = titleKey(shown);
    const prev = f.shown;
    f.shown = key;
    if (prev === null || prev === key || !f.prompted) return;
    const item: Item = { id, k: 'title', ts, title: shown, by: f.titles.you ? 'you' : 'claude' };
    if (source !== 'you') return void this.core.put(item);
    f.held = item; // placed by a later record (record, transcript.ts user())
    f.heldFor = 0;
  }

  release(): void {
    const item = this.f.held;
    if (!item) return;
    this.f.held = null;
    this.core.put(item);
  }
}
