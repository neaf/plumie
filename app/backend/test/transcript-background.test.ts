import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { JsonRecord } from '../src/tail.ts';
import { Transcript } from '../src/transcript.ts';
import { findTranscript } from '../src/transcript-files.ts';
import { EventRing, MAX_EVENT_BYTES } from '../src/transcript-background.ts';
import { CLAUDE, HOME, ID, records, load, byId, at, queued, result, liveShapes, NOW, ago, typed, replied, toolResult, loadRail, block } from './support/transcript-records.ts';

test('background shell and monitors with task notifications', () => {
  const t = load(ID.bg);
  const bg = t.background();
  assert.deepEqual(bg.map((b) => [b.toolUseId, b.kind, b.status]), [
    ['toolu_bgsh1', 'shell', 'completed'], ['toolu_mon1', 'monitor', 'failed'], ['toolu_mon2', 'monitor', 'running'],
  ]);
  assert.deepEqual(bg[0], {
    toolUseId: 'toolu_bgsh1', taskId: 'bash_1', kind: 'shell', description: 'Build the demo', command: 'make demo-build',
    timeout: undefined, persistent: false, start: '2026-11-20T12:00:06.000Z',
    status: 'completed', summary: 'Build finished with 0 errors', end: '2026-11-20T12:05:00.000Z',
  });
  assert.deepEqual([bg[1].timeout, bg[1].persistent, bg[1].summary, bg[1].end], [600000, false, '', '2026-11-20T12:06:00.000Z']);
  assert.deepEqual([bg[2].persistent, bg[2].end], [true, null]);
  assert.equal(byId(t, 'toolu_mon1').verb, 'Watched');
  // notifications are not items
  assert.deepEqual(t.items.map((i) => i.k), ['you', 'tool', 'tool', 'tool', 'claude']);
});

test('background changes are reported when a notification lands', () => {
  const recs = records(findTranscript(CLAUDE, ID.bg) as string);
  const t = new Transcript({ home: HOME });
  t.pushAll(recs.slice(0, 6));
  assert.deepEqual(t.takeChanges().background, ['toolu_bgsh1', 'toolu_mon1', 'toolu_mon2']);
  t.push(recs[6]);
  assert.deepEqual(t.takeChanges().background, ['toolu_bgsh1']);
});

test('process ended: running shells, monitors and subagents started before it read as stopped', () => {
  const t = liveShapes();
  t.pushAll([queued('l-q2', 11, '<task-notification>\n<task-id>abc002</task-id>\n<tool-use-id>toolu_la2</tool-use-id>\n<status>completed</status>\n<summary>Agent done</summary>\n<result>Done.</result>\n</task-notification>', 'task-notification')]);
  t.takeChanges();
  t.processEnded(at(20));
  const ch = t.takeChanges();
  assert.deepEqual(t.background().map((b) => [b.toolUseId, b.status, b.end]), [['toolu_lsh', 'stopped', at(20)], ['toolu_lmon', 'stopped', at(20)]]);
  assert.deepEqual(t.agents().map((a) => [a.id, a.running, a.finished, a.stopped]), [['abc001', false, true, true], ['abc002', false, true, false]], 'a finished one stays finished');
  assert.equal(byId(t, 'toolu_la1').state, 'done', 'no longer "Running in the background"');
  assert.deepEqual(ch.background.sort(), ['toolu_lmon', 'toolu_lsh']);
  assert.ok(ch.agents.includes('abc001'));
  // work started after the end runs; a late notification still wins
  t.pushAll([
    { type: 'assistant', uuid: 'l-a9', timestamp: at(30), message: { id: 'm9', content: [
      { type: 'tool_use', id: 'toolu_new', name: 'Bash', input: { command: 'sleep 5', description: 'Later', run_in_background: true } }] } },
    { type: 'user', uuid: 'l-n9', timestamp: at(31), origin: { kind: 'task-notification' },
      message: { role: 'user', content: '<task-notification>\n<task-id>bsh01</task-id>\n<tool-use-id>toolu_lsh</tool-use-id>\n<status>completed</status>\n<summary>Done</summary>\n</task-notification>' } },
  ]);
  assert.equal(t.getBackground('toolu_new')!.status, 'running');
  assert.equal(t.getBackground('toolu_lsh')!.status, 'completed');
});

