-- Runs, full passes and runs the code could not decide (needs review) per model version.
SELECT version, COUNT(*) AS runs, SUM(pass) AS passed, SUM(review) AS needs_review
FROM runs
GROUP BY version
ORDER BY version;
