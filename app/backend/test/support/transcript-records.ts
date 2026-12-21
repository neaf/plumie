// Helpers the transcript reducer tests share: the fixture conversations, records in the shapes the CLI writes,
// and readers built as transcripts.ts builds them (invented data only).
import path from 'node:path';
import { Tailer, SubagentWatcher } from '../../src/tail.ts';
import type { JsonRecord } from '../../src/tail.ts';
import { Transcript } from '../../src/transcript.ts';
import { findTranscript, sessionDirOf } from '../../src/transcript-files.ts';
import type { Item } from '../../src/transcript-types.ts';

export const CLAUDE = path.join(import.meta.dirname, '..', 'fixtures', 'claude');
export const HOME = '/Users/fixture';
export const ID = {
  tools: '11111111-0000-4000-8000-000000000001',
  ask: '22222222-0000-4000-8000-000000000002',
  bg: '33333333-0000-4000-8000-000000000003',
  agents: '44444444-0000-4000-8000-000000000004',
  plan: '55555555-0000-4000-8000-000000000005',
};

export function records(file: string): JsonRecord[] {
  const out: JsonRecord[] = [];
  const t = new Tailer(file, { onRecords: (r) => out.push(...r), pollMs: 0, watch: false });
  t.check();
  return out;
}

export function load(id: string): Transcript {
  const t = new Transcript({ home: HOME });
  t.pushAll(records(findTranscript(CLAUDE, id) as string));
  return t;
}

export const byId = (t: Transcript, id: string): Item => t.get(id) as Item;

export function loadAgents(): { main: Transcript; subs: Map<string, Transcript> } {
  const file = findTranscript(CLAUDE, ID.agents) as string;
  const main = load(ID.agents);
  const subs = new Map<string, Transcript>();
  const w = new SubagentWatcher(sessionDirOf(file), {
    onAgent: (aid, f) => {
      const sub = new Transcript({ sidechain: true, home: HOME });
      sub.pushAll(records(f));
      subs.set(aid, sub);
      main.setAgent(aid, undefined, sub);
    },
    onMeta: (aid, meta) => main.setAgent(aid, meta),
  }, { pollMs: 0, watch: false });
  w.scan();
  return { main, subs };
}

// The shapes a live session writes (made-up content): an Agent launched async, its hand-back and its
// task notification queued during the turn as `attachment` records, background task ids from results.
export const at = (s: number) => `2026-11-21T10:00:${String(s).padStart(2, '0')}.000Z`;
export const queued = (uuid: string, s: number, prompt: string, kind: string): JsonRecord => ({
  type: 'attachment', uuid, timestamp: at(s),
  attachment: { type: 'queued_command', prompt, commandMode: kind === 'peer' ? 'prompt' : 'task-notification', origin: { kind } },
});
export const result = (uuid: string, tid: string, tur: JsonRecord): JsonRecord => ({
  type: 'user', uuid, timestamp: at(2), toolUseResult: tur,
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tid, content: 'ok' }] },
});

export function liveShapes(): Transcript {
  const t = new Transcript({ home: HOME });
  t.pushAll([
    { type: 'user', uuid: 'l-u1', timestamp: at(0), message: { role: 'user', content: 'Start the helpers' } },
    { type: 'assistant', uuid: 'l-a1', timestamp: at(1), message: { id: 'm1', content: [
      { type: 'tool_use', id: 'toolu_la1', name: 'Agent', input: { description: 'For review: Draft the notes', subagent_type: 'Explore' } },
      { type: 'tool_use', id: 'toolu_la2', name: 'Agent', input: { description: 'Count files', subagent_type: 'Explore' } },
      { type: 'tool_use', id: 'toolu_lsh', name: 'Bash', input: { command: 'sleep 120', description: 'Sleep', run_in_background: true } },
      { type: 'tool_use', id: 'toolu_lmon', name: 'Monitor', input: { command: 'tail -f x.log', description: 'Watch the log', timeout_ms: 60000 } },
    ] } },
    result('l-r1', 'toolu_la1', { status: 'async_launched', agentId: 'abc001', description: 'd', prompt: 'p', outputFile: '/tmp/o' }),
    result('l-r2', 'toolu_la2', { status: 'async_launched', agentId: 'abc002', description: 'd', prompt: 'p', outputFile: '/tmp/o' }),
    result('l-r3', 'toolu_lsh', { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'bsh01' }),
    result('l-r4', 'toolu_lmon', { taskId: 'bmon1', timeoutMs: 60000 }),
  ]);
  t.setAgent('abc001', { agentType: 'Explore', description: 'For review: Draft the notes', toolUseId: 'toolu_la1', finished: false });
  t.setAgent('abc002', { agentType: 'Explore', description: 'Count files', toolUseId: 'toolu_la2' });
  return t;
}

