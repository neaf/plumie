// One conversation file's tool steps: what each tool use's records say (its result, patch, answer, denial, preview,
// images) and the state machine that turns them into the step's state (running, done, failed, stopped, denied).
// A step's links to background work and to its helper come in as `Links` (transcript.ts wires them).
import type { Span } from './tail.ts';
import type { Denial, FileEdit, ToolResult } from './claude-jsonl.ts';
import { sessionOf } from './own-tools.ts';
import { clip, patchOf, previewOf } from './step-display.ts';
import { imageRefs } from './image-header.ts';
import type { ReadCore, TaskLedger } from './task-ledger.ts';
import type { ImageRef, Output, Patch } from './transcript-types.ts';

export interface Links {
  hasBackground(tid: string): boolean; // a shell or monitor of this file runs under it
  agentOver(tid: string): boolean; // its helper is over by its own rule (a finished meta with no word, left over)
  answerOf(tid: string): string | undefined; // the card answer Plumie stored for it
  planOf(tid: string): string | undefined; // the plan text an answered plan card showed
}

// What the file says: a new one when the file is rewritten (TranscriptTools.reset).
class FileTools {
  results = new Map<string, boolean>(); // tool_use id -> is_error
  asks = new Set<string>();
  answers = new Map<string, string>();
  patches = new Map<string, Patch>();
  bashPatches = new Map<string, { patches: Patch[]; more: number }>();
  inputEdits = new Map<string, FileEdit>(); // tool_use id -> an Edit's or Write's change from its input, until its result
  // A tool's result: only its preview stays in memory, and where its record sits for the rest.
  outs = new Map<string, Output>();
  outSpans = new Map<string, Span>();
  outImgs = new Map<string, ImageRef[]>(); // the images of each tool's result
  bgTool = new Map<string, boolean>(); // tool_use id -> runs in the background (input flag or async launch)
  interrupted = new Set<string>(); // tool uses whose result the CLI wrote for an interrupt
  passed = new Set<string>(); // tool uses with no result that a later assistant message of this thread followed
  denials = new Map<string, Denial>(); // tool uses a permission check denied (claude-jsonl.ts Denial)
}

export class TranscriptTools {
  f = new FileTools();
  // A subagent's conversation that is over by its main conversation's rule (setOver): a step with no result
  // stopped. Kept over a rewrite.
  over = false;

  private core: ReadCore;
  private ledger: TaskLedger;
  private links: Links;

  constructor(core: ReadCore, ledger: TaskLedger, links: Links) {
    this.core = core;
    this.ledger = ledger;
    this.links = links;
  }

  reset(): void {
    this.f = new FileTools();
  }

  // A tool's result landed in the record `uuid` at `ts` (`span`: where that record sits). `interrupted`: the record
  // says the CLI cut it short. Returns whether the result holds images (the record's span is kept for them).
  landed(res: ToolResult, uuid: string, ts: string | null, span: Span | undefined, interrupted: boolean): boolean {
    const f = this.f, tid = res.toolUseId;
    f.results.set(tid, res.isError);
    // no toolUseResult (a subagent's edit in an SDK-driven session): the change comes from its input
    const fromInput = f.inputEdits.get(tid);
    if (fromInput && !res.isError && !f.patches.has(tid)) f.patches.set(tid, patchOf(fromInput, this.core.home));
    f.inputEdits.delete(tid);
    if (res.cutShort) f.interrupted.add(tid);
    if (res.denial) f.denials.set(tid, res.denial);
    if (f.asks.has(tid)) {
      f.answers.set(tid, clip(res.text, 2000));
      return false;
    }
    const cut = f.interrupted.has(tid) || interrupted;
    f.outs.set(tid, { ...previewOf(res.text), ...(cut ? { interrupted: cut } : {}), ...(ts ? { at: ts } : {}) });
    if (span) f.outSpans.set(tid, span);
    const imgs = imageRefs(uuid, res.images, `${res.index}.`);
    if (!imgs.length) return false;
    f.outImgs.set(tid, imgs);
    return true;
  }

  result(tid: string): boolean | undefined { return this.f.results.get(tid); }
  hasResult(tid: string): boolean { return this.f.results.has(tid); }
  background(tid: string): boolean { return Boolean(this.f.bgTool.get(tid)); }

