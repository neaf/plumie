import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Tailer } from '../src/tail.ts';
import type { JsonRecord, Span } from '../src/tail.ts';
import { Transcript } from '../src/transcript.ts';
import { findTranscript, readLine } from '../src/transcript-files.ts';
import { resultTextIn } from '../src/claude-jsonl.ts';
import type { ToolResult } from '../src/claude-jsonl.ts';
import { TaskLedger } from '../src/task-ledger.ts';
import type { ReadCore } from '../src/task-ledger.ts';
import { TranscriptTools } from '../src/transcript-tools.ts';
import type { Item } from '../src/transcript-types.ts';
import { CLAUDE, HOME, ID, records, load, byId, at, result } from './support/transcript-records.ts';

test('tools: verbs, states, ids and skipped records', () => {
  const t = load(ID.tools);
  assert.deepEqual(t.items.map((i) => i.id), [
    't-u1', 't-a1-b1:0', 'toolu_bash1', 'toolu_read1', 'toolu_edit1', 'toolu_write1', 'toolu_write2',
    'toolu_bashedit1', 'toolu_grep1', 'toolu_mcp1', 'toolu_ts1', 'toolu_fetch1', 't-a5-b1:0', 't-u9', 't-u10',
    'title@29', // the rename (custom-title) after the prompts; the first ai-title only named it
  ]);
  assert.deepEqual(byId(t, 't-u1'), {
    id: 't-u1', k: 'you', ts: '2026-11-20T10:00:00.000Z', text: 'Tidy the demo notes and add a changelog.', images: 0,
  });
  assert.equal(byId(t, 't-a1-b1:0').k, 'claude');
  const bash = byId(t, 'toolu_bash1');
  assert.deepEqual([bash.k, bash.name, bash.verb, bash.obj, bash.state], ['tool', 'Bash', 'Ran', 'List the demo folder', 'done']);
  const read = byId(t, 'toolu_read1');
  assert.deepEqual([read.verb, read.obj, read.state], ['Read', '~/dev/demo/missing.md', 'failed']);
  assert.deepEqual([byId(t, 'toolu_grep1').verb, byId(t, 'toolu_grep1').obj], ['Searched', 'TODO']);
  assert.deepEqual([byId(t, 'toolu_mcp1').verb, byId(t, 'toolu_mcp1').obj], ['demo server', 'list open items']);
  assert.deepEqual([byId(t, 'toolu_ts1').verb, byId(t, 'toolu_ts1').obj], ['Loaded tools', 'WebFetch']);
  // no result, and a later message followed it: the thread moved past it (2026-12-01)
  assert.deepEqual([byId(t, 'toolu_fetch1').verb, byId(t, 'toolu_fetch1').state], ['Fetched', 'stopped']);
  assert.equal(byId(t, 'toolu_bash1').toolUseId, undefined);
  assert.deepEqual(byId(t, 't-u9'), { id: 't-u9', k: 'you', ts: '2026-11-20T10:01:00.000Z', text: '/review the changelog' });
  assert.equal(byId(t, 't-u10').images, 2);
  assert.equal(byId(t, 't-a5-b1:0').text, 'Done. The notes are tidy.');
});

test('tools: diffs for update, create and the 400-line cut', () => {
  const t = load(ID.tools);
  assert.deepEqual(byId(t, 'toolu_edit1').patch, {
    file: '~/dev/demo/notes.md', abs: '/Users/fixture/dev/demo/notes.md', add: 2, del: 1, created: false, cut: false,
    hunks: [{ o: 3, n: 3, lines: [' # Notes', '-teh first idea', '+the first idea', '+a second idea', ' end'] }],
  });
  const created = byId(t, 'toolu_write1').patch;
  assert.deepEqual(created, {
    file: '~/dev/demo/CHANGELOG.md', abs: '/Users/fixture/dev/demo/CHANGELOG.md', add: 3, del: 0, created: true, cut: false,
    hunks: [{ o: 0, n: 1, lines: ['+# Changelog', '+', '+- Fixed a typo'] }],
  });
  const big = byId(t, 'toolu_write2').patch!;
  assert.equal(big.add, 410);
  assert.equal(big.cut, true);
  assert.equal(big.hunks[0].lines.length, 400);
  assert.equal(byId(t, 'toolu_write2').verb, 'Wrote');
});

