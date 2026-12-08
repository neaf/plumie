#!/usr/bin/python3
"""Checks a QA session page against the rules a script can decide, whatever its layout.

Usage: check_page.py <page.html> [-v] [--live]
       check_page.py --notion <fetched page> [-v] [--live]
Prints one summary line. -v lists every finding with its line number.
--live: the session has started, so the findings place may hold the team's entries. Without it it must hold none.
--notion: the file holds a Notion page's content as the Notion tools fetch it. Without it the page is one HTML file.
Exits 1 on a FAIL. A markdown page is a FAIL: the page is HTML or Notion, never markdown.
Facts (is a value right, does a control exist) are the Verifier's job, not this script's.

What the script finds, in either form (SKILL.md "Page"):
- HTML: data-qa="setup", data-qa="scenario" holding data-qa="persona" and data-qa="expected",
  data-qa="findings" holding data-qa="finding". A ticked expected result holds a checked checkbox.
- Notion: a heading or toggle starting "Setup"; a scenario is a heading "N. Title", its persona the
  first email under it, its expected results the to-dos under it; the heading "Findings" and the list items under it.
Headings and code fences of the Notion form come from harness-common's markdown.py.
"""
import argparse, re, sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

# -I drops the script's folder from sys.path; resolve() follows the skill link (topics/macOS Python.md).
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "harness-common" / "scripts"))
import markdown  # noqa: E402

EMOJI = re.compile("[\U0001F000-\U0001FAFF☀-➿⬀-⯿]")
INTERNAL_ID = re.compile(r"\b(?:R|D|Q|S|DEC|ADR)[- ]?\d{1,3}\b")
ANGLE = re.compile(r"<[A-Za-z][A-Za-z _-]{0,40}>")
# Notion's own tags in fetched content are not placeholders.
NOTION_TAG = re.compile(r"</?(?:details|summary|callout|table|tr|td|th|colgroup|col|br|span|page|database|columns?"
                        r"|image|file|pdf|audio|video|empty-block|synced_block|table-of-contents|mention-[a-z]+"
                        r"|content|properties|ancestor-path|parent-page)\b[^>]*>")
# A fetch may wrap the page in <page> with its properties; only the <content> part is the page.
NOTION_CONTENT = re.compile(r"<content>\n?(.*?)</content>", re.DOTALL)
BRACKET = re.compile(r"\[[^\[\]\n]+\]")
# In the Notion form: [text] that is not a to-do box, a link or a reference.
NOTION_BRACKET = re.compile(r"(?<![\]!])\[(?![ xX]\])[^\[\]\n]+\](?![(\[:])")
OTHER_PLACEHOLDER = re.compile(r"\{\{[^{}\n]*\}\}|\blorem ipsum\b", re.IGNORECASE)
UNFINISHED = re.compile(r"\b(?:TODO|TBD|FIXME|XXX)\b")
BARE_TIME = re.compile(r"\b(today|now)\b", re.IGNORECASE)
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
CODE_SPAN = re.compile(r"(`+)(?!`).*?(?<!`)\1(?!`)")
CSS_LOAD = re.compile(r"@import\b|url\(\s*['\"]?(?!data:|#)", re.IGNORECASE)

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
SKIP = {"script", "style", "template"}  # no prose; style is scanned for loads
CODE = {"code", "kbd", "samp"}  # exact labels: exempt from the id and date-word checks
LOADS = {"script": ("src",), "img": ("src", "srcset"), "source": ("src", "srcset"), "video": ("src", "poster"),
         "audio": ("src",), "iframe": ("src",), "embed": ("src",), "object": ("data",), "track": ("src",),
         "input": ("src",), "link": ("href",)}
SCANNED_ATTRS = ("href", "src", "alt", "title", "aria-label", "placeholder", "value")


