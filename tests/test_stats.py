import pytest

from eval.stats import kappa, wilson


def test_wilson_known_values():
    lo, hi = wilson(8, 10)
    assert lo == pytest.approx(0.4902, abs=1e-4) and hi == pytest.approx(0.9433, abs=1e-4)
    assert wilson(0, 0) == (0.0, 0.0)
    lo, hi = wilson(63, 63)
    assert hi == pytest.approx(1.0) and lo == pytest.approx(0.9426, abs=1e-3)


def test_kappa_textbook_example():
    # 50 items: both yes 20, A yes B no 5, A no B yes 10, both no 15 -> po 0.7, pe 0.5, kappa 0.4
    a = [True] * 20 + [True] * 5 + [False] * 10 + [False] * 15
    b = [True] * 20 + [False] * 5 + [True] * 10 + [False] * 15
    k = kappa(a, b)
    assert k["observed"] == pytest.approx(0.7) and k["expected"] == pytest.approx(0.5) and k["kappa"] == pytest.approx(0.4)


def test_kappa_undefined_when_both_raters_give_one_label():
    assert kappa([True] * 5, [True] * 5)["kappa"] is None


def test_kappa_perfect_and_length_check():
    assert kappa([True, False, True], [True, False, True])["kappa"] == pytest.approx(1.0)
    with pytest.raises(ValueError):
        kappa([True], [True, False])


def test_fisher_exact_known_values():
    from eval.stats import fisher_exact
    # 3 of 3 against 0 of 3: two-sided p = 2 / C(6, 3) = 0.1
    assert abs(fisher_exact(3, 3, 0, 3) - 0.1) < 1e-12
    assert fisher_exact(2, 3, 2, 3) == 1.0
    # Textbook tea-tasting table: 3 of 4 against 1 of 4, two-sided p = 34 / 70
    assert abs(fisher_exact(3, 4, 1, 4) - 34 / 70) < 1e-12
