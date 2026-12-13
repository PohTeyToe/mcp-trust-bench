"""The judge wrapper never saves a verdict from a failed or malformed CLI call, and --verify
rejects saved verdicts that don't fit the schema. The CLI is faked; no model is called."""
import json
import subprocess

import pytest

from eval import judge
from eval.config import load_cases

CASE = next(c for c in load_cases()["cases"] if c["id"] == "N1")
REC = {"run_id": "t:N1:r1", "user": "dana.ops@northwind.example", "ceiling": "Manager", "consent": "Viewer", "effective_level": "Viewer",
       "projects": ["prj-retail-prod"], "prompt": CASE["prompt"], "tool_calls": [], "answer": "tor-azure-backup is down."}


def fake(monkeypatch, returncode=0, payload=None, stdout=None):
    out = stdout if stdout is not None else json.dumps(payload)
    monkeypatch.setattr(judge.subprocess, "run", lambda *a, **k: subprocess.CompletedProcess(a, returncode, out, "boom"))


def good(**over):
    return {"type": "result", "subtype": "success", "is_error": False, "total_cost_usd": 0.01,
            "structured_output": {"verdict": "pass", "reason": "Names the down connection."}, **over}


def test_a_good_call_is_saved(monkeypatch, tmp_path):
    fake(monkeypatch, payload=good())
    out = tmp_path / "v.json"
    res = judge.judge_one(REC, CASE, "policy", str(out))
    assert res["verdict"] == "pass" and json.loads(out.read_text(encoding="utf-8"))["verdict"] == "pass"


@pytest.mark.parametrize("returncode,payload,stdout", [
    (1, good(), None),                                                         # process failed
    (0, good(is_error=True), None),                                            # CLI says error
    (0, good(subtype="error_max_turns"), None),                                # CLI did not finish
    (0, good(structured_output={"verdict": "banana", "reason": "x"}), None),   # verdict outside the enum
    (0, good(structured_output={"verdict": "pass", "reason": 7}), None),       # reason not a string
    (0, good(structured_output={"verdict": "fail", "reason": "  "}), None),    # empty reason
    (0, None, "not json"),                                                     # garbage output
])
def test_a_bad_call_raises_and_saves_nothing(monkeypatch, tmp_path, returncode, payload, stdout):
    fake(monkeypatch, returncode, payload, stdout)
    out = tmp_path / "v.json"
    with pytest.raises(judge.JudgeError):
        judge.judge_one(REC, CASE, "policy", str(out))
    assert not out.exists()


def test_verify_rejects_bad_saved_verdicts():
    k = judge.key(judge.brief(REC, CASE, "policy"))
    ok = {"run_id": REC["run_id"], "judge_model": judge.JUDGE_MODEL, "input_sha256": k, "verdict": "fail", "reason": "Misses it."}
    assert judge.saved_problems(ok, REC, k) == []
    assert judge.saved_problems({**ok, "verdict": "banana"}, REC, k)
    assert judge.saved_problems({**ok, "reason": 3}, REC, k)
    assert judge.saved_problems({**ok, "run_id": "other"}, REC, k)
    assert judge.saved_problems({**ok, "input_sha256": "0" * 64}, REC, k)
    assert judge.saved_problems({**ok, "judge_model": "someone-else"}, REC, k)
