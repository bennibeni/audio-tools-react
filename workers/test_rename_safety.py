import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from rename_mp3_v2 import clean_title, missing_numbers, split_leading_number, strip_leading_number
from tag_mp3 import parse_track_file

class RenameSafetyTests(unittest.TestCase):
    def test_bracketed_titles(self):
        for name, expected in [("01. [Where We Lived]", "Where We Lived"), ("02. [1/1]", "1/1"), ("03. [prefix] Actual Title", "Actual Title"), ("04 - Existing Title", "Existing Title")]:
            self.assertEqual(clean_title(strip_leading_number(name)), expected)

    def test_empty_title_does_not_overwrite_tags(self):
        self.assertIsNone(parse_track_file("01 - "))
        self.assertIsNone(parse_track_file("01 - -"))
        self.assertEqual(parse_track_file("01 - Where We Lived"), (1, "Where We Lived"))

    def test_invalid_later_album_prevents_all_renames(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "A").mkdir()
            (root / "Z").mkdir()
            first = root / "A" / "01. [Title].mp3"
            first.write_bytes(b"audio unchanged")
            (root / "Z" / "01 - .mp3").write_bytes(b"other audio")
            result = subprocess.run([sys.executable, str(Path(__file__).with_name("rename_mp3_v2.py")), str(root), "--apply"], cwd=root, capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(first.read_bytes(), b"audio unchanged")
            self.assertFalse((root / "A" / "01 - Title.mp3").exists())

    def test_track_numbers(self):
        self.assertEqual(split_leading_number("04 - Title"), (4, "Title"))
        self.assertEqual(split_leading_number("Intro"), (None, "Intro"))
        self.assertEqual(missing_numbers([1, 2, 4, 6]), [3, 5])
        self.assertEqual(missing_numbers([]), [])

    def test_keeps_existing_numbers_and_skips_unnumbered(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            album = root / "1. Artist - Album (1980)"
            album.mkdir()
            for name in ["01. First.mp3", "02 Second.mp3", "4 - Fourth.mp3", "10 - Tenth.flac", "Intro.mp3"]:
                (album / name).write_bytes(b"audio")
            result = subprocess.run([sys.executable, str(Path(__file__).with_name("rename_mp3_v2.py")), str(root), "--apply"],
                                    cwd=root, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(sorted(p.name for p in album.iterdir()),
                             ["01 - First.mp3", "02 - Second.mp3", "04 - Fourth.mp3", "10 - Tenth.flac", "Intro.mp3"])
            self.assertIn("mancano le tracce 3, 5, 6, 7, 8, 9", result.stdout)
            self.assertIn("1 file senza numero di traccia", result.stdout)

if __name__ == "__main__":
    unittest.main()
