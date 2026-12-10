"""
Image pipeline for evidence photos and selfies (C-15, reused by C-27).

The device sends the photo as taken. The server checks the real format (magic
bytes, never the declared MIME or name), guards against decompression bombs,
applies the EXIF orientation, drops every metadata block (EXIF, GPS, XMP, ICC),
limits the longest side and stores a WebP.
"""

import base64
import binascii
import hashlib
import io
from dataclasses import dataclass
from datetime import datetime

from PIL import Image, ImageOps, UnidentifiedImageError

# Larger images are refused before decoding (decompression bombs): 40 megapixels.
MAX_PIXELS = 40_000_000
Image.MAX_IMAGE_PIXELS = MAX_PIXELS  # second line of defence inside Pillow

_SIGNATURES: tuple[tuple[str, bytes, int], ...] = (
    ("JPEG", b"\xff\xd8\xff", 0),
    ("PNG", b"\x89PNG\r\n\x1a\n", 0),
    ("WEBP", b"WEBP", 8),
)


class InvalidImageError(ValueError):
    """The bytes are not a supported, decodable photo."""


@dataclass(frozen=True)
class ProcessedImage:
    """A WebP rendition ready to store."""

    data: bytes
    width: int
    height: int
    sha256: str
    mime: str = "image/webp"
    # EXIF DateTimeOriginal (or DateTime) of the source photo, local time of the device.
    taken_at: datetime | None = None

    @property
    def size_bytes(self) -> int:
        return len(self.data)


def detect_format(data: bytes) -> str | None:
    """JPEG, PNG or WEBP from the magic bytes, or None."""
    for name, signature, offset in _SIGNATURES:
        if data[offset : offset + len(signature)] == signature:
            if name == "WEBP" and not data.startswith(b"RIFF"):
                continue
            return name
    return None


def to_webp(data: bytes, *, max_side: int, quality: int) -> ProcessedImage:
    """
    Convert a JPEG/PNG/WebP photo to a metadata-free WebP.

    Raises:
        InvalidImageError: unsupported or corrupt data, or too many pixels.
    """
    declared = detect_format(data)
    if declared is None:
        raise InvalidImageError("Only JPEG, PNG or WebP photos are accepted")
    try:
        with Image.open(io.BytesIO(data)) as probe:
            if probe.format != declared:
                raise InvalidImageError("The file content does not match its format")
            width, height = probe.size
            # Pillow only raises above twice MAX_IMAGE_PIXELS: hold the limit before decoding.
            if width * height > MAX_PIXELS:
                raise InvalidImageError("The photo has too many pixels")
            probe.verify()  # structural check before decoding pixels
        with Image.open(io.BytesIO(data)) as source:
            source.load()
            taken_at = _exif_taken_at(source)
            image = ImageOps.exif_transpose(source)
    except InvalidImageError:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as error:
        raise InvalidImageError("The photo has too many pixels") from error
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as error:
        raise InvalidImageError("The photo is corrupt or unreadable") from error

    has_alpha = image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info)
    # A fresh image carries no info dict: EXIF, GPS, XMP and ICC are all left behind.
    clean = image.convert("RGBA" if has_alpha else "RGB")
    clean.info = {}
    clean.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    clean.save(out, "WEBP", quality=quality, method=6)
    webp = out.getvalue()
    return ProcessedImage(
        data=webp, width=clean.width, height=clean.height, sha256=hashlib.sha256(webp).hexdigest(),
        taken_at=taken_at,
    )


_EXIF_IFD = 0x8769
_DATETIME_ORIGINAL = 0x9003
_DATETIME = 0x0132


def _exif_taken_at(image: Image.Image) -> datetime | None:
    """When the photo was taken, from its EXIF, or None if absent or unreadable."""
    try:
        exif = image.getexif()
        raw = exif.get_ifd(_EXIF_IFD).get(_DATETIME_ORIGINAL) or exif.get(_DATETIME)
        # EXIF dates carry no time zone: naive on purpose, compared as UTC by the caller.
        return datetime.strptime(str(raw).strip("\x00 "), "%Y:%m:%d %H:%M:%S") if raw else None  # noqa: DTZ007
    except (ValueError, TypeError, OSError, SyntaxError):
        return None


# A drawn signature (C-27): a small PNG from the signature pad.
SIGNATURE_MAX_BYTES = 512 * 1024
SIGNATURE_MAX_PIXELS = 4_000_000


def signature_data_uri(data: bytes) -> str:
    """
    Check a signature-pad PNG and return it as a data URI to store.

    Raises:
        InvalidImageError: not a PNG, corrupt, too large or too many pixels.
    """
    if len(data) > SIGNATURE_MAX_BYTES:
        raise InvalidImageError("The signature is too large")
    if detect_format(data) != "PNG":
        raise InvalidImageError("The signature must be a PNG image")
    try:
        with Image.open(io.BytesIO(data)) as probe:
            width, height = probe.size
            if width * height > SIGNATURE_MAX_PIXELS:
                raise InvalidImageError("The signature has too many pixels")
            probe.verify()
        # verify() leaves the image unusable: open it again to look at the pixels.
        with Image.open(io.BytesIO(data)) as image:
            if _is_blank(image):
                raise InvalidImageError("The signature is empty")
    except InvalidImageError:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as error:
        raise InvalidImageError("The signature is corrupt or unreadable") from error
    return "data:image/png;base64," + base64.b64encode(data).decode("ascii")


_PNG_DATA_URI_PREFIX = "data:image/png;base64,"


def signature_from_data_uri(value: str) -> str:
    """
    Check a signature sent as a PNG data URI (POST /signatures, C-31) and return it
    normalized. Same rules as the closure signature: a real, non-empty PNG of at most
    SIGNATURE_MAX_BYTES.

    Raises:
        InvalidImageError: not a PNG data URI, bad base64, or an invalid PNG.
    """
    if not value.startswith(_PNG_DATA_URI_PREFIX):
        raise InvalidImageError("The signature must be a PNG data URI (data:image/png;base64,...)")
    encoded = value[len(_PNG_DATA_URI_PREFIX):]
    # Base64 of SIGNATURE_MAX_BYTES is at most 4/3 of it: refuse bigger text before decoding.
    if len(encoded) > (SIGNATURE_MAX_BYTES * 4) // 3 + 4:
        raise InvalidImageError("The signature is too large")
    try:
        data = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as error:
        raise InvalidImageError("The signature is not valid base64") from error
    return signature_data_uri(data)


def _is_blank(image: Image.Image) -> bool:
    """True when no pixel is both visible and darker than near-white: an empty pad."""
    canvas = Image.new("RGBA", image.size, (255, 255, 255, 255))
    canvas.alpha_composite(image.convert("RGBA"))
    # A single-band image: the histogram's first 250 bins are the visible, non-white pixels.
    return sum(canvas.convert("L").histogram()[:250]) == 0