test('process ended: kept across a rewrite, and applied to records read after it', () => {
  const t = new Transcript({ home: HOME });
  t.processEnded(at(20));
  t.reset();
  const fresh = liveShapes();
  t.pushAll([
    { type: 'assistant', uuid: 'l-a1', timestamp: at(1), message: { id: 'm1', content: [
      { type: 'tool_use', id: 'toolu_lsh', name: 'Bash', input: { command: 'sleep 120', description: 'Sleep', run_in_background: true } }] } },
  ]);
  assert.equal(t.getBackground('toolu_lsh')!.status, 'stopped');
  assert.equal(fresh.getBackground('toolu_lsh')!.status, 'running', 'without an end it still runs');
});

test('process ended: a foreground tool left without a result reads as stopped, or failed when the process failed', () => {
  const recs: JsonRecord[] = [
    { type: 'assistant', uuid: 'f-a1', timestamp: at(1), message: { id: 'm1', content: [
      { type: 'tool_use', id: 'toolu_fg', name: 'Bash', input: { command: 'sleep 60', description: 'Wait' } },
      { type: 'tool_use', id: 'toolu_ok', name: 'Read', input: { file_path: '/tmp/a.txt' } },
      { type: 'tool_use', id: 'toolu_plan', name: 'ExitPlanMode', input: { plan: 'Do it.' } }] } },
    { type: 'user', uuid: 'f-u1', timestamp: at(2), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_ok', content: 'a' }] } },
  ];
  const closed = new Transcript({ home: HOME });
  closed.pushAll(recs);
  assert.equal(byId(closed, 'toolu_fg').state, 'running');
  closed.takeChanges();
  closed.processEnded(at(10));
  assert.equal(byId(closed, 'toolu_fg').state, 'stopped');
  assert.ok(closed.takeChanges().items.includes('toolu_fg'), 'pages get it');
  assert.equal(byId(closed, 'toolu_ok').state, 'done');
  assert.equal(byId(closed, 'toolu_plan').state, 'running', 'an unanswered plan stays "Not answered"');
  const failed = new Transcript({ home: HOME });
  failed.processEnded(at(10), true); // as after a restart: the mark comes first, then the records
  failed.reset();
  failed.pushAll(recs);
  assert.equal(byId(failed, 'toolu_fg').state, 'failed');
  // a tool started after the end runs; a result the CLI wrote for an interrupt reads as stopped
  failed.pushAll([
    { type: 'assistant', uuid: 'f-a2', timestamp: at(20), message: { id: 'm2', content: [
      { type: 'tool_use', id: 'toolu_new', name: 'Bash', input: { command: 'ls' } },
      { type: 'tool_use', id: 'toolu_int', name: 'Bash', input: { command: 'sleep 9' } }] } },
    { type: 'user', uuid: 'f-u2', timestamp: at(21), message: { role: 'user', content: [
      { type: 'tool_result', tool_use_id: 'toolu_int', is_error: true, content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] }] } },
  ]);
  assert.equal(byId(failed, 'toolu_new').state, 'running');
  assert.equal(byId(failed, 'toolu_int').state, 'stopped');
});

test("task ended: the SDK's notification ends a background shell until the JSONL's own lands", () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    { type: 'assistant', uuid: 'k-a1', timestamp: at(1), message: { id: 'm1', content: [
      { type: 'tool_use', id: 'toolu_sl', name: 'Bash', input: { command: 'sleep 300', description: 'Long sleep', run_in_background: true } }] } },
    { type: 'user', uuid: 'k-u1', timestamp: at(2), toolUseResult: { backgroundTaskId: 'bsl1' }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_sl', content: 'started' }] } },
  ]);
  assert.equal(t.getBackground('toolu_sl')!.status, 'running');
  t.takeChanges();
  t.taskEnded('toolu_sl', 'stopped', '', at(5));
  assert.deepEqual([t.getBackground('toolu_sl')!.status, t.getBackground('toolu_sl')!.end], ['stopped', at(5)]);
  assert.deepEqual(t.takeChanges().background, ['toolu_sl']);
  t.pushAll([{ type: 'user', uuid: 'k-n1', timestamp: at(9), origin: { kind: 'task-notification' },
    message: { role: 'user', content: '<task-notification>\n<task-id>bsl1</task-id>\n<tool-use-id>toolu_sl</tool-use-id>\n<status>killed</status>\n<summary>Killed</summary>\n</task-notification>' } }]);
  assert.deepEqual([t.getBackground('toolu_sl')!.status, t.getBackground('toolu_sl')!.end], ['killed', at(9)]);
});

