"""The way of working every session gets at its start: the way-of-working skills in full, in parts.

install.py renders the parts from SOURCES and installs them for Claude Code, where a SessionStart hook
prints each part into the session's context (FR-GLB-26). A part stays under PART_LIMIT characters, because
Claude Code saves a hook output over 10,000 characters to a file and shows only a preview (Claude Code.md
"Hooks"), so the text is cut at its `## ` headings and packed into as many parts as it needs.
Task skills are left out: they load on use.
"""
import re

# (file under the checkout, title, the `##` headings kept; None keeps the whole file).
SOURCES = (
    ("instructions/global.md", "The global rules", ("How every session works",)),
    ("skills/ai-notes/SKILL.md", "Skill `ai-notes`", None),
    ("skills/writing-craft/SKILL.md", "Skill `writing-craft`", None),
    ("skills/harness-common/references/subagents.md", "Delegation (`harness-common` `references/subagents.md`)", None),
    ("skills/storyboard/SKILL.md", "Skill `storyboard`", None),
    ("skills/decision-tool/SKILL.md", "Skill `decision-tool`", None),
)
PART_LIMIT = 9500
INTRO = ("Way of working, part {i} of {n}, loaded at the start of the session by the agent-harness hook. "
         "Follow it as you follow the global rules. Links in a skill are relative to that skill's folder.\n\n")


class Missing(Exception):
    """A heading SOURCES names is not in its file, or one section is over the part limit."""


def split(text):
    """(preamble, [(heading name, section text)]) of one markdown file cut at its `## ` headings.

    The frontmatter is dropped; a `## ` line inside a code fence is not a heading.
    """
    if text.startswith("---\n"):
        end = text.find("\n---\n", 4)
        text = text[end + 5:] if end > 0 else text
    pieces, current, name, fence = [], [], None, False
    for line in text.split("\n"):
        if line.startswith("```"):
            fence = not fence
        if not fence and line.startswith("## "):
            pieces.append((name, "\n".join(current).strip("\n")))
            current, name = [], line[3:].strip()
        current.append(line)
    pieces.append((name, "\n".join(current).strip("\n")))
    return pieces[0][1], [p for p in pieces[1:]]


def sections(root):
    """[(title, [section text])] from SOURCES under the checkout `root`. Missing on a heading not found."""
    found = []
    for rel, title, keep in SOURCES:
        preamble, parts = split((root / rel).read_text())
        if keep is None:
            texts = ([preamble] if preamble else []) + [t for _, t in parts]
        else:
            named = dict(parts)
            for name in keep:
                if name not in named:
                    raise Missing(f"{rel}: no heading {name!r}")
            texts = [named[name] for name in keep]
        found.append((title, texts))
    return found


def render(root):
    """The parts, each a complete text under PART_LIMIT characters with its own intro line."""
    chunks = []
    for title, texts in sections(root):
        head = f"# {title}\n\n"
        for text in texts:
            chunks.append(head + text + "\n")
            head = f"# {title} (continued)\n\n"
    budget = PART_LIMIT - len(INTRO.format(i=99, n=99))
    packed = []
    for chunk in chunks:
        if len(chunk) > budget:
            raise Missing(f"a section of {len(chunk)} characters is over the part limit: {chunk[:60]!r}")
        if packed and len(packed[-1]) + 1 + len(chunk) <= budget:
            packed[-1] += "\n" + chunk
        else:
            packed.append(chunk)
    return [INTRO.format(i=i, n=len(packed)) + text for i, text in enumerate(packed, 1)]