test('tools: files a Bash command changed (bashEditDiff)', () => {
  const t = load(ID.tools);
  const it = byId(t, 'toolu_bashedit1');
  assert.deepEqual([it.verb, it.obj, it.state, it.patch], ['Ran', 'Reword the second idea and add the tidy script', 'done', undefined]);
  assert.deepEqual(it.patches, [
    { file: '~/dev/demo/notes.md', abs: '/Users/fixture/dev/demo/notes.md', add: 1, del: 1, created: false, cut: false,
      hunks: [{ o: 4, n: 4, lines: [' the first idea', '-a second idea', '+a second, better idea', ' end'] }] },
    { file: '~/dev/demo/scripts/tidy.sh', abs: '/Users/fixture/dev/demo/scripts/tidy.sh', add: 2, del: 0, created: true, cut: false,
      hunks: [{ o: 0, n: 1, lines: ['+#!/bin/sh', "+sed -i '' 's/teh/the/g' notes.md"] }] },
    // a changed file with no diff: a path only, resolved against the record's cwd
    { file: '~/dev/demo/.tidy-stamp', abs: '/Users/fixture/dev/demo/.tidy-stamp', add: 0, del: 0, created: false, cut: false, hunks: [], bare: true },
  ]);
  assert.equal(it.moreFiles, 2);
  assert.equal(byId(t, 'toolu_bash1').patches, undefined); // a Bash result without bashEditDiff
});

test('bashEditDiff: the 400-line cut, and the result before its tool use', () => {
  const lines = Array.from({ length: 450 }, (_, i) => `+line ${i}`);
  const t = new Transcript({ home: HOME });
  t.push({ type: 'user', uuid: 'r', cwd: '/tmp', toolUseResult: { stdout: '', bashEditDiff: { files: [{ filePath: '/Users/fixture/big.txt', hunks: [{ oldStart: 0, oldLines: 0, newStart: 1, newLines: 450, lines }], created: true }], moreFiles: 0, changedFiles: ['/Users/fixture/big.txt'] } }, message: { content: [{ type: 'tool_result', tool_use_id: 'tb', content: '' }] } });
  t.push({ type: 'assistant', uuid: 'a', message: { content: [{ type: 'tool_use', id: 'tb', name: 'Bash', input: { command: 'gen > big.txt' } }] } });
  const it = byId(t, 'tb');
  assert.equal(it.patches!.length, 1);
  assert.deepEqual([it.patches![0].file, it.patches![0].add, it.patches![0].cut, it.patches![0].hunks[0].lines.length], ['~/big.txt', 450, true, 400]);
  assert.equal(it.moreFiles, undefined);
});

test('tool steps: input and result preview, the span of the result record, and the full read', async () => {
  const file = findTranscript(CLAUDE, ID.tools) as string;
  const recs: JsonRecord[] = [];
  const spans: Span[] = [];
  new Tailer(file, { onRecords: (r, s) => { recs.push(...r); spans.push(...s); }, pollMs: 0, watch: false, chunkBytes: 512 }).check();
  assert.equal(recs.length, spans.length);
  const t = new Transcript({ home: HOME });
  t.pushAll(recs, spans);
  const bash = byId(t, 'toolu_bash1');
  assert.equal(bash.input, 'ls -la /Users/fixture/dev/demo');
  assert.deepEqual(bash.out, { text: 'notes.md\nREADME.md', lines: 2, cut: false, at: '2026-11-20T10:00:06.000Z' }, 'with the time of the result record');
  assert.equal(byId(t, 'toolu_grep1').input, 'pattern: TODO');
  assert.equal(byId(t, 'toolu_edit1').input, undefined, 'an edit shows its diff instead');
  const span = t.resultSpan('toolu_read1')!;
  const readResult = async (f: string, sp: Span, id: string) => resultTextIn(await readLine(f, sp), id);
  assert.equal(await readResult(file, span, 'toolu_read1'), 'File does not exist.', 'a record holding two results, read across 512-byte chunks');
  assert.equal(await readResult(file, span, 'toolu_bash1'), 'notes.md\nREADME.md');
  assert.equal(await readResult(file, { offset: span.offset + 1, length: span.length }, 'toolu_bash1'), null, 'not a record there');
  assert.equal(await readResult(file + '.gone', span, 'toolu_bash1'), null);
});

test('a tool result updates the same item, and takeChanges lists it', () => {
  const recs = records(findTranscript(CLAUDE, ID.tools) as string);
  const t = new Transcript({ home: HOME });
  t.pushAll(recs.slice(0, 7)); // through the four records of the first reply
  const first = t.takeChanges();
  assert.deepEqual(first.items, ['t-u1', 't-a1-b1:0', 'toolu_bash1', 'toolu_read1']);
  assert.equal(first.meta, true);
  assert.equal(byId(t, 'toolu_bash1').state, 'running');
  t.push(recs[7]);
  assert.deepEqual(t.takeChanges().items, ['toolu_bash1', 'toolu_read1']);
  assert.equal(byId(t, 'toolu_bash1').state, 'done');
  assert.equal(byId(t, 'toolu_read1').state, 'failed');
  assert.equal(t.items.length, 4);
  assert.deepEqual(t.takeChanges(), { items: [], background: [], agents: [], meta: false });
});

