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
