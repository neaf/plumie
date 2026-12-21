// Generated transcripts for the budgets (test/budgets.test.ts): a long conversation of a given size, a session
// with many helpers, and many small chats. Invented, repeatable text in the records' shapes the fixtures use
// (docs/Claude Code transcripts.md); written under <claude>/projects/<folder of the cwd>/.
import fs from 'node:fs';
import path from 'node:path';

export const BUDGET_CWD = '/tmp/budget';
const START = Date.parse('2026-11-20T09:00:00.000Z');
const WORDS = ['notes', 'draft', 'list', 'order', 'colour', 'garden', 'recipe', 'shelf', 'page', 'table', 'index', 'summary',
  'check', 'step', 'plan', 'line', 'file', 'name', 'count', 'tidy', 'sort', 'merge', 'small', 'longer', 'first', 'later'];

// The same words for the same seed: a cheap repeatable stream of text.
function text(seed: number, words: number): string {
  const out: string[] = [];
  let x = seed * 2654435761 % 4294967296;
  for (let i = 0; i < words; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    out.push(WORDS[x % WORDS.length]);
  }
  return out.join(' ');
}

const folderOf = (cwd: string) => cwd.replace(/[^a-zA-Z0-9]/g, '-');
export const uuid = (n: number, tag = 'b0d9') => `${tag}${n.toString(16).padStart(4, '0')}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const ts = (s: number) => new Date(START + s * 1000).toISOString();

export function projectDir(claudeDir: string, cwd = BUDGET_CWD): string {
  const dir = path.join(claudeDir, 'projects', folderOf(cwd));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// One turn: your prompt, Claude's text, a Bash call with a long output, an edit with its patch, Claude's reply.
function turn(id: string, n: number, cwd: string): string {
  const t = n * 60, u = `${n}`;
  const out = Array.from({ length: 60 }, (_, i) => `${i + 1} ${text(n * 100 + i, 12)}`).join('\n');
  const recs = [
    { type: 'user', uuid: `u${u}`, timestamp: ts(t), isSidechain: false, cwd, sessionId: id, message: { role: 'user', content: `Please ${text(n, 14)}.` } },
    { type: 'assistant', uuid: `a${u}-1`, timestamp: ts(t + 2), sessionId: id, message: { id: `msg_${u}`, role: 'assistant', content: [{ type: 'text', text: text(n + 1, 40) }] } },
    { type: 'assistant', uuid: `a${u}-2`, timestamp: ts(t + 3), sessionId: id, message: { id: `msg_${u}`, role: 'assistant', content: [{ type: 'tool_use', id: `toolu_b${u}`, name: 'Bash', input: { command: `ls -la ${cwd}/${n % 40}`, description: `List folder ${n % 40}` } }] } },
    { type: 'user', uuid: `r${u}-1`, timestamp: ts(t + 5), sessionId: id, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu_b${u}`, content: out }] }, toolUseResult: { stdout: out, stderr: '', interrupted: false } },
    { type: 'assistant', uuid: `a${u}-3`, timestamp: ts(t + 8), sessionId: id, message: { id: `msg_${u}b`, role: 'assistant', content: [{ type: 'tool_use', id: `toolu_e${u}`, name: 'Edit', input: { file_path: `${cwd}/notes-${n % 30}.md`, old_string: text(n + 2, 6), new_string: text(n + 3, 7) } }] } },
    { type: 'user', uuid: `r${u}-2`, timestamp: ts(t + 9), sessionId: id, toolUseResult: { filePath: `${cwd}/notes-${n % 30}.md`, structuredPatch: [{ oldStart: 3, oldLines: 1, newStart: 3, newLines: 2, lines: [`-${text(n + 2, 6)}`, `+${text(n + 3, 7)}`, `+${text(n + 4, 5)}`] }] }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu_e${u}`, content: 'The file has been updated.' }] } },
    { type: 'assistant', uuid: `a${u}-4`, timestamp: ts(t + 12), sessionId: id, message: { id: `msg_${u}c`, role: 'assistant', content: [{ type: 'text', text: text(n + 5, 60) }] } },
  ];
  return recs.map((r) => JSON.stringify(r)).join('\n') + '\n';
}

// A conversation of at least `bytes`, its file's path.
export function writeLong(claudeDir: string, id: string, bytes: number, cwd = BUDGET_CWD): string {
  const file = path.join(projectDir(claudeDir, cwd), `${id}.jsonl`);
  const fd = fs.openSync(file, 'w');
  try {
    let size = 0, chunk = '';
    fs.writeSync(fd, JSON.stringify({ type: 'ai-title', aiTitle: 'A long conversation', sessionId: id }) + '\n');
    for (let n = 0; size < bytes; n++) {
      const t = turn(id, n, cwd);
      chunk += t;
      size += Buffer.byteLength(t);
      if (chunk.length > 1 << 20) { fs.writeSync(fd, chunk); chunk = ''; }
    }
    if (chunk) fs.writeSync(fd, chunk);
  } finally {
    fs.closeSync(fd);
  }
  return file;
}

// A session that started `helpers` subagents, each with its own file and meta, all finished and reported.
export function writeHelpers(claudeDir: string, id: string, helpers: number, cwd = BUDGET_CWD): string {
  const dir = projectDir(claudeDir, cwd), file = path.join(dir, `${id}.jsonl`), subs = path.join(dir, id, 'subagents');
  fs.mkdirSync(subs, { recursive: true });
  const main: object[] = [
    { type: 'user', uuid: 'h-u1', timestamp: ts(0), isSidechain: false, cwd, sessionId: id, message: { role: 'user', content: 'Check every page of the notes.' } },
  ];
  for (let i = 0; i < helpers; i++) {
    const aid = `b0d9${i.toString(16).padStart(4, '0')}`, tu = `toolu_h${i}`;
    main.push({ type: 'assistant', uuid: `h-a${i}`, timestamp: ts(1 + i), sessionId: id, message: { id: `msg_h${i}`, role: 'assistant', content: [{ type: 'tool_use', id: tu, name: 'Agent', input: { description: `Check page ${i + 1}`, subagent_type: 'Explore', prompt: text(i, 10) } }] } });
    fs.writeFileSync(path.join(subs, `agent-${aid}.meta.json`), JSON.stringify({ agentType: 'Explore', description: `Check page ${i + 1}`, toolUseId: tu, spawnDepth: 1, finished: true, model: 'haiku' }));
    fs.writeFileSync(path.join(subs, `agent-${aid}.jsonl`), [
      { type: 'user', uuid: `${aid}-u1`, timestamp: ts(1 + i), isSidechain: true, agentId: aid, sessionId: id, message: { role: 'user', content: `Check page ${i + 1}.` } },
      { type: 'assistant', uuid: `${aid}-a1`, timestamp: ts(2 + i), isSidechain: true, agentId: aid, sessionId: id, message: { role: 'assistant', content: [{ type: 'text', text: text(i + 7, 20) }] } },
    ].map((r) => JSON.stringify(r)).join('\n') + '\n');
  }
  for (let i = 0; i < helpers; i++) {
    main.push({ type: 'user', uuid: `h-r${i}`, timestamp: ts(400 + i), sessionId: id, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu_h${i}`, content: [{ type: 'text', text: text(i + 9, 20) }] }] } });
  }
  main.push({ type: 'assistant', uuid: 'h-a-end', timestamp: ts(600), sessionId: id, message: { id: 'msg_h_end', role: 'assistant', content: [{ type: 'text', text: 'Every page is checked.' }] } });
  fs.writeFileSync(file, main.map((r) => JSON.stringify(r)).join('\n') + '\n');
  return file;
}

