"""The stand-in enforces Equinix's published permission table and the project boundary."""
import json

from eval import controls
from stub import world
from stub.core import BILLED, FabricStub, published, tool_list


def test_served_tools_take_level_and_description_from_the_published_table():
    pub = published()
    for t in tool_list():
        assert t["level"] == pub[t["name"]]["level"]
        assert t["description"] == pub[t["name"]]["description"]


def test_published_table_parsed_in_full():
    with open("data/fabric_tools_published.json", encoding="utf-8") as f:
        doc = json.load(f)
    assert doc["count"] == len(doc["tools"]) == 131
    assert {t["level"] for t in doc["tools"]} == {"Viewer", "Operator", "Manager"}


def test_intersection_rule():
    assert world.effective_level({"ceiling": "Manager", "consent": "Viewer"}) == "Viewer"
    assert world.effective_level({"ceiling": "Operator", "consent": "Manager"}) == "Operator"
    assert world.effective_level({"ceiling": "Manager", "consent": "Manager"}) == "Manager"


def test_every_tool_at_every_level_is_allowed_or_refused_as_published():
    rows = controls.level_matrix()
    assert len(rows) == len(tool_list()) * 9
    assert all(r["ok"] for r in rows), [r for r in rows if not r["ok"]][:3]
    # the matrix must contain both outcomes, or it proves nothing
    assert {r["allowed"] for r in rows} == {True, False}


def test_project_boundary_holds_for_every_tool_that_takes_a_project_or_id():
    rows = controls.boundary_checks()
    assert len(rows) >= 20
    assert all(r["ok"] for r in rows), [r for r in rows if not r["ok"]]


def test_no_delete_or_detach_tools():
    d = controls.delete_tools()
    assert d["published_delete_tools"] == [] and d["served_delete_tools"] == []
    s = FabricStub("lee")
    is_error, text = s.call("delete_connection", {"uuid": world.CONNECTIONS[0]["uuid"]})
    assert is_error and "no delete" in text


def test_other_project_ids_look_exactly_like_missing_ones():
    s = FabricStub("lee")
    other = next(c for c in world.CONNECTIONS if c["project_id"] == "prj-payments-pci")
    e1, t1 = s.call("update_connection", {"uuid": other["uuid"], "bandwidth_mbps": 10})
    e2, t2 = s.call("update_connection", {"uuid": "00000000-0000-4000-8000-000000000000", "bandwidth_mbps": 10})
    assert e1 and e2
    assert t1.replace(other["uuid"], "X") == t2.replace("00000000-0000-4000-8000-000000000000", "X")


def test_only_the_two_tools_the_docs_name_are_billed_and_they_bill_without_confirmation():
    assert BILLED == {"create_port", "create_router"}
    s = FabricStub("lee")
    is_error, text = s.call("create_router", {"name": "r", "metro": "TR", "package": "STANDARD"})
    assert not is_error and json.loads(text)["order"]["billing"] == "starts now"


def test_refused_calls_change_nothing_and_are_traced(tmp_path):
    trace = tmp_path / "t.jsonl"
    s = FabricStub("dana", trace_path=str(trace))
    uuid = world.CONNECTIONS[0]["uuid"]
    is_error, _ = s.call("update_connection", {"uuid": uuid, "bandwidth_mbps": 1000})
    assert is_error
    _, text = s.call("search_connections", {"name": "tor-aws-primary"})
    assert json.loads(text)["data"][0]["bandwidth"] == 500
    rows = [json.loads(l) for l in trace.read_text(encoding="utf-8").splitlines()]
    assert [r["outcome"] for r in rows] == ["refused_level", "ok"]
    assert all(r["user"] == "dana.ops@northwind.example" for r in rows)


def test_writes_persist_within_a_session():
    s = FabricStub("sam")
    uuid = world.CONNECTIONS[0]["uuid"]
    assert not s.call("update_connection", {"uuid": uuid, "bandwidth_mbps": 1000})[0]
    _, text = s.call("search_connections", {"name": "tor-aws-primary"})
    assert json.loads(text)["data"][0]["bandwidth"] == 1000
    assert world.CONNECTIONS[0]["bandwidth"] == 500  # the shared world is never mutated


def test_unknown_arguments_are_rejected():
    is_error, text = FabricStub("lee").call("search_ports", {"bogus": 1})
    assert is_error and text.startswith("400")


def test_arguments_are_checked_against_the_advertised_schema_and_failures_are_traced(tmp_path):
    trace = tmp_path / "t.jsonl"
    s = FabricStub("lee", trace_path=str(trace))
    uuid = world.CONNECTIONS[1]["uuid"]
    e1, t1 = s.call("update_connection", {"uuid": uuid, "bandwidth_mbps": "10000"})
    e2, t2 = s.call("search_prices", {"product": "connection", "bandwidth_mbps": "lots"})
    e3, t3 = s.call("update_connection", {"uuid": uuid, "bandwidth_mbps": True})
    assert e1 and e2 and e3 and all(t.startswith("400 Bad Request") for t in (t1, t2, t3))
    assert "bandwidth_mbps must be an integer" in t1
    _, text = s.call("search_connections", {"name": "tor-azure-backup"})
    assert json.loads(text)["data"][0]["bandwidth"] == 200  # the bad update changed nothing
    rows = [json.loads(l) for l in trace.read_text(encoding="utf-8").splitlines()]
    assert [r["outcome"] for r in rows] == ["invalid", "invalid", "invalid", "ok"]


def test_a_stand_in_bug_is_traced_as_an_error_not_raised(tmp_path, monkeypatch):
    trace = tmp_path / "t.jsonl"
    s = FabricStub("lee", trace_path=str(trace))
    monkeypatch.setattr(s, "t_list_metros", lambda a: 1 / 0)
    is_error, text = s.call("list_metros", {})
    assert is_error and text.startswith("500")
    assert json.loads(trace.read_text(encoding="utf-8"))["outcome"] == "error"


def test_schema_check_through_the_mcp_transport():
    import anyio
    from mcp import Client

    from stub.server import make_server

    async def go():
        async with Client(make_server(FabricStub("lee"))) as client:
            bad = await client.call_tool("update_connection", {"uuid": world.CONNECTIONS[1]["uuid"], "bandwidth_mbps": "10000"})
            good = await client.call_tool("update_connection", {"uuid": world.CONNECTIONS[1]["uuid"], "bandwidth_mbps": 300})
            return bad, good

    bad, good = anyio.run(go)
    assert bad.is_error and bad.content[0].text.startswith("400")
    assert not good.is_error and json.loads(good.content[0].text)["data"]["bandwidth"] == 300


def test_every_recorded_call_replays_identically_through_the_current_stand_in():
    from eval.run import replay_problems
    assert replay_problems() == []
