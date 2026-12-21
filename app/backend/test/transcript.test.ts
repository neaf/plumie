import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import type { JsonRecord } from '../src/tail.ts';
import { Transcript } from '../src/transcript.ts';
import { findTranscript } from '../src/transcript-files.ts';
import { ASK_STALE_MS, transcriptStatus } from '../src/status.ts';
import { CLAUDE, HOME, ID, records, load, byId, at, queued, result, NOW, QUIET, ago, typed, replied, toolResult, bashUse, askUse, SID, stopHooks, turnDuration, sdkTurn, sec, block, renameRecords } from './support/transcript-records.ts';

test('tools: title, PRs, model, effort and mode', () => {
  const t = load(ID.tools);
  assert.equal(t.title, 'Demo notes cleanup'); // custom-title beats a later ai-title
  assert.deepEqual(t.prs, [102, 103, 104, 105]);
  assert.equal(t.requestedModel, 'claude-opus-4-1');
  assert.equal(t.effort, 'high');
  assert.equal(t.permissionMode, 'auto');
  assert.equal(t.view(3).items.length, 3);
  assert.equal(t.view(3).total, 16);
  assert.deepEqual(byId(t, 'title@29'), { id: 'title@29', k: 'title', ts: null, title: 'Demo notes cleanup', by: 'you' });
});

test('reset clears everything and a re-read gives the same ids', () => {
  const t = load(ID.tools);
  const ids = t.items.map((i) => i.id);
  t.reset();
  assert.equal(t.items.length, 0);
  assert.equal(t.title, null);
  t.pushAll(records(findTranscript(CLAUDE, ID.tools) as string));
  assert.deepEqual(t.items.map((i) => i.id), ids);
});

test('a turned-down tool marker (not a stop), permission-mode plan and turn_duration', () => {
  const t = load(ID.plan);
  const last = t.items[t.items.length - 1];
  assert.deepEqual(last, {
    id: 'i-u3', k: 'you', ts: '2026-11-20T14:01:20.000Z', text: '[Request interrupted by user for tool use]', images: 0, turnedDown: true,
  });
  assert.equal(t.permissionMode, 'plan');
  assert.equal(t.lastNonPlanMode, 'acceptEdits');
  assert.equal(byId(t, 'i-u1').workedMs, 31000);
  assert.equal(byId(t, 'i-u2').workedMs, undefined);
  const plan = byId(t, 'toolu_plan1');
  assert.deepEqual([plan.verb, plan.obj, plan.state], ['Plan', 'shown for approval', 'running']);
});

test('long text is clipped at MAX_TEXT, with the cut marked', () => {
  const t = new Transcript({ home: HOME });
  t.push({ type: 'user', uuid: 'long', message: { content: 'x'.repeat(7000) } });
  assert.equal(byId(t, 'long').text, 'x'.repeat(6000) + '\n\n[cut: message continues]');
});

test('findTranscript finds projects/*/<id>.jsonl, or null', () => {
  assert.equal(findTranscript(CLAUDE, ID.ask), path.join(CLAUDE, 'projects', '-tmp-fixture', `${ID.ask}.jsonl`));
  assert.equal(findTranscript(CLAUDE, 'nope'), null);
  assert.equal(findTranscript(path.join(os.tmpdir(), 'no-such-claude-dir'), ID.ask), null);
});

test('turn: a prompt opens it, turn_duration or stop_hook_summary closes it', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([typed('u1', 'Go', ago(5)), replied('a1', ago(4), [{ type: 'text', text: 'On it.' }])]);
  assert.equal(t.turnRunning(NOW, QUIET), true);
  t.pushAll([{ type: 'system', subtype: 'turn_duration', durationMs: 60000, timestamp: ago(4) }]);
  assert.equal(t.turnRunning(NOW, QUIET), false);
  t.pushAll([typed('u2', 'Again', ago(3))]);
  assert.equal(t.turnRunning(NOW, QUIET), true);
  t.pushAll([{ type: 'system', subtype: 'stop_hook_summary', timestamp: ago(2) }]);
  assert.equal(t.turnRunning(NOW, QUIET), false);
  t.pushAll([{ type: 'attachment', uuid: 'q1', timestamp: ago(1), attachment: { type: 'queued_command', prompt: 'and this', commandMode: 'prompt' } }]);
  assert.equal(t.turnRunning(NOW, QUIET), true, 'a queued message is taken in by a running turn');
});

