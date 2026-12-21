# bat

How the file preview uses [bat](https://github.com/sharkdp/bat) to highlight a file, and what bat does that the code works around. `preview.ts` is the only module that runs it. bat is optional: without it, or when it fails, the preview shows the file as plain escaped text. Sources: code, `preview.test.ts`, the page check `preview`, `bat --help` and `bat --list-themes`.

## Calls

| Call | When | Output read |
|---|---|---|
| `bat --no-config --list-languages --color=never` | once, at the backend's start | `Name:ext,ext` lines, keyed by lower-case extension or file name (`parseLanguages`) |
| `bat --no-config --color=always --theme=<theme> --style=plain --paging=never --wrap=never [--line-range=:<MAX_LINES>] --file-name=<base> -` | each preview, the text on stdin | ANSI SGR colour codes, turned into spans by `ansiToHtml` |

- Every call goes through `child.ts` `runChild` ([macOS](macOS.md#child-commands)) with no shell, a 5 s limit (`BAT_TIMEOUT_MS`, then SIGTERM and SIGKILL) and, for the highlight, a 256 MB output cap. A bat that can't start settles with its error.
- The file is read off the event loop before bat runs (`preview.ts` `readHead`), at most 2 MB.
- `--no-config` keeps the user's bat config out, so the output depends only on these flags.
- `--file-name` picks the syntax from the name; the text itself comes on stdin.
- Code: `preview.ts` `loadBat`, `parseLanguages`, `batArgs`, `runBat`, `render`. Test: `preview.test.ts`.

## Quirk: no GitHub Dark theme

- Symptom: the dark preview would not match the GitHub-like palette of the rest of the page.
- Cause: bat ships `GitHub` but no GitHub Dark (`bat --list-themes`).
- Workaround: `Coldark-Dark` for dark mode. It has GitHub Dark's blues and purples, and every colour of it, comments included, keeps about 4.3:1 contrast or more on the dark panel. The contrast figure is `unverified`: compute it from each `Coldark-Dark` colour against the dark panel colour in `dark.css`.
- Code: `preview.ts` `BAT_THEME`. Test: page check `preview` (its keyword colour per theme, `PLUMIE_CDP_THEME=dark`).

## Quirk: the colour depth follows the environment

- Symptom: the same file highlights with other colours depending on how the backend was started.
- Cause: bat picks 24-bit colour or an 8-bit palette from `COLORTERM`, which an app started from the Dock and a terminal set differently.
- Workaround: every highlight call runs with `COLORTERM=truecolor`, so the output is always 24-bit, which `ansiToHtml` maps exactly.
- Code: `preview.ts` `batEnv`. Test: `preview.test.ts` ("bat always runs with COLORTERM=truecolor").

## Quirk: bat is not on an app's PATH

- Symptom: no highlighting when the app was started from the Dock, though `bat` works in a terminal.
- Cause: an app started from the Dock gets launchd's short PATH ([macOS](macOS.md#quirk-finder-launched-apps-lack-the-shells-path)).
- Workaround: `findBat` looks on PATH, then in `/opt/homebrew/bin` and `/usr/local/bin`.
- Code: `preview.ts` `findBat`.

## Quirk: Ubuntu names it `batcat`

- Symptom: the `preview` page check finds no highlighting on Linux CI.
- Cause: Ubuntu's package installs the binary as `batcat`; `findBat` looks only for `bat`.
- Workaround: the CI workflow installs Ubuntu's `bat` and links `/usr/bin/batcat` as `/usr/local/bin/bat`.
- Code: `.github/workflows/check.yml` (the bat step). Source: the workflow's comment and the Ubuntu package's file list.

## Quirk: a bat that fails looks like no bat

- Symptom: the preview shows plain text, and the page check `preview` fails "highlighted with several bat theme colours", while `which bat` finds one.
- Cause: the `bat` found does not run. On the author's Mac on 2026-12-21, Homebrew's bat exited at start because the dynamic loader could not find a library one of its dependencies links (`dyld: Library not loaded: …/libllhttp…`). The `--list-languages` call at start then fails.
- Workaround: none in code, by design: a failed start logs `preview.noBat` and every preview is plain text; a failed highlight logs `preview.batFailed` with its exit code. That preview is plain text, unless bat wrote a line for every line of the text before it failed (`batUsable`): then its colours are kept (`kept: true`). A timeout, a cut output or no start is always plain. Fix the install (`bat --version` must print a version), then restart the backend.
- Code: `preview.ts` `loadBat`, `render`, `batUsable`. Test: `preview.test.ts` ("bat output is converted …", "bat runs through child.ts …"). Source: `bat --version` on that machine.

## Escaping

- `ansiToHtml` escapes every text run itself and keeps only colour, weight, italics and underline from the SGR codes; other escape sequences and control characters are dropped.
- `preview.test.ts` pins bat output that already holds `&lt;` as text, which then shows as `&lt;` (escaped again). Whether bat ever writes entities is `unverified`: highlight a file that holds `<` and `&` with the call above and look for `&` in the output.
- Code: `preview.ts` `ansiToHtml`, `escapeHtml`. Test: `preview.test.ts`.
