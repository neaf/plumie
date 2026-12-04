// The scripted check behind docs/Agent SDK.md "A recovered report" (2026-12-04): a helper's report that never
// reached the main conversation, sent as `shouldQuery: false` context in the CLI's <task-notification> shape right
// before your next message. How the CLI writes it, and whether Claude reads it in that message's turn. Opt-in,
// outside check.sh: real haiku calls. usage: node app/backend/perf/recovered-report.mjs <repo>. Prints shapes only;
// deletes its own session files after, under ~/.claude/projects/-private-tmp-synopia-recovered.
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, realpathSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const [, , wt] = process.argv;
const req = createRequire(path.join(wt, 'app/backend/package.json'));
const { query } = await import(req.resolve('@anthropic-ai/claude-agent-sdk'));
const D = '/tmp/synopia-recovered';
mkdirSync(D, { recursive: true });
const project = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects', realpathSync(D).replace(/[^A-Za-z0-9]/g, '-'));

function queue() {
  const buf = []; let wake = null, done = false;
  return {
    push(m) { buf.push(m); wake?.(); wake = null; }, end() { done = true; wake?.(); wake = null; },
    async *[Symbol.asyncIterator]() { while (true) { while (buf.length) yield buf.shift(); if (done) return; await new Promise((r) => (wake = r)); } },
  };
}
const NOTE = '<task-notification>\n<task-id>a0invented</task-id>\n<tool-use-id>toolu_invented</tool-use-id>\n<status>completed</status>\n'
  + '<summary>Agent "Count the fruit" finished</summary>\n<result>The basket holds seven plums.</result>\n</task-notification>';
const quiet = { type: 'user', message: { role: 'user', content: NOTE }, parent_tool_use_id: null, uuid: randomUUID(), shouldQuery: false };
const prompt = { type: 'user', message: { role: 'user', content: 'How many plums did the helper count? Reply with the number only.' }, parent_tool_use_id: null, uuid: randomUUID() };

try {
  const q = queue(); q.push(quiet); q.push(prompt);
  const it = query({ prompt: q, options: { model: 'haiku', cwd: D, tools: [], env: { ...process.env, CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1' } } });
  let sid = null; const msgs = []; let reply = '';
  const hard = setTimeout(() => { q.end(); it.close?.(); }, 120000);
  for await (const m of it) {
    if (m.type === 'system' && m.subtype === 'init') sid = m.session_id;
    msgs.push(m.type + (m.subtype ? '/' + m.subtype : '') + (m.type === 'result' ? ` origin=${m.origin?.kind ?? '-'}` : ''));
    if (m.type === 'assistant') reply += (m.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (m.type === 'result') { q.end(); }
  }
  clearTimeout(hard);
  console.log('messages:', msgs.filter((s) => !s.startsWith('stream_event')).join(', '));
  console.log('reply mentions seven:', /\b(7|seven)\b/i.test(reply));
  const lines = readFileSync(path.join(project, `${sid}.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  for (const r of lines.filter((r) => r.type === 'user' || r.type === 'queue-operation')) {
    const c = r.message?.content;
    console.log(' ', r.type, r.operation ?? '', typeof c === 'string' ? (c === NOTE ? 'string, the note as sent' : c.includes('<task-notification>') ? 'string, holds the note' : 'string') : Array.isArray(c) ? c.map((b) => b.type).join('+') : '',
      r.queueTranscriptOnly ? 'queueTranscriptOnly' : '', r.isMeta ? 'isMeta' : '', r.promptSource ? `src=${r.promptSource}` : '', r.uuid === quiet.uuid ? 'uuid=sent' : '', r.origin?.kind ? `origin=${r.origin.kind}` : '');
  }
} finally {
  rmSync(D, { recursive: true, force: true });
  rmSync(project, { recursive: true, force: true });
}