// The main turn by the transcript alone (a session another process drives). Made-up records.
export const NOW = Date.parse('2026-11-23T12:00:00.000Z');
export const QUIET = 30 * 60_000;
export const ago = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();
export const typed = (uuid: string, text: string, ts: string): JsonRecord => ({ type: 'user', uuid, timestamp: ts, message: { role: 'user', content: text } });
export const replied = (uuid: string, ts: string, content: unknown[]): JsonRecord => ({ type: 'assistant', uuid, timestamp: ts, message: { role: 'assistant', content } });
export const toolResult = (uuid: string, ts: string, tid: string, extra: object = {}): JsonRecord => ({ type: 'user', uuid, timestamp: ts, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tid, content: 'ok', ...extra }] } });
export const bashUse = (id: string) => ({ type: 'tool_use', id, name: 'Bash', input: { command: 'ls' } });

export const askUse = (id: string) => ({ type: 'tool_use', id, name: 'AskUserQuestion', input: { questions: [
  { question: 'Which layout?', header: 'Layout', multiSelect: false, options: [{ label: 'Two columns (Recommended)', description: 'Side by side' }, { label: 'One column', description: '' }] },
] } });

// Shells and monitors a subagent started live in its own file (claude-rail fixture).
export function loadRail(): Transcript {
  const claude = path.join(import.meta.dirname, '..', 'fixtures', 'claude-rail');
  const file = findTranscript(claude, '66666666-0000-4000-8000-000000000006') as string;
  const main = new Transcript({ home: HOME });
  main.pushAll(records(file));
  const w = new SubagentWatcher(sessionDirOf(file), {
    onAgent: (aid, f) => {
      const sub = new Transcript({ sidechain: true, home: HOME });
      sub.pushAll(records(f));
      main.setAgent(aid, undefined, sub);
    },
    onMeta: (aid, meta) => main.setAgent(aid, meta),
  }, { pollMs: 0, watch: false });
  w.scan();
  return main;
}

// Facts settled 2026-11-24 (docs/Claude Code transcripts.md), in the shapes real files hold (made-up content).
export const SID = '77777777-0000-4000-8000-000000000007';
export const stopHooks = (uuid: string, ts: string, entrypoint = 'sdk-cli'): JsonRecord => ({
  type: 'system', subtype: 'stop_hook_summary', uuid, timestamp: ts, isSidechain: false, entrypoint, sessionId: SID, session_id: SID,
  hookCount: 0, hookInfos: [], hookErrors: [], preventedContinuation: false, stopReason: '', hasOutput: false, level: 'suggestion', hookAdditionalContext: [], toolUseID: 'stop-1',
});
export const turnDuration = (uuid: string, ts: string, ms: number): JsonRecord => ({
  type: 'system', subtype: 'turn_duration', uuid, timestamp: ts, isSidechain: false, entrypoint: 'cli', sessionId: SID,
  durationMs: ms, messageCount: 4, pendingBackgroundAgentCount: 0, isMeta: false,
});

// Live run TE-1 (docs/Claude Code transcripts.md, "Turn ends"; CLI 2.1.330): an SDK-driven turn with no Stop hook
// writes no turn-end record at all. These are the records of one such turn, in order, with made-up content.
export const sdkTurn = (n: string, at: (s: number) => string): JsonRecord[] => [
  { type: 'queue-operation', operation: 'enqueue', timestamp: at(0), sessionId: SID, content: 'Go' },
  { type: 'queue-operation', operation: 'dequeue', timestamp: at(0), sessionId: SID },
  { ...typed(`${n}-u`, 'Go', at(0)), entrypoint: 'sdk-ts', isSidechain: false, promptId: `${n}-p`, promptSource: 'sdk' },
  { type: 'attachment', uuid: `${n}-at1`, timestamp: at(0), isSidechain: false, entrypoint: 'sdk-ts', attachment: { type: 'prompt_snapshot' } },
  { ...replied(`${n}-a`, at(30), [{ type: 'text', text: 'Done.' }]), entrypoint: 'sdk-ts', isSidechain: false },
  { type: 'attachment', uuid: `${n}-at2`, timestamp: at(30), isSidechain: false, entrypoint: 'sdk-ts', attachment: { type: 'prompt_snapshot' } },
  { type: 'last-prompt', sessionId: SID }, { type: 'cost-state', sessionId: SID },
];
export const sec = (base: number) => (s: number) => new Date(NOW - base * 60_000 + s * 1000).toISOString();

