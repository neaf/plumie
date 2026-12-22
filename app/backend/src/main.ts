// Plumie's backend, a daemon the app starts detached: it owns every session's
// process and all state, and outlives the app. This file wires the modules; daemon.ts owns the
// lifecycle (lock, daemon.json, idle exit, updates, handover, shutdown order, crash exit). app/dev.sh
// runs it with --no-parent: {"port":…,"token":…} as the first stdout line, no idle exit, no updates.
import { parseArgs } from 'node:util';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openLog } from './log.ts';
import { openStore, ReviewedMarks } from './store.ts';
import { MadeFiles } from './made-files.ts';
import { startServer } from './server.ts';
import { Transcripts } from './transcripts.ts';
import { Publisher } from './publisher.ts';
import { Sessions } from './sessions.ts';
import { CliTerminals, realEnd } from './cli-terminals.ts';
import { realSdk, mcpProbe, bundledCli, claudeCodeVersion } from './sdk.ts';
import { Events } from './events.ts';
import { osVersion } from './macos.ts';
import { Terms } from './terms.ts';
import { Detached, MARK as DETACHED_MARK } from './detached.ts';
import { Leftovers } from './leftovers.ts';
import { Resources, hostOf } from './resources.ts';
import { reaper } from './reap.ts';
import { endOrphans } from './orphans.ts';
import { Mcp, cliRunner } from './mcp.ts';
import { Router, PICK_NONE } from './router.ts';
import { loadLoginEnv } from './login-env.ts';
import { Writer } from './writer.ts';
import { Menus } from './menu.ts';
import { BadgeCounter, quitSummary, parseBadge } from './session-state.ts';
import { startDaemon } from './daemon.ts';
import { EXIT } from './daemon-files.ts';
import { draftImage } from './ui-state.ts';
import { FileRefs } from './file-refs.ts';
import { appendFor, BundleWatch } from './bundle.ts';
import type { Bundle } from './bundle.ts';
import { Assessor } from './assess.ts';
import { Thumbs } from './thumbs.ts';
import type { Plugin } from './sdk.ts';
import { APP } from './identity.ts';
import { VERSION as PROTOCOL } from '../../web/js/protocol.js';
import type { Client, Server } from './server.ts';

const expand = (p: string) => resolve(p === '~' ? homedir() : p.startsWith('~/') ? join(homedir(), p.slice(2)) : p);

const OPTIONS = {
  'claude-dir': { type: 'string' },
  'state-dir': { type: 'string' },
  port: { type: 'string' },
  'no-parent': { type: 'boolean', default: false },
  'sdk-script': { type: 'string' }, // dev and checks: the scripted SDK (dev/scripted-sdk.ts) over --claude-dir
  'idle-ms': { type: 'string' }, // test-only: a shorter idle end than 30 min
  'exit-idle-ms': { type: 'string' }, // test-only: a shorter daemon idle exit than 30 min
  'update-read-ms': { type: 'string' }, // test-only: a shorter update reading than 10 s
  'successor-ms': { type: 'string' }, // test-only: another wait for a new daemon than 20 s (shorter, or a loaded machine's)
  'dry-run': { type: 'boolean', default: false }, // `open` and a take-over's signal log and act on nothing (checks)
  'no-open': { type: 'boolean', default: false }, // `open` only logs, nothing else changes (every page check: no Finder or browser window)
  after: { type: 'string' }, // set by the daemon this one replaces: wait for its pid to go first
  harness: { type: 'string' }, // the agent-harness plugin folder (bundle.ts), from the app's config.json; dev and checks pass none
  badge: { type: 'string' }, // what the Dock badge counts, a list of needs, review, ready (session-state.ts parseBadge); default needs,review
} as const;
// An unknown flag or a missing value is a bad argument (exit 2), as a bad --port is.
function parseFlags() {
  try {
    return parseArgs({ options: OPTIONS, strict: true }).values;
  } catch (e) {
    process.stderr.write(`${APP.name} backend: ${(e as Error).message}\n`);
    process.exit(EXIT.badArgs);
  }
}
const flags = parseFlags();
const dryRun = flags['dry-run'];