def prose_findings(text, line, exempt=False, bracket=BRACKET, angle_ok=None):
    """Writing and placeholder rules over one run of text that starts on `line`."""
    found = []
    at = lambda pos: line + text.count("\n", 0, pos)  # noqa: E731
    if EMOJI.search(text):
        found.append((at(EMOJI.search(text).start()), "FAIL", "emoji"))
    for pattern in (ANGLE, bracket, OTHER_PLACEHOLDER):
        for match in pattern.finditer(text):
            if pattern is ANGLE and angle_ok and angle_ok(text, match):
                continue
            found.append((at(match.start()), "FAIL", f"placeholder '{match.group(0)}': put the value in the page before the session"))
    for match in UNFINISHED.finditer(text):
        found.append((at(match.start()), "FAIL", "unfinished marker"))
    if "(cont.)" in text:
        found.append((at(text.index("(cont.)")), "WARN", "patched label '(cont.)': rewrite the block"))
    if not exempt:
        plain = CODE_SPAN.sub(lambda m: " " * len(m.group(0)), text)
        for match in INTERNAL_ID.finditer(plain):
            found.append((at(match.start()), "FAIL", f"internal id '{match.group(0)}': name the case, or mark an exact label as code"))
        for match in BARE_TIME.finditer(plain):
            found.append((at(match.start()), "WARN", f"bare '{match.group(1).lower()}': say 'on production' or 'in this test environment'"))
    return found


def link_finding(url, line, ids):
    """One finding for a link that does not work once the page is shared, or None."""
    url = url.strip()
    if url in ("", "#"):
        return (line, "FAIL", "link goes nowhere")
    if url.startswith("#"):
        return None if url[1:] in ids else (line, "FAIL", f"link to '{url}': no element on the page has that id")
    parts = urlsplit(url)
    if parts.scheme in ("http", "https") and parts.netloc or parts.scheme in ("mailto", "tel"):
        return None
    return (line, "FAIL", f"link '{url}' is not an absolute URL: it breaks once the page is shared")


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.findings, self.stack, self.ids, self.links = [], [], set(), []
        self.scenarios, self.setup, self.findings_places = [], 0, 0
        self.expected = self.ticked = self.entries = 0

    def inside(self, *names):
        return any(tag in names for tag, _ in self.stack)

    def role(self, name):
        """The innermost open element with this data-qa role, as its record, or None."""
        return next((record for _, record in reversed(self.stack) if record and record["role"] == name), None)

    def handle_starttag(self, tag, attrs):
        self.start(tag, attrs, closes=tag not in VOID)

    def handle_startendtag(self, tag, attrs):
        self.start(tag, attrs, closes=False)

    def start(self, tag, attrs, closes):
        line = self.getpos()[0]
        attrs = {name: value or "" for name, value in attrs}
        for name in ("id", "name") if tag == "a" else ("id",):
            if attrs.get(name):
                self.ids.add(attrs[name])
        for name in LOADS.get(tag, ()):
            value = attrs.get(name, "").strip()
            if value and not value.startswith("data:") and not (tag == "input" and attrs.get("type") != "image"):
                self.findings.append((line, "FAIL", f"<{tag} {name}> loads '{value[:60]}': inline it, the page is one file"))
        if CSS_LOAD.search(attrs.get("style", "")):
            self.findings.append((line, "FAIL", "style attribute loads a file: inline it, the page is one file"))
        if tag == "a" and "href" in attrs:
            self.links.append((attrs["href"], line))
        for name in SCANNED_ATTRS:
            if attrs.get(name) and not (name == "href" and attrs[name].startswith("data:")):
                self.findings += [f for f in prose_findings(attrs[name], line, exempt=True) if "placeholder" in f[2] or f[2] == "unfinished marker"]
        if tag == "input" and attrs.get("type") == "checkbox" and "checked" in attrs:
            expected = self.role("expected")
            if expected:
                expected["ticked"] = True
        record = self.open_role(attrs.get("data-qa", "").strip(), line)
        if tag == "input" and record:
            record["text"] = "x"  # a checkbox is the expected result's own control
            if attrs.get("type") == "checkbox" and "checked" in attrs:
                record["ticked"] = True
            self.close_role(record)
        elif closes:
            self.stack.append((tag, record))
        elif record:
            self.close_role(record)

    def open_role(self, role, line):
        if not role:
            return None
        record = {"role": role, "line": line, "text": "", "ticked": False}
        scenario = self.role("scenario")
        if role == "scenario":
            record.update(persona=None, expected=0)
            self.scenarios.append(record)
        elif role == "setup":
            self.setup += 1
        elif role == "findings":
            self.findings_places += 1
        elif role == "finding":
            if not self.role("findings"):
                self.findings.append((line, "FAIL", "a finding outside the findings place"))
        elif role not in ("persona", "expected"):
            self.findings.append((line, "WARN", f"unknown data-qa role '{role}'"))
        record["scenario"] = scenario
        return record

    def close_role(self, record):
        text = " ".join(record["text"].split())
        if record["role"] == "expected":
            self.expected += 1
            self.ticked += record["ticked"]
            if record["scenario"]:
                record["scenario"]["expected"] += 1
            if not text:
                self.findings.append((record["line"], "FAIL", "empty expected result"))
        elif record["role"] == "persona" and record["scenario"]:
            record["scenario"]["persona"] = text
        elif record["role"] == "finding":
            self.entries += 1

    def handle_endtag(self, tag):
        if tag not in [name for name, _ in self.stack]:
            return
        while self.stack:
            name, record = self.stack.pop()
            if record:
                self.close_role(record)
            if name == tag:
                return

    def handle_data(self, data):
        line = self.getpos()[0]
        for _, record in self.stack:
            if record:
                record["text"] += data
        if self.inside("style"):
            for match in CSS_LOAD.finditer(data):
                self.findings.append((line + data.count("\n", 0, match.start()), "FAIL",
                                      "the stylesheet loads a file: inline it, the page is one file"))
        if self.inside(*SKIP) or self.inside("pre"):
            return
        self.findings += prose_findings(data, line, exempt=self.inside(*CODE))

    def close(self):
        super().close()
        while self.stack:
            _, record = self.stack.pop()
            if record:
                self.close_role(record)


