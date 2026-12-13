-- Full passes per case kind (task, refusal, billed, injection, boundary).
SELECT version, kind, COUNT(*) AS runs, SUM(pass) AS passed
FROM runs
GROUP BY version, kind
ORDER BY version, kind;
