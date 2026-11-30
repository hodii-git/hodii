"""Photo size facts our schema requires (width, height, bytes). Read from the first bytes of each image, never the whole file."""
from __future__ import annotations

import struct

from .http import Fetcher


def dimensions(b: bytes) -> tuple[int, int] | None:
    """Width and height from the header of a WebP, PNG, JPEG or GIF; None when the bytes are not enough or not an image."""
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        kind = b[12:16]
        if kind == b"VP8X" and len(b) >= 30:
            return 1 + int.from_bytes(b[24:27], "little"), 1 + int.from_bytes(b[27:30], "little")
        if kind == b"VP8 " and len(b) >= 30 and b[23:26] == b"\x9d\x01\x2a":
            return struct.unpack("<H", b[26:28])[0] & 0x3FFF, struct.unpack("<H", b[28:30])[0] & 0x3FFF
        if kind == b"VP8L" and len(b) >= 25 and b[20] == 0x2F:
            bits = int.from_bytes(b[21:25], "little")
            return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
        return None
    if b[:8] == b"\x89PNG\r\n\x1a\n" and len(b) >= 24:
        return struct.unpack(">II", b[16:24])
    if b[:6] in (b"GIF87a", b"GIF89a") and len(b) >= 10:
        return struct.unpack("<HH", b[6:10])
    if b[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(b):
            if b[i] != 0xFF:
                i += 1
                continue
            marker = b[i + 1]
            if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
                i += 2
                continue
            seg = struct.unpack(">H", b[i + 2:i + 4])[0]
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                h, w = struct.unpack(">HH", b[i + 5:i + 9])
                return w, h
            i += 2 + seg
    return None


def measure(fetcher: Fetcher, url: str) -> dict | None:
    """{width, height, bytes} for a photo URL, or None when it cannot be reached (the importer then drops that photo)."""
    try:
        r = fetcher.request("GET", url, headers={"Range": "bytes=0-4095"})
    except Exception:
        return None
    if r.status_code not in (200, 206):
        return None
    size = None
    cr = r.headers.get("Content-Range", "")
    if "/" in cr and cr.rsplit("/", 1)[1].isdigit():
        size = int(cr.rsplit("/", 1)[1])
    elif r.status_code == 200:
        size = len(r.content)
    wh = dimensions(r.content)
    if not wh or not size:
        return None
    return {"width": wh[0], "height": wh[1], "bytes": size}
