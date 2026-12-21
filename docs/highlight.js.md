# highlight.js

How the file preview highlights a file with the [highlight.js](https://highlightjs.org) npm package (11.13.0, `app/backend/package.json`), and what it does that the code works around. `highlight.ts` is the only module that calls it; `preview.ts` decides where it runs. It ships with the backend, so every Mac highlights with nothing to install. Sources: code, `preview.test.ts`, the page checks `preview` and `dark`, the package's `README.md` and `types/index.d.ts`, and one scripted batch on macOS 26 with Node 22.13.

## Calls

| Call | When | Used for |
|---|---|---|
| `hljs.getLanguage(name)` | each preview | the language of a file by its name, then its extension; `undefined` means plain text; its `name` is the reply's `lang` |
| `hljs.highlight(text, {language, ignoreIllegals: true})` | each preview of a known language | `.value`: the text escaped, tokens in `<span class="hljs-…">` |

- `import hljs from 'highlight.js'` loads every language the package has (194 in 11.13.0), about 0.1 s once per process.
- Never `highlightAuto`: a file whose language it doesn't know by name shows plain escaped text.
- Code: `highlight.ts` `languageOf`, `highlightLines`. Test: `preview.test.ts` ("highlight: …").

## Colours

- The backend writes classes, not colours, so one reply serves both themes: a theme change only swaps CSS variables, and the page asks for nothing.
- The values are copied from the package's `styles/github.css` (light, `preview.css`) and `styles/github-dark.css` (dark, `dark.css`) as `--hl-*` variables; the theme files are not loaded. The themes' plain text colour is left to the page's `--ink`.
- Code: `app/web/css/preview.css` (the variables and the `.pv-lines .hljs-*` rules), `app/web/css/dark.css`. Test: page checks `preview` (three or more token colours per theme, the keyword colour of each, for `.ts`, `.py`, `.swift`, `.md` and `.json`) and `dark` (four token colours).

## Quirk: a span crosses lines

- Symptom: a block comment or a template string over several lines would break the page's one-row-per-line split; a row would hold an unclosed span.
- Cause: `highlight` closes a span where the token ends, after any number of `\n`.
- Workaround: `byLine` closes every open span at a line's end and opens the same spans again on the next line, then drops spans left empty.
- Code: `highlight.ts` `byLine`. Test: `preview.test.ts` ("a span that crosses lines …").

## Quirk: highlighting is synchronous

- Symptom: a big file stalls the backend's event loop, and every chat's frames with it.
- Cause: `highlight` has no time limit and no async form (the README and typings name none). Measured: 250 KB of TypeScript takes about 0.09 s; 2 MB of JSON or XML about 2 s, and gives about 45 MB and 28 MB of HTML.
- Workaround: a text up to 128 K characters (`INLINE_CHARS`) is highlighted in the backend; a longer one in a child process (`highlight-child.ts`, the backend's own node with `--experimental-strip-types`) through `child.ts`, killed after 5 s (`HIGHLIGHT_TIMEOUT_MS`), its output capped at 256 MB. A timeout, a failure or a cut output gives plain text and logs `preview.highlightFailed`. A child costs about 0.2 s to start.
- Code: `preview.ts` `render`, `runHighlight`; `highlight-child.ts`. Test: `preview.test.ts` ("a long text is highlighted in the child …").

## Quirk: some extensions mean another language on a Mac

- Symptom: an Objective-C `.m` file would highlight as Mercury; `.jsonl`, `.htm` and file names such as `Gemfile` or `.zshrc` would show plain.
- Cause: highlight.js's aliases name `m` for Mercury and have no alias for these.
- Workaround: a small table of file names and extensions in front of its own names (`.m` Objective-C, `.jsonl` JSON, `.htm` HTML, `Makefile`, `Dockerfile`, `CMakeLists.txt`, Ruby's and the shells' file names). A name without an extension is never taken as a language name itself (a file named `go` is plain).
- Code: `highlight.ts` `NAMES`, `EXTS`, `languageOf`. Test: `preview.test.ts` ("the language from the file name …").

## Escaping

- `highlight` escapes `&`, `<`, `>`, `"` and `'` in the text itself. `highlightLines` still refuses output with any tag but its spans (`OTHER_TAG`: then plain text) and drops control characters.
- Code: `highlight.ts` `highlightLines`. Test: `preview.test.ts` ("tokens become hljs classes …"), page check `preview` ("escaped: no element but spans in the code").
