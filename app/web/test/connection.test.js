// connection.js: a daemon of another protocol version (an old daemon serving the new page files after an
// update) gives "Updating…" and retries instead of a blank page; the page reloads once its own version answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { VERSION } from "../js/protocol.js";

const conn = { hidden: true, textContent: "Reconnecting…" };
let reloads = 0;
const sockets = [], retries = [], warnings = [];
globalThis.location = { search: "?token=t", protocol: "http:", host: "127.0.0.1:1", reload: () => { reloads++; } };
globalThis.document = { getElementById: id => (id === "conn" ? conn : null) };
const stored = new Map();
globalThis.sessionStorage = { getItem: k => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, String(v)) };
class FakeSocket {
  static OPEN = 1;
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); }
  send(s) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; this.onclose?.({ code: 1000 }); }
  open() { this.readyState = 1; this.onopen(); }
  frame(m) { this.onmessage({ data: JSON.stringify(m) }); }
}
globalThis.WebSocket = FakeSocket;
const realTimeout = globalThis.setTimeout, realWarn = console.warn;

const { connect, send } = await import("../js/connection.js");
const hello = v => ({ t: "hello", ...(v === undefined ? {} : { v }), code: "c", sessions: [], pending: [], layout: {}, menu: {} });

test("a daemon of an older protocol: Updating…, retries, then a reload once this version answers", () => {
  globalThis.setTimeout = (fn, ms) => { retries.push(ms); fn(); return 0; }; // the retry, at once
  console.warn = w => warnings.push(w);
  try {
    const got = [], toasts = [];
    connect({ message: m => got.push(m), open() {}, close() {}, refused() {}, toast: t => toasts.push(t) });
    sockets[0].open();
    assert.deepEqual(sockets[0].sent, [{ t: "auth", token: "t" }]);
    sockets[0].frame({ t: "hello", code: "old", sessions: [] }); // a daemon from before `v`: also not the schema
    assert.equal(conn.textContent, "Updating…");
    assert.equal(conn.hidden, false);
    assert.deepEqual(got, [], "nothing from the old daemon reaches the page");
    assert.equal(sockets.length, 2, "closed and retried");
    assert.equal(reloads, 0);

    sockets[1].open();
    assert.equal(conn.hidden, false, "Updating… stays while the socket is open");
    assert.equal(send({ t: "ui", patch: {} }), false, "the page sends nothing to the other version");
    sockets[1].frame(hello(VERSION - 1));
    assert.equal(sockets.length, 3);
    assert.ok(retries[1] > retries[0], "with the reconnect backoff");

    sockets[2].open();
    sockets[2].frame(hello(VERSION));
    assert.equal(reloads, 1, "this version answered: the page reloads");
    assert.deepEqual(got, []);
    assert.deepEqual(toasts, []);
    assert.equal(warnings.length, 1, "one warning, not one per retry");
  } finally {
    globalThis.setTimeout = realTimeout; console.warn = realWarn;
  }
});

test("a newer daemon reloads the page once for its version, then waits as for an older one", () => {
  const n = sockets.length, r = reloads;
  globalThis.setTimeout = () => 0; // no retry in this test
  try {
    sockets[n - 1].frame(hello(VERSION + 1));
    assert.equal(reloads, r + 1, "a reload for the newer files");
    assert.equal(stored.get("plumie.reloadedFor"), String(VERSION + 1));
    sockets[n - 1].frame(hello(VERSION + 1)); // the reloaded page meets the same daemon
    assert.equal(reloads, r + 1, "not a second time");
    assert.equal(conn.textContent, "Updating…");
  } finally {
    globalThis.setTimeout = realTimeout;
  }
});

test("an action: done gets the ack's result; no ack within ACK_MS fails it as a loss does, and a late ack is ignored", async () => {
  const c = await import("../js/connection.js?acks"); // a module of its own: the one above waits for an update
  const timers = [], realClear = globalThis.clearTimeout;
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  globalThis.clearTimeout = id => { if (timers[id - 1]) timers[id - 1].fn = null; };
  try {
    const toasts = [], dones = [];
    const done = (...a) => dones.push(a);
    c.connect({ message() {}, open() {}, close() {}, refused() {}, toast: t => toasts.push(t) });
    const s = sockets.at(-1);
    s.open();
    s.frame(hello(VERSION));
    const lastId = () => s.sent.at(-1).id;

    assert.equal(c.act({ t: "newSession", cwd: "" }, { done }), true);
    s.frame({ t: "ack", id: lastId(), ok: true, result: { sid: "new-1" } });
    assert.deepEqual(dones.shift(), [true, "", { sid: "new-1" }]);
    assert.equal(timers.at(-1).fn, null, "its timer is cleared");
    c.act({ t: "close", sid: "s1" }, { done });
    s.frame({ t: "ack", id: lastId(), ok: true });
    assert.deepEqual(dones.shift(), [true, "", null], "no result: null");
    assert.equal(c.acting(), 0);

    c.act({ t: "interrupt", sid: "s1" }, { done });
    const late = lastId(), timer = timers.at(-1);
    assert.equal(timer.ms, c.ACK_MS);
    assert.equal(c.acting(), 1);
    timer.fn();
    assert.deepEqual(dones.shift(), [false, "Plumie didn't confirm that in time. Check that it happened.", null]);
    assert.deepEqual(toasts.splice(0), ["Plumie didn't confirm that in time. Check that it happened."]);
    assert.equal(c.acting(), 0, "nothing waits for ever");
    s.frame({ t: "ack", id: late, ok: true });
    assert.deepEqual(dones, [], "the late ack is ignored");

    c.act({ t: "interrupt", sid: "s1" }, { done, quiet: true });
    timers.at(-1).fn();
    assert.equal(dones.shift()[0], false);
    assert.deepEqual(toasts, [], "quiet: no toast");
    c.act({ t: "mcpAction", sid: "s1", name: "x", action: "login" }, { ackMs: 360_000 });
    assert.equal(timers.at(-1).ms, 360_000, "a longer wait where asked");
    s.frame({ t: "ack", id: lastId(), ok: false, error: "No." });
    assert.deepEqual(toasts.splice(0), ["No."]);

    c.act({ t: "interrupt", sid: "s1" }, { done });
    const pending = timers.at(-1);
    s.close();
    assert.deepEqual(dones.shift(), [false, "Plumie lost its connection before it confirmed that. Check that it happened.", null]);
    assert.equal(pending.fn, null, "a loss clears the timers");
  } finally {
    globalThis.setTimeout = realTimeout; globalThis.clearTimeout = realClear;
  }
});
