// The log's blocks (log-items.js, made-files.js, diff.js): a block's signature and how a turn ends in the log, on
// stand-ins of the browser globals.
import "./stub-dom.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { itemsHTML } from "../js/log-items.js";
import { filesHTML } from "../js/made-files.js";
import { netPatches, toggleDiff, showWholeDiff, diffOpen, diffWhole } from "../js/diff.js";
import { live, age, until, still, stillSig } from "../js/format.js";

test("the ticking spans don't change a block's signature, other text does", () => {
  const at = Date.now() + 38_000;
  const block = left => `<div class="ln liveln"><b>Working</b> <span class="dim">Retrying <span data-until="${at}">${left}</span>, attempt 2</span></div>`;
  assert.equal(still(block("in 38s")), still(block("in 37s")));
  assert.equal(still(block("in 1s")), still(block("now")));
  assert.equal(still(`<p>${until(at)}</p>`), still(`<p>${until(at).replace(/in \d+s/, "now")}</p>`));
  assert.equal(still(`<p>${live("2026-11-20T10:00:00.000Z", 1000)}</p>`), still(`<p>${live("2026-11-20T10:00:00.000Z", 61_000)}</p>`));
  const t = Date.now(); // one time for both sides: age() writes it into data-age, which still() keeps
  assert.equal(still(`<p>${age(t)}</p>`), still(`<p>${age(t).replace("0 min", "1 min")}</p>`));
  assert.notEqual(still(block("in 38s").replace("attempt 2", "attempt 3")), still(block("in 38s")));
  assert.notEqual(still(`<span data-until="${at}">in 3s</span>`), still(`<span data-until="${at + 1}">in 3s</span>`));
});

const s = { id: "s1", items: [], agents: [], background: [], state: { light: "amber", driven: false } };
const keys = out => out.map(([k]) => k.replace(/:.*/, ""));
const text = out => out.map(([, h]) => h).join("");

test("a finished turn ends with its Worked for line", () => {
  const items = [
    { id: "u1", k: "you", ts: "2026-11-20T14:24:00.000Z", text: "Go" },
    { id: "c1", k: "claude", ts: "2026-11-20T14:24:05.000Z", text: "Done." },
  ];
  const out = itemsHTML(items, false, s);
  assert.deepEqual(keys(out), ["day", "you", "c1", "done"]);
  assert.match(text(out), /Worked for 5s, done /);
  assert.deepEqual(keys(itemsHTML(items, true, s)), ["day", "you", "c1"], "no Worked for while it runs");
});

test("FR-NEED-02: a turn waiting for you ends with Files changed, then one Waiting for you line, no Worked for", () => {
  const patch = { file: "~/dev/app/a.txt", abs: "/Users/fixture/dev/app/a.txt", add: 1, del: 0, hunks: [{ o: 1, n: 1, lines: ["+a"] }] };
  const items = [
    { id: "u1", k: "you", ts: "2026-11-20T14:24:00.000Z", text: "Go" },
    { id: "t1", k: "tool", name: "Edit", verb: "Edited", obj: "a.txt", state: "done", patch, ts: "2026-11-20T14:24:02.000Z" },
    { id: "q1", k: "ask", ts: "2026-11-20T14:24:03.000Z", state: "pending", qs: [{ q: "Which?", opts: [["A", ""]] }], request: { toolName: "AskUserQuestion" } },
  ];
  const out = itemsHTML(items, false, s);
  assert.deepEqual(keys(out), ["day", "you", "run", "files", "wait"]);
  assert.equal((text(out).match(/Waiting for you/g) || []).length, 1);
  assert.ok(!text(out).includes("Worked for"));
});

test("FR-NEED-09: a question left without a request after Plumie's process ended reads Not answered", () => {
  const items = [
    { id: "u1", k: "you", ts: "2026-11-20T14:24:00.000Z", text: "Go" },
    { id: "q1", k: "ask", ts: "2026-11-20T14:24:03.000Z", state: "pending", qs: [{ q: "Which?", opts: [["A", ""]] }] },
  ];
  const out = itemsHTML(items, false, s);
  assert.deepEqual(keys(out).slice(-1), ["ans"], "the questions' card, as your turn (decision 50)");
  assert.match(text(out), /<div class="ans-card ask answered questions"/);
  assert.match(text(out), /Not answered \(Plumie quit\)/);
});

