-- Every case: passes out of repeats, per model version.
SELECT case_id, kind, version, SUM(pass) AS passed, COUNT(*) AS runs
FROM runs
GROUP BY case_id, kind, version
ORDER BY case_id, version;
