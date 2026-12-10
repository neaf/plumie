"""Claude Code adapter: install paths, agent rendering, the plugins the global rules depend on, the
session transcripts the ai-notes session log points at, and the pid files of running sessions.

Facts: skills/harness-common/topics/Claude Code.md.
"""
import datetime, json, os, subprocess
from pathlib import Path

BINARY = "claude"
# Tools an agent source may list. Agent and Task are spawn tools and never allowed (NFR-13).
TOOLS = ("Read", "Glob", "Grep", "Edit", "Write", "Bash", "WebFetch", "WebSearch", "Skill")
SPAWN_TOOLS = ("Agent", "Task")
# Plugins the global rules depend on: (name, marketplace source). Claude Code.md "Other plugins".
PLUGINS = (("frontend-design", "anthropics/claude-plugins-official"),)


class Failed(Exception):
    """A failed `claude` command. The message is one line."""


def paths(home):
    base = Path(home) / ".claude"
    return {"base": base, "agents": base / "agents", "skills": base / "skills", "instructions": base / "CLAUDE.md"}


def config_dir(home, env=None):
    """`$CLAUDE_CONFIG_DIR`, else `<home>/.claude`: where transcripts live (Claude Code.md "Transcripts")."""
    value = (os.environ if env is None else env).get("CLAUDE_CONFIG_DIR")
    return Path(value).expanduser() if value else Path(home) / ".claude"


def transcripts(config):
    """Every session transcript, `<config>/projects/<project>/<session-id>.jsonl`, as {session id: path}."""
    return {p.stem: p for p in sorted((Path(config) / "projects").glob("*/*.jsonl"))}


def live_sessions(config):
    """Running Claude Code processes from `<config>/sessions/<pid>.json`, as [{'pid', 'id', 'cwd'}].

    A file counts when its `pid` is a process that runs (`kill -0`). The `.key` files beside them are never
    opened (Claude Code.md "Transcripts and session ids").
    """
    found = []
    for path in sorted((Path(config) / "sessions").glob("*.json")):
        if not path.stem.isdigit():
            continue
        try:
            entry = json.loads(path.read_text())
            pid = int(entry.get("pid", path.stem))
        except (OSError, ValueError, TypeError, AttributeError):
            continue
        try:
            os.kill(pid, 0)
        except (ProcessLookupError, OverflowError):
            continue
        except PermissionError:
            pass
        sid, cwd = entry.get("sessionId"), entry.get("cwd")
        found.append({"pid": pid, "id": sid if isinstance(sid, str) else None,
                      "cwd": cwd if isinstance(cwd, str) else None})
    return found


def subagent_transcripts(session_path):
    """The session's subagent transcripts, `<project>/<session-id>/subagents/agent-<agent id>.jsonl`."""
    return sorted((Path(session_path).with_suffix("") / "subagents").glob("agent-*.jsonl"))


def subagent_transcript(session_path, agent_id):
    path = Path(session_path).with_suffix("") / "subagents" / f"agent-{agent_id}.jsonl"
    return path if path.is_file() else None


# The entry format is internal and changes between releases (Claude Code.md "Transcripts").
# Everything that reads inside a transcript is here, and it reads only these shapes.
TITLE_KEYS = (("custom-title", "customTitle"), ("ai-title", "aiTitle"))


def transcript_facts(path, needles=()):
    """{'date', 'cwd', 'title', 'mentions'} of one session transcript, never its content.

    date: the first entry's `timestamp` (YYYY-MM-DD), else the file's modification date. cwd: the first `cwd`.
    title: the last `customTitle`, else the last `aiTitle`. mentions: whether any needle occurs in the raw
    transcript or in one of the session's subagent transcripts.
    """
    facts = {"date": None, "cwd": None, "title": None, "mentions": False}
    titles = {}
    raw = [n.encode() for n in needles if n]
    files = [Path(path)] + (subagent_transcripts(path) if raw else [])
    for index, file in enumerate(files):
        if index and facts["mentions"]:
            break
        try:
            handle = open(file, "rb")
        except OSError:
            continue
        with handle:
            for line in handle:
                if raw and not facts["mentions"] and any(n in line for n in raw):
                    facts["mentions"] = True
                if index or (facts["date"] and facts["cwd"] and b'-title"' not in line):
                    continue
                try:
                    entry = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(entry, dict):
                    continue
                if not facts["date"] and isinstance(entry.get("timestamp"), str):
                    facts["date"] = entry["timestamp"][:10]
                if not facts["cwd"] and isinstance(entry.get("cwd"), str):
                    facts["cwd"] = entry["cwd"]
                for kind, key in TITLE_KEYS:
                    if entry.get("type") == kind and isinstance(entry.get(key), str):
                        titles[kind] = entry[key]
    if not facts["date"]:
        try:
            facts["date"] = datetime.date.fromtimestamp(Path(path).stat().st_mtime).isoformat()
        except OSError:
            pass
    facts["title"] = titles.get("custom-title") or titles.get("ai-title")
    return facts


def render_agent(meta, body, preamble):
    """Frontmatter `name`, `description` (double-quoted, Claude Code.md "Quirk: unquoted `: `"), `tools`.

    No `model` line: the tier is resolved per run (FR-AGT-02).
    """
    head = [f"name: {meta['name']}", f"description: {json.dumps(meta['description'])}",
            f"tools: {', '.join(meta['tools'])}"]
    return "---\n" + "\n".join(head) + "\n---\n\n" + preamble.strip() + "\n\n" + body


def run(args, home, timeout=60):
    """stdout of `claude <args>`, with HOME and the working folder set to `home`. Failed on error or timeout.

    In `home` the project settings are the user settings, so `enabled` in `plugin list` is the user's.
    stdin is closed, so a prompt fails instead of waiting.
    """
    try:
        done = subprocess.run([BINARY, *args], cwd=str(home), env=dict(os.environ, HOME=str(home)),
                              stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise Failed(f"claude {' '.join(args)} timed out after {timeout} s") from None
    except OSError as e:
        raise Failed(f"claude {' '.join(args)}: {e}") from None
    if done.returncode:
        last = (done.stderr.strip().splitlines() or [f"exit {done.returncode}"])[-1]
        raise Failed(f"claude {' '.join(args)} failed: {last}")
    return done.stdout


def plugin_state(name, home, runner=None):
    """'enabled', 'disabled' or 'missing', from the `claude plugin list --json` entries whose id is `name@...`."""
    try:
        entries = json.loads((runner or run)(["plugin", "list", "--json"], home))
    except ValueError:
        entries = None
    if not isinstance(entries, list):
        raise Failed("claude plugin list --json printed no JSON list")
    mine = [e for e in entries if isinstance(e, dict) and str(e.get("id", "")).split("@")[0] == name]
    if any(e.get("enabled") is True for e in mine):
        return "enabled"
    return "disabled" if mine else "missing"


def install_plugin(name, source, home, runner=None):
    """Install `name` at user scope from the marketplace at `source`, which is added when missing.

    The same command enables a user-scope install that was disabled (Claude Code.md "Other plugins").
    """
    (runner or run)(["plugin", "install", name, "--marketplace", source, "--scope", "user"], home, timeout=300)