test("subagents' shells and monitors: tagged, notified in either file, stopped with their subagent", () => {
  const t = loadRail();
  assert.deepEqual(t.background().map((b) => [b.toolUseId, b.agentId ?? null, b.kind, b.status, b.taskId]), [
    ['toolu_rsh', null, 'shell', 'running', 'bmain1'], // the main thread's own
    ['toolu_bsh1', 'bbbb0001', 'shell', 'running', 'bsub1'], // no notification, its subagent runs
    ['toolu_bmon1', 'bbbb0001', 'monitor', 'running', 'bsubm1'],
    ['toolu_bsh2', 'bbbb0001', 'shell', 'failed', 'bsub2'], // notified in the subagent's file
    ['toolu_bsh3', 'bbbb0001', 'shell', 'completed', 'bsub3'], // notified in the main file
    ['toolu_bsh4', 'bbbb0002', 'shell', 'stopped', 'bsub4'], // its subagent finished, no notification
  ]);
  const b4 = t.getBackground('toolu_bsh4');
  assert.deepEqual([b4?.summary, b4?.end], ['Ended with its subagent', '2026-11-20T13:03:50.000Z']);
  assert.equal(t.getBackground('toolu_bsh3')?.summary, 'Copied the icons');
  assert.ok(!t.items.some((i) => i.id.startsWith('toolu_bsh') || i.id.startsWith('toolu_bmon')), 'not in the main transcript');
});

test("subagents' shells and monitors: changes reported, and they end when their subagent does", () => {
  const t = loadRail();
  const first = t.takeChanges().background;
  for (const id of ['toolu_rsh', 'toolu_bsh1', 'toolu_bmon1', 'toolu_bsh4']) assert.ok(first.includes(id), id);
  assert.deepEqual(t.takeChanges().background, []);
  t.taskEnded('toolu_bmon1', 'stopped', '', '2026-11-20T13:07:00.000Z'); // the SDK's, by its tool use id
  assert.deepEqual(t.takeChanges().background, ['toolu_bmon1']);
  assert.equal(t.getBackground('toolu_bmon1')?.status, 'stopped');
  // a background subagent whose meta says finished with no notification is over (2026-12-01; until then it waited on
  // its own shell): that shell ended with it
  t.setAgent('bbbb0001', { agentType: 'general-purpose', description: 'Build image thumbnails', toolUseId: 'toolu_r1', finished: true });
  assert.ok(t.takeChanges().background.includes('toolu_bsh1'));
  assert.deepEqual([t.getAgent('bbbb0001')?.running, t.getAgent('bbbb0001')?.noReport, t.getBackground('toolu_bsh1')?.status], [false, true, 'stopped']);
  t.pushAll([{ type: 'user', uuid: 'r-k1', timestamp: '2026-11-20T13:08:00.000Z', message: { role: 'user', content: '<task-notification>\n<task-id>bbbb0001</task-id>\n<tool-use-id>toolu_r1</tool-use-id>\n<status>killed</status>\n<summary>Agent "Build image thumbnails" was stopped</summary>\n</task-notification>' } }]);
  assert.ok(t.takeChanges().background.includes('toolu_bsh1'));
  assert.deepEqual([t.getAgent('bbbb0001')?.stopped, t.getBackground('toolu_bsh1')?.status, t.getBackground('toolu_bsh1')?.summary], [true, 'stopped', 'Ended with its subagent']);
});