test('turn: Plumie\'s resume after a credential refresh is its own quiet item, not your prompt, and opens a turn (R8.2)', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([typed('u1', 'Go', ago(5)), replied('a1', ago(5), [{ type: 'text', text: 'Could not load credentials from any providers' }]), { type: 'system', subtype: 'stop_hook_summary', timestamp: ago(5) }]);
  t.pushAll([typed('u2', 'Continue: the model\'s credentials were refreshed.', ago(3))]);
  assert.deepEqual(t.items.at(-1), { id: 'u2', k: 'resumed', ts: ago(3) });
  assert.equal(t.turnRunning(NOW, QUIET), true);
  t.pushAll([{ type: 'system', subtype: 'stop_hook_summary', timestamp: ago(2) }]);
  assert.equal(t.turnRunning(NOW, QUIET), false);
  assert.equal(t.items.find((i) => i.id === 'u2')?.workedMs, 60_000, 'the resumed turn has its time');
});

test('turn: a scheduled task\'s fired prompt is its own item, not your prompt, and opens a turn (2026-11-30)', () => {
  // docs/Claude Code transcripts.md, "A scheduled task's turn" (perf/crons.mjs; invented values)
  const t = new Transcript({ home: HOME });
  t.pushAll([typed('u1', 'Go', ago(5)), replied('a1', ago(5), [{ type: 'text', text: 'Scheduled.' }]), { type: 'system', subtype: 'stop_hook_summary', timestamp: ago(5) }]);
  t.pushAll([{ type: 'user', uuid: 'u2', timestamp: ago(3), isMeta: true, promptSource: 'system', turnOrigin: 'scheduled', message: { role: 'user', content: 'Look at the overnight build.' } }]);
  assert.deepEqual(t.items.at(-1), { id: 'u2', k: 'sched', ts: ago(3), text: 'Look at the overnight build.' });
  assert.equal(t.turnRunning(NOW, QUIET), true);
  t.pushAll([replied('a2', ago(2), [{ type: 'text', text: 'Green.' }]), { type: 'system', subtype: 'stop_hook_summary', timestamp: ago(2) }]);
  assert.equal(t.turnRunning(NOW, QUIET), false);
  assert.equal(t.items.find((i) => i.id === 'u2')?.workedMs, 60_000, 'the task\'s turn has its time');
  t.pushAll([{ type: 'user', uuid: 'u3', timestamp: ago(1), isMeta: true, message: { role: 'user', content: 'a note' } }]);
  assert.equal(t.items.at(-1)?.k, 'claude', 'any other isMeta record is still skipped');
});

test('turn: quiet for 30 min with no tool waiting is your turn; a tool without its result runs on', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([typed('u1', 'Go', ago(45)), replied('a1', ago(44), [{ type: 'text', text: 'On it.' }])]);
  assert.equal(t.turnRunning(NOW, QUIET), false, 'crashed or gone: not working for ever');
  t.pushAll([replied('a2', ago(40), [bashUse('toolu_long')])]);
  assert.equal(t.turnRunning(NOW, QUIET), true, 'a foreground tool still waits for its result');
  t.pushAll([toolResult('r1', ago(39), 'toolu_long')]);
  assert.equal(t.turnRunning(NOW, QUIET), false);
});

