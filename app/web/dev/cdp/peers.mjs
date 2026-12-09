// Messages between sessions (2026-12-09), on made-up sessions: an oracle chat gets a question from a writer chat Plumie
// has, and one from a session it doesn't have, as the CLI records them (docs/Claude Code transcripts.md, "Messages
// between sessions"). Checks: each reads "Message from <name>" on its quiet card where a prompt goes, not your band,
// with no envelope, socket, framing or paragraph for Claude, and no "Report from a helper"; the known name is a link that
// shows that chat, the other is text; Claude's reply (a SendMessage to the writer's address) folds as "Sent a message to
// <name>" and expands to the text it sent, not the tool's receipt; a real helper's report still reads "Report from
// <helper>", its text clean of the hand-back wrapper. Writes peers-*.png (and, with PLUMIE_SHOTS, there too).
// usage: node peers.mjs make <claude-dir>   writes the fixture (run.sh does this first)
//        node peers.mjs <url> <state-dir> <claude-dir>
import fs from 'node:fs';
import path from 'node:path';
import { records, writeScript, shot as shotTo } from './helpers.mjs';

const O = 'e7e7e7e7-0000-4000-8000-0000000000a1'; // the oracle chat
const W = 'e8e8e8e8-0000-4000-8000-0000000000a2'; // the writer chat
const CWD = '/tmp/plumie-peers';
const SOCK = 'uds:/tmp/made-up/303.sock', OTHER = 'uds:/tmp/made-up/404.sock';
const WRITER = 'Writer: banner notes';
const { rec, you, said, tool } = records(CWD);
const FOR_CLAUDE = 'This came from another Claude session — not typed by your user. Made-up rest of the paragraph, ending in permission laundering.';
const peer = (uuid, s, from, name, body) => rec(O, {
  type: 'user', uuid, timestamp: new Date(Date.now() - 60_000 + s * 1000).toISOString(), isMeta: true, promptSource: 'system', turnOrigin: 'peer',
  origin: { kind: 'peer', from, name, fromMode: 'prompting', body },
  message: { role: 'user', content: `Another Claude session sent a message:\n<cross-session-message from="${from}" from-name="${name}" from-mode="prompting">\n${body}\n</cross-session-message>\n\n${FOR_CLAUDE}` },
});
const result = (sid, uuid, s, id, content, extra = {}) => rec(sid, { type: 'user', uuid, timestamp: new Date(Date.now() - 60_000 + s * 1000).toISOString(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] }, ...extra });

