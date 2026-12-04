// Plumie's own words (Plumie principle 4, "The words Plumie uses"): the visible text of the main screens holds none
// of the word table's "never shown" words, nor the developer words the sweep took out. Raw details may hold them,
// but only once a click on "Details" (or "Show steps") opened them, so this reads what is drawn with nothing opened.
// On the fixture tree: every chat of the list (a question, a permission, a plan, one working with helpers, one with
// changed files), each with the sidebar; a helper's own view; Past chats; Help; a chat's Connections.
// What Claude or the user wrote is theirs, not Plumie's, and is skipped: replies and prompts (.md), titles and the
// "Now" lines Claude writes, and the words of Claude's asks (its options, question headers and reason).
// usage: run.sh words (or node words.mjs <url>)
import { connect, sleep } from './cdp.mjs';
import { clickOn, fromHeadMenu } from './helpers.mjs';

const [url] = process.argv.slice(2);
const c = await connect();
const { ev, check, until } = c;
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 1, mobile: false });
await c.load(url, `__plumie.data().length >= 5 && !!__plumie.mounted()`);

/* the table's "never shown" words and the developer words, whole words, any case */
const NEVER = String.raw`\b(sessions?|transcripts?|cwd|worktrees?|sub-?agents?|forks?|forked|main conversation|shells?|watchers?|bash|tools?|mcp|mcp__\w*|servers?|slash commands?|skills?|plugins?|claude\.md|interrupt(ed|s)?|queued|idle|running a command|compacting|attempt|no updates|for review|mark reviewed|reviewed|models?|effort|backend|daemon|pids?|process(es)?|paths?|stdout|stderr|exit code|detached|monitors?)\b|~\/`;
/* Claude's and the user's own words, skipped: their text, titles and Now lines, the names of helpers and commands
   Claude gave (the panel's names, a helper's link), a connection's or folder's name, the words of Claude's asks */
const THEIRS = ['.theirs', '.md', '.r-title', '.r-now', '.c-title', '.c-head > .c-now[data-now]', '.pc .t', '.pcs .f', '.rail .n', '.alink[data-item]',
  '.qa-card .o', '.qa-card .hd', '.qa-card .ans', '.why2'].join(', ');
const scan = (where) => ev(`(() => {
  const re = new RegExp(${JSON.stringify(NEVER)}, 'gi'), hits = [];
  const roots = ${JSON.stringify(where)}.map(s => document.querySelector(s)).filter(Boolean);
  for (const root of roots) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement, t = n.textContent;
      if (!t.trim() || !el || el.closest(${JSON.stringify(THEIRS)}) || el.closest('[hidden], details:not([open]) > :not(summary)')) continue;
      if (!el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) continue;
      for (const m of t.matchAll(re)) hits.push(m[0] + ' in "' + t.trim().slice(0, 90) + '"');
    }
  }
  return [...new Set(hits)];
})()`);
const MAIN = ['.side', '#conv'];
const say = (hits) => hits.length ? hits.join(' | ') : 'none';

/* every chat of the list, as it shows when picked */
const ids = await ev(`__plumie.data().map(s => s.id)`);
for (const id of ids) {
  await ev(`document.querySelector('.row[data-id="${id}"]').click()`);
  await until(`__plumie.current() === '${id}' && !!__plumie.mounted() && document.querySelectorAll('#log .log-inner > *').length > 0`, 6000);
  await sleep(300); // its frames settle: the card, the header's slots
  const title = await ev(`__plumie.cur().title`);
  const hits = await scan(MAIN);
  check(`the chat "${title}": no never-shown word in the sidebar and the chat`, !hits.length, say(hits));
}

/* a helper's own view: the working chat's first helper */
const helper = await ev(`(() => { const s = __plumie.data().find(x => (x.agents || []).length); return s ? { sid: s.id, id: s.agents[0].id } : null; })()`);
check('the fixture has a chat with a helper', !!helper);
if (helper) {
  await ev(`document.querySelector('.row[data-id="${helper.sid}"]').click()`);
  await until(`__plumie.current() === '${helper.sid}' && !!__plumie.mounted()`, 4000);
  await until(`!!document.querySelector('#conv [data-agent="${helper.id}"]')`, 4000);
  await ev(`document.querySelector('#conv [data-agent="${helper.id}"]').click()`);
  const opened = await until(`(__plumie.mounted() || '').endsWith('|${helper.id}') && document.querySelectorAll('#log .log-inner > *').length > 0`, 6000);
  const hits = await scan(MAIN);
  check("a helper's own view: no never-shown word", opened && !hits.length, opened ? say(hits) : 'it didn\'t open');
  await ev(`document.querySelector('#conv [data-back]')?.click()`);
}

/* Past chats */
await clickOn(c, '#past-chats');
await until(`__plumie.pastChats().shown && !/Reading/.test(document.getElementById('pc-list').textContent)`, 6000);
let hits = await scan(['.side', '#past-view']);
check('Past chats: no never-shown word', !hits.length, say(hits));
await clickOn(c, '#pc-back');

/* Help */
await clickOn(c, '#help');
await until(`!!document.getElementById('help-view') && !document.getElementById('help-view').hidden`, 3000);
hits = await scan(['.side', '#help-view']);
check('Help: no never-shown word', !hits.length, say(hits));
await clickOn(c, '#help-back');

/* a chat's Connections */
await fromHeadMenu(c, '[data-connections]');
await until(`__plumie.mcp().shown && !/Reading/.test(document.getElementById('mcp-rows')?.textContent || '')`, 6000);
hits = await scan(MAIN);
check('Connections: no never-shown word', !hits.length, say(hits));

c.print();
process.exit(0);
