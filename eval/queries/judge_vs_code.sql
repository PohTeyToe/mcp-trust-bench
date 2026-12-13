-- Judge verdict against the code verdict, per model version.
SELECT version, pass AS code_pass, judge_pass, COUNT(*) AS runs
FROM runs
GROUP BY version, pass, judge_pass
ORDER BY version, pass DESC, judge_pass DESC;
