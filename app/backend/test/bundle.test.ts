// bundle.ts: the bundled agent-harness plugin read from an invented fixture (two skills, one
// `user-invocable: false`, one agent, short rules), a missing or broken one as null with one log
// line, a changed bundle read again in place (BundleWatch), and real daemons started with --harness:
// the bundle's counts logged, and a changed rules file reloaded and assessed again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { BundleWatch, DECIDED_HEADING, MAX_CLAUDE_MD, appendFor, holdsRules, load, nameLine } from '../src/bundle.ts';
import { connectPage, fixtureCopy, scripted, startDaemon, tmp, waitFor } from './daemon-harness.ts';
import type { Msg } from './daemon-harness.ts';

const FIXTURE = new URL('./fixtures/harness', import.meta.url).pathname;

function recorder() {
  const lines: string[] = [];
  return { lines, log: (event: string, fields: Record<string, unknown> = {}) => lines.push([event, ...Object.entries(fields).map(([k, v]) => `${k}=${v}`)].join(' ')) };
}

function copy(): string {
  const dir = join(tmp('harness'), 'harness');
  cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}

test('bundle: skill folders, plugin.json agents, the rules and their hash', async () => {
  const r = recorder();
  const b = await load(FIXTURE, r.log);
  assert.ok(b);
  assert.equal(b.dir, FIXTURE);
  assert.deepEqual(b.skills, ['greet', 'kit-common'], 'a user-invocable: false skill counts too');
  assert.deepEqual(b.agents, ['helper']);
  const rules = readFileSync(join(FIXTURE, 'instructions/global.md'), 'utf8');
  assert.equal(b.rules, rules);
  assert.equal(b.rulesHash, createHash('sha256').update(rules).digest('hex'));
  assert.deepEqual(r.lines, [`harness.loaded skills=2 agents=1 rules=${b.rulesHash.slice(0, 12)}`]);
});

test('bundle: a folder without SKILL.md is not a skill', async () => {
  const dir = copy();
  rmSync(join(dir, 'skills/greet/SKILL.md'));
  const b = await load(dir, recorder().log);
  assert.deepEqual(b?.skills, ['kit-common']);
});

test('bundle: missing or broken gives null and one harness.missing line, never a throw', async () => {
  const cases: Array<[string, (dir: string) => void, string]> = [
    ['no folder', (dir) => rmSync(dir, { recursive: true }), 'no .claude-plugin/plugin.json'],
    ['no manifest', (dir) => rmSync(join(dir, '.claude-plugin'), { recursive: true }), 'no .claude-plugin/plugin.json'],
    ['bad manifest', (dir) => writeFileSync(join(dir, '.claude-plugin/plugin.json'), '{'), 'plugin.json is not JSON'],
    ['bad agents', (dir) => writeFileSync(join(dir, '.claude-plugin/plugin.json'), '{"name":"harness","agents":"x"}'), 'plugin.json agents is not a list of paths'],
    ['agents not rendered', (dir) => rmSync(join(dir, 'build'), { recursive: true }), 'an agent plugin.json names is missing'],
    ['no skills', (dir) => rmSync(join(dir, 'skills'), { recursive: true }), 'no skills folder'],
    ['no rules', (dir) => rmSync(join(dir, 'instructions'), { recursive: true }), 'no instructions/global.md'],
  ];
  for (const [name, breakIt, reason] of cases) {
    const dir = copy();
    breakIt(dir);
    const r = recorder();
    assert.equal(await load(dir, r.log), null, name);
    assert.deepEqual(r.lines, [`harness.missing reason=${reason}`], name);
  }
});

test('bundle: a plugin.json without a usable name gives null', async () => {
  const dir = copy();
  writeFileSync(join(dir, '.claude-plugin/plugin.json'), '{"agents":["./build/agents/helper.md"]}');
  const r = recorder();
  assert.equal(await load(dir, r.log), null);
  assert.deepEqual(r.lines, ['harness.missing reason=plugin.json has no name']);
});