test('turn: "for tool use" is a tool you turned down, and Claude carrying on keeps it running; a plain interrupt ends it', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    typed('u1', 'Go', ago(5)),
    replied('a1', ago(5), [bashUse('toolu_rm')]),
    toolResult('r1', ago(4), 'toolu_rm', { is_error: true, content: "The user doesn't want to proceed with this tool use." }),
    typed('u2', '[Request interrupted by user for tool use]', ago(4)),
  ]);
  assert.equal(t.turnRunning(NOW, QUIET), false, 'nothing after the marker yet');
  t.pushAll([replied('a2', ago(3), [{ type: 'text', text: "I'll leave it." }])]);
  assert.equal(t.turnRunning(NOW, QUIET), true, 'Claude carried on');
  t.pushAll([typed('u3', '[Request interrupted by user]', ago(2))]);
  assert.equal(t.turnRunning(NOW, QUIET), false);
  assert.equal(t.items.at(-1)?.text, '[Request interrupted by user]', 'the page reads this last item as stopped by you');
});

test('turn: a permission request nobody answered ends it at once; Claude writing again opens it', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    typed('u1', 'Start a helper session', ago(2)),
    replied('a1', ago(2), [{ type: 'tool_use', id: 'toolu_mcp', name: 'mcp__plumie__start_session', input: { prompt: 'invented' } }]),
  ]);
  assert.equal(t.turnRunning(NOW, QUIET), true, 'its tool waits for the answer');
  t.pushAll([{
    ...toolResult('r1', ago(1), 'toolu_mcp', { is_error: true, content: 'Tool permission request failed: AbortError: Tool permission stream closed before response received' }),
    toolDenialKind: 'permission-rule', toolDenialUnanswered: 'stream-closed', permissionDecision: { decision: 'reject', source: 'config' },
  }]);
  assert.equal(t.turnRunning(NOW, QUIET), false, 'the asking process went away: your turn, not 30 min of working');
  t.pushAll([replied('a2', ago(0), [{ type: 'text', text: 'Carrying on.' }])]);
  assert.equal(t.turnRunning(NOW, QUIET), true);
});

test('pending ask: a question with no result waits, from its tool_use; its result clears it; a plan too', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([typed('u1', 'Go', ago(10)), replied('a1', ago(9), [{ type: 'text', text: 'One question.' }, askUse('toolu_q1')])]);
  assert.deepEqual(t.pendingAsk(), { kind: 'question', toolUseId: 'toolu_q1', agentId: null, since: NOW - 9 * 60_000,
    qs: [{ q: 'Which layout?', header: 'Layout', multi: false, opts: [['Two columns (Recommended)', 'Side by side'], ['One column', '']] }] });
  t.pushAll([toolResult('r1', ago(8), 'toolu_q1', { content: 'User has answered your questions: "Which layout?"="One column".' })]);
  assert.equal(t.pendingAsk(), null, 'answered');
  t.pushAll([replied('a2', ago(7), [{ type: 'tool_use', id: 'toolu_p1', name: 'ExitPlanMode', input: { plan: '1. Do it.' } }])]);
  assert.deepEqual(t.pendingAsk(), { kind: 'plan', toolUseId: 'toolu_p1', agentId: null, since: NOW - 7 * 60_000, plan: '1. Do it.' });
  t.pushAll([replied('a3', ago(6), [bashUse('toolu_b9')])]);
  assert.equal(t.pendingAsk(), null, 'only the latest assistant record counts');
  t.pushAll([replied('a4', ago(5), [askUse('toolu_q2')])]);
  t.processEnded(ago(4));
  assert.equal(t.pendingAsk(), null, 'a process that ended after it took the card with it');
});

