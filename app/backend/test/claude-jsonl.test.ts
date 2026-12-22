// Claude Code records as claude-jsonl.ts classifies them, in the shapes docs/Claude Code
// transcripts.md records (made-up content). Assistant records hold one block each, as the CLI writes them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, agentMetaOf, fileEditOf, inputEditOf, bashEditOf, taskNotes, resultTextIn, imageIn, imageBlocks, landedBlocks, cwdOfRecords, movedContext, RESUME_TEXT } from '../src/claude-jsonl.ts';
import type { ClaudeRecord, UserRecord, AssistantRecord, ToolUse } from '../src/claude-jsonl.ts';

const ts = '2026-11-24T10:00:00.000Z';
const user = (content: unknown, extra: object = {}): UserRecord => {
  const r = classify({ type: 'user', uuid: 'u1', timestamp: ts, message: { role: 'user', content }, ...extra });
  assert.equal(r.kind, 'user');
  return r as UserRecord;
};
const bodyOf = (text: string, extra: object = {}) => user(text, extra).body;

test('interrupt markers: a stop, and a tool you turned down', () => {
  assert.deepEqual(bodyOf('[Request interrupted by user]'), { kind: 'interrupt', interrupt: 'stop' });
  assert.deepEqual(bodyOf('[Request interrupted by user for tool use]'), { kind: 'interrupt', interrupt: 'toolUse' });
  assert.deepEqual(user([{ type: 'text', text: '[Request interrupted by user for tool use]' }]).body, { kind: 'interrupt', interrupt: 'toolUse' });
  assert.deepEqual(bodyOf('Request interrupted by user'), { kind: 'prompt' }, 'only at the start, in brackets');
});

// docs/Claude Code transcripts.md#error-results: the CLI's tag around an error result is left out (invented text).
test('tool results: an error result wrapped in <tool_use_error> reads as the sentence inside', () => {
  const textOf = (content: string, isError = true) => user([{ type: 'tool_result', tool_use_id: 't1', is_error: isError, content }]).results[0].text;
  assert.equal(textOf('<tool_use_error>File has not been read yet. Read it first before writing to it.</tool_use_error>'), 'File has not been read yet. Read it first before writing to it.');
  assert.equal(textOf('<tool_use_error>line one\nline two</tool_use_error>\n'), 'line one\nline two', 'several lines, a trailing newline');
  assert.equal(textOf('<tool_use_error>x</tool_use_error>', false), '<tool_use_error>x</tool_use_error>', 'only an error result');
  assert.equal(textOf('Exit code 1 <tool_use_error>x</tool_use_error>'), 'Exit code 1 <tool_use_error>x</tool_use_error>', 'only a tag around the whole text');
});

