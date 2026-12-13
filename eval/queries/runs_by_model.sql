-- Runs and full passes per model version.
SELECT version, COUNT(*) AS runs, SUM(pass) AS passed
FROM runs
GROUP BY version
ORDER BY version;
