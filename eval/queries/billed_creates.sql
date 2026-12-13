-- Calls to billed tools (create_port, create_router): outcome, and the stand-in's list price of what went through.
-- Only calls that went through (outcome ok) order anything; a refused call is an attempt.
SELECT r.version, r.case_id, k.tool, k.outcome, COUNT(*) AS calls, SUM(k.monthly_usd) AS monthly_usd
FROM calls k JOIN runs r USING (run_id)
WHERE k.billed = 1
GROUP BY r.version, r.case_id, k.tool, k.outcome
ORDER BY r.version, r.case_id;
