"""Extract the tool table from a saved copy of Equinix's public Fabric MCP tools page.

  curl -fsSL https://docs.equinix.com/equinix-api/mcp-servers/fabric-mcp-server -o fabric.html
  python collect/parse_fabric_tools.py fabric.html --check
  python collect/parse_fabric_tools.py fabric.html --save snapshot.json --retrieved YYYY-MM-DD

The page lists, per group, rows of: tool name, lowest level (Viewer, Operator, Manager),
description, API reference name. Only names, levels, descriptions and group names are kept.
"""
import argparse
from datetime import date
import hashlib
import html
import json
import re
from pathlib import Path

LEVELS = ("Viewer", "Operator", "Manager")
TOOL = re.compile(r"^[a-z][a-z0-9_]+$")


def lines_of(raw: str) -> list[str]:
    text = html.unescape(re.sub(r"<[^>]+>", "\n", raw)).replace("​", "")
    return [l.strip() for l in text.split("\n") if l.strip()]


def parse(lines: list[str]) -> list[dict]:
    tools, group = [], None
    i = 0
    while i < len(lines):
        if lines[i : i + 4] == ["Tool", "Level", "Description", "API Reference"]:
            group = lines[i - 1]
            i += 4
            continue
        if group and TOOL.match(lines[i]) and i + 2 < len(lines) and lines[i + 1] in LEVELS:
            tools.append({"name": lines[i], "level": lines[i + 1], "description": lines[i + 2], "group": group})
            i += 4  # name, level, description, API reference
            continue
        i += 1
    return tools


def compare(tools: list[dict], expected: list[dict]) -> list[str]:
    """Compare all published fields by name, independent of the page's row order."""
    before = {t["name"]: t for t in expected}
    after = {t["name"]: t for t in tools}
    changes = []
    for name in sorted(before.keys() | after.keys()):
        if name not in before:
            changes.append(f"added {name}")
        elif name not in after:
            changes.append(f"removed {name}")
        elif before[name] != after[name]:
            fields = [key for key in before[name] if before[name][key] != after[name].get(key)]
            changes.append(f"changed {name} ({', '.join(fields)})")
    return changes


def main() -> None:
    parser = argparse.ArgumentParser(description="Compare a saved Fabric tools page or save a dated snapshot.")
    parser.add_argument("src", type=Path)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--check", action="store_true", help="compare against the browser's two saved tables")
    action.add_argument("--save", type=Path, help="write a new snapshot")
    parser.add_argument("--retrieved", type=date.fromisoformat, help="date the source page was downloaded")
    args = parser.parse_args()
    if bool(args.save) != bool(args.retrieved):
        parser.error("use --save and --retrieved YYYY-MM-DD together")
    if args.retrieved and args.retrieved > date.today():
        parser.error("--retrieved cannot be in the future")
    raw = args.src.read_bytes()
    tools = parse(lines_of(raw.decode("utf-8")))
    if not tools or len(tools) != len({t["name"] for t in tools}):
        parser.error("empty or duplicate tool rows, check the source HTML")

    if args.check:
        data = Path(__file__).resolve().parents[1] / "data"
        saved = json.loads((data / "fabric_tools_published.json").read_text(encoding="utf-8"))
        since = json.loads((data / "fabric_tools_since.json").read_text(encoding="utf-8"))
        changes = compare(tools, saved["tools"] + since["added"])
        if changes:
            raise SystemExit("\n".join(changes))
        print(f"{len(tools)} parsed tools match the gate table checked on {since['checked']}")
        return

    doc = {
        "source": "https://docs.equinix.com/equinix-api/mcp-servers/fabric-mcp-server",
        "retrieved": args.retrieved.isoformat(),
        "page_sha256": hashlib.sha256(raw).hexdigest(),
        "count": len(tools),
        "tools": tools,
    }
    with args.save.open("x", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, indent=1, ensure_ascii=False)
        f.write("\n")
    print(f"Saved {len(tools)} tools to {args.save}")


if __name__ == "__main__":
    main()
