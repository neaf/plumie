// The app's identity, the one owner of every name the backend gives itself. Two apps run this same
// backend code (Synopia and Plumie, a fork with another page and shell); each shell passes its name at
// start-up as `--app <Name>` (docs/Daemon files.md, "The app's identity"). Without the flag it is Synopia,
// with exactly the names Synopia always had. Every other name follows from the one given:
// - name ("Synopia"): the app in user-facing sentences and in the stderr and log lines
// - id ("synopia"): the in-process MCP server (`mcp__synopia__<tool>`, agent-tools.ts), the temp-file
//   prefix, the rules card's tag and its choice for the app's own rule (assess.ts, store.ts)
// - stateDir and logFile: ~/Library/Application Support/<name> and ~/Library/Logs/<name>/backend.log
// - env ("SYNOPIA_"): the prefix of the environment names it sets: <env>SESSION, the session mark
//   (detached.ts), <env>LOGIN_ENV (login-env.ts) and the login shell's begin marker
// Not here, on purpose: the `<synopia-moved` transcript tag (claude-jsonl.ts), which both apps read in
// each other's transcripts, and the test and dev tooling's environment names (SYNOPIA_TEST_RUN,
// SYNOPIA_GOLDEN, SYNOPIA_PERF…), which belong to this code, not to either app.
// Read from process.argv when this module loads, so that the modules' constants can use it; main.ts
// declares the flag and exits on a bad one (APP_ERROR).
export type Identity = {
  name: string;
  id: string;
  stateDir: string; // with a leading ~/
  logFile: string; // with a leading ~/
  env: string;
  mark: string;
  loginEnvFlag: string;
  envBegin: string;
  mcpServer: string;
  tempPrefix: string;
  // The permission mode a new chat starts in where its folder's settings allow it; null: the user's own setting applies.
  defaultMode: string | null;
};

export const DEFAULT_APP = 'Synopia';
const NAME = /^[A-Z][A-Za-z0-9]{0,31}$/;

export function identityOf(name: string): Identity {
  const id = name.toLowerCase(), env = `${name.toUpperCase()}_`;
  return {
    name, id, env,
    stateDir: `~/Library/Application Support/${name}`,
    logFile: `~/Library/Logs/${name}/backend.log`,
    mark: `${env}SESSION`,
    loginEnvFlag: `${env}LOGIN_ENV`,
    envBegin: `__${env}ENV_BEGIN__`,
    mcpServer: id,
    tempPrefix: `${id}-`,
    defaultMode: name === 'Plumie' ? 'auto' : null,
  };
}

// The value of `--app` in argv (`--app X` or `--app=X`), or undefined.
export function appFlag(argv: readonly string[]): string | undefined {
  let v: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--app') v = argv[++i] ?? '';
    else if (argv[i].startsWith('--app=')) v = argv[i].slice('--app='.length);
  }
  return v;
}

// The identity of `--app` in argv, or the error that makes it a bad argument.
export function identityFrom(argv: readonly string[]): { app: Identity; error: string | null } {
  const v = appFlag(argv);
  if (v === undefined) return { app: identityOf(DEFAULT_APP), error: null };
  if (!NAME.test(v)) return { app: identityOf(DEFAULT_APP), error: `bad --app ${v} (a name like ${DEFAULT_APP})` };
  return { app: identityOf(v), error: null };
}

const read = identityFrom(process.argv.slice(2));
export const APP: Identity = read.app;
export const APP_ERROR: string | null = read.error;