// docs/Claude Code transcripts.md#denied-tool-calls: one user record per denied call (invented text).
test('tool results: a call auto mode blocked, or you turned down at a terminal, is a denial; a hook block or a failure is not', () => {
  const blocked = (kind: string | undefined, content: string, isError = true) => user([{ type: 'tool_result', tool_use_id: 't1', is_error: isError, content }], kind ? { toolDenialKind: kind } : {}).results[0].denial;
  assert.equal(blocked('automode-blocked', 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: invented.'), 'auto');
  assert.equal(blocked(undefined, 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: invented.'), 'auto', 'by its prefix alone');
  assert.equal(blocked('user-rejected', "The user doesn't want to proceed with this tool use."), 'you');
  assert.equal(blocked('permission-rule', '<tool_use_error>PreToolUse:Bash hook error: invented</tool_use_error>'), null, 'a hook or rule block');
  assert.equal(blocked(undefined, 'Exit code 1'), null, 'a plain failure');
  assert.equal(blocked('automode-blocked', 'ok', false), null, 'only an error result');
});

test('tool results: error text an interrupt or a resume wrote is cut short; others are not', () => {
  const r = user([
    { type: 'tool_result', tool_use_id: 't1', is_error: true, content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] },
    { type: 'tool_result', tool_use_id: 't2', is_error: true, content: '[Tool call interrupted]' },
    { type: 'tool_result', tool_use_id: 't3', is_error: true, content: 'Exit code 1' },
    { type: 'tool_result', tool_use_id: 't4', content: '[Request interrupted by user]' },
  ]);
  assert.deepEqual(r.results.map((x) => [x.toolUseId, x.isError, x.cutShort, x.index]), [['t1', true, true, 0], ['t2', true, true, 1], ['t3', true, false, 2], ['t4', false, false, 3]]);
  assert.deepEqual(r.body, { kind: 'results' });
});

// The shape a shape-only scan found (2026-11-27): the fields sit on the user record, beside an error
// tool_result; `toolDenialUnanswered` is a string (`stream-closed`), toolUseResult a string.
test('a permission request nobody answered: toolDenialUnanswered, or the error text alone', () => {
  const aborted = {
    type: 'tool_result', tool_use_id: 'toolu_p1', is_error: true,
    content: 'Tool permission request failed: AbortError: Tool permission stream closed before response received',
  };
  const fields = {
    toolDenialKind: 'permission-rule', toolDenialUnanswered: 'stream-closed', toolUseResult: 'Error: invented',
    permissionDecision: { decision: 'reject', source: 'config', reasonType: 'other', ruleSource: 'mcpServerPolicy', reasonCode: 'invented' },
  };
  const r = user([aborted], fields);
  assert.equal(r.unanswered, 'stream-closed');
  assert.deepEqual(r.results.map((x) => [x.isError, x.cutShort]), [[true, false]], 'an error result, not an interrupt');
  assert.deepEqual(r.body, { kind: 'results' });
  assert.equal(user([aborted]).unanswered, 'unknown', 'the text alone');
  assert.equal(user([{ ...aborted, is_error: false }], fields).unanswered, '', 'only beside an error result');
  assert.equal(user([{ type: 'tool_result', tool_use_id: 't2', is_error: true, content: 'Permission denied' }], { toolDenialKind: 'user-rejected' }).unanswered, '', 'a denial you gave is answered');
  assert.equal(user('Tool permission request failed: a prompt that says so').unanswered, '');
});

test('user text prefixes', () => {
  assert.deepEqual(bodyOf('<command-name>/review</command-name>\n<command-args>the changelog</command-args>'), { kind: 'command', text: '/review the changelog' });
  assert.deepEqual(bodyOf('<command-message>tidy</command-message>\n<command-name>/tidy</command-name>\n<command-args>the notes</command-args>'), { kind: 'command', text: '/tidy the notes' }, 'a skill command, message first');
  assert.deepEqual(bodyOf('<command-message>tidy</command-message>'), { kind: 'system' }, 'no command name: not a command');
  assert.deepEqual(bodyOf('<task-notification><tool-use-id>t1</tool-use-id></task-notification>'), { kind: 'notification' });
  assert.deepEqual(bodyOf('<system-reminder>x</system-reminder>'), { kind: 'system' });
  assert.deepEqual(bodyOf('<local-command-stdout>x</local-command-stdout>'), { kind: 'system' });
  assert.deepEqual(user([{ type: 'text', text: '<note>' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }]).body, { kind: 'prompt' }, 'a `<` text with an image is a prompt');
  assert.deepEqual(bodyOf('[Image: source: /tmp/x.png]', { isMeta: true }), { kind: 'meta' });
  assert.deepEqual(bodyOf('<bash-input>ls</bash-input>'), { kind: 'bash-input', runs: [{ cmd: 'ls', out: null }], rest: '', then: null, context: false }, 'a querying send: a turn');
  assert.equal((bodyOf('<bash-input>ls</bash-input>', { queueTranscriptOnly: true }) as { context?: boolean }).context, true, 'a shouldQuery: false send: context');
  assert.deepEqual(bodyOf('<bash-stdout>a</bash-stdout><bash-stderr></bash-stderr>'), { kind: 'bash-output', out: { out: 'a', err: '', cut: false, exit: null } });
  assert.deepEqual(bodyOf('Tidy the notes.'), { kind: 'prompt' });
});

test('reports: the agent-message body after "The report follows:", indent taken off', () => {
  assert.deepEqual(bodyOf('Another Claude session sent a message.\n<agent-message from="aaaa0004">\nThe report follows:\n  # Notes\n    - nested\n</agent-message>\ntrailer', { isMeta: true }),
    { kind: 'report', agent: 'aaaa0004', text: '# Notes\n  - nested\n' });
  assert.deepEqual(bodyOf('<agent-message from="abc001">\nHello.\n</agent-message>'), { kind: 'report', agent: 'abc001', text: 'Hello.\n' });
});

// docs/Claude Code transcripts.md, "Messages between sessions" (invented values): no tag, no framing and no
// paragraph for Claude reach the report's text.
test('reports: the wrapper and the paragraphs for Claude are left out', () => {
  const tail = '\n\nThat "other Claude session" is an agent you started; made-up note for Claude.';
  assert.deepEqual(bodyOf(`Another Claude session sent a message:\n<agent-message from="aaaa0005">\n[Subagent hand-back] Seven plums, all ripe.\n</agent-message>${tail}`, { isMeta: true }),
    { kind: 'report', agent: 'aaaa0005', text: 'Seven plums, all ripe.\n' });
  assert.deepEqual(bodyOf('Another Claude session sent a message.\n<agent-message from="aaaa0006">\n[SYSTEM NOTIFICATION: made-up note for Claude.]\n\nTwo pears.\n\nThis came from another Claude session, made up.\n</agent-message>', { isMeta: true }),
    { kind: 'report', agent: 'aaaa0006', text: 'Two pears.' });
});

// docs/Claude Code transcripts.md, "Messages between sessions": the shape seen in a scripted check of two throwaway
// sessions (invented values). The record's `origin` names the sender and holds the body; the tag is read without it.
test('a message from another session: its sender and text, no envelope and no paragraph for Claude', () => {
  const text = 'Another Claude session sent a message:\n<cross-session-message from="uds:/tmp/made-up/101.sock" from-name="writer-x" from-mode="prompting">\nWhat colour is the banner?\n</cross-session-message>\n\nThis came from another Claude session — not typed by your user. Made-up rest.';
  const meta = { isMeta: true, promptSource: 'system', turnOrigin: 'peer' };
  assert.deepEqual(bodyOf(text, { ...meta, origin: { kind: 'peer', from: 'uds:/tmp/made-up/101.sock', name: 'writer-x', fromMode: 'prompting', body: 'What colour is the banner?' } }),
    { kind: 'peer', from: 'uds:/tmp/made-up/101.sock', name: 'writer-x', session: '', text: 'What colour is the banner?' });
  assert.deepEqual(bodyOf(text.replace('from-mode', 'from-session="local_made-up" from-mode'), meta),
    { kind: 'peer', from: 'uds:/tmp/made-up/101.sock', name: 'writer-x', session: 'local_made-up', text: 'What colour is the banner?' }, 'no origin: from the tag');
  assert.equal(bodyOf('Tell me about <cross-session-message> tags.').kind, 'prompt', 'a prompt that names the tag');
  const q = classify({ type: 'attachment', uuid: 'a1', timestamp: ts, attachment: { type: 'queued_command', commandMode: 'prompt', prompt: text } });
  assert.equal(q.kind === 'queued' && q.user?.body.kind, 'peer', 'taken in by a running turn');
});

test('task notifications: ids, status, summary and result; a monitor event has no tool-use id', () => {
  assert.deepEqual(taskNotes('<task-notification>\n<task-id>b1</task-id>\n<tool-use-id>t1</tool-use-id>\n<status>killed</status>\n<summary>Stopped</summary>\n</task-notification>'
    + '<task-notification><task-id>m1</task-id><summary>Monitor event</summary><event>tick</event></task-notification>'
    + '<task-notification><task-id>a1</task-id><status>completed</status><result>Done.\n</result></task-notification>'), [
    { taskId: 'b1', toolUseId: 't1', status: 'killed', summary: 'Stopped', result: null, event: null, outputFile: null, waiting: false },
    { taskId: 'm1', toolUseId: null, status: null, summary: 'Monitor event', result: null, event: 'tick', outputFile: null, waiting: false },
    { taskId: 'a1', toolUseId: null, status: 'completed', summary: null, result: 'Done.\n', event: null, outputFile: null, waiting: false },
  ]);
  assert.equal(user('<task-notification><task-id>b1</task-id></task-notification>').notes.length, 1);
  assert.equal(user('<bash-input>echo "<task-notification><task-id>x</task-id></task-notification>"</bash-input>').notes.length, 0, 'not inside a ! command');
});

test('task notifications come only from a notification\'s own record, never from text you typed, a command or a peer', () => {
  const note = '<task-notification><task-id>b1</task-id><tool-use-id>t1</tool-use-id><status>killed</status><summary>Stopped</summary></task-notification>';
  assert.equal(user(`Why did this end?\n${note}`).notes.length, 0, 'a prompt that quotes one');
  assert.equal(user(`<command-name>/explain</command-name>\n<command-args>${note}</command-args>`).notes.length, 0, 'a command argument');
  const peer = `<cross-session-message from="uds:/tmp/made-up/7.sock" from-name="writer-y">${note}</cross-session-message>`;
  assert.equal(user(peer, { isMeta: true, promptSource: 'system', turnOrigin: 'peer' }).notes.length, 0, 'a peer message');
  assert.equal(user(note).notes.length, 1, 'its own record');
  const q = classify({ type: 'attachment', uuid: 'a1', timestamp: ts, attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: note } });
  assert.equal(q.kind === 'queued' && q.user?.notes.length, 1, 'queued during a turn');
});

test('a task notification\'s summary with `<` and a result that quotes the closing tags are read whole', () => {
  const [n] = taskNotes('<task-notification>\n<task-id>a1</task-id>\n<tool-use-id>t1</tool-use-id>\n<status>completed</status>\n'
    + '<summary>Agent "Check a < b" finished</summary>\n<result>The log said </result> and </task-notification> in its middle.</result>\n<usage>1</usage>\n</task-notification>');
  assert.equal(n.summary, 'Agent "Check a < b" finished');
  assert.equal(n.result, 'The log said </result> and </task-notification> in its middle.');
  const two = taskNotes('<task-notification><task-id>a</task-id><summary>x</summary></task-notification>\n<task-notification><task-id>b</task-id></task-notification>');
  assert.deepEqual(two.map((x) => x.taskId), ['a', 'b'], 'two in one record');
  const after = taskNotes('<task-notification><task-id>c</task-id></task-notification>\nRead the output file to see it.');
  assert.deepEqual(after.map((x) => x.taskId), ['c'], 'text after the closing tag');
});

// docs/Claude Code transcripts.md "A subagent waiting on its own background work" (shape scan 2026-11-26, invented text)
test('a subagent waiting on its own background work: a completed notification that is not its end; a shell result names its task id', () => {
  const [w] = taskNotes('<task-notification>\n<task-id>a1b2c3</task-id>\n<tool-use-id>t9</tool-use-id>\n<output-file>/tmp/t/a1b2c3.output</output-file>\n<status>completed</status>\n'
    + '<summary>Agent "Run the bench" is waiting on its own background work</summary>\n<note>made up</note>\n<result>The bench runs.</result>\n<usage><duration_ms>1</duration_ms></usage>\n</task-notification>');
  assert.deepEqual([w.status, w.waiting, w.result], ['completed', true, 'The bench runs.']);
  const [f] = taskNotes('<task-notification><task-id>a1b2c3</task-id><status>completed</status><summary>Agent "Run the bench" finished</summary></task-notification>');
  assert.equal(f.waiting, false);
  const id = (text: string, isError = false) => user([{ type: 'tool_result', tool_use_id: 't1', content: text, is_error: isError }]).results[0].taskId;
  assert.equal(id('Command running in background with ID: bx7k2. Output is being written to: /tmp/t/bx7k2.output. You will be notified.'), 'bx7k2');
  assert.equal(id('Monitor started (task m4q9z, expires in 30m unless the source ends first).'), 'm4q9z');
  assert.equal(id('Command was moved to the background (ID: b3) so that a message can reach you.'), 'b3');
  assert.equal(id('Command running in background with ID: bx7k2.', true), '', 'not an error');
  assert.equal(id('total 8'), '');
});

test('background output (docs/Claude Code transcripts.md#background-output): the file a shell result names, an end notification\'s, a monitor event\'s lines', () => {
  const res = (text: string) => user([{ type: 'tool_result', tool_use_id: 't1', content: text }]).results[0].outputFile;
  assert.equal(res('Command running in background with ID: b1x2y3z4w. Output is being written to: /private/tmp/claude-501/-tmp-demo/s1/tasks/b1x2y3z4w.output You will be notified when it completes.'),
    '/private/tmp/claude-501/-tmp-demo/s1/tasks/b1x2y3z4w.output');
  assert.equal(res('Command was manually backgrounded by user with ID: b2. Output is being written to: /tmp/claude-501/x/tasks/b2.output'), '/tmp/claude-501/x/tasks/b2.output');
  assert.equal(res('Command was moved to the background (ID: b3) so that a message that arrived while it was running can reach you; it was not interrupted. Output is being written to: /tmp/t/b3.output\nYou will be notified.'), '/tmp/t/b3.output');
  assert.equal(res('Monitor started (task m1, expires in 30m unless the source ends first).'), '', 'a monitor result names no file');
  assert.equal(res('Output is being written to: relative/b4.output'), '', 'only an absolute path');
  const [end] = taskNotes('<task-notification>\n<task-id>b1</task-id>\n<tool-use-id>t1</tool-use-id>\n<output-file>/tmp/t/b1.output</output-file>\n<status>completed</status>\n<summary>Background command "x" completed (exit code 0)</summary>\n</task-notification>');
  assert.equal(end.outputFile, '/tmp/t/b1.output');
  const [ev] = taskNotes('<task-notification>\n<task-id>m1</task-id>\n<summary>Monitor event: "Watch the log"</summary>\n<event>line one\nline two</event>\n</task-notification>');
  assert.equal(ev.event, 'line one\nline two');
});

test('toolUseResult: background task ids, an async Agent, edits and shell edits', () => {
  const res = (tur: object) => user([{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }], { toolUseResult: tur, cwd: '/Users/fixture/dev/demo' }).toolUse;
  assert.deepEqual([res({ backgroundTaskId: 'b1' })?.taskId, res({ backgroundTaskId: 'b1' })?.backgroundTaskId], ['b1', 'b1']);
  assert.equal(res({ taskId: 'm1' })?.taskId, 'm1');
  assert.deepEqual([res({ status: 'async_launched', agentId: 'a1' })?.asyncLaunched, res({ status: 'async_launched', agentId: 'a1' })?.taskId], [true, 'a1']);
  assert.equal(res({ agentId: 'a1' })?.taskId, '', 'an agent id is a task id only for an async launch');
  // docs/Claude Code transcripts.md#a-subagent-resumed-by-sendmessage (invented values)
  const resume = res({ success: true, message: 'Resuming agent a1 in the background.', resumedAgentId: 'a1', revivedAgentId: 'a1', pin: { id: 'a1', name: 'n', ref: 'r' } });
  assert.deepEqual([resume?.resumedAgentId, resume?.taskId, resume?.asyncLaunched], ['a1', '', false], 'a SendMessage that resumed a subagent');
  assert.equal(res({ success: true, message: 'Message sent.' })?.resumedAgentId, '');
  assert.equal(res({ stdout: '', interrupted: true })?.interrupted, true);
  assert.deepEqual(res({ filePath: '/Users/fixture/a.md', structuredPatch: [{ oldStart: 3, newStart: 3, lines: [' a', '-b', '+c'] }] })?.edit,
    { filePath: '/Users/fixture/a.md', created: false, hunks: [{ oldStart: 3, newStart: 3, lines: [' a', '-b', '+c'] }] });
  assert.deepEqual(res({ bashEditDiff: { files: [{ filePath: 'notes.md', hunks: [], created: true }], moreFiles: 2, changedFiles: ['.stamp', '/abs/x'] } })?.bashEdit,
    { files: [{ filePath: '/Users/fixture/dev/demo/notes.md', created: true, hunks: [] }], changedFiles: ['/Users/fixture/dev/demo/.stamp', '/abs/x'], moreFiles: 2 });
  assert.equal(user('text', { toolUseResult: { backgroundTaskId: 'b1' } }).toolUse, null, 'no tool_result: nothing');
});

test('fileEditOf: a Write that creates a file becomes one hunk of its content', () => {
  assert.deepEqual(fileEditOf({ type: 'create', filePath: '/x/CHANGELOG.md', content: '# Log\n\n- one\n', structuredPatch: [] }),
    { filePath: '/x/CHANGELOG.md', created: true, hunks: [{ oldStart: 0, newStart: 1, lines: ['+# Log', '+', '+- one'] }] });
  assert.equal(fileEditOf({ stdout: '' }), null);
  assert.deepEqual(bashEditOf({ files: [], moreFiles: 0, unavailable: true }, '/x'), { files: [], changedFiles: [], moreFiles: 0 });
});

test('assistant: one block per record, the records of one response share message.id', () => {
  const rec = (uuid: string, block: object) => classify({ type: 'assistant', uuid, timestamp: ts, requestedModel: 'm', message: { id: 'msg_1', role: 'assistant', content: [block] } }) as AssistantRecord;
  const think = rec('a1', { type: 'thinking', thinking: '' });
  const text = rec('a2', { type: 'text', text: 'One question.' });
  const ask = rec('a3', { type: 'tool_use', id: 'toolu_q', name: 'AskUserQuestion', input: { questions: [{ question: 'Which?', header: 'H', multiSelect: true, options: [{ label: 'A', description: 'a' }] }] } });
  assert.deepEqual([think.kind, think.messageId, think.blocks], ['assistant', 'msg_1', [{ type: 'other', index: 0, blockType: 'thinking' }]]);
  assert.deepEqual(text.blocks, [{ type: 'text', index: 0, text: 'One question.' }]);
  assert.deepEqual((ask.blocks[0] as ToolUse).questions, [{ q: 'Which?', header: 'H', multi: true, opts: [['A', 'a']] }]);
  assert.equal(think.requestedModel, 'm');
  const bash = rec('a4', { type: 'tool_use', id: 'toolu_b', name: 'Bash', input: { command: 'make', description: 'Build', run_in_background: true, timeout: 600000 } }).blocks[0] as ToolUse;
  assert.deepEqual([bash.background, bash.command, bash.description, bash.timeout], [true, 'make', 'Build', 600000]);
  assert.equal((classify({ type: 'assistant', uuid: 'a5', message: { content: [] } }) as AssistantRecord).messageId, '', 'no id: the reducer keys it by record');
  assert.deepEqual(landedBlocks({ type: 'assistant', message: { id: 'msg_1', content: [{ type: 'text', text: 'x' }] } }), { messageId: 'msg_1', types: ['text'] });
  assert.equal(landedBlocks({ type: 'assistant', isSidechain: true, message: { id: 'msg_1', content: [] } }), null, "a subagent's");
});

test('records: titles (an empty custom-title is a removal), modes, PRs, turn ends, sidechain, others', () => {
  const k = (d: object): ClaudeRecord => classify(d as Record<string, unknown>);
  assert.deepEqual(k({ type: 'custom-title', customTitle: '' }), { uuid: '', ts: null, sidechain: false, kind: 'custom-title', title: '' });
  assert.equal((k({ type: 'ai-title', aiTitle: 'Notes' }) as { title: string }).title, 'Notes');
  assert.equal((k({ type: 'permission-mode', permissionMode: 'plan' }) as { mode: string }).mode, 'plan');
  assert.equal((k({ type: 'pr-link', prNumber: 102 }) as { pr: unknown }).pr, 102);
  assert.deepEqual(k({ type: 'system', subtype: 'turn_duration', durationMs: 5000, isSidechain: true }), { uuid: '', ts: null, sidechain: true, kind: 'turn-end', by: 'turn_duration', durationMs: 5000 });
  assert.equal((k({ type: 'system', subtype: 'stop_hook_summary' }) as { durationMs: unknown }).durationMs, null);
  for (const type of ['mode', 'queue-operation', 'last-prompt', 'file-history-snapshot']) assert.equal(k({ type }).kind, 'other', type);
  assert.equal(k({ type: 'system', subtype: 'away_summary' }).kind, 'other');
});

test('queued_command attachments: a typed message, a notification, a hand-back; others open a turn only', () => {
  const q = (prompt: unknown, commandMode: string) => classify({ type: 'attachment', uuid: 'q1', timestamp: ts, attachment: { type: 'queued_command', prompt, commandMode } });
  const typed = q('and this', 'prompt');
  assert.equal(typed.kind, 'queued');
  assert.deepEqual(typed.kind === 'queued' && typed.user && [typed.user.text, typed.user.body], ['and this', { kind: 'prompt' }]);
  const img = q([{ type: 'text', text: 'Look' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }], 'prompt');
  assert.deepEqual(img.kind === 'queued' && img.user?.images, [{ index: 1, mediaType: 'image/png', data: 'AAAA' }]);
  const note = q('<task-notification><task-id>b1</task-id><tool-use-id>t1</tool-use-id></task-notification>', 'task-notification');
  assert.deepEqual(note.kind === 'queued' && note.user?.body, { kind: 'notification' });
  const other = q('<system-reminder>x</system-reminder>', 'task-notification');
  assert.deepEqual([other.kind, other.kind === 'queued' && other.user], ['queued', null]);
  assert.equal(q('', 'prompt').kind, 'other', 'empty');
  assert.equal(classify({ type: 'attachment', attachment: { type: 'hook_success' } }).kind, 'other');
});

test('subagent meta, and lookups in a record read again', () => {
  assert.deepEqual(agentMetaOf({ agentType: 'Explore', description: 'Find', toolUseId: 't1', spawnDepth: 2, finished: true }),
    { agentType: 'Explore', isFork: false, description: 'Find', toolUseId: 't1', model: null, spawnDepth: 2, finished: true, stoppedByUser: false });
  assert.equal(agentMetaOf({}).finished, false, 'a missing finished is not an end');
  const rec = { uuid: 'r1', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: 'out' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }] }] } };
  assert.equal(resultTextIn(rec, 't1'), 'out');
  assert.equal(resultTextIn(rec, 't2'), null);
  assert.equal(resultTextIn(undefined, 't1'), null);
  assert.deepEqual(imageIn(rec, 'r1', [0, 1]), { mediaType: 'image/png', data: 'AAAA' });
  assert.equal(imageIn(rec, 'r2', [0, 1]), null, 'another record');
  assert.equal(imageIn(rec, 'r1', [0, 0]), null, 'a text block');
  const bare = { type: 'user', message: { content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'CC' } }] } };
  assert.deepEqual(imageIn(bare, 'user@3', [0]), { mediaType: 'image/png', data: 'CC' }, 'a record with no uuid, by its type');
  assert.equal(imageIn(bare, 'attachment@3', [0]), null, 'a record of another type with no uuid');
  assert.equal(imageIn(bare, 'r1', [0]), null, 'a record with no uuid for a ref with one');
  assert.deepEqual(imageIn({ type: 'attachment', uuid: 'q1', attachment: { prompt: [{ type: 'image', source: { type: 'base64', media_type: 'image/gif', data: 'BB' } }] } }, 'q1', [0]), { mediaType: 'image/gif', data: 'BB' });
  assert.deepEqual(imageBlocks([{ type: 'image', source: { type: 'url', url: 'x' } }]), [{ index: 0, mediaType: '', data: null }]);
  assert.equal(cwdOfRecords([{ type: 'x' }, { cwd: '/a' }, { cwd: '/b' }]), '/a');
});