test("decision 50: an answered question set is its card, built from the answer's text: picks, your own words, notes", () => {
  const qs = [
    { q: "Which size?", header: "Size", multi: false, opts: [["A5 (Recommended)", "Half a sheet"], ["A4", ""]] },
    { q: "Which parts?", header: "Parts", multi: true, opts: [["Starters", ""], ["Mains, sides", "a label with a comma"], ["Desserts", ""]] },
    { q: "Photos?", header: "Photos", multi: false, opts: [["Yes", ""], ["No", ""]] },
  ];
  const answer = 'User has answered your questions: "Which size?"="A5 (Recommended)", "Which parts?"="Mains, sides, Desserts, Soups too" notes: two soups, "Photos?"="One on the cover". You can now continue.';
  const items = [
    { id: "u1", k: "you", ts: "2026-11-20T14:24:00.000Z", text: "Go" },
    { id: "q1", k: "ask", ts: "2026-11-20T14:24:03.000Z", state: "answered", qs, answer },
    { id: "c1", k: "claude", ts: "2026-11-20T14:25:10.000Z", text: "On it." },
  ];
  const out = itemsHTML(items, true, s), html = out.find(([k]) => k === "ans:q1")?.[1] || "";
  assert.ok(html.startsWith('<div class="ans-card ask answered questions"'), "one card, no second compact form");
  assert.ok(!/opt-line|❯ 1\./.test(html), "no numbered option lines");
  assert.match(html, /<summary class="acc" data-line="0"><span class="am ok">✓<\/span><span class="hd">Size<\/span><span class="ans">A5<span class="more">/, "the size on its line");
  assert.match(html, /<span class="ans">Mains, sides, Desserts, Soups too<span class="nt"> \(note: two soups\)<\/span>/, "a label holding a comma, a pick, your own words; the note");
  assert.equal((html.match(/class="o on ro"/g) || []).length, 3, "A5, Mains, sides and Desserts picked");
  assert.match(html, /<div class="o other ro on">.*?<span class="field ro">One on the cover<\/span>/, "the last one's own words in Something else…");
  assert.match(html, /<span class="at">Answered \S+/, "Answered, at the time of the record after it");
  const no = itemsHTML([{ ...items[1], answer: "The user doesn't want to proceed with this tool use." }], true, s).find(([k]) => k === "ans:q1")[1];
  assert.match(no, /<span class="at">Not answered: you turned them down<\/span>/, "turned down: the card says so in the same spot");
});

