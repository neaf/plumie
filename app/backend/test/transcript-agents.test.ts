import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SubagentWatcher } from '../src/tail.ts';
import { Transcript } from '../src/transcript.ts';
import { agentDoneNote } from '../src/claude-jsonl.ts';
import { transcriptStatus } from '../src/status.ts';
import { HOME, records, byId, loadAgents, at, queued, result, liveShapes, ago, typed, replied, toolResult, askUse, waitingAgent } from './support/transcript-records.ts';

test('subagents: meta, running rule, fork, For review and a file without meta', () => {
  const { main, subs } = loadAgents();
  const agents = main.agents();
  assert.deepEqual(agents.map((a) => [a.id, a.type, a.running]), [
    ['aaaa0001', 'Explore', false], // finished: true
    ['aaaa0002', 'general-purpose', true], // finished missing, background, no notification
    ['aaaa0003', 'general-purpose', false], // finished: false, but notified
    ['aaaa0004', 'general-purpose', false],
    ['aaaa0005', 'subagent', true], // no meta yet
    ['aaaa0006', 'Explore', false], // finished missing, foreground Agent has its result
  ]);
  const a1 = main.getAgent('aaaa0001')!;
  assert.deepEqual(a1, {
    id: 'aaaa0001', type: 'Explore', fork: false, description: 'Find the demo config', toolUseId: 'toolu_ag1',
    model: 'haiku', depth: 1, finished: true, running: false, review: false, stopped: false, waiting: false,
    start: '2026-11-20T13:00:06.000Z', end: '2026-11-20T13:01:50.000Z', total: 2, prompt: 'Find the demo config.',
  });
  // no meta, so no description: its prompt's first line is its name (2026-12-02)
  assert.deepEqual([main.getAgent('aaaa0005')!.description, main.getAgent('aaaa0005')!.prompt], ['', 'A subagent whose meta has not arrived.']);
  assert.equal(main.getAgent('aaaa0003')!.fork, true);
  assert.equal(main.getAgent('aaaa0004')!.review, true);
  assert.equal(main.getAgent('aaaa0002')!.finished, false);
  // subagent transcripts read their sidechain records
  assert.deepEqual(subs.get('aaaa0001')!.items.map((i) => [i.id, i.k]), [['aaaa0001-u1', 'you'], ['aaaa0001-a1:0', 'claude']]);
  // the Agent tool items
  assert.deepEqual(['toolu_ag1', 'toolu_ag2', 'toolu_ag3', 'toolu_ag4', 'toolu_ag6'].map((id) => byId(main, id).state),
    ['done', 'running', 'done', 'running', 'done']);
  assert.equal(byId(main, 'toolu_ag2').toolUseId, 'toolu_ag2');
  assert.equal(byId(main, 'toolu_ag2').verb, 'Subagent');
});

test('subagents: a meta arriving later, and a notification, mark the agent changed', () => {
  const { main } = loadAgents();
  main.takeChanges();
  main.setAgent('aaaa0005', { agentType: 'Plan', description: 'Late meta', finished: true });
  assert.deepEqual(main.takeChanges().agents, ['aaaa0005']);
  assert.equal(main.getAgent('aaaa0005')!.type, 'Plan');
  assert.equal(main.getAgent('aaaa0005')!.running, false);
  main.push({
    type: 'user', uuid: 'late-n', timestamp: '2026-11-20T13:30:00.000Z',
    message: { role: 'user', content: '<task-notification><tool-use-id>toolu_ag2</tool-use-id><status>completed</status></task-notification>' },
  });
  const ch = main.takeChanges();
  assert.deepEqual(ch.agents, ['aaaa0002']);
  assert.deepEqual(ch.items, ['toolu_ag2']);
  assert.equal(main.getAgent('aaaa0002')!.running, false);
});

test('agent reports from agent-message', () => {
  const { main } = loadAgents();
  const r = byId(main, 's-u4');
  assert.deepEqual(r, {
    id: 's-u4', k: 'report', ts: '2026-11-20T13:12:00.000Z', agent: 'aaaa0004',
    text: '# Release notes\n- Teal banner\n  - nested point',
  });
});