// docs/Claude Code transcripts.md "A subagent waiting on its own background work": the shapes of a live session
// (shape scan 2026-11-26, keys only), invented content. A background subagent starts a long shell and a waiter, ends its
// turn; the CLI marks its meta finished and notifies "waiting"; a message wakes it; the shell ends; it reports.
export function waitingAgent() {
  const sc = { isSidechain: true, agentId: 'wwww0001' };
  const note = (uuid: string, ts: string, summary: string, tuid: string | null, result: string) => ({ type: 'user', uuid, timestamp: ts, origin: { kind: 'task-notification' }, message: { role: 'user', content:
    `<task-notification>\n<task-id>wwww0001</task-id>\n${tuid ? `<tool-use-id>${tuid}</tool-use-id>\n` : ''}<output-file>/tmp/t/wwww0001.output</output-file>\n<status>completed</status>\n<summary>Agent "Run the bench" ${summary}</summary>\n<note>made up</note>\n<result>${result}</result>\n<usage><subagent_tokens>1</subagent_tokens><tool_uses>2</tool_uses><duration_ms>3</duration_ms></usage>\n</task-notification>` } });
  const main = new Transcript({ home: HOME });
  main.pushAll([typed('w-u1', 'Bench the pages', ago(60)),
    replied('w-a1', ago(59), [{ type: 'tool_use', id: 'toolu_wag', name: 'Agent', input: { description: 'Run the bench', prompt: 'x', subagent_type: 'general-purpose', run_in_background: true } }]),
    { ...toolResult('w-r1', ago(59), 'toolu_wag', { content: 'Async agent launched successfully.' }), toolUseResult: { isAsync: true, status: 'async_launched', agentId: 'wwww0001', description: 'd', prompt: 'p', outputFile: '/tmp/t/wwww0001.output' } },
    replied('w-a2', ago(58), [{ type: 'text', text: 'The bench runs in the background.' }])]);
  const sub = new Transcript({ home: HOME, sidechain: true });
  sub.pushAll([
    { ...typed('w-s0', 'Run the bench.', ago(59)), ...sc },
    { ...replied('w-s1', ago(50), [{ type: 'tool_use', id: 'toolu_wsh', name: 'Bash', input: { command: 'node bench.mjs > run.log', description: 'Run the page bench', timeout: 7200000, run_in_background: true } }]), ...sc },
    { ...toolResult('w-s2', ago(50), 'toolu_wsh', { content: 'Command running in background with ID: bw1. Output is being written to: /tmp/t/bw1.output. You will be notified.' }), ...sc },
    { ...replied('w-s3', ago(49), [{ type: 'tool_use', id: 'toolu_wmon', name: 'Monitor', input: { command: 'tail -f run.log', description: 'Bench progress', timeout_ms: 1800000 } }]), ...sc },
    { ...toolResult('w-s4', ago(49), 'toolu_wmon', { content: 'Monitor started (task mw1, expires in 30m).' }), ...sc },
    { ...replied('w-s5', ago(48), [{ type: 'text', text: 'Waiting for the bench.' }]), ...sc },
  ]);
  main.setAgent('wwww0001', { agentType: 'general-purpose', description: 'Run the bench', toolUseId: 'toolu_wag', spawnDepth: 1, requestShape: 'background', finished: true }, sub);
  return { main, sub, sc, note };
}

// Each of these failed on the reducer before it tracked a response across its records (the reset
// test pins the rebuild). The CLI writes one content block per assistant
// record; the records of one response share message.id (docs/Claude Code
// transcripts.md#assistant-records-one-block-per-record).
export const block = (uuid: string, ts: string, mid: string, b: object): JsonRecord => ({ type: 'assistant', uuid, timestamp: ts, message: { id: mid, role: 'assistant', content: [b] } });

// The records of a typed `/rename` as the CLI writes them, in three writes (docs/Claude Code transcripts.md,
// "A /rename's records"): custom-title, agent-name, then the queue, the caveat, the command and its output.
export const renameRecords = (title: string, at: string): JsonRecord[][] => [
  [{ type: 'custom-title', customTitle: title, sessionId: 's1' }],
  [{ type: 'agent-name', agentName: title, sessionId: 's1' }],
  [
    { type: 'queue-operation', operation: 'enqueue', content: `/rename ${title}`, timestamp: at, sessionId: 's1' },
    { type: 'queue-operation', operation: 'dequeue', timestamp: at, sessionId: 's1' },
    { type: 'user', uuid: 'caveat1', isMeta: true, timestamp: at, message: { role: 'user', content: '<local-command-caveat>Caveat: invented.</local-command-caveat>' } },
    { type: 'user', uuid: 'cmd1', parentUuid: 'caveat1', timestamp: at, message: { role: 'user',
      content: `<command-name>/rename</command-name>\n<command-message>rename</command-message>\n<command-args>${title}</command-args>` } },
    { type: 'system', subtype: 'local_command', uuid: 'out1', parentUuid: 'cmd1', timestamp: at, content: '<local-command-stdout>Renamed</local-command-stdout>' },
  ],
];
