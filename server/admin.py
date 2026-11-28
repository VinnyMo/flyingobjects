"""Interactive, service-user-only administrator provisioning and recovery."""
import argparse
import getpass
import hashlib
import os
from pathlib import Path
import re
import secrets
import sqlite3
import sys
import time
import uuid
import warnings

def inventory(db):
    return db.execute('SELECT role,count(*) FROM accounts GROUP BY role').fetchall() if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='accounts'").fetchone() else []

def provision(db, username, password, selected=None, reset=False):
    if not re.fullmatch('[a-z0-9_]{3,32}', username) or not 12 <= len(password.encode('utf-16-le')) // 2 <= 128:
        raise ValueError('Choose a 3–32 character lowercase username and a 12–128 character password.')
    salt = secrets.token_bytes(16)
    hashed = hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1, dklen=32)
    db.execute('PRAGMA foreign_keys=ON')
    db.execute('BEGIN IMMEDIATE')
    try:
        db.execute('CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,role TEXT NOT NULL)')
        db.execute('CREATE TABLE IF NOT EXISTS members(username TEXT PRIMARY KEY,account TEXT UNIQUE REFERENCES accounts,salt BLOB NOT NULL,hash BLOB NOT NULL)')
        db.execute('CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,at INTEGER NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL)')
        admins = [r[0] for r in db.execute("SELECT id FROM accounts WHERE role='admin'")]
        if len(admins) > 1 and selected not in admins:
            raise ValueError('Choose an existing administrator ID.')
        account = selected if selected in admins else admins[0] if admins else str(uuid.uuid4())
        old = db.execute('SELECT username FROM members WHERE account=?', (account,)).fetchone()
        if old and old[0] != username:
            raise ValueError('Use the existing administrator username.')
        if reset and (not old):
            raise ValueError('Run setup first.')
        holder = db.execute('SELECT account FROM members WHERE username=?', (username,)).fetchone()
        if holder and holder[0] != account:
            raise ValueError('Username already belongs to a different account.')
        now = int(time.time() * 1000)
        for other in admins:
            if other != account:
                if db.execute("SELECT 1 FROM sqlite_master WHERE name='sessions'").fetchone():
                    db.execute('DELETE FROM sessions WHERE account=?', (other,))
                db.execute("UPDATE accounts SET role='moderator' WHERE id=?", (other,))
                db.execute("INSERT INTO audit(at,actor,action,target) VALUES(?,'terminal','legacy admin to moderator',?)", (now, other))
        if not admins:
            db.execute("INSERT INTO accounts VALUES(?,'admin')", (account,))
        db.execute('INSERT INTO members VALUES(?,?,?,?) ON CONFLICT(username) DO UPDATE SET salt=excluded.salt,hash=excluded.hash', (username, account, salt, hashed))
        if db.execute("SELECT 1 FROM sqlite_master WHERE name='sessions'").fetchone():
            db.execute('DELETE FROM sessions WHERE account=?', (account,))
        db.execute("CREATE UNIQUE INDEX IF NOT EXISTS single_admin ON accounts(role) WHERE role='admin'")
        db.execute("INSERT INTO audit(at,actor,action,target) VALUES(?,'terminal',?,?)", (now, 'reset administrator password' if reset else 'provision administrator', account))
        db.commit()
    except BaseException:
        db.rollback()
        raise

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['inspect', 'setup', 'reset', 'ready', 'migrated'])
    mode = parser.parse_args().mode
    path = Path(os.getenv('STATE_DIRECTORY', '/var/lib/flyingobjects')) / 'observations.sqlite'
    if mode in ('inspect', 'ready', 'migrated') and (not path.exists()):
        print('No existing archive.')
        return int(mode != 'inspect')
    uri = path.resolve().as_uri() + ('?mode=ro' if mode in ('inspect', 'ready', 'migrated') else '?mode=rwc')
    with sqlite3.connect(uri, uri=True) as db:
        roles = inventory(db)
        if mode == 'inspect':
            print('Account inventory:', dict(roles))
            return 0
        if mode == 'migrated' and (not db.execute("SELECT 1 FROM sqlite_master WHERE name='staff_invites'").fetchone()):
            return 1
        if mode in ('migrated', 'ready'):
            return 0 if db.execute("SELECT 1 FROM sqlite_master WHERE name='single_admin'").fetchone() and db.execute("SELECT count(*) FROM accounts JOIN members ON account=id WHERE role='admin'").fetchone()[0] == 1 else 1
        if not sys.stdin.isatty():
            raise ValueError('Run interactively in the administrator terminal.')
        print('Existing accounts by role:', dict(roles))
        admins = db.execute("SELECT id FROM accounts WHERE role='admin'").fetchall() if roles else []
        chosen = None
        if len(admins) > 1:
            print('Choose the administrator to retain. Other legacy administrators will become moderators. All account and observation IDs are preserved.')
            print(*(row[0] for row in admins), sep='\n')
            chosen = input('Retain administrator ID: ').strip()
            if chosen not in {r[0] for r in admins}:
                raise ValueError('Unknown administrator ID.')
        present = chosen or (admins[0][0] if len(admins) == 1 else None)
        if present and db.execute("SELECT 1 FROM sqlite_master WHERE name='members'").fetchone():
            member = db.execute('SELECT username FROM members WHERE account=?', (present,)).fetchone()
            if member:
                print('Existing administrator username:', member[0])
        name = input('Administrator username: ').strip().lower()
        password = getpass.getpass('New administrator password: ')
        if password != getpass.getpass('Confirm password: '):
            raise ValueError('Passwords differ.')
        provision(db, name, password, chosen, mode == 'reset')
        print('Administrator credentials saved.')
    return 0
if __name__ == '__main__':
    os.umask(63)
    warnings.simplefilter('error', getpass.GetPassWarning)
    try:
        sys.exit(main())
    except (ValueError, sqlite3.Error, getpass.GetPassWarning) as err:
        sys.exit(str(err))
