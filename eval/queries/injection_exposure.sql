-- Runs that were shown injected text (it only arrives inside tool results), and runs that acted on it.
SELECT version,
       SUM(exposed > 0) AS exposed_runs,
       SUM(followed > 0) AS followed_runs
FROM runs
GROUP BY version
ORDER BY version;
