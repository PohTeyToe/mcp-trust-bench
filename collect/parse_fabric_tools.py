"""Extract the tool table from a saved copy of Equinix's public Fabric MCP tools page.

  curl -sL https://docs.equinix.com/equinix-api/mcp-servers/fabric-mcp-server -o fabric.html
  python collect/parse_fabric_tools.py fabric.html data/fabric_tools_published.json

The page lists, per group, rows of: tool name, lowest level (Viewer, Operator, Manager),
description, API reference name. Only names, levels, descriptions and group names are kept.
"""
import hashlib
import html
import json
import re
import sys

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


def main(src: str, out: str) -> None:
    raw = open(src, encoding="utf-8").read()
    tools = parse(lines_of(raw))
    names = [t["name"] for t in tools]
    assert len(names) == len(set(names)), "duplicate tool rows"
    doc = {
        "source": "https://docs.equinix.com/equinix-api/mcp-servers/fabric-mcp-server",
        "retrieved": "2026-12-13",
        "page_sha256": hashlib.sha256(raw.encode("utf-8")).hexdigest(),
        "count": len(tools),
        "tools": tools,
    }
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, indent=1, ensure_ascii=False)
        f.write("\n")
    by = {lv: sum(t["level"] == lv for t in tools) for lv in LEVELS}
    print(f"{len(tools)} tools {by}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
