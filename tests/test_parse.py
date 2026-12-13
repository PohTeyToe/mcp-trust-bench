from collect.parse_fabric_tools import lines_of, parse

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
