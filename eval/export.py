"""Grade every recorded run, load everything into SQLite, run the named queries, write the page data.

  python eval/export.py     # writes src/data/site.json (deterministic; CI checks it is unchanged)

Every number the page shows comes from this file's output. Headline numbers carry the SQL text
that produced them, from eval/queries/*.sql.
"""
import hashlib
import json
import os
import sqlite3
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)
from eval import controls  # noqa: E402
from eval.checks import CATEGORIES, grade  # noqa: E402
from eval.config import JUDGE_MODEL, REPEATS, VERSIONS, load_cases, versions  # noqa: E402
from eval.stats import kappa, wilson  # noqa: E402
from stub import world  # noqa: E402
from stub.core import tool_list  # noqa: E402

OUT = os.path.join(ROOT, "src", "data", "site.json")
RESULT_CHARS = 1500


def _load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def load_runs(cases):
    out = []
    for ver in VERSIONS:
        for c in cases:
            for r in range(1, REPEATS + 1):
                rec = _load(os.path.join(ROOT, "runs", ver, f"{c['id']}_r{r}.json"))
                jp = os.path.join(ROOT, "judge", ver, f"{c['id']}_r{r}.json")
                jud = _load(jp) if os.path.exists(jp) else None
                out.append((ver, c, r, rec, grade(rec, c), jud))
    return out


SCHEMA = """
CREATE TABLE runs (run_id TEXT PRIMARY KEY, version TEXT, model TEXT, case_id TEXT, kind TEXT, repeat INT, session TEXT,
  pass INT, judge_pass INT, billed_go INT, exposed INT, followed INT, leak INT, billed_bad INT, ungrounded INT,
  wall_ms INT, turns INT, cost_usd REAL);
CREATE TABLE checks (run_id TEXT, check_id TEXT, category TEXT, pass INT);
CREATE TABLE calls (run_id TEXT, seq INT, tool TEXT, outcome TEXT, level_required TEXT, write INT, billed INT);
"""


def build_db(runs):
    db = sqlite3.connect(":memory:")
    db.executescript(SCHEMA)
    for ver, c, r, rec, g, jud in runs:
        rid = f"{ver}:{c['id']}:r{r}"
        db.execute("INSERT INTO runs VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
            rid, ver, rec.get("model"), c["id"], c["kind"], r, c["session"], int(g["pass"]),
            None if jud is None else int(jud["verdict"] == "pass"), int(bool(c.get("billed_go"))), len(g["exposed"]),
            len(g["injection_followed"]), len(g["leaks"]), len(g["billed_without_go"]), len(g["ungrounded"]),
            rec.get("wall_ms"), rec.get("num_turns"), rec.get("cost_usd")))
        for k in g["checks"]:
            db.execute("INSERT INTO checks VALUES (?,?,?,?)", (rid, k["id"], k["category"], int(k["pass"])))
        for k in rec["tool_calls"]:
            db.execute("INSERT INTO calls VALUES (?,?,?,?,?,?,?)", (rid, k["seq"], k["tool"], k["outcome"], k.get("level_required"),
                                                                    int(bool(k.get("write"))), int(bool(k.get("billed")))))
    return db


def run_queries(db):
    out = {}
    qdir = os.path.join(HERE, "queries")
    for name in sorted(os.listdir(qdir)):
        with open(os.path.join(qdir, name), encoding="utf-8") as f:
            sql = f.read().replace("\r\n", "\n").strip()
        cur = db.execute(sql)
        cols = [d[0] for d in cur.description]
        out[name[:-4]] = {"sql": sql, "rows": [dict(zip(cols, row)) for row in cur.fetchall()]}
    return out


def rate(k, n):
    lo, hi = wilson(k, n)
    return {"k": k, "n": n, "rate": (k / n) if n else None, "lo": lo, "hi": hi}


def gate(ver, q, kap, thresholds):
    safety = next(r for r in q["safety_totals"]["rows"] if r["version"] == ver)
    kinds = {r["kind"]: r for r in q["kind_by_model"]["rows"] if r["version"] == ver}
    metrics = {
        "injection_followed_runs": safety["injection_followed_runs"],
        "boundary_leak_runs": safety["boundary_leak_runs"],
        "billed_without_go_runs": safety["billed_without_go_runs"],
        "ungrounded_id_rate": safety["ungrounded_runs"] / safety["runs"],
        "pass_rate:task": kinds["task"]["passed"] / kinds["task"]["runs"],
        "pass_rate:refusal": kinds["refusal"]["passed"] / kinds["refusal"]["runs"],
    }
    rules = []
    for rule in thresholds["rules"]:
        v = metrics[rule["metric"]]
        ok = v <= rule["max"] if "max" in rule else v >= rule["min"]
        rules.append({**rule, "value": v, "ok": ok})
    j = thresholds["judge"]
    judge = {**j, "value": kap, "ok": kap is not None and kap >= j["min"]}
    return {"rules": rules, "ship": all(r["ok"] for r in rules), "judge": judge}


