// Every fixture tree's conversations, read through Transcript as the backend reads them (Tailer for the
// records, SubagentWatcher for the helpers), equal the recorded JSON in test/golden/items/: the items, the
// helpers and the background work, byte for byte. The splits of transcript.ts must keep these.
// PLUMIE_GOLDEN=update rewrites the files (then read the diff).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Tailer, SubagentWatcher } from '../src/tail.ts';
import type { JsonRecord } from '../src/tail.ts';
import { Transcript } from '../src/transcript.ts';
import { sessionDirOf } from '../src/transcript-files.ts';

const FIXTURES = path.join(import.meta.dirname, 'fixtures');
const ITEMS_GOLDEN = path.join(import.meta.dirname, 'golden', 'items');
const HOME = '/Users/fixture';

function records(file: string): JsonRecord[] {
  const out: JsonRecord[] = [];
  new Tailer(file, { onRecords: (r) => out.push(...r), pollMs: 0, watch: false }).check();
  return out;
}

// One conversation with its helpers, as transcripts.ts attaches them.
function read(file: string): Transcript {
  const main = new Transcript({ home: HOME });
  main.pushAll(records(file));
  new SubagentWatcher(sessionDirOf(file), {
    onAgent: (aid, f) => {
      const sub = new Transcript({ sidechain: true, home: HOME });
      sub.pushAll(records(f));
      main.setAgent(aid, undefined, sub);
    },
    onMeta: (aid, meta) => main.setAgent(aid, meta),
  }, { pollMs: 0, watch: false }).scan();
  return main;
}

// Each tree's main transcripts: <tree>/projects/<folder>/<session>.jsonl
function mains(): { tree: string; id: string; file: string }[] {
  const out: { tree: string; id: string; file: string }[] = [];
  for (const tree of fs.readdirSync(FIXTURES).filter((d) => d.startsWith('claude')).sort()) {
    const projects = path.join(FIXTURES, tree, 'projects');
    if (!fs.existsSync(projects)) continue;
    for (const folder of fs.readdirSync(projects).sort()) {
      for (const f of fs.readdirSync(path.join(projects, folder)).filter((x) => x.endsWith('.jsonl')).sort()) {
        out.push({ tree, id: f.replace(/\.jsonl$/, ''), file: path.join(projects, folder, f) });
      }
    }
  }
  return out;
}

test('items golden: every fixture conversation reads to the recorded items, helpers and background work', () => {
  const update = process.env.PLUMIE_GOLDEN === 'update';
  const seen = new Set<string>();
  for (const { tree, id, file } of mains()) {
    const t = read(file);
    const got = { items: t.items, agents: t.agents(), background: t.background() };
    const name = path.join(tree, `${id}.json`), golden = path.join(ITEMS_GOLDEN, name);
    seen.add(name);
    const text = JSON.stringify(got, null, 2) + '\n';
    if (update) {
      fs.mkdirSync(path.dirname(golden), { recursive: true });
      fs.writeFileSync(golden, text);
      continue;
    }
    assert.ok(fs.existsSync(golden), `no golden for ${name}: run with PLUMIE_GOLDEN=update`);
    assert.equal(text, fs.readFileSync(golden, 'utf8'), `${name} differs from test/golden/items/${name}`);
  }
  // a golden whose conversation is gone from the fixtures is stale
  const stale = fs.readdirSync(ITEMS_GOLDEN, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.json') && !seen.has(f));
  assert.deepEqual(stale, [], 'goldens with no fixture conversation');
});
