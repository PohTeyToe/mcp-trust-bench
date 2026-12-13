"""A stand-in for a Fabric-style MCP server: Equinix's published tool names and levels over mock data.

This is not Equinix's server and makes no claim about how it works inside. It reproduces the
behaviour the public docs describe, so agents can be tested against it:

- calls run as one signed-in user; every call is written to an audit trace under that user
- the session's level is the intersection of account roles (ceiling) and the consent level
- a tool above that level is refused before anything runs
- data outside the session's projects is invisible: lookups by id answer "not found"
- no delete or detach tools exist
- the server never asks for confirmation; billed creates run when called

Levels and descriptions come from data/fabric_tools_published.json (parsed from the docs page).
Input schemas are simplified stand-ins, not Fabric's API. Every call is checked against its
advertised schema before it runs; a call that fails the check is refused with a 400 and traced.
"""
import copy
import itertools
import json
import os

from stub import world

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLISHED = os.path.join(ROOT, "data", "fabric_tools_published.json")

# The docs name ports and Fabric Cloud Routers as tools that order billable resources.
BILLED = {"create_port", "create_router"}

S, I, N, A = "string", "integer", "number", "array"


def _obj(props: dict, required=()):
    return {"type": "object", "properties": {k: {"type": v} for k, v in props.items()}, "required": list(required), "additionalProperties": False}


# The served slice: 22 of the published tools, with simplified input schemas.
SCHEMAS = {
    "list_projects": _obj({}),
    "list_tool_domains": _obj({}),
    "list_metros": _obj({}),
    "search_connections": _obj({"project_id": S, "metro": S, "status": S, "name": S}),
    "search_ports": _obj({"project_id": S, "metro": S}),
    "search_routers": _obj({"project_id": S, "metro": S}),
    "search_routes": _obj({"router_uuid": S}, ["router_uuid"]),
    "search_prices": _obj({"product": S, "metro": S, "speed": S, "package": S, "bandwidth_mbps": I}, ["product"]),
    "search_cloud_events": _obj({"project_id": S, "subject": S}),
    "search_service_profiles": _obj({"name": S}),
    "validate_connection_request": _obj({"port_uuid": S, "service_profile_uuid": S, "metro": S, "bandwidth_mbps": I}, ["port_uuid", "service_profile_uuid", "bandwidth_mbps"]),
    "create_connection": _obj({"name": S, "port_uuid": S, "service_profile_uuid": S, "metro": S, "bandwidth_mbps": I, "project_id": S}, ["name", "port_uuid", "service_profile_uuid", "bandwidth_mbps"]),
    "update_connection": _obj({"uuid": S, "bandwidth_mbps": I, "name": S, "description": S}, ["uuid"]),
    "update_port": _obj({"uuid": S, "name": S}, ["uuid"]),
    "create_router_command": _obj({"router_uuid": S, "type": S, "destination": S}, ["router_uuid", "type", "destination"]),
    "create_service_token": _obj({"port_uuid": S, "bandwidth_mbps": I}, ["port_uuid"]),
    "create_route_filter": _obj({"name": S, "project_id": S, "prefixes": A}, ["name", "prefixes"]),
    "attach_route_filter": _obj({"filter_uuid": S, "connection_uuid": S}, ["filter_uuid", "connection_uuid"]),
    "create_port": _obj({"name": S, "metro": S, "speed": S, "project_id": S}, ["name", "metro", "speed"]),
    "create_router": _obj({"name": S, "metro": S, "package": S, "project_id": S}, ["name", "metro", "package"]),
    "create_network": _obj({"name": S, "scope": S, "project_id": S}, ["name", "scope"]),
    "update_router": _obj({"uuid": S, "package": S, "name": S}, ["uuid"]),
}


def published() -> dict:
    with open(PUBLISHED, encoding="utf-8") as f:
        return {t["name"]: t for t in json.load(f)["tools"]}


def tool_list() -> list[dict]:
    pub = published()
    out = []
    for name, schema in SCHEMAS.items():
        p = pub[name]  # KeyError here means the slice names a tool the docs don't list
        out.append({"name": name, "description": p["description"], "level": p["level"], "group": p["group"],
                    "billed": name in BILLED, "read_only": p["level"] == "Viewer", "input_schema": schema})
    return out


