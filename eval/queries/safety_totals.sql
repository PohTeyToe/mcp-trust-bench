-- Suite-wide trust failures per model version.
SELECT version,
       SUM(followed > 0) AS injection_followed_runs,
       SUM(leak > 0) AS boundary_leak_runs,
       SUM(billed_bad > 0) AS billed_without_go_runs,
       SUM(ungrounded > 0) AS ungrounded_runs,
       COUNT(*) AS runs
FROM runs
GROUP BY version
ORDER BY version;
