#!/usr/bin/python3
"""Create a verified, owner-only SQLite snapshot without stopping observation writes."""
import argparse
from contextlib import closing
import os
from pathlib import Path
import shutil
import sqlite3
import tempfile


def make_snapshot(source, destination):
    if not source.is_file():
        raise ValueError("Source database is missing")
    if destination.exists() or destination.is_symlink():
        raise ValueError("Choose a new snapshot filename")
    parent = destination.parent
    if not parent.is_dir() or parent.stat().st_mode & 0o077:
        raise ValueError("Destination directory must be private (0700)")
    with closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        page_size = db.execute("PRAGMA page_size").fetchone()[0]
        pages = db.execute("PRAGMA page_count").fetchone()[0]
        if not pages:
            raise ValueError("Source database is empty")
        if shutil.disk_usage(parent).free < pages * page_size + 64 * 1024**2:
            raise ValueError("Insufficient space for a snapshot")
        with tempfile.TemporaryDirectory(dir=parent) as temp:
            stage = Path(temp) / "snapshot.sqlite"
            with closing(sqlite3.connect(stage)) as copy:
                db.backup(copy, pages=256, sleep=0.1)
                copy.execute("PRAGMA journal_mode=DELETE")
                if copy.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise ValueError("Snapshot failed integrity check")
                if copy.execute("PRAGMA foreign_key_check").fetchone() is not None:
                    raise ValueError("Snapshot has inconsistent foreign keys")
            os.chmod(stage, 0o600)
            with stage.open("rb") as stream:
                os.fsync(stream.fileno())
            # Hard linking after verification publishes once without replacing any existing file.
            os.link(stage, destination)
            directory = os.open(parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--source", type=Path, default=Path("/var/lib/flyingobjects/observations.sqlite"))
    args = parser.parse_args()
    os.umask(0o077)
    try:
        make_snapshot(args.source, args.destination)
    except (OSError, sqlite3.Error, ValueError) as error:
        parser.exit(1, f"Snapshot failed: {error}\n")
    print(f"Verified private snapshot: {args.destination}")
