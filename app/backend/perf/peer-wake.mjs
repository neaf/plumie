// The scripted check behind docs/Agent SDK.md "Reachable by other sessions" (2026-12-09): whether a session's
// process started with no message (a prompt iterable that never yields, as session.ts `wake` does) is reachable by
// another local session's ListAgents and SendMessage, and what its pid file holds. Opt-in, outside check.sh: real
// haiku calls. usage: node app/backend/perf/peer-wake.mjs <repo>. Prints shapes only (keys, counts, yes/no); reads
// only the pid file of its own session and deletes its own session files after, under
// ~/.claude/projects/-private-tmp-plumie-wakecheck.
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, realpathSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const [, , wt] = process.argv;
const req = createRequire(path.join(wt, 'app/backend/package.json'));
const { query } = await import(req.resolve('@anthropic-ai/claude-agent-sdk'));
const D = '/tmp/plumie-wakecheck';
mkdirSync(D, { recursive: true });
const RD = realpathSync(D);
const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const project = path.join(home, 'projects', RD.replace(/[^A-Za-z0-9]/g, '-'));
const pids = path.join(home, 'sessions');

function queue() {
  const buf = []; let wake = null, done = false;
  return {
    push(m) { buf.push(m); wake?.(); wake = null; }, end() { done = true; wake?.(); wake = null; },
    async *[Symbol.asyncIterator]() { while (true) { while (buf.length) yield buf.shift(); if (done) return; await new Promise((r) => (wake = r)); } },
  };
}
const msg = (text) => ({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null, uuid: randomUUID() });
const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1);
const say = (s) => console.log(`${at()} ${s}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const base = { model: 'haiku', cwd: D, env: { ...process.env }, allowedTools: ['ListAgents', 'SendMessage'] };

// The pid file of one session id: its keys only.
function pidFileOf(sid) {
  for (const f of existsSync(pids) ? readdirSync(pids) : []) {
    if (!/^\d+\.json$/.test(f)) continue;
    try { const j = JSON.parse(readFileSync(path.join(pids, f), 'utf8')); if (j.sessionId === sid) return j; } catch {}
  }
  return null;
}

// 1. A throwaway session with one turn, then its process ends.
async function make() {
  const q = queue();
  q.push(msg('Reply with the single word ok.'));
  const it = query({ prompt: q, options: base });
  let sid = null;
  for await (const m of it) {
    if (m.type === 'system' && m.subtype === 'init') sid = m.session_id;
    if (m.type === 'result') { q.end(); break; }
  }
  it.close?.();
  return sid;
}

const P = await make();
say(`P made: ${Boolean(P)}`);
await sleep(2000);
say(`P pid file after its process ended: ${Boolean(pidFileOf(P))}`);

// 2. P resumed with no message: the prompt never yields.
const pq = queue();
const pit = query({ prompt: pq, options: { ...base, resume: P } });
const pSeen = [];
const pRead = (async () => {
  for await (const m of pit) {
    const o = m.origin ?? m.message?.origin;
    pSeen.push(`${m.type}${m.subtype ? '/' + m.subtype : ''}${o ? ` origin=${o.kind}${o.kind === 'peer' ? ` senderTaskId=${'senderTaskId' in o} keys=${Object.keys(o).sort().join('+')}` : ''}` : ''}`);
  }
})().catch(() => {});
let pf = null, waited = 0;
for (; waited < 40 && !(pf = pidFileOf(P)); waited++) await sleep(1000);
say(`P woken, no message, after ${waited} s: pid file ${pf ? 'yes' : 'no'}; keys ${pf ? Object.keys(pf).sort().join(',') : '-'}; status ${pf?.status ?? '-'}; messagingSocketPath ${pf?.messagingSocketPath ? 'set' : 'unset'}; nameSource ${pf?.nameSource ?? '-'}`);
say(`P stream so far: ${pSeen.join(' ') || '(nothing)'}`);

// 3. Another session lists the local agents and messages P: while P's process has had no message, and again
// after P had one turn in the same process.
const made = [P];
async function peer(label) {
  const before = pSeen.length;
  const W = queue();
  const name = pidFileOf(P)?.name ?? '';
  W.push(msg(`Call ListAgents once. Send the entry named ${JSON.stringify(name)} the text "ping" with SendMessage, addressed as ListAgents gives it. Then reply with the single word done.`));
  const wit = query({ prompt: W, options: base });
  for await (const m of wit) {
    if (m.type === 'system' && m.subtype === 'init') made.push(m.session_id);
    if (m.type === 'assistant') for (const b of m.message?.content ?? []) if (b.type === 'tool_use') say(`${label} tool_use ${b.name}`);
    if (m.type === 'user' && Array.isArray(m.message?.content)) for (const b of m.message.content) if (b.type === 'tool_result') {
      const t = JSON.stringify(b.content ?? '');
      const raw = Array.isArray(b.content) ? b.content.map((x) => x?.text ?? '').join('') : String(b.content ?? '');
      let shape = `text, ${raw.split('\n').length} lines`;
      try { const j = JSON.parse(raw); const list = Array.isArray(j) ? j : (Object.values(j).find(Array.isArray) ?? []); shape = `json ${Array.isArray(j) ? 'array' : 'object keys ' + Object.keys(j).sort().join(',')}; ${list.length} entries; entry keys ${[...new Set(list.flatMap((e) => Object.keys(e ?? {})))].sort().join(',')}`; } catch {}
      const pidNow = pidFileOf(P);
      say(`${label} ${shape}; is_error=${Boolean(b.is_error)}; has P's id ${t.includes(P)} (8-char prefix ${t.includes(P.slice(0, 8))}); P's pid ${pidNow ? t.includes(String(pidNow.pid)) : '-'}; P's pid-file name ${pidNow?.name ? t.includes(pidNow.name) : '-'}`);
    }
    if (m.type === 'result') { W.end(); break; }
  }
  wit.close?.();
  await sleep(15000);
  say(`${label}: P's stream since: ${pSeen.slice(before).join(' ') || '(nothing)'}`);
}
await peer('W1 (P woken, no message)');
pq.push(msg('Reply with the single word ok.'));
for (let i = 0; i < 60 && !pSeen.some((x) => x.startsWith('result')); i++) await sleep(1000);
const pf2 = pidFileOf(P);
say(`P after one turn: status ${pf2?.status ?? '-'}; same socket ${pf2?.messagingSocketPath === pf?.messagingSocketPath}`);
await peer('W2 (P after a turn)');
pq.end(); pit.close?.();
await pRead;

for (const sid of made) if (sid) { rmSync(path.join(project, `${sid}.jsonl`), { force: true }); rmSync(path.join(project, sid), { recursive: true, force: true }); }
say('cleaned');
process.exit(0);
