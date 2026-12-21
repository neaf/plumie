// The sidebar keeps the macOS scrollbar (FR-SIDE-06): no style sheet gives it a scrollbar of its own. A rule
// fails when its selector names the sidebar (.side and its parts, #groups) or styles every scrollbar (an
// unscoped ::-webkit-scrollbar, *, html, body, :root), and it sets a scrollbar property or pseudo-element.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CSS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "css");

// Every plain rule of a sheet as [selector, body], the rules inside @media and @supports included.
function rules(text) {
  const out = [], src = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const walk = s => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf("{", i);
      if (open < 0) return;
      const head = s.slice(i, open).trim();
      let depth = 1, j = open + 1;
      for (; j < s.length && depth; j++) depth += s[j] === "{" ? 1 : s[j] === "}" ? -1 : 0;
      const body = s.slice(open + 1, j - 1);
      if (/^@(media|supports|layer|container)\b/.test(head)) walk(body);
      else if (!head.startsWith("@")) out.push([head.replace(/^[;}\s]+/, ""), body]);
      i = j;
    }
  };
  walk(src);
  return out;
}

const SIDEBAR = /(^|[\s,>+~(])(\.side(-[a-z-]+)?|#groups)(?![\w-])/;
const EVERY = /(^|,)\s*(::-webkit-scrollbar|\*|html|body|:root)[\s:,]*(::-webkit-scrollbar[\w-]*)?\s*(?=,|$)/;
const SCROLLBAR = /::-webkit-scrollbar|scrollbar-(width|color|gutter)\s*:/;

test("FR-SIDE-06: no style sheet gives the sidebar a scrollbar of its own", () => {
  const found = [];
  for (const f of fs.readdirSync(CSS).filter(f => f.endsWith(".css"))) {
    for (const [sel, body] of rules(fs.readFileSync(path.join(CSS, f), "utf8"))) {
      const scoped = SIDEBAR.test(sel), every = sel.split(",").some(p => EVERY.test(p.trim()));
      if ((scoped || every) && (SCROLLBAR.test(sel) || SCROLLBAR.test(body))) found.push(`${f}: ${sel}`);
    }
  }
  assert.deepEqual(found, []);
});

test("the check sees a sidebar scrollbar rule and lets a scoped one pass", () => {
  const hit = css => rules(css).filter(([sel, body]) => (SIDEBAR.test(sel) || sel.split(",").some(p => EVERY.test(p.trim()))) && (SCROLLBAR.test(sel) || SCROLLBAR.test(body))).length;
  assert.equal(hit(".side-scroll::-webkit-scrollbar { width: 6px; }"), 1);
  assert.equal(hit("@media (prefers-color-scheme: dark) { #groups { scrollbar-color: red blue; } }"), 1);
  assert.equal(hit("::-webkit-scrollbar { width: 6px; }"), 1);
  assert.equal(hit("* { scrollbar-width: thin; }"), 1);
  assert.equal(hit(".md .tw::-webkit-scrollbar { height: 5px; }"), 0);
  assert.equal(hit(".side-scroll { overflow-y: auto; }"), 0);
  assert.equal(hit(".sidebarish::-webkit-scrollbar { width: 1px; }"), 0);
});
