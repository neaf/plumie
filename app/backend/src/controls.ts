// A chat's turn controls that ask its running process only: b, b (its foreground steps to the background), Stop in a
// background shell's view (stopTask), and f, f ("send queued messages now"). Esc, Esc (interrupt) stays in
// session.ts: it ends cards and gives held messages back, which the input hub owns.
import { APP } from './identity.ts';
import { imageError } from './prompt-content.ts';
import type { Image } from './prompt-content.ts';
import type { SessionProcess } from './sdk.ts';
import type { SessionStatus } from './status.ts';
import type { Transcripts } from './transcripts.ts';
import type { Log } from './log.ts';
import type { By, SendResult } from './session-types.ts';

// How "send queued messages now" changes the turn, as the CLI's Ctrl+Enter does (docs/Agent SDK.md, "Sending
// queued messages now"). `queued`: messages in the CLI's queue (pushed during the turn, not yet taken in); `fg`: the
// main conversation's running foreground Bash and Agent steps, `ready` once their task_started came.
//   send        the turn is over: the draft goes as any message
//   now         nothing queued, a draft: it goes as `priority: 'now'` with a human origin
//   background  messages queued, foreground main steps: backgroundTasks(id) for each, then the draft
//   wait        messages queued, a main step not yet registered as a task: wait for it, then again
//   interrupt   messages queued, Claude only writing or running a step that can't move: the plain
//               interrupt (the queue stays and runs next), then the draft
//   none        nothing it can do, and why: a card waits (it comes first), no process of ours, nothing queued
// Never 'now' while anything is queued: it would overtake the queue.
export type NowRoute = { kind: 'send' | 'now' | 'interrupt' } | { kind: 'background' | 'wait'; ids: string[] } | { kind: 'none'; error: string };
export const NOTHING_QUEUED = 'Nothing is queued any more.';
export function nowRoute(o: { driven: boolean; working: boolean; cards: number; queued: number; draft: boolean; fg: { ready: string[]; early: string[] } }): NowRoute {
  if (!o.driven) return { kind: 'none', error: `${APP.name} isn't running this session's turn.` };
  if (o.cards) return { kind: 'none', error: 'Claude is waiting for your answer above. Answer it first.' };
  if (!o.working) return o.draft ? { kind: 'send' } : { kind: 'none', error: NOTHING_QUEUED };
  if (!o.queued) return o.draft ? { kind: 'now' } : { kind: 'none', error: NOTHING_QUEUED };
  if (o.fg.early.length) return { kind: 'wait', ids: o.fg.early };
  if (o.fg.ready.length) return { kind: 'background', ids: o.fg.ready };
  return { kind: 'interrupt' };
}
// How long send-now waits for a just-started step's task_started (2 to 5 s for Bash: docs/Agent SDK.md, "Sending
// queued messages now"), and how often it looks.
export const NOW_WAIT_MS = 8000;
const NOW_POLL_MS = 100;
const BG_OFF = 'Nothing could go to the background: background tasks are turned off for this session (CLAUDE_CODE_DISABLE_BACKGROUND_TASKS).';

// What the controls read of their chat (session.ts): its current fields, never a copy.
export type ControlsCore = {
  id: () => string;
  proc: () => SessionProcess | null;
  driven: () => boolean; // our process runs its turn: running, and no terminal holds the chat
  status: SessionStatus;
  cards: () => number; // cards waiting on you
  transcripts: Transcripts;
  log: Log;
  now: () => number;
  writing: () => string | null; // the text being streamed now (stream-preview.ts)
  send: (text: string, images: Image[], uuid: string | undefined, by: By, now: boolean) => SendResult;
};

export class Controls {
  private c: ControlsCore;

  constructor(core: ControlsCore) {
    this.c = core;
  }