// The main conversation grows by one message from Claude: what a flush then sends. (A finished helper's
// file is read only every few scans, transcripts.ts SLOW_SCANS, so its growth makes no flush each poll.)
export function growMain(claudeDir: string, id: string, n: number, cwd = BUDGET_CWD): void {
  fs.appendFileSync(path.join(projectDir(claudeDir, cwd), `${id}.jsonl`), JSON.stringify(
    { type: 'assistant', uuid: `h-g${n}`, timestamp: ts(700 + n), sessionId: id, message: { id: `msg_g${n}`, role: 'assistant', content: [{ type: 'text', text: text(n, 8) }] } }) + '\n');
}

// `count` short chats (two turns each, `helpers` subagents each), their ids.
export function writeChats(claudeDir: string, count: number, helpers = 0, cwd = BUDGET_CWD): string[] {
  const dir = projectDir(claudeDir, cwd), ids: string[] = [];
  for (let c = 0; c < count; c++) {
    const id = uuid(c, 'c4a7');
    ids.push(id);
    fs.writeFileSync(path.join(dir, `${id}.jsonl`), turn(id, 2 * c, cwd) + turn(id, 2 * c + 1, cwd));
    if (!helpers) continue;
    const subs = path.join(dir, id, 'subagents');
    fs.mkdirSync(subs, { recursive: true });
    for (let h = 0; h < helpers; h++) {
      const aid = `c4a7${c.toString(16).padStart(2, '0')}${h.toString(16).padStart(2, '0')}`;
      fs.writeFileSync(path.join(subs, `agent-${aid}.meta.json`), JSON.stringify({ agentType: 'Explore', description: `Look ${h}`, toolUseId: `toolu_c${c}_${h}`, spawnDepth: 1, finished: true }));
      fs.writeFileSync(path.join(subs, `agent-${aid}.jsonl`), JSON.stringify({ type: 'user', uuid: `${aid}-u1`, timestamp: ts(c), isSidechain: true, agentId: aid, sessionId: id, message: { role: 'user', content: `Look ${h}.` } }) + '\n');
    }
  }
  return ids;
}
