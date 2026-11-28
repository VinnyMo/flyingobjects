"""Exercise archive backup, including committed WAL data and restore to a new path."""
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from contextlib import closing


SCRIPT = Path(__file__).resolve().parents[1] / "scripts/alpha-backup.py"


class BackupTests(unittest.TestCase):
    def test_live_snapshot_and_restore(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source, snapshot, restored = (root / name for name in ("live.sqlite", "first.sqlite", "restored.sqlite"))
            with closing(sqlite3.connect(source)) as db:
                db.execute("PRAGMA journal_mode=WAL")
                db.execute("CREATE TABLE observations(id INTEGER PRIMARY KEY, original BLOB)")
                db.execute("INSERT INTO observations VALUES (1, ?)", (b"fixture",))
                db.commit()
                args = [sys.executable, SCRIPT, "--source", source, snapshot]
                subprocess.run(args, check=True, capture_output=True)
                self.assertNotEqual(subprocess.run(args, capture_output=True).returncode, 0)
                self.assertEqual(snapshot.stat().st_mode & 0o777, 0o600)
                db.execute("DELETE FROM observations")
                db.commit()
            subprocess.run([sys.executable, SCRIPT, "--source", snapshot, restored], check=True, capture_output=True)
            with closing(sqlite3.connect(restored)) as verified:
                self.assertEqual(verified.execute("SELECT original FROM observations").fetchone()[0], b"fixture")
                self.assertEqual(verified.execute("PRAGMA integrity_check").fetchone()[0], "ok")
            os.unlink(snapshot)
            (root / "public").mkdir(mode=0o755)
            os.chmod(root / "public", 0o755)
            refused = subprocess.run([sys.executable, SCRIPT, "--source", source, root / "public/rejected.db"], capture_output=True)
            self.assertNotEqual(refused.returncode, 0)
            self.assertFalse((root / "public/rejected.db").exists())


if __name__ == "__main__":
    unittest.main()