  // b, b: the chat's foreground Bash commands and subagents go to the background (Query.backgroundTasks). The panel
  // shows them from background_tasks_changed and the transcript; only a failure has something to say.
  async background(): Promise<SendResult> {
    const proc = this.c.proc();
    if (!proc || proc.done) return { ok: false, error: 'Nothing could go to the background.' };
    let moved: boolean;
    try {
      moved = await proc.backgroundTasks();
    } catch {
      this.c.log('sessions.backgroundFailed', { sid: this.c.id() });
      return { ok: false, error: BG_OFF };
    }
    this.c.log('sessions.background', { sid: this.c.id(), moved });
    return moved ? { ok: true, sid: this.c.id() } : { ok: false, error: 'Nothing could go to the background.' };
  }

  // Esc, Esc in the shell view of Claude's background shell or monitor: stopTask with its task id. The
  // task_notification that follows ends it in the panel and the transcript row. A leftover one (no process, the CLI
  // still lists it) takes it too: the stop closes the CLI's bookkeeping.
  async stopTask(toolUseId: string): Promise<SendResult> {
    const proc = this.c.proc(), b = this.c.transcripts.get(this.c.id())?.getBackground(toolUseId);
    if (!b || (b.status !== 'running' && !b.leftover)) return { ok: false, error: 'That shell or monitor isn\'t running.' };
    if (!proc || proc.done || !b.taskId) return { ok: false, error: `${APP.name} can't stop it: no process of ${APP.name}'s runs this session.` };
    try {
      await proc.stopTask(b.taskId);
    } catch (e) {
      return { ok: false, error: `${APP.name} couldn't stop it: ${String((e as Error)?.message ?? e).slice(0, 200)}` };
    }
    this.c.log('session.stopTask', { sid: this.c.id() });
    return { ok: true, sid: this.c.id() };
  }

  // f, f: the queued messages go now, the draft (if any) as from the box. The route is nowRoute's; the queued
  // messages stay in the CLI's queue and the turn changes so it drains. A just-started step is waited for (its
  // task_started, NOW_WAIT_MS at most). An error only when nothing could be done; the draft then stays the page's.
  async sendNow(draft: { text: string; images: Image[]; uuid?: string } | null, by: By = null): Promise<SendResult> {
    const { status } = this.c;
    const has = Boolean(draft && (draft.text.trim() || draft.images.length));
    if (has) { const bad = imageError(draft!.images); if (bad) return { ok: false, error: bad }; }
    const deadline = this.c.now() + NOW_WAIT_MS;
    let r = this.route(has);
    while (r.kind === 'wait' && this.c.now() < deadline) {
      await new Promise((ok) => setTimeout(ok, NOW_POLL_MS));
      r = this.route(has);
    }
    this.c.log('session.sendNow', { sid: this.c.id(), route: r.kind, queued: status.queuedCount, steps: 'ids' in r ? r.ids.length : 0, draft: has });
    if (r.kind === 'none') return { ok: false, error: r.error };
    if (r.kind === 'wait') return { ok: false, error: 'Claude\'s step can\'t go to the background yet. Your messages stay queued.' };
    const proc = this.c.proc()!;
    try {
      if (r.kind === 'background') {
        let moved = false;
        for (const id of r.ids) moved = (await proc.backgroundTasks(id)) || moved;
        if (!moved) return { ok: false, error: 'Claude\'s step couldn\'t go to the background. Your messages stay queued.' };
      } else if (r.kind === 'interrupt') {
        status.hurried(); // no Stop: the queued messages run next, and the queue isn't given back
        const msg = this.c.writing();
        await proc.interruptKeepingQueue();
        this.c.transcripts.setAside(this.c.id(), msg); // the live line stays, struck through
      }
    } catch {
      status.interruptFailed();
      this.c.log('session.sendNowFailed', { sid: this.c.id(), route: r.kind });
      return { ok: false, error: r.kind === 'background' ? BG_OFF : `${APP.name} couldn't change Claude's turn. Your messages stay queued.` };
    }
    return has ? this.c.send(draft!.text, draft!.images, draft!.uuid, by, r.kind === 'now') : { ok: true, sid: this.c.id() };
  }

  private route(draft: boolean): NowRoute {
    const { status } = this.c;
    return nowRoute({
      driven: this.c.driven(), working: status.working, cards: this.c.cards(), queued: status.queuedCount, draft,
      fg: this.c.transcripts.foreground(this.c.id()),
    });
  }
}