test('a foreground Bash moved to the background (backgroundTaskId) is a background shell from then', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    replied('f-a1', ago(5), [{ type: 'tool_use', id: 'toolu_fg', name: 'Bash', input: { command: 'npm test', description: 'Run the tests', timeout: 600000 } }]),
    { ...toolResult('f-r1', ago(4), 'toolu_fg', { content: 'Command was moved to the background with ID: bfg1.' }),
      toolUseResult: { stdout: '', stderr: '', interrupted: false, isImage: false, noOutputExpected: false, backgroundTaskId: 'bfg1', backgroundedToDeliverMessage: true } },
    replied('f-a2', ago(3), [{ type: 'tool_use', id: 'toolu_fg2', name: 'Bash', input: { command: 'ls' } }]),
    { ...toolResult('f-r2', ago(3), 'toolu_fg2'), toolUseResult: { stdout: 'a', stderr: '', interrupted: false, isImage: false, noOutputExpected: false } },
  ]);
  assert.deepEqual(t.background().map((b) => [b.toolUseId, b.taskId, b.kind, b.status, b.description, b.command]), [['toolu_fg', 'bfg1', 'shell', 'running', 'Run the tests', 'npm test']]);
  assert.equal(byId(t, 'toolu_fg').state, 'done');
  t.pushAll([{ type: 'user', uuid: 'f-n1', timestamp: ago(1), message: { role: 'user', content: '<task-notification>\n<task-id>bfg1</task-id>\n<tool-use-id>toolu_fg</tool-use-id>\n<status>completed</status>\n<summary>Tests passed</summary>\n</task-notification>' } }]);
  assert.equal(t.getBackground('toolu_fg')?.status, 'completed');
});

test('a shell or monitor started in the background runs from its result; one moved there from its tool use', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    // a permission card held the tool use 40 s before the shell started (its result)
    replied('st-a1', ago(10), [{ type: 'tool_use', id: 'toolu_stb', name: 'Bash', input: { command: 'for i in 1 2 3; do echo tick; sleep 10; done', description: 'Print a tick', run_in_background: true } }]),
    toolResult('st-r1', new Date(NOW - 10 * 60_000 + 40_000).toISOString(), 'toolu_stb', { content: 'Command running in background with ID: bst1. Output is being written to: /tmp/fixture/bst1.output' }),
    replied('st-a2', ago(9), [{ type: 'tool_use', id: 'toolu_stm', name: 'Monitor', input: { command: 'tail -f x.log', description: 'Watch it', timeout_ms: 60000 } }]),
    toolResult('st-r2', new Date(NOW - 9 * 60_000 + 5_000).toISOString(), 'toolu_stm', { content: 'Monitor started (task mst1, expires in 1m).' }),
    replied('st-a3', ago(8), [{ type: 'tool_use', id: 'toolu_stf', name: 'Bash', input: { command: 'npm test', description: 'Run the tests' } }]),
    { ...toolResult('st-r3', ago(7), 'toolu_stf', { content: 'Command was moved to the background with ID: bst2.' }),
      toolUseResult: { stdout: '', stderr: '', interrupted: false, isImage: false, noOutputExpected: false, backgroundTaskId: 'bst2', backgroundedByUser: true } },
  ]);
  assert.deepEqual(t.background().map((b) => [b.toolUseId, b.start]), [
    ['toolu_stb', new Date(NOW - 10 * 60_000 + 40_000).toISOString()],
    ['toolu_stm', new Date(NOW - 9 * 60_000 + 5_000).toISOString()],
    ['toolu_stf', ago(8)],
  ], 'started at their results; the moved one ran in the foreground from its tool use');
});

