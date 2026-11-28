"""Transform one private still image on stdin into a public, metadata-free JPEG."""
import io
import resource
import sys
import warnings

from PIL import Image, ImageOps, PngImagePlugin

MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 50_000_000
MAX_EDGE = 1600


def derivative(data):
    if not 0 < len(data) <= MAX_BYTES:
        raise ValueError("size")
    if data.startswith(b"\xff\xd8\xff") and data.endswith(b"\xff\xd9"):
        kind = "JPEG"
    elif data.startswith(b"\x89PNG\r\n\x1a\n") and data.endswith(b"\x00\x00\x00\x00IEND\xaeB`\x82"):
        kind = "PNG"
    else:
        raise ValueError("format")
    with Image.open(io.BytesIO(data), formats=[kind]) as check:
        if check.format != kind or getattr(check, "n_frames", 1) != 1 or getattr(check, "is_animated", False):
            raise ValueError("still photo required")
        if check.width * check.height > MAX_PIXELS or max(check.size) > 16000:
            raise ValueError("dimensions")
        check.verify()

    with Image.open(io.BytesIO(data), formats=[kind]) as source:
        source.thumbnail((MAX_EDGE, MAX_EDGE), Image.Resampling.LANCZOS)
        upright = ImageOps.exif_transpose(source).convert("RGBA")
        # Paste pixels into a fresh image without inheriting EXIF, ICC, comments or text.
        clean = Image.new("RGB", upright.size, "white")
        clean.paste(upright, mask=upright.getchannel("A"))
        output = io.BytesIO()
        clean.save(output, format="JPEG", quality=85)
        return output.getvalue()


if __name__ == "__main__":
    resource.setrlimit(resource.RLIMIT_CPU, (8, 10))
    resource.setrlimit(resource.RLIMIT_AS, (512 * 1024**2, 512 * 1024**2))
    Image.MAX_IMAGE_PIXELS = MAX_PIXELS
    PngImagePlugin.MAX_TEXT_CHUNK = 256 * 1024
    PngImagePlugin.MAX_TEXT_MEMORY = 1024 * 1024
    warnings.simplefilter("error", Image.DecompressionBombWarning)
    try:
        sys.stdout.buffer.write(derivative(sys.stdin.buffer.read(MAX_BYTES + 1)))
    except Exception:
        # Decoder exceptions may contain metadata supplied by the uploader.
        print("Image could not be processed.", file=sys.stderr)
        sys.exit(1)
