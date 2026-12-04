// The scripted check behind docs/Agent SDK.md "A background helper's end and the turn it owes" (2026-12-04):
// what the SDK says between a background subagent's end and the turn the CLI starts for its report, and what a
// resume says when the process was closed in that gap. Opt-in, outside check.sh: real haiku calls.
// usage: node app/backend/perf/helper-gap.mjs <repo>. Prints shapes and timings only; deletes its own session
// files after, under ~/.claude/projects/-private-tmp-synopia-helpergap, and reads nothing else there.
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, realpathSync, readFileSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const [, , wt] = process.argv;
const req = createRequire(path.join(wt, 'app/backend/package.json'));
const { query } = await import(req.resolve('@anthropic-ai/claude-agent-sdk'));
const D = '/tmp/synopia-helpergap';
mkdirSync(D, { recursive: true });
const RD = realpathSync(D);
const projects = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const project = path.join(projects, RD.replace(/[^A-Za-z0-9]/g, '-'));

function queue() {
  const buf = []; let wake = null, done = false;
  return {
    push(m) { buf.push(m); wake?.(); wake = null; }, end() { done = true; wake?.(); wake = null; },
    async *[Symbol.asyncIterator]() { while (true) { while (buf.length) yield buf.shift(); if (done) return; await new Promise((r) => (wake = r)); } },
  };
}
const msg = (text) => ({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null, uuid: randomUUID() });
const LAUNCH = 'Use the Agent tool with run_in_background set to true and subagent_type general-purpose, with this prompt: '
  + '"Run the Bash command `sleep 12`, then reply with the single word done." After you launch it, reply with the single word started. '
  + 'When its result reaches you, reply with the single word thanks.';

// One process. `closeAtNote`: close the query as soon as the subagent's task_notification comes (the handover did).
// Ends after `results` main results, or 20 s after the last message.
async function run(first, { resume = null, closeAtNote = false, results = 2 } = {}) {
  const q = queue(); q.push(first);
  const it = query({ prompt: q, options: {
    model: 'haiku', cwd: D, allowedTools: ['Bash', 'Agent', 'Task'], ...(resume ? { resume } : {}),
    env: { ...process.env, CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1' }, stderr: (s) => { out.stderr = s.slice(0, 200); },
  } });
  const t0 = Date.now(), log = [], out = { sid: null, log, error: null };
  const at = () => ((Date.now() - t0) / 1000).toFixed(1);
  let quiet = null, nResults = 0;
  // 60 s of silence ends it: the first message can take 20 s or more (the process's start, its SessionStart hooks)
  const arm = () => { clearTimeout(quiet); quiet = setTimeout(() => { q.end(); try { it.close?.(); } catch {} }, 60000); };
  arm();
  const hard = setTimeout(() => { q.end(); try { it.close?.(); } catch {} }, 150000);
  try {
    for await (const m of it) {
      arm();
      const main = m.parent_tool_use_id == null;
      if (m.type === 'system' && m.subtype === 'init') { out.sid = m.session_id; log.push(`${at()} init`); }
      else if (m.type === 'system' && m.subtype === 'session_state_changed') log.push(`${at()} state:${m.state}`);
      else if (m.type === 'system' && m.subtype === 'task_started') log.push(`${at()} task_started ${m.task_type} bg=${m.is_backgrounded}`);
      else if (m.type === 'system' && m.subtype === 'task_notification') log.push(`${at()} task_notification ${m.status} keys=${Object.keys(m).sort().join(',')}`);
      else if (m.type === 'system' && m.subtype === 'background_tasks_changed') log.push(`${at()} background_tasks_changed n=${(m.tasks || []).length}`);
      else if (m.type === 'result') { nResults++; log.push(`${at()} result ${m.subtype} queued_turn_count=${m.queued_turn_count} origin=${m.origin?.kind ?? '-'}`); }
      else if (main && (m.type === 'assistant' || m.type === 'user')) log.push(`${at()} ${m.type} ${(m.message?.content || []).map?.((b) => b.type + (b.name ? ':' + b.name : '')).join('+') ?? typeof m.message?.content}`);
      if (closeAtNote && m.type === 'system' && m.subtype === 'task_notification') { log.push(`${at()} CLOSE`); q.end(); it.close?.(); break; }
      if (nResults >= results) { clearTimeout(quiet); quiet = setTimeout(() => { q.end(); try { it.close?.(); } catch {} }, 8000); }
    }
  } catch (e) { out.error = String(e?.message || e).slice(0, 200); }
  clearTimeout(quiet); clearTimeout(hard);
  return out;
}

// The main file's records from line `from` on, as shapes: type, the queue operation or attachment kind, the
// notification's tags and status, the record's origin and prompt source.
function records(sid, from = 0) {
  const file = path.join(project, `${sid}.jsonl`);
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const tags = (t) => typeof t === 'string' ? [...new Set(t.match(/<[a-z-]+>/g) || [])].join('') + ((t.match(/<status>(\w+)<\/status>/) || [])[1] ? ` status=${t.match(/<status>(\w+)<\/status>/)[1]}` : '') : '';
  return lines.slice(from).filter((r) => ['user', 'assistant', 'queue-operation', 'attachment'].includes(r.type)).map((r) => {
    const c = r.message?.content;
    const text = typeof c === 'string' ? c : r.type === 'queue-operation' ? r.content : typeof r.attachment?.prompt === 'string' ? r.attachment.prompt : '';
    return [r.type, r.operation || r.attachment?.type || '', r.attachment?.commandMode || '', Array.isArray(c) ? c.map((b) => b.type).join('+') : typeof c === 'string' ? (text.startsWith('Another Claude session') ? 'report' : 'string') : '',
      tags(text), r.isMeta ? 'isMeta' : '', r.origin?.kind ? `origin=${r.origin.kind}` : '', r.promptSource ? `src=${r.promptSource}` : ''].filter(Boolean).join(' ');
  }).filter((s) => !/^attachment (deferred_tools_delta|mcp_instructions_delta|hook_)/.test(s));
}

try {
  // A: nothing closes: the gap between the subagent's end and the turn for its report
  const a = await run(msg(LAUNCH), { results: 2 });
  console.log('A (left running):', a.error ?? '', a.stderr ?? ''); for (const l of a.log) console.log('  ', l);
  console.log('A records:'); for (const l of records(a.sid)) console.log('  ', l);
  // B: closed at the subagent's task_notification, then resumed with a prompt
  const b = await run(msg(LAUNCH), { closeAtNote: true });
  console.log('B (closed at the notification):'); for (const l of b.log) console.log('  ', l);
  const n = records(b.sid).length;
  console.log('B records:'); for (const l of records(b.sid)) console.log('  ', l);
  const lines = readFileSync(path.join(project, `${b.sid}.jsonl`), 'utf8').split('\n').filter(Boolean).length;
  const c = await run(msg('Reply with the single word ok.'), { resume: b.sid, results: 1 });
  console.log('C (B resumed with a prompt):'); for (const l of c.log) console.log('  ', l);
  console.log('C records:'); for (const l of records(b.sid, lines)) console.log('  ', l);
  void n;
} finally {
  rmSync(D, { recursive: true, force: true });
  rmSync(project, { recursive: true, force: true });
}