test('background_tasks_changed: a foreground Bash or Agent in the live set is background work, by task id, once; leaving it ends it', () => {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    typed('h-u1', 'Go', ago(5)),
    // one message, one block per record (parallel tool uses share its id)
    ...[
      replied('h-a1', ago(4), [{ type: 'tool_use', id: 'toolu_hb', name: 'Bash', input: { command: 'sleep 40; echo done', description: 'Wait' } }]),
      replied('h-a2', ago(4), [{ type: 'tool_use', id: 'toolu_hag', name: 'Agent', input: { description: 'Look', prompt: 'x' } }]),
      replied('h-a3', ago(4), [{ type: 'tool_use', id: 'toolu_hbg', name: 'Bash', input: { command: 'make', run_in_background: true } }]),
      replied('h-a4', ago(4), [{ type: 'tool_use', id: 'toolu_hr', name: 'Read', input: { file_path: '/tmp/x' } }]),
    ].map((r) => ({ ...r, message: { ...(r.message as object), id: 'msg_h1' } })),
  ]);
  assert.equal(byId(t, 'toolu_hb').fg, undefined, 'not before the CLI registered it as a task');
  t.taskStarted('toolu_hb', 'bhb1');
  t.taskStarted('toolu_hag', 'ahag1');
  t.taskStarted('toolu_hr', 'rx1');
  assert.deepEqual(['toolu_hb', 'toolu_hag', 'toolu_hbg', 'toolu_hr'].map((id) => byId(t, id).fg), [true, true, undefined, undefined], 'only foreground Bash and Agent can go');
  t.backgroundTasks(['bunknown'], ago(3));
  assert.equal(t.background().length, 1, 'a task id with no tool use changes nothing');
  t.takeChanges();
  t.backgroundTasks(['bhb1', 'ahag1'], ago(3));
  const ch = t.takeChanges();
  assert.ok(ch.background.includes('toolu_hb') && ch.items.includes('toolu_hb') && ch.items.includes('toolu_hag'));
  assert.deepEqual(t.background().map((b) => [b.toolUseId, b.taskId, b.status, b.command]), [['toolu_hbg', null, 'running', 'make'], ['toolu_hb', 'bhb1', 'running', 'sleep 40; echo done']]);
  assert.equal(byId(t, 'toolu_hb').fg, undefined);
  assert.equal(byId(t, 'toolu_hag').fg, undefined);
  t.backgroundTasks(['bhb1', 'ahag1'], ago(3)); // the same level again
  assert.equal(t.background().length, 2);
  // a rewrite keeps the level: the shell comes back as background work before its result is read
  t.reset();
  t.pushAll([typed('h-u1', 'Go', ago(5)), replied('h-a1', ago(4), [{ type: 'tool_use', id: 'toolu_hb', name: 'Bash', input: { command: 'sleep 40; echo done', description: 'Wait' } }])]);
  assert.deepEqual(t.background().map((b) => [b.toolUseId, b.status]), [['toolu_hb', 'running']]);
  t.pushAll([{ ...toolResult('h-r1', ago(2), 'toolu_hb', { content: 'Command was moved to the background with ID: bhb1.' }), toolUseResult: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'bhb1' } }]);
  assert.equal(t.background().length, 1, 'its result adds no second shell');
  t.backgroundTasks([], ago(1));
  assert.deepEqual([t.getBackground('toolu_hb')?.status, t.getBackground('toolu_hb')?.end], ['completed', ago(1)]);
  t.taskEnded('toolu_hb', 'stopped', '', ago(0));
  assert.equal(t.getBackground('toolu_hb')?.status, 'stopped', "the SDK's notification says how it ended");
  t.pushAll([{ type: 'user', uuid: 'h-n1', timestamp: ago(0), message: { role: 'user', content: '<task-notification>\n<task-id>bhb1</task-id>\n<tool-use-id>toolu_hb</tool-use-id>\n<status>killed</status>\n<summary>x</summary>\n</task-notification>' } }]);
  assert.equal(t.getBackground('toolu_hb')?.status, 'killed', "the JSONL's wins");
});

