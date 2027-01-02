"""Check the collaboration files without reading any photos or contacting GitHub."""

from pathlib import Path
import re
from urllib.parse import unquote, urlsplit

import yaml


ROOT = Path(__file__).resolve().parents[1]
ERRORS = []


def check(condition, path, reason):
    if not condition:
        ERRORS.append(f"{path.relative_to(ROOT)}: {reason}")


def check_document(path):
    text = path.read_text(encoding="utf-8")
    check(text.strip(), path, "empty document")
    for match in re.finditer(r"\]\(([^)\n]+)\)", text):
        url = urlsplit(match[1])
        if url.scheme or url.netloc or not url.path:
            continue
        target = (path.parent / unquote(url.path)).resolve()
        check(target.is_relative_to(ROOT) and target.exists(), path,
              f"line {text.count(chr(10), 0, match.start()) + 1}: missing {url.path}")
    return text


def check_form(path):
    form = yaml.safe_load(path.read_text(encoding="utf-8"))
    for key in ("name", "description", "body"):
        check(form.get(key), path, f"missing {key}")
    ids, labels = set(), set()
    for field in form.get("body", []):
        kind = field.get("type")
        attrs = field.get("attributes", {})
        if kind == "markdown":
            check(attrs.get("value"), path, "empty markdown block")
            continue
        check(kind in {"input", "textarea", "dropdown", "checkboxes", "upload"},
              path, f"unknown field type: {kind}")
        label = attrs.get("label")
        check(label and label not in labels, path, f"missing or repeated label: {label}")
        labels.add(label)
        if "id" in field:
            key = field["id"]
            check(re.fullmatch(r"[a-zA-Z0-9_-]+", key) and key not in ids,
                  path, f"invalid or repeated field id: {key}")
            ids.add(key)
    check(labels, path, "no input fields")
    return form.get("name")


def main():
    for name in ("README.md", "AGENTS.md", "ARCHITECTURE.md", "ROADMAP.md",
                 "CONTRIBUTING.md", "HANDOFF.md", "tests/选片验收.md", ".github/pull_request_template.md"):
        check_document(ROOT / name)

    path = ROOT / "照片筛选器功能清单.md"
    ids = re.findall(r"^- \[[ xX]\]\s+(\d+)\s", check_document(path), re.MULTILINE)
    check(ids, path, "no numbered features found")
    check(len(ids) == len(set(map(int, ids))), path, "duplicate feature number")

    folder = ROOT / ".github/ISSUE_TEMPLATE"
    forms = [f for f in folder.glob("*.yml") if f.name != "config.yml"]
    names = [check_form(f) for f in forms]
    check(forms and len(names) == len(set(names)), folder, "missing or duplicate forms")

    workflow = ROOT / ".github/workflows/checks.yml"
    data = yaml.safe_load(workflow.read_text(encoding="utf-8"))
    check(data["permissions"] == {"contents": "read"}, workflow, "expected read-only checks")
    check({"pull_request", "push"} <= set(data["on"]), workflow, "missing push or PR trigger")

    if ERRORS:
        raise SystemExit("\n".join(ERRORS))
    print(f"OK: local links, {len(ids)} features, {len(forms)} issue forms, PR template and CI")


if __name__ == "__main__":
    main()