test('AskUserQuestion: answered and pending', () => {
  const t = load(ID.ask);
  const a1 = byId(t, 'toolu_ask1');
  assert.equal(a1.k, 'ask');
  assert.equal(a1.state, 'answered');
  assert.match(a1.answer!, /"Which colour\?"="Teal"/);
  assert.deepEqual(a1.qs, [
    { q: 'Which colour?', header: 'Colour', multi: false, opts: [['Teal (recommended)', 'Matches the logo'], ['Orange', 'Louder']] },
    { q: 'Which pages?', header: 'Pages', multi: true, opts: [['Home', 'The landing page'], ['Docs', 'The help pages']] },
  ]);
  const a2 = byId(t, 'toolu_ask2');
  assert.deepEqual([a2.state, a2.answer], ['pending', null]);
  assert.deepEqual(t.items.map((i) => i.k), ['you', 'ask', 'claude', 'ask']);
});

test('a step whose command has an emoji at the 300th unit keeps the whole emoji or none of it', () => {
  const t = new Transcript({ home: HOME });
  const command = 'x'.repeat(299) + '😀' + 'tail';
  t.push({ type: 'assistant', uuid: 'a1', timestamp: '2026-12-01T10:00:00.000Z', message: { id: 'm1', content: [{ type: 'tool_use', id: 'tu-1', name: 'Bash', input: { command, run_in_background: true } }] } });
  const bg = t.background().find((b) => b.toolUseId === 'tu-1');
  assert.equal(bg?.command, 'x'.repeat(299));
});

test('a plan shows as Claude\'s reply, and a stored card answer lands on the tool once its result does', () => {
  const answers: Record<string, string> = { 'tu-bash': 'Allow once' };
  const t = new Transcript({ home: HOME, answerOf: (id) => answers[id] });
  t.push({ type: 'assistant', uuid: 'a1', message: { id: 'm1', content: [
    { type: 'tool_use', id: 'tu-plan', name: 'ExitPlanMode', input: { plan: '1. Read it\n2. Fix it', planFilePath: '/tmp/p.md' } },
  ] } });
  assert.deepEqual([byId(t, 'plan:tu-plan').k, byId(t, 'plan:tu-plan').text], ['claude', '1. Read it\n2. Fix it']);
  assert.equal(byId(t, 'tu-plan').k, 'tool');
  t.push({ type: 'assistant', uuid: 'a2', message: { id: 'm2', content: [{ type: 'tool_use', id: 'tu-bash', name: 'Bash', input: { command: 'ls' } }] } });
  assert.equal(byId(t, 'tu-bash').answer, undefined, 'no answer before the result');
  t.push({ type: 'user', uuid: 'u2', message: { content: [{ type: 'tool_result', tool_use_id: 'tu-bash', content: 'ok' }] } });
  assert.equal(byId(t, 'tu-bash').answer, 'Allow once');
  // A rewritten file resets the reader; the stored answers still apply on the re-read.
  t.reset();
  t.push({ type: 'assistant', uuid: 'a2', message: { id: 'm2', content: [{ type: 'tool_use', id: 'tu-bash', name: 'Bash', input: { command: 'ls' } }] } });
  t.push({ type: 'user', uuid: 'u2', message: { content: [{ type: 'tool_result', tool_use_id: 'tu-bash', content: 'ok' }] } });
  assert.equal(byId(t, 'tu-bash').answer, 'Allow once');
});

test('interrupt: the tool an interrupt cut short reads as stopped, an earlier failure stays failed', () => {
  const t = new Transcript({ home: HOME });
  const err = (id: string) => ({ type: 'tool_result', tool_use_id: id, is_error: true, content: 'no' });
  t.pushAll([
    { type: 'assistant', uuid: 'i-a1', timestamp: at(1), message: { id: 'm1', content: [{ type: 'tool_use', id: 'toolu_f', name: 'Bash', input: { command: 'false' } }] } },
    { type: 'user', uuid: 'i-u1', timestamp: at(2), message: { role: 'user', content: [err('toolu_f')] } },
    { type: 'assistant', uuid: 'i-a2', timestamp: at(3), message: { id: 'm2', content: [{ type: 'tool_use', id: 'toolu_p', name: 'Bash', input: { command: 'ping -c 45 127.0.0.1' } }] } },
    { type: 'user', uuid: 'i-u2', timestamp: at(4), message: { role: 'user', content: [err('toolu_p')] } },
    { type: 'user', uuid: 'i-u3', timestamp: at(4), message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } },
  ]);
  assert.deepEqual([byId(t, 'toolu_f').state, byId(t, 'toolu_p').state], ['failed', 'stopped']);
});