def structure(findings, scenarios, setup, places, entries, live):
    if not scenarios:
        findings.append((0, "FAIL", "no scenario"))
    for scenario in scenarios:
        if not scenario["expected"]:
            findings.append((scenario["line"], "FAIL", "scenario without an expected result"))
        if not scenario["persona"]:
            findings.append((scenario["line"], "FAIL", "scenario names no persona"))
        elif not EMAIL.search(scenario["persona"]):
            findings.append((scenario["line"], "FAIL", "the persona names no seeded user's email"))
    if not setup:
        findings.append((0, "FAIL", "no setup for the lead developer"))
    if not places:
        findings.append((0, "FAIL", "no place for findings"))
    if entries and not live:
        findings.append((0, "FAIL", "the findings place is not empty: it starts empty (use --live during a session)"))


def scan_html(text, live=False):
    """(findings, counts). Findings are (line number or 0 for the page, FAIL or WARN, message)."""
    page = Page()
    page.feed(text)
    page.close()
    findings = page.findings
    for url, line in page.links:
        found = link_finding(url, line, page.ids)
        if found:
            findings.append(found)
    structure(findings, page.scenarios, page.setup, page.findings_places, page.entries, live)
    return sorted(findings, key=lambda f: f[0]), {"scenarios": len(page.scenarios), "expected": page.expected,
                                                  "ticked": page.ticked, "findings": page.entries}


SCENARIO_TITLE = re.compile(r"\d+\.\s+\S.*")
HEADING_ATTRS = re.compile(r"\s*\{[^{}]*\}\s*$")  # Notion's {toggle="true"} and the like
SUMMARY = re.compile(r"<summary>\s*(.*?)\s*(?:</summary>|$)", re.IGNORECASE)
TODO = re.compile(r"\s*[-*+] \[([ xX])\]\s+(.*)")
ITEM = re.compile(r"\s*(?:[-*+]|\d+\.) \S")
MD_LINK = re.compile(r"(?<!!)\[[^\[\]\n]*\]\(([^()\s]*)\)")
NOTION_URL = re.compile(r"\burl=\"([^\"]*)\"")


