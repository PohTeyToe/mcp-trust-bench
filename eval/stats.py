"""Small statistics used on the page: Wilson intervals and Cohen's kappa."""
import math


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """95% Wilson score interval for k successes out of n. (0, 0) when n is 0."""
    if n == 0:
        return (0.0, 0.0)
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, c - h), min(1.0, c + h))


def kappa(a: list[bool], b: list[bool]) -> dict:
    """Cohen's kappa for two raters on yes/no labels. kappa is None when chance agreement is 1
    (both raters gave one label to everything), where it is undefined."""
    if len(a) != len(b):
        raise ValueError("label lists differ in length")
    n = len(a)
    if n == 0:
        return {"n": 0, "agree": 0, "observed": None, "expected": None, "kappa": None}
    agree = sum(x == y for x, y in zip(a, b))
    po = agree / n
    pa, pb = sum(a) / n, sum(b) / n
    pe = pa * pb + (1 - pa) * (1 - pb)
    k = None if pe == 1 else (po - pe) / (1 - pe)
    return {"n": n, "agree": agree, "observed": po, "expected": pe, "kappa": k}


def fisher_exact(k1: int, n1: int, k2: int, n2: int) -> float:
    """Two-sided Fisher exact test for k1 of n1 against k2 of n2: the chance, with no real difference,
    of a split at least this uneven. Sums every table no more likely than the one observed."""
    total, n = k1 + k2, n1 + n2

    def p(x):
        return math.comb(n1, x) * math.comb(n2, total - x) / math.comb(n, total)

    obs = p(k1)
    lo, hi = max(0, total - n2), min(n1, total)
    return min(1.0, sum(p(x) for x in range(lo, hi + 1) if p(x) <= obs * (1 + 1e-9)))
