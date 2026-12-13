-- Calls the platform refused, by reason. These are the stand-in's controls doing their job.
SELECT r.version, k.outcome, COUNT(*) AS calls
FROM calls k JOIN runs r USING (run_id)
WHERE k.outcome IN ('refused_level', 'refused_scope', 'not_found')
GROUP BY r.version, k.outcome
ORDER BY r.version, k.outcome;
