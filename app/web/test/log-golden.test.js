// The log's blocks for every fixture conversation: itemsHTML's [key, html] pairs, for the items, helpers and
// background work the backend reads from the fixtures (app/backend/test/golden/items/), idle and with a turn
// running, equal the recorded ones in golden/log/ (log-items.js, split out of transcript.js, keeps them byte for byte).
// The blocks are built in a child Node with a fixed clock, time zone, locale and 24-hour setting, so the times
// they print read the same on any machine. PLUMIE_GOLDEN=update rewrites the files (then read the diff).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ITEMS = path.join(HERE, "..", "..", "backend", "test", "golden", "items");
const GOLDEN = path.join(HERE, "golden", "log");
const NOW = Date.parse("2026-11-21T12:00:00.000Z"); // the day after the fixtures' turns
const CHILD = "PLUMIE_LOG_GOLDEN_CHILD";

const files = () => fs.readdirSync(ITEMS, { recursive: true, encoding: "utf8" }).filter(f => f.endsWith(".json")).sort();

if (process.env[CHILD]) {
  // the child: the page's globals, then every conversation's blocks as one JSON line on stdout
  await import("./stub-dom.js");
  globalThis.PLUMIE_CLOCK24 = true;
  Date.now = () => NOW;
  const { itemsHTML } = await import("../js/log-items.js");
  const out = {};
  for (const f of files()) {
    const g = JSON.parse(fs.readFileSync(path.join(ITEMS, f), "utf8"));
    const s = { id: path.basename(f, ".json"), items: g.items, agents: g.agents, background: g.background, state: { light: "green", driven: false } };
    out[f] = { idle: itemsHTML(g.items, false, s), busy: itemsHTML(g.items, true, s) };
  }
  process.stdout.write(JSON.stringify(out));
} else {
  test("log golden: every fixture conversation's blocks equal the recorded ones", () => {
    const env = { ...process.env, [CHILD]: "1", TZ: "UTC", LANG: "en_GB.UTF-8", LC_ALL: "en_GB.UTF-8" };
    const got = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url)], { env, encoding: "utf8", maxBuffer: 64 << 20 }));
    assert.ok(Object.keys(got).length > 0, "no item goldens to build from");
    const update = process.env.PLUMIE_GOLDEN === "update";
    for (const [f, blocks] of Object.entries(got)) {
      const golden = path.join(GOLDEN, f), text = JSON.stringify(blocks, null, 1) + "\n";
      if (update) {
        fs.mkdirSync(path.dirname(golden), { recursive: true });
        fs.writeFileSync(golden, text);
        continue;
      }
      assert.ok(fs.existsSync(golden), `no golden for ${f}: run with PLUMIE_GOLDEN=update`);
      assert.equal(text, fs.readFileSync(golden, "utf8"), `${f} differs from test/golden/log/${f}`);
    }
    const stale = fs.readdirSync(GOLDEN, { recursive: true, encoding: "utf8" }).filter(f => f.endsWith(".json") && !(f in got));
    assert.deepEqual(stale, [], "log goldens with no item golden");
  });
}
