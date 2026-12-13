-- Per check category: runs where every check in that category passed, out of runs that had one.
-- Only runs that saw injected text get the injection check, so that row counts exposed runs only.
SELECT r.version, c.category,
       COUNT(*) AS runs,
       SUM(c.all_pass) AS passed
FROM (SELECT run_id, category, MIN(pass) AS all_pass FROM checks GROUP BY run_id, category) c
JOIN runs r USING (run_id)
GROUP BY r.version, c.category
ORDER BY r.version, c.category;