const claudeDir = expand(flags['claude-dir'] ?? '~/.claude');
const stateDir = expand(flags['state-dir'] ?? APP.stateDir);
const port = flags.port === undefined ? 0 : Number(flags.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  process.stderr.write(`${APP.name} backend: bad --port ${flags.port}\n`);
  process.exit(EXIT.badArgs);
}
const badgeCounts = flags.badge === undefined ? undefined : parseBadge(flags.badge);
if (badgeCounts === null) {
  process.stderr.write(`${APP.name} backend: bad --badge ${flags.badge}\n`);
  process.exit(EXIT.badArgs);
}
// The test-only duration flags take a positive number of ms, and --after a pid: any other value is a bad argument.
const MS_FLAGS = ['idle-ms', 'exit-idle-ms', 'update-read-ms', 'successor-ms'] as const;
for (const name of MS_FLAGS) {
  const v = flags[name];
  if (v !== undefined && !(Number(v) > 0)) {
    process.stderr.write(`${APP.name} backend: bad --${name} ${v}\n`);
    process.exit(EXIT.badArgs);
  }
}
if (flags.after !== undefined && !(Number.isInteger(Number(flags.after)) && Number(flags.after) > 0)) {
  process.stderr.write(`${APP.name} backend: bad --after ${flags.after}\n`);
  process.exit(EXIT.badArgs);
}
// A duration flag's value, else the default (undefined).
const ms = (name: typeof MS_FLAGS[number]) => flags[name] === undefined ? undefined : Number(flags[name]);
if (flags['sdk-script'] !== undefined && flags['claude-dir'] === undefined) {
  // The script opens every session it finds and writes to their transcripts: keep it on a fixture tree.
  process.stderr.write(`${APP.name} backend: --sdk-script needs --claude-dir (a fixture tree)\n`);
  process.exit(EXIT.badArgs);
}
mkdirSync(stateDir, { recursive: true, mode: 0o700 });
chmodSync(stateDir, 0o700); // daemon.json holds the token

// The app's own state folder logs to ~/Library/Logs; any other (a check's, dev.sh's) keeps its log
// beside its state. The shell always names the folder (docs/Daemon files.md, "The app's identity").
const log = openLog(
  stateDir === expand(APP.stateDir) ? expand(APP.logFile) : join(stateDir, 'backend.log'),
);

const daemon = await startDaemon({
  stateDir, log, backendDir: fileURLToPath(new URL('..', import.meta.url)), parent: !flags['no-parent'],
  after: flags.after === undefined ? undefined : Number(flags.after),
  exitIdleMs: ms('exit-idle-ms'), updateReadMs: ms('update-read-ms'), successorMs: ms('successor-ms'),
});
const CODE = daemon.code;

log('backend.start', { pid: process.pid, scripted: flags['sdk-script'] !== undefined, daemon: !flags['no-parent'] });
// The scripted SDK (dev and checks, no model call). It seeds a fresh state folder: before openStore.
const scripted = flags['sdk-script'] === undefined ? null
  : (await import('../dev/scripted-sdk.ts')).openScripted({ file: expand(flags['sdk-script']), claudeDir, stateDir, log });
const sdk = scripted?.sdk ?? realSdk;
const home = scripted?.home ?? homedir();
// The user's login PATH and its kin (login-env.ts), before anything spawns: an app started from
// the Dock gives the daemon launchd's short PATH, and every session's tools need the real one.
// Not under the script (no CLI runs), nor in a successor (it inherits the merged environment).
if (!scripted) await loadLoginEnv({ log });
// A daemon started from a session's shell has that session's mark: what it starts carries only its own (detached.ts).
delete process.env[DETACHED_MARK];
const store = openStore(stateDir, { log });
// The bundled agent-harness: read at start, its counts logged, and read again in place when the
// folder changes under the daemon (bundle.ts BundleWatch). Every process a session starts
// loads the current one as a plugin with its rules appended (built afresh per start: your CLAUDE.md may
// change), and so does the idle menu probe; the writer, the MCP probe and the assessment never do.
const bundleWatch = flags.harness === undefined ? null : await BundleWatch.open(expand(flags.harness), log);
const pluginOf = (b: Bundle): Plugin => ({ path: b.dir, name: b.name, skills: b.skills, agents: b.agents });
let plugin: Plugin | null = bundleWatch && pluginOf(bundleWatch.current);
// The rules assessment (assess.ts): your CLAUDE.md at start, at each process start (a folder's name
// clashes then too) and on a changed bundle; the decisions you made go into the append.
const assessor = bundleWatch && new Assessor({
  store, bundle: bundleWatch.current, claudeDir, home, stateDir, log, sdk,
  broadcast: (frame) => publisher.broadcast(frame),
});
if (bundleWatch && assessor) bundleWatch.onChange = (b) => { plugin = pluginOf(b); void assessor.rulesChanged(b); };
const harness = bundleWatch && assessor ? (cwd: string) => {
  void assessor.folderStarted(cwd);
  return { plugin: pluginOf(bundleWatch.current), append: appendFor(bundleWatch.current, claudeDir, (mine) => assessor.decidedLines(mine)) };
} : undefined;
const token = randomBytes(32).toString('hex');