test('bundle: the append is the name line, then the rules unless your CLAUDE.md holds them whole (FR-HAR-04)', async () => {
  const b = await load(FIXTURE, recorder().log);
  assert.ok(b);
  assert.equal(b.name, 'harness');
  const line = nameLine(b);
  assert.equal(line, 'Skills and agents these rules name are the `harness` plugin\'s: `<name>` is `harness:<name>`.');
  const claude = tmp('claude');
  const mine = (text: string | null) => { const f = join(claude, 'CLAUDE.md'); if (text === null) rmSync(f, { force: true }); else writeFileSync(f, text); };
  const given = (text: string | null) => { mine(text); return appendFor(b, claude); };
  assert.deepEqual(given(null), { text: `${line}\n\n${b.rules.trimEnd()}`, rules: true, decisions: 0 }, 'no CLAUDE.md');
  assert.equal(given(b.rules).rules, false, 'equal to global.md');
  assert.equal(given(b.rules).text, line, 'the name line alone');
  assert.equal(given(`# Mine\n\n- My own line.\n\n${b.rules}\n- Another of mine.\n`).rules, false, 'holding it, with lines of your own');
  assert.equal(given(b.rules.replace(/\n/g, '  \r\n')).rules, false, 'CRLF line ends and trailing spaces aside');
  assert.equal(given('# Mine\n\n- Answer in one line.\n').rules, true, 'without it');
  assert.equal(given(b.rules.replace('Answer in one line.', 'Answer at length.')).rules, true, 'a changed rule is not the rules');
  assert.equal(holdsRules('anything', '\n\n'), false, 'empty rules are never held');
  // only the first MAX_CLAUDE_MD bytes are read (NFR-01): rules past them go in again
  assert.equal(given(`${b.rules}\n${'x'.repeat(2 * MAX_CLAUDE_MD)}`).rules, false, 'rules at the start of a large file are seen');
  let seen = -1;
  mine(`${'x'.repeat(MAX_CLAUDE_MD)}\n${b.rules}`);
  assert.equal(appendFor(b, claude, (text) => { seen = text?.length ?? 0; return []; }).rules, true, 'past the cap: in again');
  assert.equal(seen, MAX_CLAUDE_MD, 'the assessment gets the same head');
  // the decided lines go in with or without the rules (2026-12-01)
  const decided = ['Where the user\'s `~/.claude/CLAUDE.md` says "Answer at length.", follow this rule instead: "Answer in one line."'];
  mine(`# Mine\n\n${b.rules}`);
  assert.deepEqual(appendFor(b, claude, decided), { text: `${line}\n\n${DECIDED_HEADING}\n- ${decided[0]}`, rules: false, decisions: 1 }, 'CLAUDE.md holds the rules');
  mine(null);
  assert.deepEqual(appendFor(b, claude, decided), { text: `${line}\n\n${b.rules.trimEnd()}\n\n${DECIDED_HEADING}\n- ${decided[0]}`, rules: true, decisions: 1 }, 'with the rules');
});

test('bundle watch: a change counts once two readings agree; a broken or same bundle keeps the current one (FR-HAR-08)', async () => {
  const dir = copy();
  const r = recorder();
  const w = await BundleWatch.open(dir, r.log);
  assert.ok(w);
  const first = w.current;
  const seen: string[] = [];
  w.onChange = (b, was) => seen.push(`${was.rulesHash.slice(0, 4)}>${b.rulesHash.slice(0, 4)}`);
  assert.equal(await w.read(), false, 'nothing changed');
  writeFileSync(join(dir, 'instructions/global.md'), '# Invented working rules\n\n- Answer in two lines.\n');
  assert.equal(await w.read(), false, 'the first reading of a new stamp waits');
  assert.equal(await w.read(), true, 'the second loads it');
  assert.notEqual(w.current.rulesHash, first.rulesHash);
  assert.equal(w.current.rules, '# Invented working rules\n\n- Answer in two lines.\n');
  assert.equal(seen.length, 1);
  assert.match(r.lines.at(-1) ?? '', /^harness\.reloaded from=\w{12} to=\w{12}$/);
  // a half-copied bundle: the current one stays, and the same stamp isn't loaded again
  const good = w.current;
  writeFileSync(join(dir, '.claude-plugin/plugin.json'), '{');
  await w.read();
  assert.equal(await w.read(), false);
  assert.equal(await w.read(), false);
  assert.equal(w.current, good);
  assert.equal(r.lines.filter((l) => l.startsWith('harness.missing')).length, 1, 'one load of the broken stamp');
  // a rewrite with the same content: read, but no change
  writeFileSync(join(dir, '.claude-plugin/plugin.json'), readFileSync(join(FIXTURE, '.claude-plugin/plugin.json')));
  await w.read();
  assert.equal(await w.read(), false, 'the same bundle');
  assert.equal(seen.length, 1);
  // an added skill
  cpSync(join(dir, 'skills/greet'), join(dir, 'skills/wave'), { recursive: true });
  await w.read();
  assert.equal(await w.read(), true);
  assert.deepEqual(w.current.skills, ['greet', 'kit-common', 'wave']);
  assert.equal(await BundleWatch.open(join(dir, 'none'), r.log), null, 'a missing bundle at start: no watch');
});

