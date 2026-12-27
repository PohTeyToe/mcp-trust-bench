"""Denominators for repeated prompts and checks that only apply to some runs."""
import sqlite3

from eval.export import SCHEMA, run_queries


def test_counts_eligible_runs_and_cases_separately():
    db = sqlite3.connect(":memory:")
    db.executescript(SCHEMA)
    for version, case, repeat, scores in [
        ("A", "one", 1, [1, 1]), ("A", "one", 2, [1, 0]),
        ("A", "two", 1, [1]), ("A", "two", 2, []),
        ("A", "three", 1, []), ("B", "one", 1, [1]),
    ]:
        rid = f"{version}:{case}:{repeat}"
        db.execute("INSERT INTO runs (run_id, version, case_id, repeat) VALUES (?,?,?,?)",
                   (rid, version, case, repeat))
        for i, score in enumerate(scores):
            db.execute("INSERT INTO checks VALUES (?,?,?,?)", (rid, str(i), "example", score))
    assert run_queries(db)["category_by_model"]["rows"] == [
        {"version": "A", "category": "example", "runs": 3, "passed": 2, "cases": 2, "cases_passed": 1},
        {"version": "B", "category": "example", "runs": 1, "passed": 1, "cases": 1, "cases_passed": 1},
    ]
