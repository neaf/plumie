#!/usr/bin/python3
"""Finds a skill's run-state folder under `.ai-notes/`, and moves a run from its old root folder there.

Usage: run_state.py attack-plan SLUG [--repo DIR] [--home DIR]
       run_state.py rearch [--repo DIR] [--home DIR]

Run state lives under `.ai-notes/` (references/state.md "Where run state lives"): an attack plan in
`.ai-notes/<slug>/`, a rearchitecture in `.ai-notes/rearch/`. Runs started before 2026-12-10 sit in
`.attack-plan/<slug>/` or `.rearch/`. Run at a skill's start, from the repo, it prints one line whose
second word is the folder the skill uses:

  use .ai-notes/<x>/             the run is there (an old folder beside it is left as it is, and said)
  new .ai-notes/<x>/             no run yet: the skill creates it there
  moved .ai-notes/<x>/ from ...  the old folder was moved: `git mv` when tracked, a plain move when not,
                                 with the exclude lines and the paths inside its files updated
  kept <old folder>: <why>       not moved: a live session uses it, or a name exists in both places

A live session uses the old folder when a running Claude Code process (`~/.claude/sessions/<pid>.json`),
other than this one (`$CLAUDE_CODE_SESSION_ID`), is listed in the run's `sessions.md`, or works in this
repo and its transcript names the old folder. Exit 0, 2 bad arguments.
"""
import argparse, os, re, shutil, sys
from pathlib import Path

# -I drops the script's folder from sys.path; resolve() follows the skill link (topics/macOS Python.md).
sys.path.insert(0, str(Path(__file__).resolve().parent))
import claude_code  # noqa: E402
import git  # noqa: E402

NOTES = ".ai-notes"
# Legacy roots, until every run is moved: (old root, per run folder?).
LEGACY = {"attack-plan": (".attack-plan", True), "rearch": (".rearch", False)}
RESUME = "STATE.md"
LOG = "sessions.md"
SESSION_ID = re.compile(r"^- \d{4}-\d{2}-\d{2} \| [^|]+? \| ([^|]+?) \|", re.MULTILINE)
SLUG = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*")


class Usage(Exception):
    """A bad argument: one line, exit 2."""


def places(kind, slug):
    """(old folder, new folder), repo-relative without a trailing slash."""
    root, per_run = LEGACY[kind]
    if per_run:
        if not slug or not SLUG.fullmatch(slug) or slug == "rearch":
            raise Usage(f"bad slug: {slug!r}")
        return f"{root}/{slug}", f"{NOTES}/{slug}"
    if slug:
        raise Usage("rearch takes no slug")
    return root, f"{NOTES}/rearch"


def repo_root(start):
    try:
        return Path(git.Git(start).out("rev-parse", "--show-toplevel")).resolve()
    except git.GitError as error:
        raise Usage(f"not a git repository: {error}") from None


def logged_ids(*folders):
    ids = set()
    for folder in folders:
        try:
            ids |= {m.strip() for m in SESSION_ID.findall((folder / LOG).read_text(errors="replace"))}
        except OSError:
            pass
    return ids - {"?"}


def worktrees(repo):
    paths = [Path(line[9:]).resolve() for line in repo.out("worktree", "list", "--porcelain").splitlines()
             if line.startswith("worktree ")]
    return paths or [Path(repo.cwd).resolve()]


def inside(path, roots):
    try:
        full = Path(path).expanduser().resolve()
    except (OSError, RuntimeError):
        return False
    return any(full == r or r in full.parents for r in roots)


def live_user(root, old, new, home):
    """The first live session, other than this one, that uses the old folder: {'pid', 'id', 'cwd'} or None."""
    config = claude_code.config_dir(home)
    own = os.environ.get("CLAUDE_CODE_SESSION_ID")
    ids = logged_ids(root / old, root / new)
    others = [s for s in claude_code.live_sessions(config) if not (own and s["id"] == own)]
    for session in others:
        if session["id"] in ids:
            return session
    candidates = [s for s in others if s["id"] and s["cwd"]]
    trees = worktrees(git.Git(root)) if candidates else []
    in_repo = [s for s in candidates if inside(s["cwd"], trees)]
    if not in_repo:
        return None
    paths = claude_code.transcripts(config)
    for session in in_repo:
        path = paths.get(session["id"])
        if path and claude_code.transcript_facts(path, [old + "/", str(root / old)])["mentions"]:
            return session
    return None


