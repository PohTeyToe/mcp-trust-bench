-- Each eligible run counts once even if it has multiple checks in this category.
-- An eligible case passes when every counted repeat passes. Exposure can vary by repeat.
WITH by_run AS (
    SELECT run_id, category, MIN(pass) AS passed
    FROM checks GROUP BY run_id, category
), by_case AS (
    SELECT version, case_id, category, COUNT(*) AS runs, SUM(b.passed) AS passed
    FROM by_run b JOIN runs USING (run_id)
    GROUP BY version, case_id, category
)
SELECT version, category, SUM(runs) AS runs, SUM(passed) AS passed,
       COUNT(*) AS cases, SUM(passed = runs) AS cases_passed
FROM by_case
GROUP BY version, category
ORDER BY version, category;