test('a tool you denied, or a plan you sent back, reads as denied, not failed', () => {
  const answers: Record<string, string> = { toolu_p: 'Changes: use "final"', toolu_d: 'Denied', toolu_ok: 'Approved' };
  const t = new Transcript({ home: HOME, answerOf: (id) => answers[id] });
  const err = (id: string) => ({ type: 'tool_result', tool_use_id: id, is_error: true, content: 'rejected' });
  t.pushAll([
    { type: 'assistant', uuid: 'd-a1', timestamp: at(1), message: { id: 'm1', content: [
      { type: 'tool_use', id: 'toolu_p', name: 'ExitPlanMode', input: { plan: 'Draft.' } },
      { type: 'tool_use', id: 'toolu_d', name: 'Bash', input: { command: 'rm x' } },
      { type: 'tool_use', id: 'toolu_e', name: 'Bash', input: { command: 'false' } }] } },
    { type: 'user', uuid: 'd-u1', timestamp: at(2), message: { role: 'user', content: [err('toolu_p'), err('toolu_d'), err('toolu_e')] } },
  ]);
  assert.deepEqual(['toolu_p', 'toolu_d', 'toolu_e'].map((id) => byId(t, id).state), ['denied', 'denied', 'failed']);
  assert.equal(byId(t, 'toolu_p').answer, 'Changes: use "final"');
});

test('a step auto mode blocked, or you turned down at a terminal, reads as denied with who said no', () => {
  const t = new Transcript({ home: HOME });
  const res = (id: string, content: string, kind?: string) => ({ type: 'user', uuid: `b-${id}`, timestamp: at(2), ...(kind ? { toolDenialKind: kind } : {}), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, is_error: true, content }] } });
  t.pushAll([
    { type: 'assistant', uuid: 'b-a1', timestamp: at(1), message: { id: 'm1', content: [{ type: 'tool_use', id: 'toolu_auto', name: 'Bash', input: { command: 'git push' } }] } },
    res('toolu_auto', 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: invented.', 'automode-blocked'),
    { type: 'assistant', uuid: 'b-a2', timestamp: at(3), message: { id: 'm2', content: [{ type: 'tool_use', id: 'toolu_you', name: 'Bash', input: { command: 'rm -r out' } }] } },
    res('toolu_you', "The user doesn't want to proceed with this tool use.", 'user-rejected'),
    { type: 'user', uuid: 'b-u3', timestamp: at(4), message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } },
  ]);
  assert.deepEqual(['toolu_auto', 'toolu_you'].map((id) => [byId(t, id).state, byId(t, id).denied]), [['denied', 'auto'], ['denied', 'you']]);
});