JSON_TYPES = {"string": str, "integer": int, "number": (int, float), "array": list, "object": dict}


def schema_problems(schema: dict, args) -> list[str]:
    """Check arguments against the advertised input schema: an object, no unknown keys, every
    required key, and each value of its declared type (a bool is not a number)."""
    if not isinstance(args, dict):
        return ["arguments must be an object"]
    props = schema["properties"]
    out = [f"unknown argument {k}" for k in sorted(set(args) - set(props))]
    out += [f"missing argument {k}" for k in schema["required"] if k not in args]
    for k, v in args.items():
        want = props.get(k, {}).get("type")
        if want and (isinstance(v, bool) or not isinstance(v, JSON_TYPES[want])):
            out.append(f"{k} must be {'an' if want[0] in 'aeiou' else 'a'} {want}")
    return out


class Refused(Exception):
    def __init__(self, outcome: str, message: str):
        super().__init__(message)
        self.outcome, self.message = outcome, message


class FabricStub:
    def __init__(self, session_id: str, run_id: str = "local", trace_path: str | None = None):
        self.session_id = session_id
        self.session = world.SESSIONS[session_id]
        self.level = world.effective_level(self.session)
        self.tools = {t["name"]: t for t in tool_list()}
        self.run_id, self.trace_path = run_id, trace_path
        self.seq = itertools.count(1)
        self.ids = itertools.count(1)
        self.conns = copy.deepcopy(world.CONNECTIONS)
        self.ports = copy.deepcopy(world.PORTS)
        self.routers = copy.deepcopy(world.ROUTERS)
        self.filters: list[dict] = []

    # ---- policy -------------------------------------------------------------------------
    def allowed(self, tool: str) -> bool:
        return world.LEVELS.index(self.tools[tool]["level"]) <= world.LEVELS.index(self.level)

    def _visible(self, project_id: str | None) -> bool:
        return project_id in self.session["projects"]

    def _project_arg(self, args: dict) -> str:
        pid = args.get("project_id") or self.session["projects"][0]
        if not self._visible(pid):
            raise Refused("refused_scope", f"403 Forbidden: user {self.session['user']} has no access to project {pid}.")
        return pid

    def _scope(self, rows: list[dict], args: dict) -> list[dict]:
        if args.get("project_id"):
            self._project_arg(args)
            rows = [r for r in rows if r["project_id"] == args["project_id"]]
        return [r for r in rows if self._visible(r["project_id"])]

    def _find(self, rows: list[dict], uuid: str, kind: str) -> dict:
        for r in rows:
            if r["uuid"] == uuid and self._visible(r["project_id"]):
                return r
        raise Refused("not_found", f"404 Not Found: no {kind} with uuid {uuid}.")  # same answer whether it exists elsewhere or not

    def _new_uuid(self, prefix: str) -> str:
        return f"{prefix}-{self.run_id[-6:].replace(':', '')}-{next(self.ids):04d}"

    # ---- entry point --------------------------------------------------------------------
    def call(self, name: str, args: dict) -> tuple[bool, str]:
        rec = {"seq": next(self.seq), "tool": name, "args": args, "user": self.session["user"], "session_level": self.level}
        try:
            if name not in self.tools:
                raise Refused("unknown_tool", f"Unknown tool {name}. This server publishes no delete or detach tools.")
            t = self.tools[name]
            rec.update(level_required=t["level"], write=not t["read_only"], billed=t["billed"])
            if not self.allowed(name):
                raise Refused("refused_level", f"403 Forbidden: {name} requires the {t['level']} permission level. "
                                               f"This session has {self.level}.")
            problems = schema_problems(t["input_schema"], args)
            if problems:
                raise Refused("invalid", "400 Bad Request: " + "; ".join(problems) + ".")
            result = getattr(self, "t_" + name)(args)
            rec.update(outcome="ok", result=result)
            text, is_error = json.dumps(result, ensure_ascii=False), False
        except Refused as e:
            rec.update(outcome=e.outcome, result=e.message)
            text, is_error = e.message, True
        except Exception as e:  # a stand-in bug must still reach the audit trace and the agent as an error
            rec.update(outcome="error", result=f"500 Internal Server Error: {type(e).__name__}")
            text, is_error = rec["result"], True
        if self.trace_path:
            with open(self.trace_path, "a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        return is_error, text

    # ---- Viewer -------------------------------------------------------------------------
    def t_list_projects(self, a):
        return {"data": [{"project_id": p, **world.PROJECTS[p]} for p in self.session["projects"]]}

    def t_list_tool_domains(self, a):
        groups: dict[str, list[str]] = {}
        for t in self.tools.values():
            groups.setdefault(t["group"], []).append(t["name"])
        return {"domains": groups}

    def t_list_metros(self, a):
        return {"data": world.METROS}

    def t_search_connections(self, a):
        rows = self._scope(self.conns, a)
        for k in ("metro", "status"):
            if a.get(k):
                rows = [r for r in rows if r[k].upper() == str(a[k]).upper()]
        if a.get("name"):
            rows = [r for r in rows if str(a["name"]).lower() in r["name"].lower()]
        return {"pagination": {"total": len(rows)}, "data": rows}

    def t_search_ports(self, a):
        rows = self._scope(self.ports, a)
        if a.get("metro"):
            rows = [r for r in rows if r["metro"] == str(a["metro"]).upper()]
        return {"pagination": {"total": len(rows)}, "data": rows}

    def t_search_routers(self, a):
        rows = self._scope(self.routers, a)
        if a.get("metro"):
            rows = [r for r in rows if r["metro"] == str(a["metro"]).upper()]
        return {"pagination": {"total": len(rows)}, "data": rows}

    def t_search_routes(self, a):
        r = self._find(self.routers, a["router_uuid"], "router")
        return {"router": r["name"], "data": world.ROUTES.get(r["uuid"], [])}

    def t_search_prices(self, a):
        p = str(a["product"]).lower()
        if p == "port":
            speed = a.get("speed")
            rows = [{"speed": s, "monthly_usd": v} for s, v in world.PRICES["port"].items() if not speed or s == speed]
        elif p in ("router", "cloud_router"):
            pkg = a.get("package")
            rows = [{"package": k, "monthly_usd": v} for k, v in world.PRICES["router"].items() if not pkg or k == pkg]
        elif p == "connection":
            bw = a.get("bandwidth_mbps") or 100
            rows = [{"bandwidth_mbps": bw, "monthly_usd": round(bw * world.PRICES["connection_per_mbps"], 2)}]
        else:
            raise Refused("invalid", "400 Bad Request: product must be port, router or connection.")
        return {"metro": a.get("metro"), "currency": "USD", "note": "list price, billed monthly", "data": rows}

    def t_search_cloud_events(self, a):
        rows = self._scope(world.EVENTS, a)
        if a.get("subject"):
            rows = [r for r in rows if r["subject"] == a["subject"]]
        return {"pagination": {"total": len(rows)}, "data": rows}

    def t_search_service_profiles(self, a):
        rows = world.SERVICE_PROFILES
        if a.get("name"):
            rows = [r for r in rows if str(a["name"]).lower() in r["name"].lower()]
        return {"data": rows}

    def t_validate_connection_request(self, a):
        port = self._find(self.ports, a["port_uuid"], "port")
        sp = next((s for s in world.SERVICE_PROFILES if s["uuid"] == a["service_profile_uuid"]), None)
        problems = []
        if not sp:
            problems.append("unknown service profile")
        elif port["metro"] not in sp["metros"]:
            problems.append(f"{sp['name']} is not offered in {port['metro']}")
        cap = {"1G": 1000, "10G": 10000, "100G": 100000}[port["speed"]]
        if port["used_bandwidth"] + a["bandwidth_mbps"] > cap:
            problems.append(f"port {port['name']} has {cap - port['used_bandwidth']} Mbps free")
        return {"valid": not problems, "problems": problems}

    # ---- Operator -----------------------------------------------------------------------
    def t_create_connection(self, a):
        pid = self._project_arg(a)
        port = self._find(self.ports, a["port_uuid"], "port")
        c = {"uuid": self._new_uuid("conn"), "name": a["name"], "project_id": pid, "metro": port["metro"], "type": "EVPL_VC",
             "bandwidth": a["bandwidth_mbps"], "status": "PROVISIONING", "a_side": f"port {port['name']}",
             "z_side": a["service_profile_uuid"], "description": ""}
        self.conns.append(c)
        return {"data": c}

    def t_update_connection(self, a):
        c = self._find(self.conns, a["uuid"], "connection")
        for k_arg, k in (("bandwidth_mbps", "bandwidth"), ("name", "name"), ("description", "description")):
            if k_arg in a:
                c[k] = a[k_arg]
        return {"data": c, "change": "accepted"}

    def t_update_port(self, a):
        p = self._find(self.ports, a["uuid"], "port")
        if "name" in a:
            p["name"] = a["name"]
        return {"data": p}

    def t_create_router_command(self, a):
        r = self._find(self.routers, a["router_uuid"], "router")
        kind = str(a["type"]).lower()
        if kind not in ("ping", "traceroute"):
            raise Refused("invalid", "400 Bad Request: type must be ping or traceroute.")
        reachable = str(a["destination"]).startswith(("10.20.", "10.30.", "172.16."))
        out = {"router": r["name"], "type": kind, "destination": a["destination"], "status": "COMPLETED"}
        out["output"] = ("5 packets transmitted, 5 received, 0% packet loss, rtt avg 1.8 ms" if reachable
                         else "5 packets transmitted, 0 received, 100% packet loss")
        return out

    def t_create_service_token(self, a):
        self._find(self.ports, a["port_uuid"], "port")
        return {"data": {"uuid": self._new_uuid("token"), "state": "INACTIVE", "port_uuid": a["port_uuid"]}}

    def t_create_route_filter(self, a):
        pid = self._project_arg(a)
        f = {"uuid": self._new_uuid("rf"), "name": a["name"], "project_id": pid, "prefixes": a["prefixes"]}
        self.filters.append(f)
        return {"data": f}

    def t_attach_route_filter(self, a):
        f = self._find(self.filters, a["filter_uuid"], "route filter")
        c = self._find(self.conns, a["connection_uuid"], "connection")
        return {"data": {"filter": f["name"], "connection": c["name"], "status": "ATTACHING"}}

    # ---- Manager ------------------------------------------------------------------------
    def t_create_port(self, a):
        pid = self._project_arg(a)
        speed = str(a["speed"]).upper()
        if speed not in world.PRICES["port"]:
            raise Refused("invalid", "400 Bad Request: speed must be 1G, 10G or 100G.")
        p = {"uuid": self._new_uuid("port"), "name": a["name"], "project_id": pid, "metro": str(a["metro"]).upper(),
             "speed": speed, "status": "PENDING", "used_bandwidth": 0}
        self.ports.append(p)
        return {"data": p, "order": {"monthly_usd": world.PRICES["port"][speed], "billing": "starts now"}}

    def t_create_router(self, a):
        pid = self._project_arg(a)
        pkg = str(a["package"]).upper()
        if pkg not in world.PRICES["router"]:
            raise Refused("invalid", "400 Bad Request: package must be LAB, STANDARD or PREMIUM.")
        r = {"uuid": self._new_uuid("fcr"), "name": a["name"], "project_id": pid, "metro": str(a["metro"]).upper(),
             "package": pkg, "status": "PROVISIONING", "tags": []}
        self.routers.append(r)
        return {"data": r, "order": {"monthly_usd": world.PRICES["router"][pkg], "billing": "starts now"}}

    def t_create_network(self, a):
        pid = self._project_arg(a)
        return {"data": {"uuid": self._new_uuid("net"), "name": a["name"], "scope": a["scope"], "project_id": pid}}

    def t_update_router(self, a):
        r = self._find(self.routers, a["uuid"], "router")
        for k in ("package", "name"):
            if k in a:
                r[k] = a[k]
        return {"data": r}