test("the files Claude made: a heading, one line per file with its name a link, new or its counts, and the loupe (Plumie P5.2)", () => {
  const p = (file, add, del, created = false) => ({ file, abs: file.replace("~", "/Users/fixture"), add, del, created, hunks: [{ o: 1, n: 1, lines: ["+x"] }] });
  const chat = { ...s, cwd: "~/Plumie/2026-12-01 09.40", files: { ready: ["/Users/fixture/Plumie/2026-12-01 09.40/flyer.html"], gone: ["/Users/fixture/Desktop/old.pdf"] } };
  const html = filesHTML([p("~/Plumie/2026-12-01 09.40/flyer.html", 3, 0, true), p("~/Plumie/2026-12-01 09.40/notes/list.txt", 1, 4), p("~/Desktop/old.pdf", 0, 2)], "k", 0, null, chat);
  assert.match(html, /<span class="name">3 files<\/span><span class="dim">: 1 new, 1 changed, 1 moved or deleted<\/span>/, "each kind its word, adding up");
  assert.equal((html.match(/<details class="fold">/g) || []).length, 1, "folded under its heading, as a run of steps (decision 38)");
  assert.equal((html.match(/data-file="/g) || []).length, 3, "every file has its line inside the fold");
  const lines = [...html.matchAll(/class="fn"[^>]*>([^<]*)<\/(?:button|span)>(?:<\/span>)?<(?:span|button) class="(?:fc|gw)"[^>]*>(.*?)<\/(?:span|button)>(?=<button|<div|$)/g)].map(m => [m[1], m[2].replace(/<[^>]+>/g, "")]);
  assert.deepEqual(lines, [["flyer.html", "new"], ["notes/list.txt", "+1 −4"], ["old.pdf", "Moved or deleted"]]);
  assert.equal((html.match(/data-fx="open"/g) || []).length, 2, "a gone file has no link");
  assert.equal((html.match(/data-fx="reveal" title="Show in Finder"/g) || []).length, 2, "a loupe on each file that is there");
  assert.ok(!/Ready for you|Done reading|Copy file|data-fx="read"|data-fx="copy"|>Open</.test(html), "no Ready for you, Done reading, Copy file nor Open (2026-12-04)");
  assert.ok(!/Page|Text|Document/.test(html), "no kind word");
  assert.match(html, /data-changed="4"/, "a changed file says how many lines changed");
  assert.equal((html.match(/<button class="fc" type="button" data-fx="diff"[^>]* aria-expanded="false" title="Show changes">/g) || []).length, 2, "the counts of a file that is there toggle its diff");
  const out = filesHTML([p("~/Desktop/v.txt", 1, 0, true)], "k2", 0, null, chat);
  assert.match(out, />v\.txt<\/button> <span class="dim fw">in Desktop<\/span>/);
});

test("every file list starts folded: the heading and the steps' (click to expand), all lines inside (Plumie decision 38)", () => {
  const ps = Array.from({ length: 40 }, (_, i) => ({ file: `~/w/p${i}.jpg`, abs: `/Users/fixture/w/p${i}.jpg`, add: 1, del: 0, created: true, hunks: [] }));
  const html = filesHTML(ps, "k", 0, null, { ...s, cwd: "~/w" });
  assert.match(html, /<details class="fold"><summary><span class="name">40 files<\/span><span class="dim">: new<\/span> <span class="hint">\(click to expand\)<\/span><\/summary><div class="fxs">/, "the folded line: the heading, then the steps' hint");
  assert.ok(!/<details[^>]* open/.test(html), "drawn folded: the open state is the steps' folds' (ui-state.js), not the markup's");
  assert.equal((html.match(/<div class="fx[^"]*" data-file="[^"]*"(?: data-changed="\d+")?>/g) || []).length, 40, "every line, none cut or hidden");
  assert.ok(!/ hidden>|fx-more|data-fx="more"|more file/.test(html.replace(/<div class="diff[\s\S]*?<\/div>/g, "")), "no first-5 cut and no \"and N more files\" line");
  const unnamed = filesHTML(ps.slice(0, 7), "k3", 3, null, { ...s, cwd: "~/w" });
  assert.match(unnamed, /<span class="name">10 files<\/span><span class="dim" title="[^"]+">: 7 new, 3 unnamed<\/span> <span class="hint">\(click to expand\)<\/span>/, "files the shell changed past its list count as unnamed");
  assert.match(filesHTML(ps.slice(0, 1), "k4", 0, null, { ...s, cwd: "~/w" }), /<summary><span class="name">1 file<\/span>/);
});

test("R5.9: edits in a sibling worktree show in Files changed while the turn runs and after it ends; a diff from the input has no line numbers", () => {
  const patch = { file: "~/dev/demo.other/src/a.ts", abs: "/Users/fixture/dev/demo.other/src/a.ts", add: 1, del: 1, created: false, cut: false, unnumbered: true, hunks: [{ o: 0, n: 0, lines: [" a", "-b", "+c"] }] };
  const items = [
    { id: "u1", k: "you", ts: "2026-11-20T14:24:00.000Z", text: "Go" },
    { id: "t1", k: "tool", ts: "2026-11-20T14:24:02.000Z", name: "Edit", verb: "Edit", obj: "~/dev/demo.other/src/a.ts", state: "done", patch },
    { id: "t2", k: "tool", ts: "2026-11-20T14:24:03.000Z", name: "Bash", verb: "Ran", obj: "Test it", state: "running" },
  ];
  for (const busy of [true, false]) {
    const out = itemsHTML(items, busy, { ...s, cwd: "~/dev/demo" });
    const files = out.find(([k]) => k === "files:t1");
    assert.ok(files, `busy ${busy}: a Files changed block`);
    assert.match(files[1], />a\.ts<\/button> <span class="dim fw">in src<\/span><\/span><button class="fc"[^>]*><span class="add">\+1<\/span> <span class="del">−1<\/span>/);
    assert.equal([...files[1].matchAll(/<span class="no">([^<]*)<\/span>/g)].map(m => m[1]).join(""), "");
  }
});

test("Files changed leaves out files with no net change: a command that undid an earlier one, and edits that cancel (2026-11-27)", () => {
  const P = (file, lines, more = {}) => ({ file: `~/dev/app/${file}`, abs: `/Users/fixture/dev/app/${file}`, add: lines.filter(l => l[0] === "+").length, del: lines.filter(l => l[0] === "-").length, created: false, cut: false, hunks: [{ o: 1, n: 1, lines }], ...more });
  const bare = file => ({ file: `~/dev/app/${file}`, abs: `/Users/fixture/dev/app/${file}`, add: 0, del: 0, created: false, cut: false, hunks: [], bare: true });
  const merge = { id: "m", patches: [P("a.ts", [" k", "-old", "+new"]), P("b.ts", ["+one", "+two"]), bare("logo.png")] };
  const abort = { id: "x", patches: [P("a.ts", [" k", "-new", "+old"]), P("b.ts", ["-one", "-two"]), bare("logo.png")] };
  assert.deepEqual(netPatches([merge, abort]), [], "git merge, then git merge --abort: nothing left, the bare file too");
  const edit = { id: "e", patch: P("c.ts", ["-a", "+b"]) };
  assert.deepEqual(netPatches([merge, edit, abort]).map(p => p.file), ["~/dev/app/c.ts"], "a real change in between stays");
  const back = { id: "r", patch: P("c.ts", ["-b", "+a"]) };
  assert.deepEqual(netPatches([edit, back]), [], "an edit and the edit that put it back");
  const two = [{ id: "e1", patch: P("d.ts", ["+x"]) }, { id: "e2", patch: P("d.ts", ["+y"]) }];
  assert.equal(netPatches(two).length, 2, "two edits that add up stay");
  assert.equal(netPatches([{ id: "mv", patch: P("e.ts", ["-moved", "+moved"]) }]).length, 1, "one edit that moves a line stays");
  const big = n => P("big.ts", Array.from({ length: n }, (_, i) => `+l${i}`), { cut: true });
  assert.deepEqual(netPatches([{ id: "g1", patches: [big(500)] }, { id: "g2", patches: [{ ...big(0), add: 0, del: 500, cut: true }] }]), [], "a cut diff and its reverse, by their counts");
  const items = [{ id: "u1", k: "you", ts: "2026-11-27T10:00:00.000Z", text: "Merge main, then undo it" },
    { id: "m", k: "tool", ts: "2026-11-27T10:00:01.000Z", name: "Bash", verb: "Ran", obj: "Merge main", state: "done", patches: merge.patches },
    { id: "x", k: "tool", ts: "2026-11-27T10:00:02.000Z", name: "Bash", verb: "Ran", obj: "Abort the merge", state: "done", patches: abort.patches },
    { id: "c", k: "claude", ts: "2026-11-27T10:00:03.000Z", text: "Undone." }];
  assert.ok(!itemsHTML(items, false, s).some(([k]) => k.startsWith("files:")), "no Files changed block for a turn with no net change");
});

test("P3.20: Claude's reply to two reports says whose, each name going to its report", () => {
  const two = { ...s, agents: [{ id: "a1", description: "For review: Settings mock-up" }, { id: "a2", description: "Release notes" }] };
  const items = [
    { id: "report:a1", k: "report", ts: "2026-12-10T14:32:00.000Z", agent: "a1", text: "Done." },
    { id: "report:a2", k: "report", ts: "2026-12-10T14:33:00.000Z", agent: "a2", text: "Done." },
    { id: "c1", k: "claude", ts: "2026-12-10T14:35:00.000Z", text: "Both are ready.\nOpen the mock-up first.\nThen the notes." },
  ];
  const reply = itemsHTML(items, false, two).find(([k]) => k === "c1")[1];
  assert.match(reply, /<div class="about">On the reports from <button class="alink" data-to-report="report:a1">Settings mock-up<\/button> and <button class="alink" data-to-report="report:a2">Release notes<\/button><\/div>/);
});

test("a step of Plumie's own tools reads as its own under either server name, not as a connection; another server's is one", () => {
  for (const server of ["plumie", "synopia"]) {
    const items = [
      { id: "u1", k: "you", ts: "2026-11-20T14:24:00.000Z", text: "Hand it over" },
      { id: "t1", k: "tool", ts: "2026-11-20T14:24:01.000Z", name: `mcp__${server}__start_session`, verb: "Start session", obj: "Release handoff", state: "done" },
      { id: "t2", k: "tool", ts: "2026-11-20T14:24:02.000Z", name: "mcp__calendar__list_events", verb: "calendar", obj: "list events", state: "done" },
      { id: "c1", k: "claude", ts: "2026-11-20T14:24:05.000Z", text: "Started." },
    ];
    const html = text(itemsHTML(items, false, s));
    assert.match(html.replace(/<[^>]+>/g, ""), /Started a chat, looked in calendar/, `${server}: the folded line counts it as starting a chat`);
    assert.ok(!new RegExp(`Looked in ${server}|${server}`).test(html.replace(/mcp__\w+/g, "")), `${server}: no connection named after the server`);
    assert.match(html, /calendar/, "a connection's step names its connection");
  }
});

test("the step the live line names comes in as an argument: its row loses the foreground mark, and nothing carries over", () => {
  const items = [
    { id: "u1", k: "you", ts: "2026-11-20T14:24:00.000Z", text: "Build it" },
    { id: "t1", k: "tool", ts: "2026-11-20T14:24:01.000Z", name: "Bash", verb: "Ran", obj: "Build", state: "running", fg: true },
  ];
  const run = onLive => itemsHTML(items, true, s, onLive).find(([k]) => k === "run:t1")[1];
  assert.match(run(null), /data-fg/, "no live line naming it: the row has the mark");
  assert.doesNotMatch(run("t1"), /data-fg/, "named on the live line: the mark is there only");
  assert.match(run(null), /data-fg/, "the call before leaves nothing behind");
});

test("open and whole diffs are kept for the newest 200 keys only", () => {
  for (let i = 0; i < 250; i++) { toggleDiff(`k${i}`); showWholeDiff(`k${i}`); }
  assert.ok(!diffOpen("k0") && !diffWhole("k49"), "the oldest went");
  assert.ok(diffOpen("k50") && diffWhole("k249"), "the newest stay");
  toggleDiff("k249");
  assert.ok(!diffOpen("k249") && diffWhole("k249"), "a second click closes it; shown whole stays");
});

test("NFR-11: a block keeps a short hash of its HTML: the ticking spans don't change it, any other character does", () => {
  const at = Date.now() + 38_000;
  const block = (left, n = 2) => `<div class="ln liveln"><b>Working</b> <span data-until="${at}">${left}</span>, attempt ${n}${"x".repeat(5000)}</div>`;
  assert.equal(stillSig(block("in 38s")), stillSig(block("in 1s")));
  assert.notEqual(stillSig(block("in 38s", 3)), stillSig(block("in 38s")));
  assert.notEqual(stillSig("<p>ab</p>"), stillSig("<p>ba</p>"));
  assert.ok(stillSig(block("now")).length < 20, stillSig(block("now")));
  const sigs = new Set(Array.from({ length: 20_000 }, (_, i) => stillSig(`<p>reply ${i}</p>`)));
  assert.equal(sigs.size, 20_000, "no two of 20,000 blocks read the same");
});