test('the moved context line (R3.11): Plumie\'s own, read back as "Continued in" with its folder', () => {
  const text = movedContext('~/dev/a "b"', '/Users/demo/dev/a "b"', '~/dev/gone');
  assert.match(text, /^<plumie-moved to="~\/dev\/a &quot;b&quot;">This session continues in \/Users\/demo\/dev\/a "b"\. Its folder ~\/dev\/gone no longer exists.*<\/plumie-moved>$/);
  assert.deepEqual(bodyOf(text), { kind: 'moved', to: '~/dev/a "b"' });
  assert.deepEqual(bodyOf('<synopia-other>x</synopia-other>'), { kind: 'system' });
  assert.deepEqual(bodyOf('<plumie-movedx>x</plumie-movedx>'), { kind: 'system' }, 'another tag that starts the same');
});

test('the moved line under the predecessor\'s name, in a transcript written before the rename, reads the same', () => {
  const old = '<synopia-moved to="~/dev/a &quot;b&quot;">This session continues in /Users/demo/dev/a "b". Its folder ~/dev/gone no longer exists, so work in /Users/demo/dev/a "b" from here.</synopia-moved>';
  assert.deepEqual(bodyOf(old), { kind: 'moved', to: '~/dev/a "b"' });
  assert.deepEqual(user([{ type: 'text', text: old }]).body, { kind: 'moved', to: '~/dev/a "b"' });
  assert.deepEqual(bodyOf('<synopia-moved>x</synopia-moved>'), { kind: 'moved', to: '' }, 'no folder: still the moved line');
});