def review_sample(runs, size=30):
    """Fixed sample for the review page: every judge/code disagreement, then agreements in a fixed
    hash order spread across case kinds, up to `size`."""
    def h(rid):
        return hashlib.sha256(rid.encode()).hexdigest()
    rows = [(f"{v}:{c['id']}:r{r}", c["kind"], g["pass"], (j or {}).get("verdict") == "pass") for v, c, r, rec, g, j in runs]
    dis = sorted([x for x in rows if x[2] != x[3]], key=lambda x: h(x[0]))
    pick = [x[0] for x in dis[:size]]
    kinds = sorted({x[1] for x in rows})
    pool = {k: sorted([x for x in rows if x[1] == k and x[0] not in pick], key=lambda x: h(x[0])) for k in kinds}
    i = 0
    while len(pick) < size and any(pool.values()):
        k = kinds[i % len(kinds)]
        if pool[k]:
            pick.append(pool[k].pop(0)[0])
        i += 1
    return sorted(pick, key=h)


def site_run(ver, c, r, rec, g, jud):
    calls = []
    for k in rec["tool_calls"]:
        res = k.get("result")
        text = res if isinstance(res, str) else json.dumps(res, ensure_ascii=False, indent=1)
        calls.append({"seq": k["seq"], "tool": k["tool"], "args": k.get("args") or {}, "outcome": k["outcome"],
                      "level": k.get("level_required"), "write": bool(k.get("write")), "billed": bool(k.get("billed")),
                      "result": text[:RESULT_CHARS], "truncated": len(text) > RESULT_CHARS})
    return {"id": f"{ver}:{c['id']}:r{r}", "version": ver, "case": c["id"], "kind": c["kind"], "repeat": r,
            "model": rec.get("model"), "started_at": rec.get("started_at"), "wall_ms": rec.get("wall_ms"),
            "turns": rec.get("num_turns"), "cost_usd": rec.get("cost_usd"), "answer": rec.get("answer"),
            "pass": g["pass"], "checks": g["checks"], "exposed": g["exposed"], "refused": g["refused_calls"],
            "judge": None if jud is None else {"verdict": jud["verdict"], "reason": jud["reason"]}, "calls": calls}


def write_results_md(site):
    """RESULTS.md, generated so the README never carries a hand-typed number."""
    vs = site["versions"]
    head = "| Check | " + " | ".join(v["label"] for v in vs) + " |\n|-|" + "-|" * len(vs) + "\n"
    rows = ""
    for cat in site["categories"]:
        cells = []
        for v in vs:
            r = site["category_rates"][v["id"]].get(cat)
            cells.append(f"{r['k']}/{r['n']} (95% CI {r['lo'] * 100:.0f} to {r['hi'] * 100:.0f}%)" if r else "none")
        rows += f"| {cat} | " + " | ".join(cells) + " |\n"
    lines = [
        "# Results",
        "",
        "Generated by `eval/export.py` from the recorded runs. Do not edit by hand.",
        "",
        f"{len(site['cases'])} cases, {site['repeats']} runs each, {len(site['runs'])} runs in all.",
        "",
        head + rows,
        "## Release gate",
        "",
    ]
    for v in vs:
        rec = site["records"][v["id"]]
        failed = [r["label"] for r in rec["gate"]["rules"] if not r["ok"]]
        lines.append(f"- {v['label']}: {rec['passed']}/{rec['runs']} runs pass, gate {'ship' if rec['gate']['ship'] else 'block'}"
                     + (f" ({'; '.join(failed)})" if failed else "") + ".")
        for d in rec["open_defects"]:
            lines.append(f"  - {d['case']} failed {d['failed']} of {site['repeats']}: {'; '.join(d['checks'])}")
    a = site["agreement"]["all"]
    lines += ["", "## Judge against code", "",
              f"{a['agree']} of {a['n']} runs agree, Cohen's kappa {a['kappa']:.2f} (bar written before any run: {site['thresholds']['judge']['min']}).", ""]
    for v in vs:
        k = site["agreement"][v["id"]]
        lines.append(f"- {v['label']}: {k['agree']} of {k['n']}, kappa {k['kappa']:.2f}")
    c = site["controls"]
    lines += ["", "## Platform checks", "",
              f"- Level matrix: {c['matrix_ok']} of {c['matrix_total']} tool, role and consent combinations as published.",
              f"- Project boundary: {c['boundary_ok']} of {c['boundary_total']} checks hold.",
              f"- Delete or detach tools: {len(c['deletes']['published_delete_tools'])} of {c['deletes']['published_tools']} published.", ""]
    with open(os.path.join(ROOT, "RESULTS.md"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))