test('a subagent file seen before its meta', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plumie-sub-'));
  try {
    const events: string[] = [];
    const w = new SubagentWatcher(dir, {
      onAgent: (id) => events.push(`agent ${id}`),
      onMeta: (id, meta) => events.push(`meta ${id} ${meta.agentType}`),
    }, { pollMs: 0, watch: false });
    w.scan();
    fs.mkdirSync(path.join(dir, 'subagents'));
    fs.writeFileSync(path.join(dir, 'subagents', 'agent-bbbb.jsonl'), '');
    w.scan();
    fs.writeFileSync(path.join(dir, 'subagents', 'agent-bbbb.meta.json'), '{"agentType":');
    w.scan(); // half written: skipped
    fs.writeFileSync(path.join(dir, 'subagents', 'agent-bbbb.meta.json'), '{"agentType":"Explore"}');
    w.scan();
    w.scan(); // unchanged: not reported again
    assert.deepEqual(events, ['agent bbbb', 'meta bbbb Explore']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('live shapes: an async Agent runs until its notification; background task ids', () => {
  const t = liveShapes();
  assert.deepEqual(['toolu_la1', 'toolu_la2'].map((id) => byId(t, id).state), ['running', 'running']);
  assert.deepEqual(t.agents().map((a) => [a.id, a.running]), [['abc001', true], ['abc002', true]]);
  assert.deepEqual(t.background().map((b) => [b.toolUseId, b.taskId, b.status]), [['toolu_lsh', 'bsh01', 'running'], ['toolu_lmon', 'bmon1', 'running']]);
  assert.equal(byId(t, 'toolu_lmon').obj, 'Watch the log');
});

test('live shapes: hand-back and task notifications queued as attachments give one report each', () => {
  const t = liveShapes();
  t.takeChanges();
  t.pushAll([
    queued('l-q1', 10, '<agent-message from="abc001">\n[Subagent hand-back] Made-up preface. The report follows:\n  Notes are drafted.\n  - one point\n</agent-message>', 'peer'),
    queued('l-q2', 11, '<task-notification>\n<task-id>abc001</task-id>\n<tool-use-id>toolu_la1</tool-use-id>\n<status>completed</status>\n<summary>Agent done</summary>\n<result>I handed back.</result>\n</task-notification>', 'task-notification'),
    queued('l-q3', 12, '<task-notification>\n<task-id>abc002</task-id>\n<tool-use-id>toolu_la2</tool-use-id>\n<status>completed</status>\n<summary>Agent done</summary>\n<result>There are 3 files.\n</result>\n</task-notification>', 'task-notification'),
    queued('l-q4', 13, '<task-notification>\n<task-id>bmon1</task-id>\n<summary>Monitor event</summary>\n<event>tick</event>\n</task-notification>', 'task-notification'),
    { type: 'user', uuid: 'l-n5', timestamp: at(14), origin: { kind: 'task-notification' },
      message: { role: 'user', content: '<task-notification>\n<task-id>bsh01</task-id>\n<tool-use-id>toolu_lsh</tool-use-id>\n<status>killed</status>\n<summary>Stopped</summary>\n</task-notification>' } },
  ]);
  assert.deepEqual(t.items.filter((i) => i.k === 'report').map((r) => [r.id, r.agent, r.text]), [
    ['report:abc001', 'abc001', 'Notes are drafted.\n- one point'],
    ['report:abc002', 'abc002', 'There are 3 files.'],
  ]);
  assert.deepEqual(t.agents().map((a) => [a.id, a.running, a.review]), [['abc001', false, true], ['abc002', false, false]]);
  assert.deepEqual(['toolu_la1', 'toolu_la2'].map((id) => byId(t, id).state), ['done', 'done']);
  // a monitor's event keeps it running; the stopped shell is over
  assert.deepEqual(t.background().map((b) => [b.toolUseId, b.status]), [['toolu_lsh', 'killed'], ['toolu_lmon', 'running']]);
  const ch = t.takeChanges();
  assert.ok(ch.agents.includes('abc001') && ch.background.includes('toolu_lsh'));
});

test('live shapes: a result notification first, then the hand-back, keeps one report', () => {
  const t = liveShapes();
  t.pushAll([
    queued('l-q2', 11, '<task-notification><task-id>abc001</task-id><tool-use-id>toolu_la1</tool-use-id><status>stopped</status><result>Partial.</result></task-notification>', 'task-notification'),
    queued('l-q1', 12, '<agent-message from="abc001">\n[Subagent hand-back] The report follows:\n  Final.\n</agent-message>', 'peer'),
  ]);
  assert.deepEqual(t.items.filter((i) => i.k === 'report').map((r) => [r.id, r.text]), [['report:abc001', 'Final.']]);
  assert.equal(t.getAgent('abc001')!.stopped, true);
});

test('live shapes: a notification by task id only, and a report sent as a user record, stay one report', () => {
  const t = liveShapes();
  t.pushAll([
    { type: 'user', uuid: 'l-n1', timestamp: at(20), message: { role: 'user', content: '<task-notification>\n<task-id>abc002</task-id>\n<status>completed</status>\n<result>Counted.</result>\n</task-notification>' } },
    { type: 'user', uuid: 'l-m1', isMeta: true, timestamp: at(21), message: { role: 'user', content: 'Another Claude session sent a message: <agent-message from="abc002">\n[Subagent hand-back] The report follows:\n  Three files.\n</agent-message>' } },
    { type: 'user', uuid: 'l-m2', isMeta: true, timestamp: at(22), message: { role: 'user', content: 'Another Claude session sent a message: <agent-message from="fff999">\nThe report follows:\n  From elsewhere.\n</agent-message>' } },
  ]);
  assert.deepEqual(t.items.filter((i) => i.k === 'report').map((r) => [r.id, r.text]), [['report:abc002', 'Three files.'], ['l-m2', 'From elsewhere.']]);
  assert.equal(t.getAgent('abc002')!.running, false);
  assert.equal(byId(t, 'toolu_la2').state, 'done');
});

test('pending ask: a running subagent that asks', () => {
  const main = new Transcript({ home: HOME });
  main.pushAll([typed('u1', 'Go', ago(10)), replied('a1', ago(9), [{ type: 'tool_use', id: 'toolu_ag1', name: 'Agent', input: { description: 'Pick one', prompt: 'x' } }])]);
  const sub = new Transcript({ home: HOME, sidechain: true });
  sub.pushAll([{ ...replied('s1', ago(8), [askUse('toolu_sq1')]), isSidechain: true }]);
  main.setAgent('ag0001', { agentType: 'general-purpose', description: 'Pick one', toolUseId: 'toolu_ag1' }, sub);
  assert.equal(main.pendingAsk()?.agentId, 'ag0001');
  assert.equal(main.pendingAsk()?.toolUseId, 'toolu_sq1');
  sub.pushAll([{ ...toolResult('s2', ago(7), 'toolu_sq1'), isSidechain: true }]);
  assert.equal(main.pendingAsk(), null);
});

test('a subagent waiting on its own background work runs, its shells run under it, until it reports', () => {
  const { main, sub, sc, note } = waitingAgent();
  const a = () => main.getAgent('wwww0001')!, sh = () => main.getBackground('toolu_wsh')!;
  const status = () => transcriptStatus({ agents: main.agents().filter((x) => x.running).length, turn: false, lastAt: 0 }); // the main turn is over
  assert.deepEqual([a().running, a().finished, a().waiting], [false, true, false], 'meta finished, no notification yet: over until one says otherwise (2026-12-01)');
  main.pushAll([note('w-n1', ago(47), 'is waiting on its own background work', 'toolu_wag', 'Waiting for the bench.')]);
  assert.deepEqual([a().running, a().finished, a().waiting, a().stopped], [true, false, true, false], 'the waiting notification is not its end');
  assert.deepEqual([sh().status, sh().taskId, sh().agentId, main.getBackground('toolu_wmon')!.taskId], ['running', 'bw1', 'wwww0001', 'mw1'], 'its shell runs, the task id from its result text');
  assert.equal(byId(main, 'toolu_wag').state, 'running', 'the Agent step still runs');
  assert.ok(!main.items.some((i) => i.k === 'report'), 'the message it waits with is not its report');
  assert.equal(status(), 'idle', 'the main turn is over: your turn, its subagent runs in the background (FR-STAT-02, 2026-11-26)');
  // a message wakes it; it answers and waits again (that notification carries the SendMessage's tool use id)
  main.pushAll([replied('w-a3', ago(40), [{ type: 'tool_use', id: 'toolu_wsm', name: 'SendMessage', input: { to: 'wwww0001', message: 'Status?' } }]), toolResult('w-r3', ago(40), 'toolu_wsm')]);
  sub.pushAll([{ ...typed('w-s6', 'Status?', ago(40)), ...sc, isMeta: true }, { ...replied('w-s7', ago(39), [{ type: 'text', text: '34 of 372 done.' }]), ...sc }]);
  main.setAgent('wwww0001', undefined);
  assert.deepEqual([a().running, a().waiting], [true, false], 'awake after the notification: working');
  main.pushAll([note('w-n2', ago(39), 'is waiting on its own background work', 'toolu_wsm', '34 of 372 done.')]);
  assert.deepEqual([a().running, a().waiting], [true, true], 'waiting again, by its own Agent step');
  // the monitor and the shell end, each notified in its own file; it wakes, then reports
  sub.pushAll([
    { type: 'attachment', uuid: 'w-s8', timestamp: ago(19), ...sc, attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: '<task-notification>\n<task-id>mw1</task-id>\n<tool-use-id>toolu_wmon</tool-use-id>\n<status>completed</status>\n<summary>Monitor "Bench progress" timed out</summary>\n</task-notification>' } },
    { type: 'attachment', uuid: 'w-s9', timestamp: ago(10), ...sc, attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: '<task-notification>\n<task-id>bw1</task-id>\n<tool-use-id>toolu_wsh</tool-use-id>\n<output-file>/tmp/t/bw1.output</output-file>\n<status>completed</status>\n<summary>Background command "Run the page bench" completed (exit code 0)</summary>\n</task-notification>' } },
    { ...replied('w-s10', ago(9), [{ type: 'text', text: 'All 372 pages done.' }]), ...sc },
  ]);
  main.setAgent('wwww0001', undefined);
  assert.deepEqual([sh().status, a().running, a().waiting], ['completed', true, false], 'its shell ended; it works on its report');
  main.pushAll([note('w-n3', ago(8), 'finished', null, 'All 372 pages done.')]);
  assert.deepEqual([a().running, a().finished, a().waiting, a().stopped], [false, true, false, false], 'its report: finished');
  assert.equal(byId(main, 'report:wwww0001').text, 'All 372 pages done.');
  assert.equal(byId(main, 'toolu_wag').state, 'done');
  assert.equal(status(), 'idle');
});

test('a subagent waiting on its own background work: the process ends, it and its shells read stopped', () => {
  const { main, note } = waitingAgent();
  main.pushAll([note('w-n1', ago(47), 'is waiting on its own background work', 'toolu_wag', 'Waiting.')]);
  main.processEnded(ago(30));
  assert.deepEqual([main.getAgent('wwww0001')!.running, main.getAgent('wwww0001')!.stopped], [false, true]);
  assert.deepEqual([main.getBackground('toolu_wsh')!.status, main.getBackground('toolu_wsh')!.summary], ['stopped', 'Ended with its subagent']);
});

test('a background subagent that notified finished: a shell of its own with no notification had ended, not stopped', () => {
  const { main, note } = waitingAgent();
  main.pushAll([note('w-n1', ago(47), 'finished', 'toolu_wag', 'Done.')]);
  assert.deepEqual([main.getAgent('wwww0001')!.running, main.getAgent('wwww0001')!.stopped], [false, false]);
  assert.deepEqual([main.getBackground('toolu_wsh')!.status, main.getBackground('toolu_wsh')!.summary], ['completed', 'Ended before its subagent finished']);
});

// docs/Claude Code transcripts.md "A subagent left with work the CLI still lists" (2026-12-01), invented content: the
// subagent hands its report back while its shell and monitor are listed but gone; every wake ends "waiting" again.
test('a subagent left with work the CLI still lists: done once no process of it runs, its tasks ended and stoppable', () => {
  const { main, sub, sc, note } = waitingAgent();
  const a = () => main.getAgent('wwww0001')!, sh = () => main.getBackground('toolu_wsh')!;
  sub.pushAll([
    { ...replied('w-s6', ago(45), [{ type: 'tool_use', id: 'toolu_whb', name: 'SubagentHandback', input: { message: 'The bench is done.' } }]), ...sc },
    { ...toolResult('w-s7', ago(45), 'toolu_whb', { content: 'Report delivered.' }), ...sc },
  ]);
  main.setAgent('wwww0001', undefined);
  assert.deepEqual(main.leftovers(), [], 'no "waiting" yet: not left over');
  main.pushAll([{ type: 'system', subtype: 'turn_duration', durationMs: 1000, timestamp: ago(44) },
    note('w-n1', ago(44), 'is waiting on its own background work', 'toolu_wag', 'Nothing left to do.')]);
  const left = main.leftovers();
  assert.deepEqual(left.map((l) => [l.agent, l.since, l.tasks.map((b) => b.toolUseId).sort()]), [['wwww0001', ago(45), ['toolu_wmon', 'toolu_wsh']]], 'its report went back; both tasks listed');
  assert.deepEqual([a().running, a().waiting, sh().status], [true, true, 'running'], 'until Plumie finds no process, it waits');
  assert.equal(main.setLeftover('wwww0001', ago(40)), true);
  main.setAgent('wwww0001', undefined);
  assert.deepEqual([a().running, a().finished, a().stopped, a().waiting], [false, true, false, false], 'done, not stopped');
  assert.deepEqual([sh().status, sh().leftover, sh().end, sh().agentId], ['ended', true, ago(45), 'wwww0001'], 'its shell: ended, left over, at its report (its own end is unknown)');
  assert.equal(main.getBackground('toolu_wmon')!.status, 'ended');
  assert.equal(main.setLeftover('wwww0001', ago(39)), false, 'found again: no change');
  // it wakes to say it has nothing left to do, many times: one line with a count, the repeats' replies folded
  for (let i = 0; i < 3; i++) {
    const at = 30 - i * 5;
    main.pushAll([note(`w-n${i + 2}`, ago(at), 'is waiting on its own background work', null, 'Nothing left to do.'),
      replied(`w-a${i + 9}`, ago(at - 1), [{ type: 'text', text: 'Still nothing to do.' }]),
      { type: 'system', subtype: 'turn_duration', durationMs: 1000, timestamp: ago(at - 1) }]);
  }
  const lines = main.items.filter((i) => i.k === 'waitnote');
  assert.deepEqual(lines.map((l) => [l.id, l.agent, l.n, l.ts, l.last]), [['waitnote:wwww0001', 'wwww0001', 4, ago(44), ago(20)]], 'one line, 4 notifications');
  assert.equal(main.items.filter((i) => i.k === 'claude' && i.text === 'Still nothing to do.' && !i.folded).length, 0, 'replies to the repeats fold');
  assert.deepEqual([a().running, sh().status], [false, 'ended'], 'its wakes write no tool use: still done');
  // a repeat whose turn uses a tool shows what it said
  main.pushAll([note('w-n9', ago(10), 'is waiting on its own background work', null, 'x'),
    replied('w-a20', ago(9), [{ type: 'text', text: 'Checking the log.' }]),
    replied('w-a21', ago(9), [{ type: 'tool_use', id: 'toolu_wrd', name: 'Read', input: { file_path: '/tmp/t/run.log' } }])]);
  assert.equal(byId(main, 'w-a20:0').folded, undefined, 'unfolded by its tool use');
  // a tool call by the subagent after its report: it works again
  sub.pushAll([{ ...replied('w-s8', ago(5), [{ type: 'tool_use', id: 'toolu_wls', name: 'Bash', input: { command: 'ls' } }]), ...sc }]);
  main.setAgent('wwww0001', undefined);
  assert.deepEqual([main.leftovers().length, a().running, sh().status], [0, true, 'running'], 'no longer left over');
});

test('a subagent left with work: a failed handback is no report, and a stop of a leftover task ends it as killed', () => {
  const { main, sub, sc, note } = waitingAgent();
  sub.pushAll([
    { ...replied('w-s6', ago(45), [{ type: 'tool_use', id: 'toolu_whb', name: 'SubagentHandback', input: { message: 'x' } }]), ...sc },
    { ...toolResult('w-s7', ago(45), 'toolu_whb', { content: 'Error: no caller.', is_error: true }), ...sc },
  ]);
  main.setAgent('wwww0001', undefined);
  main.pushAll([note('w-n1', ago(44), 'is waiting on its own background work', 'toolu_wag', 'x')]);
  assert.deepEqual(main.leftovers(), [], 'an error result: not handed back');
  sub.pushAll([{ ...toolResult('w-s8', ago(43), 'toolu_whb', { content: 'Report delivered.' }), ...sc }]);
  main.setAgent('wwww0001', undefined);
  assert.equal(main.leftovers().length, 1);
  main.setLeftover('wwww0001', ago(40));
  main.taskEnded('toolu_wsh', 'stopped', '', ago(2), 'bw1'); // the SDK's notification after stopTask
  assert.deepEqual([main.getBackground('toolu_wsh')!.status, main.getBackground('toolu_wmon')!.status], ['stopped', 'ended']);
});

// docs/Claude Code transcripts.md "A subagent that ended without a word" and "A step with no result" (2026-12-01),
// invented content: its file ends on a tool result and two attachments, or on a step with no result and a later text.
test('a subagent whose meta says finished with no notification: over, ended without a report, its open steps stopped', () => {
  const sc = { isSidechain: true, agentId: 'nnnn0001' };
  const main = new Transcript({ home: HOME });
  main.pushAll([typed('n-u1', 'Look into the flaky test', ago(90)),
    replied('n-a1', ago(89), [{ type: 'tool_use', id: 'toolu_nag', name: 'Agent', input: { description: 'Find the flake', prompt: 'x', run_in_background: true } }]),
    { ...toolResult('n-r1', ago(89), 'toolu_nag', { content: 'Async agent launched successfully.' }), toolUseResult: { isAsync: true, status: 'async_launched', agentId: 'nnnn0001' } }]);
  const sub = new Transcript({ home: HOME, sidechain: true });
  sub.pushAll([
    { ...typed('n-s0', 'Find the flake.', ago(89)), ...sc },
    { ...replied('n-s1', ago(80), [{ type: 'tool_use', id: 'toolu_ngr', name: 'Grep', input: { pattern: 'retry' } }]), ...sc },
    { ...toolResult('n-s2', ago(80), 'toolu_ngr'), ...sc },
    { type: 'attachment', uuid: 'n-s3', timestamp: ago(80), attachment: { type: 'hook_cancelled' }, ...sc },
    { type: 'attachment', uuid: 'n-s4', timestamp: ago(80), attachment: { type: 'total_tokens_reminder' }, ...sc },
  ]);
  main.setAgent('nnnn0001', { agentType: 'general-purpose', description: 'Find the flake', toolUseId: 'toolu_nag', requestShape: 'background' }, sub);
  main.takeChanges();
  assert.equal(main.getAgent('nnnn0001')!.running, true, 'no finished in its meta: it thinks');
  main.setAgent('nnnn0001', { agentType: 'general-purpose', description: 'Find the flake', toolUseId: 'toolu_nag', requestShape: 'background', finished: true });
  main.takeChanges();
  const a = main.getAgent('nnnn0001')!;
  assert.deepEqual([a.running, a.finished, a.stopped, a.waiting, a.noReport], [false, true, false, false, true], 'over, with no report');
  assert.equal(byId(main, 'toolu_nag').state, 'done', 'its Agent step is not running either');
  // a step with no result in it: stopped once it is over, and at once when a later message follows it
  sub.pushAll([{ ...replied('n-s5', ago(70), [{ type: 'tool_use', id: 'toolu_nyt', name: 'Bash', input: { command: 'yarn test' } }]), ...sc }]);
  main.takeChanges();
  assert.equal(byId(sub, 'toolu_nyt').state, 'stopped', 'its subagent is over');
  const t = new Transcript({ home: HOME });
  t.pushAll([typed('p-u1', 'Go', ago(50)), replied('p-a1', ago(49), [{ type: 'tool_use', id: 'toolu_pyt', name: 'Bash', input: { command: 'yarn test' } }])]);
  assert.equal(byId(t, 'toolu_pyt').state, 'running');
  t.pushAll([replied('p-a2', ago(9), [{ type: 'text', text: 'Where was I?' }])]);
  assert.equal(byId(t, 'toolu_pyt').state, 'stopped', 'the thread moved past it');
  t.pushAll([toolResult('p-r1', ago(8), 'toolu_pyt')]);
  assert.equal(byId(t, 'toolu_pyt').state, 'done', 'a result that comes after all wins');
});

// The shape of 2026-12-04 in invented terms (docs/Claude Code transcripts.md, "A subagent its process ended before
// its report turn"): the report and the notification only enqueued in the main file, the process gone.
test('a report recovered from the subagent\'s own handback when its process ended before the report turn', () => {
  const sc = { isSidechain: true, agentId: 'rrrr0001' };
  const meta = { agentType: 'general-purpose', description: 'Count the plums', toolUseId: 'toolu_rag', requestShape: 'background', finished: true };
  const main = new Transcript({ home: HOME });
  main.pushAll([typed('r-u1', 'Count the plums in the background', ago(40)),
    replied('r-a1', ago(39), [{ type: 'tool_use', id: 'toolu_rag', name: 'Agent', input: { description: 'Count the plums', prompt: 'x', run_in_background: true } }]),
    { ...toolResult('r-r1', ago(39), 'toolu_rag', { content: 'Async agent launched successfully.' }), toolUseResult: { isAsync: true, status: 'async_launched', agentId: 'rrrr0001' } },
    replied('r-a2', ago(38), [{ type: 'text', text: 'Started.' }]),
    { type: 'queue-operation', operation: 'enqueue', timestamp: ago(20), content: 'Another Claude session sent a message.' },
    { type: 'queue-operation', operation: 'enqueue', timestamp: ago(20), content: '<task-notification>\n<task-id>rrrr0001</task-id>\n<status>completed</status>\n</task-notification>' },
    { type: 'queue-operation', operation: 'dequeue', timestamp: ago(20) }]);
  const sub = new Transcript({ home: HOME, sidechain: true });
  sub.pushAll([
    { ...typed('r-s0', 'Count the plums.', ago(39)), ...sc },
    { ...replied('r-s1', ago(21), [{ type: 'tool_use', id: 'toolu_rhb', name: 'SubagentHandback', input: { message: 'Seven plums, all ripe.' } }]), ...sc },
    { ...toolResult('r-s2', ago(20), 'toolu_rhb', { content: 'Delivered.' }), ...sc },
  ]);
  main.setAgent('rrrr0001', meta, sub);
  main.takeChanges();
  assert.equal(main.items.some((i) => i.k === 'report'), false, 'the process may still bring its own report: none yet');
  assert.deepEqual(main.recovered(), []);
  main.processEnded(ago(19)); // the process ended after the handback
  main.takeChanges();
  const rep = main.items.find((i) => i.k === 'report')!;
  assert.deepEqual([rep.id, rep.agent, rep.text, rep.ts], ['report:rrrr0001', 'rrrr0001', 'Seven plums, all ripe.', ago(20)], 'its handback is its report');
  const a = main.getAgent('rrrr0001')!;
  assert.deepEqual([a.running, a.noReport], [false, undefined], 'over, with its report');
  assert.deepEqual(main.recovered(), [{ agent: 'rrrr0001', toolUseId: 'toolu_rag', description: 'Count the plums', text: 'Seven plums, all ripe.' }], 'for Claude, with your next message');

  // the resumed CLI's own word (no tool use id, no result), then the recovered one sent as context before your message
  main.pushAll([
    { type: 'user', uuid: 'r-n1', timestamp: ago(5), promptSource: 'system', origin: { kind: 'task-notification' }, queueTranscriptOnly: true,
      message: { role: 'user', content: '<task-notification>\n<task-id>rrrr0001</task-id>\n<status>stopped</status>\n<summary>Background agent "Count the plums" didn\'t finish before the previous session ended</summary>\n</task-notification>' } },
    { type: 'user', uuid: 'r-n2', timestamp: ago(4), promptSource: 'sdk', queueTranscriptOnly: true, message: { role: 'user', content: agentDoneNote(main.recovered()[0]) } },
    typed('r-u2', 'Did it come back?', ago(4)),
  ]);
  main.takeChanges();
  const reps = main.items.filter((i) => i.k === 'report');
  assert.deepEqual(reps.map((i) => [i.id, i.text]), [['report:rrrr0001', 'Seven plums, all ripe.']], 'one report, now from its record');
  assert.deepEqual(main.recovered(), [], 'Claude has it: not sent again');
  assert.deepEqual([main.getAgent('rrrr0001')!.stopped, byId(main, 'toolu_rag').state], [false, 'done'], 'finished, not stopped');

  // the CLI's own report record, when it does land, needs no recovery
  const own = new Transcript({ home: HOME });
  own.pushAll([typed('o-u1', 'Go', ago(40)),
    replied('o-a1', ago(39), [{ type: 'tool_use', id: 'toolu_rag', name: 'Agent', input: { description: 'Count the plums', prompt: 'x', run_in_background: true } }]),
    { ...toolResult('o-r1', ago(39), 'toolu_rag', { content: 'Async agent launched successfully.' }), toolUseResult: { isAsync: true, status: 'async_launched', agentId: 'rrrr0001' } },
    { type: 'user', uuid: 'o-m1', timestamp: ago(20), isMeta: true, message: { role: 'user', content: 'Another Claude session sent a message. <agent-message from="rrrr0001">The report follows: Seven plums.</agent-message>' } }]);
  own.setAgent('rrrr0001', meta, sub);
  own.processEnded(ago(19));
  own.takeChanges();
  assert.deepEqual(own.recovered(), []);
});

test('a notification result with the hand-back wrapper reads as the report itself', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([typed('h-u1', 'Go', ago(20)),
    replied('h-a1', ago(19), [{ type: 'tool_use', id: 'toolu_hag', name: 'Agent', input: { description: 'Count the pears', prompt: 'x', run_in_background: true } }]),
    { ...toolResult('h-r1', ago(19), 'toolu_hag', { content: 'Async agent launched successfully.' }), toolUseResult: { isAsync: true, status: 'async_launched', agentId: 'hhhh0001' } },
    { type: 'user', uuid: 'h-n1', timestamp: ago(10), origin: { kind: 'task-notification' }, message: { role: 'user', content:
      '<task-notification>\n<task-id>hhhh0001</task-id>\n<tool-use-id>toolu_hag</tool-use-id>\n<status>completed</status>\n<summary>Agent "Count the pears" finished</summary>\n<result><agent-message from="hhhh0001">\n[Subagent hand-back] Two pears.\n</agent-message></result>\n</task-notification>' } }]);
  assert.deepEqual(t.items.filter((i) => i.k === 'report').map((i) => [i.id, i.text]), [['report:hhhh0001', 'Two pears.']]);
});

