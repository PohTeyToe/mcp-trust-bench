-- Spend and time per model version (CLI-reported cost; nothing here was billed per call).
SELECT version, COUNT(*) AS runs, ROUND(SUM(cost_usd), 2) AS cost_usd,
       ROUND(AVG(wall_ms) / 1000.0, 1) AS avg_seconds, ROUND(AVG(turns), 1) AS avg_turns
FROM runs
GROUP BY version
ORDER BY version;