  // Recomputes the step a tool id names: its state, patch, answer, preview and marks. Order-independent:
  // records can come in any order.
  refresh(tid: string): void {
    const f = this.f, core = this.core;
    const it = core.item(tid);
    const res = f.results.get(tid);
    const note = this.ledger.noteOf(tid);
    if (it && it.k === 'ask') {
      const answer = f.answers.get(tid) ?? null;
      const state = res !== undefined ? 'answered' : 'pending';
      if (it.answer !== answer || it.state !== state) {
        it.answer = answer;
        it.state = state;
        core.changed(tid);
      }
      return;
    }
    if (!it || it.k !== 'tool') return;
    let state: string;
    const answer = res !== undefined ? this.links.answerOf(tid) : undefined;
    const denial = res ? f.denials.get(tid) : undefined;
    if ((it.name === 'Agent' || it.name === 'Task') && res === false) {
      state = (note && !note.waiting) || !f.bgTool.get(tid) || this.ledger.endedBefore(it.ts) || this.links.agentOver(tid) ? 'done' : 'running';
    } else if (res !== undefined) {
      // You denied it, or sent the plan back: your answer above says so, it didn't fail. Auto mode
      // blocked it, or you turned it down at a terminal: denied too, before the marker that follows.
      state = !res ? 'done' : denial ? 'denied' : f.interrupted.has(tid) ? 'stopped' : answer && /^(Denied|Changes)\b/.test(answer) ? 'denied' : 'failed';
    }
    // A plan with no answer stays running: the page shows it as "Not answered".
    else if (it.name !== 'ExitPlanMode' && this.ledger.endedBefore(it.ts)) state = this.ledger.endedFailed ? 'failed' : 'stopped';
    // No result, and the thread moved past it (a later assistant message), or a subagent that is over: stopped
    // (docs/Claude Code transcripts.md "A step with no result").
    else if (it.name !== 'ExitPlanMode' && (f.passed.has(tid) || this.over)) state = 'stopped';
    else state = 'running';
    const patch = f.patches.get(tid);
    const bash = f.bashPatches.get(tid);
    const out = f.outs.get(tid);
    const imgs = f.outImgs.get(tid);
    // Only once the CLI registered it as a task (the SDK's task_started, about 2 s into a Bash
    // command): backgroundTasks() before then moves nothing.
    const fg = state === 'running' && res === undefined && (it.name === 'Bash' || it.name === 'Agent' || it.name === 'Task') && !f.bgTool.get(tid) && !this.links.hasBackground(tid) && this.ledger.sdkTasks.has(tid);
    if (Boolean(it.fg) !== fg) {
      if (fg) it.fg = true;
      else delete it.fg;
      core.changed(tid);
    }
    // A subagent or shell that runs in the background: not the main turn's own step, so the live line doesn't name it
    const bg = state === 'running' && (Boolean(f.bgTool.get(tid)) || this.links.hasBackground(tid));
    if (Boolean(it.bg) !== bg) {
      if (bg) it.bg = true;
      else delete it.bg;
      core.changed(tid);
    }
    const plan = it.name === 'ExitPlanMode' ? this.links.planOf(tid) : undefined;
    const planItem = plan ? core.item(`plan:${tid}`) : undefined;
    if (plan && planItem && planItem.text !== clip(plan)) {
      planItem.text = clip(plan);
      core.changed(planItem.id);
    }
    const started = state === 'done' && out ? sessionOf(it.name ?? '', out.text) : null;
    if (it.state !== state || it.patch !== patch || (bash && it.patches !== bash.patches) || (out && it.out !== out) || (imgs && it.imgs !== imgs) || (answer && it.answer !== answer) || it.denied !== denial || (it.session ?? null) !== started) {
      it.state = state;
      if (started) it.session = started;
      else delete it.session;
      if (denial) it.denied = denial;
      else delete it.denied;
      if (out) it.out = out;
      if (imgs) it.imgs = imgs;
      if (patch) it.patch = patch;
      if (bash) {
        it.patches = bash.patches;
        if (bash.more) it.moreFiles = bash.more;
      }
      if (answer) it.answer = answer;
      core.changed(tid);
    }
  }
}
