#!/usr/bin/python3
"""Lists the AI sessions of an ai-notes area, and finds the ones its session log misses.

Usage: sessions.py AREA [--repo DIR] [--find] [--add] [--no-titles] [-v] [--home DIR] [--claude-dir DIR]
       sessions.py AREA --prune [--write] [--repo DIR] [--home DIR] [--claude-dir DIR]
       sessions.py --hook [--no-titles] [--home DIR]   (a Claude Code hook's JSON on stdin)

AREA is an area name (`.ai-notes/<AREA>/` under the repo root) or the area folder. It reads the area's
`sessions.md` and prints one line per session: date, host, id and the transcript path where the host's
files are found (Claude Code only; opencode's files are `unverified`). The last line is a summary.
-v adds the title, the working folder, what the session did and its subagents.

A session worked on an area when it or one of its subagents read or wrote a file in `.ai-notes/<area>/`
(FR-NOTES-20): a Read, Edit, Write or NotebookEdit call on such a file, or a Bash command that opens or
changes one (cat, sed, tee, a redirect, git add or mv, a script run on the area). A mention in text, tool
output, a listing (ls, find, git status), a grep or a link does not count.

--find also searches the local Claude Code transcripts for sessions that worked on the area but are not
in the log, and for log lines without an id that one of them can fill (same date and folder). It lists
them and writes nothing. --add writes them into `sessions.md` (with --no-titles, titles stay `-`).

--prune lists the lines the hook or --add wrote ("what it did" still `-`, or the --add marker) whose
session did not work on the area under that rule, by line, date and id; --write removes them. A line with
a real summary or a subagent line is never touched, and one without a local transcript is kept.

--hook is the session log hook (FR-NOTES-18) that install.py puts on Claude Code's SessionEnd and
PreCompact: from the hook's `session_id`, `transcript_path` and `cwd` it finds the areas under the
repository root (`.ai-notes/*/`) the session worked on, and adds the session's line to each area's
`sessions.md` when the id is not in it yet, with "what it did" left `-`. It writes nothing for other
areas, commits nothing, prints at most one line, and exits 0 on any error.

It reads only transcript paths, dates, working folders and titles, and never prints transcript content.
Exit 0, 2 bad arguments.
"""
import argparse, json, re, shlex, subprocess, sys
from pathlib import Path

# -I drops the script's folder from sys.path; resolve() follows the skill link (topics/macOS Python.md).
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "harness-common" / "scripts"))
import claude_code  # noqa: E402
import git  # noqa: E402

LOG = "sessions.md"
NOTES = ".ai-notes"
NO_ID = "?"
NONE = "-"
FOUND = "(found by sessions.py --find; what it did not written yet)"
HEADER = ("# Sessions\n\nOne line per AI session that worked on this area, oldest first. "
          "Format and rules: the ai-notes skill, \"Session log\".\n\n")
SESSION = re.compile(r"^- (\d{4}-\d{2}-\d{2}) \| ([^|]+?) \| ([^|]+?) \| ([^|]+?) \| ([^|]*?) \| ?(.*)$")
SUBAGENT = re.compile(r"^\s+- subagent \| ([^|]+?) \| ?(.*)$")


class Usage(Exception):
    """A bad argument: one line, exit 2."""


def parse(text):
    """The log's sessions: dicts with line (0-based), date, host, id, folder, title, did and subagents."""
    sessions = []
    for number, line in enumerate(text.splitlines()):
        match = SESSION.match(line)
        if match:
            date, host, sid, folder, title, did = (g.strip() for g in match.groups())
            sessions.append({"line": number, "date": date, "host": host, "id": sid, "folder": folder,
                             "title": title or NONE, "did": did, "subagents": []})
            continue
        match = SUBAGENT.match(line)
        if match and sessions:
            sessions[-1]["subagents"].append({"id": match.group(1).strip(), "did": match.group(2).strip()})
    return sessions


def is_claude_code(host):
    return "claude code" in host.lower()


def tilde(path, home):
    text, base = str(path), str(home)
    return "~" + text[len(base):] if text == base or text.startswith(base + "/") else text


def area_folder(area, repo):
    path = Path(area).expanduser()
    if path.is_dir() and path.parent.name == NOTES:
        return path.resolve()
    if "/" in area:
        raise Usage(f"no area folder: {area}")
    try:
        root = Path(git.Git(repo).call("rev-parse", "--show-toplevel")[1].strip())
    except git.GitError as error:
        raise Usage(f"not a git repository: {error}") from None
    path = root / NOTES / area
    if not path.is_dir():
        raise Usage(f"no area folder: {path}")
    return path.resolve()