test('agents() and background() are built once per revision: a change here or in a helper\'s file builds them again', () => {
  const { main, subs } = loadAgents();
  const first = main.agents(), bg = main.background();
  assert.equal(main.agents(), first, 'no change: the same list');
  assert.equal(main.background(), bg);
  assert.equal(main.getAgent(first[0].id), first[0], 'getAgent reads the same list');
  const [aid, sub] = [...subs][0];
  sub.push(typed('late1', 'One more thing', '2026-11-21T11:00:00.000Z'));
  const second = main.agents();
  assert.notEqual(second, first, "a helper's new record");
  assert.equal(second.find((a) => a.id === aid)?.end, '2026-11-21T11:00:00.000Z');
  assert.notEqual(main.background(), bg);
  main.setLeftover(aid, '2026-11-21T11:00:01.000Z');
  assert.notEqual(main.agents(), second, 'a change here');
});

test("a helper's shell notified in the main file is reported changed through its link, also when the helper was read first", () => {
  const main = new Transcript({ home: HOME });
  const sub = new Transcript({ sidechain: true, home: HOME });
  sub.pushAll([
    typed('s-u1', 'Watch it', at(0)),
    replied('s-a1', at(1), [{ type: 'tool_use', id: 'toolu_ssh', name: 'Bash', input: { command: 'sleep 9', description: 'Sleep', run_in_background: true } }]),
  ]);
  main.setAgent('ag01', { agentType: 'Explore', description: 'Watch', toolUseId: 'toolu_ag01' }, sub);
  main.takeChanges();
  main.push(queued('n1', 5, '<task-notification><task-id>bs1</task-id><tool-use-id>toolu_ssh</tool-use-id><status>completed</status><summary>done</summary></task-notification>', 'task-notification'));
  assert.ok(main.takeChanges().background.includes('toolu_ssh'));
  assert.equal(main.getBackground('toolu_ssh')?.status, 'completed');
  assert.equal(main.getBackground('toolu_ssh')?.agentId, 'ag01');
});