if (process.argv[2] === 'make') {
  const dir = path.join(process.argv[3], 'projects', '-tmp-plumie-peers');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${W}.jsonl`), rec(W, { type: 'custom-title', customTitle: WRITER })
    + you(W, 'w-u1', 0, 'Write the banner notes; ask the oracle what you need.') + said(W, 'w-a1', 1, 'Writing them.'));
  fs.writeFileSync(path.join(dir, `${O}.jsonl`), rec(O, { type: 'custom-title', customTitle: 'Oracle: banner notes' })
    + you(O, 'o-u1', 0, 'Answer questions about the banner notes.') + said(O, 'o-a1', 1, 'Oracle ready.')
    + peer('o-p1', 10, SOCK, WRITER, 'Which colour is the **banner**?')
    + tool(O, 'o-a2', 11, 'toolu_pm1', 'SendMessage', { to: SOCK, message: 'Teal, per the notes.\n\n- **source**: the style page', summary: 'answer the banner question' })
    + result(O, 'o-r2', 11, 'toolu_pm1', '{"success":true,"message":"made-up receipt"}', { toolUseResult: { success: true, message: 'made-up receipt', msg_id: 'm-1' } })
    + said(O, 'o-a3', 12, 'Answered the writer.')
    + peer('o-p2', 20, OTHER, 'stranger-y', 'Is the oracle up?')
    + said(O, 'o-a4', 21, 'Yes.')
    // a real helper and its report, with the hand-back wrapper and the CLI's paragraph for Claude
    + you(O, 'o-u5', 30, 'Count the pears in the notes, in the background.')
    + tool(O, 'o-a5', 31, 'toolu_hag', 'Agent', { description: 'Count the pears', prompt: 'Count them.', run_in_background: true })
    + result(O, 'o-r5', 31, 'toolu_hag', 'Async agent launched successfully.', { toolUseResult: { isAsync: true, status: 'async_launched', agentId: 'pppp0001' } })
    + said(O, 'o-a6', 32, 'Started a helper.')
    + rec(O, { type: 'user', uuid: 'o-m7', timestamp: new Date(Date.now() - 60_000 + 40_000).toISOString(), isMeta: true, promptSource: 'system', turnOrigin: 'peer', origin: { kind: 'peer', from: 'pppp0001' },
      message: { role: 'user', content: 'Another Claude session sent a message:\n<agent-message from="pppp0001">\n[Subagent hand-back] Two pears, both ripe.\n</agent-message>\n\nThat "other Claude session" is an agent you started. Made-up note for Claude.' } })
    + said(O, 'o-a8', 41, 'The helper found two pears.'));
  // the helper's own file and meta, so the report knows whose it is
  const sub = path.join(dir, O, 'subagents');
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(sub, 'agent-pppp0001.meta.json'), JSON.stringify({ agentType: 'general-purpose', description: 'Count the pears', toolUseId: 'toolu_hag', finished: true }));
  fs.writeFileSync(path.join(sub, 'agent-pppp0001.jsonl'), rec(O, { type: 'user', uuid: 'pp-u1', timestamp: new Date(Date.now() - 60_000 + 32_000).toISOString(), isSidechain: true, agentId: 'pppp0001', message: { role: 'user', content: 'Count them.' } })
    + rec(O, { type: 'assistant', uuid: 'pp-a1', timestamp: new Date(Date.now() - 60_000 + 39_000).toISOString(), isSidechain: true, agentId: 'pppp0001', message: { role: 'assistant', content: [{ type: 'text', text: 'Two pears.' }] } }));
  writeScript(process.argv[3], 'peers.mjs: made up', { [O]: { state: { status: 'idle', ago: 5000 } }, [W]: { state: { status: 'idle', ago: 5000 } } });
  process.exit(0);
}

const { connect } = await import('./cdp.mjs');
const [url, stateDir] = process.argv.slice(2);
const c = await connect();
const { ev, check } = c;
const shot = async (name) => {
  await shotTo(c, path.join(stateDir, name));
  if (process.env.PLUMIE_SHOTS) fs.mkdirSync(process.env.PLUMIE_SHOTS, { recursive: true });
  if (process.env.PLUMIE_SHOTS) fs.copyFileSync(path.join(stateDir, name), path.join(process.env.PLUMIE_SHOTS, name));
};
await c.load(`${url}#${O.slice(0, 8)}`, `__plumie.current() === '${O}' && !!__plumie.mounted()`);
check('the oracle\'s transcript is in', await c.until(`document.querySelectorAll('#log .ln.peer').length === 2`, 10000), String(await ev(`document.querySelectorAll('#log .ln.peer').length`)));

const peers = await ev(`[...document.querySelectorAll('#log .ln.peer')].map(p => ({ head: p.querySelector('.peer-head').textContent, link: p.querySelector('.peer-head [data-session]')?.dataset.session || null,
  text: p.querySelector('.md').textContent.trim(), bold: !!p.querySelector('.md b'), band: !!p.closest('.prompt'), mark: !!p.querySelector(':scope > .g .ind svg') }))`);
check('the writer\'s question: "Message from <its name>", the name a link to that chat', peers[0]?.head === `Message from ${WRITER}` && peers[0].link === W, JSON.stringify(peers[0]));
check('its text as a reply is drawn (Markdown), and nothing else', peers[0]?.text === 'Which colour is the banner?' && peers[0].bold, JSON.stringify(peers[0]));
check('a quiet card with its own mark, not your prompt band', peers.every((p) => !p.band && p.mark), JSON.stringify(peers));
check('a session Plumie has no chat of: its name, no link', peers[1]?.head === 'Message from stranger-y' && peers[1].link === null, JSON.stringify(peers[1]));
const log = await ev(`document.querySelector('#log').textContent`);
const raw = ['cross-session-message', 'uds:', '.sock', 'This came from another Claude session', 'Another Claude session sent', 'permission laundering', 'agent-message', '[Subagent hand-back]', 'That "other Claude session"', 'Made-up note for Claude', 'made-up receipt'].filter((w) => log.includes(w));
check('no envelope, socket, framing, receipt or paragraph for Claude anywhere in the log', raw.length === 0, JSON.stringify(raw));
check('no peer message reads as a helper\'s report', !log.includes('Report from a helper') && !log.includes(`Report from ${WRITER}`) && !log.includes('Report from stranger-y'), log.slice(0, 400));

// Claude's reply: one folded step line naming the writer, expanding to the text it sent
const step = await ev(`(() => { const l = [...document.querySelectorAll('#log .ln.tool')].find(x => x.textContent.includes('Sent a message')); if (!l) return null;
  const f = l.querySelector('details.fold'); f.open = true; const s = l.querySelector('details.step'); if (s) s.open = true;
  return { line: f.querySelector(':scope > summary .name').textContent, row: s?.querySelector(':scope > summary').textContent || '', link: s?.querySelector('[data-session]')?.dataset.session || null,
    sent: s?.querySelector('.res.sent .md')?.textContent.trim() || '', bold: !!s?.querySelector('.res.sent .md b'), out: s?.textContent.includes('success') }; })()`);
check('the reply step reads "Sent a message to <name>"', step?.line === `Sent a message to ${WRITER}`, JSON.stringify(step));
check('its row names the summary, the name a link to that chat', /to “Writer: banner notes”: answer the banner question/.test(step?.row || '') && step.link === W, JSON.stringify(step));
check('expanded, it shows the text it sent (Markdown), not the tool\'s receipt', /^Teal, per the notes\.\s*source: the style page$/.test(step?.sent || '') && step.bold && !step.out, JSON.stringify(step));

// a real helper's report is unchanged in kind: "Report from <helper>", its text clean
await ev(`document.querySelectorAll('#log .ln.agent details.fold').forEach(d => { d.open = true; })`);
const rep = await ev(`[...document.querySelectorAll('#log .ln.agent')].filter(x => x.querySelector('.body')).map(x => ({ name: x.querySelector('summary .name').textContent, body: x.querySelector('.body').textContent.trim() }))`);
check('the helper\'s report: "Report from Count the pears", its own text only', rep.length === 1 && rep[0].name === 'Report from Count the pears' && rep[0].body === 'Two pears, both ripe.', JSON.stringify(rep));
await ev(`document.querySelectorAll('#log details.fold').forEach(d => { d.open = false; }); document.querySelector('#log .ln.peer')?.scrollIntoView({ block: 'start' })`);
await shot('peers-incoming.png');
await ev(`(() => { const l = [...document.querySelectorAll('#log .ln.tool')].find(x => x.textContent.includes('Sent a message')); l.querySelector('details.fold').open = true; l.querySelector('details.step').open = true; l.scrollIntoView({ block: 'center' }); })()`);
await shot('peers-outgoing.png');

// the link shows the writer's chat
await ev(`document.querySelector('#log .ln.peer .peer-head [data-session]').click()`);
check('the name\'s link shows the writer\'s chat', await c.until(`__plumie.current() === '${W}'`, 5000), String(await ev('__plumie.current()')));
c.print(); c.close();