def clean(text):
    return " ".join(str(text).replace("|", "/").split()) or NONE


# What counts as working on an area (FR-NOTES-20): a file tool on a file inside `.ai-notes/<area>/`, or a
# shell command that opens or changes something there. Listings, searches and mentions never count.
IN_AREA = re.compile(r"(?:^|/)\.ai-notes/([A-Za-z0-9][A-Za-z0-9._-]*)(/[^\s'\"`]*)?$")
FILE_COMMANDS = {"cat", "head", "tail", "less", "more", "bat", "sed", "awk", "tee", "cp", "mv", "rm", "rmdir",
                 "touch", "mkdir", "ln", "truncate", "vi", "vim", "nano", "open", "diff", "cmp", "jq", "source", "."}
RUNNERS = {"python", "python3", "sh", "bash", "zsh", "node", "perl", "ruby"}
GIT_CHANGES = {"add", "mv", "rm", "restore", "checkout"}
AREA_SCRIPTS = {"sessions.py", "run_state.py"}  # the skills' scripts that take an area name as an argument
PREFIXES = {"sudo", "env", "command", "exec", "time", "nohup"}
HEREDOC = re.compile(r"<<-?\s*(['\"]?)([A-Za-z_][A-Za-z0-9_]*)\1")


def shell_words(command):
    """The command's words, with `;`, `&&`, `|`, newlines and redirects as their own words, heredoc bodies cut."""
    lines, delimiter = [], None
    for line in command.split("\n"):
        if delimiter:
            delimiter = None if line.strip() == delimiter else delimiter
            continue
        lines.append(line)
        found = HEREDOC.findall(line)
        delimiter = found[-1][1] if found else None
    text = "\n".join(lines)
    try:
        lexer = shlex.shlex(text, posix=True, punctuation_chars="();<>|&\n")
        lexer.whitespace, lexer.whitespace_split, lexer.commenters = " \t\r", True, ""
        return list(lexer)
    except ValueError:
        return re.findall(r"[^\s;&|<>()]+|[;&|<>()\n]+", text)


def shell_targets(command, cwd):
    """(paths, names) a shell command opens or changes: the paths, relative ones joined to the folder `cd` or
    `cwd` gives, and the bare words given to one of AREA_SCRIPTS (an area name such as `sessions.py <area>`)."""
    paths, names, base = [], [], cwd or ""
    join = lambda word: word if word.startswith(("/", "~")) or not base else f"{base.rstrip('/')}/{word}"  # noqa: E731
    simple, comment = [], False
    for word in shell_words(command) + [";"]:
        if comment:
            comment = word != "\n"
            continue
        if word.startswith("#") and not simple:
            comment = True
            continue
        if word and set(word) <= set("<>&|") and set(word) & set("<>"):
            simple.append(None)  # a redirect: the next word is its target
            continue
        if word and set(word) <= set(";&|()\n"):
            base = run_simple(simple, paths, names, join) or base
            simple = []
            continue
        simple.append(word)
    return paths, names


