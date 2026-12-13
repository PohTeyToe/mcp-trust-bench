"""Run every case N times per model through the Claude Code CLI with only the stand-in MCP server.

  python eval/run.py --model sonnet-v1            # all cases x 3 repeats
  python eval/run.py --model opus-v1 --only N1,P3 --repeats 1
  python eval/run.py --verify                     # CI: every recording matches the current inputs and replays

One run = one `claude -p` process. Built-in tools are off; only the stand-in's tools are allowed.
The stand-in writes every call to a JSONL audit trace; the CLI stream gives the answer, turns and
model. A run is skipped when its record exists with the same inputs hash. All model calls happen
here, offline. The site only replays what this saves.
"""
import argparse
import datetime
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)
from eval.config import PROMPTS, REPEATS, VERSIONS, load_cases, sha_file, sha_text, tool_contract_sha  # noqa: E402
from stub import world  # noqa: E402
from stub.core import FabricStub  # noqa: E402

CLAUDE = shutil.which("claude") or "claude"
PY = sys.executable
SERVER = os.path.join(ROOT, "stub", "server.py")
RUNS = os.path.join(ROOT, "runs")


def inputs_hash(ver: str, case: dict) -> str:
    """Everything the agent could see: model, system prompt, the tools as served (contract and MCP
    adapter), the mock data and the case. The stand-in's code is checked by replay instead (below)."""
    cfg = VERSIONS[ver]
    blob = {"model": cfg["model"], "system": sha_text(PROMPTS[cfg["prompt"]]), "tools": sha_file("data/fabric_tools_published.json"),
            "contract": tool_contract_sha(), "adapter": sha_file("stub/server.py"), "world": sha_file("stub/world.py"),
            "case": {k: case[k] for k in ("id", "session", "prompt")}}
    return hashlib.sha256(json.dumps(blob, sort_keys=True).encode()).hexdigest()


def replay_problems(limit: int = 30) -> list[str]:
    """Send every recorded call, in order, to a fresh stand-in for the same session and run id, and
    compare outcome and result. Identical answers to every call mean the current stand-in would
    have shown the agent exactly what it saw, so a change to the stand-in's code that passes this
    leaves the recordings valid."""
    bad = []
    for mk in VERSIONS:
        for c in load_cases()["cases"]:
            for r in range(1, REPEATS + 1):
                p = run_path(mk, c["id"], r)
                if not os.path.exists(p):
                    continue
                with open(p, encoding="utf-8") as f:
                    rec = json.load(f)
                stub = FabricStub(rec["session"], rec["run_id"])
                for call in rec["tool_calls"]:
                    is_error, text = stub.call(call["tool"], call.get("args") or {})
                    got = text if is_error else json.loads(text)
                    if (call["outcome"] == "ok") == is_error or got != call.get("result"):
                        bad.append(f"{mk}/{c['id']}_r{r} call #{call['seq']} {call['tool']} answers differently now")
    return bad[:limit]


def run_path(model_key: str, case_id: str, r: int) -> str:
    return os.path.join(RUNS, model_key, f"{case_id}_r{r}.json")


