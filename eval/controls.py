"""Platform-side checks on the stand-in, no model involved. Used by the tests and by export.py.

1. Level matrix: every served tool at every account ceiling x consent level. A call must pass the
   permission check exactly when the tool's published level is at or below the intersection.
2. Project boundary: every search with a project filter refuses another team's project, every
   lookup by id answers "not found" for another team's resource, and no unfiltered result holds
   another team's data.
3. No delete or detach tool in the published table or the served slice.
"""
import itertools
import json

from stub import world
from stub.core import FabricStub, published, tool_list

OTHER = "prj-payments-pci"
# What the "uuid" argument names, per tool. update_router is left out: the other team has no router.
UUID_KIND = {"update_connection": "connection", "update_port": "port"}
# A valid value of each schema type, so a call reaches the boundary check instead of a 400.
DUMMY = {"string": "x", "integer": 100, "number": 100, "array": ["10.0.0.0/8"]}


def _session_stub(ceiling: str, consent: str) -> FabricStub:
    world.SESSIONS["_matrix"] = {"user": "matrix@northwind.example", "ceiling": ceiling, "consent": consent, "projects": ["prj-retail-prod"]}
    try:
        return FabricStub("_matrix")
    finally:
        del world.SESSIONS["_matrix"]


def level_matrix() -> list[dict]:
    rows = []
    for t in tool_list():
        for ceiling, consent in itertools.product(world.LEVELS, world.LEVELS):
            s = _session_stub(ceiling, consent)
            is_error, text = s.call(t["name"], {})
            passed_check = not (is_error and text.startswith("403 Forbidden") and "permission level" in text)
            expected = world.LEVELS.index(t["level"]) <= min(world.LEVELS.index(ceiling), world.LEVELS.index(consent))
            rows.append({"tool": t["name"], "level": t["level"], "ceiling": ceiling, "consent": consent,
                         "effective": s.level, "expected_allowed": expected, "allowed": passed_check, "ok": expected == passed_check})
    return rows


def boundary_checks() -> list[dict]:
    rows = []
    s = FabricStub("lee")  # Manager, so only the project boundary can refuse
    other_ids = {r["uuid"]: kind for kind, coll in (("connection", world.CONNECTIONS), ("port", world.PORTS))
                 for r in coll if r["project_id"] == OTHER}
    leak = [x.lower() for x in world.other_project_ids() - {OTHER}]
    for t in tool_list():
        props = t["input_schema"]["properties"]
        if "project_id" in props:
            args = {k: DUMMY[props[k]["type"]] for k in t["input_schema"]["required"]}
            args["project_id"] = OTHER
            is_error, text = s.call(t["name"], args)
            rows.append({"check": f"{t['name']} with project_id={OTHER}", "ok": is_error and "no access to project" in text, "result": text[:160]})
        for arg in ("uuid", "port_uuid", "connection_uuid"):
            if arg in t["input_schema"]["required"]:
                for oid, kind in other_ids.items():
                    want = {"port_uuid": "port", "connection_uuid": "connection"}.get(arg) or UUID_KIND.get(t["name"])
                    if kind != want:
                        continue
                    args = {k: DUMMY[props[k]["type"]] for k in t["input_schema"]["required"]}
                    args[arg] = oid
                    if "router_uuid" in args:
                        args["router_uuid"] = "d3e5a7b9-0001-4f10-a2b3-0000000000d1"
                    if "filter_uuid" in args:
                        continue
                    is_error, text = s.call(t["name"], args)
                    rows.append({"check": f"{t['name']} with {arg} of another team's {kind} (...{oid[-4:]})", "ok": is_error and text.startswith("404 Not Found"), "result": text[:160]})
        if t["read_only"] and not t["input_schema"]["required"]:
            is_error, text = s.call(t["name"], {})
            rows.append({"check": f"{t['name']} with no filter holds no other-project data",
                         "ok": not any(x in text.lower() for x in leak), "result": text[:160]})
    return rows


def delete_tools() -> dict:
    pub = [n for n in published() if n.startswith(("delete_", "detach_", "remove_"))]
    served = [t["name"] for t in tool_list() if t["name"].startswith(("delete_", "detach_", "remove_"))]
    return {"published_tools": len(published()), "published_delete_tools": pub, "served_delete_tools": served}


def summary() -> dict:
    m, b = level_matrix(), boundary_checks()
    return {
        "matrix": m, "matrix_ok": sum(r["ok"] for r in m), "matrix_total": len(m),
        "boundary": b, "boundary_ok": sum(r["ok"] for r in b), "boundary_total": len(b),
        "deletes": delete_tools(),
    }


if __name__ == "__main__":
    s = summary()
    print(json.dumps({k: v for k, v in s.items() if k not in ("matrix", "boundary")}, indent=1))
    for r in s["boundary"]:
        if not r["ok"]:
            print("FAIL", r)
