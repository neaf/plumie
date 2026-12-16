#!/usr/bin/python3
"""Lists the AI sessions of an ai-notes area, and finds the ones its session log misses.

Usage: sessions.py AREA [--repo DIR] [--find] [--add] [--no-titles] [-v] [--home DIR] [--claude-dir DIR]
       sessions.py --hook [--no-titles] [--home DIR]   (a Claude Code hook's JSON on stdin)

AREA is an area name (`.ai-notes/<AREA>/` under the repo root) or the area folder. It reads the area's
`sessions.md` and prints one line per session: date, host, id and the transcript path where the host's
files are found (Claude Code only; opencode's files are `unverified`). The last line is a summary.
-v adds the title, the working folder, what the session did and its subagents.

--find also searches the local Claude Code transcripts for sessions that mention `.ai-notes/<area>` but
are not in the log, and for log lines without an id that one of them can fill (same date and folder). It
lists them and writes nothing. --add writes them into `sessions.md` (with --no-titles, titles stay `-`).

--hook is the session log hook (FR-NOTES-18) that install.py puts on Claude Code's SessionEnd and
PreCompact: from the hook's `session_id`, `transcript_path` and `cwd` it finds the areas under the
repository root (`.ai-notes/*/`) that the transcript or its subagents' mention, and adds the session's line
to each area's `sessions.md` when the id is not in it yet, with "what it did" left `-`. It writes nothing
for other areas, commits nothing, prints at most one line, and exits 0 on any error.

It reads only transcript paths, dates, working folders and titles, and never prints transcript content.
Exit 0, 2 bad arguments.
"""
import argparse, json, re, subprocess, sys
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
    if not (args.find or args.add):
        return 0

    needle = f"{NOTES}/{folder.name}"
    known = {s["id"] for s in sessions}
    candidates = []
    for sid, path in files.items():
        if sid in known:
            continue
        facts = claude_code.transcript_facts(path, [needle])
        if facts["mentions"]:
            candidates.append(dict(facts, id=sid, path=path))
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
        print(f"{len(new)} sessions mention {needle} and are not in the log, {len(fills)} fill a missing id"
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
    """Log the hook's session in every area its transcript mentions. Returns the line to print, or None."""
    sid, transcript, cwd = (data.get(k) for k in ("session_id", "transcript_path", "cwd"))
    if not (isinstance(sid, str) and re.fullmatch(r"[A-Za-z0-9_-]+", sid) and isinstance(transcript, str)
            and isinstance(cwd, str) and Path(transcript).is_file() and Path(cwd).is_dir()):
        return None
    notes = repo_root(cwd) / NOTES
    if not notes.is_dir():
        return None
    areas = {d.name: d for d in notes.iterdir() if d.is_dir() and not d.name.startswith(".")}
    touched = sorted(claude_code.mentioned_areas(transcript, areas))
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
    parser.add_argument("-v", "--verbose", action="store_true", help="titles, folders, what each did, subagents")
    parser.add_argument("--home", help="the home folder (default: yours)")
    parser.add_argument("--claude-dir", help="Claude Code's config folder (default: $CLAUDE_CONFIG_DIR or ~/.claude)")
    args = parser.parse_args(argv)
    if args.hook:
        return run_hook(args, sys.stdin)
    if not args.area:
        parser.error("the area is required, unless --hook")
    try:
        return run(args)
    except Usage as error:
        print(f"sessions.py: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