test('worked for: an SDK-driven turn ends with stop_hook_summary only; a turn_duration after it wins', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([typed('w-u1', 'Go', ago(10)), replied('w-a1', ago(9), [{ type: 'text', text: 'Done.' }]), stopHooks('w-s1', ago(8))]);
  assert.equal(byId(t, 'w-u1').workedMs, 2 * 60_000, 'prompt to stop hooks');
  assert.equal(t.turnRunning(NOW, QUIET), false);
  t.pushAll([turnDuration('w-s2', ago(8), 119_000)]);
  assert.equal(byId(t, 'w-u1').workedMs, 119_000);
  t.pushAll([typed('w-u2', 'Again', ago(7)), stopHooks('w-s3', ago(6), 'cli'), turnDuration('w-s4', ago(6), 61_000)]);
  assert.equal(byId(t, 'w-u2').workedMs, 61_000, 'the interactive CLI: turn_duration right after');
  t.pushAll([typed('w-u3', 'Long one', ago(5)), typed('w-u4', '[Request interrupted by user]', ago(4)), typed('w-u5', 'Next', ago(3))]);
  assert.equal(byId(t, 'w-u4').workedMs, undefined, 'an interrupt is mostly followed by neither record');
  assert.equal(byId(t, 'w-u3').workedMs, undefined);
});

test('turn end: an SDK-driven turn writes none; the SDK\'s result ends it and gives its time', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll(sdkTurn('e1', sec(5)));
  assert.equal(t.turnRunning(NOW, QUIET), true, 'by the file alone the turn is still open');
  assert.equal(byId(t, 'e1-u').workedMs, undefined);
  t.sdkResult(sec(5)(31));
  assert.equal(t.turnRunning(NOW, QUIET), false);
  assert.equal(byId(t, 'e1-u').workedMs, 31_000, 'prompt to result');
  t.sdkResult(sec(5)(40));
  assert.equal(byId(t, 'e1-u').workedMs, 31_000, 'a second result changes nothing');
  // a local command Claude never answered: the turn ends with no time
  t.pushAll([typed('e2-u', '/cost', sec(3)(0))]);
  t.sdkResult(sec(3)(1));
  assert.deepEqual([t.turnRunning(NOW, QUIET), byId(t, 'e2-u').workedMs], [false, undefined]);
});

test('turn end: a message the turn took in carries the time from the turn\'s start; one after the result begins the next', () => {
  const t = new Transcript({ home: HOME });
  const at = sec(5);
  const queued = (uuid: string, s: number): JsonRecord => ({ type: 'attachment', uuid, timestamp: at(s), isSidechain: false, attachment: { type: 'queued_command', prompt: 'and this', commandMode: 'prompt' } });
  t.pushAll([typed('q-u1', 'Go', at(0)), replied('q-a1', at(10), [bashUse('toolu_q1')]), queued('q-q1', 20), toolResult('q-r1', at(25), 'toolu_q1'), replied('q-a2', at(30), [{ type: 'text', text: 'Both done.' }])]);
  t.sdkResult(at(32));
  assert.deepEqual([byId(t, 'q-u1').workedMs, byId(t, 'q-q1').workedMs], [undefined, 32_000], 'the latest message of yours holds the whole turn\'s time');
  t.pushAll([queued('q-q2', 40), replied('q-a3', at(45), [{ type: 'text', text: 'Next.' }])]);
  assert.equal(t.turnRunning(NOW, QUIET), true);
  t.sdkResult(at(50));
  assert.equal(byId(t, 'q-q2').workedMs, 10_000, 'taken in after the result: its own turn');
});

test('turn end: with a Stop hook the SDK-driven CLI writes stop_hook_summary before the result', () => {
  const t = new Transcript({ home: HOME });
  const at = sec(5);
  t.pushAll([...sdkTurn('h1', at).slice(0, 6), { ...stopHooks('h1-s', at(31), 'sdk-ts'), hookCount: 1, hookInfos: [{ command: 'true', durationMs: 20 }], failedHookErrorIndexes: [] }]);
  assert.deepEqual([t.turnRunning(NOW, QUIET), byId(t, 'h1-u').workedMs], [false, 31_000]);
  t.sdkResult(at(32));
  assert.equal(byId(t, 'h1-u').workedMs, 31_000, 'the record came first: the result changes nothing');
});

