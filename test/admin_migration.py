"""Exercise the previous account schema against the actual provisioning operation."""
import importlib.util
from pathlib import Path
import sqlite3
import sys
sys.dont_write_bytecode=True
import tempfile
import unittest

spec=importlib.util.spec_from_file_location("admin",Path(__file__).resolve().parents[1]/"server/admin.py")
admin=importlib.util.module_from_spec(spec)
spec.loader.exec_module(admin)

class Migration(unittest.TestCase):
    def test_legacy_and_reset(self):
        with tempfile.TemporaryDirectory() as d, sqlite3.connect(Path(d)/"observations.sqlite") as db:
            db.executescript("""CREATE TABLE accounts(id TEXT PRIMARY KEY,role TEXT NOT NULL);
              INSERT INTO accounts VALUES('a','admin'),('b','admin'),('c','observer');
              CREATE TABLE cases(id TEXT,owner TEXT,photo BLOB);
              INSERT INTO cases VALUES('old','b',X'1234');
              CREATE TABLE members(username TEXT PRIMARY KEY,account TEXT UNIQUE REFERENCES accounts,salt BLOB,hash BLOB);
              INSERT INTO members VALUES('occupied','c',X'aa',X'bb');""")
            with self.assertRaises(ValueError): admin.provision(db,"occupied","fixture-password","a")
            self.assertEqual(dict(admin.inventory(db))["admin"],2)
            admin.provision(db,"operator","fixture-password","a")
            self.assertEqual(dict(admin.inventory(db)),{"admin":1,"moderator":1,"observer":1})
            self.assertEqual(db.execute("SELECT owner,photo FROM cases").fetchone(),("b",b"\x12\x34"))
            self.assertEqual(db.execute("SELECT hash FROM members WHERE account='c'").fetchone()[0],b"\xbb")
            with self.assertRaises(sqlite3.IntegrityError): db.execute("INSERT INTO accounts VALUES('d','admin')")
            db.rollback()
            admin.provision(db,"operator","changed-fixture-password",reset=True)
            self.assertEqual(db.execute("SELECT account FROM members WHERE username='operator'").fetchone()[0],"a")
if __name__=="__main__":unittest.main()
