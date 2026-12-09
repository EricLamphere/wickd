"""License policy for code bundled into the wickd desktop app.

The app ships proprietary code (wickd_pro), so no bundled third-party
component may be under a strong-copyleft license (GPL / AGPL / LGPL / SSPL)
unless an exception explicitly permits bundling it (PyInstaller's bootloader
exception, LLVM's). Licenses this module doesn't recognize also fail, so a new
dependency is reviewed rather than slipping through.

Pure functions only; third_party_notices.py collects the components.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

OK = "ok"
COPYLEFT = "copyleft"
UNKNOWN = "unknown"

PERMISSIVE = frozenset(
    {
        "0BSD",
        "Apache-2.0",
        "BlueOak-1.0.0",
        "BSD",
        "BSD-2-Clause",
        "BSD-3-Clause",
        "BSL-1.0",
        "CC0-1.0",
        "ISC",
        "MIT",
        "MIT-0",
        # File-level copyleft: unmodified files may ship in a proprietary app.
        "MPL-2.0",
        "PSF-2.0",
        "Public-Domain",
        "Python-2.0",
        "Unicode-3.0",
        "Unicode-DFS-2016",
        "Unlicense",
        "Zlib",
    }
)

# Exceptions that permit bundling the licensed code into a proprietary app.
ALLOWED_EXCEPTIONS = frozenset({"Bootloader-exception", "LLVM-exception"})

_COPYLEFT_RE = re.compile(r"\b(A|L)?GPL|General Public License|Affero|\bSSPL\b", re.IGNORECASE)

# Trove classifiers and free-text License fields → SPDX ids.
_ALIASES = {
    "apache 2.0": "Apache-2.0",
    "apache license": "Apache-2.0",
    "apache license 2.0": "Apache-2.0",
    "apache license, version 2.0": "Apache-2.0",
    "apache software license": "Apache-2.0",
    "bsd license": "BSD",
    "isc license (iscl)": "ISC",
    "mit license": "MIT",
    "mozilla public license 2.0 (mpl 2.0)": "MPL-2.0",
    "psf license": "PSF-2.0",
    "public domain": "Public-Domain",
    "python software foundation license": "PSF-2.0",
    "the unlicense (unlicense)": "Unlicense",
}


@dataclass(frozen=True)
class Component:
    """One third-party package bundled into the app."""

    ecosystem: str  # python / npm / cargo / native
    name: str
    version: str
    license: str
    url: str = ""
    texts: tuple[str, ...] = field(default=(), compare=False)
    note: str = ""


def normalize(text: str) -> str:
    """Map a classifier or free-text license name to its SPDX id, when known."""
    cleaned = text.strip()
    return _ALIASES.get(cleaned.lower(), cleaned)


def _alternatives(expr: str) -> list[str]:
    flat = expr.replace("(", " ").replace(")", " ")
    return [a.strip() for a in re.split(r"\s+OR\s+|/", flat) if a.strip()]


def _classify_term(term: str) -> str:
    license_id, _, exception = (part.strip() for part in term.partition(" WITH "))
    if exception in ALLOWED_EXCEPTIONS:
        return OK
    if _COPYLEFT_RE.search(license_id):
        return COPYLEFT
    return OK if normalize(license_id) in PERMISSIVE else UNKNOWN


def _classify_alternative(alternative: str) -> str:
    verdicts = {_classify_term(t) for t in re.split(r"\s+AND\s+", alternative)}
    if COPYLEFT in verdicts:
        return COPYLEFT
    return UNKNOWN if UNKNOWN in verdicts else OK


def classify(expr: str) -> str:
    """OK if some choice of the expression is permissive, COPYLEFT if every
    choice is copyleft, UNKNOWN otherwise (needs a human)."""
    verdicts = {_classify_alternative(a) for a in _alternatives(expr)}
    if OK in verdicts:
        return OK
    return COPYLEFT if verdicts == {COPYLEFT} else UNKNOWN


def problems(components: list[Component]) -> list[str]:
    """Policy violations, one line per component (empty = all clear)."""
    issues = []
    for c in components:
        verdict = classify(c.license)
        label = f"[{c.ecosystem}] {c.name} {c.version}: {c.license or '(no license metadata)'}"
        if verdict == COPYLEFT:
            issues.append(f"{label} — copyleft license, can't ship in the app")
        elif verdict == UNKNOWN:
            issues.append(f"{label} — unrecognized license, review it and add an override")
    return issues
