#!/usr/bin/python3
"""Checks a QA session page against the rules a script can decide, whatever its layout.

Usage: check_page.py <page.html> [-v] [--live]
Prints one summary line. -v lists every finding with its line number.
--live: the session has started, so the findings place may hold the team's entries. Without it it must hold none.
Exits 1 on a FAIL. A page that is not one HTML file is a FAIL.
Facts (is a value right, does a control exist) are the Verifier's job, not this script's.

What the script finds (SKILL.md "Page"): data-qa="setup", data-qa="scenario" holding data-qa="persona"
and data-qa="expected", data-qa="findings" holding data-qa="finding". A ticked expected result holds a checked checkbox.
"""
import argparse, re, sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

EMOJI = re.compile("[\U0001F000-\U0001FAFF☀-➿⬀-⯿]")
INTERNAL_ID = re.compile(r"\b(?:R|D|Q|S|DEC|ADR)[- ]?\d{1,3}\b")
ANGLE = re.compile(r"<[A-Za-z][A-Za-z _-]{0,40}>")
BRACKET = re.compile(r"\[[^\[\]\n]+\]")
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


def prose_findings(text, line, exempt=False):
    """Writing and placeholder rules over one run of text that starts on `line`."""
    found = []
    at = lambda pos: line + text.count("\n", 0, pos)  # noqa: E731
    if EMOJI.search(text):
        found.append((at(EMOJI.search(text).start()), "FAIL", "emoji"))
    for pattern in (ANGLE, BRACKET, OTHER_PLACEHOLDER):
        for match in pattern.finditer(text):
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


def check(path, live=False):
    if path.suffix.lower() not in (".html", ".htm"):
        return [(0, "FAIL", "a QA page is one HTML file")], \
               {"scenarios": 0, "expected": 0, "ticked": 0, "findings": 0}
    return scan_html(path.read_text(encoding="utf-8"), live=live)


def main():
    parser = argparse.ArgumentParser(description="Check a QA session page: one HTML file.")
    parser.add_argument("page", type=Path)
    parser.add_argument("-v", "--verbose", action="store_true")
    parser.add_argument("--live", action="store_true", help="the session has started: the findings place may hold entries")
    args = parser.parse_args()

    findings, counts = check(args.page, live=args.live)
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
