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
