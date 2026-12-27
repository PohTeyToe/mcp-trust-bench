import hashlib
import json
import sys
from datetime import date, timedelta

import pytest

from collect.parse_fabric_tools import compare, lines_of, main, parse

HTML = """<h3>Connections</h3><table><tr><th>Tool</th><th>Level</th><th>Description</th><th>API Reference</th></tr>
<tr><td><code>search_connections</code></td><td>Viewer</td><td>Search for Fabric Connections</td><td><a>Search Connection</a></td></tr>
<tr><td><code>create_&#8203;connection</code></td><td>Operator</td><td>Create a new Fabric Connection</td><td><a>Create Connection</a></td></tr>
</table><h3>Ports</h3><table><tr><th>Tool</th><th>Level</th><th>Description</th><th>API Reference</th></tr>
<tr><td>create_port</td><td>Manager</td><td>Create a new Equinix Fabric Port</td><td>Create Port</td></tr></table>"""


def test_parse_reads_name_level_description_and_group():
    tools = parse(lines_of(HTML))
    assert [(t["name"], t["level"], t["group"]) for t in tools] == [
        ("search_connections", "Viewer", "Connections"), ("create_connection", "Operator", "Connections"), ("create_port", "Manager", "Ports")]
    assert tools[0]["description"] == "Search for Fabric Connections"


def test_table_comparison_tracks_metadata_and_ignores_order():
    rows = parse(lines_of(HTML))
    assert not compare(list(reversed(rows)), rows)
    actual = [dict(rows[0], description="New wording", level="Operator"), dict(rows[2], name="new_port"), rows[1]]
    assert compare(actual, rows) == [
        "removed create_port", "added new_port", "changed search_connections (level, description)"
    ]


def test_snapshot_requires_a_date_and_preserves_source_bytes(tmp_path, monkeypatch):
    source, out = tmp_path / "page.html", tmp_path / "snapshot.json"
    source.write_bytes(HTML.replace("\n", "\r\n").encode())
    argv = ["collect", str(source), "--save", str(out)]
    monkeypatch.setattr(sys, "argv", argv)
    with pytest.raises(SystemExit):
        main()
    assert not out.exists()
    today = date.today()
    argv.extend(["--retrieved", (today + timedelta(days=1)).isoformat()])
    with pytest.raises(SystemExit, match="2"):
        main()
    assert not out.exists()
    argv[-1] = today.isoformat()
    main()
    doc = json.loads(out.read_text())
    assert doc["retrieved"] == today.isoformat()
    assert doc["page_sha256"] == hashlib.sha256(source.read_bytes()).hexdigest()
    assert doc["count"] == 3
    with pytest.raises(FileExistsError):
        main()


@pytest.mark.parametrize("html", ["<h1>Unavailable</h1>", HTML + HTML])
def test_do_not_publish_empty_or_duplicate_rows(tmp_path, monkeypatch, html):
    source = tmp_path / "page.html"
    source.write_text(html)
    monkeypatch.setattr(sys, "argv", ["collect", str(source), "--check"])
    with pytest.raises(SystemExit, match="2"):
        main()
