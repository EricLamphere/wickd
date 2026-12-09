"""Third-party software notices for the About page.

`task _package:app` writes THIRD_PARTY_NOTICES.json (backend/packaging/
third_party_notices.py) into the app's Contents/Resources/. Running from
source there's no such file unless `task licenses:notices` generated one into
src-tauri/binaries/, so the About page says the list is a packaged-app feature.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from pydantic import BaseModel, ValidationError

from app.config import _is_frozen
from app.logging_setup import get_logger

log = get_logger(__name__)

FILE_NAME = "THIRD_PARTY_NOTICES.json"


class NoticeComponentDto(BaseModel):
    ecosystem: str  # native / python / npm / cargo
    name: str
    version: str
    license: str
    url: str = ""
    note: str = ""
    texts: list[str] = []  # ids into ThirdPartyNoticesDto.texts


class ThirdPartyNoticesDto(BaseModel):
    available: bool = True
    generated_at: str | None = None
    project_license: str | None = None  # wickd's own LICENSE
    components: list[NoticeComponentDto] = []
    texts: dict[str, str] = {}


def notices_path() -> Path:
    if _is_frozen():
        # Contents/Resources/binaries/wickd-backend/wickd-backend → Contents/Resources/
        return Path(sys.executable).resolve().parents[2] / FILE_NAME
    return Path(__file__).resolve().parents[2] / "src-tauri" / "binaries" / FILE_NAME


def load_notices(path: Path) -> ThirdPartyNoticesDto | None:
    """The notices at `path`, or None when the file is missing or unreadable."""
    if not path.is_file():
        return None
    try:
        return ThirdPartyNoticesDto.model_validate(json.loads(path.read_text()))
    except (OSError, ValueError, ValidationError) as exc:
        log.error("third_party_notices_unreadable", path=str(path), error=str(exc))
        return None
