// A chat's queued messages: the ones the process took, shown pending at the end of the transcript until their
// prompt lands (matched by uuid, else by text and time), dropped OUTBOX_GRACE_MS after the turn stopped when they
// never land. One clock for all of it: the chat's (`now`, `timer`), which the status's `at` is on too.
import { isSettingCommand } from './claude-jsonl.ts';
import { imageSize } from './image-header.ts';
import type { Image, Returned } from './sdk.ts';
import type { Timer } from './status.ts';
import type { QueuedMessage } from './session-types.ts';
import type { Item } from './transcript-types.ts';

// A queued message that hasn't landed by this long after the turn stopped running is dropped (it
// landed in a form the match missed, or it is gone).
export const OUTBOX_GRACE_MS = 5000;
// Landed ones leave this long after they landed: the page has their prompt item by then.
const LANDED_MS = 1000;

type Entry = QueuedMessage & { at: number; pics: Image[] };

export type OutboxOptions = {
  changed: () => void; // what the page shows of it changed (publisher.ts changed)
  turnRuns: () => boolean; // a turn runs, so messages still queue behind it (status.ts queuesBehind)
  turnAt: () => number; // when the status last changed, on `now`'s clock
  now: () => number;
  timer?: Timer;
};

const realTimer: Timer = (fn, ms) => {
  const t = setTimeout(fn, ms);
  t.unref?.();
  return () => clearTimeout(t);
};

export class Outbox {
  private list: Entry[] = [];
  private o: OutboxOptions;
  private timer: Timer;
  private cancel: (() => void) | null = null;
  private stopped = false;

  constructor(o: OutboxOptions) {
    this.o = o;
    this.timer = o.timer ?? realTimer;
  }

  // A message the process took (`uuid`: the page's id for it): pending until its prompt lands. Not one held
  // behind a card.
  sent(uuid: string, text: string, images: number, pics: Image[], queued: boolean): void {
    if (this.list.some((o) => o.id === uuid)) return;
    const imgs = pics.map((p, i) => ({ ref: `queued:${uuid}:${i}`, mediaType: p.mediaType, ...imageSize(p.mediaType, p.data) }));
    this.list.push({ id: uuid, text, images, ...(imgs.length ? { imgs } : {}), ...(!images && isSettingCommand(text) ? { setting: true as const } : {}), at: this.o.now(), queued, pics });
    this.o.changed();
  }

  shown(): QueuedMessage[] {
    return this.list.map(({ id, text, images, imgs, landed, queued, setting }) => ({ id, text, images, ...(imgs ? { imgs } : {}), ...(landed ? { landed } : {}), queued, ...(setting ? { setting } : {}) }));
  }

  // GET /api/image with ref `queued:<id>:<n>`: a queued message's pasted image, while it is here.
  image(ref: string): { status: 200; type: string; body: Buffer } | { status: 404 } {
    const m = /^queued:([^:]+):(\d+)$/.exec(ref), im = m ? this.list.find((o) => o.id === m[1])?.pics[+m[2]] : undefined;
    return im ? { status: 200, type: im.mediaType, body: Buffer.from(im.data, 'base64') } : { status: 404 };
  }

  // Before each flush (publisher.ts), with the main items that just changed: drops the messages that landed in an
  // earlier flush (the page has their prompt by now), then matches the new prompt items to the queued ones, oldest
  // first, by uuid or by text (a message sent during a turn lands as a `queued_command` record of its own uuid,
  // docs/Claude Code transcripts.md "Messages sent during a turn").
  settle(items: Item[]): void {
    if (!this.list.length) return;
    this.list = this.list.filter((o) => !o.landed);
    if (!items.length || !this.list.length) return;
    for (const it of items) {
      if (it.k !== 'you' || this.list.some((q) => q.landed === it.id)) continue;
      const o = this.list.find((q) => !q.landed && (q.id === it.id || landsAs(q, it)));
      if (o) o.landed = it.id;
    }
    if (this.list.some((o) => o.landed)) this.later(LANDED_MS);
  }

  // The status changed: once the turn stopped with messages still queued, they go after the grace.
  statusChanged(): void {
    if (!this.o.turnRuns() && this.list.some((o) => !o.landed)) this.later(OUTBOX_GRACE_MS);
  }

  // Messages that went back to the box: out of the outbox. Each by its uuid, which tells two equal texts apart;
  // one without a uuid by its text. Returns whether any left.
  giveBack(back: Returned[]): boolean {
    let gone = false;
    for (const r of back) {
      const i = this.list.findIndex((o) => !o.landed && (r.uuid ? o.id === r.uuid : o.text === r.text));
      if (i >= 0) { this.list.splice(i, 1); gone = true; }
    }
    return gone;
  }

  // Close and quit: no flush after this.
  stop(): void {
    this.stopped = true;
    this.cancel?.();
    this.cancel = null;
  }

  // A flush after `ms`, once: landed messages leave, and unlanded ones after the grace.
  private later(ms: number): void {
    if (this.stopped) return;
    this.cancel?.();
    this.cancel = this.timer(() => {
      this.cancel = null;
      if (this.stopped) return;
      if (this.o.turnRuns()) { this.o.changed(); return; }
      if (this.o.now() - this.o.turnAt() >= OUTBOX_GRACE_MS - 50) this.list = this.list.filter((o) => o.landed);
      this.o.changed();
      if (this.list.length) this.later(OUTBOX_GRACE_MS);
    }, ms);
  }
}

// Whether a prompt item is a queued message: written no earlier than it was sent (2 s of clock
// slack), with its text (the transcript cuts a long one) or, for images alone, no text.
function landsAs(q: Entry, it: Item): boolean {
  const ts = it.ts ? Date.parse(it.ts) : NaN;
  if (ts < q.at - 2000) return false;
  const text = (it.text ?? '').replace(/\n\n\[cut: message continues\]$/, '').trim(), sent = q.text.trim();
  return text ? sent === text || (sent.startsWith(text) && it.text !== text) : q.images > 0 && !sent && Boolean(it.images);
}