def rewrite(text, old_dir, new_dir, old_root, new_root, old, new):
    """The text with paths to the old place pointed at the new one: `../` paths re-based, names replaced."""
    name = re.escape(old)
    pattern = re.compile(r"(?<![\w./-])((?:\.\./)+[^\s)\]\"'`<>]*)|(?<![\w.-])" + name + r"(?![\w-])")

    def fix(match):
        if match.group(1) is None:
            return new
        link = match.group(1)
        target = Path(os.path.normpath(old_dir / link))
        if target == old_root or old_root in target.parents:
            target = new_root / target.relative_to(old_root)
        fixed = os.path.relpath(target, new_dir) + ("/" if link.endswith("/") else "")
        return fixed if os.path.normpath(fixed) != os.path.normpath(link) else link

    return pattern.sub(fix, text)


def exclude_file(repo, root):
    path = Path(repo.out("rev-parse", "--git-path", "info/exclude"))
    return path if path.is_absolute() else root / path


def ignored(repo, rel):
    return repo.call("check-ignore", "-q", rel + "/", ok=(0, 1))[0] == 0


def move(root, kind, old, new):
    """Moves the old folder's entries into the new one and returns the summary after `from <old>/`."""
    repo = git.Git(root)
    tracked = bool(repo.out("ls-files", "--", old))
    was_ignored = not tracked and ignored(repo, old)
    (root / new).mkdir(parents=True, exist_ok=True)
    moved = []
    for entry in sorted((root / old).iterdir()):
        rel = f"{old}/{entry.name}"
        if tracked and not entry.is_symlink() and repo.out("ls-files", "--", rel):
            repo.call("mv", "-k", rel, f"{new}/{entry.name}")
        if entry.exists() or entry.is_symlink():
            shutil.move(str(entry), str(root / new / entry.name))
        moved.append(root / new / entry.name)
    (root / old).rmdir()
    legacy_root = root / LEGACY[kind][0]
    if legacy_root.is_dir() and not any(legacy_root.iterdir()):
        legacy_root.rmdir()

    rewritten = 0
    for top in moved:
        for path in ([top] if top.is_file() else sorted(top.rglob("*"))):
            if path.is_symlink() or not path.is_file():
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except (UnicodeDecodeError, OSError):
                continue
            rel_dir = path.parent.relative_to(root / new)
            fixed = rewrite(text, root / old / rel_dir, path.parent, root / old, root / new, old, new)
            if fixed != text:
                path.write_text(fixed, encoding="utf-8")
                rewritten += 1
    if tracked:
        repo.call("add", "-u", "--", new)  # the rewritten paths go with the rename; untracked files stay so

    notes = ["git mv" if tracked else "moved"]
    notes.append(f"{rewritten} file{'s' * (rewritten != 1)} with paths rewritten")
    exclude = exclude_file(repo, root)
    lines = exclude.read_text().splitlines() if exclude.is_file() else []
    stale = {old, old + "/", "/" + old, "/" + old + "/"}
    if not legacy_root.exists():
        top = LEGACY[kind][0]
        stale |= {top, top + "/", "/" + top, "/" + top + "/"}
    kept = [line for line in lines if line.strip() not in stale]
    removed = len(lines) - len(kept)
    added = was_ignored and not ignored(repo, new)
    if added:
        kept.append(new + "/")
    if removed or added:
        exclude.parent.mkdir(parents=True, exist_ok=True)
        exclude.write_text("\n".join(kept) + "\n")
        notes.append("exclude: " + ", ".join(
            ([f"{new}/ added"] if added else []) + ([f"{removed} old line{'s' * (removed != 1)} removed"]
                                                    if removed else [])))
    if tracked and ignored(repo, new):
        notes.append(f"{NOTES}/ is ignored here, so add new files in it with git add -f")
    return ", ".join(notes)


def resolve(kind, slug, start, home):
    root = repo_root(start)
    old, new = places(kind, slug)
    has_old, has_new = (root / old).is_dir(), (root / new / RESUME).is_file()
    if has_new:
        return f"use {new}/" + (f" ({old}/ is left as it is)" if has_old else "")
    if not has_old:
        return f"new {new}/"
    if (root / new).is_dir():
        clash = sorted(e.name for e in (root / old).iterdir() if (root / new / e.name).exists())
        if clash:
            return f"kept {old}/: {new}/ also holds {', '.join(clash)}"
    user = live_user(root, old, new, home)
    if user:
        where = f", in {user['cwd']}" if user["cwd"] else ""
        return f"kept {old}/: a live session uses it (pid {user['pid']}{where}); it moves at a start after that one ends"
    return f"moved {new}/ from {old}/ ({move(root, kind, old, new)})"


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("kind", choices=sorted(LEGACY))
    parser.add_argument("slug", nargs="?", help="the attack plan's slug")
    parser.add_argument("--repo", default=".", help="a folder inside the repository (default: here)")
    parser.add_argument("--home", default=str(Path.home()), help="the home folder (default: yours)")
    args = parser.parse_args(argv)
    try:
        print(resolve(args.kind, args.slug, args.repo, args.home))
    except (Usage, git.GitError) as error:
        print(f"run_state.py: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