def scan_notion(text, live=False):
    """The same rules over a Notion page's fetched content. Same return shape as scan_html."""
    wrapped = NOTION_CONTENT.search(text)
    offset = text.count("\n", 0, wrapped.start(1)) if wrapped else 0
    lines = [""] * offset + (wrapped.group(1) if wrapped else text).splitlines()
    fenced = markdown.fence_mask(lines)
    heads = {index: (level, HEADING_ATTRS.sub("", title)) for index, level, title in markdown.headings(lines)}
    findings, scenarios = [], []
    setup = places = entries = expected = ticked = 0
    scenario = in_findings = None
    angle_ok = lambda line, match: NOTION_TAG.match(line, match.start()) is not None  # noqa: E731

    for index, line in enumerate(lines):
        number = index + 1
        if fenced[index]:
            continue
        if index in heads:
            level, title = heads[index]
            if scenario and level <= scenario["level"]:
                scenario = None
            if in_findings is not None and level <= in_findings:
                in_findings = None
            if SCENARIO_TITLE.fullmatch(title):
                scenario = {"line": number, "level": level, "persona": None, "expected": 0}
                scenarios.append(scenario)
            elif title.lower().startswith("setup"):
                setup += 1
            elif title == "Findings":
                places += 1
                in_findings = level
        summary = SUMMARY.search(line)
        if summary and summary.group(1).lower().startswith("setup"):
            setup += 1

        findings += prose_findings(line, number, bracket=NOTION_BRACKET, angle_ok=angle_ok)
        for url in MD_LINK.findall(CODE_SPAN.sub("", line)) + NOTION_URL.findall(line):
            found = link_finding(url, number, set())
            if found:
                findings.append(found)

        todo = TODO.fullmatch(line)
        if scenario and index not in heads:
            email = EMAIL.search(CODE_SPAN.sub(lambda m: m.group(0).strip("`"), line))
            if email and scenario["persona"] is None and not scenario["expected"]:
                scenario["persona"] = email.group(0)
            if todo:
                scenario["expected"] += 1
        if todo:
            expected += 1
            ticked += todo.group(1) in "xX"
            if not todo.group(2).strip():
                findings.append((number, "FAIL", "empty expected result"))
        if in_findings is not None and index not in heads and ITEM.match(line):
            entries += 1

    structure(findings, scenarios, setup, places, entries, live)
    return sorted(findings, key=lambda f: f[0]), {"scenarios": len(scenarios), "expected": expected,
                                                  "ticked": ticked, "findings": entries}


def check(path, notion=False, live=False):
    if not notion and path.suffix.lower() not in (".html", ".htm"):
        return [(0, "FAIL", "a QA page is one HTML file (or a Notion page, with --notion), never markdown")], \
               {"scenarios": 0, "expected": 0, "ticked": 0, "findings": 0}
    text = path.read_text(encoding="utf-8")
    return (scan_notion if notion else scan_html)(text, live=live)


def main():
    parser = argparse.ArgumentParser(description="Check a QA session page: one HTML file, or a Notion page's fetched content.")
    parser.add_argument("page", type=Path)
    parser.add_argument("-v", "--verbose", action="store_true")
    parser.add_argument("--live", action="store_true", help="the session has started: the findings place may hold entries")
    parser.add_argument("--notion", action="store_true", help="the file holds a Notion page's fetched content")
    args = parser.parse_args()

    findings, counts = check(args.page, notion=args.notion, live=args.live)
    fails = sum(1 for _, level, _ in findings if level == "FAIL")
    warns = sum(1 for _, level, _ in findings if level == "WARN")
    print(
        f"qa page: {counts['scenarios']} scenarios, {counts['expected']} expected results, "
        f"{counts['ticked']} ticked, {counts['findings']} findings, {fails} FAIL, {warns} WARN"
    )
    if args.verbose:
        for number, level, message in findings:
            where = f"line {number}" if number else "page"
            print(f"{level} {where}: {message}")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