test('a permission-mode record and a queue-operation in their real shapes', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    { type: 'permission-mode', permissionMode: 'plan', sessionId: SID },
    { type: 'mode', mode: 'normal', sessionId: SID },
    { type: 'queue-operation', operation: 'enqueue', timestamp: ago(2), sessionId: SID, content: 'and this', commandUuid: 'c1', deliveryId: 'd1', reason: 'busy' },
  ]);
  assert.deepEqual([t.permissionMode, t.lastNonPlanMode, t.items.length], ['plan', null, 0]);
  assert.equal(t.turnRunning(NOW, QUIET), false, 'a queue-operation opens no turn: only the queued_command attachment does');
});

// An SDK-driven CLI writes no permission-mode record: each prompt's record carries the mode it was sent in
// (perf/permission-mode.mjs, 2026-12-09). A subagent's prompt doesn't say the session's mode.
test('the permission mode from the prompts\' records, the last one winning', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    { type: 'user', uuid: 'pm-1', timestamp: ago(4), sessionId: SID, permissionMode: 'acceptEdits', message: { role: 'user', content: 'first' } },
    { type: 'user', uuid: 'pm-2', timestamp: ago(3), sessionId: SID, permissionMode: 'plan', message: { role: 'user', content: 'plan it' } },
    { type: 'user', uuid: 'pm-3', timestamp: ago(2), sessionId: SID, isSidechain: true, permissionMode: 'default', message: { role: 'user', content: 'a helper' } },
  ]);
  assert.deepEqual([t.permissionMode, t.lastNonPlanMode], ['plan', 'acceptEdits']);
});

test('setAside (f, f, R9.8): names the running main step, and marks the cut message\'s text landed before or after', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    typed('sa-u1', 'Go', ago(5)),
    { ...replied('sa-a1', ago(4), [{ type: 'text', text: 'Reading it first.' }]), message: { role: 'assistant', id: 'msg_sa', content: [{ type: 'text', text: 'Reading it first.' }] } },
    replied('sa-a2', ago(4), [{ type: 'tool_use', id: 'toolu_sar', name: 'Read', input: { file_path: '/tmp/x' } }]),
  ]);
  t.takeChanges();
  t.setAside(ago(3), 'msg_sa');
  const aside = t.items.find((i) => i.k === 'aside')!;
  assert.equal(aside.step, 'toolu_sar', 'the running Read it named');
  assert.equal(t.items.find((i) => i.k === 'claude')!.aside, aside.id, 'text of the message that landed before');
  assert.ok(t.takeChanges().items.includes('sa-a1:0'), 'and it is sent again');
  t.pushAll([{ ...toolResult('sa-r1', ago(2), 'toolu_sar', { content: 'x' }) }]);
  t.setAside(ago(1), null);
  assert.equal(t.items.filter((i) => i.k === 'aside').at(-1)!.step, undefined, 'a finished step is not named');
});

test('a stale card: a question in a transcript quiet for 12 hours is your turn, not needs you', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([typed('x-u1', 'Go', ago(13 * 60 + 2)), replied('x-a1', ago(13 * 60 + 1), [askUse('toolu_xq')])]);
  assert.equal(t.pendingAsk()?.toolUseId, 'toolu_xq', 'without a clock it still waits');
  const run = (now: number) => ({ agents: 0, turn: t.turnRunning(now, QUIET), lastAt: 0, ask: t.pendingAsk(now, ASK_STALE_MS) });
  assert.equal(transcriptStatus(run(NOW)), 'idle', '13 hours quiet: the asking process is gone');
  assert.equal(transcriptStatus(run(NOW - 2 * 60 * 60_000)), 'waiting', '11 hours quiet: still needs you');
  // a subagent's newer records count as the session changing
  const main = new Transcript({ home: HOME });
  main.pushAll([typed('y-u1', 'Go', ago(14 * 60)), replied('y-a1', ago(14 * 60), [{ type: 'tool_use', id: 'toolu_yag', name: 'Agent', input: { description: 'Pick', prompt: 'x' } }])]);
  const sub = new Transcript({ home: HOME, sidechain: true });
  sub.pushAll([{ ...replied('y-s1', ago(60), [askUse('toolu_ysq')]), isSidechain: true }]);
  main.setAgent('yyyy0001', { agentType: 'general-purpose', description: 'Pick', toolUseId: 'toolu_yag' }, sub);
  assert.equal(main.pendingAsk(NOW, ASK_STALE_MS)?.toolUseId, 'toolu_ysq');
});