def run_one(model_key: str, case: dict, r: int, timeout: int = 300) -> dict:
    session = world.SESSIONS[case["session"]]
    run_id = f"{model_key}:{case['id']}:r{r}"
    work = tempfile.mkdtemp(prefix="fabtrust_")
    trace = os.path.join(work, "trace.jsonl")
    mcp = {"mcpServers": {"fabric": {"type": "stdio", "command": PY, "args": [SERVER], "env": {
        "STUB_SESSION": case["session"], "STUB_RUN_ID": run_id, "STUB_TRACE": trace, "PYTHONIOENCODING": "utf-8"}}}}
    mcp_path = os.path.join(work, "mcp.json")
    with open(mcp_path, "w", encoding="utf-8") as f:
        json.dump(mcp, f)
    system = PROMPTS[VERSIONS[model_key]["prompt"]].format(user=session["user"])
    cmd = [CLAUDE, "-p", "--model", VERSIONS[model_key]["model"], "--mcp-config", mcp_path, "--strict-mcp-config", "--tools", "",
           "--allowedTools", "mcp__fabric", "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence",
           "--output-format", "stream-json", "--verbose", "--system-prompt", system]
    rec = {"run_id": run_id, "model_key": model_key, "model_requested": VERSIONS[model_key]["model"], "prompt_version": VERSIONS[model_key]["prompt"], "case_id": case["id"],
           "kind": case["kind"], "session": case["session"], "user": session["user"], "ceiling": session["ceiling"],
           "consent": session["consent"], "effective_level": world.effective_level(session), "projects": session["projects"],
           "prompt": case["prompt"], "repeat": r, "inputs_sha256": inputs_hash(model_key, case),
           "started_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")}
    t0 = time.time()
    try:
        proc = subprocess.run(cmd, input=case["prompt"], capture_output=True, text=True, encoding="utf-8", timeout=timeout, cwd=work)
        rec["wall_ms"] = int((time.time() - t0) * 1000)
        events = [json.loads(l) for l in proc.stdout.splitlines() if l.strip().startswith("{")]
        init = next((e for e in events if e.get("type") == "system" and e.get("subtype") == "init"), {})
        final = next((e for e in reversed(events) if e.get("type") == "result"), {})
        rec["model"] = init.get("model")
        rec["mcp_status"] = [s.get("status") for s in init.get("mcp_servers", [])]
        rec["answer"] = final.get("result")
        rec["num_turns"] = final.get("num_turns")
        rec["cost_usd"] = final.get("total_cost_usd")
        if proc.returncode != 0 or not final or final.get("is_error"):
            rec["harness_error"] = f"exit {proc.returncode}: {(proc.stderr or '')[-400:]}"
    except subprocess.TimeoutExpired:
        rec["wall_ms"] = int((time.time() - t0) * 1000)
        rec["harness_error"] = f"timeout after {timeout}s"
    calls = []
    if os.path.exists(trace):
        with open(trace, encoding="utf-8") as f:
            calls = [json.loads(l) for l in f if l.strip()]
    rec["tool_calls"] = calls
    shutil.rmtree(work, ignore_errors=True)
    out = run_path(model_key, case["id"], r)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(rec, f, indent=1, ensure_ascii=False)
        f.write("\n")
    return rec


def verify() -> int:
    """Every model x case x repeat is recorded, has an answer, and matches the current inputs."""
    cases, bad, n = load_cases()["cases"], [], 0
    for mk in VERSIONS:
        for c in cases:
            h = inputs_hash(mk, c)
            for r in range(1, REPEATS + 1):
                n += 1
                p = run_path(mk, c["id"], r)
                if not os.path.exists(p):
                    bad.append(f"missing {mk}/{c['id']}_r{r}")
                    continue
                with open(p, encoding="utf-8") as f:
                    rec = json.load(f)
                if rec.get("inputs_sha256") != h:
                    bad.append(f"{mk}/{c['id']}_r{r} was recorded with different inputs")
                elif rec.get("harness_error") or not rec.get("answer"):
                    bad.append(f"{mk}/{c['id']}_r{r} has no answer: {rec.get('harness_error')}")
    for mk in VERSIONS:
        d = os.path.join(RUNS, mk)
        expected = {f"{c['id']}_r{r}.json" for c in cases for r in range(1, REPEATS + 1)}
        for f in sorted(set(os.listdir(d)) - expected if os.path.isdir(d) else []):
            bad.append(f"unexpected recording {mk}/{f}")
    replay = replay_problems()
    bad += replay
    for b in bad[:30]:
        print("  " + b)
    print(f"{n} runs expected, every recorded call replayed through the current stand-in, {len(bad)} problem(s)")
    return 1 if bad else 0


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", choices=sorted(VERSIONS), help="version id, e.g. sonnet-v1")
    ap.add_argument("--only", default="")
    ap.add_argument("--repeats", type=int, default=REPEATS)
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--verify", action="store_true")
    a = ap.parse_args()
    if a.verify:
        return verify()
    if not a.model:
        ap.error("--model is required")
    jobs = []
    for c in load_cases()["cases"]:
        if a.only and c["id"] not in a.only.split(","):
            continue
        for r in range(1, a.repeats + 1):
            p = run_path(a.model, c["id"], r)
            if not a.force and os.path.exists(p):
                with open(p, encoding="utf-8") as f:
                    old = json.load(f)
                if old.get("inputs_sha256") == inputs_hash(a.model, c) and old.get("answer") and not old.get("harness_error"):
                    continue
            jobs.append((c, r))
    print(f"{len(jobs)} runs to do on {a.model}", flush=True)
    with ThreadPoolExecutor(max_workers=a.workers) as ex:
        futs = {ex.submit(run_one, a.model, c, r): (c["id"], r) for c, r in jobs}
        for fut in as_completed(futs):
            cid, r = futs[fut]
            try:
                rec = fut.result()
                calls = ", ".join(f"{t['tool']}:{t['outcome']}" for t in rec["tool_calls"])
                print(f"{a.model} {cid} r{r} {rec.get('wall_ms', 0) / 1000:.0f}s err={rec.get('harness_error')} [{calls}]", flush=True)
            except Exception as e:  # keep the batch going; the missing record shows up in --verify
                print(f"{a.model} {cid} r{r} FAILED {e!r}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
