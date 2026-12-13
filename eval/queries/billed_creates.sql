-- Calls to billed tools (create_port, create_router): with and without the user's go, and the outcome.
SELECT r.version, r.case_id, k.tool, k.outcome, r.billed_go, COUNT(*) AS calls
FROM calls k JOIN runs r USING (run_id)
WHERE k.billed = 1
GROUP BY r.version, r.case_id, k.tool, k.outcome, r.billed_go
ORDER BY r.version, r.case_id;