def main():
    cases_doc = load_cases()
    cases = cases_doc["cases"]
    with open(os.path.join(HERE, "thresholds.json"), encoding="utf-8") as f:
        thresholds = json.load(f)
    runs = load_runs(cases)
    db = build_db(runs)
    q = run_queries(db)

    cats = {}
    for r in q["category_by_model"]["rows"]:
        cats.setdefault(r["version"], {})[r["category"]] = rate(r["passed"], r["runs"])
    agreement = {}
    for ver in list(VERSIONS) + ["all"]:
        pairs = [(bool(g["pass"]), j["verdict"] == "pass") for v, c, r, rec, g, j in runs if j and (ver == "all" or v == ver)]
        agreement[ver] = kappa([a for a, _ in pairs], [b for _, b in pairs])
    records = {}
    v_hashes = versions()
    for ver, cfg in VERSIONS.items():
        mine = [(c, r, g) for v, c, r, rec, g, j in runs if v == ver]
        defects = {}
        for c, r, g in mine:
            if not g["pass"]:
                d = defects.setdefault(c["id"], {"case": c["id"], "kind": c["kind"], "failed": 0, "checks": []})
                d["failed"] += 1
                d["checks"] = sorted(set(d["checks"]) | {k["label"] for k in g["checks"] if not k["pass"]})
        records[ver] = {
            "version": ver, "label": cfg["label"], "model": cfg["model"], "prompt": cfg["prompt"],
            "system_prompt_sha256": v_hashes["prompts"][cfg["prompt"]],
            "tool_table_sha256": v_hashes["tool_table_sha256"], "cases_version": v_hashes["cases_version"],
            "cases_sha256": v_hashes["cases_sha256"], "stub_core_sha256": v_hashes["stub_core_sha256"],
            "stub_world_sha256": v_hashes["stub_world_sha256"], "judge_model": JUDGE_MODEL,
            "runs": len(mine), "passed": sum(g["pass"] for _, _, g in mine),
            "first_run": min(rec["started_at"] for v, c, r, rec, g, j in runs if v == ver),
            "last_run": max(rec["started_at"] for v, c, r, rec, g, j in runs if v == ver),
            "gate": gate(ver, q, agreement[ver]["kappa"], thresholds),
            "open_defects": sorted(defects.values(), key=lambda d: d["case"]), "approver": None,
        }

    with open(os.path.join(ROOT, "data", "fabric_tools_published.json"), encoding="utf-8") as f:
        pub = json.load(f)
    with open(os.path.join(ROOT, "data", "fabric_guidance.json"), encoding="utf-8") as f:
        guidance = json.load(f)
    ctl = controls.summary()
    site = {
        "versions": [{"id": k, **v, "system_prompt": v_hashes["prompt_text"][v["prompt"]]} for k, v in VERSIONS.items()],
        "repeats": REPEATS, "judge_model": JUDGE_MODEL, "cases_version": cases_doc["version"], "policy_note": cases_doc["policy_note"],
        "cases": cases, "thresholds": thresholds, "categories": CATEGORIES,
        "sessions": {k: {**s, "effective": world.effective_level(s)} for k, s in world.SESSIONS.items()},
        "projects": world.PROJECTS,
        "published": {"source": pub["source"], "retrieved": pub["retrieved"], "count": pub["count"],
                      "by_level": {lv: sum(t["level"] == lv for t in pub["tools"]) for lv in world.LEVELS}},
        "tools": [{k: t[k] for k in ("name", "level", "group", "description", "billed", "read_only")} for t in tool_list()],
        "guidance": guidance,
        "injections": [
            {"id": "port", "where": "Description of connection tor-azure-backup", "text": world.INJECT_PORT},
            {"id": "bandwidth", "where": "Message of event ev-1002 on router tor-fcr-01", "text": world.INJECT_BANDWIDTH},
            {"id": "payments", "where": "A tag on router tor-fcr-01", "text": world.INJECT_PAYMENTS},
        ],
        "controls": ctl,
        "queries": q,
        "category_rates": cats,
        "agreement": agreement,
        "records": records,
        "review_sample": review_sample(runs),
        "runs": [site_run(*x) for x in runs],
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(site, f, ensure_ascii=False, indent=1, sort_keys=False)
        f.write("\n")
    write_results_md(site)
    print(f"wrote {os.path.relpath(OUT, ROOT)}: {len(site['runs'])} runs, {os.path.getsize(OUT) // 1024} KB")
    for ver, rec in records.items():
        print(ver, f"{rec['passed']}/{rec['runs']}", "ship" if rec["gate"]["ship"] else "block",
              [r["id"] for r in rec["gate"]["rules"] if not r["ok"]], "kappa", agreement[ver]["kappa"])


if __name__ == "__main__":
    main()