test('a daemon reloads a changed bundle: the assessment runs on the new rules and the stale finding goes (FR-HAR-08)', async () => {
  const claude = fixtureCopy();
  writeFileSync(join(claude, 'CLAUDE.md'), '# Mine\n\n- Answer at length.\n- Greet people by name.\n');
  const script = JSON.parse(readFileSync(join(claude, 'sdk-script.json'), 'utf8'));
  // one reply for every comparison: a conflict whose quote left the rules is dropped (assess.ts)
  script.assess = { reply: { conflicts: [
    { topic: 'How long to answer', ours: 'Answer in one line.', theirs: 'Answer at length.', why: 'One is short, one is long.', merged: 'Answer in one line, then more if asked.' },
    { topic: 'How to greet', ours: 'Greet with the `greet` skill.', theirs: 'Greet people by name.', why: 'A skill or a name.', merged: 'Greet people by name with the `greet` skill.' },
  ], overlaps: [], effects: [] } };
  writeFileSync(join(claude, 'sdk-script.json'), JSON.stringify(script));
  const bundle = copy();
  const d = await startDaemon([...scripted(claude), '--harness', bundle, '--update-read-ms', '100']);
  try {
    await waitFor(() => /assess\.done kind=user file=CLAUDE\.md conflicts=2 /.test(d.log()), 15_000, 'the first assessment');
    const p = await connectPage(d.info);
    try {
      p.send({ t: 'view', sid: '11111111-0000-4000-8000-000000000001', agent: null });
      const quotes = (m: Msg) => (m.conflicts as { ours: string }[]).map((c) => c.ours).sort();
      const before = await p.next('harness', (m) => (m.conflicts as unknown[]).length > 0);
      assert.deepEqual(quotes(before), ['Answer in one line.', 'Greet with the `greet` skill.']);
      const since = p.frames.length;
      writeFileSync(join(bundle, 'instructions/global.md'), '# Invented working rules\n\n- Greet with the `greet` skill.\n- Answer in two lines.\n');
      await waitFor(() => /harness\.reloaded /.test(d.log()), 15_000, 'harness.reloaded');
      await waitFor(() => /assess\.done kind=user file=CLAUDE\.md conflicts=1 .*dropped=1/.test(d.log()), 15_000, 'the assessment on the new rules');
      const after = await p.next('harness', (m) => (m.comparing as unknown[]).length === 0 && (m.conflicts as unknown[]).length === 1, 15_000, since);
      assert.deepEqual(quotes(after), ['Greet with the `greet` skill.'], 'the old rule\'s finding is gone');
    } finally {
      await p.close();
    }
  } finally {
    await d.stop();
  }
});

test('a daemon started with --harness logs the bundle\'s counts; a missing one still starts', async () => {
  const d = await startDaemon([...scripted(), '--harness', FIXTURE]);
  try {
    await waitFor(() => /harness\.loaded skills=2 agents=1 /.test(d.log()), 15_000, 'harness.loaded');
  } finally {
    await d.stop();
  }
  const gone = await startDaemon([...scripted(), '--harness', join(tmp('harness'), 'none')]);
  try {
    await waitFor(() => /harness\.missing reason=/.test(gone.log()), 15_000, 'harness.missing');
  } finally {
    await gone.stop();
  }
});
