"""Evidence files on disk: EVIDENCE_DIR/<company_id>/<uuid>.webp (outside the web root)."""

import base64
import binascii
import contextlib
import uuid
from pathlib import Path

from app.core.config import get_settings

_LEGACY_DATA_URI_MIMES = ("image/jpeg", "image/jpg", "image/png", "image/webp")


def _root() -> Path:
    return Path(get_settings().evidence_dir).resolve()


def _resolve(relative: str) -> Path | None:
    """Absolute path of a stored file, or None when it would leave EVIDENCE_DIR."""
    root = _root()
    candidate = (root / relative).resolve()
    return candidate if candidate.is_relative_to(root) and candidate != root else None


def save(company_id: int, data: bytes, *, subdir: str = "") -> str:
    """Write the bytes under a new random name and return the relative path."""
    folder = Path(str(company_id)) / subdir if subdir else Path(str(company_id))
    relative = (folder / f"{uuid.uuid4().hex}.webp").as_posix()
    target = _resolve(relative)
    if target is None:  # pragma: no cover - company ids are integers
        raise ValueError("Invalid evidence path")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return relative


def delete(relative: str) -> None:
    """Remove a stored file; missing files and legacy values are ignored."""
    target = _resolve(relative) if not relative.startswith("data:") else None
    if target is not None:
        with contextlib.suppress(FileNotFoundError):
            target.unlink()


def read(relative: str) -> tuple[bytes, str] | None:
    """
    Bytes and MIME of an evidence: a stored WebP, or the image data URI kept by
    evidences created before C-15. External URLs and anything else: None.
    """
    if relative.startswith("data:"):
        header, _, encoded = relative.partition(",")
        mime = header.removeprefix("data:").split(";", 1)[0].lower()
        if mime not in _LEGACY_DATA_URI_MIMES or ";base64" not in header:
            return None
        try:
            return base64.b64decode(encoded, validate=True), "image/jpeg" if mime == "image/jpg" else mime
        except (binascii.Error, ValueError):
            return None
    target = _resolve(relative)
    if target is None or not target.is_file():
        return None
    return target.read_bytes(), "image/webp"
