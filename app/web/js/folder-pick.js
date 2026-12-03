/* The Mac folder picker (Plumie P2.3, "Add a folder…"). In the app, the shell's NSOpenPanel through its `pickFolder`
   message handler, which answers the chosen folder's absolute path, or null when you cancel (WebView.swift). In a
   browser, where there is no shell (app/dev.sh, page checks), the backend's fallback: `pickFolder`, answered by
   `picked` with the first line of <state>/pick-folder (main.ts). Both in docs/WKWebView and AppKit.md, "The folder
   picker". One pick at a time; the answer is {path} (null: nothing chosen) or {error}. */
import { request } from "./connection.js";

let waiting = null; // the fallback's pick, until `picked`

export async function pickFolder() {
  const shell = window.webkit?.messageHandlers?.pickFolder;
  if (shell) {
    try { return { path: (await shell.postMessage({})) || null }; } catch { return { error: "The folder picker didn't open. Try again." }; }
  }
  if (waiting) return { error: "The folder picker is open already." };
  return new Promise(done => {
    waiting = done;
    if (!request({ t: "pickFolder" })) { waiting = null; done({ error: "Not connected, so the folder picker didn't open." }); }
  });
}

/* the fallback's answer (main.js) */
export function applyPicked(m) {
  const done = waiting; waiting = null;
  done?.(m.error ? { error: m.error } : { path: m.path || null });
}
/* a new hello: a pick asked on the old socket gets no answer */
export function pickAgain() { applyPicked({ path: null }); }
