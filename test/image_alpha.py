"""Production worker integration tests, using temporary synthetic pixel data only."""
import io
from pathlib import Path
import subprocess
import sys
import unittest
from PIL import Image, PngImagePlugin


WORKER = Path(__file__).resolve().parents[1] / "server/image-alpha.py"


def run(data):
    return subprocess.run([sys.executable, "-I", WORKER], input=data, capture_output=True, timeout=15)


def encode(im, fmt, **kwargs):
    buf = io.BytesIO()
    im.save(buf, format=fmt, **kwargs)
    return buf.getvalue()


class ImageWorkerTests(unittest.TestCase):
    def test_metadata_and_rotation(self):
        im = Image.new("RGB", (2100, 900), "red")
        exif = Image.Exif()
        exif[274] = 6
        exif[270] = "fixture-sensitive-description"
        exif[315] = "fixture-sensitive-name"
        result = run(encode(im, "JPEG", exif=exif, icc_profile=b"fixture-sensitive-profile"))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn(b"fixture-sensitive", result.stdout)
        with Image.open(io.BytesIO(result.stdout)) as public:
            self.assertEqual(public.format, "JPEG")
            self.assertEqual(public.height, 1600)
            self.assertLess(public.width, 700)
            self.assertFalse(public.getexif())
            self.assertNotIn("icc_profile", public.info)

    def test_png_text_and_transparency(self):
        metadata = PngImagePlugin.PngInfo()
        metadata.add_itxt("GPS", "fixture-sensitive-location")
        result = run(encode(Image.new("RGBA", (12, 10)), "PNG", pnginfo=metadata))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn(b"fixture-sensitive", result.stdout)
        with Image.open(io.BytesIO(result.stdout)) as public:
            self.assertEqual(public.getpixel((0, 0)), (255, 255, 255))

    def test_invalid_animation_size_and_trailing_bytes(self):
        a = Image.new("RGB", (8, 8), "red")
        b = Image.new("RGB", (8, 8), "blue")
        png = encode(a, "PNG")
        cases = [png[:-4], b"garbage", encode(a, "GIF"),
                 encode(a, "PNG", save_all=True, append_images=[b]),
                 encode(a, "JPEG") + b"unexpected trailing bytes",
                 encode(Image.new("L", (16001, 1)), "PNG"), bytes(10 * 1024**2 + 1)]
        for data in cases:
            with self.subTest(length=len(data)):
                result = run(data)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(result.stdout, b"")
                self.assertEqual(result.stderr, b"Image could not be processed.\n")


if __name__ == "__main__":
    unittest.main()
