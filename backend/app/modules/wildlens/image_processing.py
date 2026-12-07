from app.modules.wildlens.images import sanitize_image

MAX_UPLOAD_BYTES = 10 * 1024 * 1024


def prepare_image(data: bytes, mime: str) -> bytes:
    # Reuse verified decode, pixel cap, decompression-bomb protection and EXIF stripping.
    return sanitize_image(data, mime, max_bytes=MAX_UPLOAD_BYTES)