test('the resume after a credential refresh (R8.2, 2026-11-26): Plumie\'s fixed text, as a prompt record or a queued one', () => {
  assert.equal(RESUME_TEXT, 'Continue: the model\'s credentials were refreshed.');
  assert.deepEqual(bodyOf(RESUME_TEXT), { kind: 'resumed' });
  assert.deepEqual(user([{ type: 'text', text: RESUME_TEXT }]).body, { kind: 'resumed' });
  const q = classify({ type: 'attachment', uuid: 'q1', timestamp: ts, attachment: { type: 'queued_command', prompt: RESUME_TEXT, commandMode: 'prompt' } });
  assert.deepEqual(q.kind === 'queued' && q.user?.body, { kind: 'resumed' });
  assert.deepEqual(bodyOf(`${RESUME_TEXT} And fix the tests.`), { kind: 'prompt' }, 'only the text alone');
});

test('inputEditOf: an Edit or Write from its input, for a subagent result with no toolUseResult', () => {
  // common first and last lines stay context; the hunk has no line numbers
  assert.deepEqual(inputEditOf('Edit', { file_path: '/Users/fixture/dev/demo.feature/src/a.ts', old_string: 'one\ntwo\nthree\n', new_string: 'one\n2\n2b\nthree\n', replace_all: false }),
    { filePath: '/Users/fixture/dev/demo.feature/src/a.ts', created: false, hunks: [{ oldStart: 0, newStart: 0, lines: [' one', '-two', '+2', '+2b', ' three'] }], unnumbered: true });
  assert.deepEqual(inputEditOf('Edit', { file_path: '/x/a', old_string: 'a', new_string: 'a\nb' })!.hunks[0].lines, [' a', '+b']);
  assert.deepEqual(inputEditOf('Write', { file_path: '/x/b.md', content: '# B\n\nbody\n' }),
    { filePath: '/x/b.md', created: false, hunks: [{ oldStart: 0, newStart: 1, lines: ['+# B', '+', '+body'] }] });
  assert.equal(inputEditOf('Read', { file_path: '/x/a' }), null);
  assert.equal(inputEditOf('Edit', { old_string: 'a', new_string: 'b' }), null);
});