test('a pending ask followed by a later block of its message still waits', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    typed('u1', 'Go', ago(10)),
    block('a1', ago(9), 'msg_1', { type: 'text', text: 'Two things.' }),
    block('a2', ago(9), 'msg_1', askUse('toolu_q1')),
    block('a3', ago(9), 'msg_1', { type: 'tool_use', id: 'toolu_r1', name: 'Read', input: { file_path: '/tmp/a' } }),
    toolResult('r1', ago(9), 'toolu_r1'),
  ]);
  assert.equal(t.pendingAsk()?.toolUseId, 'toolu_q1');
  assert.equal(t.turnRunning(NOW, QUIET), true, 'the open turn changed 9 min ago');
  t.pushAll([toolResult('r2', ago(8), 'toolu_q1')]);
  assert.equal(t.pendingAsk(), null);
  t.pushAll([block('a4', ago(7), 'msg_1', { type: 'tool_use', id: 'toolu_q3', name: 'AskUserQuestion', input: {} })]);
  assert.equal(t.pendingAsk()?.toolUseId, 'toolu_q3');
  t.pushAll([block('a5', ago(6), 'msg_2', { type: 'text', text: 'Next.' })]);
  assert.equal(t.pendingAsk(), null, 'a new message replaces the old one');
});

test('a long Bash in an earlier block, then a text block of its message, still runs after 30 min', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    typed('u1', 'Go', ago(50)),
    block('a1', ago(45), 'msg_1', bashUse('toolu_long')),
    block('a2', ago(45), 'msg_1', { type: 'text', text: 'This takes a while.' }),
  ]);
  assert.equal(t.turnRunning(NOW, QUIET), true);
  t.pushAll([toolResult('r1', ago(40), 'toolu_long')]);
  assert.equal(t.turnRunning(NOW, QUIET), false, 'its result came, then 40 min of quiet');
});

test('the ext fixture asks in another process, a later Read in the same message', () => {
  const claude = path.join(import.meta.dirname, 'fixtures', 'claude-ext');
  const t = new Transcript({ home: HOME });
  t.pushAll(records(findTranscript(claude, 'e1e1e1e1-0000-4000-8000-00000000000a') as string));
  assert.equal(t.pendingAsk()?.toolUseId, 'toolu_xask1');
  assert.equal(byId(t, 'toolu_xread2').state, 'done');
});

test('an empty custom-title removes the rename', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    typed('u1', 'Go', ago(9)),
    { type: 'ai-title', aiTitle: 'Demo notes', timestamp: ago(8) },
    { type: 'custom-title', customTitle: 'My notes', timestamp: ago(7) },
    { type: 'custom-title', customTitle: '', timestamp: ago(6) },
  ]);
  assert.equal(t.customTitle, null);
  assert.equal(t.title, 'Demo notes');
  t.pushAll([typed('u2', 'Next', ago(5))]); // a rename's line waits for the record after it
  assert.deepEqual(t.items.filter((i) => i.k === 'title').map((i) => [i.title, i.by]), [['My notes', 'you'], ['Demo notes', 'claude']]);
});