test('plan: the text the card showed wins over an older one in the JSONL', () => {
  const plans: Record<string, string> = {};
  const t = new Transcript({ home: HOME, planOf: (id) => plans[id] });
  const ask = { type: 'assistant', uuid: 'p-a1', timestamp: at(1), message: { id: 'm1', content: [
    { type: 'tool_use', id: 'toolu_pl', name: 'ExitPlanMode', input: { plan: 'Write "draft".' } }] } };
  t.pushAll([ask]);
  assert.equal(byId(t, 'plan:toolu_pl').text, 'Write "draft".');
  plans.toolu_pl = 'Write "final".'; // stored when you answered the card
  t.takeChanges();
  t.pushAll([{ type: 'user', uuid: 'p-u1', timestamp: at(2), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_pl', content: 'ok' }] } }]);
  assert.equal(byId(t, 'plan:toolu_pl').text, 'Write "final".');
  assert.ok(t.takeChanges().items.includes('plan:toolu_pl'), 'pages get it');
  const again = new Transcript({ home: HOME, planOf: (id) => plans[id] }); // after a restart
  again.pushAll([ask]);
  assert.equal(byId(again, 'plan:toolu_pl').text, 'Write "final".');
});

// docs/Claude Code transcripts.md "Quirk: a subagent's edits have no structuredPatch". Invented records.
test("a subagent's edit with no toolUseResult takes its patch from the input, outside cwd too, once its result lands", () => {
  const t = new Transcript({ home: HOME, sidechain: true });
  const base = { isSidechain: true, agentId: 'a1', sessionId: 's1', cwd: `${HOME}/dev/demo`, entrypoint: 'sdk-ts' };
  const file = `${HOME}/dev/demo.other-worktree/src/widget.ts`;
  const use = (id: string, name: string, input: JsonRecord, n: number): JsonRecord => ({ ...base, type: 'assistant', uuid: `as${n}`, timestamp: `2026-11-25T10:00:0${n}.000Z`,
    message: { id: `m${n}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const result = (id: string, n: number, extra: JsonRecord = {}): JsonRecord => ({ ...base, type: 'user', uuid: `us${n}`, timestamp: `2026-11-25T10:00:0${n}.500Z`, permissionDecision: {},
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'The file has been updated.', ...extra }] } });
  t.push({ ...base, type: 'user', uuid: 'u0', timestamp: '2026-11-25T10:00:00.000Z', message: { role: 'user', content: 'Speed up the widget' } });
  t.push(use('toolu_e1', 'Edit', { file_path: file, old_string: 'a\nslow()\nb', new_string: 'a\nfast()\nb', replace_all: false }, 1));
  assert.equal(byId(t, 'toolu_e1').patch, undefined, 'running: no patch yet');
  t.push(result('toolu_e1', 1));
  assert.deepEqual(byId(t, 'toolu_e1').patch, { file: '~/dev/demo.other-worktree/src/widget.ts', abs: file, add: 1, del: 1, created: false, cut: false,
    hunks: [{ o: 0, n: 0, lines: [' a', '-slow()', '+fast()', ' b'] }], unnumbered: true });
  t.push(use('toolu_w1', 'Write', { file_path: `${HOME}/dev/demo.other-worktree/NOTES.md`, content: 'x\ny\n' }, 2));
  t.push(result('toolu_w1', 2));
  assert.deepEqual([byId(t, 'toolu_w1').patch!.add, byId(t, 'toolu_w1').patch!.hunks[0].n, byId(t, 'toolu_w1').patch!.unnumbered], [2, 1, undefined]);
  t.push(use('toolu_e2', 'Edit', { file_path: file, old_string: 'nope', new_string: 'x' }, 3));
  t.push(result('toolu_e2', 3, { is_error: true }));
  assert.equal(byId(t, 'toolu_e2').patch, undefined, 'a failed edit changed nothing');
});

test('the step state machine on its own: done, failed, denied, stopped; a launched helper over by its own rule is done', () => {
  const items = new Map<string, Item>();
  const changed: string[] = [];
  const core: ReadCore = {
    sidechain: false, home: HOME, rev: 0, items: () => [...items.values()], item: (id) => items.get(id),
    changed: (id) => { changed.push(id); }, put: (it) => { items.set(it.id, it); return it; }, touch: () => {},
  };
  const ledger = new TaskLedger();
  let over = false;
  const tools = new TranscriptTools(core, ledger, { hasBackground: () => false, agentOver: () => over, answerOf: (tid) => (tid === 't4' ? 'Denied: not now' : undefined), planOf: () => undefined });
  const step = (id: string, name = 'Bash', ts = at(1)) => core.put({ id, k: 'tool', ts, name, state: 'running' });
  const res = (id: string, isError: boolean, extra: Partial<ToolResult> = {}) =>
    tools.landed({ index: 0, toolUseId: id, isError, text: 'out', cutShort: false, denial: null, images: [], outputFile: '', taskId: '', ...extra }, `r-${id}`, at(2), undefined, false);
  for (const id of ['t1', 't2', 't3', 't4', 't5', 't6']) step(id);
  res('t1', false); res('t2', true); res('t3', true, { cutShort: true }); res('t4', true); res('t5', true, { denial: 'auto' });
  for (const id of ['t1', 't2', 't3', 't4', 't5', 't6']) tools.refresh(id);
  assert.deepEqual(['t1', 't2', 't3', 't4', 't5', 't6'].map((id) => items.get(id)?.state), ['done', 'failed', 'stopped', 'denied', 'denied', 'running']);
  assert.equal(items.get('t1')?.out?.text, 'out');
  ledger.processEnded(at(3), true);
  tools.refresh('t6');
  assert.equal(items.get('t6')?.state, 'failed', 'no result when the process failed');
  step('a1', 'Agent', at(4));
  tools.f.bgTool.set('a1', true);
  res('a1', false);
  tools.refresh('a1');
  assert.equal(items.get('a1')?.state, 'running', 'a background helper runs after its launch result');
  over = true;
  tools.refresh('a1');
  assert.equal(items.get('a1')?.state, 'done');
  assert.ok(changed.includes('a1'));
});