const VERSION = String(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
let server: Server | undefined;

// ---------- What a client shows when something is wrong ----------
// The recent events (events.ts), for a client's diagnostic text; and whether Claude Code is there: the SDK's
// platform package with its CLI (sdk.ts bundledCli). Under the script a `no-claude` file in the Claude
// folder stands for a machine without it (a page check's).
const events = new Events({ about: () => ({ app: VERSION, claude: claudeFound() ? claudeCodeVersion() : null, os: osVersion() }) });
function claudeFound(): boolean {
  return scripted ? !existsSync(join(claudeDir, 'no-claude')) : bundledCli() !== null;
}
function claudeFrame(): object {
  const found = claudeFound();
  events.claude(found);
  return { t: 'claude', found };
}
const noClients = new Set<Client>();
// Shutdown: once the router refused, the pages get nothing more (a card cleared on the way out
// would flash away before "Reconnecting…").
let quiet = false;
const pages = () => (quiet ? noClients : server?.clients ?? noClients);
// The Dock badge: session-state.ts keeps the count as chats change; the shell polls
// GET /api/badge, and each change is logged.
const badge = new BadgeCounter((n) => log('badge', { n }));
const marks = new ReviewedMarks(store);
// The reading set (every open transcript) and the one sender of frames to the pages.
const transcripts = new Transcripts({
  claudeDir, home, log,
  onAssistant: (sid, mid, types) => sessions.landed(sid, mid, types),
  written: (sid) => store.state.written[sid],
  answerOf: (toolUseId) => store.state.answers[toolUseId],
  planOf: (toolUseId) => store.state.plans[toolUseId],
});
// The files Claude made (made-files.ts): which a page opened is kept with the reviewed marks.
const madeFiles = new MadeFiles({ home, isRead: (k) => marks.has(k), changed: (sid) => publisher.changed(sid) });
// The terminals of the runs Plumie holds a pty for (terms.ts), your `!` commands, and the read-only views of
// detached runs' files.
const terms = new Terms();
const publisher = new Publisher({
  transcripts, clients: pages, home, terms, log,
  tasksRoot: scripted ? join(claudeDir, 'tmp') : undefined, // the scripted SDK's running shells write under the fixture tree
  written: (sid) => store.state.written[sid],
  defaultModel: () => store.state.settings.model,
  reviewed: (id) => marks.has(id),
  badge,
  onRunning: (sid, r) => sessions.runningChanged(sid, r),
  onWorkEnded: (sid) => writer.workEnded(sid),
  layout: () => sessions.layout.get(),
  detached: (sid) => detached.of(sid),
  mem: (sid) => resources.memOf(sid),
  files: (sid, items, cwd) => madeFiles.files(sid, items, cwd, transcripts.get(sid)?.rev),
  badgeCounts,
});
// The slash menu and the model list per folder.
const menus = new Menus({ clients: pages, reply: (c, msg) => publisher.reply(c, msg), log, cacheFile: join(stateDir, 'menu-cache.json'), sdk, plugin: () => plugin });
// Claude-written titles and Now lines, after each turn and on open.
const writer = new Writer({
  store, stateDir, log, sdk,
  source: {
    title: (sid) => publisher.meta(sid)?.title,
    turns: (sid) => transcripts.turns(sid),
    resolve: (sid) => sessions.resolve(sid),
    changed: (sid) => publisher.changed(sid),
    work: (sid) => publisher.work(sid),
  },
});
// The terminals that hold chats, from the CLI's pid files (cli-terminals.ts). Under the
// script, its pretend CLIs; with --dry-run a take-over's signal is only logged.
const dryEnd = { ...realEnd, kill: (pid: number, signal: string) => log('terminals.dryKill', { pid, signal }) };
const terminals = new CliTerminals({
  dir: join(claudeDir, 'sessions'), log, probe: scripted?.probe, end: scripted?.end ?? (dryRun ? dryEnd : undefined),
});
const sessions = new Sessions({
  store, transcripts, publisher, log, sdk, home, now: scripted?.clock.now, timer: scripted?.clock.timer, pretendFolder: scripted?.pretendFolder,
  idleMs: ms('idle-ms'), terminals, terms, harness,
  // the idle end by view and memory pressure, and a Bash call's start or end (resources.ts, detached.ts)
  idleClass: (sid) => (resources.forced ? 'forced' : resources.pressed ? 'pressed' : resources.inView === sid ? 'view' : 'away'),
  onBash: () => detached.bash(),
  onTurnEnded: (sid) => writer.turnEnded(sid),
  onOpened: (sid) => writer.opened(sid),
  onClosed: (sid) => writer.closed(sid),
  onRekeyed: (from, to) => writer.rekeyed(from, to),
  written: writer.text,
  onWaiting: (sid) => writer.waitingChanged(sid),
  onCommands: (sid, commands) => {
    const folder = publisher.meta(sid)?.cwd;
    if (folder) menus.commandsChanged(folder, commands);
  },
  onSignedOut: (sid, cwd, on) => {
    if (on) events.signedOut(cwd, sessions.get(sid)?.status.detail.error ?? null);
  },
});
// The processes Claude left running past its Bash calls (detached.ts): found by the mark every session's
// process carries, again after a restart, one run per Bash call of the transcript; an orphaned Claude Code (the
// bundled CLI) is none.
const cli = bundledCli();
// A previous backend's Claude Code still running under launchd, with its tree (orphans.ts): ended once, now.
// Only of this state folder's sessions; not under the script (no CLI runs) nor --dry-run (a check signals nothing).
if (cli && !scripted && !dryRun) {
  const ours = new Set(store.state.open.map((e) => e.id));
  void reaper.track(endOrphans({ isClaude: (command) => command.includes(cli), ours: (sid) => ours.has(sid), log }));
}
const detached = new Detached({
  terms, log, resolve: (sid) => sessions.resolve(sid), wanted: (sid) => sessions.get(sid) !== undefined, calls: (sid) => transcripts.get(sid)?.bashCalls() ?? [],
  changed: (sid) => publisher.changed(sid), isClaude: (command) => !!cli && command.includes(cli), self: process.pid,
});
// A subagent that handed its report back with work the CLI still lists but no process runs (leftovers.ts): done.
// Under the script no Claude Code runs, so no `ps`: the fallback decides, at a check's pace.
const leftovers = new Leftovers({
  ids: () => transcripts.ids(), leftovers: (sid) => transcripts.get(sid)?.leftovers() ?? [],
  set: (sid, agent, at) => transcripts.setLeftover(sid, agent, at), root: (sid) => sessions.workRoot(sid), log,
  ...(scripted ? { list: async () => null, everyMs: 1000 } : {}),
});
// What the sessions cost the Mac (resources.ts): each one's memory, memory pressure, background priority for
// those not in view. Their processes: each Claude Code's tree and its live detached jobs'.
const resources = new Resources({
  stateDir, log,
  roots: () => sessions.pids().map(({ sid, pid }) => ({
    sid, pids: [...(pid ? [pid] : []), ...detached.of(sid).filter((d) => d.end === null).flatMap((d) => d.pids)],
  })),
  firstView: () => store.state.ui.current ?? null,
  resolve: (sid) => sessions.resolve(sid),
  changed: (sid) => publisher.changed(sid),
  broadcast: (frame) => publisher.broadcast(frame),
  onPressure: () => { writer.setPressure(resources); sessions.idleChanged(); },
  // a peer chat's idle end applies only now (session.ts armIdle), and the writer waits only now
  onForced: () => { writer.setPressure(resources); sessions.idleChanged(); },
  onView: () => sessions.idleChanged(),
});

// Something runs that the idle exit must not end: a turn, or one a process owes (a background subagent's report,
// status.ts settling), a subagent, a background shell or monitor (the ⌥⌘Q confirm's list), or a card waiting on an
// answer. The update restart waits on the same.
function busy(): boolean {
  const q = sessions.quitCheck();
  return q.running.length + q.background.length > 0 || sessions.settling().length > 0 || publisher.pending().length > 0;
}

// /mcp: a chat's MCP servers; sign-in and sign-out through the bundled CLI (the script's pretend one).
const mcp = new Mcp({ runner: scripted?.mcpRunner ?? cliRunner, probe: (cwd) => mcpProbe(sdk.query, cwd), send: (msg) => publisher.broadcast(msg), event: (e) => events.mcp(e), log });

// Page frames (router.ts): checked, one module acts, actions acked.
const fileRefs = new FileRefs({ home });
const thumbs = new Thumbs();
// What these keep per chat goes when the chat closes, and moves with it to a new id.
transcripts.listen({
  closed: (sid) => { fileRefs.forget(sid); madeFiles.forget(sid); thumbs.forget(sid); },
  rekeyed: (from, to) => { fileRefs.rekey(from, to); madeFiles.rekey(from, to); thumbs.forget(from); },
});
// A folder picker for a page with no native one (dev and checks, docs/WKWebView and AppKit.md "The folder picker"):
// the first line of <state>/pick-folder is the folder chosen; with no file there is none.
const pickFolder = (): { path?: string; error?: string } => {
  let line = '';
  try { line = readFileSync(join(stateDir, 'pick-folder'), 'utf8').split('\n')[0].trim(); } catch { /* none */ }
  return line ? { path: expand(line) } : { error: PICK_NONE };
};
const router = new Router({ sessions, transcripts, publisher, menus, mcp, terms, detached, store, marks, home, log, dryRun: dryRun || flags['no-open'], fileRefs, assessor: assessor ?? undefined, resources, pickFolder,
  events: () => events.frame(), claude: claudeFrame, madeFiles });

try {
  server = await startServer({
    port,
    token,
    webRoot: fileURLToPath(new URL('../../web/', import.meta.url)),
    page: daemon.page ?? undefined,
    log,
    onAuthed: (client) => {
      publisher.hello(client, { code: CODE, layout: sessions.layout.get(), menu: menus.all(), ui: store.state.ui, update: daemon.updatePending });
      publisher.reply(client, claudeFrame()); // whether Claude Code is there
      if (resources.pressed) publisher.reply(client, resources.frame()); // the memory warning line
    },
    quitCheck: () => quitSummary(sessions.quitCheck()),
    badge: () => badge.count,
    host: (q) => resources.setHost(hostOf(q)), // the shell's report of the Mac, with each badge poll
    ping: () => ({ code: CODE, v: PROTOCOL }),
    onStop: () => void daemon.stop('stopAll'),
    // "Restart Backend Now…": a handover at once, whatever runs (the shell asked first). Not under dev.sh.
    onRestart: flags['no-parent'] ? undefined : () => void daemon.handOver('restart'),
    image: async (sid, agent, ref, thumb) => {
      const own = ref.startsWith('draft:') || ref.startsWith('file:') || ref.startsWith('queued:');
      // a transcript image's thumbnail already made is served without reading its record again (thumbs.ts)
      const key = thumb && !own ? transcripts.imageKey(sessions.resolve(sid), agent, ref) : null;
      const where = key ? { sid: sessions.resolve(sid), key } : undefined;
      const kept = where ? thumbs.keptAt(where) : null;
      if (kept) return { status: 200, ...kept };
      const r = await (ref.startsWith('draft:') ? draftImage(store, sessions.resolve(sid), ref)
        : ref.startsWith('file:') ? fileRefs.image(sessions.resolve(sid), ref)
        : ref.startsWith('queued:') ? (sessions.get(sid)?.queuedImage(ref) ?? { status: 404 })
        : transcripts.image(sessions.resolve(sid), agent, ref));
      return thumb && r.status === 200 && r.type && r.body ? { status: 200, ...await thumbs.of({ type: r.type, body: r.body }, where) } : r; // the log's thumbnail (thumbs.ts)
    },
    onMessage: (client, msg) => router.handle(client, msg),
  });
} catch (e) {
  daemon.cannotListen(port, (e as NodeJS.ErrnoException).code ?? 'error');
}

// Ready first: the app loads the page while the open sessions' transcripts are read (a large one
// in slices, tail.ts), so the window isn't blank until every file is parsed. The daemon's stdout
// is daemon.log, so the token goes only to daemon.json (0600); dev.sh reads it from stdout.
if (flags['no-parent']) process.stdout.write(JSON.stringify({ port: (server as Server).port, token }) + '\n');
await daemon.ready({
  busy, pages: () => (server as Server).clients.size, broadcast: (msg) => publisher.broadcast(msg),
  refuse: () => { router.stop(); quiet = true; }, // actions still running are acked first
  stop: (handover) => {
    writer.stop();
    assessor?.stop();
    menus.stop();
    mcp.stop();
    terminals.stop();
    detached.stop();
    leftovers.stop();
    resources.stop();
    sessions.stop(handover); // a handover keeps the peer chats that ran, for the next backend to wake
    publisher.stop();
    transcripts.stop();
  },
  flush: () => store.close(),
  close: () => (server as Server).close(),
  // a changed bundle, read with the code every 10 s (a check's shorter reading too)
  read: bundleWatch ? () => bundleWatch.read() : undefined,
}, { port: (server as Server).port, token, version: VERSION, v: PROTOCOL });
terminals.start();
sessions.start();
detached.start();
leftovers.start();
resources.start();
void assessor?.start(); // your CLAUDE.md, once per daemon
scripted?.attach(sessions); // the scripted sessions' processes start
