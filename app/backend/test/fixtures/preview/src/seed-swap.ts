// An invented source file for the file preview's page checks (app/web/dev/cdp/preview.mjs and restore.mjs): never
// run. The checks read its shape: about 90 lines, "export" in several places, `execFile` in 5 places, one line too
// long for the preview's width, and lines 24 to 26 as the made-up edit's patch names them.
import { execFile } from 'node:child_process';
import path from 'node:path';

// the seed packets a garden club brings to its autumn swap, by kind
const KINDS = [
  'bean', 'pea', 'tomato', 'pepper', 'squash', 'pumpkin', 'cucumber', 'melon', 'lettuce', 'spinach', 'kale', 'chard',
  'carrot', 'beet', 'radish', 'turnip', 'onion', 'leek', 'garlic', 'basil', 'parsley', 'dill', 'coriander', 'chive',
];
const SHORT = new Set(['radish', 'lettuce', 'spinach', 'pea']);

export type Packet = { kind: string; variety: string; grower: string; year: number; count: number };
export type Table = { name: string; packets: Packet[] };

const isKind = (k: string) => KINDS.includes(k.toLowerCase());
const fresh = (p: Packet, now: number) => now - p.year <= (SHORT.has(p.kind) ? 2 : 4);

// a member's list: one packet a line, "kind, variety, grower, year, count"
// a blank line or one starting with # is skipped,
// a kind the club doesn't swap is left out, and a count
// of 0 is a packet someone asked for, not one they brought
export type SwapRequest = { list?: unknown; tables?: unknown; year?: unknown };
export type SwapPlan =
  | { ok: true; tables: Table[]; left: Packet[] }
  | { ok: false; error: string };

export function parseList(text: string): Packet[] {
  const out: Packet[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [kind = '', variety = '', grower = '', year = '', count = ''] = line.split(',').map((s) => s.trim());
    if (!isKind(kind)) continue;
    out.push({ kind: kind.toLowerCase(), variety, grower, year: Number(year) || 0, count: Math.max(0, Number(count) || 0) });
  }
  return out;
}

export function planSwap(req: SwapRequest): SwapPlan {
  if (typeof req.list !== 'string') return { ok: false, error: 'no list' };
  const n = typeof req.tables === 'number' && req.tables > 0 ? Math.floor(req.tables) : 3;
  const now = typeof req.year === 'number' ? req.year : 2026;
  const packets = parseList(req.list);
  const keep = packets.filter((p) => fresh(p, now) && p.count > 0);
  const left = packets.filter((p) => !keep.includes(p));
  const tables: Table[] = Array.from({ length: n }, (_, i) => ({ name: `Table ${i + 1}`, packets: [] }));
  keep.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.variety.localeCompare(b.variety));
  keep.forEach((p, i) => tables[i % n].packets.push(p));
  return { ok: true, tables, left };
}

// the printed sheet for each table, one packet a row
export function sheet(t: Table): string {
  const rows = t.packets.map((p) => `${p.kind.padEnd(10)} ${p.variety.padEnd(18)} ${String(p.count).padStart(3)}  from ${p.grower}`);
  return [t.name, '-'.repeat(t.name.length), ...rows, ''].join('\n');
}

export function summary(plan: SwapPlan): string {
  if (!plan.ok) return `No plan: ${plan.error}.`;
  const total = plan.tables.reduce((s, t) => s + t.packets.length, 0);
  return `${total} packets on ${plan.tables.length} tables, ${plan.left.length} too old to swap; bring labels, envelopes, a pencil and the sign-up sheet for next spring's seedling sale.`;
}

// sends the sheets to the club's printer through lp; `dry` logs the command instead
export function printSheets(plan: SwapPlan, printer: string, dry = false): Promise<number> {
  if (!plan.ok) return Promise.resolve(0);
  const run = (args: string[]) => new Promise<void>((resolve, reject) => {
    if (dry) { console.log('lp', args.join(' ')); resolve(); return; }
    execFile('lp', args, (err) => (err ? reject(err) : resolve()));
  });
  return plan.tables.reduce((p, t) => p.then(() => run(['-d', printer, '-t', t.name, '--', sheet(t)])), Promise.resolve()).then(() => plan.tables.length);
}

// the club's shared folder: the plan as one text file, opened for a last look
export function saveAndShow(plan: SwapPlan, folder: string): Promise<string> {
  const file = path.join(folder, 'seed-swap.txt');
  const text = plan.ok ? plan.tables.map(sheet).join('\n') + summary(plan) + '\n' : summary(plan) + '\n';
  return new Promise((resolve, reject) => {
    execFile('/bin/sh', ['-c', 'cat > "$1"', 'sh', file], (err) => (err ? reject(err) : resolve(file))).stdin?.end(text);
  }).then((f) => new Promise<string>((resolve) => { execFile('open', [f as string], () => resolve(f as string)); }));
}

// who asked for what: the requests (count 0) by kind, for the board by the door
export function wanted(text: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const raw of text.split('\n')) {
    const [kind = '', variety = '', grower = '', , count = ''] = raw.split(',').map((s) => s.trim());
    if (!isKind(kind) || Number(count) !== 0) continue;
    const list = out.get(kind.toLowerCase()) ?? [];
    list.push(`${variety} (${grower})`);
    out.set(kind.toLowerCase(), list);
  }
  return out;
}
