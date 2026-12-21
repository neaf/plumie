// The app's identity, the one owner of every name the backend gives itself (docs/Daemon files.md,
// "The app's identity"):
// - name ("Plumie"): the app in user-facing sentences and in the stderr and log lines
// - id ("plumie"): the in-process MCP server (`mcp__plumie__<tool>`, own-tools.ts), the temp-file
//   prefix, the rules card's tag and its choice for the app's own rule (assess.ts, store.ts)
// - stateDir and logFile: the default state folder and event log; the shell names the state folder
//   itself with --state-dir (main.ts)
// - env ("PLUMIE_"): the prefix of the environment names it sets: PLUMIE_SESSION, the session mark
//   (detached.ts), PLUMIE_LOGIN_ENV (login-env.ts) and the login shell's begin marker
// Not here, on purpose: the predecessor's names that transcripts and state.json still hold, read as
// Plumie's (docs/Claude Code transcripts.md, "Quirk: transcripts hold the predecessor's names"), and
// the test and dev tooling's environment names (PLUMIE_TEST_RUN, PLUMIE_GOLDEN, PLUMIE_BUDGETS…).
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

export const APP: Identity = Object.freeze({
  name: 'Plumie',
  id: 'plumie',
  env: 'PLUMIE_',
  stateDir: '~/Library/Application Support/Plumie',
  logFile: '~/Library/Logs/Plumie/backend.log',
  mark: 'PLUMIE_SESSION',
  loginEnvFlag: 'PLUMIE_LOGIN_ENV',
  envBegin: '__PLUMIE_ENV_BEGIN__',
  mcpServer: 'plumie',
  tempPrefix: 'plumie-',
  defaultMode: 'auto',
});