test("a /rename's Retitled line comes after the command, read at once or write by write", () => {
  for (const split of [false, true]) {
    const t = new Transcript({ home: HOME });
    t.pushAll([typed('u1', 'Go', ago(9)), { type: 'ai-title', aiTitle: 'Demo notes', timestamp: ago(8) }]);
    const writes = renameRecords('Invented title', ago(7));
    if (split) for (const w of writes) { t.pushAll(w); t.takeChanges(); }
    else t.pushAll(writes.flat());
    assert.equal(t.title, 'Invented title');
    assert.deepEqual(t.items.map((i) => [i.k, i.k === 'title' ? i.title : i.text]),
      [['you', 'Go'], ['you', '/rename Invented title'], ['title', 'Invented title']], split ? 'write by write' : 'at once');
  }
});

test('a rename with no /rename after it is placed before the next prompt', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([typed('u1', 'Go', ago(9)), { type: 'ai-title', aiTitle: 'Demo notes', timestamp: ago(8) },
    { type: 'custom-title', customTitle: 'Invented title', sessionId: 's1' }, typed('u2', 'Next', ago(6))]);
  assert.deepEqual(t.items.map((i) => i.k), ['you', 'title', 'you']);
});

test('a sidechain turn_duration in the main file sets no worked time', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([typed('u1', 'Go', ago(9)), { ...turnDuration('s1', ago(8), 42_000), isSidechain: true }]);
  assert.equal(byId(t, 'u1').workedMs, undefined);
  assert.equal(t.turnRunning(NOW, QUIET), true, "a subagent's turn end doesn't close the main turn");
});

test('the process end and a record time compare as instants, not as text', () => {
  const t = new Transcript({ home: HOME });
  t.processEnded('2026-11-20T10:00:05.000Z');
  t.pushAll([{ type: 'assistant', uuid: 'a1', timestamp: '2026-11-20T10:00:05Z', message: { id: 'm1', content: [
    { type: 'tool_use', id: 'toolu_bg', name: 'Bash', input: { command: 'sleep 9', run_in_background: true } }] } }]);
  assert.equal(t.getBackground('toolu_bg')?.status, 'stopped', 'started at the same instant the process ended');
  t.processEnded('2026-11-20T10:00:05Z');
  assert.equal(t.getBackground('toolu_bg')?.end, '2026-11-20T10:00:05.000Z', 'the same end again changes nothing');
});

test('a reset rebuilds the reader: the same records give what a new reader gives', () => {
  const recs = records(findTranscript(CLAUDE, ID.tools) as string);
  const t = new Transcript({ home: HOME });
  t.pushAll([...recs, typed('x', 'stray', ago(1)), { type: 'custom-title', customTitle: 'Stray' }]);
  t.reset();
  t.pushAll(recs);
  const fresh = new Transcript({ home: HOME });
  fresh.pushAll(recs);
  assert.deepEqual(t.items, fresh.items);
  assert.deepEqual([t.title, t.permissionMode, t.lastTs, t.prs], [fresh.title, fresh.permissionMode, fresh.lastTs, fresh.prs]);
  assert.equal(t.turnRunning(NOW, QUIET), fresh.turnRunning(NOW, QUIET));
});

test("a turned-down tool is not a stop; the turn keeps your prompt's time", () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    typed('u1', 'Go', ago(10)),
    block('a1', ago(9), 'msg_1', bashUse('toolu_rm')),
    toolResult('r1', ago(9), 'toolu_rm', { is_error: true, content: '[Request interrupted by user for tool use]' }),
    typed('u2', '[Request interrupted by user for tool use]', ago(9)),
    block('a2', ago(8), 'msg_2', { type: 'text', text: "I'll leave it." }),
    stopHooks('s1', ago(8)),
  ]);
  assert.deepEqual([byId(t, 'u2').turnedDown, byId(t, 'u2').interrupted], [true, undefined]);
  assert.equal(byId(t, 'u1').workedMs, 2 * 60_000, 'from your prompt to the turn end');
  assert.equal(byId(t, 'u2').workedMs, undefined);
  t.pushAll([typed('u3', 'Again', ago(7)), typed('u4', '[Request interrupted by user]', ago(6))]);
  assert.deepEqual([byId(t, 'u4').interrupted, byId(t, 'u4').turnedDown], [true, undefined]);
});