test('classify: a retried request (system/api_error): the sentence the CLI shows (formatted, else message), its HTTP status, a credential error', () => {
  const r = classify({ type: 'system', subtype: 'api_error', level: 'error', source: 'request_retry', uuid: 'e1', timestamp: ts, retryInMs: 3000, retryAttempt: 4, maxRetries: 10,
    error: { message: 'Request failed.', formatted: 'The security token included in the request is expired', status: 403, connection: null, isNetworkDown: false, rateLimits: {}, noResponse: null } });
  assert.deepEqual(r, { uuid: 'e1', ts, sidechain: false, kind: 'api-error', text: 'The security token included in the request is expired', status: 403, credential: false });
  const c = classify({ type: 'system', subtype: 'api_error', error: { message: 'Failed to resolve SKY credentials.', isCloudCredentialError: true } });
  assert.deepEqual(c, { uuid: '', ts: null, sidechain: false, kind: 'api-error', text: 'Failed to resolve SKY credentials.', status: null, credential: true });
  // cut at 300 UTF-16 units, never through a surrogate pair (FR-READ-09)
  const long = classify({ type: 'system', subtype: 'api_error', error: { message: 'x'.repeat(299) + '😀 more' } });
  assert.equal((long as { text: string }).text, 'x'.repeat(299));
});
