import warnings
from io import BytesIO

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.body_limit import MAX_IMAGE_BYTES

MAX_PIXELS = 16_000_000


def sanitize_image(data: bytes, declared_type: str, *, max_bytes=MAX_IMAGE_BYTES) -> bytes:
    if not data or len(data) > max_bytes:
        raise HTTPException(413 if data else 422, "Image is empty or exceeds upload limit")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data)) as image:
                expected = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}
                if image.format not in expected or expected[image.format] != declared_type:
                    raise HTTPException(
                        415, "Actual image format must match JPEG, PNG or WebP MIME"
                    )
                if image.width * image.height > MAX_PIXELS:
                    raise HTTPException(413, "Image pixel count exceeds limit")
                if getattr(image, "n_frames", 1) != 1:
                    raise HTTPException(415, "Animated images are not supported")
                image.verify()
            with Image.open(BytesIO(data)) as image:
                image.load()
                clean = ImageOps.exif_transpose(image).convert("RGB")
                clean.thumbnail((1600, 1600))
                # A fresh image has no EXIF, GPS, comments, ICC profile or source filename.
                pixels = Image.new("RGB", clean.size)
                pixels.paste(clean)
                result = BytesIO()
                pixels.save(result, format="JPEG", quality=85)
                return result.getvalue()
    except HTTPException:
        raise
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        SyntaxError,
        Image.DecompressionBombWarning,
        Image.DecompressionBombError,
    ):
        raise HTTPException(422, "Invalid or unsafe image") from None