test("a subagent's shell under an SDK-driven CLI: no toolUseResult in its file, the task id from task_started", () => {
  const main = new Transcript({ home: HOME });
  main.pushAll([typed('g-u1', 'Go', ago(10)), replied('g-a1', ago(9), [{ type: 'tool_use', id: 'toolu_ag', name: 'Agent', input: { description: 'Sleep', prompt: 'x', run_in_background: true } }])]);
  const sub = new Transcript({ home: HOME, sidechain: true });
  sub.pushAll([
    { ...replied('g-s1', ago(8), [{ type: 'tool_use', id: 'toolu_gsh', name: 'Bash', input: { command: 'sleep 127', run_in_background: true } }]), isSidechain: true, agentId: 'gggg0001' },
    { ...toolResult('g-s2', ago(8), 'toolu_gsh', { content: 'Command running in background with ID: bg9x.' }), isSidechain: true, agentId: 'gggg0001' },
  ]);
  main.setAgent('gggg0001', { agentType: 'general-purpose', description: 'Sleep', toolUseId: 'toolu_ag' }, sub);
  main.takeChanges();
  assert.equal(main.getBackground('toolu_gsh')?.taskId, 'bg9x', 'its result text names it');
  main.taskStarted('toolu_gsh', 'bg9x');
  assert.equal(main.getBackground('toolu_gsh')?.taskId, 'bg9x');
  assert.ok(main.takeChanges().background.includes('toolu_gsh'), 'pages get it');
  main.reset(); // a rewritten file keeps what the SDK said
  main.pushAll([typed('g-u1', 'Go', ago(10))]);
  assert.equal(main.getBackground('toolu_gsh')?.taskId, 'bg9x');
});

test('monitor events: a ring that keeps the newest within its count and byte budget, numbered on', () => {
  const ring = new EventRing(3, 1000);
  for (let n = 0; n < 5; n++) ring.push(at(n), `line ${n}`);
  assert.deepEqual(ring.all().map((e) => [e.n, e.text]), [[2, 'line 2'], [3, 'line 3'], [4, 'line 4']], 'by count');
  const bytes = new EventRing(100, 10);
  bytes.push(at(0), 'aaaa');
  bytes.push(at(1), 'bbbb');
  bytes.push(at(2), 'é'.repeat(4)); // 8 bytes: over 10 with either before it
  assert.deepEqual(bytes.all().map((e) => e.n), [2], 'by bytes, counted in UTF-8');
  assert.equal(bytes.byteSize, 8);
  const big = new EventRing(100, 4);
  big.push(at(0), 'longer than the budget');
  assert.equal(big.size, 1, 'the newest stays even past the budget');
  const many = new EventRing(10, 1 << 20);
  for (let n = 0; n < 5000; n++) many.push(null, 'x');
  assert.deepEqual([many.size, many.all()[0].n, many.all().at(-1)?.n], [10, 4990, 4999]);
});

test("a monitor's events through the reducer: bounded in bytes for its whole life", () => {
  const t = liveShapes();
  const line = 'x'.repeat(4000);
  const note = (s: number) => queued(`ev${s}`, 3, `<task-notification><task-id>bmon1</task-id><summary>Monitor event: "Watch the log"</summary><event>${line} ${s}</event></task-notification>`, 'task-notification');
  const count = Math.ceil(MAX_EVENT_BYTES / 4000) + 50;
  for (let s = 0; s < count; s++) t.push(note(s));
  const events = t.outputOf('toolu_lmon')?.events ?? [];
  assert.ok(events.length < count, `${events.length} of ${count} kept`);
  assert.ok(events.reduce((n, e) => n + e.text.length, 0) <= MAX_EVENT_BYTES);
  assert.equal(events.at(-1)?.n, count - 1, 'the newest kept, numbered on');
  assert.equal(t.getBackground('toolu_lmon')?.status, 'running', 'events are not its end');
});

test('a task notification you pasted into a prompt does not end the task', () => {
  const t = liveShapes();
  t.push(typed('p1', 'What does this mean?\n<task-notification><task-id>bsh01</task-id><tool-use-id>toolu_lsh</tool-use-id><status>killed</status><summary>Stopped</summary></task-notification>', at(5)));
  assert.equal(t.getBackground('toolu_lsh')?.status, 'running');
  t.push(queued('n1', 6, '<task-notification><task-id>bsh01</task-id><tool-use-id>toolu_lsh</tool-use-id><status>killed</status><summary>Stopped</summary></task-notification>', 'task-notification'));
  assert.equal(t.getBackground('toolu_lsh')?.status, 'killed', 'its own notification does');
});