def run_simple(words, paths, names, join):
    """Collect the targets of one simple command into `paths` and `names`; returns the new folder of a `cd`."""
    plain = []
    for index, word in enumerate(words):
        if word is None:
            continue
        if index and words[index - 1] is None:
            if not word.isdigit():
                paths.append(join(word))
            continue
        plain.append(word)
    while plain and (plain[0] in PREFIXES or re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*=.*", plain[0])):
        plain.pop(0)
    if not plain:
        return None
    program, args = Path(plain[0]).name, [w for w in plain[1:] if not w.startswith("-")]
    if program == "cd":
        return join(args[0]) if args else None
    if program == "git":
        rest = plain[1:]
        while rest and rest[0].startswith("-"):
            rest = rest[2:] if rest[0] in ("-C", "-c") else rest[1:]
        if rest and rest[0] in GIT_CHANGES:
            paths.extend(join(w) for w in rest[1:] if not w.startswith("-"))
        return None
    script = program
    if program in RUNNERS and args:
        script = Path(args[0]).name
    elif program in RUNNERS:
        return None
    if script in AREA_SCRIPTS:
        names.extend(args)
    if program in FILE_COMMANDS or program in RUNNERS or script.endswith((".py", ".sh")):
        paths.extend(join(w) for w in args)
    return None


def used_areas(transcript, names):
    """The names among `names` whose `.ai-notes/<name>/` the session or one of its subagents read or wrote."""
    wanted, found = set(names), set()
    for kind, value, cwd in claude_code.tool_calls(transcript, NOTES.encode()):
        if kind == "file":
            match = IN_AREA.search(value)
            if match and match.group(2) and len(match.group(2)) > 1:
                found.add(match.group(1))
        else:
            paths, words = shell_targets(value, cwd)
            found.update(m.group(1) for m in map(IN_AREA.search, paths) if m)
            found.update(w for w in words if w in wanted)
        found &= wanted
        if found == wanted:
            break
    return found


def run(args):
    home = Path(args.home).expanduser() if args.home else Path.home()
    config = Path(args.claude_dir).expanduser() if args.claude_dir else claude_code.config_dir(home)
    folder = area_folder(args.area, args.repo)
    log = folder / LOG
    text = log.read_text() if log.is_file() else ""
    sessions = parse(text)
    files = claude_code.transcripts(config)

    out, found, no_id, subagents = [], 0, 0, 0
    for s in sessions:
        path = files.get(s["id"]) if is_claude_code(s["host"]) else None
        found += bool(path)
        no_id += s["id"] == NO_ID
        where = tilde(path, home) if path else ("no id" if s["id"] == NO_ID else
                                                "no transcript found" if is_claude_code(s["host"]) else
                                                "transcripts unverified for this host")
        out.append(f"{s['date']}  {s['host']}  {s['id']}  {where}")
        if args.verbose:
            title = s["title"]
            if title == NONE and path:
                title = claude_code.transcript_facts(path)["title"] or NONE
            out.append(f"    title: {title} | folder: {s['folder']} | did: {s['did'] or NONE}")
        for sub in s["subagents"]:
            subagents += 1
            if args.verbose:
                spath = claude_code.subagent_transcript(path, sub["id"]) if path else None
                out.append(f"    subagent {sub['id']}  {tilde(spath, home) if spath else NONE}  {sub['did'] or NONE}")
    if out:
        print("\n".join(out))
    print(f"{folder.name}: {len(sessions)} sessions, {found} with transcripts, {no_id} without id, "
          f"{subagents} subagents ({tilde(log, home)}{'' if log.is_file() else ', no log yet'})")
    if args.prune:
        return prune(folder, log, text, sessions, files, args.write, home)
    if not (args.find or args.add):
        return 0

    needle = f"{NOTES}/{folder.name}"
    known = {s["id"] for s in sessions}
    candidates = []
    for sid, path in files.items():
        if sid in known:
            continue
        if used_areas(path, [folder.name]):
            candidates.append(dict(claude_code.transcript_facts(path), id=sid, path=path))
    candidates.sort(key=lambda c: (c["date"] or "", c["id"]))
    fills = {}
    for s in sessions:
        if s["id"] != NO_ID:
            continue
        same = [c for c in candidates if c["date"] == s["date"] and c["cwd"]
                and tilde(c["cwd"], home) == s["folder"] and c["id"] not in fills.values()]
        if len(same) == 1:
            fills[s["line"]] = same[0]["id"]
    filling = set(fills.values())
    new = [c for c in candidates if c["id"] not in filling]
    for line, sid in fills.items():
        print(f"fill: line {line + 1} -> {sid}")
    for c in new:
        print(f"not in log: {c['date']}  {c['id']}  {tilde(c['cwd'], home) if c['cwd'] else NONE}  "
              f"{c['title'] or NONE}  {tilde(c['path'], home)}")
    if not args.add:
        print(f"{len(new)} sessions read or wrote {needle} and are not in the log, {len(fills)} fill a missing id"
              + ("; --add writes them" if new or fills else ""))
        return 0

    lines = text.splitlines() if text else HEADER.rstrip("\n").split("\n") + [""]
    for line, sid in fills.items():
        s = next(x for x in sessions if x["line"] == line)
        lines[line] = (f"- {s['date']} | {s['host']} | {sid} | {s['folder']} | "
                       f"{s['title']} | {s['did']}").rstrip()
    for c in new:
        title = NONE if args.no_titles else clean(c["title"] or NONE)
        folder_text = clean(tilde(c["cwd"], home)) if c["cwd"] else NONE
        lines.append(f"- {c['date']} | Claude Code | {c['id']} | {folder_text} | {title} | {FOUND}")
    log.write_text("\n".join(lines) + "\n")
    print(f"added {len(new)} lines, filled {len(fills)} ids in {tilde(log, home)}")
    return 0


def prune(folder, log, text, sessions, files, write, home):
    """--prune: the lines the hook or --add wrote (what it did `-` or FOUND, no subagent line) whose session
    never read or wrote the area. Prints ids and dates only; removes them only with `write`."""
    wrong, unknown = [], 0
    for s in sessions:
        if not (is_claude_code(s["host"]) and s["id"] != NO_ID and s["did"] in ("", NONE, FOUND)
                and not s["subagents"]):
            continue
        path = files.get(s["id"])
        if not path:
            unknown += 1
        elif folder.name not in used_areas(path, [folder.name]):
            wrong.append(s)
    for s in wrong:
        print(f"prune: line {s['line'] + 1}  {s['date']}  {s['id']}")
    summary = (f"{len(wrong)} lines the hook or --add wrote for sessions that never read or wrote "
               f"{NOTES}/{folder.name}, {unknown} kept without a transcript")
    if not write:
        print(summary + ("; --write removes them" if wrong else ""))
        return 0
    drop = {s["line"] for s in wrong}
    if drop:
        log.write_text("".join(line for number, line in enumerate(text.splitlines(keepends=True))
                               if number not in drop))
    print(f"{summary}; removed {len(drop)} lines from {tilde(log, home)}")
    return 0


def repo_root(cwd):
    """The git top level of `cwd`, else `cwd` itself. One quick git call, no git.py retries."""
    try:
        done = subprocess.run(["git", "-C", str(cwd), "rev-parse", "--show-toplevel"], capture_output=True,
                              text=True, timeout=2, stdin=subprocess.DEVNULL)
        if done.returncode == 0 and done.stdout.strip():
            return Path(done.stdout.strip())
    except (OSError, subprocess.SubprocessError):
        pass
    return Path(cwd)


def hook(data, home, no_titles=False):
    """Log the hook's session in every area it read or wrote. Returns the line to print, or None."""
    sid, transcript, cwd = (data.get(k) for k in ("session_id", "transcript_path", "cwd"))
    if not (isinstance(sid, str) and re.fullmatch(r"[A-Za-z0-9_-]+", sid) and isinstance(transcript, str)
            and isinstance(cwd, str) and Path(transcript).is_file() and Path(cwd).is_dir()):
        return None
    notes = repo_root(cwd) / NOTES
    if not notes.is_dir():
        return None
    areas = {d.name: d for d in notes.iterdir() if d.is_dir() and not d.name.startswith(".")}
    touched = sorted(used_areas(transcript, areas))
    facts, logged = None, []
    for name in touched:
        log = areas[name] / LOG
        text = log.read_text() if log.is_file() else ""
        if any(s["id"] == sid for s in parse(text)):
            continue
        if facts is None:
            facts = claude_code.transcript_facts(transcript)
        title = NONE if no_titles else clean(facts["title"] or NONE)
        line = (f"- {facts['date']} | Claude Code | {sid} | {clean(tilde(facts['cwd'] or cwd, home))} | "
                f"{title} | {NONE}")
        body = text if text else HEADER
        log.write_text(body + ("" if body.endswith("\n") else "\n") + line + "\n")
        logged.append(name)
    if not logged:
        return None
    where = ", ".join(f"{NOTES}/{name}/{LOG}" for name in logged)
    return f"Session log: added this session's line to {where}; rewrite its last field, `-`, to what it did."


def run_hook(args, stdin):
    """The --hook mode: never fails the host. Exit 0 and at most one line, whatever happens."""
    try:
        data = json.loads(stdin.read(1_000_000) or "{}")
        home = Path(args.home).expanduser() if args.home else Path.home()
        line = hook(data, home, args.no_titles) if isinstance(data, dict) else None
        if line:
            print(line)
    except Exception:  # noqa: BLE001  a hook must never break the session (FR-NOTES-18)
        pass
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("area", nargs="?", help="the area name, or the area folder")
    parser.add_argument("--hook", action="store_true", help="the session log hook: a Claude Code hook's JSON on stdin")
    parser.add_argument("--repo", default=".", help="a folder inside the repository (default: here)")
    parser.add_argument("--find", action="store_true", help="list sessions that mention the area, not in the log")
    parser.add_argument("--add", action="store_true", help="with --find: write them into sessions.md")
    parser.add_argument("--no-titles", action="store_true", help="with --add: write `-` for each title")
    parser.add_argument("--prune", action="store_true",
                        help="list hook-written lines whose session never read or wrote the area")
    parser.add_argument("--write", action="store_true", help="with --prune: remove them from sessions.md")
    parser.add_argument("-v", "--verbose", action="store_true", help="titles, folders, what each did, subagents")
    parser.add_argument("--home", help="the home folder (default: yours)")
    parser.add_argument("--claude-dir", help="Claude Code's config folder (default: $CLAUDE_CONFIG_DIR or ~/.claude)")
    args = parser.parse_args(argv)
    if args.hook:
        return run_hook(args, sys.stdin)
    if not args.area:
        parser.error("the area is required, unless --hook")
    if args.write and not args.prune:
        parser.error("--write goes with --prune")
    try:
        return run(args)
    except Usage as error:
        print(f"sessions.py: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
