// The scripted check behind docs/Agent SDK.md "Changing the permission mode" (2026-12-09): what
// Query.setPermissionMode does to a running process (during a running tool and between turns), what a start with
// permissionMode says, which modes a process takes without allowDangerouslySkipPermissions, and what the transcript
// records. Opt-in, outside check.sh: real haiku calls.
// usage: node app/backend/perf/permission-mode.mjs <repo>. Prints shapes only; deletes its own session files after,
// under ~/.claude/projects/-private-tmp-plumie-modecheck, and reads nothing else there.
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, realpathSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const [, , wt] = process.argv;
const req = createRequire(path.join(wt, 'app/backend/package.json'));
const { query } = await import(req.resolve('@anthropic-ai/claude-agent-sdk'));
const D = '/tmp/plumie-modecheck';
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
const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1);
const out = [];
const say = (s) => { out.push(`${at()} ${s}`); };
const tryCall = async (label, p) => { try { await p; say(`${label}: ok`); } catch (e) { say(`${label}: threw ${String(e?.message ?? e).slice(0, 160)}`); } };

// A: one process, no permissionMode. During a running Bash: setPermissionMode('acceptEdits'); then a second turn.
async function runA() {
  const q = queue();
  q.push(msg('Run the Bash command `sleep 5; echo finished` and then reply with the single word done.'));
  const it = query({ prompt: q, options: { model: 'haiku', cwd: D, allowedTools: ['Bash'], env: { ...process.env } } });
  let sid = null, results = 0, changed = false;
  const hard = setTimeout(() => { q.end(); it.close?.(); }, 150000);
  for await (const m of it) {
    if (m.type === 'system' && m.subtype === 'init') { sid = m.session_id; say(`A init permissionMode=${m.permissionMode}`); }
    else if (m.type === 'system' && m.subtype === 'status') say(`A status status=${m.status} permissionMode=${m.permissionMode ?? '-'}`);
    else if (m.type === 'assistant' && !changed && (m.message?.content || []).some((b) => b.type === 'tool_use' && b.name === 'Bash')) {
      changed = true; say('A Bash tool_use seen; setPermissionMode(acceptEdits)');
      await tryCall('A setPermissionMode(acceptEdits) during the tool', it.setPermissionMode('acceptEdits'));
    } else if (m.type === 'user' && Array.isArray(m.message?.content)) {
      for (const b of m.message.content) if (b.type === 'tool_result') say(`A tool_result is_error=${Boolean(b.is_error)} finished=${JSON.stringify(b.content).includes('finished')}`);
    } else if (m.type === 'result') {
      results++; say(`A result ${m.subtype}`);
      if (results === 1) {
        await tryCall('A setPermissionMode(plan) between turns', it.setPermissionMode('plan'));
        await tryCall('A setPermissionMode(bypassPermissions) without the allow flag', it.setPermissionMode('bypassPermissions'));
        await tryCall('A setPermissionMode(default) between turns', it.setPermissionMode('default'));
        q.push(msg('Reply with the single word again.'));
      } else { q.end(); it.close?.(); break; }
    }
  }
  clearTimeout(hard);
  return sid;
}

// B: resume A's session with permissionMode 'acceptEdits': what init says. No model call is needed for init?
// It comes at a turn's start, so one tiny turn.
async function runB(sid) {
  const q = queue(); q.push(msg('Reply with the single word ok.'));
  const it = query({ prompt: q, options: { model: 'haiku', cwd: D, resume: sid, permissionMode: 'acceptEdits', env: { ...process.env } } });
  const hard = setTimeout(() => { q.end(); it.close?.(); }, 90000);
  for await (const m of it) {
    if (m.type === 'system' && m.subtype === 'init') say(`B init (resumed, permissionMode: acceptEdits) permissionMode=${m.permissionMode}`);
    else if (m.type === 'result') { say(`B result ${m.subtype}`); q.end(); it.close?.(); break; }
  }
  clearTimeout(hard);
}

// C: an idle process (no model call) with allowDangerouslySkipPermissions: does it take bypassPermissions?
async function runC() {
  const q = queue();
  const it = query({ prompt: q, options: { cwd: D, allowDangerouslySkipPermissions: true, persistSession: false, env: { ...process.env } } });
  const pump = (async () => { try { for await (const m of it) if (m.type === 'system' && m.subtype === 'status') say(`C status permissionMode=${m.permissionMode ?? '-'}`); } catch {} })();
  await tryCall('C supportedModels (idle)', it.supportedModels());
  await tryCall('C setPermissionMode(bypassPermissions) with the allow flag, idle', it.setPermissionMode('bypassPermissions'));
  await tryCall('C setPermissionMode(auto), idle', it.setPermissionMode('auto'));
  await new Promise((r) => setTimeout(r, 1500));
  q.end(); it.close?.(); await pump;
}

let sid = null;
try {
  sid = await runA();
  if (sid) await runB(sid);
  await runC();
  // the transcript's mode records, in order (kinds and modes only)
  const f = sid && path.join(project, `${sid}.jsonl`);
  if (f && existsSync(f)) {
    const recs = readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const seq = recs.map((r) => r.type === 'permission-mode' ? `permission-mode:${r.permissionMode}` : r.type === 'mode' ? `mode:${r.mode}` : r.type === 'user' && !r.isMeta && typeof r.message?.content === 'string' ? `user(pm=${r.permissionMode ?? '-'})` : null).filter(Boolean);
    say(`transcript: ${seq.join(' ')}`);
  } else say('transcript: none found');
} finally {
  if (existsSync(project)) for (const n of readdirSync(project)) if (sid && n.startsWith(sid)) rmSync(path.join(project, n), { recursive: true, force: true });
}
console.log(out.join('\n'));
