"""Claude Code adapter: install paths, agent rendering, the plugins the global rules depend on, the
session transcripts the ai-notes session log points at, the pid files of running sessions, and the
session log hook in the user's settings.json.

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


# Tool calls (Claude Code.md "Quirk: tool calls live inside the internal format"): the tools that open one
# file, with the input key that names it. Bash's `command` is the only other input read.
FILE_TOOLS = {"Read": "file_path", "Edit": "file_path", "MultiEdit": "file_path", "Write": "file_path",
              "NotebookEdit": "notebook_path"}


def tool_calls(path, needle=b""):
    """The file and shell tool calls of a session transcript and of its subagents' transcripts.

    Yields ('file', <path>, <cwd>) for a tool in FILE_TOOLS and ('bash', <command>, <cwd>) for Bash, from
    the `tool_use` blocks of `assistant` entries; <cwd> is the entry's `cwd`, or None. Text, tool results and
    every other entry are never parsed. Only lines that hold `needle` (bytes) are parsed, so a large
    transcript stays well under a second.
    """
    for file in [Path(path)] + subagent_transcripts(path):
        try:
            handle = open(file, "rb")
        except OSError:
            continue
        with handle:
            for line in handle:
                if b"tool_use" not in line or (needle and needle not in line):
                    continue
                try:
                    entry = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(entry, dict) or entry.get("type") != "assistant":
                    continue
                message = entry.get("message")
                content = message.get("content") if isinstance(message, dict) else None
                if not isinstance(content, list):
                    continue
                cwd = entry["cwd"] if isinstance(entry.get("cwd"), str) else None
                for block in content:
                    if not isinstance(block, dict) or block.get("type") != "tool_use":
                        continue
                    name, args = block.get("name"), block.get("input")
                    if not isinstance(args, dict):
                        continue
                    if name in FILE_TOOLS and isinstance(args.get(FILE_TOOLS[name]), str):
                        yield "file", args[FILE_TOOLS[name]], cwd
                    elif name == "Bash" and isinstance(args.get("command"), str):
                        yield "bash", args["command"], cwd


# Hooks (Claude Code.md "Hooks"): the session log hook's events, the way-of-working hook's event and
# matcher, and the settings file they go in.
LOG_EVENTS = ("SessionEnd", "PreCompact")
LOG_TIMEOUT = 10  # seconds; SessionEnd's 1.5 s budget rises to the highest per-hook timeout
START_EVENT = "SessionStart"
START_MATCHER = "startup|resume|clear|compact"  # letters and `|`: an exact list, not a regex
START_TIMEOUT = 5


def settings_path(home):
    return Path(home) / ".claude" / "settings.json"


def handler(command, timeout):
    return {"type": "command", "command": command, "timeout": timeout}


def merge_hooks(settings, wanted, is_mine):
    """`settings` with the harness's hooks as `wanted`, or None when it has them already.

    `wanted` is {event: (matcher or None, [handler])}: one matcher group per event. A handler whose command
    `is_mine` is the harness's own: every one of them is replaced when the set differs, never doubled. Every
    other matcher group and handler, and every other key, stays as it was. ValueError on a malformed `hooks`.
    """
    hooks = settings.get("hooks")
    if hooks is not None and not isinstance(hooks, dict):
        raise ValueError("hooks: not an object")
    hooks = dict(hooks or {})
    changed = False
    ours = lambda h: isinstance(h, dict) and is_mine(str(h.get("command", "")))  # noqa: E731
    for event, (matcher, handlers) in wanted.items():
        groups = hooks.get(event) or []
        if not isinstance(groups, list):
            raise ValueError(f"hooks.{event}: not a list")
        want = dict({"matcher": matcher} if matcher else {}, hooks=handlers)
        mine = [g for g in groups if isinstance(g, dict) and isinstance(g.get("hooks"), list)
                and any(ours(h) for h in g["hooks"])]
        if mine == [want]:
            continue
        kept = []
        for g in groups:
            if isinstance(g, dict) and isinstance(g.get("hooks"), list) and any(ours(h) for h in g["hooks"]):
                rest = [h for h in g["hooks"] if not ours(h)]
                if not rest:
                    continue
                g = dict(g, hooks=rest)
            kept.append(g)
        hooks[event] = kept + [want]
        changed = True
    return dict(settings, hooks=hooks) if changed else None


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
