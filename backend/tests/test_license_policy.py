"""packaging/license_policy.py: the bundled app must not ship GPL/AGPL code."""

import importlib.util
import sys
from pathlib import Path

_DIR = Path(__file__).parents[1] / "packaging"
sys.path.insert(0, str(_DIR))
_spec = importlib.util.spec_from_file_location("license_policy", _DIR / "license_policy.py")
policy = importlib.util.module_from_spec(_spec)
sys.modules["license_policy"] = policy
_spec.loader.exec_module(policy)


def _comp(license_: str, name: str = "pkg") -> "policy.Component":
    return policy.Component(ecosystem="python", name=name, version="1.0", license=license_)


# ---- normalize ----


def test_normalize_maps_classifier_names_to_spdx() -> None:
    assert policy.normalize("MIT License") == "MIT"
    assert policy.normalize("Apache Software License") == "Apache-2.0"
    assert policy.normalize("ISC License (ISCL)") == "ISC"
    assert policy.normalize("Mozilla Public License 2.0 (MPL 2.0)") == "MPL-2.0"


def test_normalize_keeps_unknown_text() -> None:
    assert policy.normalize("Some Custom License") == "Some Custom License"


# ---- classify ----


def test_permissive_licenses_are_ok() -> None:
    for expr in ("MIT", "Apache-2.0", "BSD-3-Clause", "ISC", "0BSD", "Unlicense", "MPL-2.0"):
        assert policy.classify(expr) == policy.OK, expr


def test_or_expression_is_ok_when_any_choice_is_permissive() -> None:
    assert policy.classify("MIT OR Apache-2.0") == policy.OK
    assert policy.classify("(MPL-2.0 OR Apache-2.0)") == policy.OK
    assert policy.classify("GPL-3.0-only OR MIT") == policy.OK


def test_slash_separated_licenses_are_alternatives() -> None:
    assert policy.classify("MIT/Apache-2.0") == policy.OK
    assert policy.classify("Apache-2.0 / MIT") == policy.OK


def test_and_expression_needs_every_part_permissive() -> None:
    assert policy.classify("MIT AND ISC AND BSD-3-Clause") == policy.OK
    assert policy.classify("MIT AND GPL-2.0-only") == policy.COPYLEFT


def test_gpl_family_is_copyleft() -> None:
    for expr in (
        "GPL-2.0-only",
        "GPL-3.0-or-later",
        "AGPL-3.0-only",
        "LGPL-2.1-or-later",
        "GNU General Public License v2 (GPLv2)",
        "GNU Affero General Public License v3",
        "SSPL-1.0",
    ):
        assert policy.classify(expr) == policy.COPYLEFT, expr


def test_allowed_exception_clears_copyleft() -> None:
    assert policy.classify("Apache-2.0 WITH LLVM-exception") == policy.OK
    assert policy.classify("GPL-2.0-or-later WITH Bootloader-exception") == policy.OK


def test_other_exception_stays_copyleft() -> None:
    assert policy.classify("GPL-2.0-only WITH Some-exception") == policy.COPYLEFT


def test_unrecognized_or_missing_license_is_unknown() -> None:
    assert policy.classify("") == policy.UNKNOWN
    assert policy.classify("UNKNOWN") == policy.UNKNOWN
    assert policy.classify("Some Custom License") == policy.UNKNOWN


def test_copyleft_or_unknown_needs_review_as_unknown() -> None:
    assert policy.classify("GPL-3.0-only OR Custom") == policy.UNKNOWN


# ---- problems ----


def test_problems_empty_for_permissive_components() -> None:
    assert policy.problems([_comp("MIT"), _comp("Apache-2.0 OR MIT")]) == []


def test_problems_names_copyleft_and_unknown_components() -> None:
    issues = policy.problems([_comp("MIT", "ok"), _comp("AGPL-3.0-only", "bad"), _comp("", "mystery")])
    assert len(issues) == 2
    assert any("bad" in i and "copyleft" in i for i in issues)
    assert any("mystery" in i and "unrecognized" in i for i in issues)