// The CLI writes one block per assistant record (docs/Claude Code transcripts.md); an older or other
// writer may put a response's blocks in one record. Both reduce alike, apart from the text items' ids
// (`<record uuid>:<block index>`).
test('a multi-block assistant record reduces like its split form', () => {
  const blocks = [
    { type: 'thinking', thinking: 'Look first.' },
    { type: 'text', text: 'Checking the folder.' },
    bashUse('toolu_ls'),
    { type: 'tool_use', id: 'toolu_bg', name: 'Bash', input: { command: 'npm test', run_in_background: true } },
    { type: 'text', text: 'Both started.' },
  ];
  const before = [typed('u1', 'Go', ago(10))];
  const after = [toolResult('r1', ago(8), 'toolu_ls'), toolResult('r2', ago(8), 'toolu_bg'), typed('u2', 'And now?', ago(7))];
  const split = new Transcript({ home: HOME });
  split.pushAll([...before, ...blocks.map((b, i) => block(`a${i}`, ago(9), 'msg_1', b)), ...after]);
  const one = new Transcript({ home: HOME });
  one.pushAll([...before, { type: 'assistant', uuid: 'a', timestamp: ago(9), message: { id: 'msg_1', role: 'assistant', content: blocks } }, ...after]);
  const shape = (t: Transcript) => t.items.map((it) => (it.k === 'claude' ? { ...it, id: 'text' } : it));
  assert.deepEqual(shape(one), shape(split));
  assert.deepEqual(one.items.filter((i) => i.k === 'claude').map((i) => i.text), ['Checking the folder.', 'Both started.']);
  assert.deepEqual([one.background(), one.agents(), one.turnRunning(NOW, QUIET)], [split.background(), split.agents(), split.turnRunning(NOW, QUIET)]);
});

// docs/Claude Code transcripts.md, "Messages between sessions" (invented values): a peer's message opens Claude's turn as
// its own item, a reply to its address names it, and a helper's report stays a report.
test('a message from another session opens the turn as its own item; the reply step names that session', () => {
  const t = new Transcript({ home: HOME });
  const sock = 'uds:/tmp/made-up/202.sock';
  t.pushAll([
    { type: 'user', uuid: 'p-u1', timestamp: ago(10), isMeta: true, promptSource: 'system', turnOrigin: 'peer',
      origin: { kind: 'peer', from: sock, name: 'writer-x', fromMode: 'prompting', body: 'Which colour is the banner?' },
      message: { role: 'user', content: `Another Claude session sent a message:\n<cross-session-message from="${sock}" from-name="writer-x" from-mode="prompting">\nWhich colour is the banner?\n</cross-session-message>\n\nThis came from another Claude session — made-up rest.` } },
    replied('p-a1', ago(9), [{ type: 'tool_use', id: 'toolu_pm', name: 'SendMessage', input: { to: sock, message: 'Teal.\n\nSee the notes.', summary: 'answer the banner question' } }]),
    toolResult('p-r1', ago(9), 'toolu_pm'),
  ]);
  const p = byId(t, 'p-u1');
  assert.deepEqual([p.k, p.from, p.text, p.queued], ['peer', 'writer-x', 'Which colour is the banner?', undefined]);
  assert.equal(t.items.some((i) => i.k === 'report' || i.k === 'you'), false, 'not a report, not your prompt');
  assert.equal(t.turnRunning(NOW, QUIET), true, 'it opened the turn');
  const s = byId(t, 'toolu_pm');
  assert.deepEqual([s.verb, s.obj, s.to, s.input], ['Sent a message', 'answer the banner question', 'writer-x', 'Teal.\n\nSee the notes.']);
});
